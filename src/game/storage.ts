import { LevelData, MetroidvaniaSaveState, WorldData } from './types';
import { parseLevelJson } from './levelSchema';
import { createGrandWorld, parseWorldJson, serializeWorldJson } from './worldSchema';

const CUSTOM_LEVELS_KEY = 'gravity_protocol_custom_levels_v1';
const BEST_SCORES_KEY = 'gravity_protocol_best_scores_v1';
const CUSTOM_WORLDS_KEY = 'gravity_protocol_worlds_v2';
const MV_SAVE_KEY_PREFIX = 'gravity_protocol_mv_save_v2_';

export interface LevelRecord {
  bestScore: number;
  bestTime: number;
  maxShards: number;
  totalShards: number;
  cleared: boolean;
}

export function loadCustomLevels(): LevelData[] {
  try {
    const raw = localStorage.getItem(CUSTOM_LEVELS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const result: LevelData[] = [];
    for (const item of parsed) {
      const check = parseLevelJson(JSON.stringify(item));
      if (check.ok) {
        result.push({ ...check.level, id: item.id || check.level.id, updatedAt: item.updatedAt || Date.now() });
      }
    }
    return result;
  } catch {
    return [];
  }
}

export function saveCustomLevel(level: LevelData): LevelData[] {
  const existing = loadCustomLevels();
  const clean: LevelData = {
    ...level,
    id: level.id.startsWith('builtin_') ? `custom_${Date.now().toString(36)}` : level.id,
    isBuiltIn: false,
    updatedAt: Date.now(),
  };
  const idx = existing.findIndex((l) => l.id === clean.id);
  const next = idx >= 0
    ? existing.map((l, i) => (i === idx ? clean : l))
    : [clean, ...existing];
  try {
    localStorage.setItem(CUSTOM_LEVELS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors gracefully
  }
  return next;
}

export function deleteCustomLevel(id: string): LevelData[] {
  const next = loadCustomLevels().filter((l) => l.id !== id);
  try {
    localStorage.setItem(CUSTOM_LEVELS_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

export function loadBestScores(): Record<string, LevelRecord> {
  try {
    const raw = localStorage.getItem(BEST_SCORES_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, LevelRecord>;
  } catch {
    return {};
  }
}

export function recordLevelClear(
  levelId: string,
  score: number,
  timeSec: number,
  shards: number,
  totalShards: number
): Record<string, LevelRecord> {
  const all = loadBestScores();
  const prev = all[levelId];
  all[levelId] = {
    bestScore: prev ? Math.max(prev.bestScore, score) : score,
    bestTime: prev ? Math.min(prev.bestTime, timeSec) : timeSec,
    maxShards: prev ? Math.max(prev.maxShards, shards) : shards,
    totalShards,
    cleared: true,
  };
  try {
    localStorage.setItem(BEST_SCORES_KEY, JSON.stringify(all));
  } catch {
    // Ignore
  }
  return all;
}

export function loadWorlds(): WorldData[] {
  try {
    const raw = localStorage.getItem(CUSTOM_WORLDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const result: WorldData[] = [];
    for (const item of parsed) {
      const check = parseWorldJson(JSON.stringify(item));
      if (check.ok) {
        // Migrate legacy R1 intro trigger / spawn sentinel placement if unmodified from old starter template
        const migratedRooms = check.world.rooms.map((r) => {
          if (r.level.id !== 'grand_r01_awakening') return r;
          const ents = r.level.entities.map((e) => {
            if (e.id === 'g01_st' && e.col === 13 && e.row === 11) return { ...e, col: 11 };
            if (e.id === 'g01_sen' && e.col === 18 && e.row === 11 && e.rotation === 1) {
              return { ...e, col: 19, rotation: 0 as const };
            }
            return e;
          });
          return { ...r, level: { ...r.level, entities: ents } };
        });
        result.push({
          ...check.world,
          rooms: migratedRooms,
          id: item.id || check.world.id,
          updatedAt: item.updatedAt || Date.now(),
        });
      }
    }
    return result;
  } catch {
    return [];
  }
}

export function saveWorld(world: WorldData): WorldData[] {
  const existing = loadWorlds();
  const cleanId =
    world.id.startsWith('world_starter_') ? `world_${Date.now().toString(36)}` : world.id;
  const serialized = parseWorldJson(serializeWorldJson({ ...world, id: cleanId, isBuiltIn: false }));
  const clean: WorldData = serialized.ok
    ? { ...serialized.world, id: cleanId, isBuiltIn: false, updatedAt: Date.now() }
    : { ...world, id: cleanId, isBuiltIn: false, updatedAt: Date.now() };
  const idx = existing.findIndex((w) => w.id === clean.id);
  const next = idx >= 0 ? existing.map((w, i) => (i === idx ? clean : w)) : [clean, ...existing];
  try {
    localStorage.setItem(CUSTOM_WORLDS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors gracefully
  }
  return next;
}

export function deleteWorld(id: string): WorldData[] {
  const next = loadWorlds().filter((w) => w.id !== id);
  try {
    localStorage.setItem(CUSTOM_WORLDS_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

export function getActiveWorldForPlay(worlds: WorldData[]): WorldData {
  return worlds[0] ?? createGrandWorld();
}

export function loadMetroidvaniaSave(worldId: string): MetroidvaniaSaveState | null {
  try {
    const raw = localStorage.getItem(`${MV_SAVE_KEY_PREFIX}${worldId}`);
    if (!raw) return null;
    const obj = JSON.parse(raw) as MetroidvaniaSaveState;
    if (!obj || typeof obj !== 'object' || !obj.currentRoomId) return null;
    return obj;
  } catch {
    return null;
  }
}

export function saveMetroidvaniaSave(save: MetroidvaniaSaveState): void {
  try {
    localStorage.setItem(`${MV_SAVE_KEY_PREFIX}${save.worldId}`, JSON.stringify(save));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearMetroidvaniaSave(worldId: string): void {
  try {
    localStorage.removeItem(`${MV_SAVE_KEY_PREFIX}${worldId}`);
  } catch {
    // Ignore
  }
}
