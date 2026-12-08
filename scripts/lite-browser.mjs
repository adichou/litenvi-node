// 方法隔离：f_ 表示文件私有；i_ 表示仅包内协作；t_ 表示仅测试代码可引用或调用；无前缀的接口允许所有调用方使用。
// lite-browser：Playwright 无头页承载——进程级共享单例浏览器与页面。纯浏览器承载：不感知
// 服务端口、不做请求拦截（旧 route 转发与观测账本已随真实 socket 前端迁入 lite-server——
// 浏览器经真实 loopback socket 访问服务，故障/观测管线在进程内一处回灌），调用方自行
// page.goto 导航到目标 origin。
// 本模块的全部接口都只被测试代码调用（页面业务不导入本文件），故统一 t_ 前缀：承载入口
// t_open / t_page / t_context / t_close，页面端门面驱动子对象 t_clipboard / t_events / t_timer。
// t_open({ locale, permissions, headless = true }) 幂等：首个调用启动共享浏览器（locale 透传
// newContext，不传用浏览器默认；headless 显式传 false 启用有头——有头只服务特定排查场景，
// 由调用处按需开启，不做全局开关）；后续调用直接复用既有实例——多用例共享同一 chrome 实例
// 与页面，无须每例重建。显式异模式请求重启换实例（确定性生效，不静默忽略），同模式保持幂等。
// 使用约定：每例断言前先导航回首页，DOM 从已知起点出发、选择器可精确定位。t_close() 关停并清空单例。
// 页面端门面驱动（测试接口）：t_clipboard / t_events / t_timer 三个子对象把「测试代替操作页面内
// 门面」的动作收口到本模块——经共享页 evaluate 动态导入页面端门面（litenvi-node/lite-browser-*.mjs，
// 由页面的同源依赖资源服务按 import map 提供）并调用同名方法。页面端模块是模块级单例：页面与
// 驱动按同一 specifier 解析到同一 URL 即同一实例。前置条件：先 t_open() 且页面已导航到注册了
// import map 的同源页面；未 t_open 时沿 t_page() 口径报错，页面无法解析模块时报可定位的失败
//（不静默），页面端方法自身的报错原样透出。入参原样透传，语义与返回见各页面端模块；页面端
// 返回门面自身的方法（t_mock / t_watch 等）在 Node 侧得到 undefined。
// 每条用例结束必须做的清理（浏览器与页面是多条用例共享的单例，残留会漏给下一条用例）：
//   t.after(async () => {
//     await liteBrowser.t_events.t_unwatch();   // 停止观察并清空账本
//     await liteBrowser.t_clipboard.t_unmock(); // 卸载内存剪贴板并清空账本、终止挂起写入
//     await liteBrowser.t_timer.t_unmock();     // 丢弃 gate 周期并以 AbortError 清理挂起信号
//     await liteBrowser.t_close();              // 关停并清空共享浏览器单例
//   });
import { chromium } from 'playwright';

let f_shared = null; // 未启动 → null；启动后 { browser, context, page, headless }

// 外部方法（测试专用）：启动或复用共享浏览器；仅测试代码可引用或调用。
export async function t_open({ locale, permissions, headless = true } = {}) {
  if (f_shared) {
    if (f_shared.headless === headless) return f_shared;
    // 显式异模式请求确定性生效：关停旧实例按新模式重建，不静默沿用旧模式（排查时窗口
    // 不出现比多一次重启更难定位）
    console.warn(`⚠ lite-browser：浏览器模式切换（${f_shared.headless ? '无头' : '有头'} → ${headless ? '无头' : '有头'}），重启共享实例`);
    await t_close();
  }
  // --no-proxy-server：彻底绕过系统代理——开发机常驻本地代理（Clash 等）会把回环流量再转
  // 一道，挂起响应（wait 闸门）即堵死代理的上游连接，后续同源请求在代理处排队（实测闸门
  // 用例全程滞留浏览器侧）；测试流量全部回环，永不需要代理
  const browser = await chromium.launch({ headless, args: ['--no-proxy-server'] });
  const context = await browser.newContext({ serviceWorkers: 'block', ...(locale ? { locale } : {}), ...(permissions ? { permissions } : {}) });
  const page = await context.newPage();
  // 请求侧禁用 HTTP 缓存（CDP）：缺省缓存模式下首个同 URL 请求会持有缓存写锁，后续同 URL
  // 请求在锁上排队——闸门挂住首个响应时第二个永远滞留（no-store 响应头来不及生效，锁在请求
  // 侧已取得）。代价是静态资源缓存收益取消，回环建连成本可忽略
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable'); // Network 域命令需先启用才对 loader 生效
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  f_shared = { browser, context, page, headless };
  return f_shared;
}

// 私有方法：取得已启动的浏览器实例；仅在本文件实现中使用，不导出。
function f_instance() {
  if (!f_shared) throw new Error('lite-browser.t_page 需先 t_open() 启动共享实例');
  return f_shared;
}

// 共享页（进程级单例）；pageerror/console 等监听由用例侧自行挂接
// 外部方法（测试专用）：取得共享页面；仅测试代码可引用或调用。
export function t_page() { return f_instance().page; }

// 共享浏览器上下文（弹层用例 waitForEvent('page') 等）
// 外部方法（测试专用）：取得共享浏览器上下文；仅测试代码可引用或调用。
export function t_context() { return f_instance().context; }

// 外部方法（测试专用）：关闭共享浏览器；仅测试代码可引用或调用。
export async function t_close() {
  if (!f_shared) return;
  const s = f_shared;
  f_shared = null;
  await s.browser.close().catch(() => {});
}

// 私有方法：确认页面端门面可用（可按包名解析出默认导出）；仅在本文件实现中使用，不导出。
// 解析失败单独包装成可定位的错误（页面未注册 import map / 资源服务未提供模块），页面端方法
// 自身的报错不在这一步产生、原样透出。
async function f_resolveFacade(shared, driver, payload) {
  try {
    await shared.page.evaluate(async (moduleName) => {
      const imported = await import(moduleName);
      if (!imported?.default) throw new Error('缺少默认导出');
    }, payload.module);
  } catch (error) {
    const reason = error && error.message ? error.message : String(error);
    throw new Error(`liteBrowser.${driver} 驱动页面端门面失败：页面须先 t_open() 并导航到经 import map 映射、由同源依赖资源服务提供 ${payload.module} 的页面（${reason}）`);
  }
}

// 私有方法：在页面内调用页面端门面的同名方法并回传结果；仅在本文件实现中使用，不导出。
// 页面端返回门面自身的方法（t_mock / t_watch 等）在 Node 侧没有意义，统一收敛为 undefined。
async function f_drive(driver, method, args) {
  const shared = f_instance();
  const payload = { module: f_PAGE_FACADES[driver], method, args };
  await f_resolveFacade(shared, driver, payload);
  return await shared.page.evaluate(async (task) => {
    const { default: facade } = await import(task.module);
    const result = await facade[task.method](...task.args);
    return result === facade ? undefined : result;
  }, payload);
}

// 私有方法：驱动子对象对应的页面端门面模块（默认导出即门面本体）。
const f_PAGE_FACADES = {
  t_clipboard: 'litenvi-node/lite-browser-clipboard.mjs',
  t_events: 'litenvi-node/lite-browser-events.mjs',
  t_timer: 'litenvi-node/lite-browser-timer.mjs',
};

// 外部子对象（测试专用）：页面端剪贴板门面驱动——t_readText / t_writeText 透传模式下操作页面
// 真实剪贴板，t_mock / t_unmock / t_calls / t_reset / t_pendingWrites / t_releaseWrites 对应
// lite-browser-clipboard 的同名测试接口；writeWait 闸门开启时驱动的 t_writeText 会随页面端一起
// 挂起，测试须先拿到该 Promise 再放行。
const f_clipboardDriver = {
  t_readText() { return f_drive('t_clipboard', 'readText', []); },
  t_writeText(text) { return f_drive('t_clipboard', 'writeText', [text]); },
  t_mock(options = {}) { return f_drive('t_clipboard', 't_mock', [options]); },
  t_unmock() { return f_drive('t_clipboard', 't_unmock', []); },
  t_calls() { return f_drive('t_clipboard', 't_calls', []); },
  t_reset() { return f_drive('t_clipboard', 't_reset', []); },
  t_pendingWrites() { return f_drive('t_clipboard', 't_pendingWrites', []); },
  t_releaseWrites() { return f_drive('t_clipboard', 't_releaseWrites', []); },
};

// 外部子对象（测试专用）：页面端事件观察门面驱动——t_watch / t_unwatch / t_calls / t_reset 对应
// lite-browser-events 的同名测试接口。
const f_eventsDriver = {
  t_watch(types) { return f_drive('t_events', 't_watch', [types]); },
  t_unwatch() { return f_drive('t_events', 't_unwatch', []); },
  t_calls() { return f_drive('t_events', 't_calls', []); },
  t_reset() { return f_drive('t_events', 't_reset', []); },
};

// 外部子对象（测试专用）：页面端定时门面驱动——t_mock / t_unmock / t_tickIntervals /
// t_fireSingalTimeout 对应 lite-browser-timer 默认导出上的同名测试接口。
const f_timerDriver = {
  t_mock(options = {}) { return f_drive('t_timer', 't_mock', [options]); },
  t_unmock() { return f_drive('t_timer', 't_unmock', []); },
  t_tickIntervals() { return f_drive('t_timer', 't_tickIntervals', []); },
  t_fireSingalTimeout() { return f_drive('t_timer', 't_fireSingalTimeout', []); },
};

export default { t_open, t_page, t_context, t_close, t_clipboard: f_clipboardDriver, t_events: f_eventsDriver, t_timer: f_timerDriver };
