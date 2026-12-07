import * as THREE from 'three';
import { waterVertex, waterFragment } from '../shaders/water.js';

export class WaterSystem {
  constructor(scene) {
    this.scene = scene;
    const geo = new THREE.PlaneGeometry(260, 260, 64, 64);
    geo.rotateX(-Math.PI / 2);
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        time: { value: 0 },
        waterColor: { value: new THREE.Color(0x2266aa) }
      },
      vertexShader: waterVertex,
      fragmentShader: waterFragment,
      transparent: true
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.position.y = -1.4;
    scene.add(this.mesh);
  }
  update(t) {
    this.material.uniforms.time.value = t;
  }
  setColor(hex) {
    this.material.uniforms.waterColor.value.set(hex);
  }
}
