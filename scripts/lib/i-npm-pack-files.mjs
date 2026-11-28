// 方法隔离：f_ 表示文件私有；i_ 表示仅包内协作；t_ 表示仅测试代码可引用或调用；无前缀的接口允许所有调用方使用。
// 模拟 npm pack 的文件选择与读取。用 lite-fs 枚举文件，不跟随符号链接。
// 支持根清单的 files、各级忽略规则和基础内置规则，读取结果保留文件原始字节。
import path from 'node:path';
import ignore from 'ignore';
import minimatch from 'minimatch';

const f_excluded = new Set(['.git', '.svn', '.hg', 'CVS', 'node_modules', '.npmignore', '.gitignore', '.npmrc', '.DS_Store', 'npm-debug.log']);
const f_rootExcluded = new Set(['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml']);

function f_pattern(value) {
    if (typeof value !== 'string' || !value.trim()) throw new Error('package.json files 需要非空字符串');
    const include = !value.startsWith('!');
    const input = include ? value : value.slice(1);
    const relative = input === '.' || input === './' ? '**' : input.replace(/^\.\//, '').replace(/^\/|\/$/g, '');
    if (!relative || relative.split('/').includes('..') || relative.includes('\\'))
        throw new Error('package.json files 路径无效：' + value);
    return { include, relative, glob: new minimatch.Minimatch(relative, { dot: true, nonegate: true, nocomment: true }) };
}

function f_localIgnore(fs, dir) {
    for (const name of ['.npmignore', '.gitignore']) {
        const file = path.join(dir, name);
        const stat = fs.lstatSync(file, { throwIfNoEntry: false });
        if (stat?.isFile()) return ignore().add(fs.readFileSync(file, 'utf8'));
    }
    return undefined;
}

function f_walk(fs, root, relative, parents, rules, config, files) {
    const dir = path.join(root, relative);
    const matcher = (!relative && config.patterns) ? undefined : f_localIgnore(fs, dir);
    const active = matcher ? [...rules, { prefix: relative ? relative.length + 1 : 0, matcher }] : rules;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (f_excluded.has(entry.name) || (!relative && f_rootExcluded.has(entry.name))) continue;
        if (entry.name.startsWith('._') || entry.name.endsWith('.orig') || /^\..*\.swp$/.test(entry.name)) continue;
        const name = relative ? relative + '/' + entry.name : entry.name;
        if (name === config.output) continue;
        if (entry.isDirectory()) {
            f_walk(fs, root, name, [...parents, name], active, config, files);
        } else if (entry.isFile()) {
            const required = config.required.has(name) || (!relative && /^(readme|licen[cs]e|copying)(\.[^~$]+)?$/i.test(name));
            let included = !config.patterns;
            for (const { include, glob } of config.patterns ?? []) {
                if (glob.match(name) || parents.some(parent => glob.match(parent))) included = include;
            }
            let ignored = false;
            for (const { prefix, matcher: rule } of active) {
                const matching = rule.test(name.slice(prefix));
                if (matching.ignored || matching.unignored) ignored = matching.ignored;
            }
            if (required || (included && !ignored)) files.set(name, fs.readFileSync(path.join(root, name)));
        }
    }
}

// 内部：返回包内相对路径及其字节，供命令生成文件清单和快照。
export function i_npmPackFiles(fs, root, pkg, bins, target) {
    if (pkg.files !== undefined && !Array.isArray(pkg.files)) throw new Error('package.json files 需要数组');
    const entries = pkg.files?.map(f_pattern);
    const required = new Set(['package.json', ...Object.values(bins), pkg.main, pkg.browser]
        .filter(value => typeof value === 'string').map(value => value.replace(/^\.\//, '')));
    const patterns = entries?.filter(({ include, relative }) => {
        // files 中明确写出的普通文件与入口文件一样保留，目录和通配模式仍应用子目录忽略规则。
        if (!include || !fs.lstatSync(path.join(root, relative), { throwIfNoEntry: false })?.isFile()) return true;
        required.add(relative);
        return false;
    });
    const files = new Map();
    f_walk(fs, root, '', [], [], { patterns, required, output: path.relative(root, target).split(path.sep).join('/') }, files);
    return files;
}
