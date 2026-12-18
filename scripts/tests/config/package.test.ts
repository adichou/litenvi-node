// 从仓库的发布清单和发布文档读取 1.3.0 检查产物。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import fs from 'litenvi-node/lite-fs.mjs';

const REAL_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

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
