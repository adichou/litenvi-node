// 方法隔离：f_ 表示文件私有；i_ 表示仅包内协作；t_ 表示仅测试代码可引用或调用；无前缀的接口允许所有调用方使用。
// 浏览器端事件观察门面：在 window 上挂监听并按发生顺序入账，供测试确认「页面有没有拦掉浏览器
// 默认行为」等传播结果。只观察：不改事件传播、不 preventDefault、不往 window 挂任何属性。
// 本模块全部接口都是 t_ 测试专用方法（测试代码显式导入驱动或直接调用，页面生产代码不使用）。
// 监听挂在 window 冒泡阶段：document 等页面处理器先跑，window 冒泡监听后跑，读到的
// defaultPrevented 即页面处理结果（捕获阶段会早于页面处理器，读到的恒是处理前的值）；
// 不冒泡的事件类型（如 focus）不会到达 window 冒泡阶段，因此不被观察到。
// t_watch(types)：开始观察一组事件类型。types 须为非空字符串数组（去重）；重复调用换一组类型
//（先摘旧监听再装新监听），已有账本保留。观察从调用时起生效，之前发生的事件不入账。
// t_unwatch()：摘除全部监听、停止记录并清空调用账本——共享浏览器实例跨用例复用，卸载必须
// 不留残留；需要读结果的测试先 t_calls() 再 t_unwatch()。未观察时静默 no-op。
// t_calls()：返回按发生顺序排列的独立副本，每条 { type, defaultPrevented }（记录时快照）；
// 须先 t_watch 过（未观察过时报错，防止漏装监听后误读空账本），t_unwatch 后返回空账本。
// t_reset()：清空账本，不影响观察状态。页面导航得到新的模块实例，监听与账本随之消失。
//
// 每条用例结束必须做的清理（浏览器与页面是多条用例共享的单例，残留会漏给下一条用例）：
//   t.after(async () => {
//     await liteBrowser.t_events.t_unwatch();   // 停止观察并清空账本
//   });
let f_types = []; // 当前在 window 上挂着的监听类型
let f_calls = [];
let f_watched = false; // 本次页面实例是否至少 t_watch 过一次

// 私有方法：统一监听器——只读快照，不改事件、不阻止默认。
function f_listener(event) {
  f_calls.push({ type: event.type, defaultPrevented: event.defaultPrevented });
}

// 私有方法：摘除当前全部监听。
function f_unlisten() {
  for (const type of f_types) globalThis.window.removeEventListener(type, f_listener, { capture: false });
  f_types = [];
}

// 测试专用方法：仅测试代码可引用或调用，生产代码禁止使用。
export function t_watch(types) {
  if (!Array.isArray(types) || types.length === 0 || types.some((type) => typeof type !== 'string' || type === '')) {
    throw new TypeError('lite-browser-events.t_watch 需要非空的事件类型字符串数组');
  }
  f_unlisten();
  f_types = [...new Set(types)];
  for (const type of f_types) globalThis.window.addEventListener(type, f_listener, { capture: false });
  f_watched = true;
  return liteBrowserEvents;
}

// 测试专用方法：仅测试代码可引用或调用，生产代码禁止使用。
// 摘除全部监听并清空调用账本——共享浏览器实例跨用例复用，卸载必须不留残留。
export function t_unwatch() {
  f_unlisten();
  f_calls.length = 0;
}

// 测试专用方法：仅测试代码可引用或调用，生产代码禁止使用。
export function t_calls() {
  if (!f_watched) throw new Error('lite-browser-events.t_calls 需先 t_watch() 开始观察');
  return f_calls.map((call) => ({ ...call }));
}

// 测试专用方法：仅测试代码可引用或调用，生产代码禁止使用。
export function t_reset() {
  f_calls.length = 0;
}

const liteBrowserEvents = { t_watch, t_unwatch, t_calls, t_reset };
export default liteBrowserEvents;
