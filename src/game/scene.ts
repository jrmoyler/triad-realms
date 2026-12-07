import * as THREE from "three";
import { SHRINES } from "./content";
import { biomeAt, sampleHeight, valueNoise, WATER_Y } from "./noise";

export type Solid = { x: number; z: number; r: number };

export type ShrineView = {
  id: string;
  crystal: THREE.Mesh;
  ring: THREE.Mesh;
  baseY: number;
};

export type IslandKit = {
  solids: Solid[];
  shrines: ShrineView[];
  update: (time: number, dt: number) => void;
  setFog: (color: THREE.Color) => void;
  dispose: () => void;
};

const WATER_VERT = /* glsl */ `
uniform float uTime;
varying float vH;
varying vec3 vPos;
void main() {
  vec3 p = position;
  float w1 = sin(p.x * 0.065 + uTime * 1.05) * cos(p.y * 0.047 + uTime * 0.35);
  float w2 = sin(p.y * 0.102 - uTime * 0.82 + p.x * 0.02);
  float w3 = sin((p.x + p.y) * 0.15 + uTime * 1.55);
  float h = w1 * 0.32 + w2 * 0.2 + w3 * 0.07;
  p.z += h;
  vH = h;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const WATER_FRAG = /* glsl */ `
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uFoam;
uniform vec3 uFog;
uniform float uTime;
varying float vH;
varying vec3 vPos;
void main() {
  float crest = smoothstep(0.18, 0.46, vH);
  float mid = clamp(vH * 2.1 + 0.48, 0.0, 1.0);
  vec3 col = mix(uDeep, uShallow, mid);
  float spark = sin(vPos.x * 2.4 + uTime * 2.6) * sin(vPos.z * 2.2 - uTime * 2.1);
  col += vec3(0.16, 0.18, 0.14) * smoothstep(0.78, 1.0, spark);
  col = mix(col, uFoam, crest * 0.78);
  float fogF = smoothstep(36.0, 150.0, length(vPos - cameraPosition));
  col = mix(col, uFog, fogF);
  gl_FragColor = vec4(col, mix(0.9, 0.25, fogF));
}
`;

const MAGMA_VERT = /* glsl */ `
uniform float uTime;
varying float vH;
varying vec3 vPos;
void main() {
  vec3 p = position;
  float h = sin(p.x * 0.55 + uTime * 0.55) * 0.18 + cos(p.y * 0.48 - uTime * 0.4) * 0.14;
  p.z += h;
  vH = h;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const MAGMA_FRAG = /* glsl */ `
uniform float uTime;
varying float vH;
varying vec3 vPos;
void main() {
  float crack = smoothstep(0.08, -0.08, vH);
  vec3 crust = vec3(0.28, 0.1, 0.06);
  vec3 hot = vec3(1.0, 0.42, 0.08);
  vec3 col = mix(crust, hot, crack);
  float pulse = 0.85 + 0.15 * sin(uTime * 2.2 + vPos.x * 0.4);
  col *= pulse;
  gl_FragColor = vec4(col, 0.96);
}
`;

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function paint(hex: string, into: THREE.Color): void {
  into.set(hex);
}

export function buildIsland(scene: THREE.Scene, quality: "high" | "low"): IslandKit {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  const seg = quality === "high" ? 96 : 60;
  const geo = track(new THREE.PlaneGeometry(250, 250, seg, seg));
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const tideLo = new THREE.Color("#2a5c3c");
  const tideHi = new THREE.Color("#5e8a4e");
  const groveLo = new THREE.Color("#234a34");
  const groveHi = new THREE.Color("#3f6b48");
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = sampleHeight(x, z);
    pos.setY(i, h);
    const biome = biomeAt(x, z);
    const slope = Math.abs(sampleHeight(x + 1.4, z) - h) + Math.abs(sampleHeight(x, z + 1.4) - h);
    const tint = new THREE.Color();
    const n = valueNoise(x * 0.08, z * 0.08);
    if (h < WATER_Y + 0.4) paint("#cbb892", tint);
    else if (slope > 1.35) paint("#6a645c", tint);
    else if (biome === "ash") paint(h > 7.5 ? "#5a433c" : "#7d4a3c", tint);
    else if (biome === "grove") {
      tint.copy(groveLo).lerp(groveHi, n);
    } else {
      tint.copy(h > 5.5 ? tideHi : tideLo).lerp(h > 5.5 ? tideLo : tideHi, n * 0.85);
    }
    colors[i * 3] = tint.r;
    colors[i * 3 + 1] = tint.g;
    colors[i * 3 + 2] = tint.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const terrain = new THREE.Mesh(
    geo,
    track(new THREE.MeshLambertMaterial({ vertexColors: true })),
  );
  terrain.receiveShadow = true;
  scene.add(terrain);

  const fogCol = new THREE.Color("#8ea4a6");
  const waterMat = track(
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uDeep: { value: new THREE.Color("#0d3a44") },
        uShallow: { value: new THREE.Color("#3e8f98") },
        uFoam: { value: new THREE.Color("#e7efe8") },
        uFog: { value: fogCol.clone() },
      },
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
      transparent: true,
      depthWrite: false,
    }),
  );
  const water = new THREE.Mesh(track(new THREE.PlaneGeometry(420, 420, 80, 80)), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.y = WATER_Y;
  water.renderOrder = 2;
  scene.add(water);

  const magmaY = sampleHeight(46, 2) + 0.4;
  const magmaMat = track(
    new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: MAGMA_VERT,
      fragmentShader: MAGMA_FRAG,
      transparent: true,
      depthWrite: false,
    }),
  );
  const magma = new THREE.Mesh(track(new THREE.CircleGeometry(7.2, 36)), magmaMat);
  magma.rotation.x = -Math.PI / 2;
  magma.position.set(46, magmaY, 2);
  magma.renderOrder = 2;
  scene.add(magma);
  const magmaLight = new THREE.PointLight("#ff6a2a", 2.4, 22, 2);
  magmaLight.position.set(46, magmaY + 2.2, 2);
  scene.add(magmaLight);

  const solids: Solid[] = [];
  const rand = rng(11);
  const trunkGeo = track(new THREE.CylinderGeometry(0.16, 0.24, 1, 6));
  const crownGeo = track(new THREE.ConeGeometry(1, 1, 6));
  const trunkMat = track(new THREE.MeshLambertMaterial({ color: "#5a3d28" }));
  const leafMat = track(new THREE.MeshLambertMaterial({ color: "#234a30" }));
  const treeCount = quality === "high" ? 52 : 28;
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const crowns = new THREE.InstancedMesh(crownGeo, leafMat, treeCount);
  const dummy = new THREE.Object3D();
  let placed = 0;
  for (let n = 0; n < treeCount * 6 && placed < treeCount; n++) {
    const x = (rand() - 0.5) * 190;
    const z = (rand() - 0.5) * 190;
    const h = sampleHeight(x, z);
    const biome = biomeAt(x, z);
    const cd = Math.hypot(x - 46, z - 2);
    if (h < WATER_Y + 0.9) continue;
    if (cd < 16 && biome === "ash") continue;
    if (Math.hypot(x + 38, z - 16) < 16) continue;
    if (Math.hypot(x - 2, z - 60) < 9) continue;
    const tall = 2.4 + rand() * 2.4;
    dummy.position.set(x, h + tall * 0.5, z);
    dummy.scale.set(1, tall, 1);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    trunks.setMatrixAt(placed, dummy.matrix);
    dummy.position.set(x, h + tall + 1.1, z);
    dummy.scale.set(1.3 + rand() * 0.6, 2.2 + rand(), 1.3 + rand() * 0.5);
    dummy.updateMatrix();
    crowns.setMatrixAt(placed, dummy.matrix);
    if (biome === "ash") crowns.setColorAt(placed, new THREE.Color("#5a5148"));
    else crowns.setColorAt(placed, new THREE.Color(rand() > 0.5 ? "#245536" : "#1c4630"));
    placed++;
  }
  trunks.count = placed;
  crowns.count = placed;
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
  scene.add(trunks, crowns);

  const rockGeo = track(new THREE.DodecahedronGeometry(1, 0));
  const rockMat = track(new THREE.MeshLambertMaterial({ color: "#6d675f" }));
  const rockCount = quality === "high" ? 26 : 14;
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  let rocksPlaced = 0;
  for (let n = 0; n < rockCount * 5 && rocksPlaced < rockCount; n++) {
    const x = (rand() - 0.5) * 180;
    const z = (rand() - 0.5) * 180;
    const h = sampleHeight(x, z);
    if (h < WATER_Y + 0.5) continue;
    if (Math.hypot(x + 38, z - 16) < 12) continue;
    if (Math.hypot(x - 2, z - 60) < 7) continue;
    const s = 0.35 + rand() * 0.85;
    dummy.position.set(x, h + s * 0.35, z);
    dummy.scale.set(s, s * (0.6 + rand() * 0.5), s);
    dummy.rotation.set(rand(), rand(), rand());
    dummy.updateMatrix();
    rocks.setMatrixAt(rocksPlaced, dummy.matrix);
    rocksPlaced++;
  }
  rocks.count = rocksPlaced;
  rocks.instanceMatrix.needsUpdate = true;
  scene.add(rocks);

  const wood = track(new THREE.MeshLambertMaterial({ color: "#6b4a30" }));
  const plaster = track(new THREE.MeshLambertMaterial({ color: "#e4dcc8" }));
  const roofMat = track(new THREE.MeshLambertMaterial({ color: "#3d4a44" }));
  const postGeo = track(new THREE.CylinderGeometry(0.1, 0.12, 2.2, 6));
  const wallGeo = track(new THREE.BoxGeometry(2.4, 1.3, 0.08));
  const roofGeo = track(new THREE.BoxGeometry(2.9, 0.12, 1.55));
  const houses: [number, number, number][] = [
    [-48, 8, 0.4],
    [-30, 7, -0.3],
    [-47, 24, 0.2],
    [-29, 23, 1.1],
  ];
  for (const [x, z, rot] of houses) {
    const h = sampleHeight(x, z);
    const g = new THREE.Group();
    g.position.set(x, h, z);
    g.rotation.y = rot;
    for (const [px, pz] of [
      [-1, -0.8],
      [1, -0.8],
      [-1, 0.8],
      [1, 0.8],
    ] as const) {
      const post = new THREE.Mesh(postGeo, wood);
      post.position.set(px, 1.1, pz);
      g.add(post);
    }
    const wall = new THREE.Mesh(wallGeo, plaster);
    wall.position.set(0, 1.05, 0);
    g.add(wall);
    const side = new THREE.Mesh(wallGeo, plaster);
    side.position.set(0, 1.05, 0);
    side.rotation.y = Math.PI / 2;
    side.scale.set(0.7, 1, 1);
    g.add(side);
    const roofL = new THREE.Mesh(roofGeo, roofMat);
    roofL.position.set(0, 2.25, -0.55);
    roofL.rotation.x = 0.45;
    const roofR = new THREE.Mesh(roofGeo, roofMat);
    roofR.position.set(0, 2.25, 0.55);
    roofR.rotation.x = -0.45;
    g.add(roofL, roofR);
    scene.add(g);
    solids.push({ x, z, r: 1.65 });
  }

  const gateZ = 28;
  const gateX = -38;
  const gh = sampleHeight(gateX, gateZ);
  const gate = new THREE.Group();
  gate.position.set(gateX, gh, gateZ);
  const pillarGeo = track(new THREE.CylinderGeometry(0.16, 0.2, 3.1, 6));
  const beamGeo = track(new THREE.BoxGeometry(3.1, 0.18, 0.28));
  for (const px of [-1.15, 1.15]) {
    const p = new THREE.Mesh(pillarGeo, wood);
    p.position.set(px, 1.55, 0);
    gate.add(p);
    solids.push({ x: gateX + px, z: gateZ, r: 0.45 });
  }
  const beamA = new THREE.Mesh(beamGeo, roofMat);
  beamA.position.y = 3.05;
  const beamB = new THREE.Mesh(beamGeo, wood);
  beamB.position.y = 2.55;
  beamB.scale.set(0.86, 1, 1);
  gate.add(beamA, beamB);
  scene.add(gate);

  const lanternGeo = track(new THREE.BoxGeometry(0.28, 0.36, 0.28));
  const lanternMat = track(
    new THREE.MeshStandardMaterial({
      color: "#f0d7a2",
      emissive: "#e0a85a",
      emissiveIntensity: 0.8,
      roughness: 0.4,
    }),
  );
  const poleGeo = track(new THREE.CylinderGeometry(0.04, 0.05, 1.3, 5));
  const lanterns: THREE.Mesh[] = [];
  const lanternSpots: [number, number][] = [
    [2, 52],
    [-8, 44],
    [-18, 36],
    [-28, 30],
    [-38, 26],
    [-20, 18],
    [18, 48],
    [32, 30],
  ];
  for (const [x, z] of lanternSpots) {
    const h = sampleHeight(x, z);
    const pole = new THREE.Mesh(poleGeo, wood);
    pole.position.set(x, h + 0.65, z);
    const lamp = new THREE.Mesh(lanternGeo, lanternMat);
    lamp.position.set(x, h + 1.45, z);
    scene.add(pole, lamp);
    lanterns.push(lamp);
  }

  const dockMat = track(new THREE.MeshLambertMaterial({ color: "#7a5a3a" }));
  const plank = track(new THREE.BoxGeometry(1.1, 0.08, 0.42));
  for (let i = 0; i < 6; i++) {
    const z = 60 - i * 1.15;
    const x = 6;
    const h = Math.max(sampleHeight(x, z), WATER_Y);
    const m = new THREE.Mesh(plank, dockMat);
    m.position.set(x, h + 0.16, z);
    scene.add(m);
  }

  const reedGeo = track(new THREE.ConeGeometry(0.08, 0.9, 4));
  const reedMat = track(new THREE.MeshLambertMaterial({ color: "#6a8a48" }));
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const x = 14 + Math.cos(a) * 8.5;
    const z = 68 + Math.sin(a) * 6.5;
    const h = sampleHeight(x, z);
    if (h > WATER_Y + 1.2) continue;
    const reed = new THREE.Mesh(reedGeo, reedMat);
    reed.position.set(x, Math.max(h, WATER_Y) + 0.4, z);
    scene.add(reed);
  }

  const fishGeo = track(new THREE.ConeGeometry(0.16, 0.85, 5));
  fishGeo.rotateX(Math.PI / 2);
  const fishMat = track(new THREE.MeshLambertMaterial({ color: "#d7e4ea" }));
  const fishCount = quality === "high" ? 18 : 10;
  const fish = new THREE.InstancedMesh(fishGeo, fishMat, fishCount);
  fish.renderOrder = 1;
  const homes = Array.from({ length: fishCount }, (_, i) => ({
    cx: 14 + (i % 2 === 0 ? 2 : -1),
    cz: 68,
    a: (i / fishCount) * Math.PI * 2,
    r: 2.2 + (i % 5) * 0.7,
    s: 0.45 + (i % 3) * 0.18,
    sc: 0.75 + (i % 4) * 0.12,
  }));
  fish.userData.homes = homes;
  scene.add(fish);

  const stoneMat = track(new THREE.MeshLambertMaterial({ color: "#8d8578" }));
  const crystalGeo = track(new THREE.OctahedronGeometry(0.55, 0));
  const ringGeo = track(new THREE.TorusGeometry(1.35, 0.08, 6, 18));
  const shrineViews: ShrineView[] = [];
  const shrineColors: Record<string, string> = {
    tide: "#3aa8c2",
    grove: "#6e9a5e",
    ash: "#e07a3d",
  };
  for (const spec of SHRINES) {
    const h = sampleHeight(spec.x, spec.z);
    const ring = new THREE.Mesh(ringGeo, stoneMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(spec.x, h + 0.08, spec.z);
    const crystalMat = track(
      new THREE.MeshStandardMaterial({
        color: shrineColors[spec.id] ?? "#c6a15a",
        emissive: shrineColors[spec.id] ?? "#c6a15a",
        emissiveIntensity: 0.55,
        roughness: 0.35,
        metalness: 0.1,
      }),
    );
    const crystal = new THREE.Mesh(crystalGeo, crystalMat);
    crystal.position.set(spec.x, h + 1.35, spec.z);
    const light = new THREE.PointLight(shrineColors[spec.id] ?? "#c6a15a", 1.1, 8, 2);
    light.position.set(spec.x, h + 1.8, spec.z);
    scene.add(ring, crystal, light);
    solids.push({ x: spec.x, z: spec.z, r: 0.7 });
    shrineViews.push({ id: spec.id, crystal, ring, baseY: h + 1.35 });
  }

  const fishDummy = new THREE.Object3D();

  return {
    solids,
    shrines: shrineViews,
    setFog(color: THREE.Color) {
      (waterMat.uniforms.uFog.value as THREE.Color).copy(color);
    },
    update(time: number, dt: number) {
      waterMat.uniforms.uTime.value = time;
      magmaMat.uniforms.uTime.value = time;
      for (const view of shrineViews) {
        view.crystal.position.y = view.baseY + Math.sin(time * 1.6 + view.baseY) * 0.12;
        view.crystal.rotation.y += dt * 0.7;
      }
      for (const lamp of lanterns) {
        const mat = lamp.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = 0.55 + Math.sin(time * 3.2 + lamp.position.x) * 0.25;
      }
      for (let i = 0; i < fishCount; i++) {
        const home = homes[i];
        home.a += home.s * dt;
        const x = home.cx + Math.cos(home.a) * home.r;
        const z = home.cz + Math.sin(home.a) * home.r * 0.7;
        const y = WATER_Y - 0.42 + Math.sin(time * 2.1 + i) * 0.1;
        fishDummy.position.set(x, y, z);
        fishDummy.rotation.set(0, -home.a + Math.PI / 2, Math.sin(time * 4 + i) * 0.25);
        fishDummy.scale.setScalar(home.sc);
        fishDummy.updateMatrix();
        fish.setMatrixAt(i, fishDummy.matrix);
      }
      fish.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      for (const d of disposables) d.dispose();
      trunks.dispose();
      crowns.dispose();
      rocks.dispose();
      fish.dispose();
    },
  };
}
