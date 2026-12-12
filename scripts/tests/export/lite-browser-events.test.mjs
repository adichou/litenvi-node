// 浏览器事件观察门面的黑盒用例：真实页面经 import map 加载模块，输入全部用 Playwright 真实
// 点击/右键产生（不用 dispatchEvent 合成事件），页面拦截处理器挂 document 冒泡阶段（同 ATB
// app.js 的注册形态）。合规口径：观察控制全走 Node 侧驱动（liteBrowser.t_events.*），页面状态渲染
// 进 DOM 用真实点击与 DOM 断言，不在 evaluate 回调里用 window 临时对象。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import fs from 'litenvi-node/lite-fs.mjs';
import events from '../../lite-browser-events.mjs';
import liteBrowser from '../../lite-browser.mjs';
import liteHttp from '../../lite-http.mjs';
import liteServer from '../../lite-server.mjs';

const MODULE_PATH = '/vendor/litenvi-node/lite-browser-events.mjs';

// 夹具：真实页面经 import map 按包名加载事件观察门面；extraHtml 注入页面元素（页面留一个输入框
// 供 focus 边界用例触发不冒泡事件），setupScript 注入页面自身的处理器（如 document 冒泡拦截），
// moduleScript 注入页面生产逻辑。测试体经 liteBrowser.t_page() 取共享页。
async function f_withEventsPage(run, { extraHtml = '', setupScript = '', moduleScript = '' } = {}) {
  fs.t_unmock();
  fs.t_mock({ exclude: [new URL('../../', import.meta.url).pathname] });
  liteHttp.t_mock(); liteServer.t_mock();
  const server = liteServer.createServer((req, res) => {
    if (req.url === MODULE_PATH) {
      res.writeHead(200, { 'Content-Type': 'text/javascript' });
      res.end(fs.readFileSync(fileURLToPath(new URL('../../lite-browser-events.mjs', import.meta.url))));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><script type="importmap">{"imports":{"litenvi-node/lite-browser-events.mjs":"${MODULE_PATH}"}}</script>
      <div id="ready">pending</div>
      ${extraHtml}
      <script>${setupScript}</script>
      <script type="module">
        import events from 'litenvi-node/lite-browser-events.mjs';
        document.getElementById('ready').textContent = 'ready';
        ${moduleScript}
      </script>`);
  });
  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    await liteBrowser.t_open();
    const page = liteBrowser.t_page();
    await page.goto(`http://127.0.0.1:${server.port}`);
    await page.waitForFunction(() => document.querySelector('#ready')?.textContent === 'ready');
    return await run();
  } finally {
    // 标准收尾：先 unwatch（摘监听并清空账本），再关停共享浏览器——页面是多条用例共享的单例
    await liteBrowser.t_events.t_unwatch();
    await liteBrowser.t_close();
    liteServer.t_unmock(); liteHttp.t_unmock(); fs.t_unmock();
  }
}

/** 场景：观察记录——真实点击与右键按发生顺序入账，每条含事件类型与 defaultPrevented；
 * 观察从 t_watch 起生效（之前发生的事件不入账）。 */
test('观察记录：真实点击与右键按发生顺序入账', async function test_观察记录_真实点击与右键按发生顺序入账() {
  await f_withEventsPage(async () => {
    const page = liteBrowser.t_page();
    // 输入：先触发一次右键（未观察，不应入账），再开始观察并触发左键 + 右键。
    await page.mouse.click(10, 10, { button: 'right' });
    await liteBrowser.t_events.t_watch(['click', 'contextmenu']);
    await page.mouse.click(10, 10);
    await page.mouse.click(10, 10, { button: 'right' });
    // 预期 1：观察后的事件按发生顺序入账，无页面拦截时 defaultPrevented 为 false
    assert.deepEqual(await liteBrowser.t_events.t_calls(), [
      { type: 'click', defaultPrevented: false },
      { type: 'contextmenu', defaultPrevented: false },
    ], '观察后的事件应按发生顺序入账');
  });
});

/** 场景：defaultPrevented 反映页面处理结果——页面在 document 冒泡阶段拦掉默认行为（同 ATB
 * app.js 注册形态），window 冒泡观察读到的应是处理后的最终值。 */
test('defaultPrevented 反映页面处理结果', async function test_defaultPrevented_反映页面处理结果() {
  await f_withEventsPage(async () => {
    const page = liteBrowser.t_page();
    // 输入：页面在 document 冒泡阶段 preventDefault（页面自身业务），观察 window 冒泡阶段的右键。
    await liteBrowser.t_events.t_watch(['contextmenu']);
    await page.mouse.click(10, 10, { button: 'right' });
    // 预期 1：页面拦截后 defaultPrevented 为 true
    assert.deepEqual(await liteBrowser.t_events.t_calls(), [
      { type: 'contextmenu', defaultPrevented: true },
    ], '页面拦截默认行为后 defaultPrevented 应为 true');
  }, { setupScript: "document.addEventListener('contextmenu', (event) => event.preventDefault());" });
});

/** 场景：只观察——事件传播照常（页面自己的监听照常收到）、不代替页面阻止默认行为、
 * 不往 window 挂任何属性。 */
test('只观察：不改传播、不阻止默认、不往 window 挂属性', async function test_只观察_不改传播_不阻止默认_不往_window_挂属性() {
  await f_withEventsPage(async () => {
    const page = liteBrowser.t_page();
    // 输入：页面自装 window 冒泡监听并渲染到达结果，随后快照 window 属性名并开始观察。
    const windowKeysBefore = await page.evaluate(() => Object.keys(window));
    await liteBrowser.t_events.t_watch(['contextmenu']);
    await page.mouse.click(10, 10, { button: 'right' });
    // 预期 1：页面自己的监听照常收到事件（传播未被改变），且默认行为未被观察器阻止
    await page.waitForFunction(() => document.querySelector('#pageSeen')?.textContent === 'false');
    // 预期 2：观察器记录与页面监听一致
    assert.deepEqual(await liteBrowser.t_events.t_calls(), [{ type: 'contextmenu', defaultPrevented: false }], '观察器应记录到同一事件');
    // 预期 3：观察期间 window 没有新增任何属性
    assert.deepEqual((await page.evaluate(() => Object.keys(window))).filter((key) => !windowKeysBefore.includes(key)), [], '观察门面不得往 window 挂任何属性');
  }, {
    extraHtml: '<div id="pageSeen">pending</div>',
    setupScript: "window.addEventListener('contextmenu', (event) => { document.getElementById('pageSeen').textContent = String(event.defaultPrevented); });",
  });
});

/** 场景：t_watch 生命周期——重复调用换一组类型（旧类型停止记录）而账本保留；非法入参拒绝
 *（含经 Node 侧驱动透传到页面端校验的形态）。 */
test('t_watch：重复调用换一组类型、非法入参拒绝', async function test_t_watch_重复调用换一组类型_非法入参拒绝() {
  await f_withEventsPage(async () => {
    const page = liteBrowser.t_page();
    // 输入：先观察 click 触发一次，再换观察 contextmenu 触发右键与一次左键。
    await liteBrowser.t_events.t_watch(['click']);
    await page.mouse.click(10, 10);
    await liteBrowser.t_events.t_watch(['contextmenu']);
    await page.mouse.click(10, 10, { button: 'right' });
    await page.mouse.click(10, 10);
    // 预期 1：账本保留换组前的 click 记录，且只新增 contextmenu（换组后的左键不再入账）
    assert.deepEqual(await liteBrowser.t_events.t_calls(), [
      { type: 'click', defaultPrevented: false },
      { type: 'contextmenu', defaultPrevented: false },
    ], '换组应保留账本且旧类型停止记录');
    // 输入：依次传入非法 types 形态（经驱动透传到页面端同一校验）。
    for (const invalid of [undefined, 'click', [], [''], ['click', ''], [1]]) {
      // 预期 2：全部拒绝（页面端以 TypeError 拒绝，经驱动回传保留原始消息）
      await assert.rejects(() => liteBrowser.t_events.t_watch(invalid), /需要非空的事件类型字符串数组/, '非法 types 应全部拒绝');
    }
  });
});

/** 场景：t_unwatch——摘除监听并清空账本（读结果须在 unwatch 之前取），未观察时静默 no-op。 */
test('t_unwatch：停止观察并清空账本、未观察时静默', async function test_t_unwatch_停止观察并清空账本_未观察时静默() {
  await f_withEventsPage(async () => {
    const page = liteBrowser.t_page();
    // 输入：观察并触发一次，先读账本再 unwatch。
    await liteBrowser.t_events.t_watch(['click']);
    await page.mouse.click(10, 10);
    // 预期 1：观察期间账本入账（读结果须在 unwatch 之前取）
    assert.deepEqual(await liteBrowser.t_events.t_calls(), [{ type: 'click', defaultPrevented: false }], '观察期间账本应入账');
    // 输入：unwatch 停止观察并清空账本，再触发一次。
    await liteBrowser.t_events.t_unwatch();
    await page.mouse.click(10, 10);
    // 预期 2：unwatch 后账本为空且不再入账（不给下一条用例留残留）
    assert.deepEqual(await liteBrowser.t_events.t_calls(), [], 'unwatch 后账本应清空且不再入账');
    // 输入：重复 unwatch（不应报错）。
    await liteBrowser.t_events.t_unwatch();
    // 预期 3：重复 unwatch 静默 no-op
    assert.deepEqual(await liteBrowser.t_events.t_calls(), [], '重复 unwatch 不应报错');
  });
});

/** 场景：前置与复位——t_calls 未观察过时明确拒绝（防漏装监听误读空账本）；t_reset 清空账本。 */
test('前置与复位：t_calls 未观察时拒绝、t_reset 清空账本', async function test_前置与复位_t_calls_未观察时拒绝_t_reset_清空账本() {
  await f_withEventsPage(async () => {
    const page = liteBrowser.t_page();
    // 输入：未观察先读账本（经驱动透传到页面端同一校验）。
    // 预期 1：未观察时 t_calls 明确拒绝
    await assert.rejects(() => liteBrowser.t_events.t_calls(), /lite-browser-events\.t_calls 需先 t_watch\(\) 开始观察/, '未观察时 t_calls 应明确拒绝');
    // 输入：观察、触发、t_reset 后再读，再触发确认观察仍在。
    await liteBrowser.t_events.t_watch(['click']);
    await page.mouse.click(10, 10);
    await liteBrowser.t_events.t_reset();
    // 预期 2：t_reset 清空账本
    assert.deepEqual(await liteBrowser.t_events.t_calls(), [], 't_reset 应清空账本');
    // 预期 3：t_reset 不影响观察，后续事件照常入账
    await page.mouse.click(10, 10);
    assert.deepEqual(await liteBrowser.t_events.t_calls(), [
      { type: 'click', defaultPrevented: false },
    ], 't_reset 后观察应继续生效');
  });
});

/** 场景：边界——不冒泡的事件（focus）不会到达 window 冒泡阶段，不被观察到。 */
test('边界：不冒泡的事件不入账', async function test_边界_不冒泡的事件不入账() {
  await f_withEventsPage(async () => {
    const page = liteBrowser.t_page();
    // 输入：观察 focus 后聚焦输入框（focus 不冒泡）。
    await liteBrowser.t_events.t_watch(['focus']);
    await page.evaluate(() => document.querySelector('#target').focus());
    // 预期 1：不冒泡事件不入账
    assert.deepEqual(await liteBrowser.t_events.t_calls(), [], '不冒泡的事件不应入账');
  }, { extraHtml: '<input id="target"><input id="other">' });
});

/** 场景：Node 侧前置约束——未观察时 t_calls 明确拒绝，unwatch 静默（Node 实例与页面实例状态互不影响）。 */
test('Node 侧前置：未观察时 t_calls 明确拒绝', function test_Node_侧前置_未观察时_t_calls_明确拒绝() {
  // 输入：Node 侧起手复位后直接调用观察接口。
  events.t_unwatch();
  // 预期 1：t_calls 拒绝并提示先 t_watch
  assert.throws(() => events.t_calls(), /需先 t_watch/, '未观察时 t_calls 应拒绝');
});

/** 场景：非法 types 入参在 Node 侧同样拒绝（与页面同一校验）。 */
test('入参校验：t_watch 拒绝非数组与非法成员', function test_入参校验_t_watch_拒绝非数组与非法成员() {
  // 输入：Node 侧依次传入非法 types 形态。
  for (const invalid of [undefined, 'click', [], [''], [1]]) {
    // 预期 1：全部以 TypeError 拒绝
    assert.throws(() => events.t_watch(invalid), TypeError, '非法 types 应拒绝');
  }
});

/** 场景：包自引用 specifier 与相对导入共享同一单例——业务经 litenvi-node/lite-browser-events.mjs
 * 导入的门面与库内部相对导入必须是同一实例（exports 变动先红）。 */
test('包自引用 specifier 与相对导入共享同一单例', async function test_包自引用_specifier_与相对导入共享同一单例() {
  // 输入：经 litenvi-node 包 specifier 动态导入本模块并与相对导入实例对比。
  const selfRef = await import('litenvi-node/lite-browser-events.mjs');
  assert.equal(selfRef.default, events, '同一模块经不同 specifier 应共享同一实例');
});

/** 场景：纯浏览器模块守卫——模块不得引入任何 Node 模块（同源依赖资源服务把源码原样发给浏览器），
 * 也不得移除或改写页面事件监听（只观察）。 */
test('纯浏览器模块守卫：不引入任何 Node 模块、不改写事件监听', function test_纯浏览器模块守卫_不引入任何_Node_模块_不改写事件监听() {
  // 输入：装配内存世界（排除仓库 scripts 目录透传真实源码）后读取模块源码做静态扫描。
  fs.t_mock({ exclude: [new URL('../../', import.meta.url).pathname] });
  try {
    const source = fs.readFileSync(fileURLToPath(new URL('../../lite-browser-events.mjs', import.meta.url)), 'utf8');
    // 预期 1：无静态 node: 导入
    assert.doesNotMatch(source, /from\s+['"]node:/, '页面端模块不得静态引入 Node 模块');
    // 预期 2：无动态 node: 导入
    assert.doesNotMatch(source, /import\s*\(\s*['"]node:/, '页面端模块不得动态引入 Node 模块');
    // 预期 3：只观察——不得调用 stopPropagation / stopImmediatePropagation / preventDefault（调用形态，注释措辞不算）
    assert.doesNotMatch(source, /\.stop(?:Immediate)?Propagation\(|\.preventDefault\(/, '观察门面不得改变事件传播或阻止默认行为');
  } finally {
    fs.t_unmock();
  }
});
