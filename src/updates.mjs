import fs from 'node:fs';
import path from 'node:path';
import { ROOT, readConfig, readHostVersion, run, parseArgs, cmpVersion, normalizeVersion, loadState, saveState, appendLog } from './core.mjs';
import { parseYml, tcpOpen } from './modules.mjs';

const pkg = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

export async function httpGetText(url, { timeoutMs = 12000, headers = {}, proxy, allowHttpError = false } = {}) {
  // Loopback (unit-test mock or local mirror) uses async fetch so an in-process HTTP server is not blocked by curl's spawnSync.
  if (/^https?:\/\/(127\.0\.0\.1|localhost)(?::|\/)/i.test(url)) {
    const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try { const res = await fetch(url, { headers: { 'User-Agent': 'antigravity-cn-toolbox/1.0', ...headers }, signal: ctrl.signal }); const body = await res.text(); if (res.ok || allowHttpError) return { ok: res.ok, status: res.status, body, url }; return { ok: false, status: res.status, body, url, error: 'HTTP ' + res.status }; } catch (e) { return { ok: false, status: 0, body: '', url, error: String(e.message || e) }; } finally { clearTimeout(timer); }
  }
  const args = ['-sS', '-L', '--max-time', String(Math.ceil(timeoutMs / 1000)), '-A', 'antigravity-cn-toolbox/1.0', '-w', '\n__HTTP_STATUS__:%{http_code}'];
  for (const [k, v] of Object.entries(headers)) args.push('-H', k + ': ' + v);
  let proxyUrl = proxy;
  if (proxyUrl === undefined) { const cfg = readConfig(); const upstream = String(cfg.modules?.agarmor?.proxy || '').match(/^http:\/\/([^:/]+):(\d+)/); if (upstream && await tcpOpen(Number(upstream[2]), upstream[1], 350)) proxyUrl = 'http://' + upstream[1] + ':' + upstream[2]; }
  if (proxyUrl) args.push('-x', proxyUrl);
  args.push(url);
  const r = run('curl.exe', args, { timeout: timeoutMs + 4000 });
  const raw = r.stdout || ''; const m = raw.match(/\n__HTTP_STATUS__(?::(\d+))?\s*$/); const status = m ? Number(m[1]) : 0; const body = m ? raw.slice(0, m.index) : raw;
  if (status >= 200 && status < 300) return { ok: true, status, body, url };
  if (allowHttpError) return { ok: false, status, body, url, error: r.stderr || 'HTTP ' + status };
  return { ok: false, status, body, url, error: r.stderr || r.error || ('HTTP ' + status) };
}

export async function checkAntigravityUpdate(cfg = readConfig(), opts = {}) {
  const current = opts.current || readHostVersion(); const url = cfg.updates.antigravityManifest; const timeoutMs = opts.timeoutMs || cfg.updates.checkTimeoutMs || 12000;
  const res = await httpGetText(url, { timeoutMs, headers: { 'x-app-version': current || '0.0.0' }, proxy: opts.proxy });
  if (!res.ok) return { module: 'antigravity', current, latest: null, updateAvailable: false, error: res.error || ('HTTP ' + res.status), source: url };
  const y = parseYml(res.body); const latest = normalizeVersion(y.version); const available = Boolean(latest && (!current || cmpVersion(latest, current) > 0)); const file = Array.isArray(y.files) && y.files[0] ? y.files[0] : null;
  return { module: 'antigravity', current, latest, updateAvailable: available, source: url, channel: cfg.updates.antigravityChannel, downloadUrl: file?.url || null, sha512: file?.sha512 || null, size: file?.size ? Number(file.size) : null, manifest: y };
}

export async function checkToolboxUpdate(cfg = readConfig(), opts = {}) {
  const local = pkg().version; const repo = opts.repo || cfg.updates.repository; const timeoutMs = opts.timeoutMs || cfg.updates.checkTimeoutMs || 12000;
  if (!repo || !repo.includes('/')) return { module: 'toolbox', current: local, latest: null, updateAvailable: false, error: 'repository not configured', source: null };
  const url = 'https://api.github.com/repos/' + repo + '/releases/latest';
  const res = await httpGetText(url, { timeoutMs, headers: { Accept: 'application/vnd.github+json' }, proxy: opts.proxy });
  if (!res.ok) return { module: 'toolbox', current: local, latest: null, updateAvailable: false, error: res.status === 404 ? 'no published release yet' : (res.error || ('HTTP ' + res.status)), source: url, repository: repo };
  let rel; try { rel = JSON.parse(res.body); } catch { return { module: 'toolbox', current: local, latest: null, updateAvailable: false, error: 'invalid GitHub release JSON', source: url, repository: repo }; }
  const latest = normalizeVersion(rel.tag_name); const assets = (rel.assets || []).map(a => ({ name: a.name, url: a.browser_download_url, size: a.size, digest: a.digest || null }));
  const archive = assets.find(a => /^antigravity-cn-toolbox-v.*\.zip$/i.test(a.name)) || assets.find(a => /\.zip$/i.test(a.name)) || null;
  const sums = assets.find(a => /SHA256SUMS/i.test(a.name)) || null;
  return { module: 'toolbox', current: local, latest, updateAvailable: Boolean(latest && cmpVersion(latest, local) > 0), source: url, repository: repo, tag: rel.tag_name, htmlUrl: rel.html_url, publishedAt: rel.published_at, notes: rel.body || '', archive, checksums: sums, assets };
}

export async function checkAllUpdates(opts = {}) {
  const cfg = readConfig(); const offline = Boolean(opts.offline || process.env.ANTIGRAVITY_TOOLBOX_OFFLINE === '1');
  let result;
  if (offline) {
    const currentA = readHostVersion(), localT = pkg().version, cached = loadState().lastUpdateCheck || null;
    result = { at: new Date().toISOString(), offline: true, antigravity: cached?.antigravity || { module: 'antigravity', current: currentA, latest: null, updateAvailable: false, error: 'offline; no cached check' }, toolbox: cached?.toolbox || { module: 'toolbox', current: localT, latest: null, updateAvailable: false, error: 'offline; no cached check' }, cached };
  } else {
    const [antigravity, toolbox] = await Promise.all([checkAntigravityUpdate(cfg, opts), checkToolboxUpdate(cfg, opts)]);
    result = { at: new Date().toISOString(), offline: false, antigravity, toolbox };
    const st = loadState(); st.lastUpdateCheck = result; saveState(st); appendLog('check-update', { ag: antigravity.latest, tb: toolbox.latest, errors: [antigravity.error, toolbox.error].filter(Boolean) });
  }
  result.anyUpdate = Boolean(result.antigravity.updateAvailable || result.toolbox.updateAvailable); result.checkedAt = result.at;
  return result;
}
