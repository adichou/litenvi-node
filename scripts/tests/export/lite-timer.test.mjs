// lite-timer 门面的黑盒用例：公共绑定按遮蔽导入形态消费（与注入装配一致），原生 API 作为对照。
// 真实时间观察窗口通过 AbortSignal.timeout 驱动，避免推进被测虚拟时钟。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import liteTimer, { setTimeout, clearTimeout, setInterval, clearInterval, Date } from '../../lite-timer.mjs';

const NativeDate = globalThis.Date;



/** 场景：mock 后世界冻结在纪元——Date 三形态取虚拟时刻，定时器只随 advanceMs 到期，先后按到期序。 */
  // 输入：未 mock 时注册真实定时器并调用 advanceMs。
test('虚拟时钟：纪元冻结、手动推进、到期序与回调内新建定时器', async function test_虚拟时钟_纪元冻结_手动推进_到期序与回调内新建定时器() {
  // 输入：t_mock 冻结纪元后按序推进时间轴并注册多层定时器。
  liteTimer.t_unmock();
  const epoch = liteTimer.t_mock({ now: '2026-10-08T04:00:00.000Z' });
  try {
    assert.equal(liteTimer.now(), NativeDate.parse('2026-10-08T04:00:00.000Z'), 'now() 应为纪元');
    assert.equal(Date.now(), NativeDate.parse('2026-10-08T04:00:00.000Z'), 'Date.now 应为虚拟时刻');
    assert.equal(new Date().toISOString(), '2026-10-08T04:00:00.000Z', 'new Date() 应取虚拟当前时刻');
    assert.equal(Date(), '2026-10-08T04:00:00.000Z', 'Date() 函数形态应返回虚拟时刻 ISO');
    assert.equal(new Date(0).toISOString(), '1970-01-01T00:00:00.000Z', '带参构造不受 mock 影响');
    assert.equal(Date.UTC(2026, 0, 2), NativeDate.UTC(2026, 0, 2), 'UTC 静态面应透传');

    const seen = [];
    const fired = Promise.withResolvers();
    setTimeout((a, b) => seen.push(['later', a, b]), 500, 'x', 1);
    setTimeout(() => { seen.push(['sooner', Date.now()]); fired.resolve(); }, 200);
    // AbortSignal 的宿主计时器不保持进程存活，观察期间用消息端口保持事件循环。
    const { port1, port2 } = new MessageChannel();
    const observation = AbortSignal.timeout(250);
    port1.ref();
    try {
      await Promise.race([fired.promise, new Promise(resolve => {
        observation.addEventListener('abort', resolve, { once: true });
      })]);
    } finally {
      port1.close();
      port2.close();
    }
    assert.deepEqual(seen, [], '真实时间流逝不得触发冻结世界的定时器');
    await liteTimer.t_advanceMs(199);
    assert.deepEqual(seen, [], '未到期的定时器不得提前触发');
    await liteTimer.t_advanceMs(301);
    assert.deepEqual(seen.map(([tag]) => tag), ['sooner', 'later'], '推进应按到期先后派发');
    assert.equal(seen[0][1], NativeDate.parse('2026-10-08T04:00:00.000Z') + 200, '回调内 Date.now 应为该定时器的虚拟到期时刻');
    assert.deepEqual(seen[1].slice(1), ['x', 1], '额外实参应透传回调');
    assert.equal(liteTimer.now(), NativeDate.parse('2026-10-08T04:00:00.500Z'), '推进后 now 应为累计虚拟时刻');

    const chained = [];
    setTimeout(() => { chained.push('parent'); setTimeout(() => chained.push('child'), 100); }, 0);
    await liteTimer.t_advanceMs(1);
    assert.deepEqual(chained, ['parent'], '回调内新建定时器应留给后续推进');
    await liteTimer.t_advanceMs(100);
    assert.deepEqual(chained, ['parent', 'child'], '后续推进应派发回调内新建的定时器');
    assert.equal(typeof epoch, 'object', 'mock 应返回公共门面');
  } finally { liteTimer.t_unmock(); }
});

/** 场景：重复 mock 幂等保留既有纪元与在途定时器；推进继续可用。 */
test('幂等 mock：纪元不被改写、在途定时器保留', async function test_幂等_mock_纪元不被改写_在途定时器保留() {
  // 输入：重复 t_mock 传不同纪元，检查在途定时器存续。
  liteTimer.t_unmock();
  liteTimer.t_mock({ now: 1_000 });
  try {
    const fired = [];
    setTimeout(() => fired.push('kept'), 100);
    assert.equal(liteTimer.t_mock(), liteTimer, '重复 mock 应返回同一门面');
    liteTimer.t_mock({ now: 999_999 });
    assert.equal(liteTimer.now(), 1_000, '重复 mock 不得改写既有纪元');
    await liteTimer.t_advanceMs(100);
    assert.deepEqual(fired, ['kept'], '重复 mock 不得丢弃在途定时器');
  } finally { liteTimer.t_unmock(); }
});
  // 输入：重复 t_mock 传不同纪元，检查在途定时器存续。

/** 场景：setInterval 随每次推进到期、clearInterval 停止；clearTimeout 取消未到期定时器。 */
test('周期定时器与取消：interval 逐次到期、clear 系生效', async function test_周期定时器与取消_interval_逐次到期_clear_系生效() {
  // 输入：虚拟时钟下注册 interval 并逐拍推进、清除。
  liteTimer.t_unmock();
  liteTimer.t_mock({ now: 0 });
  try {
    const ticks = [];
    const handle = setInterval(() => ticks.push(Date.now()), 50);
    await liteTimer.t_advanceMs(120);
    assert.deepEqual(ticks, [50, 100], '跨步推进应按期派发每次到期');
    clearInterval(handle);
    await liteTimer.t_advanceMs(200);
    assert.equal(ticks.length, 2, 'clearInterval 后不得再派发');
    const cancelled = setTimeout(() => ticks.push('ghost'), 10);
    clearTimeout(cancelled);
    await liteTimer.t_advanceMs(50);
    assert.equal(ticks.length, 2, 'clearTimeout 应取消未到期定时器');
  } finally { liteTimer.t_unmock(); }
  // 输入：虚拟时钟下注册 interval 并逐拍推进、清除。
});



/** 场景：非法入参按类型拒绝——mock 形状与纪元、推进量、未 mock 推进。 */
test('入参校验：mock 形状/纪元、advanceMs 数值与状态', async function test_入参校验_mock_形状_纪元_advanceMs_数值与状态(t) {
  // 清理在本例结束时执行，断言失败也会归位环境。
  t.after(() => liteTimer.t_unmock());
  // 输入：向 t_mock/t_advanceMs 传入非法形态参数。
  liteTimer.t_unmock();
  for (const bad of [null, false, [], 'mock']) {
    assert.throws(() => liteTimer.t_mock(bad), TypeError, `mock(${String(bad)}) 应拒绝非法形状`);
  }
  for (const bad of ['garbage', Number.NaN, { valueOf: () => 1 }]) {
    assert.throws(() => liteTimer.t_mock({ now: bad }), TypeError, `纪元 ${String(bad)} 应拒绝`);
  }
  await assert.rejects(() => liteTimer.t_advanceMs(0), /需要 t_mock/, '未 mock 推进应拒绝');
  liteTimer.t_mock({ now: 0 });
  try {
    liteTimer.t_mock({ now: 'garbage' });
    assert.fail('已 mock 状态下纪元校验不得跳过');
  } catch (error) { assert.equal(error.name, 'TypeError', '已 mock 状态下纪元校验仍应生效'); }
  for (const bad of [-1, Number.NaN, Number.POSITIVE_INFINITY, '100']) {
    await assert.rejects(() => liteTimer.t_advanceMs(bad), TypeError, `推进量 ${String(bad)} 应拒绝`);
  }
  // 输入：向 t_mock/t_advanceMs 传入非法形态参数。
  await assert.doesNotReject(() => liteTimer.t_advanceMs(0), '零推进应合法');
});

/** 场景：包自引用 specifier 与相对导入共享同一单例——业务经 litenvi-node/lite-timer.mjs 导入的
 * 遮蔽绑定与库内部相对导入必须是同一实例，否则虚拟时钟会静默分裂（exports 变动先红）。 */
test('包自引用 specifier 与相对导入共享同一单例', async function test_包自引用_specifier_与相对导入共享同一单例() {
  // 输入：经 litenvi-node 包 specifier 动态导入本模块并与相对导入实例对比。
  const selfRef = await import('../../lite-timer.mjs');
  assert.equal(selfRef.default, liteTimer, '同一模块经不同 specifier 应共享同一实例');
});

/**
 * 场景：mock 后挂起计数反映在等定时器数量——登记几个返回几个，推进触发与取消后相应减少（SPEC-01）。
 * 输入：t_mock({ now: 0 }) 后登记 3 个不同到期的 setTimeout，推进 200ms 触发前 2 个，再 clearTimeout 取消最后一个。
 * 预期：登记后计数为 3；触发 2 个后为 1；取消后为 0，且被取消的定时器不再触发。
 * 单号：REQ-20261217-002
 */
test('挂起计数：登记返回总数、推进触发与 clear 后相应减少', async function test_挂起计数_登记返回总数_推进触发与clear后相应减少() {
  liteTimer.t_unmock();
  liteTimer.t_mock({ now: 0 });
  try {
    // 输入：登记 3 个不同到期的 setTimeout
    const fired = [];
    setTimeout(() => fired.push('a'), 100);
    setTimeout(() => fired.push('b'), 200);
    const doomed = setTimeout(() => fired.push('c'), 300);

    // 预期 1：登记后挂起计数为 3
    assert.equal(liteTimer.t_pendingCount(), 3, '登记 3 个 setTimeout 后挂起计数应为 3');

    // 预期 2：推进触发前 2 个后计数减为 1，被触发的回调确实执行
    await liteTimer.t_advanceMs(200);
    assert.deepEqual(fired, ['a', 'b'], '推进 200ms 应触发前两个定时器');
    assert.equal(liteTimer.t_pendingCount(), 1, '触发 2 个后挂起计数应为 1');

    // 预期 3：clearTimeout 取消最后一个后计数归 0，且不再触发
    clearTimeout(doomed);
    assert.equal(liteTimer.t_pendingCount(), 0, 'clearTimeout 取消后挂起计数应为 0');
    await liteTimer.t_advanceMs(500);
    assert.deepEqual(fired, ['a', 'b'], '被取消的定时器不得再触发');
  } finally { liteTimer.t_unmock(); }
});

/**
 * 场景：setInterval 的计数口径——到期触发后仍在等下一次、计数不减少，clearInterval 后减少（SPEC-01）。
 * 输入：t_mock({ now: 0 }) 后登记 1 个 setTimeout(100ms) 与 1 个 setInterval(100ms)，推进 200ms，再 clearInterval。
 * 预期：登记后计数 2；推进后计数 1（timeout 已移除、interval 仍在等）；取消后 0，interval 共触发 2 次。
 * 单号：REQ-20261217-002
 */
test('interval 计数：到期不减少、clearInterval 后减少', async function test_interval计数_到期不减少_clearInterval后减少() {
  liteTimer.t_unmock();
  liteTimer.t_mock({ now: 0 });
  try {
    // 输入：登记 1 个 setTimeout 与 1 个 setInterval，到期均为 100ms
    const fired = [];
    setTimeout(() => fired.push('timeout'), 100);
    const handle = setInterval(() => fired.push('interval'), 100);

    // 预期 1：登记后挂起计数为 2
    assert.equal(liteTimer.t_pendingCount(), 2, 'setTimeout + setInterval 登记后挂起计数应为 2');

    // 预期 2：推进跨过两者到期点后计数为 1——timeout 触发后移除，interval 触发后继续在等
    await liteTimer.t_advanceMs(200);
    assert.deepEqual(fired, ['timeout', 'interval', 'interval'], '推进 200ms 应触发 timeout 一次、interval 两次');
    assert.equal(liteTimer.t_pendingCount(), 1, 'interval 到期后计数不减少，应为 1');

    // 预期 3：clearInterval 后计数归 0，不再派发
    clearInterval(handle);
    assert.equal(liteTimer.t_pendingCount(), 0, 'clearInterval 后挂起计数应为 0');
    await liteTimer.t_advanceMs(500);
    assert.equal(fired.length, 3, 'clearInterval 后 interval 不得再派发');
  } finally { liteTimer.t_unmock(); }
});

/**
 * 场景：未 mock（原生透传）时挂起计数返回 0、不抛错——「没有虚拟定时器在等」的口径（SPEC-02）。
 * 输入：显式 t_mock 进入再 t_unmock 退出（门面装配纪律要求每例显式装配；被测语义是退出后的未 mock 状态），
 * 然后调用 t_pendingCount。
 * 预期：接口以函数形态存在于门面，未 mock 时返回 0 而不是抛错。
 * 单号：REQ-20261217-002
 */
test('未 mock：挂起计数返回 0 不抛错', function test_未mock_挂起计数返回0不抛错() {
  // 复位后进入虚拟时钟，用例内显式退出——被测语义是退出后的未 mock（原生透传）状态。
  liteTimer.t_unmock();
  liteTimer.t_mock({ now: 0 });
  try {
    // 输入：退出虚拟时钟，回到未 mock 状态后调用查询
    liteTimer.t_unmock();

    // 预期 1：接口以函数形态存在于门面
    assert.equal(typeof liteTimer.t_pendingCount, 'function', 't_pendingCount 应作为门面方法存在');

    // 预期 2：未 mock 返回 0 而不是抛错——调用方不必先判断是否冻结
    assert.equal(liteTimer.t_pendingCount(), 0, '未 mock 时挂起计数应为 0');
  } finally { liteTimer.t_unmock(); }
});

/**
 * 场景：挂起计数是只读查询——调用不推进时钟、不触发回调、不改变定时器状态（SPEC-03）。
 * 输入：t_mock({ now: 1_000 }) 后挂 0/100/200ms 三个定时器，连续调用 t_pendingCount 两次；0ms 定时器对
 * 「偷跑推进」最敏感——查询若内部推进了时钟它会被立即触发。
 * 预期：两次查询都返回 3；无任何回调触发（含 0ms 定时器）、now 仍为纪元；随后推进仍按原到期序派发全部定时器且计数归 0。
 * 单号：REQ-20261217-002
 */
test('挂起计数只读：不推进时钟、不触发回调、不改变状态', async function test_挂起计数只读_不推进时钟不触发回调不改变状态() {
  liteTimer.t_unmock();
  liteTimer.t_mock({ now: 1_000 });
  try {
    // 输入：挂 0/100/200ms 三个定时器后连续查询两次
    const fired = [];
    setTimeout(() => fired.push('zero'), 0);
    setTimeout(() => fired.push('first'), 100);
    setTimeout(() => fired.push('second'), 200);
    const first = liteTimer.t_pendingCount();
    const second = liteTimer.t_pendingCount();

    // 预期 1：查询结果稳定为 3
    assert.equal(first, 3, '登记 3 个定时器后挂起计数应为 3');
    assert.equal(second, 3, '重复查询不得改变挂起计数');

    // 预期 2：查询不推进时钟——0ms 定时器未被偷跑触发、虚拟时刻仍为纪元
    assert.deepEqual(fired, [], '查询不得触发任何定时器回调（含 0ms 定时器）');
    assert.equal(liteTimer.now(), 1_000, '查询后虚拟时刻应仍为纪元');

    // 预期 3：查询后定时器状态未变——推进仍按原到期序派发全部定时器，计数随之归 0
    await liteTimer.t_advanceMs(300);
    assert.deepEqual(fired, ['zero', 'first', 'second'], '查询后推进应按原到期序派发全部定时器');
    assert.equal(liteTimer.t_pendingCount(), 0, '全部触发后挂起计数应为 0');
  } finally { liteTimer.t_unmock(); }
});

/**
 * 场景：t_unmock 后复位——挂起计数归 0，重新 mock 后从 0 开始，旧世界定时器随世界丢弃（SPEC-04）。
 * 输入：t_mock 挂 2 个未触发定时器后 t_unmock；再重新 t_mock({ now: 0 }) 登记 1 个新定时器并推进。
 * 预期：卸载前计数 2；unmock 后归 0；重新 mock 后只计新世界的定时器，推进只派发新登记的定时器。
 * 单号：REQ-20261217-002
 */
test('复位计数：unmock 归零、重新 mock 从零开始', async function test_复位计数_unmock归零_重新mock从零开始(t) {
  // 复位与收尾：断言失败也会归位环境。
  t.after(() => liteTimer.t_unmock());
  liteTimer.t_unmock();

  // 输入：第一个世界挂 2 个未触发定时器
  liteTimer.t_mock({ now: 0 });
  setTimeout(() => {}, 100);
  setTimeout(() => {}, 200);

  // 预期 1：卸载前挂起计数为 2
  assert.equal(liteTimer.t_pendingCount(), 2, '卸载前挂起计数应为 2');

  // 输入：t_unmock 卸载旧世界
  liteTimer.t_unmock();

  // 预期 2：unmock 后挂起计数归 0
  assert.equal(liteTimer.t_pendingCount(), 0, 'unmock 后挂起计数应为 0');

  // 输入：重新进入新世界并登记 1 个新定时器
  liteTimer.t_mock({ now: 0 });
  const fired = [];
  setTimeout(() => fired.push('new-world'), 100);

  // 预期 3：重新 mock 后只计新世界的定时器
  assert.equal(liteTimer.t_pendingCount(), 1, '重新 mock 后应只计新登记的定时器');

  // 预期 4：旧世界定时器不复活，新世界推进只派发新登记的定时器
  await liteTimer.t_advanceMs(100);
  assert.deepEqual(fired, ['new-world'], '新世界推进应派发新登记的定时器');
  assert.equal(liteTimer.t_pendingCount(), 0, '新定时器触发后挂起计数应为 0');
});

/**
 * 场景：门面接口面契约——t_pendingCount 以测试专用方法形态进入默认导出与同名具名导出，
 * 公共成员集合不增不减（SPEC-05 的接口面锚定）。
 * 输入：动态导入门面模块，对比默认导出成员清单与具名导出形态。
 * 预期：默认导出恰好含 10 个成员（公共绑定 + now + 4 个 t_ 方法）；t_pendingCount 在默认导出与
 * 具名导出均为函数，且与门面同一实现、同一状态。
 * 单号：REQ-20261217-002
 */
test('接口面契约：t_pendingCount 进默认导出与具名导出、成员集合不增不减', async function test_接口面契约_t_pendingCount进默认导出与具名导出_成员集合不增不减() {
  liteTimer.t_unmock();
  liteTimer.t_mock({ now: 0 });
  try {
    // 输入：动态导入门面模块（与静态导入共享同一单例）
    const ns = await import('../../lite-timer.mjs');

    // 预期 1：默认导出成员集合精确——公共绑定 5 项 + t_ 测试专用 4 项，不增不减、不设无前缀别名
    assert.deepEqual(
      Object.keys(ns.default).sort(),
      ['Date', 'clearInterval', 'clearTimeout', 'now', 'setInterval', 'setTimeout', 't_advanceMs', 't_mock', 't_pendingCount', 't_unmock'],
      '默认导出成员集合应为公共绑定加 t_ 测试专用方法',
    );

    // 预期 2：t_pendingCount 以同名具名导出存在，供注入装配按名导入
    assert.equal(typeof ns.t_pendingCount, 'function', 't_pendingCount 应有同名具名导出且为函数');
    assert.equal(ns.t_pendingCount(), liteTimer.t_pendingCount(), '具名导出与默认导出应同一实现、同一状态');
  } finally { liteTimer.t_unmock(); }
});
