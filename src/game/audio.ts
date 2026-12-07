export class RealmAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;

  unlock(): void {
    if (typeof AudioContext === "undefined") return;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.22;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  private tone(freq: number, dur: number, type: OscillatorType, gain: number, slide = 1): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq * slide), t + dur);
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(amp);
    amp.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  swing(): void {
    this.tone(210, 0.09, "triangle", 0.18, 0.6);
  }

  hit(): void {
    this.tone(140, 0.12, "square", 0.12, 0.45);
    this.tone(420, 0.08, "triangle", 0.1, 0.7);
  }

  cast(freq: number): void {
    this.tone(freq, 0.18, "sine", 0.16, 1.6);
  }

  hurt(): void {
    this.tone(90, 0.2, "sawtooth", 0.1, 0.5);
  }

  dodge(): void {
    this.tone(320, 0.1, "sine", 0.1, 1.8);
  }

  shrine(): void {
    this.tone(440, 0.22, "triangle", 0.14, 1.25);
    this.tone(660, 0.28, "sine", 0.08, 1.1);
  }

  win(): void {
    this.tone(392, 0.2, "triangle", 0.12, 1);
    this.tone(523, 0.28, "triangle", 0.1, 1);
    this.tone(659, 0.4, "sine", 0.08, 1);
  }

  die(): void {
    this.tone(160, 0.4, "sine", 0.12, 0.4);
  }
}
