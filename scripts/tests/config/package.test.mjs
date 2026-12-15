// 本包真实清单的公开门面与测试入口声明守护。
// 清单读取经 lite-fs 门面并完成 mock 装配（排除仓库根——真实清单由透传承接，内存卷不遮蔽）：
// 装配纪律要求 t_mock/t_unmock 配对，守护测试不豁免；new URL(import.meta.url) 是配置守护的
// 真实读取证据形态（lite-fs mock 分派对 file: URL 归一为真实路径后按排除目录透传）。
// REQ-20261215-002 增补：TypeScript 声明守护——scripts/ 全部对外导出 lite-*.mjs 的同名
// 手写声明文件覆盖面、exports 字符串形态反向守护与 files 白名单覆盖（声明解析与编译的
// 行为对照收口在 export/native-reference.test.mjs；机制 B 的取舍记录见条目 README）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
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
