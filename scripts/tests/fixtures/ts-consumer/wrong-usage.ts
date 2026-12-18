// REQ-20261215-002 错误用法消费方样例：声明文件必须让错误用法在编译期报错——五处故意错误
// 分别验证参数类型、方法存在性、回调类型、退出码类型与命名导出存在性；错误行的行尾标记
// 供守护用例按行定位。若声明用宽泛 any 糊弄，前四处错误将不再报错（any 接受一切）。
import liteFs from 'litenvi-node/lite-fs.mjs';
import liteTimer from 'litenvi-node/lite-timer.mjs';
import { setTimeout as liteSetTimeout } from 'litenvi-node/lite-timer.mjs';
import { ProcessExitError } from 'litenvi-node/lite-process-exit-error.mjs';
import { NoSuchExport } from 'litenvi-node/lite-timer.mjs'; // W5 命名导出不存在

liteFs.readFileSync('/tmp/litenvi-wrong.txt', 12345); // W1 参数类型不对：编码选项位置传 number
liteFs.t_mockEverything(); // W2 方法不存在：门面没有 t_mockEverything
liteSetTimeout('not-a-callback', 10); // W3 回调非函数
new ProcessExitError('zero'); // W4 退出码非数值

void liteTimer;
void NoSuchExport;
