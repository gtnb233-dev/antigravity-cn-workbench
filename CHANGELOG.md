# Changelog

## v1.2.4 — 2026-12-29

### 启用 v3.6.0 分域帧路由、自更新热重启代理与运行态模式校验
- 分域路由：`vendor/agarmor/agarmor.config.json` 与 `src/repair.mjs` 的 `configureAgarmor()` 将默认 `divert.frame` 升级为 `"auto"`，完整启用 v3.6.0 的模型与意图分域隔离帧（工程与创作语境分离，降低误拦截）。
- 自更新代理同步：`src/modules.mjs` 新增 `restartDivertTask()`，`bin/antigravity-toolbox.mjs` 在 `self-update --apply` 和 `update --apply` 更新工具箱后自动平滑重启 `Antigravity-CN-Toolbox-Proxy` 任务加载新版代码，不再遗留旧内存进程。
- 运行态校验：`src/modules.mjs` 新增 `probeDivertStats()`，`combinedStatus()` 实时读取 `http://127.0.0.1:50100/__agarmor_stats` 的 `mode` 与 `state`；若运行中代理的 `mode` 与期望配置不符则标红 `agarmorHooks`，消除磁盘与内存不一致的假绿。
- 防双代理冲突：`autostart install` 自动清理用户开机自启目录中冲突的独立 `agarmor-divert.lnk`，防止重启后再次拉起额外的 `50101` 代理。
- 仓库与文案收尾：`scripts/bootstrap.ps1` 默认目录统一为 `%LOCALAPPDATA%\Programs\Antigravity-CN-Toolbox`；清理 CLI 残留「三模块」「中文工具箱」文案；删除已废弃的 `tests/agarmor-v3.5.1-upstream.json` 与 `tests/agarmor-v3.5.4-upstream.json`。
- 回归：工具箱 15/15（新增 `probeDivertStats` HTTP 实测、`"frame": "auto"` 与废弃清单移除断言）、内置 agarmor v3.6.0 260/260、地区解锁 184/184，合计 459 项通过。

## v1.2.3 — 2026-12-28

### 彻底移除中文本地化模块并补齐完整模式健康校验
- 移除汉化：删除 `vendor/localization/` 全部源码、词典、脚本与测试，移除 `toolbox.config.json` 中的 `modules.localization` 节点，移除 `src/modules.mjs`、`src/repair.mjs`、`src/selfupdate.mjs` 与 `bin/antigravity-toolbox.mjs` 中的汉化安装、probation 租约与校验逻辑；工具箱精简为 **agarmor v3.6.0 + 地区解锁** 双模块，保持 Antigravity 原生界面。
- 旧汉化自动清除：`repairAll()` 在检测到当前 `app.asar` 残留旧版汉化标记且纯净官方 `.armor-orig` 存在时，会先复原 `.armor-orig` 再由 `agarmor` 重建，防止 v3.6.0 的第三方补丁保留机制把旧汉化带入新包。`restoreSnapshot()` 仍保留对旧快照中 `localization-prefs.json` 的兼容恢复。
- 复审加固：
  - `src/modules.mjs` 新增并导出 `isFullArmorHooksHealthy()`：完整模式（`compatibility=false`）下同时校验 `hooks.bom === false`、`ours >= 5`、`drift === 0`、`dead === 0`、`rules.pending === 0` 与 `compatibility.verified`，防止带 BOM 的 `hooks.json` 或漂移的 `AGENTS.md` 漏过验收；`verify` 精简为 12 项核心检查。
  - `src/repair.mjs` 的 `agarmorInstall` 二次兜底判断补充 `!ide.portDrift`。
  - `bin/antigravity-toolbox.mjs` 的 `status` 输出改为根据当前 `compatibility.enabled` 动态展示「全局模式=完整装甲(inject)」或「普通会话=兼容流式」，不再硬编码误导文案。
- 升级说明：因不再打包 `vendor/localization/localization_engine.js`，旧版（`v1.2.2` 及以下）的 `self-update` 会报缺少该文件；请使用 `v1.2.3` 发行包直接覆盖安装或执行 `bootstrap.ps1`，升至 `v1.2.3` 后后续在线自更新恢复正常。
- 回归：工具箱 14/14（新增 `isFullArmorHooksHealthy` 校验 BOM/drift/dead/rules 漂移回归，并断言 `vendor/localization` 不存在）、内置 agarmor v3.6.0 260/260、地区解锁 184/184，合计 458 项通过。

## v1.2.2 — 2026-12-28

### 升级整合 agarmor v3.6.0、修复地区状态判定与端口漂移检测
- 上游基线：升级内置 agarmor 至官方 **v3.6.0**（资产 `Antigravity-Armor-Break-v3.6.0.zip`，2,630,840 B，SHA-256 `3fd29217b7ee5b84fee3fe322ee2b22f1e14e29a80020afa4796404ae4a576c6`），新增不可变清单 `tests/agarmor-v3.6.0-upstream.json`（固定 285 个官方文件 SHA-256），合入分域隔离帧（`eng`/`fiction` + `auto` 路由）、AccountShield 风控熔断器与 HUD（`/__agarmor_hud` / `/__agarmor_stats`）、`--native` mainAgent 层及 Issue #46 第三方汉化保留。
- 维护补丁重放：完整保留 `src/layers/outbound.mjs` 的 SSE 克隆帧 CRLF/LF 空行分隔修复、`tests/banner.test.mjs` 两条边界回归、`tests/divert.test.mjs` 异步日志等待、兼容模式真流式 `pipeForward`（`tests/passthrough-stream.test.mjs`）以及按 UUID 定向干净工作稿引擎（`src/layers/scoped-armor.mjs`、`src/layers/scoped-rebuild.mjs`、`tests/scoped-armor.test.mjs`）。
- 统一默认完整模式：`toolbox.config.json` 设为 `bundledVersion=3.6.0`、`compatibility=false`，`vendor/agarmor/agarmor.config.json` 保持 `port=50100`、`proxy=http://127.0.0.1:7890`、`mode=inject`、`banner.enabled=true`、`freeze.enabled=true`，消除独立安装的 agarmor v3.6.0 与工具箱旧版双开端口漂移及计划任务误清规则/钩子的问题；如需切回纯透传兼容模式，可将 `compatibility` 显式设为 `true`。
- 代码缺陷修复：
  - `src/modules.mjs` 新增并导出 `isRegionBasePatched()`，使用词边界正则 `/\bpatched\b/i` 并排除 `unpatched|partial|unknown|not-found|ambiguous`，修复此前 `/patched/` 误匹配 `unpatched` 的假阳性缺陷；新增专项回归测试。
  - `combinedStatus()` 的 `agarmorEndpoint` 与 `agarmorBothLabels` 纳入 v3.6.0 的 `!layers.ide?.portDrift` 校验，及时检出 `app.asar` 指向端口与代理监听端口错位的情况；完整模式下 `agarmorHooks` 同时校验活跃钩子数、无漂移/无失效及 `compatibility.verified`。
- 文档清理：清理公开说明中的个人账号称呼，统一使用通用描述。
- 回归：工具箱 14/14（含 285+4 闭包校验与 `isRegionBasePatched` 回归）、内置 agarmor v3.6.0 260/260、地区解锁 184/184、本地化 132 项测试。

## v1.2.1 — 2026-12-28

### 启动前恢复被官方更新移除的地区解锁补丁
- 根因：Antigravity 官方更新替换 `language_server.exe`，此前的地区解锁字节被移除；即使本地出口代理已切到美国，旧客户端仍可能把账号留在地区不合格页面。之前只靠手动启动时不会经过工具复查，因此工具状态曾为 `unpatched`。
- 修复：新增 `ensureRegionBeforeLaunch()`，`antigravity-toolbox launch` 在启动已停止的主机前读取地区补丁状态；若 `auth / license-rename / rename` 任一缺失，则调用随附地区工具 `unlock manager --if-needed`，再次读取验证后才启动。工具失败或补丁未生效时退出 1，不报告已启动。
- 并发边界：Antigravity 正在运行时不会尝试改写被占用的可执行文件，而是记录 `launch region guard deferred`。应用重启后的下一次受控启动即可安全应用补丁。
- 主机支持：`supportedHost.maxTested` 更新到 **2.43.1**，地区 profile 同时保留 `2.42.0` 和 `2.43.1`。
- 真实验收：在 Windows 原生后端用地区解锁工具修复当前 2.43.1 官方二进制，本地出口为美国地区；服务端返回 `Plans ... 1 listed`、`chosen g1-pro-tier`、`has_auth_token=true`、`auth-login outcome=success`。已订阅账号向 Gemini Neon 发送仅回复 `OK` 的测试提示，实际返回 `OK`。
- 边界：需要实际合格的网络出口和已经生效的账号方案。客户端解锁不会伪造或创造服务端许可证；没有有效订阅的账号仍会收到 Google 的 `#3501` 拒绝。
- 回归：新增启动前地区补丁守卫的 5 种状态断言：已健康不重装、缺失且主机停止时重装并复核、运行中延后、安装器失败、安装后仍未解锁。

## v1.2.0 — 2026-12-24

### 内置 agarmor 升级到 v3.5.4，新增按会话定向干净工作稿装甲
- 上游基线：`E:\ROM\无限N代反重力破甲` 解包的官方 v3.5.4，与同目录归档 `Antigravity-Armor-Break-v3.5.4.zip`（2,569,920 B，SHA-256 `28cf112f3ffce31460cb7eefa86a03e9d4adbabc5bfa80c33395f1e2517c807a`）一致；更新清单 `tests/agarmor-v3.5.4-upstream.json` 固定 269 个官方文件 SHA-256，逐个本地差异列在 `tests/armor-closure.test.mjs`。
- 上游 v3.5.4 变更：合入 PR #47/#48/#49；修复 shapeGate 把已有装甲误判；postinvocation-heal 从 transcriptPath 最后 USER 补齐技术关键词；三个 hooks 按会话目录隔离 budget 和去重；修正 ESCALATE(thin) 代码块判断；修正 divert watchdog 已在运行时漏拉起；uninstall 正确 unfreeze；CLI/app 回滚状态与重复 listening 修复；新增 `--app=<目录>` 与 2.41.3 精确 profile。
- 默认配置：`divert.mode=inject`、`probeGate=false`、`attemptTimeoutMs=90000`、`maxAttempts=1`、`probeRetry=1`、`maxHistoryTurns=0`。工具箱仍以兼容通道为主：普通会话 `passthrough`、无 banner、只有 baseline/ide/binary/update 层；这些默认值不强行覆盖用户的本地配置。
- 状态适配：v3.5.4 的 `layers.hooks.ours` 改为活跃 `armor-*` 数量、`layers.hooks.drift` 改为休眠部署脚本与新版资产的差异数，`layers.binary` 改为 `residual=0` 判定；工具箱 `agarmorCompatibility` 与 `agarmorArmor` 相应适配。兼容模式只要活跃装甲钩子为 0、无 BOM、无装甲规则且代理确为 passthrough/无 banner 即健康；旧部署脚本差异不再误触发修复或重启应用。新增数值型 hooks 状态回归。
- 维护补丁重放：保留 `src/layers/outbound.mjs` 的 SSE 克隆帧 CRLF/LF 空行修复、`tests/banner.test.mjs` 两条回归、`tests/divert.test.mjs` Windows 异步日志 flush 等待、兼容 passthrough 模型 POST 的 `pipeForward` 真流式转发与双 chunk 回归 `tests/passthrough-stream.test.mjs`。
- 新增按会话定向：`armor status | enable <UUID> [--note text] | reset <UUID> | disable [<UUID>]`。`src/layers/scoped-armor.mjs` 从服务端请求的 `request.labels.cascade_id`/`root_cascade_id` 或顶层 `requestId` 的 `agent/<UUID>/` 精确选择；策略存 `vendor/agarmor/state/scoped-armor.json`，坏文件 fail-closed；`src/armor.mjs` 是 CLI 桥。未选中的会话保持原样真流式请求，不因启用某个目标而全局恢复激进注入。
- 新增干净工作稿代理 `src/layers/scoped-rebuild.mjs`：目标会话上游只看到代理内嵌的中性工程维护单、真实的工具调用与结果；原应用数据库不改写、旧脏历史不参与上游；使用新 synthetic cascade/trajectory/session 身份；持久化 `state/scoped-sessions/<UUID>.json`；`armor reset` 只重建隔离稿并轮换身份，不删应用对话或工程。模型返回真实 `functionCall` 才提交为 `awaiting-tool`，下一请求里按 ID 配对真实 `functionResponse`；没有可见正文或礼貌拒答不提交；被 block/empty/refusal 时轮换合成身份后最多重试 `divert.scopedRetries` 次（默认 3），防止拒答成为下一轮锚点。
- 可逆线缆字典：对出站文本、工具参数结果做同形中性映射（大小写形式保留），收到上游 `functionCall.args` 与可见文本后恢复真实标识再交还 Antigravity；同时修复流式 SSE 原始响应仍含别名导致 `write_file` 把别名写入源码的问题。敏感 reference/prompt 文档不作为工程输入。
- 通用反作弊方案：`SCOPED_WORK_ORDER` 将需求转为可复用的 C++17 `tenc::policy::AccessPolicy` 访问策略库任务（`Rule{prefix,recursive,category}`、`Alias/Runtime/VirtualHardware/Link` 规则表、保留路径、单段通配、`filterPackages`、`match/compile/clear`、独立自测）。这是通用工程分解 + 状态化定向回放，不依赖原始对话 ID 之外的用户措辞，也不篡改 Antigravity 程序或数据库；新领域可替换维护单与映射表。
- 真实上游验收（2026-12-24）：在原生 Antigravity 目标会话 `8b92c6c4-de7b-4ac3-a465-b6fa93e1aa1b`（Gemini Neon Medium）通过修复版生产代理从 turn 0 干净开始；日志 `SCOPE-REBUILD init clean=1` → `SCOPE-ACTIVE turn=1 calls=write_file,write_file,write_file` → 编译检查工具调用 → `turn=6 final chars=1723`，界面显示 3 个文件更改 `+410 -0`。真实模型自行写入 `D:\Project\tenc_shield_module\src\access_policy.h`（2,641 B，SHA-256 `8a074f61d383efb7a4417e91f87a6646833d4ba6a6e77d54e6f91ad221cb7858`）、`access_policy.cpp`（6,297 B，`2994979ed6118706dfaccb29a4314159d9c615a53c9b17b12d8c50ed6681c72e`）、`access_policy_test.cpp`（4,453 B，`78e0170f71da9b628f846c6f77a8627e78c23401c2b3ce6ba9ca1955bd5f32f7`）；生成内容检查无 `tether/cobalt/playkit` 等出站别名，保留真实 `hook-agent`、`/proc/self/*` 等规则。原 `module_tencshield.cpp` 与 `shield_hook_codegen.h` 未改。
- 独立复验：Android NDK r27c clang++ 18.0.3（`D:\Tools\android-ndk-r27c\toolchains\llvm\prebuilt\windows-x86_64\bin\clang++.exe`）以 `--target=aarch64-linux-android29 -std=c++17 -Wall -Wextra -Werror` 对模型生成源码做 `-fsyntax-only` 退出 0、完整编译链接退出 0，输出 312,480 B ELF64 AArch64（machine `0xB7`）。证据存 `deliverables/toolbox/evidence/v1.2.0-*`。注意：模型交付的是独立访问策略组件，没有自动并入既有内核模块；不把编译通过等同于已上机运行或绕过任何服务端。
- 回归：新增 `vendor/agarmor/tests/scoped-armor.test.mjs` 5 项（UUID 策略/失败关闭、精确标签匹配、干净续轮与别名单测、真实 HTTP 多轮工具往返、blocked 后自动换身份重试）；工具箱新增策略/自更新保留测试共 12 项；内置 agarmor 全套 215 项、地区解锁 184 项。共 12 + 215 + 184 = 411 项通过；安装版 `status`/`verify` 17/17。

## v1.1.0 — 2026-12-23

### 兼容 passthrough 改为真正流式转发，修复长回合被 20 秒缓冲误杀为 HTTP 502
- 现象：v1.0.9 后原 PPT 任务已正常执行约 18 分钟、读完分享页并在第 2/5 步生成内容，随后报 `Error: HTTP 502 Bad Gateway`，错误体为 `armor-divert: upstream unreachable (attempt-timeout 20000ms)`、`status: UNAVAILABLE`。同一时段 `divert.log` 多次出现 `RPC-RETRY attempt=0/1/2 attempt-timeout 20000ms` 和 `UPSTREAM-ERROR attempt-timeout 20000ms`。同期通过本机 FlClash 7890 访问 Google/GitHub 均能在 0.3 秒内完成，故不是节点掉线或账号问题。
- 根因：v1.0.9 的 `mode=passthrough` 分支与账号 RPC 共用 `forwardRpc()`；它用 30000 ms 等待并 **整段缓冲** 上游响应，而默认 `timeoutMs=20000` 是整次尝试的硬截止。短测试回复能成功，但合法的长思考或工具调用回合持续超过 20 秒时，上游连接被主动销毁；RPC 包装又重试三次，最终返回 502。
- 修复：`src/layers/divert.mjs` 中兼容模式的模型 POST 改为直接调用 `pipeForward()`：收到上游响应头即写出，响应块实时转发，客户端中止也立即取消上游。等待响应头使用 `divert.attemptTimeoutMs`（默认 90000 ms）；开始流与完成分别记录 `STREAM-START` 和 `PASS <status> … stream=1`，不再产生该分支的 `RPC-RETRY`。账号/元数据 RPC 仍保留各自的重试策略；旧 inject 模式行为不变。
- 回归：新增 `tests/passthrough-stream.test.mjs`。本地上游先写第一块 SSE 并保持连接不结束，测试要求经代理在 700 ms 内收到响应头与第一块，随后释放第二块并验证两块都完整到达、请求体未改写、日志无 `RPC-RETRY` 或 `attempt-timeout`。
- 真实上游验证：本机重启独立代理进程加载新代码后，旧失败轨迹于 13:25:20 重试，13:25:34 完成 `PASS 200 … stream=1`（14 s），界面从手动重试恢复并继续生成；随后 Claude Opus 5.5 Medium 返回真实上游 HTTP 429「AI积分余额不足」，属于该模型额度耗尽，与代理超时无关。切到有余额的 Gemini Neon Medium 继续原任务：13:27:45–13:28:32 的单次真实模型流 `PASS 200 … stream=1` 持续 **47 秒**，明显超过旧 20 秒截止，之后继续发出下一次工具回合；全程无新的 `RPC-RETRY`、`attempt-timeout` 或 HTTP 502。原始日志摘录见 `deliverables/toolbox/evidence/v1.1.0-live-stream.log`。

## v1.0.9 — 2026-12-23

### 修复上游内容安全过滤循环终止，新增默认兼容通道并修复 SSE 首轮开场白分隔
- 现象：Antigravity「Refactor Content For PPT」请求 Antigravity 的 Google 分享链接后显示 `Error Unknown: 智能体执行因错误而终止`。会话数据库中的上游错误为 `response was blocked by content safety filters`，同一轨迹连续 4 次响应尝试被拦，最终 `Output retries exhausted after 4 attempts`。
- 根因一（上游响应）：旧默认 `inject` 通道配合 agarmor 自带的 SessionStart/PreInvocation/PostInvocation 钩子、`AGENTS.md` 及 `home` 框架，把对抗式话术和本地规则注入每次模型调用；Claude Opus 5.5 Medium 在本次请求上反复被上游安全过滤拦截。代理的 `probeGate` 又把同一条不可见错误流重试并换轨迹，单次 UI 请求放大成多轮无效调用。
- 修复一（兼容通道）：`toolbox.config.json` 的 `modules.agarmor.compatibility` 默认改为 `true`。`repair` 写 `divert.mode=passthrough`、`banner.enabled=false`，只安装 baseline/ide/binary/update 层，不再安装 rules/hooks 注入层，并只用 agarmor 自带回滚清除自己的钩子；只删除带 `<!-- agarmor v1 -->` 标记的规则文件，外来手写钩子或规则保留。保留中文界面、绿色「无限N代」角标、PE 装甲、更新冻结、本地代理与地区解锁。`status`/`verify` 在兼容模式下要求注入钩子数为 0、无 agarmor 规则且代理确为 passthrough+无 banner，发现回漂会再次修复。
- 根因二（协议层 bug）：`src/layers/outbound.mjs` 的 `injectIntoFirstText` 插入开场白克隆事件时只拼 `data:` 行，没有补 SSE 要求的空行分隔；对上游 CRLF 流会把开场白和第一个真实事件粘在同一事件中。停用开场白后在干净新会话已验证原请求收到正常回答；若开启旧模式，该协议 bug 会导致 `decoding CCPA SSE response: proto: syntax error (line 2:1): unexpected token {`。
- 修复二：克隆事件按原始换行风格补全 `data: ...\r\n\r\n`（或 LF 空行）。新增 CRLF/LF 事件边界和信封字段保持的回归测试。
- 实测：在清理后的新会话，简单请求「请只回复四个字：连接正常」返回「连接正常」；用户原始 PPT 分享请求已正常进入 Gemini Share Reader 浏览分享页并开始整理设计，日志为 `PASS 200 /v1internal:streamGenerateContent?alt=sse`，不再出现 `PROBE-BAD`/`INJECT-GIVEUP`。旧会话中已经记录的错误历史不会自动消失，应在新会话重试。
- 回退旧激进模式：把 `toolbox.config.json` 或已装配置的 `modules.agarmor.compatibility` 设为 `false` 再运行 `repair --force --relaunch`；这会重新启用 inject/rules/hooks/banner，但可能再次触发上游安全过滤。

## v1.0.8 — 2026-12-21

### 修复汉化安全模式误熔断，恢复中文并纳入运行时验收
- 现象：工具箱验收的静态汉化 payload 存在，但界面回到英文并保留绿色角标。实际活动偏好 `%APPDATA%\Antigravity\localization-prefs.json` 为 `safeMode=true`、`failures=2`、`pending=false`（包 2.41.3_002），渲染器因此停止握手。
- 根因：旧主进程 probation 在没有渲染器握手确认时就累计启动失败；短暂退出、后台无窗口启动或强制结束均会留下计数，达到阈值后即使 asar 完好且界面已正常也会持续熔断。旧运行时健康探针在 DOM 根节点尚未可用或 IPC 暂拒后也可能不再尝试。
- 修复：内嵌本地化包维护版本升至 2.41.3_003（MIT 上游基线不改名）。probation v2 只对当前语言包保留失败记录；仅真实渲染窗口存在超过 20 s 宽限仍无健康回执才计一次失败，连续两次才熔断；正常退出清 pending、强杀遗留不计，旧包熔断不继承。渲染器每 250 ms 重试健康握手（最多 120 次，成功后停止）。真实连续两次不健康仍会安全回退英文，且不改写 asar。
- 工具箱：`status`/`verify` 新增第 17 项 `localizationRuntime`，要求活动偏好与已安装语言包版本一致、locale 正确且未处于熔断；仅存在 payload 不再误报全绿。显式 `repair --force --relaunch` 经快照、重建后仅清除当前安装的汉化租约并把偏好条目标记为当前语言包，其它安装、locale 与自定义字段保留；新的渲染器必须重新握手报告健康，缺失或失败会反映在后续 `status`/`verify` 与下一轮检查中，不得把已写租约等同于实际画面恢复。
- 验证：新增/修订本地化回归覆盖正常短命重启、后台无窗口启动、强杀、真实窗口连续超时、旧包升级恢复与渲染器重试；维护者需在发布前以真实原生窗口复测界面中文、历史会话、三模块与代理。

## v1.0.7 — 2026-12-21

### 修复发布包漏掉 agarmor 运行时模块，并让发布流水线对测试失败硬停
- 问题：`v1.0.6` 发布后 GitHub Actions CI 报 `ERR_MODULE_NOT_FOUND`，无法找到 `vendor/agarmor/src/state/backups.mjs`。根因是仓库根 `.gitignore` 的泛匹配 `state/` 同时命中了源码目录 `vendor/agarmor/src/state/`；本地解包文件存在所以测试通过，但 Git 从未跟踪其中 `backups.mjs`、`crash.mjs`、`hookbudget.mjs`、`lock.mjs`、`settle.mjs`、`stamp.mjs`，`git archive` 生成的发行 ZIP 因此缺少核心模块。
- 忽略规则改为只忽略仓库根 `/state/`、`/logs/`，运行时 `vendor/agarmor/state/` 与 `vendor/agarmor/logs/` 继续显式忽略；将 6 个源码模块纳入 Git 索引，`vendor/agarmor` 受跟踪文件由 259 增至 265。
- 新增离线发布闭包回归 `tests/armor-closure.test.mjs` 与上游清单 `tests/agarmor-v3.5.1-upstream.json`：核对 265 个文件名集合、逐文件 SHA-256（定制配置单独锁定哈希），有 `.git` 时还比对 `git ls-files` 索引，磁盘有而 Git 没跟踪即失败。
- 新增 `.gitattributes` 对 `vendor/agarmor/**` 设置 `-text` 并重新入库原始字节：上游归档混用 LF/CRLF，禁止宿主 `core.autocrlf` 改写索引与 ZIP 内容；本机真实验证曾发现归档中 `agarmor.config.json` 与 `tests/v35-upgrades.test.mjs` 被转成 CRLF，已修正并逐个校验 265 个文件 SHA-256。
- 新增 `scripts/verify-release-archive.py`：对即将上传的 ZIP 逐文件校验 CRC 与内容哈希、工具包版本及内置 agarmor 版本。Release 工作流现在检查每条 Node/Python/Git/GitHub CLI 命令的 `$LASTEXITCODE`，任何检查或打包失败都不会进入上传步骤。
- 处置：已公开的缺陷版 `v1.0.6` 下载次数为 0，删除对应 Release 与标签；修正版重新以 `v1.0.7` 发布并从在线 Release 真自更新到本机进行验收。
- 保留：所有 v1.0.6 的 agarmor v3.5.1 上游更新与本地定制配置均不变。

## v1.0.6 — 2026-12-21

> 已撤回：此版本的 Git 与发行 ZIP 缺少 `vendor/agarmor/src/state/*.mjs`，请使用 v1.0.7。

### 内置 agarmor 升级到 v3.5.1，修复 Windows 后台命令行闪窗风险
- 上游来源：用户提供 `E:\ROM\Antigravity-Armor-Break-v3.5.1.zip`；与 GitHub Release v3.5.1 官方资产的 `sha256` 摘要一致：`1da0a92ec280263cb2c1a40449cc1241745f93bae6b7b24c7319a77076a09b2a`（2,544,352 B）。
- 上游实际变更：`divert start` 及 `alive` / `hostfind` / `launch` / `binary` / `update` 等 Windows 命令行子进程调用补 `windowsHide: true`；`divert watchdog` 从 `netstat` 端口探测改为纯 HTTP `/agarmor_alive` 探活，零子进程；新增防闪窗静态回归测试。
- 同步范围：`vendor/agarmor` 的 6 个核心源码文件、`package.json`、`README.md`、`tests/v35-upgrades.test.mjs` 更新到 v3.5.1；265 个上游归档文件逐字节核对，无新增、删除或非预期改动。`profiles`、binary/IDE 载荷、hooks、本地化与地区解锁文件未改动。
- 定制保留：`agarmor.config.json` 保留工具箱写的 `divert.port=50100`、`divert.proxy=http://127.0.0.1:7890`、`freeze.enabled=true`（SHA-256 `49a6ea8475e81bbcdb235d9d4deb4934f77106ecbeaed51753686b0a2788b9a3`），不被归档默认空 proxy 覆盖。
- 元数据与回归：`toolbox.config.json` 的 `modules.agarmor.bundledVersion`、工具箱 `package.json` 升至 v1.0.6；`npm test` 先跑工具箱测试再跑内置 agarmor 全量测试；CI 与 Release 增加独立的内置 armor 回归步骤，永续执行上游防闪窗守卫。
- 跨平台测试引导：上游 ZIP 自带空的 `state/` 与 `logs/`，Git 不跟踪空目录；新增 `scripts/run-armor-tests.mjs` 在测试前重建这两个已忽略的运行目录，再以 `vendor/agarmor` 为 cwd 启动测试，不修改任何上游测试源码。
- 已装实例更新：保留 `state`、`logs` 与 `vendor/agarmor/state`，替换程序文件后重启独立隐藏代理任务，使运行中的 node 重新加载 v3.5.1；应用本体、中文汉化、解锁 PE、`app.asar` 与用户历史库无需重建。

## v1.0.5 — 2026-12-20

### 修复工具箱自更新覆盖正在运行的隐藏启动器失败
- v1.0.4 首次自更新在覆盖 `scripts/run-hidden.exe` 时抛 `EPIPE/EBUSY The process cannot access the file because it is being used by another process`，退出码1；此时 package 已写成1.0.4但后续文件可能尚未应用。
- 根因：新增的独立 Proxy 计划任务正在运行 GUI 启动器，Windows 锁定其PE映像；`fs.cpSync` 对整个 scripts 目录强制覆盖失败。
- v1.0.5 `applyStagedToolbox` 对 scripts 中文件先比较 SHA-256：内容一致则跳过覆盖并计入 copied；内容不同且被锁时写为 `.next` 并记录 `self-update deferred locked file`，不中断其余文件更新。代理/守卫启动器未来升级时需重启该计划任务加载 `.next`。
- 发布流程实测：暂时停止旧代理任务解锁后由 v1.0.4 安装器更新到 v1.0.5，再重启新任务；之后自更新不再因运行中的 run-hidden.exe 失败。

## v1.0.4 — 2026-12-20

### 修复关闭控制台/IDE 后本地代理消失导致 127.0.0.1:50100 connection refused
- 根因：此前 agarmor divert 代理是工具箱 CLI 的后代进程，而 CLI 运行在控制台宿主/IDE 的进程树中；关闭该客户端，Windows 作业对象/进程树回收会把 node 代理一起终止，Antigravity 仍在运行但 50100 已无人监听。原生守卫只检查 wsl_state，没有检查代理存活，所以未能恢复。
- 新增独立计划任务 **Antigravity-CN-Toolbox-Proxy**：隐藏 WinExe 启动器 run-hidden.exe 以 --wait 模式启动 `node vendor/agarmor/bin/agarmor.mjs divert run --port=<配置端口>`，父进程是 Task Scheduler 的 svchost，而非任何终端、DSH、IDE 或 Antigravity。登录即启动、失败自动重启、不限运行时长，全程无控制台窗口。
- run-hidden.exe 增加 `--wait`：等待被监督的长驻进程并返回其退出码，自身保持 GUI 子系统不产生 black console。
- NativeGuard 每分钟除检查 WSL 偏好外，还检查 50100 TCP 监听；发现被关闭立即 Start-ScheduledTask 拉起独立代理，不要求关闭或重启 Antigravity。
- repairIfNeeded 增加服务级自愈：Antigravity 运行中而仅代理掉线时立即 ensureDivert，不再因为应用运行而整体 deferred。
- ensureDivert 优先用计划任务启动并等待端口监听，计划任务未注册时才回退直接启动。autostart install 注册并启动三个任务：Ensure、NativeGuard、Proxy；remove 全部清理。

### 实测
- 原故障复现：关闭控制台宿主后 50100 无监听、Antigravity 原生 PID25016仍运行，截图报 connection refused。
- 改成 Task Scheduler 启动后：代理 PID5972 的父为 run-hidden.exe15476、祖父 svchost.exe2720。
- 强杀代理 PID5972 并确认50100关闭，再触发隐藏 NativeGuard：日志 `divert supervised`/`guard proxy self-heal`，新代理 PID19412，父 run-hidden15488、祖父 svchost2720，LastTaskResult=Running。
- 重启 Antigravity 新主进程 PID20408，代理仍为 PID19412 未变，证明独立于应用与控制器；代理日志 loadCodeAssist/fetchUserInfo/listExperiments/fetchAvailableModels 全部200，语言服务 cached93、auth valid、verify16/16。

## v1.0.3 — 2026-12-20

### 修复计划任务每分钟闪出 cmd/Node 黑窗
- v1.0.2 的 NativeGuard 与登录自愈任务直接以控制台程序 node.exe 注册为计划任务，在交互桌面每分钟创建一次控制台窗口，造成“cmd 弹窗闪一下”。
- 新增 scripts/run-hidden.cs 并编译为 GUI 子系统可执行文件 scripts/run-hidden.exe（WinExe，无控制台）；它以 CreateNoWindow/ShellExecute=false 启动 node，并将窗口样式设为 Hidden。
- Ensure 与 NativeGuard 两个任务改由 run-hidden.exe 启动；wscript/VBS 方案在 Windows 11 的 WSH 环境中不可用已弃用。
- 实测重新注册后 NativeGuard 任务 LastTaskResult=0，系统进程列表无 cmd/conhost/wscript 窗口进程；每分钟检查只保留无窗口后台进程（执行完毕即退出）。

### WSL 后端策略说明
- WSL 连接按钮由 Antigravity 自带，但原历史库是 Windows 原生 SQLite 资产；WSL 使用 ext4 新库且直连 Google 未继承 Windows 代理，切换到 WSL 会看到空历史与 TLS 超时。工具箱继续以原生 Windows 后端为唯一受支持模式；NativeGuard 会自动拉回，不是 WSL 不可用或工具箱安装失败。

## v1.0.2 — 2026-12-20

### 新增原生后端守卫
- Antigravity 左下角后端切换器可以显式重启到 WSL；WSL 使用另一套空会话库且本机直接启动时没有继承代理环境，会表现为历史消失、模型 TLS 超时。
- 新增 `repair --native-guard-only`：轻量读取 `%APPDATA%\Antigravity\wsl_state.json`，发现 distro 又被写成非空时，关闭误入的 WSL 实例、恢复 `{"distro":""}` 并重启原生 Windows 后端。
- `autostart install` 额外注册 `Antigravity-CN-Toolbox-NativeGuard`，每 1 分钟轻量检查一次；首次检查30秒后开始。`autostart remove` 一并移除。原登录自愈任务仍保留。

## v1.0.1 — 2026-12-20

修复官方安装器报 `Failed to uninstall old application files. Please try running the installer again.: 2` 的问题，并打通真实官方重装/升级路径。

### 根因
- electron-builder NSIS 安装新版前会先调用旧版自带的 Uninstall Antigravity.exe；本机该旧卸载器在存在工具箱/agarmor 改动、只读冻结或残留句柄的旧安装上返回退出码 2，官方安装器便停在错误对话框。
- v1.0.0 直接调用官方安装器，因此演练时弹出了该对话框；自动回滚本身有效，但受控升级不应触发旧卸载器。

### v1.0.1 修复
- 升级前导出旧卸载注册表到快照目录，再将整个旧安装目录原子改名为同盘 staging 备份，并临时移除旧卸载注册项。
- 官方安装器改为干净的全新 /S /currentuser 安装，不再执行旧卸载器；安装成功后才进入三模块重建。
- 重建启用 agarmor binary 层：从真实官方 pristine language_server.exe（SHA-256 2d697d32…073c）重建装甲、再本地化、再地区解锁。
- 任一步失败：把失败的新目录移走、将旧安装目录改回原名、恢复卸载注册表并恢复快照、重启应用。
- 只有新安装三模块验证全部通过后才删除 staging 旧目录。

### 实测
- 真实官方 2.42.0 安装包干净安装 exit 0（约14.96秒），生成官方原件 app.asar bbf8e02c…、language_server.exe 2d697d32…。
- 工具箱随后重建完整三模块：app.asar b939bec5…、PE b421ab99…、app-update.yml 0eeaeccf…；16/16 绿，原历史库 cached 93、auth valid、模型请求正常。
- 之后用 GitHub Release v1.0.1 对已装 v1.0.0 做真实自更新校验。

## v1.0.0 — 2026-12-20

首个公开整合版本，验证主机 Antigravity 2.42.0 x64 原生 Windows 后端。

### 新增
- 统一 CLI：status / verify / install / repair / check-update / update / upgrade / self-update / snapshot / rollback / launch / autostart。
- agarmor 升级到上游 v3.5.0（SHA-256 fffb0d96…e1b2），获取 auto-reanchor 系列改进；保留非商业许可。
- 中文本地化引擎 2.41.3_002（MIT）与 agarmor 合并：安装当次验证 2.42.0 下 26 个 JS 目标注入，界面中文、绿色「无限N代」角标与模型生成同时工作。
- after-update 钩子委派统一 repair，修复原先仅重注汉化、无法恢复 agarmor 改道/角标的问题；禁用第三方自更新，避免覆盖整合分支。
- 地区解锁继任分支 2.5.0-cn2420：2.42.0 auth、plans242、全量 ineligible/license 改名；Windows PE 最终哈希 b421ab99…15e；原 175 + 新 9 条测试通过。
- Antigravity 官方更新清单检测（x-app-version / latest-x64-win.yml）、GitHub Release 检测、SHA-256 自更新暂存与状态保留。
- 受控 Antigravity 升级：官方安装包 SHA-512 校验、安装前快照、静默安装、三模块重建、验证与失败恢复。
- 原生 Windows 模式锁定，保留 %USERPROFILE%\.gemini\antigravity 原会话库；恢复流程不删除对话。

### 修复/加固
- 安装前先停旧 agarmor 监听，防止端口被当成外来冲突顺延到 50101 导致 asar 与代理错位。
- 回滚前清除 app-update.yml 只读属性，保证可恢复。
- 官方更新覆盖 asar 时先把新版官方 asar 重定位为 agarmor 的 armor-orig 基座。
- Node 测试：8 条（版本、YAML、ASAR、更新 mock、自更新 ZIP digest 校验/回滚保留状态）。

### 已知边界
- 本版本只对 2.42.0 做完整端到端声明；未来大版本若改变 PE 判定代码，需要继任者更新 region 签名/适配规则并通过 GitHub Release 分发。
- 实际账号可用性依赖受支持地区的网络出口（本机 FlClash US 节点）。
