export type BiomeId = "tide" | "ash" | "grove";
export type LineageId = BiomeId;
export type WeaponId = "spear" | "catalyst" | "blade";
export type StanceId = "edge" | "ward" | "stride";
export type SealKind = "arc" | "lance" | "step" | "ring" | "chain" | "nova" | "heal" | "mark" | "snare";

export type SealDef = {
  id: string;
  name: string;
  key: string;
  cost: number;
  cd: number;
  kind: SealKind;
  dmg: number;
  blurb: string;
};

export type WeaponDef = {
  id: WeaponId;
  name: string;
  reach: number;
  arc: number;
  dmg: number;
  cd: number;
  knock: number;
  note: string;
};

export type LineageDef = {
  id: LineageId;
  name: string;
  title: string;
  weapon: WeaponId;
  cloth: string;
  trim: string;
  line: string;
};

export type ShrineDef = {
  id: string;
  name: string;
  biome: BiomeId;
  x: number;
  z: number;
  need: number;
};

export type HudShrine = {
  id: string;
  name: string;
  kills: number;
  need: number;
  done: boolean;
};

export type HudSnap = {
  phase: "boot" | "play" | "dead" | "won";
  paused: boolean;
  name: string;
  lineage: LineageId;
  hp: number;
  hpMax: number;
  stamina: number;
  staminaMax: number;
  energy: number;
  energyMax: number;
  weaponId: WeaponId;
  weaponName: string;
  stance: StanceId;
  biome: BiomeId;
  biomeLabel: string;
  shrines: HudShrine[];
  score: number;
  best: number;
  chain: number;
  comboStep: number;
  comboLive: boolean;
  px: number;
  pz: number;
  cds: number[];
  toast: string;
  hint: string;
};

export const SEALS: SealDef[] = [
  { id: "flame", name: "Flame Arc", key: "1", cost: 22, cd: 2.6, kind: "arc", dmg: 16, blurb: "A close fan of fire." },
  { id: "tide", name: "Tide Lance", key: "2", cost: 18, cd: 1.7, kind: "lance", dmg: 14, blurb: "A fast water bolt. Wets a foe." },
  { id: "gale", name: "Gale Step", key: "3", cost: 16, cd: 2.2, kind: "step", dmg: 12, blurb: "Dash through and cut." },
  { id: "stone", name: "Stone Ring", key: "4", cost: 26, cd: 3.4, kind: "ring", dmg: 12, blurb: "A shock ring on the ground." },
  { id: "bolt", name: "Bolt Chain", key: "5", cost: 24, cd: 2.8, kind: "chain", dmg: 18, blurb: "Leaps to the nearest foe. Conducts on wet." },
  { id: "rime", name: "Rime Burst", key: "6", cost: 24, cd: 3.1, kind: "nova", dmg: 13, blurb: "Frost around you. Shocks a burning foe." },
  { id: "halo", name: "Halo Mend", key: "7", cost: 30, cd: 5.4, kind: "heal", dmg: 0, blurb: "Knit 32 health." },
  { id: "umbra", name: "Umbral Mark", key: "8", cost: 22, cd: 2.5, kind: "mark", dmg: 15, blurb: "A seeking shadow." },
  { id: "verdant", name: "Verdant Snare", key: "9", cost: 20, cd: 3.0, kind: "snare", dmg: 7, blurb: "A root patch ahead." },
];

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  spear: {
    id: "spear",
    name: "Tideglass Spear",
    reach: 2.7,
    arc: 0.85,
    dmg: 13,
    cd: 0.34,
    knock: 2.4,
    note: "Long thrust. Third cut still narrow.",
  },
  catalyst: {
    id: "catalyst",
    name: "Ash Cantor",
    reach: 1.85,
    arc: 1.15,
    dmg: 11,
    cd: 0.4,
    knock: 1.5,
    note: "Short staff. Seals cost less.",
  },
  blade: {
    id: "blade",
    name: "Grove Cleaver",
    reach: 2.2,
    arc: 1.7,
    dmg: 17,
    cd: 0.48,
    knock: 3.6,
    note: "Wide steel. Third cut is a cleave.",
  },
};

export const LINEAGES: LineageDef[] = [
  {
    id: "tide",
    name: "Tidebound",
    title: "Warden of the glass shore",
    weapon: "spear",
    cloth: "#1d5e70",
    trim: "#d7c398",
    line: "Opens with the Tideglass Spear. The coast is home ground.",
  },
  {
    id: "ash",
    name: "Ash Cantor",
    title: "Voice of the caldera",
    weapon: "catalyst",
    cloth: "#7a382c",
    trim: "#e0b15a",
    line: "Opens with the Ash Cantor. Seals burn cheaper.",
  },
  {
    id: "grove",
    name: "Grove Blade",
    title: "Keeper of the gate",
    weapon: "blade",
    cloth: "#2f5a34",
    trim: "#c6a15a",
    line: "Opens with the Grove Cleaver. Wide steel, slow breath.",
  },
];

export const SHRINES: ShrineDef[] = [
  { id: "tide", name: "Tideglass", biome: "tide", x: 10, z: 50, need: 6 },
  { id: "grove", name: "Grove Gate", biome: "grove", x: -38, z: 16, need: 6 },
  { id: "ash", name: "Ashmouth", biome: "ash", x: 46, z: 20, need: 6 },
];

export const STANCES: { id: StanceId; name: string; line: string }[] = [
  { id: "edge", name: "Edge", line: "Cuts harder. Steps shorter." },
  { id: "ward", name: "Ward", line: "Takes less from a hit." },
  { id: "stride", name: "Stride", line: "Covers ground." },
];

export const BIOME_LABEL: Record<BiomeId, string> = {
  tide: "Tideglass coast",
  ash: "Ashmouth caldera",
  grove: "Grove Gate",
};

export function lineageById(id: LineageId): LineageDef {
  return LINEAGES.find((l) => l.id === id) ?? LINEAGES[0];
}
