import { Game } from './Game.js';

const startBtn = document.getElementById('startBtn');
const hud = document.getElementById('hud');
let game;

startBtn.onclick = () => {
  document.getElementById('start').style.display = 'none';
  game = new Game();
  loop();
};

function loop() {
  requestAnimationFrame(loop);
  if (!game) return;
  const dt = game.clock.getDelta();
  const t = game.clock.elapsedTime;
  game.update(Math.min(dt, 0.05), t);
  const cds = game.abilities.cds.map((c, i) => (c > 0 ? (i+1) + ':' + c.toFixed(1) : (i+1))).join(' ');
  hud.innerHTML = `<b>HP</b> ${game.health|0} &nbsp; <b>EN</b> ${game.energy.value|0} &nbsp; <b>Score</b> ${game.score} &nbsp; <b>Wave</b> ${game.wave}<br>${cds}`;
  game.render();
}
