// lite-browser 用例（node:test 形态，可 `node --test` 或直跑）：纯浏览器承载——共享单例无头页，
// 浏览器经 lite-server 真实 loopback socket 访问内存服务（socket 前端回灌进程内管线，回包即
// 真实 handler 产物）；lite-browser 不再感知服务端口，导航由调用方 page.goto 到实际绑定端口。
// 用例注释格式：方法级写测试场景；语句中「输入」部分标记输入；断言按「预期 1/2/…」逐条注释。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import fs from 'litenvi-node/lite-fs.mjs';
import liteHttp from '../../lite-http.mjs';
import liteServer from '../../lite-server.mjs';
import liteBrowser from '../../lite-browser.mjs';

/** 场景：共享单例页——open 幂等复用、页面经真实 socket 取回包、观测账本入账、close 清空单例。 */
test('共享单例页：open 幂等、真实 socket 回包、账本入账、close 清空', async function test_共享单例页_open_幂等_真实_socket_回包_账本入账_close_清空(t) {
  // 清理在本例结束时执行，断言失败也会归位环境。
  t.after(async () => { await liteBrowser.t_close(); liteServer.t_unmock(); liteHttp.t_unmock(); });
  // 输入：mock 两门面并登记页面壳 handler（/ 回 HTML、其余 404）
  liteHttp.t_mock();
  liteServer.t_mock();
  const server = liteServer.createServer((req, res) => {
    if (req.url === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html lang="zh-CN"><title>壳</title><body><h1>首页</h1></body></html>');
      return;
    }
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: '未知接口' }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve)); // 绑定是异步的：实际端口在 listening 后才可用
  // 输入：首次 open 后再次 open（幂等口径）
  const origin = `http://127.0.0.1:${server.port}`; // 动态空闲口：实际绑定端口从 server.port / liteServer.t_port() 取
  const first = await liteBrowser.t_open({ locale: 'zh-CN' });
  const again = await liteBrowser.t_open({});
  // 预期 1：重复 open 复用同一共享实例
  assert.equal(again, first, 'open 幂等：重复调用复用同一共享实例');
  // 输入：共享页导航到实际绑定端口（调用方自行导航）
  const page = liteBrowser.t_page();
  await page.goto(origin);
  // 预期 2：页面标题来自真实 socket 回包
  assert.equal(await page.title(), '壳', '页面标题应来自真实 socket 回包');
  // 预期 3：DOM 断言命中真实路由 HTML
  assert.equal(await page.locator('h1').textContent(), '首页', 'DOM 断言应命中真实路由 HTML');
  // 预期 4：open 的 locale 透传 context（navigator.language 反映 zh-CN）
  assert.ok((await page.evaluate(() => navigator.language)).startsWith('zh'), 'locale 应透传到 context');
  // 输入：读取 lite-server 观测账本中的导航请求
  const hits = liteServer.t_requests().filter((r) => r.path === '/');
  // 预期 5：导航请求经 socket 前端入账恰一次
  assert.equal(hits.length, 1, '导航请求应经 socket 前端入账');
  // 预期 6：method 为 GET
  assert.equal(hits[0].method, 'GET', '导航请求 method 应为 GET');
  // 预期 7：status 回填 200
  assert.equal(hits[0].status, 200, '导航请求 status 应回填 200');
  // 预期 8：真实回包账本补 serverResponse
  assert.equal(hits[0].serverResponse, hits[0].response, '真实回包账本补 serverResponse');
  // 输入：close 关停共享实例后再取页
  await liteBrowser.t_close();
  // 预期 9：close 后单例清空（取页拒绝）
  assert.throws(() => liteBrowser.t_page(), /需先 t_open/, 'close 后单例清空');
  liteServer.t_unmock(); // 真实关停 socket：测试进程须自然退出
  liteHttp.t_unmock();
});

/** 场景：共享上下文——context() 返回 open 建立的同一上下文，弹层（target=_blank）经它捕获。 */
test('共享上下文：context() 同实例、弹层经 waitForEvent("page") 捕获并取回包', async function test_共享上下文_context_同实例_弹层经_waitForEvent_page_捕获并取回包() {
  // 输入：登记含 target=_blank 链接的页面与弹层页 handler，open 后取 context 与共享页
  liteHttp.t_mock();
  liteServer.t_mock();
  const server = liteServer.createServer((req, res) => {
    if (req.url === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html lang="zh-CN"><title>主页</title><body><a id="pop" href="/popup.html" target="_blank">弹层</a></body></html>');
      return;
    }
    if (req.url === '/popup.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html lang="zh-CN"><title>弹层页</title><body><h1>弹层内容</h1></body></html>');
      return;
    }
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: '未知接口' }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.port}`;
  const opened = await liteBrowser.t_open({ locale: 'zh-CN' });
  const context = liteBrowser.t_context();
  try {
    // 预期 1：context() 即 open 返回实例携带的同一上下文
    assert.equal(context, opened.context, 'context() 应返回 open 建立的同一上下文');
    // 输入：挂弹层等待后点击 target=_blank 链接
    const page = liteBrowser.t_page();
    await page.goto(origin);
    const popupPromise = context.waitForEvent('page');
    await page.locator('#pop').click();
    const popup = await popupPromise;
    // 预期 2：弹层在共享上下文内打开并可等待
    assert.ok(popup, '弹层应经 context.waitForEvent("page") 捕获');
    // 预期 3：弹层页内容来自真实 socket 回包
    assert.equal(await popup.title(), '弹层页', '弹层标题应来自真实回包');
    // 预期 4：弹层 DOM 断言命中
    assert.equal(await popup.locator('h1').textContent(), '弹层内容', '弹层 DOM 应命中真实路由 HTML');
    // 输入：关闭弹层
    await popup.close();
    // 预期 5：弹层关闭后共享页仍在
    assert.equal(await page.title(), '主页', '共享页不应受弹层关闭影响');
  } finally {
    await liteBrowser.t_close();
    liteServer.t_unmock();
    liteHttp.t_unmock();
  }
});

/** 场景：有头模式参数只是 Playwright launch 参数的透传，无业务含义，不在套件内显式测试
 * （显式有头用例会弹出浏览器窗口）；此处保留一条守卫：模式只由显式参数决定——环境变量不参与
 * 解析，LITENVI_HEADLESS 不得使缺省无头变为有头（有头是调用处按需开启的特定场景能力，
 * 不能成为进程级全局属性）。 */
test('环境变量不参与模式解析：LITENVI_HEADLESS=0 不改变缺省无头', async function test_环境变量不参与模式解析_LITENVI_HEADLESS_0_不改变缺省无头() {
  // 输入：临时置 LITENVI_HEADLESS=0（try/finally 还原，不污染同进程后续用例）
  const previous = process.env.LITENVI_HEADLESS;
  process.env.LITENVI_HEADLESS = '0';
  try {
    // 输入：env 有头存在时无参 open
    const opened = await liteBrowser.t_open({});
    // 预期 1：缺省仍为无头——env 不得改变模式
    assert.equal(opened.headless, true, '有头只是显式参数能力：env 不得改变缺省无头');
  } finally {
    if (previous === undefined) delete process.env.LITENVI_HEADLESS;
    else process.env.LITENVI_HEADLESS = previous;
    await liteBrowser.t_close();
  }
});

/** 场景：前置约束与 close 语义——未 open 时 page()/context() 拒绝，close 幂等静默。 */
test('前置约束：未 open 时 page()/context() 拒绝、close 未 open 静默 no-op', async function test_前置约束_未_open_时_page_context_拒绝_close_未_open_静默_no_op() {
  // 输入：未 open 状态（上一用例已 close 清空单例）下依次调用 page/context/close
  // 预期 1：page() 拒绝并提示先 open
  assert.throws(() => liteBrowser.t_page(), /需先 t_open/, '未 open 时取页应拒绝');
  // 预期 2：context() 拒绝并提示先 open
  assert.throws(() => liteBrowser.t_context(), /需先 t_open/, '未 open 时取上下文应拒绝');
  // 预期 3：close() 未 open 静默完成（no-op 不抛错不拒绝）
  await assert.doesNotReject(() => liteBrowser.t_close(), '未 open 的 close 应静默 no-op');
});

/** 场景：包自引用 specifier 与相对导入共享同一单例——业务经 litenvi-node/lite-browser.mjs 导入的
 * 单例与库内部相对导入必须是同一实例，否则浏览器实例会静默分裂（exports 变动先红）。 */
test('包自引用 specifier 与相对导入共享同一单例', async function test_包自引用_specifier_与相对导入共享同一单例() {
  // 输入：经 litenvi-node 包 specifier 动态导入本模块并与相对导入实例对比。
  const selfRef = await import('litenvi-node/lite-browser.mjs');
  assert.equal(selfRef.default, liteBrowser, '同一模块经不同 specifier 应共享同一实例');
});

// —— 页面端门面驱动（clipboard / events / timer）用例 ——

const DRIVER_VENDOR_PATH = '/vendor/litenvi-node/';
const DRIVER_MODULES = ['lite-browser-clipboard.mjs', 'lite-browser-events.mjs', 'lite-browser-timer.mjs'];

// 夹具：同源依赖资源服务按 ATB 口径提供 /vendor/litenvi-node/lite-browser-*.mjs 源码，页面用
// import map 按包名映射并持有页面端门面实例；页面在 document 冒泡阶段拦掉右键默认菜单
//（模拟 ATB app.js 注册形态）。/plain 提供无 import map 的普通页，供「页面缺模块映射」用例。
// 页面生产逻辑渲染 DOM 状态（复制完成计数、周期 ticks、信号结果），测试用真实点击与 DOM 断言；
// 测试体经 liteBrowser.t_page() 取共享页（page 识别依赖该调用形态，页面回调规则据此生效）。
async function f_withDriverPage(run) {
  fs.t_unmock();
  fs.t_mock({ exclude: [new URL('../../', import.meta.url).pathname] });
  liteHttp.t_mock(); liteServer.t_mock();
  const server = liteServer.createServer((req, res) => {
    if (req.url.startsWith(DRIVER_VENDOR_PATH) && DRIVER_MODULES.includes(req.url.slice(DRIVER_VENDOR_PATH.length).split('?')[0])) {
      res.writeHead(200, { 'Content-Type': 'text/javascript' });
      res.end(fs.readFileSync(fileURLToPath(new URL(`../../${req.url.slice(DRIVER_VENDOR_PATH.length)}`, import.meta.url))));
      return;
    }
    if (req.url === '/plain') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><title>无映射页</title><body>plain</body>');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><script type="importmap">{"imports":{
      "litenvi-node/lite-browser-clipboard.mjs":"${DRIVER_VENDOR_PATH}lite-browser-clipboard.mjs",
      "litenvi-node/lite-browser-events.mjs":"${DRIVER_VENDOR_PATH}lite-browser-events.mjs",
      "litenvi-node/lite-browser-timer.mjs":"${DRIVER_VENDOR_PATH}lite-browser-timer.mjs"}}</script>
      <div id="ready">pending</div>
      <button id="copy">复制</button><button id="native">注册周期</button><button id="armSignal">挂起信号</button>
      <div id="copied">0</div><div id="ticks">0</div><div id="signal"></div><div id="nativeTicks"></div>
      <script>document.addEventListener('contextmenu', (event) => event.preventDefault());</script>
      <script type="module">
        import clipboard from 'litenvi-node/lite-browser-clipboard.mjs';
        import timer from 'litenvi-node/lite-browser-timer.mjs';
        document.getElementById('ready').textContent = 'ready';
        document.getElementById('copy').addEventListener('click', async () => {
          await clipboard.writeText('页面写入');
          document.getElementById('copied').textContent = String(Number(document.getElementById('copied').textContent || 0) + 1);
        });
        let ticks = 0;
        timer.setInterval(() => { ticks += 1; document.getElementById('ticks').textContent = String(ticks); }, 1000);
        document.getElementById('armSignal').addEventListener('click', () => {
          const signal = timer.AbortSignal.timeout(60_000); // t_mock 之后创建：信号进入挂起批次
          signal.addEventListener('abort', () => { document.getElementById('signal').textContent = signal.reason.name; });
        });
        document.getElementById('native').addEventListener('click', () => {
          const id = timer.setInterval(() => { document.getElementById('nativeTicks').textContent = 'native'; timer.clearInterval(id); }, 10);
        });
      </script>`);
  });
  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${server.port}`;
    await liteBrowser.t_open({ permissions: ['clipboard-read', 'clipboard-write'] });
    const page = liteBrowser.t_page();
    await page.goto(origin);
    await page.waitForFunction(() => document.querySelector('#ready')?.textContent === 'ready');
    return await run(origin);
  } finally {
    // 标准收尾：先卸载各页面端门面（清账本、终止挂起），再关停共享浏览器——页面是多条用例共享的单例
    await liteBrowser.t_clipboard.t_unmock();
    await liteBrowser.t_events.t_unwatch();
    await liteBrowser.t_timer.t_unmock();
    await liteBrowser.t_close();
    liteServer.t_unmock(); liteHttp.t_unmock(); fs.t_unmock();
  }
}

/** 场景：timer 驱动——Node 侧 gate 接管页面内同一实例的周期与信号；unmock 后恢复原生计时。
 * 页面生产在模块加载时经门面注册周期与超时信号并把结果渲染进 DOM，测试用真实点击触发。 */
test('timer 驱动：Node 侧 gate 接管页面内同一实例的周期与信号', async function test_timer_驱动_Node_侧_gate_接管页面内同一实例的周期与信号() {
  await f_withDriverPage(async (origin) => {
    const page = liteBrowser.t_page();
    // 输入：Node 侧启用 gate（接管页面生产已注册的周期与信号）。
    await liteBrowser.t_timer.t_mock();
    // 输入：Node 侧推进一轮并触发挂起信号。
    await liteBrowser.t_timer.t_tickIntervals();
    // 预期 1：推进命中页面内同一实例的周期（DOM 渲染 ticks=1）
    await page.waitForFunction(() => document.querySelector('#ticks')?.textContent === '1');
    assert.equal(await page.locator('#ticks').textContent(), '1', 't_tickIntervals 应推进页面内同一实例的周期');
    // 输入：页面生产经门面创建超时信号（gate 中，进入挂起批次）。
    await page.click('#armSignal');
    liteBrowser.t_timer.t_fireSingalTimeout();
    // 预期 2：信号触发命中页面内同一实例的挂起信号
    await page.waitForFunction(() => document.querySelector('#signal')?.textContent === 'TimeoutError');
    assert.equal(await page.locator('#signal').textContent(), 'TimeoutError', 't_fireSingalTimeout 应触发页面内同一实例的挂起信号');
    // 输入：unmock 后经页面生产按钮注册新周期（真实时钟确认自走）。
    await liteBrowser.t_timer.t_unmock();
    await page.click('#native');
    await page.waitForFunction(() => document.querySelector('#nativeTicks')?.textContent === 'native');
    assert.equal(await page.locator('#nativeTicks').textContent(), 'native', 't_unmock 后经门面注册的周期应恢复原生计时');
  });
});

/** 场景：clipboard 驱动——t_mock 后 Node 侧预置/账本与页面内同一实例互通；unmock 后透传读写真实剪贴板。 */
test('clipboard 驱动：预置与账本经页面内同一实例互通、透传读写真实剪贴板', async function test_clipboard_驱动_预置与账本经页面内同一实例互通_透传读写真实剪贴板() {
  await f_withDriverPage(async () => {
    const page = liteBrowser.t_page();
    // 输入：Node 侧 mock 并预置内容，页面生产点击复制（写入经页面内同一实例）。
    await liteBrowser.t_clipboard.t_mock({ text: '预置' });
    await page.click('#copy');
    await page.waitForFunction(() => document.querySelector('#copied')?.textContent === '1');
    // 预期 1：页面生产经门面的写入按发生顺序入账并从 Node 侧读到
    assert.deepEqual(await liteBrowser.t_clipboard.t_calls(), [
      { method: 'writeText', text: '页面写入' },
    ], '页面生产经门面的写入应按发生顺序入账并从 Node 侧读到');
    // 预期 2：Node 侧预置被页面生产写入覆盖（同一实例的内存内容）
    assert.equal(await liteBrowser.t_clipboard.t_readText(), '页面写入', '页面生产写入应更新同一实例的内存内容');
    // 输入：Node 侧在 mock 中清账本并确认清空，随后 unmock。
    await liteBrowser.t_clipboard.t_reset();
    // 预期 3：t_reset 清空账本
    assert.deepEqual(await liteBrowser.t_clipboard.t_calls(), [], 't_reset 应清空账本');
    // 输入：unmock 后写透传并读回。
    await liteBrowser.t_clipboard.t_unmock();
    // 预期 4：unmock 后 Node 侧观察接口随页面端一并拒绝（账本已随内存实现丢弃）
    await assert.rejects(() => liteBrowser.t_clipboard.t_calls(), /需先 t_mock/, 'unmock 后观察接口应拒绝');
    await liteBrowser.t_clipboard.t_writeText('透传文本');
    // 预期 5：透传读取返回真实剪贴板内容
    assert.equal(await liteBrowser.t_clipboard.t_readText(), '透传文本', '透传读写应命中真实剪贴板');
    // 预期 6：透传再次写入覆盖真实剪贴板
    await liteBrowser.t_clipboard.t_writeText('第二次');
    assert.equal(await liteBrowser.t_clipboard.t_readText(), '第二次', '透传读取应返回真实剪贴板内容');
  });
});

/** 场景：events 驱动——Node 侧观察页面右键与页面拦截结果；unwatch 停止记录，reset 清空账本。 */
test('events 驱动：Node 侧观察页面右键与页面拦截结果', async function test_events_驱动_Node_侧观察页面右键与页面拦截结果() {
  await f_withDriverPage(async () => {
    const page = liteBrowser.t_page();
    // 输入：Node 侧开始观察右键并发真实右键（页面 document 处理器会拦掉默认菜单）。
    await liteBrowser.t_events.t_watch(['contextmenu']);
    await page.mouse.click(10, 10, { button: 'right' });
    // 预期 1：页面拦截结果 defaultPrevented=true 从 Node 侧读到
    assert.deepEqual(await liteBrowser.t_events.t_calls(), [{ type: 'contextmenu', defaultPrevented: true }], '页面拦掉的右键应记录 defaultPrevented=true');
    // 输入：unwatch（停止观察并清空账本）后再发右键。
    await liteBrowser.t_events.t_unwatch();
    await page.mouse.click(10, 10, { button: 'right' });
    // 预期 2：unwatch 后账本清空且不再入账（不给下一条用例留残留）
    assert.deepEqual(await liteBrowser.t_events.t_calls(), [], 't_unwatch 后账本应清空且不再记录');
    // 输入：reset 后读账本。
    await liteBrowser.t_events.t_reset();
    // 预期 3：t_reset 清空账本
    assert.deepEqual(await liteBrowser.t_events.t_calls(), [], 't_reset 应清空账本');
  });
});

/** 场景：驱动前置——未 open 时三个子对象明确报错；页面缺模块映射时给出可定位的失败信息。 */
test('驱动前置：未 open 时明确报错、页面缺模块映射时报可定位的失败', async function test_驱动前置_未_open_时明确报错_页面缺模块映射时报可定位的失败() {
  // 输入：未 open 状态（上一用例已 close 清空单例）下调用三个子对象。
  // 预期 1：clipboard 驱动拒绝并提示先 open
  await assert.rejects(() => liteBrowser.t_clipboard.t_readText(), /需先 t_open/, '未 open 时 clipboard 驱动应拒绝');
  // 预期 2：events 驱动拒绝并提示先 open
  await assert.rejects(() => liteBrowser.t_events.t_calls(), /需先 t_open/, '未 open 时 events 驱动应拒绝');
  // 预期 3：timer 驱动拒绝并提示先 open
  await assert.rejects(() => liteBrowser.t_timer.t_tickIntervals(), /需先 t_open/, '未 open 时 timer 驱动应拒绝');
  // 输入：在夹具内导航到无 import map 的普通页再驱动，随后导航回映射页（夹具标准收尾需要页面端门面在位）。
  await f_withDriverPage(async (origin) => {
    const page = liteBrowser.t_page();
    await page.goto(`${origin}/plain`);
    // 预期 4：模块无法解析时报可定位的失败（含子对象名与模块路径）
    await assert.rejects(() => liteBrowser.t_clipboard.t_readText(), /liteBrowser\.t_clipboard 驱动页面端门面失败.*lite-browser-clipboard\.mjs/, '页面缺模块映射时应报可定位的失败');
    // 预期 5：timer 驱动同样报可定位的失败
    await assert.rejects(() => liteBrowser.t_timer.t_tickIntervals(), /liteBrowser\.t_timer 驱动页面端门面失败/, 'timer 驱动在缺映射页应报可定位的失败');
    await page.goto(origin);
  });
});

/** 场景：clipboard 驱动的挂起与放行——writeWait 下页面写入挂起（驱动的 writeText 会随页面端
 * 一起挂起，须先拿到 Promise 再放行），Node 侧可计数、放行，放行后页面 await 续体恢复。 */
test('clipboard 驱动：writeWait 挂起、计数、放行与页面续体恢复', async function test_clipboard_驱动_writeWait_挂起_计数_放行与页面续体恢复() {
  await f_withDriverPage(async () => {
    const page = liteBrowser.t_page();
    // 输入：Node 侧开启挂起闸门，页面生产点击复制（写入挂起在途，页面完成计数不前进）。
    await liteBrowser.t_clipboard.t_mock({ text: '预置', writeWait: true });
    await page.click('#copy');
    // 预期 1：挂起写入调用时即入账并从 Node 侧读到，条数可查，内容保持预置
    assert.deepEqual(await liteBrowser.t_clipboard.t_calls(), [{ method: 'writeText', text: '页面写入' }], '挂起写入应从 Node 侧看到调用入账');
    assert.equal(await liteBrowser.t_clipboard.t_pendingWrites(), 1, '挂起中的写入应可计数');
    assert.equal(await liteBrowser.t_clipboard.t_readText(), '预置', '放行前内容应保持预置');
    assert.equal(await page.locator('#copied').textContent(), '0', '放行前页面完成回调不得执行');
    // 输入：Node 侧放行并等待页面写入完成。
    assert.equal(await liteBrowser.t_clipboard.t_releaseWrites(), 1, '放行应返回完成条数');
    await page.waitForFunction(() => document.querySelector('#copied')?.textContent === '1');
    // 预期 2：放行后内容为该次写入
    assert.equal(await liteBrowser.t_clipboard.t_readText(), '页面写入', '放行后内容应为最后一条写入');
  });
});

