# 测试用例 — REQ-20261211-001 lite-server 支持注入请求体，测试不必经浏览器真实发送大体积请求

> TDD 流程：先在这里列出用例并跑红，再实现代码跑绿。本轮为分析阶段（v1 模式）：只补条目文档，不写、不改可执行测试；下文「开发阶段待新增」用例仅有说明块，尚未编写、未执行，不计作通过。

## 用例统计

- 总用例数：22 条——现有用例引用 9 条（已存在，当前全绿），开发阶段待新增 13 条（仅有说明块，未编写、未执行）。
- 本单是新增门面能力，不改任何既有行为：现有用例全部保留，无修改、无删除；SPEC-11（回归守护）直接由现有全量用例承担，无新增。
- 涉及的测试文件与方法（现有锚点共 9 个，均已在对应文件内核实唯一）：
  - `scripts/tests/export/native-reference.test.mjs`：`test_socket_前端_真_TCP_GET_POST_回灌管线_账本契约_缓存头区分`（SPEC-01、SPEC-02、SPEC-03、SPEC-06 锚点）、`test_URL_闸门_两层_wait_只挂目标_未命中直通_once_放行前自毁`（SPEC-05 锚点）、`test_socket_故障_传输层_503_服务端闸门对真_socket_生效_账本_serverResponse_区分`（SPEC-09 锚点）、`test_URL_回灌_两层故障_Host_来源_方法_查询与_once_一致`（SPEC-11 锚点）。
  - `scripts/tests/export/lite-server.test.mjs`：`test_内存路由基本面_loopback_GET_回包来自真实_handler`（SPEC-04 锚点）、`test_once_自毁与注入校验_只拦一次_2xx_phase_未_mock_注入拒绝`（SPEC-07 锚点）、`test_服务端故障_注入_503_替换回包_handler_已执行_回包带故障标记`（SPEC-10 锚点）。
  - `scripts/tests/export/lite-http.test.mjs`：`test_非法注入与前置约束_2xx_拒绝_未_mock_即_inject_拒绝`（SPEC-08 锚点）。
- 各规格分布：

| 规格 | 用例 | 数量（现有 / 待新增） |
| --- | --- | --- |
| SPEC-01 | SC-01、SC-02 | 2（1 + 1） |
| SPEC-02 | SC-03、SC-04 | 2（0 + 2） |
| SPEC-03 | SC-05 | 1（0 + 1） |
| SPEC-04 | SC-06、SC-07 | 2（1 + 1） |
| SPEC-05 | SC-08、SC-09 | 2（1 + 1） |
| SPEC-06 | SC-10、SC-11 | 2（1 + 1） |
| SPEC-07 | SC-12、SC-13、SC-14、SC-15 | 4（1 + 3） |
| SPEC-08 | SC-16、SC-17 | 2（1 + 1） |
| SPEC-09 | SC-18、SC-19 | 2（1 + 1） |
| SPEC-10 | SC-20、SC-21 | 2（1 + 1） |
| SPEC-11 | SC-22 | 1（1 + 0） |

- 用例影响与开发阶段落点：现有 9 条全部保留作为回归与管线基线锚点（请求体注入落地后必须继续通过）。开发阶段新增 13 条的落点按仓库既有布局：mock 世界语义用例进 `scripts/tests/export/lite-server.test.mjs`；真实 socket 回灌对照用例（页面路径等价物）按「真实 vs 内存」对照收口约定进 `scripts/tests/export/native-reference.test.mjs`。执行命令：`npm test`（= `npm run lint` + `node --test scripts/tests/**/*.test.mjs` 全量，秒级）；单文件调试用 `node --test scripts/tests/export/lite-server.test.mjs`。
- 测试数据形状（步骤三核对）：12 MiB ± 1 字节边界用重复单字符构造到精确字节数（`Buffer.byteLength` 控制），不用缩小版内容冒充大请求——本单要验证的正是大体积下的字节交付；`t_requests` 账本的 `body` 断言用可读文本替换内容，避免账本 utf8 文本口径掩盖字节事实。
- 控件清单（步骤二核对）：本单为纯库能力，无任何界面控件，「点下去发生什么」类用例与「复制/保存/导出取不到内容」场景不适用；用例的独立观测统一落在 handler 侧实收字节、`content-length` 请求头、账本快照与回包状态/正文上。

### 未覆盖范围

- 真实浏览器（Playwright 页面）里的注入端到端不在本仓库验证：现有 socket 用例已用真实 TCP 客户端覆盖同一回灌管线，浏览器侧「12 MiB 用例改注入后提速」的收益验证属 agent-team-board 升级依赖后的后续改动（见 README「后续（不在本仓库）」），届时在它自己的看板登记。
- 性能不设可断言门槛：验收只做定性比较（注入后耗时明显低于真实发送同体积请求），不在 litenvi-node 用例中断言具体耗时数值——README 痛点已注明浏览器内部传输开销对机器负载敏感（负载高时翻倍），定量断言会造出不稳定用例。
- 二进制替换内容在观测账本中的字节级保真不做断言：账本 `body` 沿既有 utf8 文本口径，非 UTF-8 字节序列在账本中是有损文本视图；字节保真以业务处理函数侧收集的字节为准（SPEC-06 已写明口径）。
- 进程内直调路径不补账本断言：进程内客户端不经 socket、不入账本是模块既有口径（FEATURE.md lite-server 章节），本单不改变它；账本相关断言只在 socket 路径做。

## 具体用例

### SPEC-01 匹配请求的请求体在到达业务处理函数前被替换

**SPEC-01 匹配请求的请求体在到达业务处理函数前被替换**：前置环境：`liteHttp.t_mock()` 与 `liteServer.t_mock()` 已启用，已 `createServer` 登记真实业务 handler 并 `listen(0)` 绑定回环端口，测试经 `liteServer.t_injectBody(rule)` 登记了一条替换规则（匹配字段 `url`、`method`、`path`、`query` 与 `t_inject` 同一口径，可只写其中一部分）；操作：页面（被测业务经真实 loopback socket）发送一个命中规则的小请求；预期结果：业务处理函数从 `data` 事件收到的请求体与规则 `body` 的字节完全一致，页面发送的原始请求体不抵达业务处理函数，handler 执行与回包链路照常，客户端收到真实业务回包。

现有锚点（现有用例引用）：守护替换机制插入点所在的回灌管线——真实 TCP POST 请求体经 socket 前端原样到达真实 handler、回包与账本按既有契约送达；请求体注入落地后该用例必须继续通过。

```code-ref-js
{"path":"scripts/tests/export/native-reference.test.mjs","method":"test_socket_前端_真_TCP_GET_POST_回灌管线_账本契约_缓存头区分"}
```

##### SC-01 命中小请求被替换且 handler 读到替换体

- 对应规格：SPEC-01。
- 前置数据：mock 两门面，登记带执行标记与字节收集的 echo handler 并 `listen(0)`；登记 `liteServer.t_injectBody({ path: '/api/echo', method: 'POST', body })`，`body` 为小字符串（如 32 字节），与将要发送的原始内容不同。
- 真实入口操作：真实 socket 客户端（页面路径的等价入口）向 `/api/echo` POST 原始小内容。
- 明确预期：handler 从 `data` 事件收集的字节与规则 `body` 完全一致；原始内容不出现在 handler 收到的数据里；客户端收到 handler 的真实回包。
- 独立观测：handler 侧收集 Buffer 并记录字节数，回包 echo handler 实收内容做双向核对。
- 状态：开发阶段待新增（仅有说明块，未编写、未执行）。

##### SC-02 真实 TCP 回灌管线基线

- 对应规格：SPEC-01（替换机制插入点所在管线）。
- 前置数据：mock 两门面，登记 echo/静态资源路由并 `listen(0)`。
- 真实入口操作：真实 TCP 客户端 GET API、GET 静态资源、POST `/api/echo` 携带请求体「载荷」。
- 明确预期：POST 请求体经回灌管线原样到达 handler（echo 回包为「载荷」），回包内容与缓存头按既有契约送达。
- 独立观测：handler 回包内容 + `t_requests()` 账本契约（path/query/body/status/response/serverResponse）逐项断言。
- 状态：现有用例（`test_socket_前端_真_TCP_GET_POST_回灌管线_账本契约_缓存头区分`，当前通过；注入落地后必须继续通过）。

### SPEC-02 替换内容按字节精确交付且无体积上限

**SPEC-02 替换内容按字节精确交付且无体积上限**：前置环境：同 SPEC-01 的装配并已登记替换规则；操作：分别用 12 MiB + 1 字节与 12 MiB − 1 字节的替换内容触发命中请求，`body` 覆盖字符串（按 UTF-8 编码为字节）与 `Buffer`/`Uint8Array`（按原字节）两种形式；预期结果：业务处理函数收到的字节数与替换内容的字节长度逐一严格相等，门面自身不设请求体体积上限，12 MiB 级替换照常完成。

现有锚点（现有用例引用）：同 SPEC-01 的回灌管线用例——它证明真实 POST 请求体能整块到达 handler，是字节精确交付所依赖的既有管线事实。

```code-ref-js
{"path":"scripts/tests/export/native-reference.test.mjs","method":"test_socket_前端_真_TCP_GET_POST_回灌管线_账本契约_缓存头区分"}
```

##### SC-03 12 MiB ± 1 字节边界字节精确

- 对应规格：SPEC-02。
- 前置数据：同 SC-01 装配；规则 `body` 分别为重复单字符构造的 12 MiB + 1 字节与 12 MiB − 1 字节（字节长度经 `Buffer.byteLength` 精确控制），并覆盖字符串与 `Buffer`/`Uint8Array` 两种形式。
- 真实入口操作：发送命中规则的小请求，两种替换内容各一次。
- 明确预期：handler 收到的字节数分别恰为 12 MiB + 1 与 12 MiB − 1；字符串与 Buffer 形式交付的字节数一致；无门面体积上限报错。
- 独立观测：handler 侧对每个 chunk 求和累计字节数，与替换内容的字节长度严格相等；expected 由测试常量给出，不调用被测逻辑计算。
- 状态：开发阶段待新增（仅有说明块）。

##### SC-04 零字节替换交付空请求体

- 对应规格：SPEC-02（0 字节边界）。
- 前置数据：同 SC-01 装配；规则 `body` 为空字符串（0 字节）。
- 真实入口操作：发送命中且原始带非空请求体的请求。
- 明确预期：handler 收到的请求体总字节数为 0 且 `end` 事件到达，回包照常。
- 独立观测：handler 侧记录 chunk 总字节数与结束事件；不断言 data 事件次数（空载荷是否发空 data 属实现细节，不写入预期）。
- 状态：开发阶段待新增（仅有说明块）。

### SPEC-03 替换后 content-length 与替换后字节数一致

**SPEC-03 替换后 content-length 与替换后字节数一致**：前置环境：同 SPEC-01，原始请求自带与替换后不一致的 `content-length` 请求头；操作：发送命中规则并携带该请求头的请求；预期结果：业务处理函数读到的 `content-length` 请求头等于替换后的字节数，请求头与请求体不自相矛盾。

现有锚点（现有用例引用）：同 SPEC-01 的回灌管线用例——其中断言了回写方向「content-length 按字节重算」的既有纪律，替换方向沿用同一管线，不新增头处理口径。

```code-ref-js
{"path":"scripts/tests/export/native-reference.test.mjs","method":"test_socket_前端_真_TCP_GET_POST_回灌管线_账本契约_缓存头区分"}
```

##### SC-05 content-length 与替换字节数一致

- 对应规格：SPEC-03。
- 前置数据：同 SC-01 装配；请求原始携带 `content-length: 7`（正文 7 字节），规则 `body` 为 100 字节替换内容。
- 真实入口操作：带显式 `content-length` 头发送命中请求。
- 明确预期：handler 读到的 `req.headers['content-length']` 等于 100，且与 handler 实收字节数一致。
- 独立观测：handler 同时记录请求头值与实收字节数，两者相等并都等于替换长度。
- 状态：开发阶段待新增（仅有说明块）。

### SPEC-04 进程内客户端的命中请求同样被替换

**SPEC-04 进程内客户端的命中请求同样被替换**：前置环境：同 SPEC-01；操作：进程内客户端（`liteHttp.request` 直调内存管线、不经 socket）发送命中规则的请求；预期结果：业务处理函数收到与页面路径相同的替换请求体，两条进入路径行为一致。

现有锚点（现有用例引用）：守护进程内直调管线的基本面——真实 handler 照常执行、回包来自真实路由代码，是直调路径替换行为所依赖的既有事实。

```code-ref-js
{"path":"scripts/tests/export/lite-server.test.mjs","method":"test_内存路由基本面_loopback_GET_回包来自真实_handler"}
```

##### SC-06 进程内直调路径同样替换

- 对应规格：SPEC-04。
- 前置数据：同 SC-01 装配与替换规则。
- 真实入口操作：进程内 `liteHttp.request` 直调内存管线 POST 命中请求（不经 socket）。
- 明确预期：handler 收到替换请求体，与 SC-01 的 socket 路径结果一致。
- 独立观测：handler 侧收集字节；与 SC-01 互为对照（同 handler、同规则，两路径结果一致）。
- 状态：开发阶段待新增（仅有说明块）。

##### SC-07 内存路由基线：真实 handler 照常执行

- 对应规格：SPEC-04（进程内管线基线）。
- 前置数据：mock 两门面，登记带执行标记的 handler 并 `listen(0)`。
- 真实入口操作：进程内 `liteHttp.request` GET `/api/echo?a=1`。
- 明确预期：回包 200 且内容来自真实 handler（含查询串），handler 真实执行，无故障标记。
- 独立观测：回包 JSON 内容 + handler 执行标记。
- 状态：现有用例（`test_内存路由基本面_loopback_GET_回包来自真实_handler`，当前通过）。

### SPEC-05 未命中规则的请求原样交付

**SPEC-05 未命中规则的请求原样交付**：前置环境：同 SPEC-01，已登记匹配范围受限的替换规则；操作：分别发送路径、方法或查询参数不匹配的请求；预期结果：请求体按原始内容与原始 `content-length` 原样交付业务处理函数，回包与账本观测照旧。

现有锚点（现有用例引用）：守护「规则未命中不影响请求」的既有行为——两层注入下未命中查询直通真实 handler、once 不被未命中消耗；请求体注入沿同一匹配口径。

```code-ref-js
{"path":"scripts/tests/export/native-reference.test.mjs","method":"test_URL_闸门_两层_wait_只挂目标_未命中直通_once_放行前自毁"}
```

##### SC-08 未命中请求原样交付

- 对应规格：SPEC-05。
- 前置数据：同 SC-01 装配；规则仅匹配 `path: '/api/echo'` 且 `method: 'POST'`。
- 真实入口操作：分别发送 GET 同路径、POST 其他路径、POST 同路径但查询不同三种不匹配请求，各带原始请求体。
- 明确预期：三种请求的请求体均按原始内容与原始 `content-length` 原样到达 handler，规则不被消耗。
- 独立观测：handler 侧逐请求记录实收字节与 `content-length` 请求头。
- 状态：开发阶段待新增（仅有说明块）。

##### SC-09 未命中直通基线

- 对应规格：SPEC-05（未命中不改变行为）。
- 前置数据：mock 两门面，两层各登记一条仅匹配特定查询 URL 的 wait 闸门规则。
- 真实入口操作：真实 socket 发送未命中查询的请求与第二次命中请求。
- 明确预期：未命中查询直通真实 handler（200）；once 规则首个请求即消耗，不影响后续请求。
- 独立观测：回包状态与正文来自真实 handler；账本计数。
- 状态：现有用例（`test_URL_闸门_两层_wait_只挂目标_未命中直通_once_放行前自毁`，当前通过）。

### SPEC-06 观测账本记录替换后的请求体

**SPEC-06 观测账本记录替换后的请求体**：前置环境：同 SPEC-01，业务处理函数照常响应；操作：经 socket 前端发送命中请求，等回包完成后读取 `liteServer.t_requests()`；预期结果：该请求记录的 `body` 为替换后的请求体文本（账本沿既有 utf8 文本口径；二进制替换内容的字节保真以业务处理函数侧断言为准），而非页面发送的原始内容。

现有锚点（现有用例引用）：守护账本字段口径——`body` 为请求体文本、path 不含查询串等契约；替换内容回填账本沿同一字段口径。

```code-ref-js
{"path":"scripts/tests/export/native-reference.test.mjs","method":"test_socket_前端_真_TCP_GET_POST_回灌管线_账本契约_缓存头区分"}
```

##### SC-10 账本记录替换后的请求体

- 对应规格：SPEC-06。
- 前置数据：同 SC-01 装配与规则（替换内容为可读文本）。
- 真实入口操作：真实 socket POST 命中请求，等回包完成后读取 `liteServer.t_requests()`。
- 明确预期：该请求记录 `body` 为替换后的文本而非原始内容；`status`/`response` 照常回填。
- 独立观测：账本快照（`t_requests()` 返回副本，读取无副作用）。
- 状态：开发阶段待新增（仅有说明块）。

##### SC-11 账本 body 契约基线

- 对应规格：SPEC-06（账本字段口径）。
- 前置数据：同 SC-02 装配。
- 真实入口操作：真实 TCP GET/POST 各一次。
- 明确预期：账本 `path` 不含查询串、`query` 单列、`body` 为请求体文本（POST 记「载荷」）。
- 独立观测：账本字段逐项 deepEqual 断言。
- 状态：现有用例（同 SC-02 的 `test_socket_前端_真_TCP_GET_POST_回灌管线_账本契约_缓存头区分`，当前通过）。

### SPEC-07 规则生命周期：移除、once 与 t_unmock 清理

**SPEC-07 规则生命周期：移除、once 与 t_unmock 清理**：前置环境：同 SPEC-01，依次处于三种规则状态——移除函数已调用、`once: true` 规则已命中一次、`t_unmock()` 后重建服务；操作：各状态下再发送一个命中请求；预期结果：移除后与 once 命中后的请求不再被替换（原样交付），`t_unmock()` 清除全部请求体注入规则且重建后的服务无残留规则；移除函数用法与现有注入一致（重复调用幂等）。

现有锚点（现有用例引用）：守护 once 自毁与注入校验的既有语义——请求体注入的 once、移除函数与清理沿同一用法。

```code-ref-js
{"path":"scripts/tests/export/lite-server.test.mjs","method":"test_once_自毁与注入校验_只拦一次_2xx_phase_未_mock_注入拒绝"}
```

##### SC-12 移除函数后不再替换且幂等

- 对应规格：SPEC-07（移除）。
- 前置数据：同 SC-01 装配与替换规则。
- 真实入口操作：命中一次确认替换后，调用移除函数两次（验证幂等），再发同匹配请求。
- 明确预期：移除后的请求原样交付；重复调用移除函数不抛错。
- 独立观测：handler 侧前后两次实收字节对比。
- 状态：开发阶段待新增（仅有说明块）。

##### SC-13 once 规则命中一次后失效

- 对应规格：SPEC-07（once）。
- 前置数据：同 SC-01 装配；规则带 `once: true`。
- 真实入口操作：连续两次发送同匹配请求。
- 明确预期：第一次被替换，第二次原样交付。
- 独立观测：handler 侧两次实收字节对比。
- 状态：开发阶段待新增（仅有说明块）。

##### SC-14 t_unmock 清除全部替换规则

- 对应规格：SPEC-07（t_unmock 清理）。
- 前置数据：mock 两门面并登记两条不同匹配的替换规则；`t_unmock()` 后重新 mock 并登记新服务。
- 真实入口操作：向新服务发送两条原匹配请求。
- 明确预期：均原样交付，无残留规则；与现有故障注入的复位口径一致（服务端复位撤销旧路由并丢弃服务端侧规则）。
- 独立观测：handler 侧实收字节。
- 状态：开发阶段待新增（仅有说明块）。

##### SC-15 once 与注入校验基线

- 对应规格：SPEC-07（once 语义与移除用法的既有出处）。
- 前置数据：mock 两门面，登记 once 的 503 响应阶段故障。
- 真实入口操作：连续两次请求；随后调用 2xx 替换、phase 字段、未 mock 注入三种非法形态。
- 明确预期：once 首次命中后自毁回到真实回包；非法注入按既有口径拒绝（「400–599」「不支持字段」「先 t_mock」）。
- 独立观测：两次回包状态与故障标记；assert.throws 错误消息匹配。
- 状态：现有用例（`test_once_自毁与注入校验_只拦一次_2xx_phase_未_mock_注入拒绝`，当前通过）。

### SPEC-08 前置约束与非法规则拒绝

**SPEC-08 前置约束与非法规则拒绝**：前置环境：`lite-server` 未 `t_mock()`；或已 mock 但规则对象缺 `body`、`body` 类型既不是字符串也不是 `Buffer`/`Uint8Array`、含未知字段；操作：调用 `liteServer.t_injectBody(rule)`；预期结果：调用抛出带明确中文说明的错误（未 mock 提示先 `t_mock()`、未知字段逐字点名，镜像现有 `t_inject` 校验口径），不产生半登记的规则。

现有锚点（现有用例引用）：守护 `t_injectBody` 所镜像的注入校验口径——2xx 替换拒绝、未 mock 即注入拒绝的既有契约。

```code-ref-js
{"path":"scripts/tests/export/lite-http.test.mjs","method":"test_非法注入与前置约束_2xx_拒绝_未_mock_即_inject_拒绝"}
```

##### SC-16 前置约束与非法规则拒绝

- 对应规格：SPEC-08。
- 前置数据：未 mock 的 lite-server；以及已 mock 但规则分别缺 `body`、`body` 为数字、含未知字段。
- 真实入口操作：调用 `liteServer.t_injectBody(...)` 的五种非法形态。
- 明确预期：全部抛错：未 mock 提示先 `t_mock()`；未知字段逐字点名（镜像「不支持字段」口径）；抛错后再发命中请求不受影响（无半登记规则）。
- 独立观测：assert.throws 错误消息匹配 + 抛错后的请求行为。
- 状态：开发阶段待新增（仅有说明块）。

##### SC-17 注入校验镜像基线

- 对应规格：SPEC-08（校验口径来源）。
- 前置数据：lite-http 已 mock 与未 mock 两种状态。
- 真实入口操作：调用 `liteHttp.t_inject` 的 2xx 成功回包替换与未 mock 注入两种非法形态。
- 明确预期：按「仅允许错误状态 400–599」「先 t_mock」既有口径拒绝。
- 独立观测：assert.throws 错误消息匹配。
- 状态：现有用例（`test_非法注入与前置约束_2xx_拒绝_未_mock_即_inject_拒绝`，当前通过）。

### SPEC-09 传输层拦下的请求不触发请求体替换

**SPEC-09 传输层拦下的请求不触发请求体替换**：前置环境：同 SPEC-01，另经 `liteHttp.t_inject` 登记同匹配的传输层拦截规则；操作：发送该请求；预期结果：请求在到达业务处理函数前被传输层拦下并收到错误回包，业务处理函数不执行，请求体注入不生效（分层归属：传输层故障优先于服务端请求体替换）。

现有锚点（现有用例引用）：守护两层故障对真 socket 的分层现状——传输层 503 与服务端闸门各自生效、账本区分真实与故障回包；请求体替换位于服务端一侧，排在传输层之后。

```code-ref-js
{"path":"scripts/tests/export/native-reference.test.mjs","method":"test_socket_故障_传输层_503_服务端闸门对真_socket_生效_账本_serverResponse_区分"}
```

##### SC-18 传输层拦截时不触发替换

- 对应规格：SPEC-09。
- 前置数据：同 SC-01 装配与替换规则；另登记 `liteHttp.t_inject` 同匹配的 503。
- 真实入口操作：发送该请求。
- 明确预期：客户端收到传输层 503（带故障标记）；handler 未执行（执行标记为 false），替换未发生。
- 独立观测：回包状态/正文/故障标记 + handler 执行标记。
- 状态：开发阶段待新增（仅有说明块）。

##### SC-19 两层故障对真 socket 分层基线

- 对应规格：SPEC-09（分层归属现状）。
- 前置数据：mock 两门面，分别登记传输层 once 503 与服务端 wait 闸门。
- 真实入口操作：真实 socket 先命中传输层故障再请求恢复，再走服务端闸门挂起与放行。
- 明确预期：传输层 503 替换回包、once 自毁后恢复真实回包；闸门放行前无回包、放行后送达真实回包；账本 `serverResponse` 区分真实与故障回包。
- 独立观测：回包状态/标记 + 账本记录。
- 状态：现有用例（`test_socket_故障_传输层_503_服务端闸门对真_socket_生效_账本_serverResponse_区分`，当前通过）。

### SPEC-10 请求体替换与服务端回包故障可叠加且互不干扰

**SPEC-10 请求体替换与服务端回包故障可叠加且互不干扰**：前置环境：同 SPEC-01，对同一匹配同时登记请求体替换与 `liteServer.t_inject` 回包故障；操作：发送该请求；预期结果：业务处理函数收到替换后的请求体（真实业务代码照常执行），客户端收到故障回包，两层注入各自语义不变。

现有锚点（现有用例引用）：守护响应阶段故障的既有语义——handler 已执行、回包按规则替换并带故障标记；叠加场景的回包层行为以它为基线。

```code-ref-js
{"path":"scripts/tests/export/lite-server.test.mjs","method":"test_服务端故障_注入_503_替换回包_handler_已执行_回包带故障标记"}
```

##### SC-20 替换与回包故障叠加互不干扰

- 对应规格：SPEC-10。
- 前置数据：同 SC-01 装配；同匹配同时登记 `t_injectBody` 与 `liteServer.t_inject({ status: 503 })`。
- 真实入口操作：发送该请求。
- 明确预期：handler 收到替换请求体（真实业务代码执行过），客户端收到 503 故障回包（带故障标记），两层互不影响。
- 独立观测：handler 实收字节 + 回包状态/正文/故障标记。
- 状态：开发阶段待新增（仅有说明块）。

##### SC-21 响应阶段注入语义基线

- 对应规格：SPEC-10（回包故障层语义）。
- 前置数据：mock 两门面，登记 503 响应阶段故障。
- 真实入口操作：发送命中请求。
- 明确预期：handler 已执行（响应阶段故障的分层差异）、客户端收到注入 503 与错误正文、回包带故障标记。
- 独立观测：handler 执行标记 + 回包状态/正文/标记。
- 状态：现有用例（`test_服务端故障_注入_503_替换回包_handler_已执行_回包带故障标记`，当前通过）。

### SPEC-11 现有注入行为保持不变（回归守护）

**SPEC-11 现有注入行为保持不变（回归守护）**：前置环境：`scripts/tests/export/lite-server.test.mjs`、`lite-http.test.mjs` 与 `native-reference.test.mjs` 中的全部既有注入用例；操作：引入请求体注入后运行 `npm test` 全量；预期结果：`liteServer.t_inject`（响应阶段）与 `liteHttp.t_inject`（传输层）的行为、校验口径、once 与移除语义、观测账本行为全部照常通过、无变化。

现有锚点（现有用例引用）：两层注入在直调与真实 socket 两条管线上的全面回归（URL/方法/查询/Host 匹配、once 消耗、移除幂等、非法 URL 拒绝，双注入入口 × 双客户端），是本规格的核心守护面。

```code-ref-js
{"path":"scripts/tests/export/native-reference.test.mjs","method":"test_URL_回灌_两层故障_Host_来源_方法_查询与_once_一致"}
```

##### SC-22 两层注入全量回归

- 对应规格：SPEC-11。
- 前置数据：mock 两门面与真实 socket 双客户端（liteHttp 与原生 http）。
- 真实入口操作：对 liteHttp 与 liteServer 两个注入入口、两个客户端遍历 URL/方法/查询/Host 匹配、once 消耗、移除幂等与非法 URL 拒绝。
- 明确预期：两入口 × 两客户端行为一致；未命中不消耗 once；移除幂等恢复真实回包。
- 独立观测：逐组合回包状态断言；另以 `npm test` 全量守护其余既有注入用例。
- 状态：现有用例（`test_URL_回灌_两层故障_Host_来源_方法_查询与_once_一致`，当前通过）；本规格无新增用例——回归守护由现有全量用例承担。
