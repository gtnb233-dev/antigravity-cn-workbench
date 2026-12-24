import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CONFIG_PATH = path.join(ROOT, 'toolbox.config.json');
export const STATE_DIR = process.env.ANTIGRAVITY_TOOLBOX_STATE || path.join(ROOT, 'state');
export const LOG_DIR = process.env.ANTIGRAVITY_TOOLBOX_LOGS || path.join(ROOT, 'logs');
export const STATE_FILE = path.join(STATE_DIR, 'toolbox-state.json');
export const LOG_FILE = path.join(LOG_DIR, 'toolbox.log');
export const IS_WIN = process.platform === 'win32';

export function readConfig() { return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8').replace(/^\uFEFF/, '')); }
export function appRoot() {
  return process.env.ANTIGRAVITY_TOOLBOX_APP_ROOT || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Programs', 'Antigravity');
}
export function resourcesDir() { return path.join(appRoot(), 'resources'); }
export function asarPath() { return path.join(resourcesDir(), 'app.asar'); }
export function hostBinary() { return path.join(resourcesDir(), 'bin', 'language_server.exe'); }
export function updateYml() { return path.join(resourcesDir(), 'app-update.yml'); }
export function antigravityExe() { return path.join(appRoot(), 'Antigravity.exe'); }
export function userDataDir() { return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Antigravity'); }
export function wslStatePath() { return path.join(userDataDir(), 'wsl_state.json'); }
export function originalStoreDir() { return path.join(os.homedir(), '.gemini', 'antigravity'); }
export function ensureDir(p) { fs.mkdirSync(p, { recursive: true }); return p; }
export function exists(p) { try { return fs.existsSync(p); } catch { return false; } }
export function readJson(p, fallback = null) { try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); } catch { return fallback; } }
export function writeJson(p, value, pretty = true) {
  ensureDir(path.dirname(p));
  const tmp = p + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(value, null, pretty ? 2 : 0) + '\n', 'utf8');
  fs.renameSync(tmp, p);
  return value;
}
export function sha256File(p) {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(p, 'r');
  try { const b = Buffer.allocUnsafe(4 * 1024 * 1024); for (;;) { const n = fs.readSync(fd, b, 0, b.length, null); if (!n) break; h.update(b.subarray(0, n)); } } finally { fs.closeSync(fd); }
  return h.digest('hex');
}
export function sha256(data) { return crypto.createHash('sha256').update(data).digest('hex'); }
export function sha512Base64File(p) {
  const h = crypto.createHash('sha512');
  const fd = fs.openSync(p, 'r');
  try { const b = Buffer.allocUnsafe(4 * 1024 * 1024); for (;;) { const n = fs.readSync(fd, b, 0, b.length, null); if (!n) break; h.update(b.subarray(0, n)); } } finally { fs.closeSync(fd); }
  return h.digest('base64');
}
export function copyFileDurable(src, dst) {
  ensureDir(path.dirname(dst));
  const tmp = dst + '.tmp-' + process.pid;
  fs.copyFileSync(src, tmp);
  fs.renameSync(tmp, dst);
}
export function readAsarBytes(archive, rel) {
  const buf = fs.readFileSync(archive);
  if (buf.length < 16 || buf.readUInt32LE(0) !== 4) throw new Error('Invalid ASAR header');
  const headerSize = buf.readUInt32LE(4);
  const jsonSize = buf.readUInt32LE(12);
  const tree = JSON.parse(buf.subarray(16, 16 + jsonSize).toString('utf8'));
  let node = tree;
  for (const part of rel.split('/')) { node = node?.files?.[part]; if (!node) return null; }
  if (node.unpacked || node.link !== undefined || !Number.isSafeInteger(node.size)) return null;
  const off = 8 + headerSize + Number(node.offset);
  return buf.subarray(off, off + node.size);
}
export function asarHas(archive, rel, needle) {
  try { const b = readAsarBytes(archive, rel); return Boolean(b && b.includes(Buffer.from(needle))); } catch { return false; }
}
export function readHostVersion() {
  const p = asarPath();
  try {
    const raw = readAsarBytes(p, 'package.json');
    if (raw) { const v = JSON.parse(raw.toString('utf8')).version; if (v) return String(v); }
  } catch {}
  try { const v = fs.readFileSync(path.join(appRoot(), 'version'), 'utf8').trim(); if (v) return v; } catch {}
  return null;
}
export function normalizeVersion(v) {
  const m = String(v || '').trim().match(/^v?(\d+(?:\.\d+){0,3})/i);
  return m ? m[1] : null;
}
export function cmpVersion(a, b) {
  const aa = normalizeVersion(a)?.split('.').map(Number) || []; const bb = normalizeVersion(b)?.split('.').map(Number) || [];
  const n = Math.max(aa.length, bb.length, 3); for (let i = 0; i < n; i++) { const d = (aa[i] || 0) - (bb[i] || 0); if (d) return d > 0 ? 1 : -1; } return 0;
}
export function proxyEnv(extra = {}) {
  const p = 'http://127.0.0.1:7890';
  return { ...process.env, HTTPS_PROXY: process.env.HTTPS_PROXY || p, HTTP_PROXY: process.env.HTTP_PROXY || p, https_proxy: process.env.https_proxy || p, http_proxy: process.env.http_proxy || p, NO_PROXY: 'localhost,127.0.0.1,::1', no_proxy: 'localhost,127.0.0.1,::1', ...extra };
}
export function run(command, args = [], opts = {}) {
  const started = Date.now();
  const r = spawnSync(command, args.map(String), { encoding: 'utf8', timeout: opts.timeout || 120000, windowsHide: true, cwd: opts.cwd, env: opts.env || process.env, maxBuffer: 64 * 1024 * 1024, input: opts.input });
  return { ok: r.status === 0, status: r.status ?? (r.error ? 1 : 0), stdout: r.stdout || '', stderr: r.stderr || '', error: r.error ? String(r.error.message || r.error) : null, ms: Date.now() - started };
}
export function runPwsh(script, opts = {}) { return run('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], opts); }
export function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
export async function waitFor(fn, timeoutMs = 15000, intervalMs = 400) { const until = Date.now() + timeoutMs; let last; while (Date.now() < until) { try { last = await fn(); if (last) return last; } catch {} await sleep(intervalMs); } return last; }
export function appendLog(message, data) {
  try {
    ensureDir(LOG_DIR);
    const rec = { at: new Date().toISOString(), message, ...(data === undefined ? {} : { data }) };
    fs.appendFileSync(LOG_FILE, JSON.stringify(rec) + '\n', 'utf8');
  } catch {}
}
export function loadState() { return readJson(STATE_FILE, { schema: 1, installedHostVersion: null, snapshots: [], history: [] }); }
export function saveState(st) { st.updatedAt = new Date().toISOString(); return writeJson(STATE_FILE, st); }
export function parseArgs(argv) {
  const out = { _: [], flags: {}, opts: {} }; const aliases = { '-h': 'help', '-v': 'version', '-y': 'yes', '-q': 'quiet', '-j': 'json' };
  for (let i = 0; i < argv.length; i++) {
    let a = argv[i]; if (aliases[a]) a = '--' + aliases[a];
    if (a.startsWith('--')) { const eq = a.indexOf('='); if (eq > 0) { out.opts[a.slice(2, eq)] = a.slice(eq + 1); } else { const k = a.slice(2); if (i + 1 < argv.length && !argv[i + 1].startsWith('-') && ['app','repo','tag','snapshot','installer','version','out','from','parent-pid','timeout-ms','reason','to','label','locale','profile','target','note'].includes(k)) out.opts[k] = argv[++i]; else out.flags[k] = true; } }
    else out._.push(a);
  }
  return out;
}
export function summarizeRun(r, max = 800) { const s = (r.stdout || '') + (r.stderr || ''); return s.trim().slice(-max); }
