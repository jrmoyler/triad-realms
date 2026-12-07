import * as THREE from 'three';

export class AbilitySystem {
  constructor(scene) {
    this.scene = scene;
    this.projectiles = [];
    this.abilities = [
      { name: 'Fire Burst', color: 0xff4400, cd: 1.0, cost: 10, dmg: 24, speed: 34 },
      { name: 'Water Surge', color: 0x2288ff, cd: 1.3, cost: 12, dmg: 18, speed: 28 },
      { name: 'Earth Spike', color: 0x88aa44, cd: 1.7, cost: 16, dmg: 30, speed: 20 },
      { name: 'Storm Bolt', color: 0xaa66ff, cd: 1.5, cost: 14, dmg: 26, speed: 42 },
      { name: 'Frost Lance', color: 0x88eeff, cd: 1.4, cost: 13, dmg: 22, speed: 38 },
      { name: 'Void Pulse', color: 0x6622aa, cd: 2.0, cost: 22, dmg: 36, speed: 24 }
    ];
    this.cds = new Array(6).fill(0);
  }
  update(dt) {
    for (let i = 0; i < this.cds.length; i++) this.cds[i] = Math.max(0, this.cds[i] - dt);
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.position.addScaledVector(p.userData.vel, dt);
      p.userData.life -= dt;
      if (p.userData.life <= 0) {
        this.scene.remove(p);
        this.projectiles.splice(i, 1);
      }
    }
  }
  cast(idx, origin, dir, energyRef) {
    const a = this.abilities[idx];
    if (this.cds[idx] > 0 || energyRef.value < a.cost) return false;
    energyRef.value -= a.cost;
    this.cds[idx] = a.cd;
    const proj = new THREE.Mesh(
      new THREE.SphereGeometry(0.24),
      new THREE.MeshBasicMaterial({ color: a.color })
    );
    proj.position.copy(origin);
    proj.userData = { vel: dir.clone().multiplyScalar(a.speed), life: 2.1, dmg: a.dmg, color: a.color };
    this.scene.add(proj);
    this.projectiles.push(proj);
    for (let i = 0; i < 14; i++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.06), new THREE.MeshBasicMaterial({ color: a.color }));
      s.position.copy(origin);
      s.userData = {
        vel: new THREE.Vector3((Math.random()-0.5)*12, Math.random()*8, (Math.random()-0.5)*12),
        life: 0.6
      };
      this.scene.add(s);
      this.projectiles.push(s);
    }
    return true;
  }
}
