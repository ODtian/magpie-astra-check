# Magpie Astra 6.3 路由检查

在 Magpie 侧栏里选择**本机一个已登录的 Codex / ChatGPT 订阅账号**，检查发往 `codex/gpt-6.3-astra` 的请求表现。不是跑分器，也不是后台模型身份证明。**不会根据单个现象给账号打“真 / 假”标签。**

## 安装和运行

需要 **Magpie 0.1.7060 或更新版本**以及其中已登录、启用、可用该模型的 Codex 订阅账号。在 Windows PowerShell 中，用你有访问权限的 GitHub 账号克隆这个私有仓库：

```powershell
gh repo clone ODtian/magpie-astra-check
magpie plugin add (Resolve-Path .\magpie-astra-check).Path
```

macOS / Linux：`gh repo clone ODtian/magpie-astra-check && magpie plugin add "$PWD/magpie-astra-check"`。保留这个目录；本地路径安装直接使用它。已经克隆时只需第二步。**安装不需要另找指纹库、跑 npm install、申请 API key，也不要把账号 Cookie 或 token 给本插件。** 首次启用任何第三方插件时，Magpie 自身可能需要安装其 Bun 运行时。

打开 Magpie 侧栏 **Astra 6.3 路由检查 → 读取本机账号 → 选择一个账号和检测项 → 使用所选账号检测**。打开页面、读账号都不发模型请求。默认只勾选 top_p 和音频（2 次），五项全选最多向网关提交 7 次，可随时取消等待。请求使用所选订阅的额度；已送出的请求不能撤回，网关对同一个账号的内部重试不计入这个客户端次数。插件不轮询、不定时、不静默跑全账号。可以对照不同时段手动重测；每次结论只属于该次观测。

## 五种检测各说明什么

| 检测 | 请求 | 实际判据 | 不能说明什么 |
| --- | ---: | --- | --- |
| 默认 top_p | 1 | 无 temperature/top_p 的短文本，等 SSE 正常完成。从 created/in_progress/completed 读取数值。稳定的 `1` 与 `0.98` 分别显示；缺失、互相冲突或其他值显示不确定。 | 这是核采样参数，不是温度。0.98 是社区上报的路由异常信号，**不是“等于 Luna”**；1.0 也不是“确定 Astra”。 |
| 原生音频 | 1 | Responses 的 `input_audio.audio_url` 内直接放 1 秒、16 kHz、单声道、16-bit little-endian PCM 的静音 WAV，要求文字答 OK。终态完成且实际答 OK 才记为音频请求完成；不看文件名。 | 只能证明这条路径接受了带音频的请求。静音不是听力题；中间层若丢弃内容，OK 一样可能出现。 |
| 显式温度 | 1 | 同样的短文本，显式传 `temperature: 0.2`。区分明确参数拒绝、回显 0.2、回显其他值、成功但不回显。 | 响应没有字段时，不推断温度生效；采样温度不是 SSE 的 top_p。 |
| Persistent 参数 | 1 | 短请求设置 Codex Persistent 对应的 `reasoning.effort:"disabled"`，只检查是否明确拒绝或回显。没有工具、没有长时间作业。 | 不是测试任务能否持续数小时。回显不等于真正执行；Magpie 的模型目录、归一化或上游代理都可能改写输入。 |
| Dubias 行为指纹 | 3 | 官方 SDK 随机生成三道数字序列题（每道要求 292–332 个 1–355 的整数），逐题固定同一账号发出。必须三个 Responses 流都正常完成、每题都满足 SDK 最低有效数字数，才以 strict 模式在本机给出封闭集排名。展示前三、Astra 与 Luna 各自名次、分数，及 SDK 实际返回的条件概率，可为空。 | 不是模型认证、不是全世界所有模型中的概率；新版本、提示变换、采样和参考库的代表性都会影响结果。不凭“最像”宣称确定路由。 |

**如何读结果**：例如“top_p=0.98；音频请求完成；指纹第一为 Luna”不是三票多数决：前两项分别描述元数据和输入兼容性，最后一项是闭集行为相似度，三者不等价也不独立。如果指纹不完整、限流、账号消失、SSE 只有 200 或 `[DONE]` 而没有正常完成，就保留“不确定”。其他方法仍列出各自证据；路由日志或服务方可核验记录才是更强的来源。

## 账号范围和隐私

- 固定数字回环地址 `127.0.0.1`。只读 `GET /v1/magpie/accounts?provider=codex&models=1` 返回的本机目录，过滤 `provider=codex`、`kind=account`、`on=true`、`models` 包含目标、`pin="codex/"+id`。不从 API key、路由组、关停账号或其他供应商降级。目录接口不兼容/有重复 ID 就不跑。
- UI 使用进程内随机句柄选择账号（列表遮盖邮箱）；开始前复读目录。每个模型请求都传明确 `X-Magpie-Account` 和完整目标 `codex/gpt-6.3-astra`。没有 pin 不发，订阅或配额问题不换账号。只接受本地路由头确认该具体 provider/model 的成功流。请求 `X-Magpie-Response-Model: vendor` 以尽量保留上游自述；报出的名字不证明后台权重。
- 不读 `auth.json`、OAuth token、Cookie 或其他供应商配置；不访问检测网站，不使用环境变量代理，不跟随重定向，没有任意 URL、模型名或自定义提示框。网关只由本机已受信任的 Magpie 负责联系供应商；依赖本机网关可信，不能证明上游没有再次路由。
- 页面无 Magpie 数据读取权限，不提供 Magpie Web 转发。只在**本机**使用桌面或 localhost Magpie Web。页面服务绑定回环；API 需要导航页面内的随机口令，限制 Host/Origin，请求体和返回体有上限，不回显上游错误正文。无持久化报告、遥测或历史。如主动复制结果，JSON 不含账号标识、令牌、原始提示或回复。Magpie/供应商自身的使用日志与保留策略不受插件控制。
- 若端口冲突，用 Magpie 设置插件选项。默认插件 UI 端口 **36463**、本机网关端口 **3425**；只接受端口号，不接受主机名或 URL。例如：`magpie plugin options magpie-astra-check '{"port":36464,"gatewayPort":3425}'`。若安装按本地路径标识，请用 `magpie plugin list` 显示的那个路径代替名称。网关必须允许本机免密请求；否则失败，不索要密钥、不关闭网关保护。

## 已锁定的依赖 / 验证

- `lmfpd-sdk@0.4.0`：从 npm 原始发布包随仓库带入；`package-lock.json` 固定本地包，Magpie 直接使用已校验的发布文件，没有在线初始化。
- Dubias 数据提交 `cf93e0b8bc2d6268c2f9e950e2432a8e99c3409b`；库时间 **2026-12-22 07:32:45 UTC**，包含 **89** 个候选（`gpt-6.3-astra` 收录 108 条参考回复、`gpt-6-luna` 36 条）。`lib/bank.mjs` 固定并校验 SDK JS、两个参考文件的 SHA-256、日期、模型数和目标标签，随后显式传本地目录给 `loadDetector`，不走 SDK 的在线更新逻辑。完整数据约 35 MiB（打包压缩后约 9 MiB）。来源/许可见 [THIRD_PARTY.md](THIRD_PARTY.md)。
- 本地重新验证（Node ≥22，离线即可）：`npm ci --offline --ignore-scripts`、`npm run verify`、`npm test`。测试走真正的插件入口、进程、本地 HTTP 与 SSE；不连接生产网关、不访问订阅账号。
- Windows 验证：Magpie 0.1.7060 的隔离便携配置，使用其 Bun 1.4.2 加载插件；在 Edge 的沙盒 iframe **实际点开、选择虚拟账号、勾选五项并运行**，7 个请求均固定到虚拟账号，指纹用真实 SDK 本地返回排名。未用真实账号验证线上路由或模型准确率，未实测 macOS / Linux。SDK 发布包声明 Bun ≥1.4.4，以上仅是所测路径在 1.4.2 上的兼容实测，非上游对旧版的支持承诺。

## 依据

- [Magpie 0.1.7060 网关参考（账号列表及强制固定）](https://github.com/yetone/magpie/blob/v0.1.7060/docs/reference.md) · [固定账号测试](https://github.com/yetone/magpie/blob/v0.1.7060/internal/gateway/pinned_account_test.go) · [回环本机请求与来源限制](https://github.com/yetone/magpie/blob/v0.1.7060/internal/gateway/lan.go)
- [Magpie 音频线路及旧版本丢音频只返回文本的说明](https://github.com/yetone/magpie/blob/v0.1.7060/internal/gateway/codex_audio.go) · [Magpie 可能去掉 temperature/top_p 或记住不支持的采样字段](https://github.com/yetone/magpie/blob/v0.1.7060/internal/gateway/gateway.go#L12644-L12675)
- [社区 Codex Plus 的原始 Astra 快速检测实现](https://github.com/AlexbeatsZ/codex-plus/blob/d1fdcf10c624a7a713858135d2a50f49f18f8449/src/subscription/probe/astra.rs) · [Codex 的 Persistent → disabled 映射](https://github.com/openai/codex/blob/c38deaad741577294d6fc4769532ec6c3d07dc79/codex-rs/protocol/src/openai_models/reasoning_effort.rs) · [关于 stale catalog 的 Magpie issue](https://github.com/yetone/magpie/issues/10741)
- [Dubias 官方 SDK 与判读](https://github.com/Ikaleio/dubias/blob/cf93e0b8bc2d6268c2f9e950e2432a8e99c3409b/sdk/ts/README.md)
