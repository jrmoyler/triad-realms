import * as THREE from 'three';
import { WaterSystem } from './systems/WaterSystem.js';
import { AbilitySystem } from './abilities/AbilitySystem.js';

export class Game {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 500);
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    document.body.appendChild(this.renderer.domElement);

    this.clock = new THREE.Clock();
    this.keys = {};
    this.health = 100;
    this.energy = { value: 100 };
    this.score = 0;
    this.wave = 1;
    this.biome = 0;
    this.locked = false;
    this.enemies = [];
    this.pickups = [];

    this.water = new WaterSystem(this.scene);
    this.abilities = new AbilitySystem(this.scene);

    this.setupScene();
    this.setupPlayer();
    this.setupInput();
    this.spawnWave();
    this.spawnPickups();
  }

  setupScene() {
    this.scene.fog = new THREE.Fog(0x88c0e8, 40, 160);
    this.scene.background = new THREE.Color(0x87ceeb);

    const hemi = new THREE.HemisphereLight(0xb1e1ff, 0x4a6a3a, 0.7);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff5e0, 1.3);
    sun.position.set(60, 90, 40);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 200;
    sun.shadow.camera.left = -80;
    sun.shadow.camera.right = 80;
    sun.shadow.camera.top = 80;
    sun.shadow.camera.bottom = -80;
    this.scene.add(sun);

    const geo = new THREE.PlaneGeometry(280, 280, 120, 120);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = [];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      let h = Math.sin(x * 0.045) * Math.cos(z * 0.04) * 7
            + Math.sin(x * 0.018 + z * 0.022) * 10
            + Math.sin(x * 0.09) * Math.cos(z * 0.08) * 2.5;
      const dist = Math.hypot(x, z);
      if (dist < 40) h += 4;
      else if (dist > 90) h -= 3;
      pos.setY(i, h);
      const c = new THREE.Color();
      if (h > 9) c.setHex(0x4a6a2a);
      else if (h > 4) c.setHex(0x2d7a3a);
      else if (dist > 80) c.setHex(0xc8b890);
      else c.setHex(0x3a8a4a);
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const terrain = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
    terrain.receiveShadow = true;
    this.scene.add(terrain);

    const treeMat = new THREE.MeshLambertMaterial({ color: 0x2a5a1a });
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x5a3a1a });
    for (let i = 0; i < 80; i++) {
      const x = (Math.random() - 0.5) * 200;
      const z = (Math.random() - 0.5) * 200;
      if (Math.hypot(x, z) > 85 || Math.hypot(x, z) < 8) continue;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.4, 4 + Math.random()*2), trunkMat);
      trunk.position.set(x, 2, z);
      trunk.castShadow = true;
      const foliage = new THREE.Mesh(new THREE.ConeGeometry(2.2 + Math.random(), 5 + Math.random()*2, 7), treeMat);
      foliage.position.set(x, 5.5, z);
      foliage.castShadow = true;
      this.scene.add(trunk, foliage);
    }

    const rockMat = new THREE.MeshLambertMaterial({ color: 0x6a6a6a });
    for (let i = 0; i < 35; i++) {
      const x = (Math.random() - 0.5) * 180;
      const z = (Math.random() - 0.5) * 180;
      if (Math.hypot(x, z) < 10) continue;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.6 + Math.random()*1.2), rockMat);
      rock.position.set(x, 0.5, z);
      rock.rotation.set(Math.random(), Math.random(), Math.random());
      rock.castShadow = true;
      this.scene.add(rock);
    }
  }

  setupPlayer() {
    this.player = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.5, 1.2, 4, 10),
      new THREE.MeshLambertMaterial({ color: 0x3366dd })
    );
    body.position.y = 1.2;
    body.castShadow = true;
    this.player.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.35), new THREE.MeshLambertMaterial({ color: 0xffccaa }));
    head.position.y = 2.1;
    this.player.add(head);
    this.scene.add(this.player);
  }

  setupInput() {
    document.addEventListener('keydown', e => this.keys[e.code] = true);
    document.addEventListener('keyup', e => this.keys[e.code] = false);
    document.addEventListener('pointerlockchange', () => this.locked = document.pointerLockElement === this.renderer.domElement);
    this.renderer.domElement.addEventListener('click', () => {
      if (!this.locked) this.renderer.domElement.requestPointerLock();
    });
    document.addEventListener('mousemove', e => {
      if (!this.locked) return;
      this.player.rotation.y -= e.movementX * 0.0022;
    });
    document.addEventListener('mousedown', e => {
      if (this.locked && e.button === 0) this.melee();
    });
  }

  spawnWave() {
    for (let i = 0; i < 6 + this.wave; i++) this.spawnEnemy();
  }

  spawnEnemy() {
    const e = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.42, 0.95, 4, 8),
      new THREE.MeshLambertMaterial({ color: Math.random() > 0.7 ? 0xff5533 : 0xcc2222 })
    );
    const ang = Math.random() * Math.PI * 2;
    const r = 25 + Math.random() * 55;
    e.position.set(Math.cos(ang) * r, 1, Math.sin(ang) * r);
    e.userData = { hp: 45 + this.wave * 12, speed: 2.3 + Math.random() * 1.6 };
    e.castShadow = true;
    this.scene.add(e);
    this.enemies.push(e);
  }

  spawnPickups() {
    for (let i = 0; i < 6; i++) {
      const p = new THREE.Mesh(
        new THREE.SphereGeometry(0.38),
        new THREE.MeshBasicMaterial({ color: Math.random() > 0.5 ? 0x44ff88 : 0x44aaff })
      );
      const ang = Math.random() * Math.PI * 2;
      const r = 10 + Math.random() * 45;
      p.position.set(Math.cos(ang) * r, 0.8, Math.sin(ang) * r);
      p.userData = { type: p.material.color.getHex() === 0x44ff88 ? 'hp' : 'en' };
      this.scene.add(p);
      this.pickups.push(p);
    }
  }

  melee() {
    this.enemies.forEach(e => {
      if (e.position.distanceTo(this.player.position) < 3.5) e.userData.hp -= 16;
    });
  }

  update(dt, t) {
    if (!this.locked) return;
    const speed = (this.keys['ShiftLeft'] || this.keys['ShiftRight']) ? 13 : 7.8;
    const dir = new THREE.Vector3();
    if (this.keys['KeyW'] || this.keys['ArrowUp']) dir.z -= 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) dir.z += 1;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) dir.x -= 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) dir.x += 1;
    if (dir.length()) {
      dir.normalize().applyQuaternion(this.player.quaternion);
      this.player.position.addScaledVector(dir, speed * dt);
    }
    if (this.keys['KeyQ'] && this.energy.value > 10) {
      this.player.position.add(new THREE.Vector3(0, 0, -1).applyQuaternion(this.player.quaternion).multiplyScalar(6));
      this.energy.value -= 10;
      this.keys['KeyQ'] = false;
    }
    if (this.keys['KeyE'] && this.energy.value > 20) {
      this.health = Math.min(100, this.health + 22);
      this.energy.value -= 20;
      this.keys['KeyE'] = false;
    }
    this.energy.value = Math.min(100, this.energy.value + 16 * dt);

    for (let i = 0; i < 6; i++) {
      if (this.keys['Digit' + (i + 1)]) {
        const origin = this.player.position.clone().add(new THREE.Vector3(0, 1.4, 0));
        const d = new THREE.Vector3(0, 0, -1).applyQuaternion(this.player.quaternion);
        this.abilities.cast(i, origin, d, this.energy);
      }
    }

    this.abilities.update(dt);
    this.water.update(t);

    this.enemies.forEach(e => {
      const to = new THREE.Vector3().subVectors(this.player.position, e.position);
      to.y = 0;
      const dist = to.length();
      if (dist > 1.3) {
        to.normalize();
        e.position.addScaledVector(to, e.userData.speed * dt);
        e.lookAt(this.player.position.x, e.position.y, this.player.position.z);
      } else if (Math.random() < 0.28 * dt) this.health -= 8;
      this.abilities.projectiles.forEach(p => {
        if (p.userData.dmg && p.position.distanceTo(e.position) < 1.2) {
          e.userData.hp -= p.userData.dmg;
          p.userData.life = 0;
        }
      });
      if (e.userData.hp <= 0) {
        this.score += 80;
        this.scene.remove(e);
        this.enemies.splice(this.enemies.indexOf(e), 1);
      }
    });
    if (this.enemies.length < 3) {
      this.wave++;
      this.spawnWave();
    }

    this.pickups.forEach((p, i) => {
      p.rotation.y += dt * 2.5;
      if (p.position.distanceTo(this.player.position) < 1.5) {
        if (p.userData.type === 'hp') this.health = Math.min(100, this.health + 32);
        else this.energy.value = Math.min(100, this.energy.value + 40);
        this.scene.remove(p);
        this.pickups.splice(i, 1);
      }
    });

    const offset = new THREE.Vector3(0, 3.2, 8.5).applyQuaternion(this.player.quaternion);
    this.camera.position.lerp(this.player.position.clone().add(offset), 0.13);
    this.camera.lookAt(this.player.position.x, this.player.position.y + 1.5, this.player.position.z);

    if (this.health <= 0) {
      this.health = 100;
      this.energy.value = 100;
      this.player.position.set(0, 0, 0);
    }
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
