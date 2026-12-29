#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, readConfig, parseArgs, readHostVersion, appendLog } from '../src/core.mjs';
import { combinedStatus, allGreen, ensureDivert, restartDivertTask } from '../src/modules.mjs';
import { checkAllUpdates, checkToolboxUpdate } from '../src/updates.mjs';
import { repairAll, repairIfNeeded, createSnapshot, listSnapshots, restoreSnapshot, launchAntigravity, waitForUpdateToFinish, ensureNativeMode, ensureNativeGuard, ensureRegionBeforeLaunch } from '../src/repair.mjs';
import { runSelfUpdate, stageToolboxUpdate, applyStagedToolbox } from '../src/selfupdate.mjs';
import { upgradeAntigravity } from '../src/upgrade.mjs';
import { armorStatus, enableArmorTarget, disableArmorTarget, resetArmorTarget } from '../src/armor.mjs';

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
function humanUpdates(u) {
  const a = u.antigravity, t = u.toolbox;
  console.log('更新检测 ' + u.at + (u.offline ? '（离线缓存）' : ''));
  console.log('  Antigravity: 当前 ' + (a.current || '未检测到') + '  最新 ' + (a.latest || '未知') + '  ' + (a.updateAvailable ? '有更新' : (a.error ? '检查失败: ' + a.error : '已是最新')));
  if (a.downloadUrl) console.log('    下载: ' + a.downloadUrl);
  console.log('  工具箱:      当前 ' + t.current + '  最新 ' + (t.latest || '未知') + '  ' + (t.updateAvailable ? '有更新' : (t.error ? '未检查: ' + t.error : '已是最新')));
  if (t.htmlUrl) console.log('    发布页: ' + t.htmlUrl);
  console.log('  结论: ' + (u.anyUpdate ? '发现可用更新，运行 antigravity-toolbox update --apply' : ((t.error || a.error) ? '部分更新源暂不可用，详见上方' : '当前均为最新')));
}
function humanStatus(s) {
  console.log('Antigravity 一体化工具箱 v' + s.toolbox.version + '  ' + s.toolbox.root);
  console.log('Antigravity ' + (s.host.version || '未检测到') + '  ' + (s.host.supported ? '受支持' : '未验证的新版本') + '  后端=' + (s.host.native ? '原生 Windows（历史对话库）' : (s.host.native === false ? '非原生/未配置' : '未知')) + '  原对话库=' + (s.host.originalSummaries ? '存在' : '缺失'));
  const c = s.checks; const m = (v) => v ? 'OK' : 'FAIL';
  const compat = s.modules.agarmor.compatibility || {};
  const liveTag = s.services.agarmorLiveMode ? '(' + s.services.agarmorLiveMode + (s.services.agarmorShieldState ? '/' + s.services.agarmorShieldState : '') + ')' : '';
  console.log('  agarmor ' + m(c.agarmorEndpoint && c.agarmorBadge && c.agarmorArmor && c.agarmorHooks) + '  endpoint=' + c.agarmorEndpoint + ' badge=' + c.agarmorBadge + ' armor=' + c.agarmorArmor + ' hooks=' + c.agarmorHooks + ' updateFrozen=' + c.updateFrozen);
  console.log('  地区解锁 ' + m(c.regionUnlocked) + '  auth/rename/license=' + c.regionBase + ' plans242=' + c.regionPlans);
  console.log('  服务     FlClash:7890=' + c.flclash + '  agarmor:50100=' + c.divert + liveTag);
  const sa = armorStatus();
  const modeLabel = compat.enabled ? '普通会话=兼容流式' : '全局模式=完整装甲(inject)';
  console.log('  定向破甲 ' + (sa.enabled ? '启用中 targets=' + sa.targets.length + ' active=' + sa.active.join(',') : (sa.paused ? '已暂停 targets=' + sa.targets.length : '未启用')) + '  ' + modeLabel);
  console.log('  综合分析: ' + (allGreen(c) ? '全部通过' : '存在待处理项'));
}
function printArmor(a) {
  console.log('定向破甲: ' + (a.enabled ? '启用中' : (a.paused ? '已暂停' : '未启用')) + '  普通会话=兼容流式');
  for (const t of a.targets) console.log('  ' + t.id + (a.enabled ? ' [装甲生效]' : ' [已暂停]') + (t.note ? '  ' + t.note : ''));
  if (!a.targets.length) console.log('  （目标列表为空；所有会话都不注入）');
  console.log('  策略文件: ' + a.file);
}
async function main() {
  const argv = process.argv.slice(2); const args = parseArgs(argv); const cmd = args._[0] || 'help'; const sub = args._[1]; const flags = args.flags, opts = args.opts;
  if (cmd === 'version' || flags.version) { console.log(pkg.version); return 0; }
  if (cmd === 'help' || flags.help) {
    console.log(['antigravity-cn-toolbox v' + pkg.version, '', '用法: antigravity-toolbox <命令> [选项]', '', '  status [--json]                  双模块、后端、代理与历史库总览', '  verify [--json]                  严格验收，任何核心项失败退出码 1', '  install [--no-relaunch]          安装/重装 agarmor+地区解锁（先快照）', '  repair [--after-update] [--quiet] 修复缺失层；after-update 会等安装结束再修复', '  check-update [--offline] [--json] 检测 Antigravity 官方更新与工具箱 GitHub Release', '  update --apply [--antigravity-only|--toolbox-only] [--installer PATH]', '                                   安全更新：校验→快照→静默安装→重装双模块→验证→失败回滚', '  self-update --apply              仅更新工具箱自身（GitHub Release SHA-256 校验）', '  snapshot list|create|restore [id] 查看/创建/回滚整机资源快照', '  launch                            按原生模式启动 Antigravity', '  armor status [--json]            查看定向破甲开关与目标会话（兼容模式下生效）', '  armor enable <会话UUID>           仅对指定会话启用代理侧装甲（立即生效，无需重启）', '  armor disable [会话UUID]          暂停全部，或移除指定会话；省略 UUID 保留列表但关闭开关', '  armor reset <会话UUID>           重建该会话的隔离工作稿并轮换合成身份（不删除应用对话）', '  autostart status|install|remove  登录自愈任务（调用 repair）', '', '退出码: 0 成功/健康 · 1 需要处理 · 2 用法或致命错误'].join('\n')); return 0;
  }
  if (cmd === 'status' || cmd === 'verify') { const s = await combinedStatus(); if (flags.json) console.log(JSON.stringify(s, null, 2)); else humanStatus(s); const ok = cmd === 'verify' ? allGreen(s.checks) : true; return ok ? 0 : 1; }
  if (cmd === 'check-update' || (cmd === 'update' && flags.check)) { const u = await checkAllUpdates({ offline: Boolean(flags.offline), repo: opts.repo }); if (flags.json) console.log(JSON.stringify(u, null, 2)); else humanUpdates(u); return 0; }
  if (cmd === 'install') { const r = await repairAll({ reason: 'install', force: true, relaunch: !flags['no-relaunch'] }); if (flags.json) console.log(JSON.stringify(r, null, 2)); else { console.log(r.ok ? '[OK] 双模块已安装并通过验证，主机版本 ' + r.hostVersion : '[FAIL] 安装失败: ' + r.error + (r.rolledBack ? '（已回滚 ' + r.snapshot + '）' : '')); for (const s of r.stages || []) if (['snapshot','agarmorInstall','divert','regionUnlock','verify','complete','rollback'].includes(s.stage)) console.log('  - ' + s.stage + ': ' + (s.detail || (s.exitCode !== undefined ? 'exit ' + s.exitCode : s.id || s.ok || ''))); } return r.ok ? 0 : 1; }
  if (cmd === 'repair') {
    if (flags['native-guard-only']) { const g = await ensureNativeGuard(); if (flags.json) console.log(JSON.stringify(g)); else if (!flags.quiet && g.restoredNative) console.log('已自动从 ' + g.from + ' 恢复原生 Windows 后端，pid=' + g.pid); return g.ok ? 0 : 1; }
    if (flags['after-update']) { await waitForUpdateToFinish({ parentPid: opts['parent-pid'], timeoutMs: Number(opts['timeout-ms'] || 300000) }); }
    const r = flags['if-needed'] || opts['if-needed'] ? await repairIfNeeded({ quiet: Boolean(flags.quiet), relaunch: Boolean(flags.relaunch) }) : await repairAll({ reason: flags['after-update'] ? 'after-update-hook' : (opts.reason || 'manual-repair'), force: Boolean(flags.force), relaunch: Boolean(flags.relaunch), rollback: !flags['no-rollback'] });
    if (flags.json) console.log(JSON.stringify(r, null, 2)); else if (!flags.quiet) console.log(r.ok ? (r.noop ? '[OK] 已健康，无需修复（' + r.hostVersion + '）' : r.deferred ? '[WAIT] ' + r.reason : '[OK] 修复完成（' + r.hostVersion + '）') : '[FAIL] ' + r.error); return r.ok ? 0 : 1;
  }
  if (cmd === 'launch') {
    const n = ensureNativeMode(); const region = ensureRegionBeforeLaunch();
    if (!region.ok) { console.error('[FAIL] ' + region.error); return 1; }
    const pid = launchAntigravity(); const note = region.action === 'repaired' ? '，已自动恢复地区解锁补丁' : (region.action === 'deferred' ? '，当前进程运行中，地区补丁待下次启动前应用' : '');
    console.log('已启动 Antigravity（native=' + n.native + ', pid=' + pid + note + '）'); return 0;
  }
  if (cmd === 'armor') {
    const action = sub || 'status'; const id = args._[2] || opts.id || null;
    try {
      if (action === 'status') { const a = armorStatus(); if (flags.json) console.log(JSON.stringify(a, null, 2)); else printArmor(a); return 0; }
      if (action === 'enable') { if (!id) { console.error('用法: antigravity-toolbox armor enable <会话UUID>'); return 2; } const a = enableArmorTarget(id, undefined, opts.note || ''); if (flags.json) console.log(JSON.stringify(a, null, 2)); else { console.log('已启用定向破甲: ' + id.toLowerCase()); printArmor(a); } return 0; }
      if (action === 'disable') { const a = disableArmorTarget(id); if (flags.json) console.log(JSON.stringify(a, null, 2)); else { console.log(id ? '已移除定向破甲目标: ' + id.toLowerCase() : '已暂停全部定向破甲（目标列表保留）'); printArmor(a); } return 0; }
      if (action === 'reset') { if (!id) { console.error('用法: antigravity-toolbox armor reset <会话UUID>'); return 2; } const s = resetArmorTarget(id); if (flags.json) console.log(JSON.stringify({ reset: true, targetId: s.targetId, createdAt: s.createdAt, status: s.status, turn: s.turn }, null, 2)); else console.log('已重建隔离工作稿并轮换合成身份: ' + s.targetId + '（应用原对话与本地项目文件保持原样）'); return 0; }
      console.error('用法: antigravity-toolbox armor status | enable <会话UUID> | disable [会话UUID] | reset <会话UUID>'); return 2;
    } catch (e) { console.error('[FAIL] ' + e.message); return 1; }
  }
  if (cmd === 'snapshot' || (cmd === 'rollback')) {
    const action = cmd === 'rollback' ? 'restore' : (sub || 'list');
    if (action === 'list') { const s = listSnapshots(); if (flags.json || cmd === 'snapshot') console.log(JSON.stringify(s, null, 2)); return 0; }
    if (action === 'create') { const m = createSnapshot(opts.label || 'manual'); console.log('快照已创建: ' + m.id + ' @ ' + m.dir); return 0; }
    if (action === 'restore') { const id = cmd === 'rollback' ? (sub || 'latest') : (args._[2] || 'latest'); const r = restoreSnapshot(id); console.log('已回滚: ' + r.restored); return 0; }
  }
  if (cmd === 'self-update' || (cmd === 'update' && flags['toolbox-only'])) {
    if (!flags.apply && !flags.check && cmd === 'self-update') { const u = await checkToolboxUpdate(); console.log('工具箱当前 ' + u.current + '，最新 ' + (u.latest || '未知') + (u.updateAvailable ? '，有更新' : '，已是最新')); return 0; }
    if (!flags.apply) { const u = await checkAllUpdates({ offline: false }); if (flags.json) console.log(JSON.stringify(u, null, 2)); else humanUpdates(u); return 0; }
    const rel = await checkToolboxUpdate(); if (!rel.updateAvailable) { console.log('工具箱已是最新 ' + rel.current); return 0; }
    const staged = await stageToolboxUpdate(rel); const res = applyStagedToolbox(staged.dir, ROOT); const restarted = await restartDivertTask({ port: readConfig().modules?.agarmor?.port || 50100 }); console.log('工具箱已更新到 ' + staged.stagedVersion + '（SHA-256 ' + staged.sha256 + '，覆盖 ' + res.copied + ' 项' + (restarted.ok ? '，已热重启代理 ' + (restarted.mode || '') : '') + '）'); return 0;
  }
  if (cmd === 'update' || cmd === 'upgrade') {
    const target = cmd === 'upgrade' ? (sub || 'antigravity') : (flags['antigravity-only'] ? 'antigravity' : flags['toolbox-only'] ? 'toolbox' : 'all');
    if (flags['dry-run'] || !flags.apply) {
      const u = await checkAllUpdates(); const out = { dryRun: true, updates: u };
      if (target === 'antigravity' || target === 'all') out.antigravityPlan = await upgradeAntigravity({ dryRun: true, force: Boolean(flags.force), installer: opts.installer, targetVersion: opts.version });
      if (flags.json) console.log(JSON.stringify(out, null, 2)); else { humanUpdates(u); if (opts.installer) console.log('  已指定安装包: ' + opts.installer); console.log('  这是预演；确认后加 --apply 执行安全更新。'); } return 0;
    }
    let tb = null, ag = null;
    if (target === 'toolbox' || target === 'all') { const rel = await checkToolboxUpdate(); if (rel.updateAvailable) { const staged = await stageToolboxUpdate(rel); const res = applyStagedToolbox(staged.dir, ROOT); const restarted = await restartDivertTask({ port: readConfig().modules?.agarmor?.port || 50100 }); tb = { updated: true, to: staged.stagedVersion, sha256: staged.sha256, copied: res.copied, proxyRestarted: restarted.ok }; } else tb = { updated: false, reason: rel.error || 'up-to-date', current: rel.current, latest: rel.latest }; }
    if (target === 'antigravity' || target === 'all' || opts.installer) { ag = await upgradeAntigravity({ force: Boolean(flags.force) || Boolean(opts.installer), installer: opts.installer, targetVersion: opts.version, timeoutMs: 120000 }); }
    const out = { ok: (!tb || tb.updated || tb.reason === 'up-to-date') && (!ag || ag.ok), toolbox: tb, antigravity: ag }; if (flags.json) console.log(JSON.stringify(out, null, 2)); else { if (tb) console.log(tb.updated ? '[OK] 工具箱已更新到 ' + tb.to : '[i] 工具箱: ' + (tb.reason || '已是最新')); if (ag) console.log(ag.ok ? (ag.updated ? '[OK] Antigravity 已更新并完成双模块修复: ' + ag.from + ' → ' + ag.to : '[i] Antigravity: ' + (ag.reason || '已是最新')) : '[FAIL] Antigravity 更新失败: ' + ag.error + (ag.restored ? '（已回滚到 ' + ag.restored + '）' : '')); } return out.ok ? 0 : 1;
  }
  if (cmd === 'autostart') {
    const cfg = readConfig(); const action = sub || 'status'; const task = cfg.autostart.taskName || 'Antigravity-CN-Toolbox-Ensure'; const guardTask = cfg.autostart.guardTaskName || (task + '-NativeGuard'); const proxyTask = cfg.autostart.proxyTaskName || 'Antigravity-CN-Toolbox-Proxy';
    const cli = path.join(ROOT, 'bin', 'antigravity-toolbox.mjs'); const hidden = path.join(ROOT, 'scripts', 'run-hidden.exe');
    const spawnPS = async (script, timeout = 30000) => (await import('node:child_process')).spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script], { encoding: 'utf8', windowsHide: true, timeout });
    if (action === 'status') {
      const r = await spawnPS("foreach($n in @('" + task + "','" + guardTask + "','" + proxyTask + "')){$t=Get-ScheduledTask -TaskName $n -ErrorAction SilentlyContinue; if($t){$i=$t|Get-ScheduledTaskInfo; $act=$t.Actions|Select-Object -First 1; $n+' state='+$t.State+' lastResult='+$i.LastTaskResult+' lastRun='+$i.LastRunTime.ToString('s')+' next='+$i.NextRunTime.ToString('s')+' execute='+$act.Execute+' args='+$act.Arguments}else{$n+' not-registered'}}");
      console.log((r.stdout || '').trim()); return 0;
    }
    const esc = x => String(x).replace(/'/g, "''");
    if (action === 'install') {
      if (!fs.existsSync(hidden)) { console.error('Hidden launcher missing: ' + hidden); return 1; }
      const argsPrimary = '"' + process.execPath + '" "' + cli + '" repair --if-needed --quiet';
      const argsGuard = '"' + process.execPath + '" "' + cli + '" repair --native-guard-only --quiet';
      const agarmorCli = path.join(ROOT, 'vendor', 'agarmor', 'bin', 'agarmor.mjs'); const port = cfg.modules.agarmor.port || 50100; const argsProxy = '--wait "' + process.execPath + '" "' + agarmorCli + '" divert run --port=' + port;
      const ps = "$ErrorActionPreference='Stop'; $ws='" + esc(hidden) + "'; $u=[Environment]::GetEnvironmentVariable('USERDOMAIN')+'\\'+[Environment]::GetEnvironmentVariable('USERNAME'); $lnk=Join-Path ([Environment]::GetFolderPath('Startup')) 'agarmor-divert.lnk'; if(Test-Path $lnk){ Remove-Item -Force $lnk -ErrorAction SilentlyContinue; 'removed conflicting Startup agarmor-divert.lnk' }; $p=New-ScheduledTaskPrincipal -UserId $u -LogonType Interactive -RunLevel Limited; $a=New-ScheduledTaskAction -Execute $ws -Argument '" + esc(argsPrimary) + "' -WorkingDirectory '" + esc(ROOT) + "'; $t=New-ScheduledTaskTrigger -AtLogOn -User $u; $t.Delay='PT" + (cfg.autostart.delaySeconds || 8) + "S'; $s=New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 10) -MultipleInstances IgnoreNew; Register-ScheduledTask -TaskName '" + esc(task) + "' -Action $a -Trigger $t -Settings $s -Principal $p -Description 'Antigravity CN Toolbox hidden logon self-heal' -Force | Out-Null; 'registered ' + '" + esc(task) + "'; $ga=New-ScheduledTaskAction -Execute $ws -Argument '" + esc(argsGuard) + "' -WorkingDirectory '" + esc(ROOT) + "'; $gt=New-ScheduledTaskTrigger -Once -At ((Get-Date).AddSeconds(30)) -RepetitionInterval (New-TimeSpan -Minutes 1) -RepetitionDuration (New-TimeSpan -Days 3650); $gs=New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 2) -MultipleInstances IgnoreNew; Register-ScheduledTask -TaskName '" + esc(guardTask) + "' -Action $ga -Trigger $gt -Settings $gs -Principal $p -Description 'Antigravity CN Toolbox hidden periodic backend guard' -Force | Out-Null; 'registered ' + '" + esc(guardTask) + "'; $pa=New-ScheduledTaskAction -Execute $ws -Argument '" + esc(argsProxy) + "' -WorkingDirectory '" + esc(ROOT) + "'; $pt=New-ScheduledTaskTrigger -AtLogOn -User $u; $pt.Delay='PT4S'; $pset=New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Seconds 0) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew; Register-ScheduledTask -TaskName '" + esc(proxyTask) + "' -Action $pa -Trigger $pt -Settings $pset -Principal $p -Description 'Antigravity CN Toolbox persistent hidden local endpoint proxy (independent of any terminal or IDE)' -Force | Out-Null; 'registered ' + '" + esc(proxyTask) + "'; Start-ScheduledTask -TaskName '" + esc(proxyTask) + "' -ErrorAction SilentlyContinue; 'supervisor-started'";
      const r = await spawnPS(ps); console.log((r.stdout || '').trim()); if (r.status !== 0) console.error((r.stderr || '').trim()); return r.status || 0;
    }
    if (action === 'remove') {
      const r = await spawnPS("Unregister-ScheduledTask -TaskName '" + esc(task) + "' -Confirm:$false -ErrorAction SilentlyContinue; Unregister-ScheduledTask -TaskName '" + esc(guardTask) + "' -Confirm:$false -ErrorAction SilentlyContinue; Unregister-ScheduledTask -TaskName '" + esc(proxyTask) + "' -Confirm:$false -ErrorAction SilentlyContinue; 'removed'"); console.log((r.stdout || '').trim()); return 0;
    }
  }
  console.error('未知命令: ' + cmd + '。运行 antigravity-toolbox help 查看用法。'); return 2;
}
main().then(code => { process.exitCode = code || 0; }).catch(e => { console.error('[FATAL] ' + (e?.stack || e)); process.exitCode = 1; });
