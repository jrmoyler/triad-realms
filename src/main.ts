import "./styles.css";
import { LINEAGES, SEALS, type HudSnap, type LineageId } from "./game/content";
import { readSave, type RealmSave } from "./game/save";
import { TriadWorld } from "./game/triad";

const appQuery = document.querySelector<HTMLDivElement>("#app");
if (!appQuery) throw new Error("missing app");
const app: HTMLDivElement = appQuery;

app.innerHTML = `
  <canvas></canvas>
  <div class="veil"></div>
  <div id="hud" hidden>
    <div class="hud-left"><div class="panel" style="padding:0.6rem">
      <div style="display:flex;justify-content:space-between;gap:0.5rem"><strong id="who"></strong><span class="kicker" id="biome"></span></div>
      <div class="bars" style="margin-top:0.4rem">
        <div class="bar" title="Vital"><span id="hp" style="background:#c85a32"></span></div>
        <div class="bar" title="Breath"><span id="st" style="background:#c6a15a"></span></div>
        <div class="bar" title="Focus"><span id="en" style="background:#2f6f80"></span></div>
      </div>
      <p class="muted" id="kit" style="font-size:0.75rem"></p>
    </div></div>
    <div class="hud-right"><div class="panel" style="padding:0.6rem">
      <div class="kicker">Shrines</div>
      <div id="hint"></div>
      <div id="score" class="muted" style="font-size:0.75rem"></div>
    </div></div>
    <div id="toast" class="panel toast" hidden></div>
    <div class="hud-bottom">
      <div class="stick" id="stick" aria-label="Move"><div class="knob" id="knob"></div></div>
      <div class="seals" id="seals"></div>
      <div class="actions">
        <button type="button" id="cut" class="primary">Cut</button>
        <button type="button" id="dodge">Dodge</button>
        <button type="button" id="arm">Arm</button>
      </div>
    </div>
  </div>
  <div class="forge" id="forge">
    <section class="panel">
      <div class="kicker">Five forges, one shore</div>
      <h1>Triad Realms</h1>
      <p class="muted">Cleanse Tideglass, Grove Gate, and Ashmouth. Ability Matrix seals, a forged warden, arsenal weapons, combat strings, and the three biomes share this island.</p>
      <label class="kicker" for="name">Name</label>
      <input id="name" maxlength="18" value="Warden" />
      <div class="lineages" id="lineages" style="margin-top:0.6rem"></div>
      <p id="line"></p>
      <div class="row">
        <button type="button" class="primary" id="start" style="flex:1">Start</button>
        <button type="button" id="continue" hidden>Continue</button>
      </div>
      <p class="muted" style="font-size:0.75rem">Drag to look. WASD moves. Click or J cuts. Space dodges. 1–9 seals. R arms. V stance.</p>
    </section>
  </div>
  <div class="modal" id="end" hidden><section class="panel"><h2 id="end-title"></h2><p class="muted" id="end-copy"></p><button type="button" class="primary" id="end-act"></button></section></div>
`;

const canvas = app.querySelector("canvas");
if (!canvas) throw new Error("missing canvas");

let lineage: LineageId = "tide";
const save = readSave();
const lineages = app.querySelector<HTMLDivElement>("#lineages");
const line = app.querySelector<HTMLParagraphElement>("#line");
if (!lineages || !line) throw new Error("forge missing");

for (const item of LINEAGES) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = item.name;
  button.setAttribute("aria-pressed", item.id === lineage ? "true" : "false");
  button.addEventListener("click", () => {
    lineage = item.id;
    for (const other of Array.from(lineages.querySelectorAll("button"))) other.setAttribute("aria-pressed", "false");
    button.setAttribute("aria-pressed", "true");
    line.textContent = item.line;
  });
  lineages.append(button);
}
line.textContent = LINEAGES[0].line;

const sealsQuery = app.querySelector<HTMLDivElement>("#seals");
if (!sealsQuery) throw new Error("seals missing");
const seals: HTMLDivElement = sealsQuery;
SEALS.forEach((seal, index) => {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.seal = String(index);
  button.textContent = seal.key;
  button.title = seal.name;
  button.addEventListener("click", () => game.cast(index));
  seals.append(button);
});

const end = app.querySelector<HTMLDivElement>("#end");
const endAct = app.querySelector<HTMLButtonElement>("#end-act");

const game = new TriadWorld(canvas, renderHud);
const stick = app.querySelector<HTMLDivElement>("#stick");
const knob = app.querySelector<HTMLDivElement>("#knob");
let stickId: number | null = null;

function moveStick(clientX: number, clientY: number) {
  if (!stick || !knob) return;
  const rect = stick.getBoundingClientRect();
  let x = (clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
  let y = (rect.top + rect.height / 2 - clientY) / (rect.height / 2);
  const mag = Math.hypot(x, y);
  if (mag > 1) {
    x /= mag;
    y /= mag;
  }
  knob.style.transform = `translate(calc(-50% + ${x * 22}px), calc(-50% + ${-y * 22}px))`;
  game.setStick(x, y, true);
}

stick?.addEventListener("pointerdown", (event) => {
  stickId = event.pointerId;
  stick.setPointerCapture(event.pointerId);
  moveStick(event.clientX, event.clientY);
});
stick?.addEventListener("pointermove", (event) => {
  if (stickId === event.pointerId) moveStick(event.clientX, event.clientY);
});
const release = (event: PointerEvent) => {
  if (stickId !== event.pointerId) return;
  stickId = null;
  if (knob) knob.style.transform = "translate(-50%, -50%)";
  game.setStick(0, 0, false);
};
stick?.addEventListener("pointerup", release);
stick?.addEventListener("pointercancel", release);

function begin(next: RealmSave | null) {
  const name = app.querySelector<HTMLInputElement>("#name")?.value ?? "Warden";
  const spec = next ? { name: next.name, lineage: next.lineage } : { name, lineage };
  app.querySelector<HTMLDivElement>("#forge")?.setAttribute("hidden", "");
  app.querySelector<HTMLDivElement>("#hud")?.removeAttribute("hidden");
  game.begin(spec, next);
}

app.querySelector("#start")?.addEventListener("click", () => begin(null));
const cont = app.querySelector<HTMLButtonElement>("#continue");
if (save && cont) {
  cont.hidden = false;
  cont.addEventListener("click", () => begin(save));
}
app.querySelector("#cut")?.addEventListener("click", () => game.attack());
app.querySelector("#dodge")?.addEventListener("click", () => game.dodge());
app.querySelector("#arm")?.addEventListener("click", () => game.cycleWeapon());
window.addEventListener("keydown", (event) => {
  if (event.code === "KeyV" && !event.repeat) game.cycleStance();
});

endAct?.addEventListener("click", () => {
  if (game.playing) return;
  const title = app.querySelector("#end-title")?.textContent;
  if (title === "The triad holds") game.resetRun();
  else game.revive();
  end?.setAttribute("hidden", "");
});

function renderHud(snap: HudSnap) {
  const pct = (value: number, max: number) => `${Math.max(0, Math.min(100, (value / max) * 100))}%`;
  const hp = app.querySelector<HTMLElement>("#hp");
  const st = app.querySelector<HTMLElement>("#st");
  const en = app.querySelector<HTMLElement>("#en");
  if (hp) hp.style.width = pct(snap.hp, snap.hpMax);
  if (st) st.style.width = pct(snap.stamina, snap.staminaMax);
  if (en) en.style.width = pct(snap.energy, snap.energyMax);
  const who = app.querySelector("#who");
  if (who) who.textContent = snap.name;
  const biome = app.querySelector("#biome");
  if (biome) biome.textContent = snap.biomeLabel;
  const kit = app.querySelector("#kit");
  if (kit) kit.textContent = `${snap.weaponName} · ${snap.stance}`;
  const hint = app.querySelector("#hint");
  if (hint) hint.textContent = snap.hint;
  const score = app.querySelector("#score");
  if (score) score.textContent = `Score ${snap.score}`;
  const toast = app.querySelector<HTMLDivElement>("#toast");
  if (toast) {
    toast.hidden = !snap.toast;
    toast.textContent = snap.toast;
  }
  seals.querySelectorAll("button").forEach((button, index) => {
    const left = snap.cds[index] ?? 0;
    const node = button as HTMLButtonElement;
    node.disabled = left > 0.05;
    node.textContent = left > 0.05 ? left.toFixed(1) : SEALS[index].key;
  });
  if (!end || !endAct) return;
  if (snap.phase === "dead" || snap.phase === "won") {
    end.hidden = false;
    const title = app.querySelector("#end-title");
    const copy = app.querySelector("#end-copy");
    if (snap.phase === "won") {
      if (title) title.textContent = "The triad holds";
      if (copy) copy.textContent = `Score ${snap.score}. Best ${snap.best}.`;
      endAct.textContent = "Walk it again";
    } else {
      if (title) title.textContent = "The shore takes you";
      if (copy) copy.textContent = "Shrines you already held stay held.";
      endAct.textContent = "Rise again";
    }
  }
}
