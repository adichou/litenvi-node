// 方法隔离：f_ 表示文件私有；i_ 表示仅包内协作；t_ 表示仅测试代码可引用或调用；无前缀的接口允许所有调用方使用。
// 浏览器端剪贴板门面：页面业务显式导入本模块代替直接使用 navigator.clipboard，不改写页面全局。
// 方法分两类的明确口径：无前缀的 writeText / readText 是给页面生产代码用的公共方法；t_mock /
// t_unmock / t_calls / t_reset / t_pendingWrites / t_releaseWrites 是仅测试代码可用的测试专用方法。
// 默认透传：writeText / readText 在调用时查找 navigator.clipboard 原样转给原生实现，保留原生
// Promise 语义与报错（非安全上下文没有 navigator.clipboard 时，报错与页面直写 navigator 一致）。
// 门面不实现 execCommand 降级这类页面业务；页面自己的能力探测仍看真实全局，本门面只接管经它进来的调用。
// t_mock({ text?, writeError?, readError?, writeWait? }) 切到内存剪贴板：不依赖 navigator.clipboard
// 存在，也不碰真实剪贴板。text 预置内容（须为字符串，缺省 ''）；writeError / readError 注入对应
// 方向的失败（拒绝值原样透出，通常为 Error），注入时该次调用仍入账。写入按 String(text) 收敛
//（与原生 DOMString 语义一致）；内存内容始终是字符串，未预置或 t_reset 后为 ''。重复 t_mock 是
// 全新的内存剪贴板：不继承上一轮的预置内容、调用账本、失败注入与挂起中的写入（被替换世界挂起
// 中的写入以 AbortError 明确结束）——共享浏览器实例跨用例复用，装配必须不留残留。
// writeWait 闸门（wait 闸门口径同 lite-fs / lite-server）：writeWait: true 时 writeText 调用时即入账
// 并返回挂起的 Promise（内存内容不更新），直到 t_releaseWrites() 放行——按调用顺序完成当前批次，
// 成功批次把内存内容更新为最后一条写入的文本，注入了 writeError 时整个批次按失败语义以 writeError
// 拒绝（内容不更新）。放行返回完成条数并关闭闸门（后续写入立即完成，口径同 lite-fs / lite-server
// 的 wait 闸门放行后不再拦后续操作）；要再挂起一批须重复 t_mock({ writeWait: true })。readText
// 不设闸门，挂起期间照常读内存内容。
// t_unmock() 丢弃内存实现与调用账本，回到透传；挂起中的写入一律以 DOMException AbortError
//（'The operation was aborted.'）明确结束，不留永远不结算的 Promise（与 writeError 注入无关）。
// t_calls / t_reset / t_pendingWrites / t_releaseWrites 须先 t_mock：t_calls 返回按发生顺序排列的
// 独立副本（writeText 条目 { method, text: 尝试写入的文本 }；readText 条目 { method, text: 返回内容，
// 注入失败时为 undefined }），改写副本不影响账本；t_reset 清空调用账本与内存内容，失败注入与挂起
// 中的写入保留（放行完成不重新入账——写入在调用时已入账，口径同 lite-child_process 的
// 「账本清空、在册子进程保留」；要改注入须重新 t_mock）；t_pendingWrites 返回当前挂起条数（只读），
// t_releaseWrites 返回放行条数（无挂起时为 0，静默）。页面导航得到新的模块实例，全部状态随之复位。
//
// 每条用例结束必须做的清理（浏览器与页面是多条用例共享的单例，残留会漏给下一条用例）：
//   t.after(async () => {
//     await liteBrowser.t_clipboard.t_unmock(); // 卸载内存剪贴板并清空账本、终止挂起写入
//   });
let f_memory = null; // null → 透传；{ text, calls, writeError, readError, writeWait, pendingWrites }

// 私有方法：取当前原生剪贴板；调用时查找，透传报错与页面直写 navigator.clipboard 完全一致。
function f_native() {
  return globalThis.navigator?.clipboard;
}

// 私有方法：未 mock 时明确拒绝测试接口（按调用方方法名给出提示）。
function f_memoryOrThrow(method) {
  if (!f_memory) throw new Error(`lite-browser-clipboard.${method} 需先 t_mock()`);
  return f_memory;
}

// 外部方法：写入剪贴板；未 mock 原样转给原生，mock 后写内存并按发生顺序入账，writeWait 闸门开启时挂起在途。
export function writeText(text) {
  if (!f_memory) return f_native().writeText(text);
  const value = String(text);
  f_memory.calls.push({ method: 'writeText', text: value });
  if (f_memory.writeWait) {
    return new Promise((resolve, reject) => { f_memory.pendingWrites.push({ text: value, resolve, reject }); });
  }
  if (f_memory.writeError !== undefined) return Promise.reject(f_memory.writeError);
  f_memory.text = value;
  return Promise.resolve();
}

// 外部方法：读取剪贴板；未 mock 原样转给原生，mock 后读内存并按发生顺序入账（不设挂起闸门）。
export function readText() {
  if (!f_memory) return f_native().readText();
  const failed = f_memory.readError !== undefined;
  f_memory.calls.push({ method: 'readText', text: failed ? undefined : f_memory.text });
  if (failed) return Promise.reject(f_memory.readError);
  return Promise.resolve(f_memory.text);
}

// 测试专用方法：仅测试代码可引用或调用，生产代码禁止使用。
// 每次调用都是全新的内存剪贴板：不继承上一轮的预置、账本、注入与挂起；被替换世界挂起中的
// 写入以 AbortError 明确结束，防止跨用例残留与永远不结算的 Promise。
export function t_mock(options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('lite-browser-clipboard.t_mock 的 options 须为对象');
  }
  if (options.text !== undefined && typeof options.text !== 'string') {
    throw new TypeError('lite-browser-clipboard.t_mock 的 text 须为字符串');
  }
  if (options.writeWait !== undefined && typeof options.writeWait !== 'boolean') {
    throw new TypeError('lite-browser-clipboard.t_mock 的 writeWait 须为布尔值');
  }
  const previous = f_memory;
  f_memory = { text: options.text ?? '', calls: [], writeError: options.writeError, readError: options.readError, writeWait: options.writeWait ?? false, pendingWrites: [] };
  if (previous) for (const entry of previous.pendingWrites) entry.reject(new DOMException('The operation was aborted.', 'AbortError'));
  return liteBrowserClipboard;
}

// 测试专用方法：仅测试代码可引用或调用，生产代码禁止使用。
export function t_unmock() {
  const memory = f_memory;
  f_memory = null; // 调用账本与内存内容随内存实现一并丢弃
  // 挂起中的写入以 AbortError 明确结束，不留永远不结算的 Promise（与 writeError 注入无关）
  if (memory) for (const entry of memory.pendingWrites) entry.reject(new DOMException('The operation was aborted.', 'AbortError'));
}

// 测试专用方法：仅测试代码可引用或调用，生产代码禁止使用。
export function t_calls() {
  return f_memoryOrThrow('t_calls').calls.map((call) => ({ ...call }));
}

// 测试专用方法：仅测试代码可引用或调用，生产代码禁止使用。
export function t_reset() {
  const memory = f_memoryOrThrow('t_reset');
  memory.calls.length = 0;
  memory.text = '';
}

// 测试专用方法：仅测试代码可引用或调用，生产代码禁止使用。
export function t_pendingWrites() {
  return f_memoryOrThrow('t_pendingWrites').pendingWrites.length;
}

// 测试专用方法：仅测试代码可引用或调用，生产代码禁止使用。
// 放行当前挂起批次：按调用顺序完成，成功批次把内容更新为最后一条写入的文本；注入 writeError
// 时整批按失败语义拒绝（内容不更新）。放行后关闭闸门（后续写入立即完成），返回完成条数；
// 挂起中的写入保留其账本记录（放行不重新入账）。
export function t_releaseWrites() {
  const memory = f_memoryOrThrow('t_releaseWrites');
  const pending = memory.pendingWrites;
  memory.pendingWrites = [];
  const failed = memory.writeError !== undefined;
  let lastText = null;
  for (const entry of pending) {
    lastText = entry.text;
    if (failed) entry.reject(memory.writeError);
    else entry.resolve();
  }
  if (!failed && lastText !== null) memory.text = lastText;
  memory.writeWait = false; // 放行后闸门关闭：后续写入立即完成，要再挂起一批须重新 t_mock({ writeWait: true })
  return pending.length;
}

const liteBrowserClipboard = { writeText, readText, t_mock, t_unmock, t_calls, t_reset, t_pendingWrites, t_releaseWrites };
export default liteBrowserClipboard;
