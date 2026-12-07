import * as THREE from "three";
import { RealmAudio } from "./audio";
import {
  BIOME_LABEL,
  SEALS,
  SHRINES,
  WEAPONS,
  lineageById,
  type BiomeId,
  type HudSnap,
  type LineageId,
  type SealDef,
  type StanceId,
  type WeaponId,
} from "./content";
import { biomeAt, findSpawn, sampleHeight, WATER_Y } from "./noise";
import { buildIsland, type IslandKit, type Solid } from "./scene";
import { readSave, writeSave, type RealmSave } from "./save";

export type HeroSpec = { name: string; lineage: LineageId };

type FoeKind = "skirm" | "caster" | "warden";

type Foe = {
  id: number;
  kind: FoeKind;
  shrine: string;
  root: THREE.Group;
  mats: THREE.Material[];
  hp: number;
  max: number;
  poise: number;
  maxPoise: number;
  speed: number;
  reach: number;
  prefer: number;
  dmg: number;
  radius: number;
  x: number;
  z: number;
  yaw: number;
  cooldown: number;
  stun: number;
  wind: number;
  token: boolean;
  flash: number;
  wet: number;
  burn: number;
  alive: boolean;
};

type Fx = {
  mesh: THREE.Mesh;
  life: number;
  max: number;
  kind: string;
  vx: number;
  vz: number;
  dmg: number;
  radius: number;
  grow: number;
  friendly: boolean;
  homing: boolean;
  element: string;
  active: boolean;
  tick: number;
  hits: Set<number>;
};

type ShrineState = {
  id: string;
  name: string;
  biome: BiomeId;
  x: number;
  z: number;
  need: number;
  kills: number;
  done: boolean;
  wardenOut: boolean;
  respawn: number;
};

type Mote = { mesh: THREE.Mesh; kind: "hp" | "en"; t: number; alive: boolean };

const MOVE = new Set([
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "ArrowUp",
  "ArrowLeft",
  "ArrowDown",
  "ArrowRight",
]);

let active: TriadWorld | null = null;

declare global {
  interface Window {
    __controlsTest?: {
      getYaw: () => number;
      getSpeed: () => number;
      setKeys?: (codes: string[]) => void;
    };
  }
}

export class TriadWorld {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(62, 1, 0.1, 280);
  private readonly audio = new RealmAudio();
  private readonly keys = new Set<string>();
  private readonly abort = new AbortController();
  private readonly camPos = new THREE.Vector3();
  private readonly camDesired = new THREE.Vector3();
  private readonly shake = new THREE.Vector3();
  private readonly fogCol = new THREE.Color("#8ea4a6");
  private readonly fogTide = new THREE.Color("#8ea4a6");
  private readonly fogGrove = new THREE.Color("#7e9484");
  private readonly fogAsh = new THREE.Color("#8d7568");
  private readonly kit: IslandKit;
  private readonly solids: Solid[];
  private readonly fxPool: Fx[] = [];
  private readonly foes: Foe[] = [];
  private readonly motes: Mote[] = [];
  private readonly shrines: ShrineState[];
  private readonly spawn = findSpawn();
  private readonly reduceMotion: boolean;
  private readonly quality: "high" | "low";
  private readonly onHud: (snap: HudSnap) => void;

  private scripted: Set<string> | null = null;
  private spec: HeroSpec = { name: "Warden", lineage: "tide" };
  private hero: THREE.Group | null = null;
  private hand: THREE.Group | null = null;
  private legL: THREE.Group | null = null;
  private legR: THREE.Group | null = null;
  private clothMat: THREE.MeshStandardMaterial | null = null;
  private weaponMeshes: Record<WeaponId, THREE.Group> | null = null;

  playing = false;
  paused = false;
  private phase: HudSnap["phase"] = "boot";
  private disposed = false;
  private raf = 0;
  private last = performance.now();
  private time = 0;
  private hudAcc = 0;
  private x = 0;
  private z = 0;
  private y = 0;
  private yaw = 0;
  private camYaw = 0.15;
  private camPitch = 0.34;
  private speed = 0;
  private gait = 0;
  private hp = 100;
  private hpMax = 100;
  private stamina = 100;
  private staminaMax = 100;
  private energy = 100;
  private energyMax = 100;
  private weapon: WeaponId = "spear";
  private stance: StanceId = "stride";
  private atkCd = 0;
  private swing = 0;
  private swingMax = 0.28;
  private comboStep = 0;
  private comboTimer = 0;
  private dodgeT = 0;
  private dodgeVx = 0;
  private dodgeVz = 0;
  private iframes = 0;
  private hitstop = 0;
  private trauma = 0;
  private heat = 0;
  private score = 0;
  private best = 0;
  private chain = 0;
    private chainT = 0;
  private toast = "";
  private toastT = 0;
  private cds = SEALS.map(() => 0);
  private nextId = 1;
  private stickOn = false;
  private stickX = 0;
  private stickY = 0;
  private drag: { id: number; x: number; y: number; moved: boolean } | null = null;
  private pointer = { x: 0, y: 0 };
  private sun: THREE.DirectionalLight | null = null;
  private loadedSave: RealmSave | null = null;

  constructor(canvas: HTMLCanvasElement, onHud: (snap: HudSnap) => void) {
    this.onHud = onHud;
    this.reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.quality =
      window.innerWidth < 800 || window.matchMedia("(pointer: coarse)").matches ? "low" : "high";
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: this.quality === "high",
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality === "high" ? 1.6 : 1.25));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = this.quality === "high";
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.style.pointerEvents = "none";
    this.scene.background = this.fogCol;
    this.scene.fog = new THREE.Fog(this.fogCol, 34, 168);

    const hemi = new THREE.HemisphereLight("#f0e2c4", "#2a3a30", 0.95);
    this.scene.add(hemi);
    const rim = new THREE.DirectionalLight("#b7d4dc", 0.7);
    rim.position.set(-12, 8, -14);
    this.scene.add(rim);
    const sun = new THREE.DirectionalLight("#fff1d4", 1.45);
    sun.castShadow = this.quality === "high";
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 80;
    sun.shadow.camera.left = -22;
    sun.shadow.camera.right = 22;
    sun.shadow.camera.top = 22;
    sun.shadow.camera.bottom = -22;
    sun.shadow.bias = -0.0008;
    this.scene.add(sun, sun.target);
    this.sun = sun;

    this.kit = buildIsland(this.scene, this.quality);
    this.solids = this.kit.solids;
    this.shrines = SHRINES.map((s) => ({
      ...s,
      kills: 0,
      done: false,
      wardenOut: false,
      respawn: 0,
    }));

    this.x = this.spawn.x;
    this.z = this.spawn.z;
    this.y = sampleHeight(this.x, this.z);
    this.best = readSave()?.best ?? 0;

    this.buildFxPool();
    this.buildMotes();
    this.seedFoes();
    this.bindInput(canvas);
    this.resize();
    this.camPos.set(this.x, this.y + 8, this.z + 12);
    active = this;
    window.__controlsTest = {
      getYaw: () => active?.getYaw() ?? 0,
      getSpeed: () => active?.getSpeed() ?? 0,
      setKeys: (codes) => active?.setKeys(codes),
    };
    this.pushHud(1);
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  getYaw(): number {
    return this.yaw;
  }

  getSpeed(): number {
    return this.speed;
  }

  setKeys(codes: string[]): void {
    this.scripted = new Set(codes);
    if (!this.playing && codes.some((c) => MOVE.has(c))) this.begin(this.spec);
  }

  queueSpec(spec: HeroSpec): void {
    this.spec = { name: spec.name.trim().slice(0, 18) || "Warden", lineage: spec.lineage };
  }

  setStick(x: number, y: number, live: boolean): void {
    this.stickOn = live;
    this.stickX = x;
    this.stickY = y;
  }

  begin(spec?: HeroSpec, save?: RealmSave | null): void {
    if (spec) this.queueSpec(spec);
    this.audio.unlock();
    if (this.playing && this.phase === "play") return;
    this.playing = true;
    this.paused = false;
    this.phase = "play";
    this.hp = this.hpMax;
    this.stamina = this.staminaMax;
    this.energy = this.energyMax;
    this.score = save?.score ?? 0;
    this.best = Math.max(this.best, save?.best ?? 0);
    this.chain = 0;
    this.x = this.spawn.x;
    this.z = this.spawn.z;
    this.yaw = this.camYaw;
    this.iframes = 0.6;
    const lineage = lineageById(this.spec.lineage);
    this.weapon = save?.weapon ?? lineage.weapon;
    this.stance = save?.stance ?? "stride";
    this.spawnHero();
    if (save) this.applySave(save);
    else this.loadedSave = null;
    this.toast = `${lineage.name} steps onto the shore`;
    this.toastT = 2.4;
    this.pushHud(1);
  }

  attack(): void {
    if (!this.playing || this.paused || this.atkCd > 0) return;
    const w = WEAPONS[this.weapon];
    this.comboStep = this.comboTimer > 0 ? (this.comboStep + 1) % 3 : 0;
    this.comboTimer = 0.62;
    const finisher = this.comboStep === 2;
    const mul = finisher ? 1.42 : this.comboStep === 1 ? 1.08 : 1;
    const stanceMul = this.stance === "edge" ? 1.22 : 1;
    const arc = w.arc * (finisher && this.weapon === "blade" ? 1.25 : 1);
    const reach = w.reach + (this.weapon === "spear" && !finisher ? 0.25 : 0);
    this.atkCd = w.cd * (finisher ? 1.12 : 0.88) * (this.stance === "edge" ? 1.08 : 1);
    this.swing = this.swingMax;
    this.audio.swing();
    let hit = false;
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    for (const foe of this.foes) {
      if (!foe.alive) continue;
      if (!this.inArc(foe, reach, arc)) continue;
      this.damageFoe(foe, w.dmg * mul * stanceMul, fx, fz, w.knock, "steel");
      hit = true;
    }
    this.spawnSlash(finisher ? 1.35 : 1);
    if (hit) {
      this.audio.hit();
      this.hitstop = finisher ? 0.06 : 0.035;
      this.trauma = Math.min(1, this.trauma + (finisher ? 0.34 : 0.18));
    }
  }

  dodge(): void {
    if (!this.playing || this.paused || this.stamina < 26 || this.dodgeT > 0) return;
    this.stamina -= 26;
    this.dodgeT = 0.26;
    this.iframes = 0.2;
    const f = -Math.sin(this.yaw);
    const z = -Math.cos(this.yaw);
    this.dodgeVx = f;
    this.dodgeVz = z;
    this.audio.dodge();
  }

  cast(index: number): void {
    if (!this.playing || this.paused) return;
    const seal = SEALS[index];
    if (!seal || this.cds[index] > 0) return;
    const cost = this.weapon === "catalyst" ? seal.cost * 0.82 : seal.cost;
    if (this.energy < cost) {
      this.say("Not enough focus");
      return;
    }
    this.energy -= cost;
    this.cds[index] = seal.cd;
    this.audio.cast(280 + index * 28);
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    if (seal.kind === "heal") {
      this.hp = Math.min(this.hpMax, this.hp + 32);
      this.burst(this.x, this.y + 1.2, this.z, seal, 1.2, false);
      this.say("Halo knits");
      return;
    }
    if (seal.kind === "arc") {
      for (const foe of this.foes) {
        if (foe.alive && this.inArc(foe, 3.1, 1.35)) this.damageFoe(foe, seal.dmg, fx, fz, 2.2, seal.id);
      }
      this.spawnSlash(1.2, seal.id);
      return;
    }
    if (seal.kind === "step") {
      const dist = 6.2;
      const nx = this.x + fx * dist;
      const nz = this.z + fz * dist;
      if (this.canStand(nx, nz, 0.45)) {
        this.x = nx;
        this.z = nz;
      }
      this.iframes = Math.max(this.iframes, 0.12);
      for (const foe of this.foes) {
        if (!foe.alive) continue;
        if (Math.hypot(foe.x - this.x, foe.z - this.z) < 2.4) this.damageFoe(foe, seal.dmg, fx, fz, 1.4, seal.id);
      }
      this.burst(this.x, this.y + 1, this.z, seal, 1.4, false);
      return;
    }
    if (seal.kind === "chain") {
      const foe = this.nearest(14);
      if (!foe) {
        this.energy += cost * 0.5;
        this.cds[index] = 0.35;
        this.say("Bolt finds no one");
        return;
      }
      this.damageFoe(foe, seal.dmg, fx, fz, 1.2, seal.id);
      this.beam(this.x, this.y + 1.3, this.z, foe.x, foe.z, seal);
      return;
    }
    if (seal.kind === "nova" || seal.kind === "ring") {
      this.launch(seal, this.x, this.z, 0, 0, seal.kind === "nova" ? 3.4 : 4.2);
      return;
    }
    if (seal.kind === "snare") {
      this.launch(seal, this.x + fx * 5.5, this.z + fz * 5.5, 0, 0, 2.3);
      return;
    }
    const speed = seal.kind === "mark" ? 9 : 18;
    this.launch(seal, this.x + fx * 0.8, this.z + fz * 0.8, fx * speed, fz * speed, seal.kind === "mark" ? 0.7 : 0.45);
  }

  cycleWeapon(): void {
    const order: WeaponId[] = ["spear", "catalyst", "blade"];
    const i = order.indexOf(this.weapon);
    this.weapon = order[(i + 1) % order.length];
    this.syncWeapon();
    this.say(WEAPONS[this.weapon].name);
  }

  cycleStance(): void {
    const order: StanceId[] = ["edge", "ward", "stride"];
    const i = order.indexOf(this.stance);
    this.stance = order[(i + 1) % order.length];
    this.say(this.stance === "edge" ? "Edge" : this.stance === "ward" ? "Ward" : "Stride");
  }

  togglePause(): void {
    if (!this.playing || this.phase !== "play") return;
    this.paused = !this.paused;
    this.pushHud(1);
  }

  revive(): void {
    if (this.phase !== "dead") return;
    this.hp = this.hpMax;
    this.stamina = this.staminaMax;
    this.energy = this.energyMax;
    this.x = this.spawn.x;
    this.z = this.spawn.z;
    this.iframes = 1.2;
    this.playing = true;
    this.paused = false;
    this.phase = "play";
    this.say("The shore gives you back");
    this.pushHud(1);
  }

  resetRun(): void {
    for (const s of this.shrines) {
      s.kills = 0;
      s.done = false;
      s.wardenOut = false;
      s.respawn = 0;
      this.paintShrine(s, false);
    }
    for (const f of this.foes) this.removeFoe(f);
    this.foes.length = 0;
    this.seedFoes();
    this.score = 0;
    this.hp = this.hpMax;
    this.energy = this.energyMax;
    this.stamina = this.staminaMax;
    this.x = this.spawn.x;
    this.z = this.spawn.z;
    this.playing = true;
    this.paused = false;
    this.phase = "play";
    this.say("The shrines wake again");
    this.persist();
    this.pushHud(1);
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.abort.abort();
    this.kit.dispose();
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
    this.renderer.dispose();
    if (active === this) {
      active = null;
      delete window.__controlsTest;
    }
  }

  private frame(now: number): void {
    if (this.disposed) return;
    this.raf = requestAnimationFrame((t) => this.frame(t));
    const raw = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.time += raw;
    if (this.hitstop > 0) this.hitstop = Math.max(0, this.hitstop - raw);
    const frozen = this.hitstop > 0;
    const dt = frozen ? 0 : raw;

    if (!this.playing) {
      this.camYaw += raw * 0.08;
      this.kit.update(this.time, raw);
      this.updateCamera(raw);
      this.pushHud(raw);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (!this.paused && !frozen) {
      this.updatePlayer(dt);
      this.updateFoes(dt);
      this.updateFx(dt);
      this.updateMotes(dt);
      this.kit.update(this.time, dt);
      for (let i = 0; i < this.cds.length; i++) this.cds[i] = Math.max(0, this.cds[i] - dt);
      for (let i = this.foes.length - 1; i >= 0; i--) {
        if (!this.foes[i].alive) this.foes.splice(i, 1);
      }
    } else {
      this.kit.update(this.time, raw);
    }
    this.updateCamera(raw);
    this.poseHero(raw);
    this.pushHud(raw);
    this.renderer.render(this.scene, this.camera);
  }

  private updatePlayer(dt: number): void {
    this.iframes = Math.max(0, this.iframes - dt);
    this.atkCd = Math.max(0, this.atkCd - dt);
    this.swing = Math.max(0, this.swing - dt);
    this.comboTimer = Math.max(0, this.comboTimer - dt);
    if (this.comboTimer === 0) this.comboStep = 0;
    this.chainT = Math.max(0, this.chainT - dt);
    if (this.chainT === 0) this.chain = 0;
    this.toastT = Math.max(0, this.toastT - dt);
    if (this.toastT === 0) this.toast = "";

    const sprinting =
      !this.scripted &&
      (this.keys.has("ShiftLeft") || this.keys.has("ShiftRight")) &&
      this.stamina > 1;
    if (sprinting) this.stamina = Math.max(0, this.stamina - 22 * dt);
    else this.stamina = Math.min(this.staminaMax, this.stamina + 20 * dt);
    this.energy = Math.min(this.energyMax, this.energy + 11 * dt);

    let f = 0;
    let s = 0;
    if (this.scripted || !this.stickOn) {
      if (this.down("KeyW") || this.down("ArrowUp")) f += 1;
      if (this.down("KeyS") || this.down("ArrowDown")) f -= 1;
      if (this.down("KeyD") || this.down("ArrowRight")) s += 1;
      if (this.down("KeyA") || this.down("ArrowLeft")) s -= 1;
    } else {
      f = this.stickY;
      s = this.stickX;
    }
    if (Math.hypot(f, s) < 0.16) {
      f = 0;
      s = 0;
    } else {
      const inv = 1 / Math.max(1, Math.hypot(f, s));
      f *= inv;
      s *= inv;
    }

    const sin = Math.sin(this.camYaw);
    const cos = Math.cos(this.camYaw);
    const fx = -sin;
    const fz = -cos;
    const rx = cos;
    const rz = -sin;
    let mx = fx * f + rx * s;
    let mz = fz * f + rz * s;
    if (this.dodgeT > 0) {
      this.dodgeT -= dt;
      mx += this.dodgeVx * 1.65;
      mz += this.dodgeVz * 1.65;
    }
    const len = Math.hypot(mx, mz);
    let move = 0;
    if (len > 0.001) {
      mx /= len;
      mz /= len;
      const desired = Math.atan2(-mx, -mz);
      let diff = Math.atan2(Math.sin(desired - this.yaw), Math.cos(desired - this.yaw));
      const maxTurn = 9 * dt;
      diff = Math.max(-maxTurn, Math.min(maxTurn, diff));
      this.yaw += diff;
      const stride = this.stance === "stride" ? 1.16 : this.stance === "edge" ? 0.9 : 1;
      const base = sprinting ? 9.1 : 5.85;
      const h = sampleHeight(this.x, this.z);
      const wade = h < WATER_Y + 0.2 ? 0.62 : 1;
      move = base * stride * wade * Math.min(1, len);
      const nx = this.x + mx * move * dt;
      const nz = this.z + mz * move * dt;
      if (this.canStand(nx, nz, 0.42)) {
        this.x = nx;
        this.z = nz;
      } else if (this.canStand(nx, this.z, 0.42)) this.x = nx;
      else if (this.canStand(this.x, nz, 0.42)) this.z = nz;
    }
    this.speed = move;
    this.y = sampleHeight(this.x, this.z);
    if (this.speed > 0.8) this.gait += dt * this.speed * 1.7;

    const biome = biomeAt(this.x, this.z);
    const cd = Math.hypot(this.x - 46, this.z - 2);
    if (biome === "ash" && cd < 13 && this.y < 5.2) {
      this.heat += dt;
      if (this.heat > 0.45) {
        this.heat = 0;
        this.hurt(6, false);
        this.say("The caldera bites");
      }
    } else this.heat = 0;

    this.tintFog(biome, dt);
  }

  private updateFoes(dt: number): void {
    let tokens = 0;
    for (const f of this.foes) if (f.alive && f.token) tokens++;
    for (const shrine of this.shrines) {
      if (shrine.respawn > 0) {
        shrine.respawn -= dt;
        if (shrine.respawn <= 0 && !shrine.done) this.spawnFoe(shrine, "skirm");
      }
    }
    for (const f of this.foes) {
      if (!f.alive) continue;
      f.flash = Math.max(0, f.flash - dt);
      f.wet = Math.max(0, f.wet - dt);
      f.burn = Math.max(0, f.burn - dt);
      for (const mat of f.mats) {
        if (mat instanceof THREE.MeshLambertMaterial || mat instanceof THREE.MeshStandardMaterial) {
          mat.emissive.setHex(f.flash > 0 ? 0xfff2dd : 0x000000);
        }
      }
      if (f.stun > 0) {
        f.stun -= dt;
        f.token = false;
        this.placeFoe(f);
        continue;
      }
      const dx = this.x - f.x;
      const dz = this.z - f.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      let sx = dx / dist;
      let sz = dz / dist;
      if (f.kind === "caster" && dist < f.prefer) {
        sx *= -1;
        sz *= -1;
      }
      let sepX = 0;
      let sepZ = 0;
      for (const o of this.foes) {
        if (!o.alive || o === f) continue;
        const ox = f.x - o.x;
        const oz = f.z - o.z;
        const od = Math.hypot(ox, oz);
        if (od > 0.001 && od < 3.3) {
          sepX += ox / (od * od);
          sepZ += oz / (od * od);
        }
      }
      for (const solid of this.solids) {
        const ox = f.x - solid.x;
        const oz = f.z - solid.z;
        const od = Math.hypot(ox, oz);
        if (od > 0.001 && od < solid.r + 1.15) {
          sepX += (ox / od) * 1.5;
          sepZ += (oz / od) * 1.5;
        }
      }
      let mx = sx + sepX * 1.25;
      let mz = sz + sepZ * 1.25;
      const ml = Math.hypot(mx, mz) || 1;
      mx /= ml;
      mz /= ml;
      const chase = f.kind === "caster" ? dist > f.prefer || dist < f.prefer - 2 : dist > f.reach * 0.85;
      if (chase) {
        const nx = f.x + mx * f.speed * dt;
        const nz = f.z + mz * f.speed * dt;
        if (sampleHeight(nx, nz) > 0.15) {
          f.x = nx;
          f.z = nz;
        }
      }
      f.yaw = Math.atan2(-(dx / dist), -(dz / dist));
      this.placeFoe(f);
      f.cooldown -= dt;
      if (f.kind === "caster") {
        if (dist < 16 && dist > 5.5 && f.cooldown <= 0) {
          this.enemyBolt(f);
          f.cooldown = 2.65;
        }
      } else if (dist < f.reach) {
        if (!f.token && tokens < 2 && f.cooldown <= 0) {
          f.token = true;
          f.wind = f.kind === "warden" ? 0.52 : 0.38;
          tokens++;
        }
      } else if (f.token && dist > f.reach + 1.8) {
        f.token = false;
        f.wind = 0;
      }
      if (f.token && f.wind > 0) {
        f.wind -= dt;
        if (f.wind <= 0) {
          f.token = false;
          f.cooldown = f.kind === "warden" ? 1.55 : 1.12;
          if (dist < f.reach + 0.35) this.hurt(f.dmg, true);
        }
      }
    }
  }

  private updateFx(dt: number): void {
    for (const fx of this.fxPool) {
      if (!fx.active) continue;
      fx.life -= dt;
      if (fx.homing) {
        const foe = this.nearest(18);
        if (foe) {
          const dx = foe.x - fx.mesh.position.x;
          const dz = foe.z - fx.mesh.position.z;
          const dl = Math.hypot(dx, dz) || 1;
          fx.vx += (dx / dl) * 18 * dt;
          fx.vz += (dz / dl) * 18 * dt;
          const sp = Math.hypot(fx.vx, fx.vz) || 1;
          const cap = 12;
          if (sp > cap) {
            fx.vx = (fx.vx / sp) * cap;
            fx.vz = (fx.vz / sp) * cap;
          }
        }
      }
      fx.mesh.position.x += fx.vx * dt;
      fx.mesh.position.z += fx.vz * dt;
      const lifeT = 1 - Math.max(0, fx.life) / fx.max;
      const scale = 1 + fx.grow * lifeT;
      fx.mesh.scale.setScalar(scale);
      const mat = fx.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, fx.life / fx.max) * 0.9;
      if (fx.kind === "ring" || fx.kind === "nova" || fx.kind === "snare") {
        fx.tick -= dt;
        const r = fx.radius * scale;
        if (fx.tick <= 0) {
          fx.tick = fx.kind === "snare" ? 0.42 : 10;
          for (const foe of this.foes) {
            if (!foe.alive || fx.hits.has(foe.id)) continue;
            if (Math.hypot(foe.x - fx.mesh.position.x, foe.z - fx.mesh.position.z) < r + foe.radius) {
              if (fx.kind !== "snare") fx.hits.add(foe.id);
              this.damageFoe(foe, fx.dmg, 0, 0, 1.2, fx.element);
            }
          }
        }
      } else if (fx.friendly) {
        for (const foe of this.foes) {
          if (!foe.alive || fx.hits.has(foe.id)) continue;
          if (Math.hypot(foe.x - fx.mesh.position.x, foe.z - fx.mesh.position.z) < fx.radius + foe.radius) {
            fx.hits.add(foe.id);
            const dl = Math.hypot(fx.vx, fx.vz) || 1;
            this.damageFoe(foe, fx.dmg, fx.vx / dl, fx.vz / dl, 1.6, fx.element);
            fx.life = 0;
          }
        }
      } else if (Math.hypot(this.x - fx.mesh.position.x, this.z - fx.mesh.position.z) < fx.radius + 0.45) {
        this.hurt(fx.dmg, true);
        fx.life = 0;
      }
      if (fx.life <= 0) {
        fx.active = false;
        fx.mesh.visible = false;
      }
    }
  }

  private updateMotes(dt: number): void {
    for (const mote of this.motes) {
      mote.t += dt;
      if (!mote.alive) {
        if (mote.t > 12) {
          mote.alive = true;
          mote.mesh.visible = true;
          mote.t = 0;
        }
        continue;
      }
      mote.mesh.rotation.y += dt * 1.8;
      mote.mesh.position.y = sampleHeight(mote.mesh.position.x, mote.mesh.position.z) + 0.7 + Math.sin(mote.t * 2.4) * 0.08;
      if (Math.hypot(mote.mesh.position.x - this.x, mote.mesh.position.z - this.z) < 1.25) {
        if (mote.kind === "hp") this.hp = Math.min(this.hpMax, this.hp + 22);
        else this.energy = Math.min(this.energyMax, this.energy + 28);
        mote.alive = false;
        mote.mesh.visible = false;
        mote.t = 0;
        this.audio.cast(520);
      }
    }
  }

  private updateCamera(raw: number): void {
    const dist = this.quality === "low" ? 6.3 : 7.1;
    const horiz = Math.cos(this.camPitch) * dist;
    const lift = Math.sin(this.camPitch) * dist;
    this.camDesired.set(
      this.x + Math.sin(this.camYaw) * horiz,
      this.y + 1.2 + lift,
      this.z + Math.cos(this.camYaw) * horiz,
    );
    const ground = sampleHeight(this.camDesired.x, this.camDesired.z) + 0.8;
    if (this.camDesired.y < ground) this.camDesired.y = ground;
    const k = 1 - Math.exp(-8 * raw);
    this.camPos.lerp(this.camDesired, k);
    this.trauma = Math.max(0, this.trauma - raw * 1.7);
    const amp = this.reduceMotion ? 0 : this.trauma * this.trauma;
    this.shake.set(
      Math.sin(this.time * 33) * amp * 0.32,
      Math.sin(this.time * 27) * amp * 0.18,
      Math.cos(this.time * 24) * amp * 0.32,
    );
    this.camera.position.copy(this.camPos).add(this.shake);
    this.camera.lookAt(this.x, this.y + 1.15, this.z);
    if (this.sun) {
      this.sun.position.set(this.x + 18, this.y + 28, this.z + 10);
      this.sun.target.position.set(this.x, this.y, this.z);
      this.sun.target.updateMatrixWorld();
    }
  }

  private poseHero(raw: number): void {
    if (!this.hero || !this.hand || !this.legL || !this.legR) return;
    this.hero.position.set(this.x, this.y, this.z);
    this.hero.rotation.y = this.yaw + Math.PI;
    const bob = this.speed > 0.4 ? Math.sin(this.gait) * 0.55 : 0;
    this.legL.rotation.x = bob;
    this.legR.rotation.x = -bob;
    const swingT = this.swingMax > 0 ? this.swing / this.swingMax : 0;
    const ang = Math.sin((1 - swingT) * Math.PI);
    this.hand.rotation.x = -0.5 - ang * 1.35;
    this.hand.rotation.z = ang * 0.35;
    void raw;
  }

  private tintFog(biome: BiomeId, dt: number): void {
    const target = biome === "ash" ? this.fogAsh : biome === "grove" ? this.fogGrove : this.fogTide;
    this.fogCol.lerp(target, 1 - Math.exp(-1.4 * dt));
    if (this.scene.fog instanceof THREE.Fog) this.scene.fog.color.copy(this.fogCol);
    this.kit.setFog(this.fogCol);
  }

  private spawnHero(): void {
    if (this.hero) {
      this.scene.remove(this.hero);
      this.hero.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry && mesh.userData.ownGeo) mesh.geometry.dispose();
        if (mesh.material && mesh.userData.ownMat) {
          const mat = mesh.material as THREE.Material;
          mat.dispose();
        }
      });
    }
    const lineage = lineageById(this.spec.lineage);
    const cloth = new THREE.MeshStandardMaterial({
      color: lineage.cloth,
      roughness: 0.72,
      metalness: 0.08,
    });
    const skin = new THREE.MeshStandardMaterial({ color: "#d7b39a", roughness: 0.62 });
    const trim = new THREE.MeshStandardMaterial({
      color: lineage.trim,
      roughness: 0.38,
      metalness: 0.42,
    });
    this.clothMat = cloth;
    const g = new THREE.Group();
    const shade = new THREE.Mesh(
      new THREE.CircleGeometry(0.48, 16),
      new THREE.MeshBasicMaterial({ color: "#0c1210", transparent: true, opacity: 0.4, depthWrite: false }),
    );
    shade.rotation.x = -Math.PI / 2;
    shade.position.y = 0.035;
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.38, 4, 8), cloth);
    torso.position.y = 1.18;
    torso.castShadow = true;
    const shoulders = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.12, 0.26), cloth);
    shoulders.position.y = 1.4;
    shoulders.castShadow = true;
    const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 0.5, 8), cloth);
    hem.position.y = 0.8;
    hem.castShadow = true;
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.03, 6, 12), trim);
    belt.rotation.x = Math.PI / 2;
    belt.position.y = 1.02;
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.23, 12, 10), cloth);
    hood.scale.set(1.02, 1.08, 1.08);
    hood.position.set(0, 1.66, -0.03);
    hood.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), skin);
    head.position.set(0, 1.64, 0.1);
    head.castShadow = true;
    const off = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.26, 3, 6), cloth);
    off.position.set(0.3, 1.16, 0.02);
    off.rotation.z = 0.4;
    off.castShadow = true;
    const legL = new THREE.Group();
    const legR = new THREE.Group();
    const legGeo = new THREE.CapsuleGeometry(0.07, 0.36, 3, 6);
    const bootGeo = new THREE.BoxGeometry(0.12, 0.08, 0.2);
    const lMesh = new THREE.Mesh(legGeo, cloth);
    lMesh.position.y = -0.28;
    const rMesh = new THREE.Mesh(legGeo, cloth);
    rMesh.position.y = -0.28;
    const lBoot = new THREE.Mesh(bootGeo, trim);
    lBoot.position.set(0, -0.5, 0.03);
    const rBoot = new THREE.Mesh(bootGeo, trim);
    rBoot.position.set(0, -0.5, 0.03);
    legL.add(lMesh, lBoot);
    legR.add(rMesh, rBoot);
    legL.position.set(-0.12, 0.74, 0);
    legR.position.set(0.12, 0.74, 0);
    const hand = new THREE.Group();
    hand.position.set(-0.4, 1.22, 0.1);
    const weapons = this.buildWeapons(trim, cloth);
    for (const id of Object.keys(weapons) as WeaponId[]) hand.add(weapons[id]);
    g.add(shade, torso, shoulders, hem, belt, hood, head, off, legL, legR, hand);
    this.hero = g;
    this.hand = hand;
    this.legL = legL;
    this.legR = legR;
    this.weaponMeshes = weapons;
    this.scene.add(g);
    this.syncWeapon();
  }

  private buildWeapons(trim: THREE.Material, cloth: THREE.Material): Record<WeaponId, THREE.Group> {
    const make = (parts: THREE.Mesh[]): THREE.Group => {
      const g = new THREE.Group();
      for (const p of parts) g.add(p);
      return g;
    };
    const wood = new THREE.MeshStandardMaterial({ color: "#3a2a22", roughness: 0.78 });
    const glow = new THREE.MeshStandardMaterial({
      color: "#f3e2b0",
      emissive: "#e0b15a",
      emissiveIntensity: 0.7,
      roughness: 0.28,
      metalness: 0.35,
    });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 1.75, 6), wood);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.z = 0.55;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.38, 6), trim);
    tip.rotation.x = Math.PI / 2;
    tip.position.z = 1.48;
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.035, 0.045), trim);
    guard.position.z = 1.24;
    const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.036, 1.5, 6), wood);
    staff.rotation.x = Math.PI / 2;
    staff.position.z = 0.42;
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), glow);
    gem.position.z = 1.2;
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.26, 6), wood);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.2, 1.12), trim);
    blade.position.set(0, 0.02, 0.72);
    return {
      spear: make([shaft, tip, guard]),
      catalyst: make([staff, gem]),
      blade: make([grip, blade]),
    };
  }

  private syncWeapon(): void {
    if (!this.weaponMeshes) return;
    for (const id of Object.keys(this.weaponMeshes) as WeaponId[]) {
      this.weaponMeshes[id].visible = id === this.weapon;
    }
  }

  private seedFoes(): void {
    for (const shrine of this.shrines) {
      this.spawnFoe(shrine, "skirm");
      this.spawnFoe(shrine, shrine.biome === "ash" ? "caster" : "skirm");
      this.spawnFoe(shrine, "skirm");
    }
  }

  private spawnFoe(shrine: ShrineState, kind: FoeKind): void {
    const angle = Math.random() * Math.PI * 2;
    const dist = 4.5 + Math.random() * 3.5;
    let x = shrine.x + Math.cos(angle) * dist;
    let z = shrine.z + Math.sin(angle) * dist;
    if (!this.canStand(x, z, 0.4)) {
      x = shrine.x + 3.5;
      z = shrine.z + 2.2;
    }
    const color = shrine.biome === "ash" ? "#6a342c" : shrine.biome === "grove" ? "#243f2c" : "#163e48";
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.74, metalness: 0.06 });
    const skin = new THREE.MeshStandardMaterial({ color: "#e4cbb0", roughness: 0.58 });
    const mark = new THREE.MeshStandardMaterial({
      color: shrine.biome === "ash" ? "#e0b15a" : shrine.biome === "grove" ? "#d5e2c4" : "#8fd0d8",
      emissive: shrine.biome === "ash" ? "#c85a32" : "#14343c",
      emissiveIntensity: 0.28,
      roughness: 0.42,
    });
    const root = new THREE.Group();
    const scale = kind === "warden" ? 1.34 : kind === "caster" ? 0.9 : 1;
    const cast = this.quality === "high";
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2 * scale, 0.46 * scale, 4, 8), mat);
    body.position.y = 0.9 * scale;
    body.castShadow = cast;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15 * scale, 10, 8), skin);
    head.position.y = 1.38 * scale;
    head.castShadow = cast;
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.2 * scale, 0.05 * scale, 0.06), mat);
    brow.position.set(0, 1.42 * scale, 0.11 * scale);
    const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.5 * scale, 0.07, 0.14), mark);
    pauldron.position.y = 1.18 * scale;
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.4 * scale, 12),
      new THREE.MeshBasicMaterial({ color: "#0c1210", transparent: true, opacity: 0.38, depthWrite: false }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.04;
    root.add(shadow, body, head, brow, pauldron);
    const mats = [mat, skin, mark, shadow.material as THREE.Material];
    if (kind === "warden") {
      const hornMat = new THREE.MeshLambertMaterial({ color: "#e7d7b0" });
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.35, 5), hornMat);
      horn.position.y = 1.45 * scale;
      root.add(horn);
      mats.push(hornMat);
    }
    if (kind === "caster") {
      const coreMat = new THREE.MeshLambertMaterial({ color: "#f0d78c", emissive: "#c85a32", emissiveIntensity: 0.4 });
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), coreMat);
      core.position.y = 1.62 * scale;
      root.add(core);
      mats.push(coreMat);
    }
    const foe: Foe = {
      id: this.nextId++,
      kind,
      shrine: shrine.id,
      root,
      mats,
      hp: kind === "warden" ? 120 : kind === "caster" ? 30 : 40,
      max: kind === "warden" ? 120 : kind === "caster" ? 30 : 40,
      poise: kind === "warden" ? 46 : 22,
      maxPoise: kind === "warden" ? 46 : 22,
      speed: kind === "warden" ? 2.5 : kind === "caster" ? 2.7 : 3.15,
      reach: kind === "warden" ? 2.15 : 1.65,
      prefer: kind === "caster" ? 10 : 1.45,
      dmg: kind === "warden" ? 16 : kind === "caster" ? 7 : 8,
      radius: kind === "warden" ? 0.62 : 0.42,
      x,
      z,
      yaw: 0,
      cooldown: 0.6 + Math.random(),
      stun: 0,
      wind: 0,
      token: false,
      flash: 0,
      wet: 0,
      burn: 0,
      alive: true,
    };
    this.placeFoe(foe);
    this.scene.add(root);
    this.foes.push(foe);
  }

  private placeFoe(f: Foe): void {
    const h = sampleHeight(f.x, f.z);
    f.root.position.set(f.x, h, f.z);
    f.root.rotation.y = f.yaw + Math.PI;
  }

  private removeFoe(f: Foe): void {
    f.alive = false;
    this.scene.remove(f.root);
    for (const mat of f.mats) mat.dispose();
  }

  private damageFoe(f: Foe, amount: number, dx: number, dz: number, knock: number, element: string): void {
    if (!f.alive) return;
    let dealt = amount;
    if (element === "bolt" && f.wet > 0) {
      dealt += 8;
      this.say("Conduction");
    }
    if (element === "rime" && f.burn > 0) {
      dealt += 10;
      this.say("Thermal shock");
    }
    if (element === "tide") f.wet = 4.5;
    if (element === "flame") f.burn = 4.5;
    f.hp -= dealt;
    f.poise -= dealt;
    f.flash = 0.08;
    f.x += dx * knock * 0.18;
    f.z += dz * knock * 0.18;
    if (f.poise <= 0) {
      f.stun = f.kind === "warden" ? 0.7 : 0.95;
      f.poise = f.maxPoise;
      f.token = false;
    }
    if (f.hp <= 0) this.killFoe(f);
  }

  private killFoe(f: Foe): void {
    const shrine = this.shrines.find((s) => s.id === f.shrine);
    this.removeFoe(f);
    this.chain += 1;
    this.chainT = 3.2;
    this.score += (f.kind === "warden" ? 260 : 80) + this.chain * 10;
    this.best = Math.max(this.best, this.score);
    if (!shrine || shrine.done) return;
    shrine.kills += 1;
    if (shrine.kills >= shrine.need) {
      shrine.done = true;
      shrine.wardenOut = false;
      this.hp = Math.min(this.hpMax, this.hp + 34);
      this.paintShrine(shrine, true);
      this.audio.shrine();
      this.say(`${shrine.name} holds`);
      for (const other of this.foes) {
        if (other.alive && other.shrine === shrine.id) this.removeFoe(other);
      }
      this.persist();
      if (this.shrines.every((s) => s.done)) this.win();
      return;
    }
    if (shrine.kills === shrine.need - 1 && !shrine.wardenOut) {
      shrine.wardenOut = true;
      this.spawnFoe(shrine, "warden");
      this.say(`Warden of ${shrine.name}`);
      return;
    }
    const alive = this.foes.filter((o) => o.alive && o.shrine === shrine.id).length;
    if (alive < 3) shrine.respawn = 1.35;
  }

  private paintShrine(shrine: ShrineState, done: boolean): void {
    const view = this.kit.shrines.find((s) => s.id === shrine.id);
    if (!view) return;
    const mat = view.crystal.material as THREE.MeshStandardMaterial;
    if (done) {
      mat.color.set("#e7d7a8");
      mat.emissive.set("#c6a15a");
      mat.emissiveIntensity = 0.9;
    }
  }

  private hurt(amount: number, honorIframes: boolean): void {
    if (!this.playing || this.phase !== "play") return;
    if (honorIframes && this.iframes > 0) return;
    const taken = this.stance === "ward" ? amount * 0.72 : amount;
    this.hp -= taken;
    this.trauma = Math.min(1, this.trauma + 0.3);
    this.hitstop = 0.045;
    this.audio.hurt();
    if (this.hp <= 0) {
      this.hp = 0;
      this.phase = "dead";
      this.playing = false;
      this.audio.die();
      this.persist();
      this.pushHud(1);
    }
  }

  private win(): void {
    this.phase = "won";
    this.playing = false;
    this.best = Math.max(this.best, this.score);
    this.audio.win();
    this.say("The triad holds");
    this.persist();
    this.pushHud(1);
  }

  private inArc(f: Foe, reach: number, arc: number): boolean {
    const dx = f.x - this.x;
    const dz = f.z - this.z;
    const dist = Math.hypot(dx, dz);
    if (dist > reach + f.radius) return false;
    if (dist < 0.001) return true;
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const dot = (dx / dist) * fx + (dz / dist) * fz;
    const ang = Math.acos(Math.min(1, Math.max(-1, dot)));
    return ang < arc * 0.5;
  }

  private nearest(range: number): Foe | null {
    let best: Foe | null = null;
    let bestD = range;
    for (const f of this.foes) {
      if (!f.alive) continue;
      const d = Math.hypot(f.x - this.x, f.z - this.z);
      if (d < bestD) {
        bestD = d;
        best = f;
      }
    }
    return best;
  }

  private canStand(x: number, z: number, radius: number): boolean {
    if (Math.hypot(x, z) > 112) return false;
    const h = sampleHeight(x, z);
    if (h < -0.05) return false;
    if (Math.hypot(x - 46, z - 2) < 7.6 && h < 4) return false;
    for (const s of this.solids) {
      if (Math.hypot(x - s.x, z - s.z) < s.r + radius) return false;
    }
    return true;
  }

  private buildFxPool(): void {
    const geo = new THREE.SphereGeometry(0.28, 10, 8);
    const ring = new THREE.RingGeometry(0.45, 0.62, 24);
    ring.rotateX(-Math.PI / 2);
    const bolt = new THREE.CylinderGeometry(0.07, 0.07, 1.15, 6);
    bolt.rotateX(Math.PI / 2);
    for (let i = 0; i < 36; i++) {
      const kind = i < 14 ? "orb" : i < 24 ? "ring" : "bolt";
      const mesh = new THREE.Mesh(
        kind === "ring" ? ring : kind === "bolt" ? bolt : geo,
        new THREE.MeshBasicMaterial({
          color: "#ffffff",
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
        }),
      );
      mesh.visible = false;
      mesh.renderOrder = 3;
      this.scene.add(mesh);
      this.fxPool.push({
        mesh,
        life: 0,
        max: 1,
        kind: "orb",
        vx: 0,
        vz: 0,
        dmg: 0,
        radius: 0.5,
        grow: 0,
        friendly: true,
        homing: false,
        element: "",
        active: false,
        tick: 0,
        hits: new Set(),
      });
    }
  }

  private acquire(): Fx | null {
    return this.fxPool.find((f) => !f.active) ?? null;
  }

  private colorOf(id: string): string {
    if (id === "steel") return "#e7d7b0";
    if (id === "flame") return "#e07a3d";
    if (id === "tide") return "#3aa8c2";
    if (id === "gale") return "#d5e2c4";
    if (id === "stone") return "#c6a15a";
    if (id === "bolt") return "#f0d78c";
    if (id === "rime") return "#d5e7ef";
    if (id === "halo") return "#f3ead2";
    if (id === "umbra") return "#8a7e9a";
    if (id === "verdant") return "#6e9a5e";
    return "#e7d7b0";
  }

  private launch(seal: SealDef, x: number, z: number, vx: number, vz: number, radius: number): void {
    const fx = this.acquire();
    if (!fx) return;
    fx.active = true;
    fx.hits.clear();
    fx.kind = seal.kind;
    fx.element = seal.id;
    fx.friendly = true;
    fx.homing = seal.kind === "mark";
    fx.vx = vx;
    fx.vz = vz;
    fx.dmg = seal.dmg;
    fx.radius = radius;
    fx.grow = seal.kind === "lance" || seal.kind === "mark" ? 0.2 : 1.8;
    fx.max = seal.kind === "snare" ? 2.6 : seal.kind === "lance" ? 1.15 : 0.85;
    fx.life = fx.max;
    fx.tick = 0.05;
    fx.mesh.visible = true;
    fx.mesh.position.set(x, sampleHeight(x, z) + (seal.kind === "ring" || seal.kind === "snare" ? 0.25 : 1.15), z);
    fx.mesh.scale.setScalar(1);
    (fx.mesh.material as THREE.MeshBasicMaterial).color.set(this.colorOf(seal.id));
    (fx.mesh.material as THREE.MeshBasicMaterial).opacity = 0.9;
  }

  private burst(x: number, y: number, z: number, seal: SealDef, radius: number, damaging: boolean): void {
    const fx = this.acquire();
    if (!fx) return;
    fx.active = true;
    fx.hits.clear();
    fx.kind = damaging ? "nova" : "orb";
    fx.element = seal.id;
    fx.friendly = true;
    fx.homing = false;
    fx.vx = 0;
    fx.vz = 0;
    fx.dmg = damaging ? seal.dmg : 0;
    fx.radius = radius;
    fx.grow = 1.4;
    fx.max = 0.45;
    fx.life = fx.max;
    fx.tick = 10;
    fx.mesh.visible = true;
    fx.mesh.position.set(x, y, z);
    (fx.mesh.material as THREE.MeshBasicMaterial).color.set(this.colorOf(seal.id));
  }

  private beam(x: number, y: number, z: number, tx: number, tz: number, seal: SealDef): void {
    const fx = this.acquire();
    if (!fx) return;
    fx.active = true;
    fx.hits.clear();
    fx.kind = "orb";
    fx.friendly = true;
    fx.homing = false;
    fx.vx = 0;
    fx.vz = 0;
    fx.dmg = 0;
    fx.radius = 0.2;
    fx.grow = 0.4;
    fx.max = 0.22;
    fx.life = fx.max;
    fx.tick = 10;
    fx.element = seal.id;
    fx.mesh.visible = true;
    fx.mesh.position.set((x + tx) * 0.5, y, (z + tz) * 0.5);
    fx.mesh.scale.set(0.4, 0.4, Math.max(0.4, Math.hypot(tx - x, tz - z)));
    (fx.mesh.material as THREE.MeshBasicMaterial).color.set(this.colorOf(seal.id));
  }

  private spawnSlash(scale: number, element = "steel"): void {
    const fx = this.acquire();
    if (!fx) return;
    const f = -Math.sin(this.yaw);
    const z = -Math.cos(this.yaw);
    fx.active = true;
    fx.hits.clear();
    fx.kind = "orb";
    fx.friendly = true;
    fx.homing = false;
    fx.vx = 0;
    fx.vz = 0;
    fx.dmg = 0;
    fx.radius = 0.2;
    fx.grow = 0.5;
    fx.max = 0.16;
    fx.life = fx.max;
    fx.tick = 10;
    fx.element = element;
    fx.mesh.visible = true;
    fx.mesh.position.set(this.x + f * 1.15, this.y + 1.05, this.z + z * 1.15);
    fx.mesh.scale.setScalar(scale);
    (fx.mesh.material as THREE.MeshBasicMaterial).color.set(this.colorOf(element));
  }

  private enemyBolt(f: Foe): void {
    const fx = this.acquire();
    if (!fx) return;
    const dx = this.x - f.x;
    const dz = this.z - f.z;
    const dl = Math.hypot(dx, dz) || 1;
    fx.active = true;
    fx.hits.clear();
    fx.kind = "bolt";
    fx.friendly = false;
    fx.homing = false;
    fx.vx = (dx / dl) * 8.5;
    fx.vz = (dz / dl) * 8.5;
    fx.dmg = f.dmg;
    fx.radius = 0.38;
    fx.grow = 0;
    fx.max = 2.2;
    fx.life = fx.max;
    fx.tick = 10;
    fx.element = "cinder";
    fx.mesh.visible = true;
    fx.mesh.position.set(f.x, sampleHeight(f.x, f.z) + 1.1, f.z);
    (fx.mesh.material as THREE.MeshBasicMaterial).color.set("#e07a3d");
  }

  private buildMotes(): void {
    const spots: [number, number, "hp" | "en"][] = [
      [4, 46, "hp"],
      [-12, 40, "en"],
      [22, 36, "hp"],
      [-22, 22, "en"],
      [34, 24, "hp"],
      [-6, 18, "en"],
    ];
    const geo = new THREE.SphereGeometry(0.22, 8, 8);
    for (const [x, z, kind] of spots) {
      const mesh = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({ color: kind === "hp" ? "#d7f0d4" : "#c6e4ee" }),
      );
      mesh.position.set(x, sampleHeight(x, z) + 0.7, z);
      this.scene.add(mesh);
      this.motes.push({ mesh, kind, t: 0, alive: true });
    }
  }

  private applySave(save: RealmSave): void {
    this.loadedSave = save;
    for (const shrine of this.shrines) {
      const row = save.shrines[shrine.id];
      if (!row) continue;
      shrine.kills = row.kills;
      shrine.done = row.done;
      shrine.wardenOut = row.kills >= shrine.need - 1 && !row.done;
      if (row.done) {
        this.paintShrine(shrine, true);
        for (const f of this.foes) if (f.shrine === shrine.id && f.alive) this.removeFoe(f);
      }
    }
  }

  private persist(): void {
    const prev = readSave();
    const shrines: RealmSave["shrines"] = {};
    for (const s of this.shrines) shrines[s.id] = { kills: s.kills, done: s.done };
    writeSave({
      v: 1,
      name: this.spec.name,
      lineage: this.spec.lineage,
      weapon: this.weapon,
      stance: this.stance,
      shrines,
      score: this.score,
      best: Math.max(this.best, prev?.best ?? 0, this.score),
    });
  }

  private say(text: string): void {
    this.toast = text;
    this.toastT = 2.2;
  }

  private down(code: string): boolean {
    if (this.scripted) return this.scripted.has(code);
    return this.keys.has(code);
  }

  private hint(): string {
    if (this.phase === "dead") return "The shore will take you back.";
    if (this.phase === "won") return "Three shrines hold. Walk it again if you want the fight.";
    const open = this.shrines.find((s) => !s.done);
    if (!open) return "The triad holds.";
    return `${open.name} ${open.kills}/${open.need}`;
  }

  private pushHud(raw: number): void {
    const live = this.playing && this.phase === "play" && !this.paused;
    this.renderer.domElement.style.pointerEvents = live ? "auto" : "none";
    this.hudAcc += raw;
    if (this.hudAcc < 0.12) return;
    this.hudAcc = 0;
    const biome = biomeAt(this.x, this.z);
    const snap: HudSnap = {
      phase: this.phase,
      paused: this.paused,
      name: this.spec.name,
      lineage: this.spec.lineage,
      hp: Math.max(0, this.hp),
      hpMax: this.hpMax,
      stamina: this.stamina,
      staminaMax: this.staminaMax,
      energy: this.energy,
      energyMax: this.energyMax,
      weaponId: this.weapon,
      weaponName: WEAPONS[this.weapon].name,
      stance: this.stance,
      biome,
      biomeLabel: BIOME_LABEL[biome],
      shrines: this.shrines.map((s) => ({
        id: s.id,
        name: s.name,
        kills: s.kills,
        need: s.need,
        done: s.done,
      })),
      score: this.score,
      best: this.best,
      chain: this.chain,
      comboStep: this.comboStep,
      comboLive: this.comboTimer > 0,
      px: this.x,
      pz: this.z,
      cds: this.cds.slice(),
      toast: this.toast,
      hint: this.hint(),
    };
    this.onHud(snap);
  }

  private resize(): void {
    const canvas = this.renderer.domElement;
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  private bindInput(canvas: HTMLCanvasElement): void {
    const opt = { signal: this.abort.signal };
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
        this.keys.add(e.code);
        if (MOVE.has(e.code) || e.code === "Space") e.preventDefault();
        if (e.repeat) return;
        this.audio.unlock();
        if (e.code === "Space") this.dodge();
        else if (e.code === "KeyJ" || e.code === "KeyF") this.attack();
        else if (e.code === "KeyR") this.cycleWeapon();
        else if (e.code === "KeyV") this.cycleStance();
        else if (e.code === "Escape") this.togglePause();
        else if (e.code.startsWith("Digit")) {
          const n = Number(e.code.slice(5));
          if (n >= 1 && n <= 9) this.cast(n - 1);
        }
      },
      opt,
    );
    window.addEventListener("keyup", (e) => this.keys.delete(e.code), opt);
    window.addEventListener("blur", () => this.keys.clear(), opt);
    window.addEventListener("resize", () => this.resize(), opt);
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(canvas);
    this.abort.signal.addEventListener("abort", () => ro.disconnect());

    canvas.addEventListener(
      "pointerdown",
      (e) => {
        if (e.button !== 0) return;
        this.audio.unlock();
        this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
        this.pointer = { x: e.clientX, y: e.clientY };
        canvas.setPointerCapture(e.pointerId);
      },
      opt,
    );
    canvas.addEventListener(
      "pointermove",
      (e) => {
        if (!this.drag || this.drag.id !== e.pointerId) return;
        const dx = e.clientX - this.pointer.x;
        const dy = e.clientY - this.pointer.y;
        this.pointer.x = e.clientX;
        this.pointer.y = e.clientY;
        if (Math.hypot(e.clientX - this.drag.x, e.clientY - this.drag.y) > 5) this.drag.moved = true;
        this.camYaw -= dx * 0.005;
        this.camPitch = Math.max(0.18, Math.min(1.05, this.camPitch - dy * 0.0035));
      },
      opt,
    );
    canvas.addEventListener(
      "pointerup",
      (e) => {
        if (!this.drag || this.drag.id !== e.pointerId) return;
        const tap = !this.drag.moved && e.pointerType !== "touch";
        this.drag = null;
        if (tap) this.attack();
      },
      opt,
    );
  }
}
