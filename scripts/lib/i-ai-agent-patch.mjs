// 方法隔离：f_ 表示文件私有；i_ 表示仅包内协作；t_ 表示仅测试代码可引用或调用；无前缀的接口允许所有调用方使用。
// 包内补丁执行：解析 Agent 的结构化补丁，经调用方注入的文件门面读写；先校验全部文件，再施加变更。
// 支持 add/delete/update/move、顺序上下文块与 EOF 标记；不做模糊匹配，找不到上下文明确报错。
import path from 'node:path';
import { structuredPatch } from 'diff';

// 内部：生成宿主文件工具使用的统一差异块。
export function i_filePatch(filePath, before, after) {
  return structuredPatch(filePath, filePath, before, after, '', '').hunks;
}

// 私有：在当前位置之后定位唯一的完整行上下文，不猜测相似文本。
function f_find(lines, context, start, eof) {
  for (let at = start; at <= lines.length - context.length; at++) {
    if (eof && at + context.length !== lines.length) continue;
    if (context.every((line, index) => lines[at + index] === line)) return at;
  }
  throw new Error('apply_patch：找不到补丁上下文');
}

// 包内：返回宿主需要的文件变更记录；对补丁内重复目标报错，避免先校验后覆盖的歧义。
export function i_applyAgentPatch(text, cwd, liteFs) {
  if (typeof text !== 'string') throw new TypeError('apply_patch：补丁须为字符串');
  const lines = text.replaceAll('\r\n', '\n').trimEnd().split('\n');
  if (lines.shift() !== '*** Begin Patch' || lines.pop() !== '*** End Patch') throw new Error('apply_patch：缺少补丁开始或结束标记');
  const changes = [];
  const targets = new Set();
  let index = 0;
  while (index < lines.length) {
    const header = /^\*\*\* (Add|Update|Delete) File: (.+)$/.exec(lines[index++]);
    if (!header) throw new Error('apply_patch：文件头不合法');
    const [, operation, name] = header;
    const filePath = path.resolve(cwd, name);
    const originalFile = operation === 'Add' ? null : liteFs.readFileSync(filePath, 'utf8');
    let movePath;
    let content = '';
    if (operation === 'Add') {
      if (liteFs.existsSync(filePath)) throw new Error(`apply_patch：新增目标已存在 ${filePath}`);
      const added = [];
      while (index < lines.length && !lines[index].startsWith('*** ')) {
        if (!lines[index].startsWith('+')) throw new Error('apply_patch：新增行须以 + 开头');
        added.push(lines[index++].slice(1));
      }
      content = added.length ? added.join('\n') + '\n' : '';
    } else if (operation === 'Update') {
      if (lines[index]?.startsWith('*** Move to: ')) movePath = path.resolve(cwd, lines[index++].slice(13));
      const source = originalFile.split('\n');
      if (source.at(-1) === '') source.pop();
      let cursor = 0;
      const output = [];
      let blocks = 0;
      while (index < lines.length && !/^\*\*\* (?:Add|Update|Delete) File: /.test(lines[index])) {
        const marker = lines[index++];
        if (marker !== '@@' && !marker?.startsWith('@@ ')) throw new Error('apply_patch：更新块须以 @@ 开始');
        if (marker.startsWith('@@ ')) {
          const section = f_find(source, [marker.slice(3)], cursor, false);
          output.push(...source.slice(cursor, section + 1));
          cursor = section + 1;
        }
        const before = [];
        const after = [];
        while (index < lines.length && /^[ +\-]/.test(lines[index])) {
          const line = lines[index++];
          if (line[0] !== '+') before.push(line.slice(1));
          if (line[0] !== '-') after.push(line.slice(1));
        }
        const eof = lines[index] === '*** End of File';
        if (eof) index++;
        if (!before.length && !after.length) throw new Error('apply_patch：更新块不能为空');
        const at = f_find(source, before, cursor, eof);
        output.push(...source.slice(cursor, at), ...after);
        cursor = at + before.length;
        blocks++;
      }
      if (!blocks) throw new Error('apply_patch：更新文件缺少内容块');
      output.push(...source.slice(cursor));
      content = output.length ? output.join('\n') + '\n' : '';
    }
    for (const target of [filePath, ...(movePath ? [movePath] : [])]) {
      if (targets.has(target)) throw new Error(`apply_patch：重复目标 ${target}`);
      targets.add(target);
    }
    if (movePath && liteFs.existsSync(movePath)) throw new Error(`apply_patch：移动目标已存在 ${movePath}`);
    changes.push({ filePath, type: operation === 'Add' ? 'add' : operation === 'Delete' ? 'delete' : movePath ? 'move' : 'update', ...(movePath ? { movePath } : {}), content, originalFile });
  }
  if (!changes.length) throw new Error('apply_patch：补丁没有文件变更');
  for (const change of changes) {
    if (change.type === 'delete') liteFs.unlinkSync(change.filePath);
    else {
      const target = change.movePath ?? change.filePath;
      liteFs.mkdirSync(path.dirname(target), { recursive: true });
      liteFs.writeFileSync(target, change.content);
      if (change.movePath) liteFs.unlinkSync(change.filePath);
    }
  }
  return changes.map(({ content, originalFile, ...change }) => {
    const hunks = i_filePatch(change.filePath, originalFile ?? '', content);
    return { ...change, structuredPatch: hunks, additions: hunks.reduce((count, hunk) => count + hunk.lines.filter((line) => line.startsWith('+')).length, 0), deletions: hunks.reduce((count, hunk) => count + hunk.lines.filter((line) => line.startsWith('-')).length, 0) };
  });
}
