export const waterVertex = `
  uniform float time;
  varying vec2 vUv;
  varying float vWave;
  void main() {
    vUv = uv;
    vec3 pos = position;
    float wave = sin(pos.x * 0.15 + time * 1.2) * 0.4 + cos(pos.z * 0.12 + time * 0.9) * 0.3;
    pos.y += wave;
    vWave = wave;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

export const waterFragment = `
  uniform vec3 waterColor;
  uniform float time;
  varying vec2 vUv;
  varying float vWave;
  void main() {
    float foam = smoothstep(0.2, 0.5, abs(vWave));
    vec3 col = mix(waterColor, vec3(1.0), foam * 0.4);
    col += sin(time + vUv.x * 20.0) * 0.02;
    gl_FragColor = vec4(col, 0.65);
  }
`;
