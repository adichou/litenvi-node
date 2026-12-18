// 本包真实清单的公开门面与测试入口声明守护。
// 清单读取经 lite-fs 门面并完成 mock 装配（排除仓库根——真实清单由透传承接，内存卷不遮蔽）：
// 装配纪律要求 t_mock/t_unmock 配对，守护测试不豁免；new URL(import.meta.url) 是配置守护的
// 真实读取证据形态（lite-fs mock 分派对 file: URL 归一为真实路径后按排除目录透传）。
// REQ-20261215-002 增补：TypeScript 声明守护——scripts/ 全部对外导出 lite-*.mjs 的同名
// 手写声明文件覆盖面、exports 字符串形态反向守护与 files 白名单覆盖（声明解析与编译的
// 行为对照收口在 export/native-reference.test.mjs；机制 B 的取舍记录见条目 README）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import minimatch from 'minimatch';
import fs from 'litenvi-node/lite-fs.mjs';

const REAL_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const SCRIPTS_DIR = path.join(REAL_ROOT, 'scripts');

// 枚举 scripts/ 下全部对外导出的 lite-*.mjs 门面名（不含扩展名）＝ exports 通配符展开集
function f_listFacadeEntryNames() {
  return fs.readdirSync(SCRIPTS_DIR, 'utf8')
    .filter((name) => /^lite-.*\.mjs$/.test(name))
    .map((name) => name.replace(/\.mjs$/, ''))
    .sort();
}

/** 场景：发布清单保留公开门面的子路径与 lint 前置检查。 */
test('清单公开 lite 门面并在测试前执行 lint', function test_清单公开_lite_门面并在测试前执行_lint() {
  fs.t_mock({ exclude: [REAL_ROOT] });
  try {
    const manifest = JSON.parse(fs.readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'));
    assert.equal(manifest.name, 'litenvi-node', '包名应与使用方导入约定一致');
    assert.equal(manifest.exports['./lite-*.mjs'], './scripts/lite-*.mjs', '公开门面应映射到发布源码');
    assert.equal(manifest.scripts.pretest, 'npm run lint', '测试前应执行完整 lint');
  } finally { fs.t_unmock(); }
});

/** 场景：ESLint 工具链升级（REQ-20261218-001）——清单声明锁定 atb-eslint-plugin 1.3.0。
 * 输入：真实 package.json（lite-fs 排除仓库根后透传读取）。
 * 预期：devDependencies['atb-eslint-plugin'] 精确等于字符串 '1.3.0'，不带 ^/~ 等范围记号。 */
test('清单开发依赖锁定 atb-eslint-plugin 1.3.0', function test_清单开发依赖锁定_atb_eslint_plugin_1_2_0() {
  fs.t_mock({ exclude: [REAL_ROOT] });
  try {
    const manifest = JSON.parse(fs.readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'));
    assert.equal(manifest.devDependencies['atb-eslint-plugin'], '1.3.0', '清单应精确锁定 1.3.0（升级三面之清单声明）');
  } finally { fs.t_unmock(); }
});

/** 场景：ESLint 工具链升级（REQ-20261218-001）——锁文件与清单一致锁定 1.3.0。
 * 输入：真实 package.json 与 package-lock.json（透传读取），以清单声明为基准核对锁文件两处记录。
 * 预期：锁文件 packages[''].devDependencies 记录与清单声明一致且为 '1.3.0'；
 *   packages['node_modules/atb-eslint-plugin'].version 为 '1.3.0'，npm ci 能精确复现升级后的安装面；
 *   只改清单文本不更新锁文件在此红灯。 */
test('锁文件与清单一致锁定 atb-eslint-plugin 1.3.0', function test_锁文件与清单一致锁定_atb_eslint_plugin_1_2_0() {
  fs.t_mock({ exclude: [REAL_ROOT] });
  try {
    const manifest = JSON.parse(fs.readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'));
    const lock = JSON.parse(fs.readFileSync(new URL('../../../package-lock.json', import.meta.url), 'utf8'));
    const declared = manifest.devDependencies['atb-eslint-plugin'];
    const packages = lock.packages || {};
    assert.equal(declared, '1.3.0', '清单声明应锁定 1.3.0（锁文件一致性以清单为基准）');
    assert.equal(packages['']?.devDependencies?.['atb-eslint-plugin'], declared, '锁文件根清单记录应与清单声明一致');
    assert.equal(packages['node_modules/atb-eslint-plugin']?.version, '1.3.0', '锁文件安装记录应为 1.3.0（npm ci 可复现）');
  } finally { fs.t_unmock(); }
});

/** 场景：ESLint 工具链升级（REQ-20261218-001）——安装面真实生效。
 * 输入：清单声明，加上从本仓测试模块按 Node 解析规则实际解析到的 atb-eslint-plugin 主入口。
 * 预期：解析落在本仓 node_modules 内（不由上层目录兜底）；由主入口定位的包根安装清单
 *   （node_modules/atb-eslint-plugin/package.json）version 与清单声明一致且为 '1.3.0'
 *   ——lint 真实加载的插件已升级；更新了清单与锁文件但没重装时在此红灯。
 * 说明：插件 exports 不含 ./package.json 子路径，直接解析
 *   'atb-eslint-plugin/package.json' 必抛 ERR_PACKAGE_PATH_NOT_EXPORTED；改解析插件主入口
 *   （与 lint 实际加载的 config.mjs 同属一个安装副本）后定位包根读取安装清单，断言口径不变。 */
test('安装面解析到 atb-eslint-plugin 1.3.0', function test_安装面解析到_atb_eslint_plugin_1_2_0() {
  fs.t_mock({ exclude: [REAL_ROOT] });
  try {
    const manifest = JSON.parse(fs.readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'));
    const expected = manifest.devDependencies['atb-eslint-plugin'];
    assert.equal(expected, '1.3.0', '清单声明应锁定 1.3.0（安装面一致性以清单为基准）');
    // 插件 exports 不含 ./package.json 子路径，直接解析该子路径必抛 ERR_PACKAGE_PATH_NOT_EXPORTED；
    // 改解析插件主入口，再从入口路径定位 node_modules/atb-eslint-plugin 包根读取真实安装清单。
    const entryPath = fileURLToPath(import.meta.resolve('atb-eslint-plugin'));
    assert.ok(entryPath.startsWith(REAL_ROOT), `插件应解析到本仓 node_modules 安装面：${entryPath}`);
    const marker = `${path.sep}node_modules${path.sep}atb-eslint-plugin${path.sep}`;
    const markerIndex = entryPath.lastIndexOf(marker);
    assert.ok(markerIndex !== -1, `解析入口应位于 node_modules/atb-eslint-plugin 包目录内：${entryPath}`);
    const pkgRoot = entryPath.slice(0, markerIndex + marker.length - path.sep.length);
    const installed = JSON.parse(fs.readFileSync(pathToFileURL(path.join(pkgRoot, 'package.json')), 'utf8'));
    assert.equal(installed.version, expected, '实际安装版本应与清单声明一致（升级三面之安装面真实生效）');
  } finally { fs.t_unmock(); }
});

/**
 * 场景：包发布面在 scripts/ 下的每个对外导出 lite-*.mjs 都配备同名手写声明文件（从公开
 *       文件全集入口验证声明覆盖面）。
 * 输入：scripts/ 目录全部 lite-*.mjs 文件名（应与 package.json exports 通配符展开集一致）。
 * 预期：1) 每个门面入口有且只有一个同名声明文件（.d.mts 或 .d.ts 家族）；
 *       2) 声明文件非空且含 export 声明，不是空壳占位。
 * 单号：REQ-20261215-002
 */
test('每个对外导出的 lite-*.mjs 门面都有同名声明文件', function test_每个导出门面都有同名声明文件() {
  fs.t_mock({ exclude: [REAL_ROOT] });
  try {
    // 输入：真实清单的 exports 通配符键与 scripts/ 目录门面全集
    const manifest = JSON.parse(fs.readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'));
    const entryKey = Object.keys(manifest.exports).find((key) => /^\.\/lite-.*\.mjs$/.test(key));
    assert.ok(entryKey, 'exports 应声明 ./lite-*.mjs 通配符子路径（对外导出全集的唯一入口）');
    const names = f_listFacadeEntryNames();
    assert.ok(names.length >= 16, `应枚举到全部 16 个对外导出门面入口，实际 ${names.length} 个：${names.join(', ')}`);

    // 预期 1：每个门面入口有且只有一个同名声明文件
    for (const name of names) {
      const found = ['.d.mts', '.d.ts']
        .map((ext) => path.join(SCRIPTS_DIR, `${name}${ext}`))
        .filter((file) => fs.existsSync(file));
      assert.equal(found.length, 1, `门面 ${name}.mjs 应有且只有一个同名声明文件（.d.mts/.d.ts），实际 ${JSON.stringify(found.map((file) => path.relative(REAL_ROOT, file)))}`);
    }

    // 预期 2：声明文件非空且含 export 声明，不是空壳占位
    for (const name of names) {
      const file = ['.d.mts', '.d.ts']
        .map((ext) => path.join(SCRIPTS_DIR, `${name}${ext}`))
        .find((file) => fs.existsSync(file));
      const source = fs.readFileSync(file, 'utf8');
      assert.ok(source.trim().length > 0, `声明文件 ${path.relative(REAL_ROOT, file)} 不应为空壳占位`);
      assert.match(source, /(^|\s)export\b/, `声明文件 ${path.relative(REAL_ROOT, file)} 应含 export 声明（默认导出或命名导出）`);
    }
  } finally { fs.t_unmock(); }
});

/**
 * 场景：机制 B（exports 保持字符串 + 同名兄弟声明）的清单契约反向守护——exports 不引入
 *       types 条件对象（对象形态会使 atb-eslint-plugin 包身份校验失败，见条目 README 机制
 *       决策记录），TS 解析依赖每个门面的同名兄弟声明文件（.mjs 的声明配对是 .d.mts）。
 * 输入：真实 package.json 的 exports["./lite-*.mjs"] 与 scripts/ 门面入口全集。
 * 预期：1) exports 条目严格等于字符串 './scripts/lite-*.mjs'（不是条件对象、无 types 条件）；
 *       2) 每个门面的同名兄弟声明 lite-<名>.d.mts 真实存在。
 * 单号：REQ-20261215-002
 */
test('exports 保持字符串形态且每个门面的同名兄弟声明齐全', function test_exports保持字符串且同名兄弟声明齐全() {
  fs.t_mock({ exclude: [REAL_ROOT] });
  try {
    // 输入：真实 package.json 清单与门面全集
    const manifest = JSON.parse(fs.readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'));

    // 预期 1：exports 保持字符串形态（反向守护——防回退到与包身份校验冲突的条件对象形态）
    assert.equal(manifest.exports['./lite-*.mjs'], './scripts/lite-*.mjs', 'exports["./lite-*.mjs"] 应保持字符串形态（机制 B：不引入 types 条件对象）');

    // 预期 2：每个门面的同名兄弟声明 .d.mts 真实存在（TS 同名兄弟查找约定的解析依据）
    for (const name of f_listFacadeEntryNames()) {
      const sibling = path.join(SCRIPTS_DIR, `${name}.d.mts`);
      assert.ok(fs.existsSync(sibling), `门面 ${name}.mjs 的同名兄弟声明 ${path.relative(REAL_ROOT, sibling)} 应存在（机制 B 的声明解析依据）`);
    }
  } finally { fs.t_unmock(); }
});

/**
 * 场景：npm 发布文件清单（files 白名单）覆盖每个门面的同名声明文件——声明文件不在白名单内
 *       时，npm 安装后的 TS 消费方拿不到声明（从真实清单入口验证发布通道）。
 * 输入：真实 package.json 的 files 白名单与 scripts/ 门面全集推导出的同名声明文件路径。
 * 预期：1) 每个门面的声明文件真实存在（与同名声明覆盖面用例同一口径）；
 *       2) 该声明文件路径（相对包根）被 files 白名单至少一个条目匹配。
 * 单号：REQ-20261215-002
 */
test('files 白名单覆盖每个门面的同名声明文件', function test_files白名单覆盖每个门面的同名声明文件() {
  fs.t_mock({ exclude: [REAL_ROOT] });
  try {
    // 输入：真实清单的 files 白名单与门面全集
    const manifest = JSON.parse(fs.readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'));
    const patterns = manifest.files;
    assert.ok(Array.isArray(patterns) && patterns.length > 0, 'package.json files 应为非空白名单数组');

    // 预期 1/2：每个门面的同名声明文件存在，且路径被白名单至少一个条目匹配
    for (const name of f_listFacadeEntryNames()) {
      const declared = ['.d.mts', '.d.ts']
        .map((ext) => path.join(SCRIPTS_DIR, `${name}${ext}`))
        .filter((file) => fs.existsSync(file));
      assert.equal(declared.length, 1, `门面 ${name}.mjs 应有且只有一个同名声明文件（.d.mts/.d.ts），实际 ${JSON.stringify(declared.map((file) => path.relative(REAL_ROOT, file)))}`);
      const declaredRelative = path.relative(REAL_ROOT, declared[0]);
      const matched = patterns.filter((pattern) => minimatch(declaredRelative, pattern));
      assert.ok(matched.length > 0, `声明文件 ${declaredRelative} 应被 files 白名单匹配，实际 ${JSON.stringify(patterns)} 中无一匹配（npm 安装后将丢失该声明）`);
    }
  } finally { fs.t_unmock(); }
});

/**
 * 场景：发布前升级项目自身版本。
 * 输入：真实 package.json 和 package-lock.json。
 * 预期：清单、锁文件顶层与根包条目同时标记 1.3.0。
 * 单号：REQ-20261218-001
 */
test('清单和锁文件的项目版本均为 1.3.0', function testReleaseVersion() {
  fs.t_unmock();
  fs.t_mock({ exclude: [REAL_ROOT] });
  try {
    // 输入：读取项目的真实包清单与锁文件。
    const manifest = JSON.parse(fs.readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'));
    const lock = JSON.parse(fs.readFileSync(new URL('../../../package-lock.json', import.meta.url), 'utf8'));

    // 预期 1：三个自有版本字段使用同一个发布版本。
    assert.equal(lock.version, manifest.version, '锁文件顶层版本应与包清单一致');
    assert.equal(lock.packages?.['']?.version, manifest.version, '锁定根包版本应与包清单一致');
    assert.equal(manifest.version, '1.3.0', '项目包清单版本应升为 1.3.0');
  } finally {
    fs.t_unmock();
  }
});
