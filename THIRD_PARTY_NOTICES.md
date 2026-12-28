# Third-party notices / 第三方声明

Antigravity CN Workbench（仓库目录名 antigravity-cn-toolbox）是独立整合工程：自有编排、更新检测、快照回滚与自愈代码由 gtnb233-dev 维护。仓库根 LICENSE 适用于自有代码；以下组件保留各自许可证与署名，互不改变。

## 1. Antigravity-Chinese-Localization（本地化引擎）

- 来源：https://github.com/antigravity-cn-community/Antigravity-Chinese-Localization
- 本地基线：E:\ROM\antigravity2-cn-2.41.3_002；工具箱维护包版本 2.41.3_003（以下为本项目修补）。
- 许可证：MIT（见 vendor/localization/LICENSE，Copyright (c) 2026 qqxpee）
- 位置：vendor/localization/
- 工具箱改动：
  1. scripts/ensure_localized.js 的 --after-update 分支委派给工具箱 repair，按 agarmor→本地化→地区解锁顺序恢复；
  2. scripts/self_update.js 的上游自更新地址停用，避免覆盖整合分支；统一由工具箱 GitHub Release 更新；
  3. `src/main_patches.js`：probation 改为每个语言包独立的租约，仅在真实渲染窗口存活超过 20 秒仍无健康回执时计失败，连续两次才进入 safeMode；正常退出清 pending，强制退出遗留不计，旧包熔断不继承；`src/preload_runtime.js`：健康握手支持仅根节点可用、拒绝或失败最多重试 120 次并于成功后停止。
  4. 其它本地化词典、补丁与运行时保持 2.41.3_002 上游状态。该引擎已在 2.42.0 官方原件与合并包上验证。

## 2. agarmor / 无限N代反重力破甲

- 来源：https://github.com/Minglink/Antigravity-jailbreak
- 采用版本：v3.6.0（官方 Release [v3.6.0](https://github.com/Minglink/Antigravity-jailbreak/releases/tag/v3.6.0)，资产 `Antigravity-Armor-Break-v3.6.0.zip`，2,630,840 B，SHA-256 `3fd29217b7ee5b84fee3fe322ee2b22f1e14e29a80020afa4796404ae4a576c6`）；v1.2.2 以 285 个官方文件 SHA-256 清单固定基线，前版 v3.5.4 / v3.5.1 来源与哈希保留在 git 历史及 CHANGELOG。
- 许可证：项目自带非商业许可（见 vendor/agarmor/LICENSE，根 LICENSE 同文）；不用于销售、付费课程或付费服务。
- 位置：vendor/agarmor/
- 改动：agarmor.config.json 由工具箱写入 divert.port=50100、divert.proxy=http://127.0.0.1:7890、freeze.enabled=true，v1.2.2 起默认采用完整模式（divert.mode=inject、banner.enabled=true），并支持通过 compatibility=true 切回透传兼容通道。`vendor/agarmor/src/layers/outbound.mjs` 的 `injectIntoFirstText` 修复 SSE 克隆帧缺少空行分隔（CRLF/LF），并在 `tests/banner.test.mjs` 增加两条回归。`src/layers/divert.mjs` 在保留 v3.6.0 全部上游能力（分域隔离帧、AccountShield HUD、去污染与 Issue #46 汉化保留）的同时，继续为兼容 passthrough 的模型 POST 保留直接流式分支（`tests/passthrough-stream.test.mjs`）以及按 UUID 启用的定向干净工作稿模块（`src/layers/scoped-armor.mjs`、`src/layers/scoped-rebuild.mjs`、`tests/scoped-armor.test.mjs`）。其余 280 个上游文件保持 v3.6.0 发布字节。

## 3. agy-unlock-analog / 地区解锁继任分支

- 上游参考：https://github.com/gtnb233-dev/agy-unlock-zn（2.4.13-analog）
- 继任版本：2.5.0-cn2420，维护者 gtnb233-dev
- 位置：vendor/region/（patcher.py、tests、bin/agy-unlock-2.42.0.exe）
- 说明：保留上游及 AvenCores / QNIX / confeden 等思路的署名；本项目新增 2.42.0 auth/plans242/全量改名适配、Windows PE+WSL ELF 自动发现、--all-copies、离线冻结构建与回归测试。
- 该工具的上游已停更；后续适配规则/签名随本工具箱 GitHub Release 发布。

## 4. Antigravity

Antigravity 是 Google 的产品。本工具箱与 Google 无隶属或背书关系，只维护本机安装副本的互操作性。用户账号、网络出口节点可用性由实际服务端决定。
