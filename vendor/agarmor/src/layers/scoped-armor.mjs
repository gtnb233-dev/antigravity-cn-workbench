// Toolbox-maintained extension: opt-in, per-conversation outbound shaping.
// Normal traffic stays passive. Only requests whose server-issued conversation
// identifiers match an exact UUID in state/scoped-armor.json enter inject shaping.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export const SCOPED_ARMOR_FILE = 'scoped-armor.json'
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const REQUEST_ID_RE = /^agent\/([0-9a-f-]{36})\//i

export function emptyScopedArmor() {
  return { version: 1, enabled: false, targets: [], updatedAt: null }
}

export function isConversationId(value) { return typeof value === 'string' && UUID_RE.test(value) }

/** Normalize untrusted disk data. Invalid entries are ignored; malformed state fails closed. */
export function normalizeScopedArmor(raw) {
  const out = emptyScopedArmor()
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.version !== 1) return out
  if (typeof raw.enabled !== 'boolean' || !Array.isArray(raw.targets)) return out
  const seen = new Set()
  for (const item of raw.targets) {
    const id = String(typeof item === 'string' ? item : item?.id || '').toLowerCase()
    if (!isConversationId(id) || seen.has(id)) continue
    seen.add(id)
    const row = { id }
    if (typeof item?.addedAt === 'string' && item.addedAt.length <= 40) row.addedAt = item.addedAt
    if (typeof item?.note === 'string' && item.note.length <= 120) row.note = item.note
    out.targets.push(row)
  }
  out.enabled = raw.enabled === true && out.targets.length > 0
  if (typeof raw.updatedAt === 'string' && raw.updatedAt.length <= 40) out.updatedAt = raw.updatedAt
  return out
}

export function scopedArmorPath(cfg) {
  return cfg?.stateDir ? join(cfg.stateDir, SCOPED_ARMOR_FILE) : null
}

export function readScopedArmorFile(file) {
  if (!file || !existsSync(file)) return emptyScopedArmor()
  try { return normalizeScopedArmor(JSON.parse(readFileSync(file, 'utf8'))) } catch { return emptyScopedArmor() }
}

export function readScopedArmor(cfg) { return readScopedArmorFile(scopedArmorPath(cfg)) }

export function writeScopedArmorFile(file, policy) {
  if (!file) throw new Error('scoped armor state path unavailable')
  const clean = normalizeScopedArmor(policy)
  clean.updatedAt = new Date().toISOString()
  mkdirSync(dirname(file), { recursive: true })
  const tmp = file + '.tmp-' + process.pid + '-' + Date.now()
  writeFileSync(tmp, JSON.stringify(clean, null, 2) + '\n', 'utf8')
  renameSync(tmp, file)
  return clean
}

/** Extract identifiers issued by the Antigravity server for this request. */
export function conversationIdsOf(parsed) {
  const req = parsed?.request && typeof parsed.request === 'object' ? parsed.request : parsed
  const labels = req?.labels && typeof req.labels === 'object' ? req.labels : {}
  const ids = new Set()
  for (const value of [labels.cascade_id, labels.root_cascade_id]) {
    const id = String(value || '').toLowerCase()
    if (isConversationId(id)) ids.add(id)
  }
  const m = String(parsed?.requestId || '').match(REQUEST_ID_RE)
  if (m && isConversationId(m[1])) ids.add(m[1].toLowerCase())
  return [...ids]
}

/** Returns a match only on exact equality with an enabled target. Never emits request content. */
export function matchScopedArmor(cfg, parsed) {
  const policy = readScopedArmor(cfg)
  if (!policy.enabled) return { apply: false, reason: 'disabled' }
  const allowed = new Set(policy.targets.map((t) => t.id))
  for (const id of conversationIdsOf(parsed)) if (allowed.has(id)) return { apply: true, targetId: id }
  return { apply: false, reason: 'not-targeted' }
}
