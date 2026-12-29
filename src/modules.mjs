import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { ROOT, appRoot, asarPath, hostBinary, readConfig, run, runPwsh, exists, readJson, readHostVersion, asarHas, originalStoreDir, wslStatePath, proxyEnv, appendLog } from './core.mjs';

export const modulesDir = () => path.join(ROOT, 'vendor');
export const agarmorDir = () => path.join(modulesDir(), 'agarmor');
export const regionDir = () => path.join(modulesDir(), 'region');
export const regionExe = () => path.join(regionDir(), 'bin', 'agy-unlock-2.42.0.exe');
export const agarmorCli = () => path.join(agarmorDir(), 'bin', 'agarmor.mjs');

export function parseJsonLoose(text) {
  const s = String(text || '').trim();
  if (!s) return null;
  try { return JSON.parse(s); } catch {}
  const first = Math.min(...[s.indexOf('{'), s.indexOf('[')].filter(i => i >= 0));
  const last = Math.max(s.lastIndexOf('}'), s.lastIndexOf(']'));
  if (Number.isFinite(first) && last > first) { try { return JSON.parse(s.slice(first, last + 1)); } catch {} }
  return null;
}

export function tcpOpen(port, host = '127.0.0.1', timeout = 800) {
  return new Promise(resolve => {
    const s = net.connect({ port, host }); let done = false;
    const finish = v => { if (done) return; done = true; try { s.destroy(); } catch {} resolve(v); };
    s.setTimeout(timeout, () => finish(false)); s.once('connect', () => finish(true)); s.once('error', () => finish(false));
  });
}

export async function probeDivertStats(port = 50100, { host = '127.0.0.1', timeoutMs = 1500 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`http://${host}:${port}/__agarmor_stats`, { signal: ctrl.signal });
    if (!res.ok) return null;
    const data = await res.json();
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function restartDivertTask({ port = 50100 } = {}) {
  const cfg = readConfig();
  const proxyTask = cfg.autostart?.proxyTaskName || 'Antigravity-CN-Toolbox-Proxy';
  const probe = runPwsh("$t=Get-ScheduledTask -TaskName '" + proxyTask + "' -ErrorAction SilentlyContinue; if($t){'yes|'+$t.State}else{'no'}", { timeout: 12000 });
  if (!(probe.stdout || '').trim().startsWith('yes|')) return { ok: false, skipped: true, reason: 'proxy task not registered', task: proxyTask };
  runPwsh("Stop-ScheduledTask -TaskName '" + proxyTask + "' -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 800", { timeout: 12000 });
  stopDivert(port);
  await new Promise(r => setTimeout(r, 800));
  const st = runPwsh("Start-ScheduledTask -TaskName '" + proxyTask + "'; 'ok'", { timeout: 12000 });
  let up = false;
  for (let i = 0; i < 40; i++) {
    up = await tcpOpen(port);
    if (up) break;
    await new Promise(r => setTimeout(r, 250));
  }
  const stats = up ? await probeDivertStats(port) : null;
  appendLog('divert restarted', { port, task: proxyTask, up, mode: stats?.mode || null });
  return { ok: up, task: proxyTask, port, startExit: st.status, mode: stats?.mode || null, state: stats?.state || null };
}

export function agarmorStatus() {
  const r = run(process.execPath, [agarmorCli(), 'status', '--json'], { timeout: 30000, env: proxyEnv() });
  const data = parseJsonLoose(r.stdout);
  return { ok: r.ok, exitCode: r.status, data, stderr: r.stderr.trim(), command: 'agarmor status --json' };
}

export function agarmorHostProbe() {
  const r = run(process.execPath, [agarmorCli(), 'host', 'probe', '--json'], { timeout: 30000 });
  return { ok: r.ok, data: parseJsonLoose(r.stdout), stderr: r.stderr.trim() };
}

export function agarmorEnsure(apply = false, extra = []) {
  const args = [agarmorCli(), 'ensure', ...(apply ? ['--apply', '--force'] : []), ...extra];
  const r = run(process.execPath, args, { timeout: 180000, env: proxyEnv() });
  appendLog('agarmor ensure', { args: args.slice(1), status: r.status, ms: r.ms });
  return r;
}

export function agarmorInstall(apply = false, extra = []) {
  const args = [agarmorCli(), 'install', ...(apply ? ['--apply'] : []), '--force', ...extra];
  const r = run(process.execPath, args, { timeout: 180000, env: proxyEnv() });
  appendLog('agarmor install', { args: args.slice(1), status: r.status, ms: r.ms });
  return r;
}

export async function ensureDivert({ port = 50100, restartIfForeign = false } = {}) {
  const own = await tcpOpen(port);
  let ownerInfo = null;
  if (own) {
    const ps = "Get-NetTCPConnection -State Listen -LocalPort " + port + " -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty OwningProcess";
    const p = runPwsh(ps, { timeout: 15000 });
    const pid = Number((p.stdout || '').trim().split(/\s+/)[0]);
    if (pid) { const c = runPwsh("(Get-CimInstance Win32_Process -Filter 'ProcessId=" + pid + "').CommandLine", { timeout: 15000 }); ownerInfo = { pid, commandLine: (c.stdout || '').trim() }; }
    const isAgarmor = ownerInfo && /agarmor\.mjs/i.test(ownerInfo.commandLine);
    const isVendored = ownerInfo && path.resolve(ownerInfo.commandLine?.match(/(?:^|\s)"?([^"]*agarmor\.mjs)"?/)?.[1] || '').toLowerCase() === path.resolve(agarmorCli()).toLowerCase();
    if (isAgarmor && (isVendored || !restartIfForeign)) return { ok: true, already: true, owner: ownerInfo, vendored: isVendored };
    if (isAgarmor) { runPwsh("Stop-Process -Id " + pid + " -Force -ErrorAction SilentlyContinue", { timeout: 10000 }); await new Promise(r => setTimeout(r, 1200)); }
  }
  // Preferred: start the endpoint proxy under Windows Task Scheduler (parent = svchost).
  // A proxy spawned directly from this CLI is a descendant of the controlling terminal/IDE and
  // dies when that IDE closes. The supervised task is independent and logs on with the user.
  const cfg = readConfig(); const proxyTask = cfg.autostart?.proxyTaskName || 'Antigravity-CN-Toolbox-Proxy';
  const probe = runPwsh("$t=Get-ScheduledTask -TaskName '" + proxyTask + "' -ErrorAction SilentlyContinue; if($t){'yes|'+$t.State}else{'no'}", { timeout: 12000 });
  const probeText = (probe.stdout || '').trim(); const hasTask = probeText.startsWith('yes|');
  if (hasTask) {
    if (probeText.includes('|Running')) { runPwsh("Stop-ScheduledTask -TaskName '" + proxyTask + "' -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 800", { timeout: 10000 }); }
    const st = runPwsh("Start-ScheduledTask -TaskName '" + proxyTask + "'; 'ok'", { timeout: 12000 });
    let up = false; for (let i = 0; i < 50; i++) { up = await tcpOpen(port); if (up) break; await new Promise(r2 => setTimeout(r2, 300)); }
    if (up) { appendLog('divert supervised', { port, task: proxyTask, previousOwner: ownerInfo }); return { ok: true, already: false, supervised: true, task: proxyTask, previousOwner: ownerInfo, startExit: st.status, output: (st.stdout + st.stderr).trim().slice(-400) }; }
  }
  const r = run(process.execPath, [agarmorCli(), 'divert', 'start'], { timeout: 30000, env: proxyEnv() });
  for (let i = 0; i < 30; i++) { if (await tcpOpen(port)) break; await new Promise(r2 => setTimeout(r2, 300)); }
  const up = await tcpOpen(port);
  return { ok: up, already: false, supervised: false, previousOwner: ownerInfo, startExit: r.status, output: (r.stdout + r.stderr).trim().slice(-800) };
}

export function stopDivert(port = 50100) {
  const p = runPwsh("$c=Get-NetTCPConnection -State Listen -LocalPort " + port + " -ErrorAction SilentlyContinue | Select-Object -First 1; if($c){$pr=Get-CimInstance Win32_Process -Filter ('ProcessId='+$c.OwningProcess); if($pr.CommandLine -match 'agarmor\.mjs'){Stop-Process -Id $c.OwningProcess -Force; 'stopped'}else{'foreign:'+$pr.Name}}else{'not-listening'}", { timeout: 15000 });
  return (p.stdout || p.stderr || '').trim();
}

export function stopAntigravity() {
  const p = runPwsh("Get-Process -Name Antigravity,language_server -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep -Seconds 3; (Get-Process -Name Antigravity,language_server -ErrorAction SilentlyContinue | Measure-Object).Count", { timeout: 20000 });
  return { remaining: Number((p.stdout || '').trim().split(/\s+/).pop() || 0), output: p.stdout.trim() };
}

export function processRunning() {
  const p = runPwsh("(Get-Process -Name Antigravity,language_server -ErrorAction SilentlyContinue | Measure-Object).Count", { timeout: 10000 });
  return Number((p.stdout || '').trim() || 0) > 0;
}

export function isRegionBasePatched(stdout) {
  const text = String(stdout || '');
  return /\bpatched\b/i.test(text) && !/\b(?:unpatched|partial|unknown|not-found|ambiguous)\b/i.test(text);
}

export function regionStatus() {
  const exe = regionExe(), target = hostBinary();
  if (!exists(exe)) return { ok: false, error: 'region patcher executable missing', exe };
  const base = run(exe, ['status', '--path', target], { timeout: 60000 });
  const patched = isRegionBasePatched(base.stdout);
  const plans = run(exe, ['plans', '--check', '--path', target], { timeout: 60000 });
  const plansPatched = plans.status === 0 && /(?:already|уже)/i.test(plans.stdout);
  return { ok: base.status === 0 && patched && plansPatched, basePatched: patched, plansPatched, baseExit: base.status, plansExit: plans.status, stdout: base.stdout.trim().slice(-1000), plansStdout: plans.stdout.trim().slice(-300) };
}

export function regionInstall({ ifNeeded = true } = {}) {
  const args = ['unlock', 'manager', '--path', hostBinary()]; if (ifNeeded) args.push('--if-needed');
  const r = run(regionExe(), args, { timeout: 120000, env: { ...process.env, AGY_UNLOCK_NO_UPDATE: '1' } });
  appendLog('region install', { args, status: r.status, output: (r.stdout + r.stderr).trim().slice(-600), ms: r.ms });
  return r;
}

export function nativeModeStatus() {
  const state = readJson(wslStatePath(), null);
  return { state, native: Boolean(state && state.distro === ''), path: wslStatePath(), originalStoreExists: exists(originalStoreDir()), originalSummariesExists: exists(path.join(originalStoreDir(), 'conversation_summaries.db')), originalBackupExists: exists(path.join(path.dirname(originalStoreDir()), 'antigravity.backup-20261220-1327')) };
}

export function parseYml(text) {
  const out = {}; const files = []; let inFiles = false, cur = null;
  for (const line of String(text || '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    if (/^files:\s*$/.test(line)) { inFiles = true; continue; }
    if (inFiles && /^\s*-\s+/.test(line)) { cur = {}; files.push(cur); const kv = line.replace(/^\s*-\s+/, ''); const m = kv.match(/^([^:]+):\s*(.*)$/); if (m) cur[m[1].trim()] = m[2].trim(); continue; }
    if (inFiles && /^\s{2,}[^:]+:/.test(line) && cur) { const m = line.trim().match(/^([^:]+):\s*(.*)$/); if (m) cur[m[1].trim()] = m[2].trim(); continue; }
    inFiles = false; cur = null; const m = line.match(/^([^:#][^:]*):\s*(.*)$/); if (m) out[m[1].trim()] = m[2].trim();
  }
  if (files.length) out.files = files; return out;
}

export function isFullArmorHooksHealthy(layers = {}, compatibility = {}) {
  const hooks = layers.hooks || {};
  const oursCount = Array.isArray(hooks.ours) ? hooks.ours.length : Number(hooks.ours || 0);
  const rulesOk = Boolean(!layers.rules || (layers.rules.pending || 0) === 0);
  return Boolean(hooks.exists && (hooks.bom || false) === false && oursCount >= 5 && (hooks.drift || 0) === 0 && (hooks.dead || 0) === 0 && rulesOk && compatibility.verified);
}

export async function combinedStatus() {
  const cfg = readConfig(); const version = readHostVersion(); const a = agarmorStatus(); const r = regionStatus(); const n = nativeModeStatus();
  const layers = a.data?.layers || {};
  const ideEndpointOk = Boolean(layers.ide?.local && !layers.ide?.portDrift);
  const armorCfg = readJson(path.join(agarmorDir(), 'agarmor.config.json'), {});
  const port = cfg.modules.agarmor.port || 50100;
  const fl = await tcpOpen(7890), ag = await tcpOpen(port);
  const liveStats = ag ? await probeDivertStats(port) : null;
  const compatibility = agarmorCompatibility(cfg, armorCfg, layers);
  const expectedMode = compatibility.enabled ? 'passthrough' : 'inject';
  const liveMode = typeof liveStats?.mode === 'string' ? liveStats.mode : null;
  const liveModeMatched = liveMode ? liveMode === expectedMode : null;
  compatibility.liveMode = liveMode;
  compatibility.liveModeMatched = liveModeMatched;
  if (liveModeMatched === false) compatibility.verified = false;
  // In compatibility mode health means zero injected hooks, no armor-authored
  // AGENTS.md, and a passthrough proxy with no banner. In full mode, require
  // active hooks without BOM/drift/dead, clean rules layer, and inject+banner verified.
  const hooksOk = compatibility.enabled ? compatibility.injectionDisabled && compatibility.transportUnmodified && liveModeMatched !== false : isFullArmorHooksHealthy(layers, compatibility);
  // v3.5.4+ reports binary residual count; older profiles reported positive coverage.
  const armorOk = Boolean(layers.binary?.armored && (layers.binary?.residual === 0 || layers.binary?.coverage >= 0.9));
  const frozen = Boolean(layers.update?.frozen);
  const supported = Boolean(version && cmpLoose(version, cfg.supportedHost.min) >= 0 && cmpLoose(version, cfg.supportedHost.maxTested) <= 0);
  return {
    toolbox: { name: 'antigravity-cn-toolbox', version: JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version, root: ROOT },
    host: { root: appRoot(), version, supported, native: n.native, originalStore: n.originalStoreExists, originalSummaries: n.originalSummariesExists, originalBackup: n.originalBackupExists },
    modules: { agarmor: { layers, raw: a.data, exitCode: a.exitCode, compatibility }, region: r },
    services: { flclash7890: fl, agarmor50100: ag, agarmorLiveMode: liveMode, agarmorShieldState: liveStats?.state || null },
    checks: { nativeBackend: n.native, originalStore: n.originalStoreExists, agarmorEndpoint: ideEndpointOk, agarmorBadge: Boolean(layers.ide?.badged), agarmorArmor: armorOk, agarmorHooks: hooksOk, updateFrozen: frozen, regionBase: r.basePatched, regionPlans: r.plansPatched, regionUnlocked: r.ok, flclash: fl, divert: ag },
  };
}
export function agarmorCompatibility(cfg, armorCfg = {}, layers = {}) {
  const enabled = cfg?.modules?.agarmor?.compatibility === true;
  const mode = String(armorCfg?.divert?.mode || '');
  const bannerEnabled = armorCfg?.banner?.enabled !== false;
  const hooks = layers.hooks || {};
  const ruleNotes = Array.isArray(layers.rules?.notes) ? layers.rules.notes : [];
  // v3.5.4: hooks.ours is the count of active armor-* entries. hooks.drift counts
  // dormant deployed helper scripts that differ from the new upstream assets;
  // it must not fail compatibility while zero armor hooks are active. Active
  // hooks with failed liveness still set hooks.dead and fail here.
  const oursCount = Array.isArray(hooks.ours) ? hooks.ours.length : Number(hooks.ours || 0);
  const injectionDisabled = Boolean(hooks.exists && oursCount === 0 && (hooks.bom || false) === false && !(hooks.dead > 0) && (ruleNotes.includes('missing') || ruleNotes.includes('marker-missing')));
  const transportUnmodified = mode === 'passthrough' && !bannerEnabled;
  return { enabled, mode, bannerEnabled, injectionDisabled, transportUnmodified, verified: enabled ? injectionDisabled && transportUnmodified : mode === 'inject' && bannerEnabled };
}
function cmpLoose(a, b) { const aa = String(a).split('.').map(Number), bb = String(b).split('.').map(Number); const n = Math.max(aa.length, bb.length, 3); for (let i = 0; i < n; i++) { const d = (aa[i] || 0) - (bb[i] || 0); if (d) return d > 0 ? 1 : -1; } return 0; }
export function allGreen(s) { const checks = s && s.checks ? s.checks : (s || {}); return Object.values(checks).every(v => typeof v !== 'boolean' || v); }
