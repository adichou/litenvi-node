// 方法隔离：f_ 表示文件私有；i_ 表示仅包内协作；t_ 表示仅测试代码可引用或调用；无前缀的接口允许所有调用方使用。
// lite-cmd-git 类型声明：与 lite-cmd-git.mjs 逐一对齐——Git 内存命令集模块，唯一导出为
// t_install()：显式安装 Git 命令（导入不登记，仅导入模块不会生效，未安装时执行返回
// ENOENT）；重复调用保留已有钩子与故障配置。REQ-20261215-002。
export declare function t_install(): void;
