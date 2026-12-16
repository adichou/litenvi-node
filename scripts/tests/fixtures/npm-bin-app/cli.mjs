#!/usr/bin/env -S node --experimental-strip-types
// 安装验收用的真实小程序：读取业务输入，计算后写出结果，不感知测试或命令登记机制。
import fs from 'litenvi-node/lite-fs.mjs';
import { i_total } from './total.mjs';

const [inputPath, outputPath] = process.argv.slice(2);
const input = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
const result = { id: input.id, total: i_total(input.values), cwd: process.cwd(), label: process.env.BIN_TEST_LABEL };
fs.writeFileSync(outputPath, JSON.stringify(result));
console.log(`${result.id}:${result.total}`);
