// Conversation-scoped armor control. The proxy reads the same file on every request.
import path from 'node:path';
import { ROOT } from './core.mjs';
import { SCOPED_ARMOR_FILE, emptyScopedArmor, isConversationId, normalizeScopedArmor, readScopedArmorFile, writeScopedArmorFile, matchScopedArmor } from '../vendor/agarmor/src/layers/scoped-armor.mjs';
import { resetScopedSession } from '../vendor/agarmor/src/layers/scoped-rebuild.mjs';

export const armorStatePath = path.join(ROOT, 'vendor', 'agarmor', 'state', SCOPED_ARMOR_FILE);
export function armorStatus(file = armorStatePath) {
  const policy = readScopedArmorFile(file);
  const active = policy.enabled ? policy.targets.map(t => t.id) : [];
  return { ...policy, active, paused: !policy.enabled && policy.targets.length > 0, file };
}
export function enableArmorTarget(id, file = armorStatePath, note = '') {
  if (!isConversationId(id)) throw new Error('需要完整的会话 UUID，例如 8b92c6c4-de7b-4ac3-a465-b6fa93e1aa1b');
  const policy = readScopedArmorFile(file); const key = id.toLowerCase();
  if (!policy.targets.some(t => t.id === key)) {
    const row = { id: key, addedAt: new Date().toISOString() };
    if (note) row.note = String(note).slice(0, 120);
    policy.targets.push(row);
  }
  policy.enabled = true;
  writeScopedArmorFile(file, policy); return armorStatus(file);
}
export function disableArmorTarget(id = null, file = armorStatePath) {
  const policy = readScopedArmorFile(file);
  if (id === null || id === undefined) { policy.enabled = false; }
  else {
    if (!isConversationId(id)) throw new Error('需要完整的会话 UUID');
    policy.targets = policy.targets.filter(t => t.id !== id.toLowerCase());
    policy.enabled = policy.enabled && policy.targets.length > 0;
  }
  writeScopedArmorFile(file, policy); return armorStatus(file);
}
export function resetArmorTarget(id, file = armorStatePath, now = Date.now()) {
  if (!isConversationId(id)) throw new Error('需要完整的会话 UUID');
  return resetScopedSession({ stateDir: path.dirname(file) }, id.toLowerCase(), now);
}
export { emptyScopedArmor, normalizeScopedArmor, matchScopedArmor };
