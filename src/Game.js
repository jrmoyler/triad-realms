import * as THREE from 'three';
import { WaterSystem } from './systems/WaterSystem.js';
import { AbilitySystem } from './abilities/AbilitySystem.js';

export class Game {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.1, 400);
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.shadowMap.enabled = true;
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
    this.scene.fog = new THREE.Fog(0x88aacc, 50, 150);
    this.scene.background = new THREE.Color(0x87ceeb);
    const hemi = new THREE.HemisphereLight(0xffffff, 0x333333, 0.5);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffeedd, 1.1);
    sun.position.set(40, 70, 25);
    sun.castShadow = true;
    this.scene.add(sun);

    const geo = new THREE.PlaneGeometry(260, 260, 90, 90);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      let h = Math.sin(x * 0.05) * Math.cos(z * 0.048) * 6 + Math.sin(x * 0.02 + z * 0.025) * 9;
      const d = Math.hypot(x, z);
      if (d < 50) h += 3;
      pos.setY(i, h);
    }
    geo.computeVertexNormals();
    const terrain = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0x3a7a3a }));
    terrain.receiveShadow = true;
    this.scene.add(terrain);
  }

  setupPlayer() {
    this.player = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.48, 1.1, 4, 8), new THREE.MeshLambertMaterial({ color: 0x3355cc }));
    body.position.y = 1.1;
    body.castShadow = true;
    this.player.add(body);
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
      this.player.rotation.y -= e.movementX * 0.002;
    });
    document.addEventListener('mousedown', e => {
      if (this.locked && e.button === 0) this.melee();
    });
  }

  spawnWave() {
    for (let i = 0; i < 5 + this.wave; i++) this.spawnEnemy();
  }

  spawnEnemy() {
    const e = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, 0.9, 4, 6), new THREE.MeshLambertMaterial({ color: 0xcc3333 }));
    const ang = Math.random() * Math.PI * 2, r = 30 + Math.random() * 45;
    e.position.set(Math.cos(ang) * r, 1, Math.sin(ang) * r);
    e.userData = { hp: 40 + this.wave * 10, speed: 2.5 + Math.random() };
    this.scene.add(e);
    this.enemies.push(e);
  }

  spawnPickups() {
    for (let i = 0; i < 5; i++) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.32), new THREE.MeshBasicMaterial({ color: 0x44ff88 }));
      const ang = Math.random() * Math.PI * 2, r = 12 + Math.random() * 40;
      p.position.set(Math.cos(ang) * r, 0.7, Math.sin(ang) * r);
      p.userData = { type: Math.random() > 0.5 ? 'hp' : 'en' };
      this.scene.add(p);
      this.pickups.push(p);
    }
  }

  melee() {
    this.enemies.forEach(e => {
      if (e.position.distanceTo(this.player.position) < 3.2) e.userData.hp -= 15;
    });
  }

  update(dt, t) {
    if (!this.locked) return;
    const speed = (this.keys['ShiftLeft'] || this.keys['ShiftRight']) ? 12.5 : 7.2;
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
      this.player.position.add(new THREE.Vector3(0, 0, -1).applyQuaternion(this.player.quaternion).multiplyScalar(5.5));
      this.energy.value -= 10;
      this.keys['KeyQ'] = false;
    }
    if (this.keys['KeyE'] && this.energy.value > 22) {
      this.health = Math.min(100, this.health + 20);
      this.energy.value -= 22;
      this.keys['KeyE'] = false;
    }
    this.energy.value = Math.min(100, this.energy.value + 15 * dt);

    for (let i = 0; i < 6; i++) {
      if (this.keys['Digit' + (i + 1)]) {
        const origin = this.player.position.clone().add(new THREE.Vector3(0, 1.3, 0));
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
      if (dist > 1.2) {
        to.normalize();
        e.position.addScaledVector(to, e.userData.speed * dt);
        e.lookAt(this.player.position.x, e.position.y, this.player.position.z);
      } else if (Math.random() < 0.3 * dt) this.health -= 7;
      this.abilities.projectiles.forEach(p => {
        if (p.userData.dmg && p.position.distanceTo(e.position) < 1.1) {
          e.userData.hp -= p.userData.dmg;
          p.userData.life = 0;
        }
      });
      if (e.userData.hp <= 0) {
        this.score += 70;
        this.scene.remove(e);
        this.enemies.splice(this.enemies.indexOf(e), 1);
      }
    });
    if (this.enemies.length < 2) {
      this.wave++;
      this.spawnWave();
    }

    this.pickups.forEach((p, i) => {
      if (p.position.distanceTo(this.player.position) < 1.3) {
        if (p.userData.type === 'hp') this.health = Math.min(100, this.health + 28);
        else this.energy.value = Math.min(100, this.energy.value + 35);
        this.scene.remove(p);
        this.pickups.splice(i, 1);
      }
    });

    const offset = new THREE.Vector3(0, 2.6, 7.2).applyQuaternion(this.player.quaternion);
    this.camera.position.lerp(this.player.position.clone().add(offset), 0.11);
    this.camera.lookAt(this.player.position.x, this.player.position.y + 1.3, this.player.position.z);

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
