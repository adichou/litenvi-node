// 浏览器剪贴板门面的黑盒用例：真实页面经 import map 加载模块（同源依赖资源服务口径）。
// 合规口径：页面控制全走 Node 侧驱动（liteBrowser.t_clipboard.*），页面生产逻辑由夹具注入并渲染
// DOM 状态，测试用真实点击与 DOM 断言，不在 evaluate 回调里用 window 临时对象或 navigator.clipboard。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import fs from 'litenvi-node/lite-fs.mjs';
import clipboard from '../../lite-browser-clipboard.mjs';
import liteBrowser from '../../lite-browser.mjs';
import liteHttp from '../../lite-http.mjs';
import liteServer from '../../lite-server.mjs';

const MODULE_PATH = '/vendor/litenvi-node/lite-browser-clipboard.mjs';

// 夹具：真实页面经 import map 按包名加载剪贴板门面；permissions 透传 open（透传剪贴板用例需授予
// 剪贴板权限）；extraHtml 注入页面元素，setupScript 在模块导入前执行（如影子化 navigator.clipboard），
// moduleScript 注入页面生产逻辑（操作 DOM，不挂 window 临时对象）。测试体经 liteBrowser.t_page() 取
// 共享页（page 识别依赖该调用形态，页面回调规则据此生效）。
async function f_withClipboardPage(run, { extraHtml = '', setupScript = '', moduleScript = '' } = {}) {
  fs.t_unmock();
  fs.t_mock({ exclude: [new URL('../../', import.meta.url).pathname] });
  liteHttp.t_mock(); liteServer.t_mock();
  const server = liteServer.createServer((req, res) => {
    if (req.url === MODULE_PATH) {
      res.writeHead(200, { 'Content-Type': 'text/javascript' });
      res.end(fs.readFileSync(fileURLToPath(new URL('../../lite-browser-clipboard.mjs', import.meta.url))));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><script type="importmap">{"imports":{"litenvi-node/lite-browser-clipboard.mjs":"${MODULE_PATH}"}}</script>
      <div id="ready">pending</div>
      ${extraHtml}
      <script>${setupScript}</script>
      <script type="module">
        import clipboard from 'litenvi-node/lite-browser-clipboard.mjs';
        document.getElementById('ready').textContent = 'ready';
        ${moduleScript}
      </script>`);
  });
  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    await liteBrowser.t_open({ permissions: ['clipboard-read', 'clipboard-write'] });
    const page = liteBrowser.t_page();
    await page.goto(`http://127.0.0.1:${server.port}`);
    await page.waitForFunction(() => document.querySelector('#ready')?.textContent === 'ready');
    return await run();
  } finally {
    // 标准收尾：先卸载内存剪贴板（清账本、终止挂起），再关停共享浏览器——页面是多条用例共享的单例
    await liteBrowser.t_clipboard.t_unmock();
    await liteBrowser.t_close();
    liteServer.t_unmock(); liteHttp.t_unmock(); fs.t_unmock();
  }
}

// 页面生产形态：点击复制按钮经门面写入，完成次数渲染进 #copied 供测试断言。
const COPY_PRODUCTION = `
  document.getElementById('copy').addEventListener('click', async () => {
    await clipboard.writeText('会话内容');
    document.getElementById('copied').textContent = String(Number(document.getElementById('copied').textContent || 0) + 1);
  });
`;
const COPY_PAGE = {
  extraHtml: '<button id="copy">复制</button><div id="copied">0</div>',
  moduleScript: COPY_PRODUCTION,
};

/** 场景：默认透传——页面生产与 Node 侧驱动的写入都命中真实剪贴板；页面实例与生产所用实例是
 * 同一单例（驱动的挂起闸门能接管页面生产写入）。 */
test('默认透传：命中真实剪贴板、页面生产与驱动同一实例', async function test_默认透传_命中真实剪贴板_页面生产与驱动同一实例() {
  await f_withClipboardPage(async () => {
    const page = liteBrowser.t_page();
    // 输入：Node 侧经驱动透传写入并读回。
    await liteBrowser.t_clipboard.t_writeText('透传文本');
    // 预期 1：透传写入命中真实剪贴板（透传读回一致）
    assert.equal(await liteBrowser.t_clipboard.t_readText(), '透传文本', '透传写入应命中真实剪贴板');
    // 输入：页面生产（复制按钮）经页面实例门面写入。
    await page.click('#copy');
    await page.waitForFunction(() => document.querySelector('#copied')?.textContent === '1');
    // 预期 2：页面生产经门面的透传写入同样命中真实剪贴板
    assert.equal(await liteBrowser.t_clipboard.t_readText(), '会话内容', '页面生产的透传写入应命中真实剪贴板');
    // 输入：Node 侧开启挂起闸门后再触发页面生产写入。
    await liteBrowser.t_clipboard.t_mock({ writeWait: true });
    await page.click('#copy');
    // 预期 3：驱动的 mock 接管页面生产所用的同一实例（写入挂起在途且入账）
    assert.deepEqual(await liteBrowser.t_clipboard.t_calls(), [{ method: 'writeText', text: '会话内容' }], '驱动的 mock 应回到页面生产所用的同一实例');
    assert.equal(await liteBrowser.t_clipboard.t_pendingWrites(), 1, '页面生产写入应挂起在途');
    // 归位：放行批次让页面 await 续体跑完
    await liteBrowser.t_clipboard.t_releaseWrites();
    await page.waitForFunction(() => document.querySelector('#copied')?.textContent === '2');
  }, COPY_PAGE);
});

/** 场景：t_mock——内存剪贴板不碰真实剪贴板；预置内容、页面生产写入入账、独立副本、t_reset 清空。 */
test('t_mock：内存世界不碰真实剪贴板、预置与入账、独立副本、t_reset 清空', async function test_t_mock_内存世界不碰真实剪贴板_预置与入账_独立副本_t_reset_清空() {
  await f_withClipboardPage(async () => {
    const page = liteBrowser.t_page();
    // 输入：先在真实剪贴板放内容（透传写入），再启用内存剪贴板。
    await liteBrowser.t_clipboard.t_writeText('真实内容');
    await liteBrowser.t_clipboard.t_mock({ text: '预置文本' });
    // 预期 1：mock 读取返回预置内容
    assert.equal(await liteBrowser.t_clipboard.t_readText(), '预置文本', 'mock 后读取应返回预置内容');
    // 输入：页面生产经门面写入（此时为内存剪贴板）。
    await page.click('#copy');
    await page.waitForFunction(() => document.querySelector('#copied')?.textContent === '1');
    // 预期 2：mock 写入更新内存内容
    assert.equal(await liteBrowser.t_clipboard.t_readText(), '会话内容', 'mock 写入应更新内存内容');
    // 预期 3：账本按发生顺序记录方法与文本（驱动读取也入账）
    assert.deepEqual(await liteBrowser.t_clipboard.t_calls(), [
      { method: 'readText', text: '预置文本' },
      { method: 'writeText', text: '会话内容' },
      { method: 'readText', text: '会话内容' },
    ], '调用账本应按发生顺序记录方法与文本');
    // 预期 4：每次调用返回独立副本（两次取回是不同数组、内容一致）
    const firstCalls = await liteBrowser.t_clipboard.t_calls();
    assert.notEqual(await liteBrowser.t_clipboard.t_calls(), firstCalls, '重复读取应返回独立副本');
    assert.deepEqual(await liteBrowser.t_clipboard.t_calls(), firstCalls, '独立副本内容应与账本一致');
    // 输入：t_reset 清空记录与内容后再读。
    await liteBrowser.t_clipboard.t_reset();
    // 预期 5：t_reset 清空账本与内存内容
    assert.deepEqual(await liteBrowser.t_clipboard.t_calls(), [], 't_reset 应清空调用账本');
    assert.equal(await liteBrowser.t_clipboard.t_readText(), '', 't_reset 应清空内存内容');
    // 预期 6：真实剪贴板保持原样（unmock 后透传读回仍是进场前的内容）
    await liteBrowser.t_clipboard.t_unmock();
    assert.equal(await liteBrowser.t_clipboard.t_readText(), '真实内容', 'mock 不得触碰真实剪贴板');
  }, COPY_PAGE);
});

/** 场景：失败注入——writeError/readError 让对应方向按注入值拒绝，该次调用仍入账。 */
test('t_mock 注入失败：对应方向按注入值拒绝且调用仍入账', async function test_t_mock_注入失败_对应方向按注入值拒绝且调用仍入账() {
  await f_withClipboardPage(async () => {
    // 输入：注入写失败与读失败后各调用一次。
    await liteBrowser.t_clipboard.t_mock({ writeError: new Error('权限被拒'), readError: new TypeError('读取失败') });
    // 预期 1：写入按注入的 writeError 拒绝
    await assert.rejects(() => liteBrowser.t_clipboard.t_writeText('这次会失败'), /权限被拒/, 'writeError 注入应让写入按注入值拒绝');
    // 预期 2：读取按注入的 readError 拒绝
    await assert.rejects(() => liteBrowser.t_clipboard.t_readText(), /读取失败/, 'readError 注入应让读取按注入值拒绝');
    // 预期 3：注入失败的调用仍按发生顺序入账
    assert.deepEqual(await liteBrowser.t_clipboard.t_calls(), [
      { method: 'writeText', text: '这次会失败' },
      { method: 'readText', text: undefined },
    ], '注入失败的调用仍应入账');
  });
});

/** 场景：t_unmock——丢弃内存实现与账本、恢复透传；重复 t_mock 是全新的内存世界（不继承
 * 预置、账本与挂起，被替换世界挂起中的写入以 AbortError 结束）。 */
test('t_unmock：丢弃一切恢复透传；重复 t_mock 是全新的内存世界', async function test_t_unmock_丢弃一切恢复透传_重复_t_mock_是全新的内存世界() {
  await f_withClipboardPage(async () => {
    // 输入：mock 写入一笔后重复 mock 换预置（换上挂起闸门，供下一步挂起写入）。
    await liteBrowser.t_clipboard.t_mock({ text: '一' });
    await liteBrowser.t_clipboard.t_writeText('先记一笔');
    await liteBrowser.t_clipboard.t_mock({ text: '二', writeWait: true });
    // 预期 1：重复 t_mock 是干净的内存世界（账本清空、内容为新预置）
    assert.deepEqual(await liteBrowser.t_clipboard.t_calls(), [], '重复 mock 不应继承旧账本');
    assert.equal(await liteBrowser.t_clipboard.t_readText(), '二', '重复 mock 应使用新预置内容');
    // 输入：在挂起闸门下发起写入，再重复 mock（换全新世界并终止旧挂起）。
    const staleWrite = liteBrowser.t_clipboard.t_writeText('旧挂起'); // 挂起中的驱动写入：先拿 Promise 不 await
    // 先挂上拒绝断言再重复 mock：拒绝落地的时机早于 await，防 unhandledRejection
    const staleRejection = assert.rejects(() => staleWrite, /The operation was aborted\./, '重复 mock 应以 AbortError 终止旧挂起写入');
    await liteBrowser.t_clipboard.t_mock({ text: '三' });
    await staleRejection;
    // 预期 2：重复 mock 不继承挂起写入
    assert.equal(await liteBrowser.t_clipboard.t_pendingWrites(), 0, '重复 mock 不应继承挂起写入');
    // 输入：unmock 后调用观察接口并写透传。
    await liteBrowser.t_clipboard.t_unmock();
    // 预期 3：t_unmock 后 t_calls 明确拒绝
    await assert.rejects(() => liteBrowser.t_clipboard.t_calls(), /需先 t_mock/, 'unmock 后观察接口应明确拒绝');
    // 预期 4：t_unmock 后写透传命中真实剪贴板
    await liteBrowser.t_clipboard.t_writeText('透传恢复');
    assert.equal(await liteBrowser.t_clipboard.t_readText(), '透传恢复', 'unmock 后写入应命中真实剪贴板');
  });
});

/** 场景：t_mock 不依赖 navigator.clipboard——原生剪贴板缺失（非安全上下文形态）时内存剪贴板仍可用。 */
test('t_mock 不依赖 navigator.clipboard：原生缺失时内存剪贴板仍可用', async function test_t_mock_不依赖_navigator_clipboard_原生缺失时内存剪贴板仍可用() {
  // 输入：模块导入前把 navigator.clipboard 影子化为 undefined（页面生产渲染能力状态）。
  await f_withClipboardPage(async () => {
    const page = liteBrowser.t_page();
    // 预期 1：原生剪贴板确已缺失（页面生产自报能力状态）
    assert.equal(await page.locator('#nativeState').textContent(), 'absent', '夹具应成功影子化 navigator.clipboard');
    // 输入：原生缺失时启用内存剪贴板并经驱动读写。
    await liteBrowser.t_clipboard.t_mock({ text: '无原生也可用' });
    await liteBrowser.t_clipboard.t_writeText('写入记录');
    // 预期 2：mock 的内存剪贴板照常读写
    assert.equal(await liteBrowser.t_clipboard.t_readText(), '写入记录', '原生缺失时 mock 的内存剪贴板应照常读写');
  }, {
    setupScript: "Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });",
    extraHtml: '<div id="nativeState">pending</div>',
    moduleScript: "document.getElementById('nativeState').textContent = navigator.clipboard === undefined ? 'absent' : 'present';",
  });
});

/** 场景：Node 侧前置约束——未 t_mock 时 t_calls/t_reset 明确拒绝（Node 实例与页面实例状态互不影响）。 */
test('前置约束：未 t_mock 时 t_calls/t_reset 明确拒绝', function test_前置约束_未_t_mock_时_t_calls_t_reset_明确拒绝() {
  // 输入：Node 侧起手复位后直接调用观察接口。
  clipboard.t_unmock();
  // 预期 1：t_calls 拒绝并提示先 t_mock
  assert.throws(() => clipboard.t_calls(), /需先 t_mock/, '未 mock 时 t_calls 应拒绝');
  // 预期 2：t_reset 拒绝并提示先 t_mock
  assert.throws(() => clipboard.t_reset(), /需先 t_mock/, '未 mock 时 t_reset 应拒绝');
});

/** 场景：入参校验——t_mock 拒绝非对象 options 与非字符串 text；合法形态可用并在 finally 归位。 */
test('入参校验：t_mock 拒绝非对象 options 与非字符串 text', function test_入参校验_t_mock_拒绝非对象_options_与非字符串_text() {
  // 输入：Node 侧依次传入非法 options 形态。
  clipboard.t_unmock();
  // 预期 1：null / 数组 / 字符串 options 均拒绝
  for (const invalid of [null, [], 'x']) {
    assert.throws(() => clipboard.t_mock(invalid), TypeError, '非法 options 应拒绝');
  }
  // 预期 2：非字符串 text 拒绝
  assert.throws(() => clipboard.t_mock({ text: 42 }), TypeError, '非字符串 text 应拒绝');
  // 预期 3：合法形态可用，finally 归位
  try {
    assert.equal(clipboard.t_mock({ text: 'ok' }), clipboard, '合法 options 应启用 mock 并返回门面');
  } finally {
    clipboard.t_unmock();
  }
});

/** 场景：包自引用 specifier 与相对导入共享同一单例——业务经 litenvi-node/lite-browser-clipboard.mjs
 * 导入的门面与库内部相对导入必须是同一实例（exports 变动先红）。 */
test('包自引用 specifier 与相对导入共享同一单例', async function test_包自引用_specifier_与相对导入共享同一单例() {
  // 输入：经 litenvi-node 包 specifier 动态导入本模块并与相对导入实例对比。
  const selfRef = await import('litenvi-node/lite-browser-clipboard.mjs');
  assert.equal(selfRef.default, clipboard, '同一模块经不同 specifier 应共享同一实例');
});

/** 场景：纯浏览器模块守卫——模块不得引入任何 Node 模块（同源依赖资源服务把源码原样发给浏览器），
 * 也不得改写 navigator.clipboard 全局（只经门面转给原生，不替换页面全局）。 */
test('纯浏览器模块守卫：不引入任何 Node 模块、不改写剪贴板全局', function test_纯浏览器模块守卫_不引入任何_Node_模块_不改写剪贴板全局() {
  // 输入：装配内存世界（排除仓库 scripts 目录透传真实源码）后读取模块源码做静态扫描。
  fs.t_mock({ exclude: [new URL('../../', import.meta.url).pathname] });
  try {
    const source = fs.readFileSync(fileURLToPath(new URL('../../lite-browser-clipboard.mjs', import.meta.url)), 'utf8');
    // 预期 1：无静态 node: 导入
    assert.doesNotMatch(source, /from\s+['"]node:/, '页面端模块不得静态引入 Node 模块');
    // 预期 2：无动态 node: 导入
    assert.doesNotMatch(source, /import\s*\(\s*['"]node:/, '页面端模块不得动态引入 Node 模块');
    // 预期 3：不得赋值 navigator.clipboard（不改写页面全局）
    assert.doesNotMatch(source, /navigator\.clipboard\s*=/, '页面端模块不得改写 navigator.clipboard 全局');
    // 预期 4：不得对 navigator 做属性定义（影子化全局等同改写）
    assert.doesNotMatch(source, /defineProperty\((?:globalThis\.)?navigator/, '页面端模块不得对 navigator 做属性定义');
  } finally {
    fs.t_unmock();
  }
});

/** 场景：writeWait 闸门——挂起写入调用时即入账但内容不更新、条数可查；放行按调用顺序完成且
 * 内容为最后一条写入；放行后闸门关闭，后续写入立即完成；要再挂起一批须重新 t_mock({ writeWait: true })。 */
test('writeWait：挂起即入账、放行按序完成、放行后闸门关闭', async function test_writeWait_挂起即入账_放行按序完成_放行后闸门关闭() {
  await f_withClipboardPage(async () => {
    // 输入：开启挂起闸门（非法 writeWait 形态先确认被拒），页面生产发起一笔写入。
    await liteBrowser.t_clipboard.t_mock({ text: '预置', writeWait: true });
    await assert.rejects(() => liteBrowser.t_clipboard.t_mock({ writeWait: 'yes' }), /writeWait 须为布尔值/, 'writeWait 非布尔应拒绝');
    await liteBrowser.t_clipboard.t_mock({ text: '预置', writeWait: true });
    const page = liteBrowser.t_page();
    await page.click('#copy');
    // 预期 1：挂起写入调用时即入账、条数可查、内容保持预置（页面完成计数不前进）
    assert.deepEqual(await liteBrowser.t_clipboard.t_calls(), [{ method: 'writeText', text: '会话内容' }], '挂起写入应在调用时入账');
    assert.equal(await liteBrowser.t_clipboard.t_pendingWrites(), 1, '挂起中的写入应可计数');
    assert.equal(await liteBrowser.t_clipboard.t_readText(), '预置', '放行前内容应保持预置');
    assert.equal(await page.locator('#copied').textContent(), '0', '放行前页面完成回调不得执行');
    // 输入：放行批次，核对放行结果、闸门关闭与重新挂起。
    const released = await liteBrowser.t_clipboard.t_releaseWrites();
    await page.waitForFunction(() => document.querySelector('#copied')?.textContent === '1');
    // 预期 2：放行返回条数、挂起清零、内容为最后一条写入、账本不重复入账
    assert.equal(released, 1, '放行应返回完成条数');
    assert.equal(await liteBrowser.t_clipboard.t_pendingWrites(), 0, '放行后挂起应清零');
    assert.equal(await liteBrowser.t_clipboard.t_readText(), '会话内容', '放行后内容应为最后一条写入');
    assert.equal((await liteBrowser.t_clipboard.t_calls()).filter((call) => call.method === 'writeText').length, 1, '放行不重新入账');
    // 预期 3：放行后闸门关闭，后续驱动写入立即完成
    await liteBrowser.t_clipboard.t_writeText('后续写入');
    assert.equal(await liteBrowser.t_clipboard.t_readText(), '后续写入', '放行后写入应立即完成');
    // 输入：重新挂起一批（须重复 t_mock）并放行。
    await liteBrowser.t_clipboard.t_mock({ text: '再次预置', writeWait: true });
    const rearmed = liteBrowser.t_clipboard.t_writeText('再挂起'); // 挂起中的驱动写入：先拿 Promise 不 await
    assert.equal(await liteBrowser.t_clipboard.t_pendingWrites(), 1, '重新挂起应经重复 t_mock 生效');
    await liteBrowser.t_clipboard.t_releaseWrites();
    await rearmed;
    // 预期 4：重新挂起的批次放行后内容正确
    assert.equal(await liteBrowser.t_clipboard.t_readText(), '再挂起', '重新挂起的批次放行后内容正确');
  }, COPY_PAGE);
});

/** 场景：在途重复点击只写一次——页面单飞守卫配合挂起闸门与真实点击（ATB「复制在途只写一次
 * 剪贴板」「放行后收尾恰一次」场景的门面侧形态）。 */
test('writeWait：在途重复点击只产生一次写入与一次收尾', async function test_writeWait_在途重复点击只产生一次写入与一次收尾() {
  await f_withClipboardPage(async () => {
    const page = liteBrowser.t_page();
    // 输入：开启挂起闸门后真实点击复制按钮两次（页面生产在途只发一次写入）。
    await liteBrowser.t_clipboard.t_mock({ writeWait: true });
    await page.click('#copy');
    await page.click('#copy');
    // 预期 1：在途守卫只发起一次写入（挂起在途、完成回调未执行）
    assert.deepEqual(await liteBrowser.t_clipboard.t_calls(), [{ method: 'writeText', text: '会话内容' }], '在途重复点击应只入账一次写入');
    assert.equal(await liteBrowser.t_clipboard.t_pendingWrites(), 1, '在途写入应挂起');
    assert.equal(await page.locator('#copied').textContent(), '0', '放行前页面完成回调不得执行');
    // 输入：放行挂起写入。
    await liteBrowser.t_clipboard.t_releaseWrites();
    // 预期 2：放行后页面完成回调恰发生一次（等待页面 await 续体跑完）
    await page.waitForFunction(() => document.querySelector('#copied')?.textContent === '1');
    // 预期 3：内存内容为该次写入
    assert.equal(await liteBrowser.t_clipboard.t_readText(), '会话内容', '放行后内容应为该次写入');
  }, {
    extraHtml: '<button id="copy">复制</button><div id="copied">0</div>',
    moduleScript: `
      let inFlight = false;
      document.getElementById('copy').addEventListener('click', async () => {
        if (inFlight) return;
        inFlight = true;
        try {
          await clipboard.writeText('会话内容');
          document.getElementById('copied').textContent = String(Number(document.getElementById('copied').textContent || 0) + 1);
        } finally { inFlight = false; }
      });
    `,
  });
});

/** 场景：t_unmock 终止挂起写入——挂起的 Promise 以 AbortError 明确结束，不留永远不结算的 Promise。 */
test('writeWait：t_unmock 以 AbortError 终止挂起写入', async function test_writeWait_t_unmock_以_AbortError_终止挂起写入() {
  await f_withClipboardPage(async () => {
    // 输入：驱动发起挂起写入后直接卸载内存世界。
    await liteBrowser.t_clipboard.t_mock({ text: '预置', writeWait: true });
    const pendingWrite = liteBrowser.t_clipboard.t_writeText('悬挂写入'); // 挂起中的驱动写入：先拿 Promise 不 await
    // 先挂上拒绝断言再 unmock：拒绝落地的时机早于 await，防 unhandledRejection
    const rejection = assert.rejects(() => pendingWrite, /The operation was aborted\./, 'unmock 应以 AbortError 明确终止挂起写入');
    // 预期 1：挂起在 unmock 前可计数
    assert.equal(await liteBrowser.t_clipboard.t_pendingWrites(), 1, '挂起写入应可计数');
    // 输入：unmock 卸载内存世界。
    await liteBrowser.t_clipboard.t_unmock();
    // 预期 2：unmock 后挂起写入以 AbortError 明确结束
    await rejection;
    // 预期 3：unmock 后观察接口明确拒绝（挂起队列随内存实现丢弃）
    await assert.rejects(() => liteBrowser.t_clipboard.t_pendingWrites(), /需先 t_mock/, 'unmock 后观察接口应明确拒绝');
  });
});

/** 场景：writeWait 与 writeError 同时注入——挂起批次在放行时按失败语义拒绝，内容不更新。 */
test('writeWait：放行时按 writeError 拒绝且内容不更新', async function test_writeWait_放行时按_writeError_拒绝且内容不更新() {
  await f_withClipboardPage(async () => {
    // 输入：挂起 + 写失败同时注入，发起一笔挂起写入后放行。
    await liteBrowser.t_clipboard.t_mock({ text: '预置', writeWait: true, writeError: new Error('权限被拒') });
    const pendingWrite = liteBrowser.t_clipboard.t_writeText('会失败的在途写入'); // 挂起中的驱动写入：先拿 Promise 不 await
    // 先挂上拒绝断言再放行：拒绝落地的时机早于 await，防 unhandledRejection
    const rejection = assert.rejects(() => pendingWrite, /权限被拒/, '放行应按 writeError 语义拒绝');
    // 预期 1：挂起在途可计数，放行返回条数
    assert.equal(await liteBrowser.t_clipboard.t_pendingWrites(), 1, '挂起写入应可计数');
    assert.equal(await liteBrowser.t_clipboard.t_releaseWrites(), 1, '放行应返回完成条数');
    // 预期 2：放行按注入的 writeError 语义拒绝
    await rejection;
    // 预期 3：失败批次不更新内容，调用已在挂起时入账（先取账本再读内容，读取本身入账）
    assert.deepEqual(await liteBrowser.t_clipboard.t_calls(), [{ method: 'writeText', text: '会失败的在途写入' }], '失败批次应在挂起时入账');
    assert.equal(await liteBrowser.t_clipboard.t_readText(), '预置', '失败批次应保留预置内容');
  });
});

/** 场景：t_reset 不影响挂起中的写入——账本与内容清空，挂起仍可放行（放行完成不重新入账，
 * 与 lite-child_process「账本清空、在册子进程保留」同一口径）。 */
test('writeWait：t_reset 保留挂起中的写入', async function test_writeWait_t_reset_保留挂起中的写入() {
  await f_withClipboardPage(async () => {
    // 输入：两笔挂起写入后清空账本与内容，再放行。
    await liteBrowser.t_clipboard.t_mock({ text: '预置', writeWait: true });
    const firstWrite = liteBrowser.t_clipboard.t_writeText('跨清空的挂起写入'); // 挂起中的驱动写入：先拿 Promise 不 await
    const secondWrite = liteBrowser.t_clipboard.t_writeText('另一笔'); // 同批挂起
    await liteBrowser.t_clipboard.t_reset();
    // 预期 1：t_reset 清空账本，挂起保留（内容留待放行后核对——读取本身入账，先取账本）
    assert.deepEqual(await liteBrowser.t_clipboard.t_calls(), [], 't_reset 应清空调用账本');
    assert.equal(await liteBrowser.t_clipboard.t_pendingWrites(), 2, 't_reset 应保留挂起中的写入');
    // 输入：放行跨清空的挂起批次。
    assert.equal(await liteBrowser.t_clipboard.t_releaseWrites(), 2, '放行应完成跨清空的挂起批次');
    await firstWrite;
    await secondWrite;
    // 预期 2：放行按序完成（账本不重新入账——先取账本再读内容，读取本身入账）
    assert.deepEqual(await liteBrowser.t_clipboard.t_calls(), [], '放行不重新入账');
    assert.equal(await liteBrowser.t_clipboard.t_readText(), '另一笔', '放行后内容应为最后一条写入且旧内容已随 t_reset 清空');
    // 预期 3：挂起写入正常完成（不被 t_reset 终止，await 已验证完成）且挂起队列清空
    assert.equal(await liteBrowser.t_clipboard.t_pendingWrites(), 0, '放行后挂起队列应清空');
  });
});

/** 场景：卸载后再装配——读到干净的空状态（预置内容、调用账本、失败注入、挂起写入都不残留），
 * 锁住「每条用例结束必须卸载」的清理契约。 */
test('卸载后再装配：读到干净的空状态', async function test_卸载后再装配_读到干净的空状态() {
  await f_withClipboardPage(async () => {
    // 输入：装上带预置、失败注入与挂起写入的世界，然后卸载再装配。
    await liteBrowser.t_clipboard.t_mock({ text: '旧预置', writeWait: true, writeError: new Error('旧注入') });
    const staleWrite = liteBrowser.t_clipboard.t_writeText('旧挂起'); // 挂起中的驱动写入：先拿 Promise 不 await
    // 先挂上拒绝断言再 unmock：拒绝落地的时机早于 await，防 unhandledRejection
    const staleRejection = assert.rejects(() => staleWrite, /The operation was aborted\./, '卸载应以 AbortError 终止旧挂起写入');
    await liteBrowser.t_clipboard.t_unmock();
    await staleRejection;
    await liteBrowser.t_clipboard.t_mock({ text: '新预置' });
    // 预期 1：账本为空（不继承旧账本——先取账本再读内容，读取本身入账）
    assert.deepEqual(await liteBrowser.t_clipboard.t_calls(), [], '卸载后再装配账本应为空');
    // 预期 2：内容是新预置（不继承旧预置）
    assert.equal(await liteBrowser.t_clipboard.t_readText(), '新预置', '卸载后再装配应读到新预置');
    // 预期 3：旧注入不残留（写入成功并更新内容）
    await liteBrowser.t_clipboard.t_writeText('新写入');
    assert.equal(await liteBrowser.t_clipboard.t_readText(), '新写入', '卸载后再装配不得继承旧注入');
    // 预期 4：无挂起残留
    assert.equal(await liteBrowser.t_clipboard.t_pendingWrites(), 0, '卸载后再装配不得残留挂起写入');
  });
});
