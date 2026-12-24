# Magpie GPT 模型检测

在 Magpie 侧栏里选择**本机一个已登录的 Codex / ChatGPT 订阅账号**，再从该账号实际列出的 GPT 模型中指定模型（完整 `codex/gpt-…` ID）及推理强度，检查本次请求表现。不是跑分器，也不是后台模型身份证明。**不会根据单个现象给账号打“真 / 假”标签。**

## 界面

![检测页（浅色）](docs/ui/light.png)

[深色界面](docs/ui/dark.png) · [结果摘要与指纹排名](docs/ui/results.png) · [430px 窄窗口](docs/ui/narrow.png)。截图中的账号与模型响应均来自隔离测试的虚拟数据，不代表任何真实账号的路由检测结果。

## 安装和运行

需要 **Magpie 0.1.7060 或更新版本**以及其中已登录、启用的 Codex / ChatGPT 订阅账号。在 Windows PowerShell 中克隆公开仓库：

```powershell
git clone https://github.com/ODtian/magpie-astra-check.git
magpie plugin add (Resolve-Path .\magpie-astra-check).Path
```

macOS / Linux：`git clone https://github.com/ODtian/magpie-astra-check.git && magpie plugin add "$PWD/magpie-astra-check"`。保留这个目录；本地路径安装直接使用它。已经克隆时先在该目录 `git pull --ff-only`，再打开插件；若 Magpie 使用旧的已注册页面缓存，重新加载插件。**安装不需要另找指纹库、跑 npm install、申请 API key，也不要把账号 Cookie 或 token 给本插件。** 首次启用任何第三方插件时，Magpie 自身可能需要安装其 Bun 运行时。

打开 Magpie 侧栏 **GPT 模型检测 → 选择账号、模型和推理强度 → 快速 / 全部 / 自定义勾选 → 开始检测**。打开页面自动读取本机账号目录，不发任何推理请求；仅有一个账号或一个模型时可以自动填入唯一选项，多选项时由你明确选择。可按刷新重新读取目录。界面遵循 Magpie 深浅色，支持窄窗口；检测结果逐项摘要，点击对应行展开请求详情，完整 JSON 单独折叠。模型下拉框在每次选择账号后按其目录重建，不能任意填写模型名。默认强度表示省略 reasoning.effort，由网关/服务选择，其余强度来自目录（不是硬编码 max）。所有方法发送所选模型和强度，只有 Persistent 专项故意覆盖为 disabled。打开页面、刷新账号、切换选项都不发模型请求。Astra 6.3 默认 top_p 与音频，其他 GPT 默认 top_p 与温度（均 2 次），五项全选最多向网关提交 7 次，可随时取消等待。请求使用所选订阅的额度；已送出的请求不能撤回，网关对同一个账号的内部重试不计入这个客户端次数。插件不轮询、不定时、不静默跑全账号。可以对照不同时段手动重测；每次结论只属于该次观测。

## 五种检测各说明什么

| 检测 | 请求 | 实际判据 | 不能说明什么 |
| --- | ---: | --- | --- |
| 默认 top_p | 1 | 无 temperature/top_p 的短文本，等 SSE 正常完成。从 created/in_progress/completed 读取数值。Astra 6.3 特别标记稳定的 `1` 与 `0.98`；其他 GPT 或数值只报告观测，缺失或冲突显示不确定。 | 这是核采样参数，不是温度。0.98 是社区上报的路由异常信号，**不是“等于 Luna”**；1.0 也不是“确定 Astra”。 |
| 原生音频 | 1 | Responses 的 `input_audio.audio_url` 内直接放 1 秒、16 kHz、单声道、16-bit little-endian PCM 的静音 WAV，要求文字答 OK。终态完成且实际答 OK 才记为音频请求完成；不看文件名。 | 只能证明这条路径接受了带音频的请求。静音不是听力题；中间层若丢弃内容，OK 一样可能出现。 |
| 显式温度 | 1 | 同样的短文本，显式传 `temperature: 0.2`。区分明确参数拒绝、回显 0.2、回显其他值、成功但不回显。 | 响应没有字段时，不推断温度生效；采样温度不是 SSE 的 top_p。 |
| Persistent 参数 | 1 | 短请求设置 Codex Persistent 对应的 `reasoning.effort:"disabled"`，只检查是否明确拒绝或回显。没有工具、没有长时间作业。 | 不是测试任务能否持续数小时。回显不等于真正执行；Magpie 的模型目录、归一化或上游代理都可能改写输入。 |
| Dubias 行为指纹 | 3 | 官方 SDK 随机生成三道数字序列题（每道要求 292–332 个 1–355 的整数），逐题固定同一账号发出。必须三个 Responses 流都正常完成、每题都满足 SDK 最低有效数字数，才以 strict 模式在本机给出封闭集排名。展示前三和所选模型的名次、分数，及 SDK 返回的条件概率，可为空。若选 Astra 6.3，同时报告 Luna 供比较。未收录的 GPT 标明无参考名次，不能因闭集中缺少自身就判断该模型为假。 | 不是模型认证、不是全世界所有模型中的概率；新版本、提示变换、采样和参考库的代表性都会影响结果。不凭“最像”宣称确定路由。 |

**如何读结果**：Astra 6.3 例如“top_p=0.98；音频请求完成；指纹第一为 Luna”不是三票多数决：前两项分别描述元数据和输入兼容性，最后一项是闭集行为相似度，三者不等价也不独立。如果指纹不完整、限流、账号消失、SSE 只有 200 或 `[DONE]` 而没有正常完成，就保留“不确定”。其他方法仍列出各自证据；对其他 GPT，音频、温度或 Persistent 被拒绝仅表示兼容性问题，不是 Astra 路由异常。每项显示明确发送的模型与强度，同时列出 SSE 回显的强度（缺失则标明无回显）；指纹三个样本分别记录。若网关改写字段，回显也不代表底层实际执行。路由日志或服务方可核验记录才是更强的来源。

**系统提示词与强度**：能力探测在 `instructions` 和短用户消息中使用 `Reply only with OK.`，指纹使用官方 SDK 的数字序列题及其短指令（没有 SDK 指令时 `Follow the user request.`）。所有测试都会明确送入所选模型，不使用当前 Magpie 聊天默认模型，不注入完整 Codex 系统提示词，不提供工具。SDK 的参考条件、采样与所选推理强度未必相同，因此报告只表示当前测试条件下的行为相似度，不是原始系统提示词的指纹。

## 账号范围和隐私

- 固定数字回环地址 `127.0.0.1`。只读 `GET /v1/magpie/accounts?provider=codex&models=full` 返回的本机目录，过滤 `provider=codex`、`kind=account`、`on=true`、`pin="codex/"+id`、其 `models` 行为具体 `codex/gpt-…` 模型（`owned_by=codex`，且支持文本 Responses）。从 `reasoning_levels`（若缺失则 `supported_reasoning_levels`）读取强度，未列出时只提供默认选项。Magpie 构建 full 模型行使用供应商目录，并按账号可用模型过滤；强度不必然细分到账号套餐。若明确拒绝，不尝试其他账号、模型或强度。不从 API key、路由组、关停账号或其他供应商降级。目录接口不兼容/有重复 ID 就不跑。
- UI 使用进程内随机句柄选择账号（列表遮盖邮箱）；开始前复读目录。每个模型请求都传明确 `X-Magpie-Account` 和该账号当前目录中所选的完整 `codex/gpt-…` 目标；账号、模型和强度失效都会在发模型请求前停止。没有 pin 不发，订阅或配额问题不换账号。只接受本地路由头确认该具体 provider/model 的成功流。请求 `X-Magpie-Response-Model: vendor` 以尽量保留上游自述；报出的名字不证明后台权重。
- 不读 `auth.json`、OAuth token、Cookie 或其他供应商配置；不访问检测网站，不使用环境变量代理，不跟随重定向，没有任意 URL、任意模型名或自定义提示框。网关只由本机已受信任的 Magpie 负责联系供应商；依赖本机网关可信，不能证明上游没有再次路由。
- 页面无 Magpie 数据读取权限，只在**本机**使用桌面或 localhost Magpie Web。声明 Magpie 官方页面服务，目的是让 CLI 与 GUI 不争用服务端口，也让本机 Web 使用 Magpie 自身的受保护服务代理。远程主机名不启动插件界面（Magpie 自己授权的服务代理由 Magpie 控制，不是独立的远程权限隔离机制）。页面服务只绑定回环；API 需要导航页面内的随机口令，限制 Host/Origin，请求体和返回体有上限，不回显上游错误正文。无持久化报告、遥测或历史。如主动复制结果，JSON 不含账号标识、令牌、原始提示或回复。Magpie/供应商自身的使用日志与保留策略不受插件控制。
- Magpie 0.1.7060 的 `magpie.page.service {port, option}` 会给不提供页面的 CLI host（例如 `plugin list/update`）安排独立端口，并自动分开声明同端口的插件服务；新 host 接过旧 host 时会等待短暂的端口释放。若是其他外部程序长期占用默认端口，用 Magpie 设置本插件选项。默认插件 UI 端口 **36463**、本机网关端口 **3425**；只接受端口号，不接受主机名或 URL。例如：`magpie plugin options magpie-astra-check '{"port":36464,"gatewayPort":3425}'`。若曾遇到 127.0.0.1 拒绝连接，先从 Magpie 的本插件条目执行单项升级；若常规 `plugin add` 因 Git 缓存仍显示旧版本，可用 GitHub 当前发布提交的完整哈希精确安装：`magpie plugin add github:ODtian/magpie-astra-check#<commit>`（只安装本插件，固定该代码版本；未来升级再从主分支安装）。不必使用会更新全部插件的 `magpie plugin update`。在 Magpie 的 Plugins 页面检查插件为 on，重新打开插件页。若端口仍有冲突，指定另一空闲端口。若安装按本地路径标识，请用 `magpie plugin list` 显示的那个路径代替名称。网关必须允许本机免密请求；否则失败，不索要密钥、不关闭网关保护。

## 已锁定的依赖 / 验证

- `lmfpd-sdk@0.4.0`：从 npm 原始发布包随仓库带入；`package-lock.json` 固定本地包，Magpie 直接使用已校验的发布文件，没有在线初始化。
- Dubias 数据提交 `cf93e0b8bc2d6268c2f9e950e2432a8e99c3409b`；库时间 **2026-12-22 07:32:45 UTC**，包含 **89** 个候选（`gpt-6.3-astra` 收录 108 条参考回复、`gpt-6-luna` 36 条）。`lib/bank.mjs` 固定并校验 SDK JS、两个参考文件的 SHA-256、日期、模型数和目标标签，随后显式传本地目录给 `loadDetector`，不走 SDK 的在线更新逻辑。完整数据约 35 MiB（打包压缩后约 9 MiB）。来源/许可见 [THIRD_PARTY.md](THIRD_PARTY.md)。
- 本地重新验证（Node ≥22，离线即可）：`npm ci --offline --ignore-scripts`、`npm run verify`、`npm test`。测试走真正的插件入口、进程、本地 HTTP 与 SSE；不连接生产网关、不访问订阅账号。
- Windows 验证：Magpie 0.1.7060 的隔离便携配置，使用其 Bun 1.4.2 加载插件；在 Edge 的沙盒 iframe **实际点开、分别选择两个虚拟账号、模型和强度并运行**：Astra 6.3 / max 五项 7 次（Persistent 发 disabled），Luna / medium 三项 5 次，12 个请求均固定到对应账号 / model / effort；指纹用真实 SDK 本地返回排名。Node 16 个检查均通过，涵盖变更目录后的拒绝、强度与模型错配、无参考模型、默认 effort 省略、请求逐项匹配及旧 host 短时占用端口后重试。新版界面在实际 Magpie Web 沙盒中验证深浅色、430px 窄窗口、检测预设、运行等待、结果展开、参数拒绝和无可用账号；总计 13 次虚拟请求，未接触真实订阅。另对正常运行的 Windows Magpie 0.1.7060 / Bun 1.5.0 的 GitHub 安装版本执行热更新，确认实际 GUI host 监听服务端口、重复 CLI 列表不会夺走端口，并在浏览器同类沙盒 iframe 中打开实际服务页面、读取真实本机账号目录；未提交任何模型请求。未用真实账号验证线上路由或模型准确率，未实测 macOS / Linux。SDK 发布包声明 Bun ≥1.4.4，以上仅是所测路径在 1.4.2 上的兼容实测，非上游对旧版的支持承诺。

## 依据

- [Magpie 官方插件服务声明与加载机制](https://github.com/yetone/magpie/blob/v0.1.7060/docs/subsystems/plugin-runtime.md) · [CLI 和 GUI 的端口隔离回归测试](https://github.com/yetone/magpie/blob/v0.1.7060/internal/plugin/plugin_pageservice_test.go) · [插件服务端口冲突自动分离](https://github.com/yetone/magpie/blob/v0.1.7060/internal/plugin/serviceport.go)

- [Magpie 0.1.7060 网关参考（?models=full、账号列表及强制固定）](https://github.com/yetone/magpie/blob/v0.1.7060/docs/reference.md) · [完整账号模型目录实现](https://github.com/yetone/magpie/blob/v0.1.7060/internal/gateway/accounts_list.go) · [强度目录接口测试](https://github.com/yetone/magpie/blob/v0.1.7060/internal/gateway/accounts_list_test.go#L352) · [固定账号测试](https://github.com/yetone/magpie/blob/v0.1.7060/internal/gateway/pinned_account_test.go) · [回环本机请求与来源限制](https://github.com/yetone/magpie/blob/v0.1.7060/internal/gateway/lan.go)
- [Magpie 音频线路及旧版本丢音频只返回文本的说明](https://github.com/yetone/magpie/blob/v0.1.7060/internal/gateway/codex_audio.go) · [Magpie 可能去掉 temperature/top_p 或记住不支持的采样字段](https://github.com/yetone/magpie/blob/v0.1.7060/internal/gateway/gateway.go#L12644-L12675)
- [社区 Codex Plus 的原始 Astra 快速检测实现](https://github.com/AlexbeatsZ/codex-plus/blob/d1fdcf10c624a7a713858135d2a50f49f18f8449/src/subscription/probe/astra.rs) · [Codex 的 Persistent → disabled 映射](https://github.com/openai/codex/blob/c38deaad741577294d6fc4769532ec6c3d07dc79/codex-rs/protocol/src/openai_models/reasoning_effort.rs) · [关于 stale catalog 的 Magpie issue](https://github.com/yetone/magpie/issues/10741)
- [Dubias 官方 SDK 与判读](https://github.com/Ikaleio/dubias/blob/cf93e0b8bc2d6268c2f9e950e2432a8e99c3409b/sdk/ts/README.md)
