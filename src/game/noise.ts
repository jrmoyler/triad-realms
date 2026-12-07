export function hash2(ix: number, iz: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n ^= n >>> 16;
  return (n >>> 0) / 4294967295;
}

export function valueNoise(x: number, z: number): number {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const fx = x - x0;
  const fz = z - z0;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(x0, z0);
  const b = hash2(x0 + 1, z0);
  const c = hash2(x0, z0 + 1);
  const d = hash2(x0 + 1, z0 + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm(x: number, z: number, octaves = 4): number {
  let amp = 0.5;
  let freq = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq, z * freq);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

export function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0 || 1)));
  return t * t * (3 - 2 * t);
}

export const WATER_Y = 0.55;

export type BiomeId = "tide" | "ash" | "grove";

/** Analytic height shared by the mesh and the walker. */
export function sampleHeight(x: number, z: number): number {
  const dist = Math.hypot(x, z);
  const shore = smoothstep(122, 74, dist);
  let n = (fbm(x * 0.011, z * 0.011, 4) - 0.5) * 16;
  n += (fbm(x * 0.037, z * 0.033, 3) - 0.5) * 4.8;

  const cd = Math.hypot(x - 46, z - 2);
  n += Math.exp(-((cd - 18) * (cd - 18)) / 34) * 11;
  n -= smoothstep(17, 3.5, cd) * 9.5;

  const gd = Math.hypot(x + 34, z - 6);
  n += Math.exp(-(gd * gd) / 2400) * 6.5;

  if (x < -2) {
    const dune = Math.sin(x * 0.15 + 0.7) * Math.cos(z * 0.12);
    n += dune * 1.35 * smoothstep(10, -28, x);
  }

  const pool = Math.hypot(x - 14, z - 68);
  if (pool < 15) {
    const t = smoothstep(15, 4.5, pool);
    n = n * (1 - t) + -0.45 * t;
  }

  n = n * (0.2 + 0.8 * shore) + (1 - shore) * -2.6;

  const vd = Math.hypot(x + 38, z - 16);
  if (vd < 20) {
    const t = smoothstep(20, 8.5, vd);
    n = n * (1 - t) + 4.7 * t;
  }
  return n;
}

export function biomeAt(x: number, z: number): BiomeId {
  const cd = Math.hypot(x - 46, z - 2);
  if (cd < 27 && z < 32) return "ash";
  if (x < -8 && z < 46 && z > -34) return "grove";
  return "tide";
}

export function findSpawn(): { x: number; z: number } {
  const xs = [2, 8, -4, 14, -10, 0];
  const zs = [58, 64, 52, 70, 46];
  for (const z of zs) {
    for (const x of xs) {
      const h = sampleHeight(x, z);
      if (h > 1.35 && h < 5.4 && biomeAt(x, z) === "tide") return { x, z };
    }
  }
  return { x: 2, z: 58 };
}
