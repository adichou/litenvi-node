// 方法隔离：f_ 表示文件私有；i_ 表示仅包内协作；t_ 表示仅测试代码可引用或调用；无前缀的接口允许所有调用方使用。
// 解析启动脚本的路径处理子集。最终命令由内存子进程执行。
import path from 'node:path';
import { parse } from 'shell-quote';

// 内部：逐级处理链接，允许从内存安装目录进入已声明的真实源码目录。
export function i_shellPhysical(target, { fs, isMemoryPath }) {
    const absolute = path.resolve(target);
    if (!isMemoryPath(absolute)) return fs.realpathSync(absolute);
    let parts = absolute.split('/').filter(Boolean);
    let current = '/';
    let links = 0;
    while (parts.length) {
        const next = path.join(current, parts.shift());
        if (fs.lstatSync(next).isSymbolicLink()) {
            if (++links > 40) throw new Error('Shell 路径的符号链接层数过多');
            const rewritten = path.resolve(current, fs.readlinkSync(next), ...parts);
            if (!isMemoryPath(rewritten)) return fs.realpathSync(rewritten);
            parts = rewritten.split('/').filter(Boolean);
            current = '/';
        } else current = next;
    }
    return current;
}

// 私有：取配对的命令替换结束位置，忽略引号内的括号。
function f_substitutionEnd(source, start) {
    let delimiter = '';
    for (let index = start; index < source.length; index++) {
        const char = source[index];
        if (char === '\\' && delimiter !== "'") { index++; continue; }
        if (char === '$' && source[index + 1] === '(' && delimiter !== "'") {
            index = f_substitutionEnd(source, index + 2);
        } else if (char === ')' && !delimiter) return index;
        else if (char === delimiter) delimiter = '';
        else if (!delimiter && (char === "'" || char === '"')) delimiter = char;
    }
    throw new Error('未结束的 Shell 命令替换');
}

// 私有：命令替换限于无副作用的路径命令与子 Shell 局部 cd。
function f_capture(words, state, scope) {
    const groups = [[]];
    for (const item of words) {
        if (item?.op === '&&') groups.push([]);
        else if (typeof item === 'string') groups.at(-1).push(item);
        else throw new Error('不支持此 Shell 命令替换操作符');
    }
    const { fs } = state;
    let cwd = state.cwd, output = '';
    for (const args of groups) {
        const [program, operand] = args[0] === 'CDPATH=' ? args.slice(1) : args;
        if (program === 'cd' && operand) {
            try {
                cwd = i_shellPhysical(path.resolve(cwd, operand), state);
                if (!fs.statSync(cwd).isDirectory()) { scope.failed = true; return ''; }
            } catch (error) {
                if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
                scope.failed = true;
                return '';
            }
        } else if (program === 'pwd' && (!operand || operand === '-P')) output = operand ? i_shellPhysical(cwd, state) : cwd;
        else if (program === 'dirname' && operand) output = path.dirname(operand);
        else if (program === 'readlink' && operand) {
            try { output = fs.readlinkSync(path.resolve(cwd, operand)); }
            catch { scope.failed = true; return ''; }
        } else throw new Error('不支持此 Shell 命令替换: ' + program);
    }
    return output;
}

// 私有：替换值经环境绑定进入 tokenizer，路径和参数内容不会作为 Shell 语法重新解析。
function f_words(source, state, scope = { failed: false }) {
    let delimiter = '', expanded = '';
    const replacements = new Map();
    for (let index = 0; index < source.length; index++) {
        const char = source[index];
        if (char === '\\' && delimiter !== "'") { expanded += char + (source[++index] || ''); continue; }
        if (char === '$' && source[index + 1] === '(' && delimiter !== "'") {
            const end = f_substitutionEnd(source, index + 2);
            const name = '__litenvi_substitution_' + index;
            replacements.set(name, f_capture(f_words(source.slice(index + 2, end), state, scope), state, scope));
            expanded += '$' + '{' + name + '}';
            index = end;
            continue;
        }
        if (char === delimiter) delimiter = '';
        else if (!delimiter && (char === "'" || char === '"')) delimiter = char;
        expanded += char;
    }
    if (delimiter) throw new Error('未闭合的 Shell 字符串');
    return parse(expanded, name => replacements.get(name) ?? state.vars[name] ?? '');
}

// 私有：赋值保留路径中的空格，返回命令替换的退出状态。
function f_assign(text, state) {
    const match = /^([A-Za-z_]\w*)=(.*)$/.exec(text);
    if (!match) throw new Error('不支持的 Shell 赋值: ' + text);
    const scope = { failed: false };
    const value = f_words(match[2], state, scope);
    if (value.length > 1 || value.some(item => typeof item !== 'string')) throw new Error('无效的 Shell 赋值: ' + text);
    state.vars[match[1]] = value[0] ?? '';
    return !scope.failed;
}

// 私有：查找匹配的复合语句结束行，支持嵌套同类语句。
function f_end(lines, index, start, end) {
    let depth = 1;
    while (++index < lines.length) {
        if (start.test(lines[index])) depth++;
        if (end.test(lines[index]) && --depth === 0) return index;
    }
    throw new Error('Shell 复合语句未结束');
}

// 私有：处理路径分支，执行第一个匹配的分支。
function f_case(line, body, state) {
    const [value] = f_words(line.slice(5, -3).trim(), state);
    for (const clause of body) {
        const match = /^(\*|\/\*)\)\s*(.*?)\s*;;$/.exec(clause);
        if (!match) throw new Error('Shell case 仅支持绝对路径分支和默认分支');
        if (match[1] === '*' || String(value).startsWith('/')) {
            return f_walk(match[2] ? [match[2]] : [], state);
        }
    }
    return undefined;
}

// 私有：解析 while 的测试并判断链接；所有文件读取使用门面。
function f_linkCondition(line, state) {
    const match = /^while \[ -L (.+) \]; do$/.exec(line);
    if (!match) throw new Error('Shell while 仅支持符号链接测试');
    const [target] = f_words(match[1], state);
    try { return state.fs.lstatSync(path.resolve(state.cwd, target)).isSymbolicLink(); }
    catch (error) { if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false; throw error; }
}

// 私有：保留脚本错误输出和退出状态，供虚拟 Shell 最终执行。
function f_walk(lines, state) {
    for (let index = 0; index < lines.length; index++) {
        const line = lines[index];
        if (line.startsWith('case ') && line.endsWith(' in')) {
            const end = f_end(lines, index, /^case /, /^esac$/);
            const signal = f_case(line, lines.slice(index + 1, end), state);
            if (signal) return signal;
            index = end;
        } else if (line.startsWith('while ')) {
            const end = f_end(lines, index, /^while /, /^done$/);
            let iterations = 0;
            while (f_linkCondition(line, state)) {
                if (++iterations > 40) throw new Error('Shell 符号链接循环超过 40 层');
                const signal = f_walk(lines.slice(index + 1, end), state);
                if (signal === 'break') break;
                if (signal) return signal;
            }
            index = end;
        } else if (line.startsWith('if ')) {
            const end = f_end(lines, index, /^if /, /^fi$/);
            const match = /^if command -v ([\w.-]+) >\/dev\/null 2>&1; then$/.exec(line);
            if (!match) throw new Error('Shell if 仅支持 command -v 路径检查');
            if (state.resolve(match[1])) {
                const signal = f_walk(lines.slice(index + 1, end), state);
                if (signal) return signal;
            }
            index = end;
        } else if (line.startsWith('exec ')) {
            const forward = /\s+"\$@"$/.test(line);
            const words = f_words(forward ? line.slice(5).replace(/\s+"\$@"$/, '') : line.slice(5), state);
            if (!words.length || words.some(word => typeof word !== 'string')) throw new Error('无效的 Shell exec 参数');
            state.commands.push({ words: forward ? [...words, ...state.args] : words, redirects: [] });
            return 'exit';
        } else if (/^\w+=/.test(line)) {
            if (line.endsWith(' || {')) {
                const end = lines.indexOf('}', index + 1);
                if (end === -1) throw new Error('Shell 错误处理块未结束');
                if (!f_assign(line.slice(0, -5), state)) {
                    const signal = f_walk(lines.slice(index + 1, end), state);
                    if (signal) return signal;
                }
                index = end;
            } else if (line.endsWith(' || break')) {
                if (!f_assign(line.slice(0, -9), state)) return 'break';
            } else if (!f_assign(line, state)) throw new Error('Shell 路径命令失败');
        } else if (line.startsWith('echo ')) {
            const stderr = line.endsWith(' >&2');
            state.commands.push({ words: f_words(stderr ? line.slice(0, -4) : line, state), redirects: stderr ? [{ fd: 1, op: '>&', target: '2' }] : [] });
        } else if (/^exit \d+$/.test(line)) {
            state.commands.push({ words: line.split(/\s+/), redirects: [] });
            return 'exit';
        } else throw new Error('不支持的 Shell 启动脚本语句: ' + line);
    }
    return undefined;
}

// 内部：处理启动脚本的路径赋值、分支和链接循环，返回待执行命令组。
export function i_shellLauncher(source, { script, args, cwd, env, resolve, fs, isMemoryPath }) {
    const state = { cwd, args, resolve, fs, isMemoryPath, vars: Object.assign(Object.create(null), env, { 0: script }), commands: [] };
    const lines = source.split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith('#'));
    if (f_walk(lines, state) === 'break') throw new Error('Shell break 必须位于循环内');
    return state.commands.map(program => ({ condition: ';', programs: [program] }));
}
