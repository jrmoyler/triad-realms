import type { LineageId, StanceId, WeaponId } from "./content";

export type RealmSave = {
  v: 1;
  name: string;
  lineage: LineageId;
  weapon: WeaponId;
  stance: StanceId;
  shrines: Record<string, { kills: number; done: boolean }>;
  score: number;
  best: number;
};

const KEY = "triad-realms-v1";

export function readSave(): RealmSave | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RealmSave;
    if (!parsed || parsed.v !== 1 || !parsed.lineage) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeSave(save: RealmSave): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    /* private mode */
  }
}
