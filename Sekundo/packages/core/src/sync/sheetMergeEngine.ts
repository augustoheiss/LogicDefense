/**
 * Sekundo — Deterministic 3-Way Sheet & Workspace Merge Engine (Phase D1/D4)
 *
 * Prevents two Admins editing concurrently (via Sekundo App and/or directly inside Google Sheets)
 * from silently overwriting each other's work.
 *
 * Strategy (per stable key):
 * - Unchanged locally, changed remotely -> adopt remote edit
 * - Changed locally, unchanged remotely -> keep local edit
 * - Both changed different fields -> field-level union merge
 * - Both changed the exact same field -> keep remote or local per `conflictPolicy` (default `'local_wins'`
 *   on explicit push after showing conflict notes, or `'remote_wins'` on pull) and log every conflict cleanly!
 */

import type { FlatSkeletonEntry } from '../skeleton/types';
import type { ParticipantProfile } from '../roster/participantDirectory';

const UNSAFE_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
function isSafeObjectKey(key: string): boolean {
  return Boolean(key) && !UNSAFE_OBJECT_KEYS.has(key);
}

export type MergeConflictPolicy = 'local_wins' | 'remote_wins';

export interface MergeConflictRecord {
  entityType: 'entry' | 'participant';
  idOrKey: string;
  field: string;
  baseValue: unknown;
  localValue: unknown;
  remoteValue: unknown;
  resolvedValue: unknown;
}

export interface SheetMergeStats {
  totalMerged: number;
  keptLocal: number;
  adoptedRemote: number;
  fieldUnionMerged: number;
  conflictsResolved: number;
  addedLocal: number;
  addedRemote: number;
}

export interface MergeEntriesResult {
  merged: FlatSkeletonEntry[];
  stats: SheetMergeStats;
  conflicts: MergeConflictRecord[];
}

function stableEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/**
 * 3-way merges `FlatSkeletonEntry[]` arrays (Schedules or Territories) keyed by `entry.key`.
 */
export function mergeFlatEntriesThreeWay(params: {
  base: FlatSkeletonEntry[];
  local: FlatSkeletonEntry[];
  remote: FlatSkeletonEntry[];
  conflictPolicy?: MergeConflictPolicy;
}): MergeEntriesResult {
  const policy: MergeConflictPolicy = params.conflictPolicy || 'local_wins';
  const baseMap = new Map(params.base.map((e) => [e.key, e]));
  const localMap = new Map(params.local.map((e) => [e.key, e]));
  const remoteMap = new Map(params.remote.map((e) => [e.key, e]));

  const orderedKeys: string[] = [];
  const seen = new Set<string>();
  for (const list of [params.local, params.remote]) {
    for (const item of list) {
      if (!seen.has(item.key)) {
        seen.add(item.key);
        orderedKeys.push(item.key);
      }
    }
  }

  const merged: FlatSkeletonEntry[] = [];
  const conflicts: MergeConflictRecord[] = [];
  const stats: SheetMergeStats = {
    totalMerged: 0,
    keptLocal: 0,
    adoptedRemote: 0,
    fieldUnionMerged: 0,
    conflictsResolved: 0,
    addedLocal: 0,
    addedRemote: 0,
  };

  for (const key of orderedKeys) {
    const b = baseMap.get(key);
    const l = localMap.get(key);
    const r = remoteMap.get(key);

    if (l && !r) {
      // Added locally or deleted remotely
      if (!b) {
        merged.push(l);
        stats.addedLocal++;
      } else if (!stableEqual(b, l)) {
        // Edited locally while deleted remotely -> preserve local edit to prevent data loss
        merged.push(l);
        stats.keptLocal++;
      }
      continue;
    }

    if (!l && r) {
      if (!b) {
        merged.push(r);
        stats.addedRemote++;
      } else if (!stableEqual(b, r)) {
        merged.push(r);
        stats.adoptedRemote++;
      }
      continue;
    }

    if (!l || !r) continue;

    if (stableEqual(l, r)) {
      merged.push(l);
      continue;
    }

    const localChanged = !b || !stableEqual(b, l);
    const remoteChanged = !b || !stableEqual(b, r);

    if (localChanged && !remoteChanged) {
      merged.push(l);
      stats.keptLocal++;
      continue;
    }
    if (!localChanged && remoteChanged) {
      merged.push(r);
      stats.adoptedRemote++;
      continue;
    }

    // Both changed: field-level union merge on top-level & meta keys
    const bMeta = (b?.meta || {}) as Record<string, any>;
    const lMeta = (l.meta || {}) as Record<string, any>;
    const rMeta = (r.meta || {}) as Record<string, any>;
    const mergedMeta: Record<string, any> = {};
    for (const k of Object.keys(bMeta)) {
      if (isSafeObjectKey(k)) mergedMeta[k] = bMeta[k];
    }
    const allMetaKeys = new Set([...Object.keys(bMeta), ...Object.keys(lMeta), ...Object.keys(rMeta)]);

    for (const mk of allMetaKeys) {
      if (!isSafeObjectKey(mk)) continue;
      const bv = bMeta[mk];
      const lv = lMeta[mk];
      const rv = rMeta[mk];
      if (stableEqual(lv, rv)) {
        if (lv !== undefined) mergedMeta[mk] = lv;
        else delete mergedMeta[mk];
      } else if (stableEqual(bv, lv)) {
        if (rv !== undefined) mergedMeta[mk] = rv;
        else delete mergedMeta[mk];
      } else if (stableEqual(bv, rv)) {
        if (lv !== undefined) mergedMeta[mk] = lv;
        else delete mergedMeta[mk];
      } else {
        const chosen = policy === 'remote_wins' ? rv : lv;
        if (chosen !== undefined) mergedMeta[mk] = chosen;
        else delete mergedMeta[mk];
        stats.conflictsResolved++;
        conflicts.push({
          entityType: 'entry',
          idOrKey: key,
          field: `meta.${mk}`,
          baseValue: bv,
          localValue: lv,
          remoteValue: rv,
          resolvedValue: chosen,
        });
      }
    }

    const resolveScalar = <T>(field: string, bv: T, lv: T, rv: T): T => {
      if (stableEqual(lv, rv)) return lv;
      if (stableEqual(bv, lv)) return rv;
      if (stableEqual(bv, rv)) return lv;
      const chosen = policy === 'remote_wins' ? rv : lv;
      stats.conflictsResolved++;
      conflicts.push({
        entityType: 'entry',
        idOrKey: key,
        field,
        baseValue: bv,
        localValue: lv,
        remoteValue: rv,
        resolvedValue: chosen,
      });
      return chosen;
    };

    merged.push({
      ...l,
      type: resolveScalar('type', b?.type ?? l.type, l.type, r.type),
      label: resolveScalar('label', b?.label ?? '', l.label, r.label),
      value: resolveScalar('value', b?.value ?? '', l.value, r.value),
      meta: mergedMeta,
    });
    stats.fieldUnionMerged++;
  }

  stats.totalMerged = merged.length;
  return { merged, stats, conflicts };
}

/**
 * 3-way merges `ParticipantProfile[]` arrays keyed by `participant.id`.
 */
export function mergeParticipantsThreeWay(params: {
  base: ParticipantProfile[];
  local: ParticipantProfile[];
  remote: ParticipantProfile[];
  conflictPolicy?: MergeConflictPolicy;
}): { merged: ParticipantProfile[]; conflicts: MergeConflictRecord[] } {
  const policy: MergeConflictPolicy = params.conflictPolicy || 'local_wins';
  const baseMap = new Map(params.base.map((p) => [p.id, p]));
  const localMap = new Map(params.local.map((p) => [p.id, p]));
  const remoteMap = new Map(params.remote.map((p) => [p.id, p]));
  const ids = Array.from(new Set([...localMap.keys(), ...remoteMap.keys()]));

  const merged: ParticipantProfile[] = [];
  const conflicts: MergeConflictRecord[] = [];

  for (const id of ids) {
    const b = baseMap.get(id);
    const l = localMap.get(id);
    const r = remoteMap.get(id);
    if (l && !r) {
      if (!b || !stableEqual(b, l)) merged.push(l);
      continue;
    }
    if (!l && r) {
      if (!b || !stableEqual(b, r)) merged.push(r);
      continue;
    }
    if (!l || !r) continue;
    if (stableEqual(l, r)) {
      merged.push(l);
      continue;
    }
    const localChanged = !b || !stableEqual(b, l);
    const remoteChanged = !b || !stableEqual(b, r);
    if (localChanged && !remoteChanged) {
      merged.push(l);
      continue;
    }
    if (!localChanged && remoteChanged) {
      merged.push(r);
      continue;
    }

    const mergedCaps: Record<string, boolean> = {};
    for (const k of Object.keys(b?.capabilities || {})) {
      if (isSafeObjectKey(k)) mergedCaps[k] = Boolean(b?.capabilities?.[k]);
    }
    const allCapKeys = new Set([
      ...Object.keys(b?.capabilities || {}),
      ...Object.keys(l.capabilities || {}),
      ...Object.keys(r.capabilities || {}),
    ]);
    for (const ck of allCapKeys) {
      if (!isSafeObjectKey(ck)) continue;
      const bv = b?.capabilities?.[ck];
      const lv = l.capabilities?.[ck];
      const rv = r.capabilities?.[ck];
      if (lv === rv) {
        if (lv !== undefined) mergedCaps[ck] = lv;
      } else if (bv === lv) {
        if (rv !== undefined) mergedCaps[ck] = rv;
      } else if (bv === rv) {
        if (lv !== undefined) mergedCaps[ck] = lv;
      } else {
        const chosen = policy === 'remote_wins' ? rv : lv;
        if (chosen !== undefined) mergedCaps[ck] = chosen;
        conflicts.push({
          entityType: 'participant',
          idOrKey: id,
          field: `capabilities.${ck}`,
          baseValue: bv,
          localValue: lv,
          remoteValue: rv,
          resolvedValue: chosen,
        });
      }
    }

    const resolveField = <T>(fieldName: string, bv: T, lv: T, rv: T): T => {
      if (stableEqual(lv, rv)) return lv;
      if (stableEqual(bv, lv)) return rv;
      if (stableEqual(bv, rv)) return lv;
      const chosen = policy === 'remote_wins' ? rv : lv;
      conflicts.push({
        entityType: 'participant',
        idOrKey: id,
        field: fieldName,
        baseValue: bv,
        localValue: lv,
        remoteValue: rv,
        resolvedValue: chosen,
      });
      return chosen;
    };

    merged.push({
      ...l,
      name: resolveField('name', b?.name ?? '', l.name, r.name),
      groupTag: resolveField('groupTag', b?.groupTag ?? '', l.groupTag, r.groupTag),
      phone: resolveField('phone', b?.phone, l.phone, r.phone),
      email: resolveField('email', b?.email, l.email, r.email),
      active: resolveField('active', b?.active, l.active, r.active),
      roleTier: resolveField('roleTier', b?.roleTier, l.roleTier, r.roleTier),
      profileCategory: resolveField('profileCategory', b?.profileCategory, l.profileCategory, r.profileCategory),
      capabilities: mergedCaps,
    });
  }

  return { merged, conflicts };
}
