# Changelog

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

