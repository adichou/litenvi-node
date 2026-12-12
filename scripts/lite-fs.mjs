// 方法隔离：f_ 表示文件私有；i_ 表示仅包内协作；t_ 表示仅测试代码可引用或调用；无前缀的接口允许所有调用方使用。
// lite-fs：node:fs 的可切换门面，机制与 lite-http / lite-child_process 一致——但按作用域收窄：
// 只接管「系统运行数据」。作用域为黑名单制：mock({ exclude }) 声明排除目录（模块源码、
// 静态资源、代码 mtime 探测等系统本体所在），排除目录外**全部**落内存卷——测试世界的越界
// 写不可能穿透真实磁盘（白名单口径曾让未声明路径静默走真实 fs，已废弃）。内存卷带真 fs
// 错误语义（ENOENT/EEXIST/EISDIR/ENOTDIR/ENOTEMPTY/EBADF）；statSync 逐段解析符号链接
// （跟随链接链，循环 ELOOP、悬空 ENOENT；lstat 保留链接条目且 size 为目标字符串字节长）；
// statSync/lstatSync 支持 throwIfNoEntry：默认缺失抛 ENOENT，显式 false 返回 undefined；
// 不吞掉 ENOTDIR、ELOOP、权限错误，也不改变 lstat 对悬空链接的识别。
// readlinkSync 读取链接目标字符串（含悬空链接），支持 encoding/buffer；普通文件 EINVAL。
// rename 覆盖既有目标按 rename(2) 口径（文件→目录 EISDIR、目录→文件 ENOTDIR、目录→非空
// 目录 ENOTEMPTY）；copyFileSync 卷内支持 COPYFILE_EXCL（EEXIST），源缺失按 copyfile 口径
// ENOENT。默认（未 mock）全量转发真实
// node:fs，生产行为不变。错误注入是内存实现上的能力：inject({ op?, path?, code }) 对卷内
// 命中操作抛指定 code 的 fs 错误（如 EACCES 模拟写入失败），返回移除函数；op 省略匹配全部
// 操作，path 精确匹配。异步 readFile/writeFile 支持 wait 闸门，放行后执行读写或报告注入错误；
// 同步调用不等待，卸载 mock 会取消仍在等待的调用。多路径操作默认按首个路径参数判定作用域；symlinkSync 按第二参的
// 链接创建位置判定（第一参只是保存的目标字符串）；copyFileSync 从排除目录
// 复制到卷内时读取真实源并写入内存目标，不向真实目标写入；卷内触
// 到未实现的 fs 面会明确报错（不静默落真实磁盘）。t_unmock() 移除内存实现（卷与规则随实例
// 丢弃；markPersistent 登记的持久根子树除外——unmock 时快照、下次 mock 建卷后恢复，跨卷
// 复位存活，其余内容清零由世界自播种）。持久根是通用机制：lite-fs 不认识任何具体根（命令
// 系统卷 /mock-cmd 由 lite-cmd-mgr 登记）。状态为模块级单例：同进程内经同一 specifier 导入
// 共享同一实例。utimesSync 更新卷内文件 mtimeMs（目录无时间面记为 no-op；时间参数接受
// Date/毫秒数/日期字符串）。fd 0 支持管道型暂存记录（i_stageStdin，包内协作；测试经
// t_stageStdin / t_releaseStdin 测试协作面装配与复位）：虚拟命令
// 运行期 readFileSync(0)/readSync(0) 同步返回 spawn 输入快照，写侧 EBADF——stdin 协议类
// 黑盒的同步读面。暂存按虚拟命令隔离：生产侧以命令运行令牌为键（lite-cmd-node 经
// i_bindStdinScope 登记在途命令解析器——lite-fs 自身不依赖 async_hooks，保持
// node:fs/node:path 依赖白名单），并发命令各读各的输入，一条命令结束只释放自己的记录；
// 测试协作面不带令牌，仍写全局 0 号槽位，行为与旧版一致。mock 生效期未登记的标准描述符
//（0/1/2）一律按 EBADF 拒绝（同步面与 promises/callback 异步 readFile/writeFile 同口径），
// 不透传真实 stdio——透传会让丢暂存的读面阻塞在真实 stdin 上永不返回（挂死根因）；其余
// 未登记的整数 fd（mock 前经真实 fs 打开、mock 后仍在使用的描述符等）保持透传，内存卷
// 不追踪它们。
// 包内 i_memoryToken 提供不透明卷身份，供安装入口在 unmock/mock 后失效；业务不操作此标识。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 目录树节点深拷贝：快照与恢复两侧隔离（卷内后续变更不污染快照、恢复不与快照共享引用）
// 私有方法：复制目录树快照；仅在本文件实现中使用，不导出。
const f_cloneNode = (node) => {
    return {
        dirs: new Map([...node.dirs].map(([name, child]) => [name, f_cloneNode(child)])),
        files: new Map([...node.files].map(([name, file]) => [name, { ...file, data: Buffer.from(file.data) }])),
    };
};

// 私有方法：创建内存文件系统；仅在本文件实现中使用，不导出。
const f_createMemoryFs = () => {
    const faults = [];
    const pending = new Set();
    let unloadError;
    // 私有方法：仅在本文件实现中使用，不导出。
    const f_matches = (fault, op, target) => (!fault.op || fault.op === op)
        && (typeof fault.matches === 'function' ? fault.matches(target) : (!fault.path || fault.path === target));
    // 私有方法：仅在本文件实现中使用，不导出。
    const f_fail = (code, syscall, target) => {
        const error = new Error(`${code}: ${syscall} 失败（lite-fs 内存卷）：${target}`);
        error.code = code;
        error.syscall = syscall;
        error.path = target;
        throw error;
    };
    // 目录树：{ dirs: Map<name, dir>, files: Map<name, { data: Buffer, mtimeMs, symlink?: string }> }
    const root = { dirs: new Map(), files: new Map() };
    // 私有方法：仅在本文件实现中使用，不导出。
    const f_split = (target) => path.resolve(String(target)).split(path.sep).filter(Boolean);
    // 私有方法：仅在本文件实现中使用，不导出。
    const f_dirOf = (target) => {
        let node = root;
        for (const name of f_split(target)) {
            const next = node.dirs.get(name);
            if (!next)
                return undefined;
            node = next;
        }
        return node;
    };
    // 私有方法：仅在本文件实现中使用，不导出。
    const f_entryOf = (target) => {
        const names = f_split(target);
        const name = names.pop();
        const parent = names.length ? f_dirOf(`${path.sep}${names.join(path.sep)}`) : root;
        return parent ? { parent, name } : undefined;
    };
    // 私有方法：仅在本文件实现中使用，不导出。
    const f_throwFault = (fault, op, target) => {
        if (fault.error) throw fault.error;
        if (fault.code) f_fail(fault.code, op, target);
    };
    const f_guard = (op, target) => {
        const resolved = path.resolve(String(target ?? ''));
        const fault = faults.find(rule => (rule.code || rule.error) && f_matches(rule, op, resolved));
        if (fault) f_throwFault(fault, op, resolved);
    };

    // 等待前捕获操作所属卷和匹配规则，卸载后取消在途操作。
    const f_runAsync = async (op, target, run, signal) => {
        const resolved = path.resolve(String(target));
        const fault = faults.find(rule => f_matches(rule, op, resolved));
        signal?.throwIfAborted();
        if (fault?.wait) {
            let cancel;
            const stopped = new Promise((_resolve, reject) => { cancel = reject; });
            const abort = () => cancel(signal.reason);
            pending.add(cancel);
            signal?.addEventListener('abort', abort, { once: true });
            try {
                await Promise.race([fault.wait, stopped]);
            } finally {
                pending.delete(cancel);
                signal?.removeEventListener('abort', abort);
            }
            signal?.throwIfAborted();
        }
        if (unloadError) throw unloadError;
        if (fault) f_throwFault(fault, op, resolved);
        return run();
    };
    const f_toBuffer = (data) => Buffer.isBuffer(data) ? Buffer.from(data)
        : data instanceof Uint8Array ? Buffer.from(data)
            : Buffer.from(String(data));

    // 私有方法：utimes 时间参数解析（Date | 毫秒数 | 日期字符串），非法形态按 TypeError 明确报错。
    // 私有实现：仅在本文件实现中使用，不导出。
    function f_timeMsOf(value, name) {
        const ms = value instanceof Date ? value.getTime()
            : typeof value === 'string' ? Date.parse(value)
                : Number(value);
        if (!Number.isFinite(ms))
            throw new TypeError(`lite-fs utimes 的 ${name} 必须是 Date、毫秒数或可解析的日期字符串`);
        return ms;
    }

    // 私有方法：解析读取路径中的符号链接；相对目标以链接父目录为基准，循环按 ELOOP 失败。
    function f_readFileData(target) {
        let names = f_split(target), node = root, links = 0;
        for (let i = 0; i < names.length; i++) {
            const name = names[i], file = node.files.get(name);
            if (file?.symlink !== undefined) {
                if (++links > 40) f_fail('ELOOP', 'open', target);
                const parent = path.sep + names.slice(0, i).join(path.sep);
                names = f_split(path.resolve(parent, file.symlink, ...names.slice(i + 1)));
                node = root;
                i = -1;
            } else if (file) {
                if (i < names.length - 1) f_fail('ENOTDIR', 'open', target);
                return file.data;
            } else {
                node = node.dirs.get(name);
                if (!node) f_fail('ENOENT', 'open', target);
            }
        }
        f_fail('EISDIR', 'read', undefined);
    }

    const impl = {
        // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
        existsSync(target) {
            const hit = f_entryOf(target);
            if (hit && (hit.parent.dirs.has(hit.name) || hit.parent.files.has(hit.name)))
                return true;
            return f_dirOf(target) !== undefined;
        },
        // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
        mkdirSync(target, options = {}) {
            f_guard('mkdirSync', target);
            const names = f_split(target);
            let node = root, created;
            for (let i = 0; i < names.length; i++) {
                const name = names[i];
                if (node.files.has(name)) {
                    if (i === names.length - 1 && !options.recursive)
                        f_fail('EEXIST', 'mkdir', target);
                    f_fail('ENOTDIR', 'mkdir', target);
                }
                let next = node.dirs.get(name);
                if (!next) {
                    if (i < names.length - 1 && !options.recursive)
                        f_fail('ENOENT', 'mkdir', target);
                    next = { dirs: new Map(), files: new Map() };
                    node.dirs.set(name, next);
                    created ??= path.sep + names.slice(0, i + 1).join(path.sep);
                }
                else if (i === names.length - 1 && !options.recursive)
                    f_fail('EEXIST', 'mkdir', target);
                node = next;
            }
            return options.recursive ? created : undefined;
        },
        // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
        writeFileSync(target, data) {
            if (Number.isInteger(target)) {
                const rec = fds.get(target);
                if (!rec || rec.data !== undefined) f_fail('EBADF', 'write', String(target));
                if (String(rec.flags).includes('a')) impl.appendFileSync(rec.file, data);
                else impl.writeFileSync(rec.file, data);
                return;
            }
            f_guard('writeFileSync', target);
            const hit = f_entryOf(target);
            if (!hit || hit.parent.dirs.has(hit.name))
                f_fail(hit && hit.parent.dirs.has(hit.name) ? 'EISDIR' : 'ENOENT', 'open', target);
            hit.parent.files.set(hit.name, { data: f_toBuffer(data), mtimeMs: Date.now() });
        },
        // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
        appendFileSync(target, data) {
            f_guard('appendFileSync', target);
            const hit = f_entryOf(target);
            if (!hit || hit.parent.dirs.has(hit.name))
                f_fail(hit && hit.parent.dirs.has(hit.name) ? 'EISDIR' : 'ENOENT', 'open', target);
            const existing = hit.parent.files.get(hit.name);
            const buffer = f_toBuffer(data);
            hit.parent.files.set(hit.name, existing
                ? { data: Buffer.concat([existing.data, buffer]), mtimeMs: Date.now() }
                : { data: buffer, mtimeMs: Date.now() });
        },
        // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
        readFileSync(target, encoding) {
            // 整型 fd：fd 0 取当前生效记录（在途命令暂存优先于测试槽位），其余查卷内登记；
            // 未登记或文件型记录缺 data 走 EBADF（与真实 stdio fd 未安装时的 Node 语义一致）。
            if (Number.isInteger(target)) {
                const rec = target === 0 ? f_stdinRecord() : fds.get(target);
                if (!rec || rec.data === undefined)
                    f_fail('EBADF', 'read', String(target));
                const format = typeof encoding === 'object' ? encoding?.encoding : encoding;
                return format ? rec.data.toString(format) : Buffer.from(rec.data);
            }
            f_guard('readFileSync', target);
            const data = f_readFileData(target);
            const format = typeof encoding === 'object' ? encoding?.encoding : encoding;
            return format ? data.toString(format) : Buffer.from(data);
        },
        // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
        readdirSync(target, options = {}) {
            f_guard('readdirSync', target);
            const hit = f_entryOf(target);
            if (hit && hit.parent.files.has(hit.name))
                f_fail('ENOTDIR', 'scandir', target);
            const node = f_dirOf(target);
            if (!node)
                f_fail('ENOENT', 'scandir', target);
            const names = [...node.dirs.keys(), ...node.files.keys()];
            const encoding = typeof options === 'string' ? options : options?.encoding;
            const encoded = name => encoding === 'buffer' ? Buffer.from(name) : encoding && encoding !== 'utf8' ? Buffer.from(name).toString(encoding) : name;
            if (!options?.withFileTypes) return names.map(encoded);
            return names.map(name => {
                const directory = node.dirs.has(name);
                const symbolicLink = !directory && node.files.get(name)?.symlink !== undefined;
                return { name: encoded(name), parentPath: String(target), path: String(target),
                    isDirectory: () => directory, isFile: () => !directory && !symbolicLink,
                    isSymbolicLink: () => symbolicLink, isBlockDevice: () => false,
                    isCharacterDevice: () => false, isFIFO: () => false, isSocket: () => false };
            });
        },
        // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
        statSync(target, options) { return f_stat(target, false, options); },
        // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
        lstatSync(target, options) { return f_stat(target, true, options); },
        // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
        utimesSync(target, atime, mtime) {
            f_guard('utimesSync', target);
            const hit = f_entryOf(target);
            if (!hit || !(hit.parent.files.has(hit.name) || hit.parent.dirs.has(hit.name)))
                f_fail('ENOENT', 'utime', target); // 真实 utimes 的 syscall 标签为 utime
            // 卷内文件更新 mtimeMs；目录无时间面（f_statTimes 目录恒纪元 0 口径不变），记为 no-op。
            if (hit.parent.files.has(hit.name))
                hit.parent.files.get(hit.name).mtimeMs = f_timeMsOf(mtime, 'mtime');
        },
        // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
        rmSync(target, options = {}) {
            f_guard('rmSync', target);
            const hit = f_entryOf(target);
            if (!hit || !(hit.parent.dirs.has(hit.name) || hit.parent.files.has(hit.name))) {
                if (!options.force)
                    f_fail('ENOENT', 'lstat', target); // 真实 rm 先 lstat 探测目标，缺失按 lstat 口径报错
                return;
            }
            if (hit.parent.dirs.has(hit.name) && !options.recursive) f_fail('ERR_FS_EISDIR', 'rm', target);
            hit.parent.dirs.delete(hit.name);
            hit.parent.files.delete(hit.name);
        },
        // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
        rmdirSync(target) {
            f_guard('rmdirSync', target);
            const hit = f_entryOf(target);
            if (!hit || !hit.parent.dirs.has(hit.name))
                f_fail(hit && hit.parent.files.has(hit.name) ? 'ENOTDIR' : 'ENOENT', 'rmdir', target);
            const node = hit.parent.dirs.get(hit.name);
            if (node.dirs.size || node.files.size)
                f_fail('ENOTEMPTY', 'rmdir', target);
            hit.parent.dirs.delete(hit.name);
        },
        // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
        unlinkSync(target) {
            f_guard('unlinkSync', target);
            const hit = f_entryOf(target);
            if (!hit || !hit.parent.files.has(hit.name))
                f_fail(hit && hit.parent.dirs.has(hit.name) ? 'EISDIR' : 'ENOENT', 'unlink', target);
            hit.parent.files.delete(hit.name);
        },
        // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
        renameSync(from, to) {
            f_guard('renameSync', from);
            const src = f_entryOf(from), dst = f_entryOf(to);
            if (!src || !(src.parent.dirs.has(src.name) || src.parent.files.has(src.name)))
                f_fail('ENOENT', 'rename', from);
            if (!dst)
                f_fail('ENOENT', 'rename', to);
            const srcIsDir = src.parent.dirs.has(src.name);
            // 覆盖口径与真实 rename(2) 一致：目录落到既有文件 ENOTDIR；文件落到既有目录 EISDIR；
            // 目录落到非空目录 ENOTEMPTY；文件覆盖文件、目录并入空目录均静默替换
            if (dst.parent.files.has(dst.name)) {
                if (srcIsDir)
                    f_fail('ENOTDIR', 'rename', to);
                dst.parent.files.delete(dst.name);
            }
            if (dst.parent.dirs.has(dst.name)) {
                if (!srcIsDir)
                    f_fail('EISDIR', 'rename', to);
                const target = dst.parent.dirs.get(dst.name);
                if (target.dirs.size || target.files.size)
                    f_fail('ENOTEMPTY', 'rename', to);
                dst.parent.dirs.delete(dst.name);
            }
            if (src.parent.files.has(src.name)) {
                dst.parent.files.set(dst.name, src.parent.files.get(src.name));
                src.parent.files.delete(src.name);
                return;
            }
            dst.parent.dirs.set(dst.name, src.parent.dirs.get(src.name));
            src.parent.dirs.delete(src.name);
        },
        // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
        copyFileSync(from, to, mode = 0) {
            f_guard('copyFileSync', from);
            // 卷内口径与真实 copyfile(2) 一致：源缺失 ENOENT、EXCL 目标已存在 EEXIST，
            // syscall 均为 copyfile（跨边界路径由 f_copyFromReal 组装同口径错误）
            if (!impl.existsSync(from))
                f_fail('ENOENT', 'copyfile', from);
            if ((mode & fs.constants.COPYFILE_EXCL) && impl.existsSync(to))
                f_fail('EEXIST', 'copyfile', to);
            const content = impl.readFileSync(from);
            impl.writeFileSync(to, content);
        },
        // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
        cpSync(from, to) {
            f_guard('cpSync', from);
            if (!impl.existsSync(from))
                f_fail('ENOENT', 'cp', from);
            if (impl.statSync(from).isDirectory()) {
                impl.mkdirSync(to, { recursive: true });
                for (const name of impl.readdirSync(from))
                    impl.cpSync(path.join(String(from), name), path.join(String(to), name));
                return;
            }
            impl.writeFileSync(to, impl.readFileSync(from));
        },
        // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
        accessSync(target) {
            f_guard('accessSync', target);
            if (!impl.existsSync(target))
                f_fail('ENOENT', 'access', target);
        },
        // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
        realpathSync(target) {
            f_guard('realpathSync', target);
            // 语义与原生一致：逐段解析符号链接（含中间目录段与末段链接链，40 层上限防循环），
            // 每个前缀必须存在（缺失 ENOENT、链接目录中夹文件 ENOTDIR），返回解析后的绝对路径。
            let names = f_split(path.resolve(String(target))), node = root, links = 0;
            for (let i = 0; i < names.length; i++) {
                const name = names[i], file = node.files.get(name), dir = node.dirs.get(name);
                if (file?.symlink !== undefined) {
                    if (++links > 40)
                        f_fail('ELOOP', 'realpath', target);
                    const parent = path.sep + names.slice(0, i).join(path.sep);
                    names = [...f_split(path.resolve(parent, file.symlink)), ...names.slice(i + 1)];
                    node = root;
                    i = -1;
                }
                else if (dir) {
                    node = dir;
                }
                else if (file) {
                    if (i < names.length - 1)
                        f_fail('ENOTDIR', 'realpath', target);
                    return path.sep + names.join(path.sep);
                }
                else {
                    f_fail('ENOENT', 'lstat', target);
                }
            }
            return path.sep + names.join(path.sep);
        },
        // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
        chmodSync() { /* 内存卷无权限语义：记账为 no-op */ },
        // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
        symlinkSync(target, linkPath) {
            f_guard('symlinkSync', linkPath);
            const hit = f_entryOf(linkPath);
            if (!hit || hit.parent.dirs.has(linkPath === undefined ? undefined : hit.name))
                f_fail('ENOENT', 'symlink', linkPath);
            hit.parent.files.set(hit.name, { data: Buffer.alloc(0), mtimeMs: Date.now(), symlink: String(target) });
        },
        // 私有：读取链接本身，避免卸载时跟随目标而误删无关命令。
        readlinkSync(target, options) {
            f_guard('readlinkSync', target);
            const hit = f_statEntry(target, true, 'readlink');
            if (hit.kind !== 'symlink') f_fail('EINVAL', 'readlink', target);
            const encoding = typeof options === 'string' ? options : options?.encoding;
            return encoding === 'buffer' ? Buffer.from(hit.file.symlink) : Buffer.from(hit.file.symlink).toString(encoding || 'utf8');
        },
        // 最小 fd 面：serveCmd 冷启动经 fs.openSync(logFile,'a') 拿 stdio fd——内存卷按打开即建
        // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
        openSync(target, flags = 'r') {
            f_guard('openSync', target);
            const hit = f_entryOf(target);
            if (!hit)
                f_fail('ENOENT', 'open', target);
            if (flags.includes('x') && (hit.parent.files.has(hit.name) || hit.parent.dirs.has(hit.name)))
                f_fail('EEXIST', 'open', target);
            if ((flags.includes('a') || flags.includes('w')) && !hit.parent.files.has(hit.name) && !hit.parent.dirs.has(hit.name))
                hit.parent.files.set(hit.name, { data: Buffer.alloc(0), mtimeMs: Date.now() });
            if (!hit.parent.files.has(hit.name))
                f_fail(hit.parent.dirs.has(hit.name) ? 'EISDIR' : 'ENOENT', 'open', target);
            if (flags.includes('w')) hit.parent.files.set(hit.name, { data: Buffer.alloc(0), mtimeMs: Date.now() });
            const fd = ++fdSeq;
            fds.set(fd, { file: String(target), flags: String(flags || 'r') }); // 记录 flags：fd 写入按 open 语义落点
            return fd;
        },
        // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
        closeSync(fd) {
            if (!fds.delete(fd))
                f_fail('EBADF', 'close', String(fd));
        },
        // 定位读：按 position 从卷内文件整体内容切片回填（显式 position 为唯一支持形态——
        // lite fd 不维护游标，position 缺省按 0 起；增量日志按字节偏移读即此口径）。
        // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
        readSync(fd, buffer, offset = 0, length = buffer.length - offset, position = null) {
            const state = fd === 0 ? f_stdinRecord() : fds.get(fd);
            if (!state)
                f_fail('EBADF', 'read', String(fd));
            const data = state.data !== undefined ? state.data : impl.readFileSync(state.file);
            const start = Math.max(0, Number(position ?? 0));
            const taken = data.subarray(start, Math.min(start + length, data.length));
            taken.copy(buffer, offset);
            return taken.length;
        },
        // fd 登记查询：fd 0 看「在途命令暂存或测试槽位任一存在」，其余 fd 查卷内登记——
        // 门面据此把整条操作落内存实现（未登记走透传或标准描述符 EBADF 门禁）。
        // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
        f_fdInUse(fd) {
            if (fd === 0) {
                const scope = f_stdinScope?.();
                if (scope !== undefined && stagedStdins.has(scope)) return true;
                return fds.has(0);
            }
            return fds.has(fd);
        },
        // fd 0 管道型暂存（i_stageStdin 分派）：读侧经 readFileSync/readSync 整型分支消费，
        // 写侧 EBADF（只读管道语义）。带运行令牌（scope）登记进按命令隔离的暂存表——并发
        // 虚拟命令各存各的输入；不带令牌（测试协作面）写 fds 的 0 号槽位，最后暂存生效。
        // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
        f_stageStdin(data, scope) {
            if (scope === undefined) fds.set(0, { data, flags: 'r' });
            else stagedStdins.set(scope, { data, flags: 'r' });
        },
        // 释放 fd 0 暂存：带令牌只释放自己的记录（并发命令互不影响），不带令牌清测试槽位。
        // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
        f_releaseStdin(scope) {
            if (scope === undefined) fds.delete(0);
            else stagedStdins.delete(scope);
        },
        // 最小读流（零依赖）：on/pipe 消费面，整体缓冲一跳推 data、再推 end——不背压不切片；
        // 不引 node:events，保持 lite-fs 仅依赖 node:fs/node:path（可进模块白名单受控环境）。
        // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
        createReadStream(target) {
            const listeners = new Map();
            // 私有方法：仅在本文件实现中使用，不导出。
            const f_emit = (event, ...values) => { for (const fn of listeners.get(event) ?? []) fn(...values); };
            const stream = {
                // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
                on(event, fn) { listeners.set(event, [...(listeners.get(event) ?? []), fn]); return stream; },
                // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
                pipe(dest) {
                    stream.on('data', (chunk) => dest.write(chunk));
                    stream.on('end', () => dest.end());
                    return stream;
                },
            };
            queueMicrotask(() => {
                try {
                    f_emit('data', impl.readFileSync(target));
                    f_emit('end');
                }
                catch (error) {
                    f_emit('error', error);
                }
            });
            return stream;
        },
        // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
        f_cancelPending() {
            unloadError = Object.assign(new Error('lite-fs 内存卷已卸载'), { code: 'ABORT_ERR', name: 'AbortError' });
            for (const cancel of pending) cancel(unloadError);
        },
        f_runAsync,
        inject(fault) {
            // code（按 f_fail 组标准文案）或 error（预制错误实例，调用方自定文案与字段）二选一
            if (fault?.wait !== undefined && typeof fault.wait?.then !== 'function')
                throw new TypeError('lite-fs 注入的 wait 必须是 Promise');
            if (!fault?.wait && !(typeof fault?.code === 'string' && fault.code) && !(fault?.error instanceof Error))
                throw new Error('lite-fs 注入必须指定错误 code（如 EACCES / EIO / ENOSPC）或预制 error 实例，也可提供 wait Promise');
            faults.push(fault);
            return () => {
                const at = faults.indexOf(fault);
                if (at !== -1)
                    faults.splice(at, 1);
            };
        },
    };
    // 私有方法：stat 时间面与真实 fs.Stats 同构——mtime/atime/birthtime/ctime 为 Date、
    // *Ms 为数值（业务侧 st.mtime.toISOString() 等消费依赖 Date 形态）；卷内无独立访问/
    // 变更时钟，四路同源 mtimeMs（目录缺省纪元 0）。
    const f_statTimes = (mtimeMs) => {
        return {
            mtimeMs, atimeMs: mtimeMs, birthtimeMs: mtimeMs, ctimeMs: mtimeMs,
            mtime: new Date(mtimeMs), atime: new Date(mtimeMs), birthtime: new Date(mtimeMs), ctime: new Date(mtimeMs),
        };
    };
    // 私有方法：stat 路径解析——逐段行走（符号链接中段与末段按真实语义处理），回传最终条目。
    // 与 f_readFileData 同构，但错误 syscall 按 stat/lstat 口径、末段链接按 linkOnly 决定是否解析。
    const f_statEntry = (target, linkOnly, syscall) => {
        let names = f_split(target), node = root, links = 0;
        for (let i = 0; i < names.length; i++) {
            const name = names[i], file = node.files.get(name);
            if (file?.symlink !== undefined) {
                if (linkOnly && i === names.length - 1)
                    return { kind: 'symlink', file };
                if (++links > 40) f_fail('ELOOP', syscall, target);
                const parent = path.sep + names.slice(0, i).join(path.sep);
                names = f_split(path.resolve(parent, file.symlink, ...names.slice(i + 1)));
                node = root;
                i = -1;
            } else if (file) {
                if (i < names.length - 1) f_fail('ENOTDIR', syscall, target);
                return { kind: 'file', file };
            } else {
                const next = node.dirs.get(name);
                if (!next) f_fail('ENOENT', syscall, target);
                node = next;
            }
        }
        return { kind: 'dir', node };
    };
    // 私有方法：仅在本文件实现中使用，不导出。
    const f_stat = (target, linkOnly, options) => {
        f_guard(linkOnly ? 'lstatSync' : 'statSync', target);
        const syscall = linkOnly ? 'lstat' : 'stat';
        let hit;
        try { hit = f_statEntry(target, linkOnly, syscall); }
        catch (error) {
            if (options?.throwIfNoEntry === false && error.code === 'ENOENT') return undefined;
            throw error;
        }
        if (hit.kind === 'symlink')
            // lstat 末段链接：不解析目标，size 为目标字符串字节长（对齐真实 lstat）
            return {
                isFile: () => false, isDirectory: () => false, isSymbolicLink: () => true,
                size: Buffer.byteLength(String(hit.file.symlink)), ...f_statTimes(0),
            };
        if (hit.kind === 'file') {
            const file = hit.file;
            const times = f_statTimes(file.mtimeMs);
            return {
                isFile: () => true, isDirectory: () => false, isSymbolicLink: () => false,
                size: file.data.length, ...times,
            };
        }
        return {
            isFile: () => false, isDirectory: () => true, isSymbolicLink: () => false,
            size: 0, ...f_statTimes(0),
        };
    };
    let fdSeq = 100;
    const fds = new Map();
    // fd 0 的按命令暂存表（并发隔离）：键为虚拟命令运行令牌（lite-cmd-node 的运行对象，
    // 不透明），登记与释放由 lite-cmd-node 经 i_stageStdin(data, scope) / i_releaseStdin(scope)
    // 完成——旧实现全局只有一个 0 号槽位、依赖「虚拟命令串行执行」假定，并发时先行命令的
    // 释放会让晚到命令读不到自己的输入（进而透传真实 stdin 挂死）。测试协作面
    // t_stageStdin / t_releaseStdin 不带令牌，仍走 fds 的 0 号槽位。
    const stagedStdins = new Map();
    // fd 0 当前生效记录：在途命令自己的暂存优先（命令内读自己的输入），无在途命令或其
    // 暂存缺失时回落测试槽位；都没有即未登记（EBADF）。
    const f_stdinRecord = () => {
        const scope = f_stdinScope?.();
        if (scope !== undefined) {
            const staged = stagedStdins.get(scope);
            if (staged) return staged;
        }
        return fds.get(0);
    };
    return {
        impl,
        // 从排除目录读取源码，产物仍写入内存卷；故障规则沿用 copyFileSync 的源路径口径。
        f_copyFromReal(source, target, flags = 0) {
            f_guard('copyFileSync', source);
            let content;
            try { content = fs.readFileSync(source); }
            catch (error) { error.syscall = 'copyfile'; error.dest = target; throw error; }
            if ((flags & fs.constants.COPYFILE_EXCL) && impl.existsSync(target)) {
                const error = new Error(`EEXIST: file already exists, copyfile '${source}' -> '${target}'`);
                Object.assign(error, { code: 'EEXIST', syscall: 'copyfile', path: source, dest: target });
                throw error;
            }
            return impl.writeFileSync(target, content);
        },
        // 持久根支撑：子树快照（卷销毁前留存；不存在为 null）与植入（新卷恢复；父链按需补建）
        // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
        f_snapshotOf(target) {
            const node = f_dirOf(target);
            return node ? f_cloneNode(node) : null;
        },
        // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
        f_plant(target, node) {
            const names = f_split(target);
            const name = names.pop();
            let cursor = root;
            for (const seg of names) {
                let next = cursor.dirs.get(seg);
                if (!next) {
                    next = { dirs: new Map(), files: new Map() };
                    cursor.dirs.set(seg, next);
                }
                cursor = next;
            }
            cursor.dirs.set(name, f_cloneNode(node));
        },
    };
};

let f_memory = null; // 未设置 → 默认实现（真实 node:fs 全量转发）；{ impl, list }

// 持久根：跨卷复位存活的子树登记（模块级，与卷实例无关）——unmock 时把卷内各持久根子树
// 快照存模块级存储，mock 建新卷后恢复；可在任何时刻登记（未 mock 时只是登记，无副作用）
const f_persistentRoots = new Set();
const f_persistentSnapshots = new Map(); // root → 快照节点（null = 上次卷内不存在该根）
// 私有：配置跨卷保留目录，由门面的 markPersistent 属性公开。
const f_markPersistent = (root) => {
    f_persistentRoots.add(path.resolve(String(root)));
};

// fd 0 在途作用域解析器：由 lite-cmd-node 导入时经 i_bindStdinScope 登记（包内协作，
// 依赖倒置——解析器内部用虚拟命令执行上下文找出当前在途命令的运行令牌，lite-fs 保持
// 仅依赖 node:fs/node:path 以进模块白名单受控环境，不引 node:async_hooks）。解析器在
// fd 0 读面被调用，无在途命令时返回 undefined。
let f_stdinScope = null;
export function i_bindStdinScope(resolve) {
    f_stdinScope = typeof resolve === 'function' ? resolve : null;
}

// 包内协作：把 spawn 输入暂存为 fd 0（管道型记录），供虚拟命令内 fs.readFileSync(0) 同步
// 读取；scope 为命令运行令牌（按命令隔离，见 impl.f_stageStdin），省略时写全局测试槽位。
// 仅 mock 生效期有意义，未 mock 时为 no-op。供 lite-cmd-node 等包内模块调用。
export function i_stageStdin(data, scope) {
    if (!f_memory) return;
    f_memory.impl.f_stageStdin(Buffer.from(data ?? Buffer.alloc(0)), scope);
}

// 包内协作：释放 fd 0 暂存（虚拟命令结束时带自己的运行令牌调用，只释放自己的记录，
// 防跨运行残留且不影响其他在途命令）；省略 scope 清全局测试槽位；未 mock 时为 no-op。
export function i_releaseStdin(scope) {
    if (!f_memory) return;
    f_memory.impl.f_releaseStdin(scope);
}

// 测试专用：fd 0 暂存与释放的测试协作面——测试直接装配虚拟命令输入、收尾复位用；生产代码
// 禁止使用（生产经 i_stageStdin / i_releaseStdin 包内协作，不引用本对）。
export function t_stageStdin(data) {
    return i_stageStdin(data);
}

export function t_releaseStdin() {
    return i_releaseStdin();
}

// 私有：建立内存卷，由门面的 t_mock 属性供测试使用。
const f_mock = ({ exclude } = {}) => {
    if (f_memory)
        return facade;
    if (!Array.isArray(exclude) || !exclude.length)
        throw new Error('lite-fs.t_mock 需要非空 exclude：声明排除目录（系统本体留在真实 fs），其余全落内存卷');
    f_memory = f_createMemoryFs();
    f_memory.list = exclude.map(entry => path.resolve(String(entry)));
    for (const [rootPath, snapshot] of f_persistentSnapshots) {
        if (snapshot) f_memory.f_plant(rootPath, snapshot); // 持久根恢复：其余内容清零由世界自播种
    }
    return facade;
};
// 私有：释放内存卷，由门面的 t_unmock 属性供测试使用。
const f_unmock = () => {
    if (f_memory) {
        f_memory.impl.f_cancelPending();
        for (const rootPath of f_persistentRoots)
            f_persistentSnapshots.set(rootPath, f_memory.f_snapshotOf(rootPath));
    }
    f_memory = null;
};
// 私有：配置故障，由门面的 t_inject 属性供测试使用。
const f_inject = (fault) => {
    if (!f_memory)
        throw new Error('lite-fs.t_inject 需先 t_mock() 设置内存实现');
    return f_memory.impl.inject(fault);
};
// 作用域判定：目标不在任何排除目录内（排除目录本身或其子路径除外）即走内存卷——
// 越界写不可能穿透真实磁盘
// 私有方法：仅在本文件实现中使用，不导出。
const f_scoped = (target) => {
    if (typeof target !== 'string')
        return false;
    const resolved = path.resolve(target);
    return !f_memory.list.some(entry => resolved === entry || resolved.startsWith(entry + path.sep));
};

// 作用域自省：路径当前是否落在真实磁盘透传域——未 mock 时全量真实；mock 后仅排除目录
//（声明为系统本体的目录）及其子路径透传，其余走内存卷。测试通过 t_isPassthrough 查询路径
// 归属；不检查文件存在性，不改变文件访问方式，也不绕过卷写边界。
// 私有：查询当前文件系统作用域。
const f_isPassthrough = (target) => {
    if (!f_memory)
        return true;
    return !f_scoped(target);
};

// 内部：命令实现写产物前核对作用域，禁止把模拟安装写进真实排除目录。
export function i_isMemoryPath(target) { return f_memory !== null && f_scoped(String(target)); }

// 内部：不透明的当前内存世界标识，供命令登记随卷复位失效，不允许消费方操作卷实现。
export function i_memoryToken() { return f_memory; }

// 异步门面只对卷内读写应用等待规则，排除目录继续交给原生 fs。
const f_asyncTarget = (target) => target instanceof URL && target.protocol === 'file:' ? fileURLToPath(target) : target;
const f_asyncInMemory = (target) => f_memory && f_scoped(f_asyncTarget(target));
// 私有：内存卷生效期，未登记的标准描述符（0/1/2）的 EBADF——文案与字段和内存实现 f_fail
// 同口径（stdin 协议类黑盒是只读管道，标准流在 mock 世界没有对应物，一律不得透传真实
// stdio：丢暂存的 readFileSync(0) 透传真实 stdin 会同步阻塞永不返回，测试进程挂死）。
const f_ebadfStdio = (fd, syscall) => {
    const error = new Error(`EBADF: ${syscall} 失败（lite-fs 内存卷）：${fd}`);
    error.code = 'EBADF';
    error.syscall = syscall;
    error.path = String(fd);
    throw error;
};
// 私有：fd 面的 syscall 标签（与内存实现既有口径一致）；未列出的按去掉 Sync 后缀取。
const f_fdSyscallLabels = new Map([
    ['readFileSync', 'read'], ['readSync', 'read'],
    ['writeFileSync', 'write'], ['writeSync', 'write'], ['appendFileSync', 'write'],
    ['closeSync', 'close'], ['fstatSync', 'fstat'], ['ftruncateSync', 'ftruncate'],
    ['fsyncSync', 'fsync'], ['fdatasyncSync', 'fdatasync'], ['fchmodSync', 'fchmod'],
    ['fchownSync', 'fchown'], ['futimesSync', 'futimes'], ['readvSync', 'readv'], ['writevSync', 'writev'],
]);
// 私有：mock 生效期整型首参是否为「未登记的标准描述符」。0/1/2 是进程级标准流，mock 世界
// 没有对应物；其余未登记的整数 fd（mock 前经真实 fs 打开、mock 后仍在使用的描述符等）
// 内存卷不追踪，保持透传——真实打开的文件读写照旧。
const f_isUnregisteredStdio = (fd) => f_memory !== null
    && Number.isInteger(fd) && (fd === 0 || fd === 1 || fd === 2)
    && !f_memory.impl.f_fdInUse(fd);
const f_asyncFile = async (op, target, ...args) => {
    if (!f_asyncInMemory(target)) {
        // 未登记标准描述符不落真实 fs（异步 readFile(0) 透传会让事件循环等真实 stdin 到 EOF）
        if (f_isUnregisteredStdio(target)) f_ebadfStdio(target, op === 'readFile' ? 'read' : 'write');
        return fs.promises[op](target, ...args);
    }
    const { impl } = f_memory;
    const resolved = path.resolve(f_asyncTarget(target));
    const options = op === 'readFile' ? args[0] : args[1];
    return impl.f_runAsync(op, resolved, () => {
        const flag = op === 'readFile' ? 'r' : 'w';
        if (options?.flag !== undefined && options.flag !== flag)
            throw new Error(`lite-fs 内存实现未覆盖 ${op} 的 flag: ${options.flag}`);
        if (op === 'readFile') return impl.readFileSync(resolved, options);
        const encoding = typeof options === 'string' ? options : options?.encoding;
        const data = typeof args[0] === 'string' ? Buffer.from(args[0], encoding) : args[0];
        return impl.writeFileSync(resolved, data);
    }, options?.signal);
};
const f_asyncOperations = new Set(['readFile', 'writeFile']);
const f_promises = new Proxy(fs.promises, {
    get(target, prop) {
        if (f_asyncOperations.has(prop)) return (...args) => f_asyncFile(prop, ...args);
        return Reflect.get(target, prop);
    },
});

const facade = new Proxy({}, {
    // 私有实现：由本文件的公共门面或执行层分派，不单独导出。
    get(_target, prop) {
        if (typeof prop === 'symbol')
            return Reflect.get(fs, prop);
        if (prop === 't_mock')
            return f_mock;
        if (prop === 't_isPassthrough') // 测试专用：查询路径是否位于真实透传域
            return f_isPassthrough;
        if (prop === 't_unmock')
            return f_unmock;
        if (prop === 't_inject')
            return f_inject;
        if (prop === 'isMocked') // 外部方法：查询 mock 状态，允许所有调用方使用；状态自省：其他 lite 门面（如世界装配层判定骨架写入不落真实磁盘的前置条件）
            return () => f_memory !== null;
        if (prop === 'markPersistent') // 外部方法：配置持久根，允许所有调用方使用；持久根登记：跨卷复位存活的通用机制（lite-fs 不认识具体根）
            return f_markPersistent;
        // 私有方法不经代理泄露：除上述公共配置外，仅转发原生 fs 的接口。
        if (!(prop in fs))
            return undefined;
        if (!f_memory)
            return fs[prop];
        if (prop === 'promises')
            return f_promises;
        if (f_asyncOperations.has(prop))
            return (...args) => {
                if (!f_asyncInMemory(args[0])) {
                    // 与 promises 面同口径：mock 生效期未登记标准描述符不落真实 fs
                    if (f_isUnregisteredStdio(args[0])) f_ebadfStdio(args[0], prop === 'readFile' ? 'read' : 'write');
                    return fs[prop](...args);
                }
                const callback = args.pop();
                if (typeof callback !== 'function') throw new TypeError('lite-fs 异步操作需要回调函数');
                f_asyncFile(prop, ...args).then(value => {
                    queueMicrotask(() => {
                        if (prop === 'readFile') callback(null, value);
                        else callback(null);
                    });
                }, error => queueMicrotask(() => callback(error)));
            };
        if (prop === 'constants')
            return fs.constants;
        const memoryFn = typeof f_memory.impl[prop] === 'function' ? f_memory.impl[prop] : null;
        const realFn = typeof fs[prop] === 'function' ? fs[prop] : null;
        if (!memoryFn && !realFn)
            return fs[prop];
        return (...args) => {
            // URL 路径参数归一：真实 fs 接受 file: URL 对象（readFileSync(new URL(...)) 是
            // 配置守护的约定读取形态），mock 分派与内存实现统一转为真实路径字符串——
            // 门面身份契约：mock 与未 mock 对同一调用行为一致，URL 不再被误当无路径参数
            // 落进内存卷（file:///... 字符串永远不在卷内，读必 ENOENT）。
            if (args[0] instanceof URL && args[0].protocol === 'file:') {
                args = [fileURLToPath(args[0]), ...args.slice(1)];
            }
            if (prop === 'copyFileSync' && typeof args[0] === 'string' && typeof args[1] === 'string' && !f_scoped(args[0]) && f_scoped(args[1])) {
                return f_memory.f_copyFromReal(...args);
            }
            // fd 首参操作（writeFileSync/closeSync 等以整型 fd 开头）：fd 在内存卷登记则整条
            // 操作落内存实现——否则数据载荷（字符串）会被误判为根外路径，透传真实 fs 拿
            // 虚拟 fd 写出 EBADF。未登记时按描述符分流：标准流 0/1/2 是进程级标准流，mock
            // 世界没有对应物，一律 EBADF 拒绝（不透传真实 stdio——并发虚拟命令丢暂存的
            // readFileSync(0) 若透传真实 stdin 会同步阻塞永不返回，挂死根因）；其余未登记
            // 的整数 fd（mock 前经真实 fs 打开、mock 后仍在使用的描述符）内存卷不追踪，
            // 按原样走真实 fs，真实打开的文件读写照旧
            if (Number.isInteger(args[0])) {
                if (f_memory?.impl.f_fdInUse(args[0])) {
                    if (!memoryFn)
                        throw new Error(`lite-fs 内存实现未覆盖 fd 操作 fs.${String(prop)}——补充实现`);
                    return memoryFn(...args);
                }
                if (f_isUnregisteredStdio(args[0])) f_ebadfStdio(args[0], f_fdSyscallLabels.get(prop) ?? String(prop).replace(/Sync$/, ''));
                return realFn ? realFn(...args) : fs[prop](...args);
            }
            // 作用域判定按首个路径参数：readFileSync 的 encoding、flags 等字符串载荷不是路径，
            // 混入判定会让排除目录内的文件被误路由进内存卷（黑名单模式下 'utf8' 恒视为卷内
            // 路径）；多路径操作（rename/copy/cp）同样按首个路径定作用域，跨界操作源需已在卷内。
            // 无路径参数的操作（fd 类已在上文分流）有内存实现则落内存卷。
            const scopeArg = prop === 'symlinkSync' ? args[1] : args[0];
            const pathArg = typeof scopeArg === 'string' ? scopeArg : null;
            if ((pathArg !== null && f_scoped(pathArg)) || (pathArg === null && memoryFn)) {
                if (!memoryFn)
                    throw new Error(`lite-fs 内存实现未覆盖根内操作 fs.${String(prop)}——补充实现，或确认该路径属于运行数据`);
                return memoryFn(...args);
            }
            // 根外是系统本体/用户文件：原样走真实 fs（模块源码、静态资源、mtime 探测等）
            return realFn ? realFn(...args) : fs[prop](...args);
        };
    },
});

export default facade;
