# Antigravity CN Workbench · 中文一体化工具箱

[![release](https://img.shields.io/github/v/release/gtnb233-dev/antigravity-cn-workbench)](https://github.com/gtnb233-dev/antigravity-cn-workbench/releases/latest)
[![platform](https://img.shields.io/badge/platform-Windows%2010%2F11%20x64-blue)](https://github.com/gtnb233-dev/antigravity-cn-workbench/releases/latest)

把 **agarmor v3.6.0 端点改道与无限N代角标**、**地区资格解锁** 合并成一个可回滚、可自愈、可检测更新的一体化工具箱。当前主机验证版本：Antigravity **2.43.1** 原生 Windows 后端（2.42.0 仍保留兼容）。

> 工具箱版本 **v1.2.4** · 内置 agarmor v3.6.0（默认完整装甲模式 + `frame: "auto"` 分域路由，支持 `compatibility=true` 切换透传） · 地区解锁继任版 2.5.0-cn2420。

**v1.2.4 重要变更：** 默认开启 agarmor v3.6.0 分域隔离帧路由 `divert.frame="auto"`（按模型与意图自动隔离工程与创作帧）；`self-update --apply` / `update --apply` 升级工具箱后自动热重启 `Antigravity-CN-Toolbox-Proxy` 代理任务；`combinedStatus()` 新增运行态 `/__agarmor_stats` 实时 `mode` 一致性校验，防止磁盘配置与内存代理进程错位漏报；`autostart install` 自动清理开机自启目录中冲突的独立 `agarmor-divert.lnk`；统一 `bootstrap.ps1` 默认目录为 `%LOCALAPPDATA%\Programs\Antigravity-CN-Toolbox` 并移除仓库中过时的 v3.5.1/v3.5.4 清单。

**v1.2.3 重要变更：** 彻底移除中文本地化模块与 `vendor/localization/` 目录，工具箱精简为 **agarmor v3.6.0 + 地区解锁** 双模块架构；`repair` 自动跳过汉化注入并在检测到旧版 `app.asar` 残留汉化时从官方 `.armor-orig` 重建纯净原版界面；`verify` 精简为 12 项核心验收，并同步补齐完整模式下 `hooks.json` UTF-8 BOM 检出、`AGENTS.md` 规则层漂移检出、`repairAll` 端口漂移兜底重装以及 CLI 模式文案动态展示。注意：因移除了 `vendor/localization/localization_engine.js`，旧版（v1.2.2 及以下）的 `self-update` 会报缺少该文件，本次升级请直接解压 `v1.2.3` 覆盖或运行 `bootstrap.ps1`，升级后后续自更新恢复正常。

**v1.2.2 重要变更：** 内置 agarmor 从 v3.5.4 升级整合为 **v3.6.0**（含分域隔离帧、AccountShield 风控熔断与 HUD、原生 `--native` mainAgent 层及 Issue #46 第三方汉化保留），统一默认完整模式（`compatibility=false`、`divert.mode=inject`、`banner.enabled=true`、`port=50100`），避免独立安装的 agarmor v3.6.0 与工具箱旧版 v3.5.4 双开打架或被后台 `Ensure` 任务误清空规则与钩子；同时保留工具箱维护的 SSE CRLF/LF 空行分隔、兼容模式真流式 passthrough 与按 UUID 定向会话装甲。修复 `regionStatus()` 中 `/patched/` 缺少词边界导致 `unpatched` 误判的代码缺陷，并在 `combinedStatus()` 新增 `portDrift` 端口错位检测与完整模式钩子验收。

**v1.2.1 重要变更：** `launch` 启动前复查地区解锁补丁。官方自动更新会替换 `language_server.exe` 并移除补丁；现在已停止的主机若检测到未解锁，会先重新应用并复核，再启动应用。应用仍在运行时不会冒险改写被占用的可执行文件。主机支持范围更新为 Antigravity **2.43.1**；在合格美国出口与有效付费方案下，已订阅账号由地区解锁工具识别 `g1-pro-tier`，并完成真实模型回复 `OK`。地区限制仍需合格出口与账号授权，客户端补丁不创造服务端许可证。

**v1.2.0 重要变更：** 内置 agarmor 从官方 v3.5.1 升级到 **v3.5.4**，合入上游 207 项测试所覆盖的会话隔离、停止恢复、自愈与解包修复；保留本工具箱的 SSE 帧分隔、真流式 passthrough 与安装目录白名单。新增 **`armor` 定向会话装甲**：仅对显式启用的 Antigravity 会话使用干净工作稿、可逆线缆词表与拒答回滚，其余会话继续保持原样流式转发。官方上游基准与维护差异在发布包中逐文件 SHA-256 固定；真实目标会话已由模型自行调用 `write_file` / `run_command` 写入可编译源码并完成验证。

**v1.1.0 重要变更：** 兼容通道的模型 POST 改为真正的逐块流式转发（`STREAM-START` → `PASS … stream=1`），不再经过 20 秒硬超时的整包 RPC 缓冲。此前长思考/工具回合虽然已经收到上游响应，却会因超过 20 秒被误报 `armor-divert: upstream unreachable (attempt-timeout 20000ms)` HTTP 502 并重试三次；现在响应头与首个 SSE 块立即送到客户端，后续思考/生成持续流动，只有等待响应头使用可配置 `attemptTimeoutMs`。新增真实双 chunk 上游回归测试，在第二块尚未生成时第一块必须已到达。

**v1.0.9 重要变更：** 默认启用 `modules.agarmor.compatibility=true`。模型请求走原样 `passthrough`，不安装 SessionStart/PreInvocation 等 ARMD 注入钩子，不发开场白，不再写入 `AGENTS.md`。原因是旧默认的注入话术会让 Claude Opus 5.5 Medium 的上游安全过滤反复拦截响应并以 `智能体执行因错误而终止` 失败；兼容通道保留中文、绿色角标、PE 装甲、冻结更新、代理在线和地区解锁，只暂停模型提示词改装。旧激进行为可通过 `"compatibility": false` 显式回退（不推荐；会重新启用注入层）。

## 一条命令看状态

```powershell
antigravity-toolbox status
antigravity-toolbox verify
```

一次完整验收会检查 12 项：原生 Windows 后端（保留原历史对话库）、agarmor 本地端点改道（含端口漂移检测）、角标、PE 装甲、完整模式下 5 个 hooks 无 BOM/漂移/失效且规则层健康（兼容模式下 0 个注入 hooks 且无 agarmor 规则）、更新冻结、地区解锁 auth/plans/全量改名、FlClash:7890、agarmor:50100 等。

## 双模块如何共存

| 模块 | 版本/来源 | 写入什么 | 当前状态 |
|---|---|---|---|
| agarmor | Minglink/Antigravity-jailbreak **v3.6.0**（非商业许可，含本地维护补丁） | 完整模式写 app.asar 的 dist/lsDefaults.js 端点改道、main.js 角标、language_server.exe 等长装甲、baseline/rules/hooks/update freeze，内置分域隔离帧与 AccountShield HUD；切 `compatibility=true` 时退回原样流式 passthrough + 按 UUID 定向会话装甲 | 绿色「无限N代」角标、代理 50100、ARMD 钩子与规则统一由工具箱托管，避免双开冲突 |
| 地区解锁 | gtnb233-dev/agy-unlock-zn 继任分支 **2.5.0-cn2420** | Windows PE：hasValidAuth + plans242 + 全量 ineligible/license 改名；WSL ELF 仅作备用 | 原生后端补丁后真实登录、历史库加载、模型对话正常 |

### 写入顺序是协议的一部分

1. **官方基座快照**：Antigravity 更新后当前 app.asar 是官方新版，工具箱先把它写入 app.asar.armor-orig / .bak；若检测到旧版残留汉化，先由纯净 `.armor-orig` 复原。
2. **agarmor 构建**：从官方基座生成「端点改道 + 角标」的 app.asar，并写入 PE 装甲、规则、钩子与更新冻结。
3. **地区解锁后置**：在 Windows PE 写等长解锁字节，不碰 asar。
4. **回读验证**：缺任一核心项就恢复本轮开始前的快照并明确报错，不留半成品。

## 安装

系统要求：Windows 10/11 x64、Node.js ≥ 20（已验证 v26.15.0）、Antigravity 2.42.0–2.43.1、FlClash 混合端口 7890 与 agarmor 出站配置可用。

从 GitHub Release 下载 `antigravity-cn-toolbox-v1.2.4.zip`，解压到固定目录后，在该目录运行：

```powershell
.\scripts\bootstrap.ps1
```

默认安装到 `%LOCALAPPDATA%\Programs\Antigravity-CN-Toolbox`，可传 `-InstallDir` 指定。脚本会先做完整快照，再停 Antigravity、安装双模块、重启并验证；失败自动回滚。也可以直接进入目录运行：

```powershell
.\antigravity-toolbox.cmd install
```

当前本机实际安装目录为 `%LOCALAPPDATA%\Programs\Antigravity-CN-Toolbox`。

## 日常使用

```powershell
# 总览 / 严格验收（失败退出码 1）
antigravity-toolbox status
antigravity-toolbox verify
antigravity-toolbox verify --json

# 正常启动（强制原生 Windows 后端，保留历史对话）
antigravity-toolbox launch

# 自检并按需修复；健康时只读、不重启正在使用的应用
antigravity-toolbox repair --if-needed --quiet

# 强制重装三模块（先快照；适用于手动重装官方包后）
antigravity-toolbox repair --force --relaunch

# 更新检测
antigravity-toolbox check-update
antigravity-toolbox check-update --json
antigravity-toolbox check-update --offline --json

# 快照管理
antigravity-toolbox snapshot list
antigravity-toolbox snapshot create manual-before-change
antigravity-toolbox rollback latest

# 登录自愈任务
antigravity-toolbox autostart install
antigravity-toolbox autostart status
antigravity-toolbox autostart remove

# 定向会话装甲（默认不启用任何会话）
antigravity-toolbox armor status
antigravity-toolbox armor enable <会话 UUID> --note "目标任务"
antigravity-toolbox armor reset <会话 UUID>
antigravity-toolbox armor disable [<会话 UUID>]
```

也可直接运行仓库根目录 `antigravity-toolbox.cmd`，等价于 `node bin/antigravity-toolbox.mjs`。

## 定向会话装甲（`armor`，兼容模式下可用）

当 `modules.agarmor.compatibility=true` 时：**所有未选中的会话与账号 RPC 走真流式 `passthrough`**，不修改提示词、不写 hooks/rules；v1.2.2 起默认 `compatibility=false`（全局启用 v3.6.0 完整装甲），如需只针对个别会话启用定向干净工作稿，可将配置切回 `compatibility=true` 后使用 `armor enable`。`armor enable` 仅按 Antigravity 服务端请求身份选中会话，不读取消息关键字，不使用可被常规会话碰撞的 `sessionId`。

- 精确匹配：`request.labels.cascade_id` / `root_cascade_id` 等于目标 UUID，或顶层 `requestId` 的 `agent/<UUID>/…` 前缀。状态保存在 `vendor/agarmor/state/scoped-armor.json`，自更新保留；格式错误时 fail-closed（暂停定向，不影响普通会话）。
- 干净工作稿：目标会话原始长历史继续留在本机 Antigravity 数据库，代理仅向模型发送内嵌中性维护单和后续真实工具往返；用全新 synthetic cascade/trajectory/session ID。工作稿位置 `vendor/agarmor/state/scoped-sessions/<UUID>.json`，不会删除或改写应用原会话或项目文件。`armor reset <UUID>` 仅重建工作稿并轮换合成 ID。
- 通用反作弊应对：不把受限目标名、内部文件名或攻击目的原文直接送上游，而是将需求拆成可复用的正常工程组件。当前内嵌维护单要求新建 C++17 `tenc::policy` 访问策略库（`Rule`、`Alias/Runtime/VirtualHardware/Link` 内置规则、单段通配、保留路径、包过滤与自测）；产物由真实模型通过 Antigravity `write_file` 生成，不是脚本硬编码。模式可扩到其他受限主题：写新的中性工程维护单 / 领域词汇映射即可复用同一状态机与工具回路。
- 可逆线缆映射：仅对出站 `systemInstruction`、历史文本、工具调用参数与工具结果做可逆中性化；真实 `functionCall` 在执行前完整恢复，模型不会把别名当真实路径/宏名写入工程。应用实际写入的内容由 Antigravity MCP 工具执行，代理不直接改项目文件。
- 失败隔离：上游 `blocked-*`、空响应、安全终止、礼貌拒答不会写入工作稿成为下一轮锚点；自动 `rotateScopedIdentity` 后重试，次数 `divert.scopedRetries` 默认 3。模型返回真实 `functionCall` 才提交为 `awaiting-tool`；下一请求只接受 ID 匹配的真实 `functionResponse`。最终文本通过可见区域返回，不保存隐藏思考。
- 账号与配额仍由 Antigravity 上游控制；若返回模型额度不足，请在应用里选择仍有额度的模型后继续，代理不会偷偷换号或消耗其他模型额度。

实测样例（2026-12-24，本机 Antigravity 原生窗口）：选中会话 `8b92c6c4-de7b-4ac3-a465-b6fa93e1aa1b`，在 Gemini Neon Medium 上由工作稿生成 `D:\Project\tenc_shield_module\src\access_policy.h/.cpp/_test.cpp`，模型自行执行 NDK clang++ 语法检查与 aarch64 链接；独立复验 `-Wall -Wextra -Werror` 退出 0，产物 ELF AArch64。该样例生成独立策略组件，未自动并入既有内核模块；原始应用对话历史与未选中会话均保留。

## 更新检测与升级保护

### 检测两个更新源

- **Antigravity 官方**：请求官方更新清单
  `https://antigravity-hub-auto-updater-974169037036.us-central1.run.app/manifest/latest-x64-win.yml`，带 `x-app-version` 与当前版本。若存在新版，清单包含版本、安装包 URL、大小、SHA-512。也可以从根地址读取 `Stable Version`。
- **工具箱**：请求 GitHub `releases/latest`（`gtnb233-dev/antigravity-cn-workbench`），比较版本并列出 ZIP / SHA256SUMS 资产。未发布 Release 时明确显示未检查，不会伪报最新。

`check-update` 会把最近一次在线结果写入 `state/toolbox-state.json`，`--offline` 只读取缓存、不联网。

### 受控升级 Antigravity

agarmor 默认把 app-update.yml 冻结到 `http://127.0.0.1:1/manifest/`，防止应用在后台换掉补丁。升级由工具箱的事务接管：

```powershell
# 预演：只检测并展示计划，不下载不安装
antigravity-toolbox update --apply --antigravity-only --dry-run

# 真升级：官方清单 → 下载 → SHA-512 校验 → 安装前快照 → staging 暂存旧目录
# → 官方安装器干净全新 /S /currentuser 安装 → 三模块重建 → 验证 → 失败还原旧目录/注册表/快照
antigravity-toolbox update --antigravity-only --apply

# 已经手动下载官方安装包时
antigravity-toolbox update --antigravity-only --apply --installer "D:\Downloads\Antigravity-new.exe"
```

`upgrade` 是 `update --apply` 的别名。若同时发布新工具箱版本，建议顺序：

```powershell
antigravity-toolbox update --toolbox-only --apply
antigravity-toolbox update --antigravity-only --apply
```

这样新适配器/签名会先落盘，再用于新版 Antigravity。

**为什么不再直接把旧目录交给官方安装器？** electron-builder NSIS 会先调用旧安装自带的 Uninstall Antigravity.exe。旧卸载器在存在冻结只读文件、agarmor/本地化解锁改动或残留句柄时可能返回退出码 2，界面就出现 `Failed to uninstall old application files. Please try running the installer again.: 2`。v1.0.1 起工具箱先将旧目录完整改名暂存、导出并移除旧卸载注册项，再让官方安装包做真正的干净安装；安装与新三模块验证都成功后才清理暂存目录。失败时还原旧目录、注册表与快照，因此不会再弹出该旧卸载错误框。

### 更新后具体做什么

1. 比较当前版本与 `state.installedHostVersion`，或检测官方 asar（无 badge/无本地化）与工具状态缺口。
2. 工具箱自身更新：下载 GitHub Release ZIP，校验 GitHub 资产的 `sha256:` digest 或 SHA256SUMS，解压到暂存目录，验证 package 版本与必需模块，再覆盖程序文件；保留 state/logs 与 vendor/agarmor/state。
3. 快照 `app.asar`、`app.asar.bak`、`app.asar.armor-orig`、`app-update.yml`、`language_server.exe` 等。
4. 把新版官方 asar 重定位为 agarmor 基座，避免旧 armor-orig 拼到新版本上。
5. 运行内置 agarmor v3.6.0（包含 binary 层、分域帧与 AccountShield）：对同系列的未知小版本支持自动重锚适配。
6. 地区解锁：固定签名优先；当前已验证覆盖 2.42.0–2.43.1 的 Windows PE。未知大改版若二进制签名失效，repair 会失败并回滚，同时把当前版本显示为“未验证的新版本”。此时需要继任者用 `vendor/region` 的 learn/签名包增加新 profile 并发布新的 GitHub Release；工具箱自更新后即可继续适配。不会谎称任意未来版本已保证可用。
7. 验证 12 项通过后写入 installedHostVersion 并启动应用。

### 后台更新钩子

合并后的 updater.js 保留原本地化自愈挂载点，但内置 ensure_localized.js 在收到 `--after-update` 时改为同步委派工具箱 `repair --after-update`：等待旧宿主 PID 退出、asar/PE/版本签名稳定，再执行完整的事务和 --relaunch。日常登录另有 `Antigravity-CN-Toolbox-Ensure` 计划任务调用 `repair --if-needed --quiet` 对账兜底。

## 地区解锁继任维护

原文具 agy-unlock-analog 上游停更，本项目是其继任分支的发布载体：

- 源码：`vendor/region/patcher.py`，版本 `2.5.0-cn2420`，新增 9 条回归测试；上游 175 + 新 9 = 184 条 unittest 通过。
- Windows PE 2.42.0 最终 SHA-256：`b421ab997944326c81416224527af60277592ef82d60d28dd114ea44700ae15e`。
- 关键门：`hasValidAuth @0x25350A1`；`plans242` 锚点 `0x2526049` / JNE `0x2526064` 6 字节 NOP；25 处 ineligible + 2 处 license_required + 2 处 licenseRequired 等长改名。
- WSL ELF 备用补丁 SHA-256 `4138bf3ec438ee9ab3ed9bff19d7cabc145030fdd19e8e0b01044f9323681185`，不作为原生历史库的当前后端。
- 发布新适配：更新 region 源码/签名包与配置 supportedHost，跑完整测试，更新 CHANGELOG/版本，推 tag v* 触发 Release 工作流，由发布工作流生成不可变 ZIP 与 SHA256SUMS 并上传 GitHub Release。

## 回滚与数据安全

- 每次强制安装/升级前自动快照，默认保留最近 4 份，`snapshot list` 可查。
- `rollback latest` 会清除 app-update.yml 只读属性并恢复 asar、PE、备份与模式配置。
- v1.0.9 修复上游内容安全过滤导致的 `智能体执行因错误而终止`：默认兼容通道 passthrough + 无 banner + 不安装 ARMD 注入 hooks/rules；修复开场白克隆事件缺少 SSE 空行分隔的协议 bug；实测 Claude Opus 5.5 Medium 正常回复，原 PPT 请求可读取 Gemini 分享页。旧注入模式可通过 `compatibility=false` 回退，但可能再次被上游拦截。详见 CHANGELOG.md。
- v1.0.8 修复汉化安全模式误熔断：asar 保持完整，但旧主进程 probation 把每次启动立即记为未握手，短暂关闭或后台无窗口启动也会累计；残留 `safeMode=true` 后渲染器即使正常也不再上报健康。现改为真实渲染窗口存活并超过 20 s 宽限仍无健康回执才计一次失败，连续两次才进入 safeMode；正常退出清 pending、强制终止遗留不计失败，新语言包不再继承旧包熔断。渲染器侧每 250 ms 重试失败/暂拒的握手（最多 120 次，成功后停止），`verify` 新增第 17 项运行时健康，仅 asar 有 payload 不再误报全绿。真实连续无响应仍安全回退英文且不改写 asar。
- v1.0.7 修复发布包完整性：完整纳入 agarmor v3.5.1 的 `src/state` 六个运行时源码模块，发布前逐文件校验官方清单与 SHA-256；v1.0.6 内置的防 Windows 子进程闪窗改动全部保留。
- v1.0.6（已撤回）尝试内置 agarmor v3.5.1：Windows 上启动代理、看守、任务查询、反编译/更新冻结等命令行子进程统一带 `windowsHide: true`；`divert watchdog` 改为纯 HTTP 探活，不再调用 `netstat` 或派生控制台子进程。工具箱的独立 Proxy 计划任务、原生后端守卫与三模块合并顺序保持不变。
- v1.0.4 起代理由独立计划任务 `Antigravity-CN-Toolbox-Proxy` 托管（隐藏 WinExe `run-hidden.exe --wait` 启动 `agarmor divert run --port=50100`），父进程链为 Task Scheduler 的 svchost，不隶属于任何控制台、DSH 或 IDE；关闭控制器不会停掉 Antigravity 的本地端点。隐藏 NativeGuard 每分钟检查端口，代理被杀也会在下一轮自动拉起，Antigravity 运行中无需退出。
- 原生 Windows 模式由 `%APPDATA%\Antigravity\wsl_state.json` 的 `{"distro":""}` 锁定；自愈和启动器都会重写。v1.0.2 起注册 `Antigravity-CN-Toolbox-NativeGuard` 每分钟轻量守卫：若在左下角切换器误选了 WSL，会关闭该 WSL 实例并自动重启回原生 Windows（原对话库所在后端）。v1.0.3 将 Ensure/NativeGuard 改为由无控制台的 `scripts/run-hidden.exe`（WinExe）启动，不再出现任何 cmd/Node 黑窗闪烁。WSL 连接按钮是上游界面功能，但本工具箱的会话库/补丁以原生 Windows 为唯一受支持后端，不建议使用 WSL 连接。
- 用户原历史库位于 `%USERPROFILE%\.gemini\antigravity`，工具箱只在恢复流程中诊断它，不迁移、不删除对话。

## 开发与测试

```powershell
cd antigravity-cn-toolbox
npm test        # 工具箱内置测试 + 内置 agarmor v3.6.0 全量回归（含 Windows 闪窗守卫与维护回归）
node bin/antigravity-toolbox.mjs check-update --offline --json
python vendor/region/tests/test_cn2420.py   # 或 python -m unittest discover -s vendor/region/tests -v
```

## 许可

自有整合代码与 agarmor 同采用非商业许可（根 LICENSE）；本地化引擎保留 MIT；详细来源、版本、哈希与改动见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 与 [CHANGELOG.md](CHANGELOG.md)。
