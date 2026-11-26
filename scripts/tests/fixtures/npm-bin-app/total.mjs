// 内部：验收测试程序的计算逻辑，由安装后的 CLI 经相对 ESM 导入调用。
export function i_total(values) {
  return values.reduce((sum, value) => sum + value, 0);
}
