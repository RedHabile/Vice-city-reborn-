// Audio 100 % synthétisé (WebAudio) : moteur, pneus, vent, klaxon, impacts, ambiance et radio.
export class AudioSys {
  ctx: AudioContext | null = null; master!: GainNode;
  private eng1!: OscillatorNode; private eng2!: OscillatorNode; private engF!: BiquadFilterNode; private engG!: GainNode;
  private skidG!: GainNode; private windG!: GainNode; private rainG!: GainNode; private ambG!: GainNode;
  private noise!: AudioBuffer; private radioTimer: number | null = null; private radioStep = 0; radioOn = false;
  private radioG!: GainNode; volume = 0.8; started = false;

  start() {
    if (this.started) { this.ctx?.resume(); return; }
    const AC = (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext);
    if (!AC) return;
    const ctx = (this.ctx = new AC()); this.started = true;
    this.master = ctx.createGain(); this.master.gain.value = this.volume; this.master.connect(ctx.destination);
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = nb.getChannelData(0);
    let last = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = w * 0.5 + last * 3; }
    this.noise = nb;
    // moteur
    this.eng1 = ctx.createOscillator(); this.eng1.type = 'sawtooth'; this.eng2 = ctx.createOscillator(); this.eng2.type = 'square';
    this.engF = ctx.createBiquadFilter(); this.engF.type = 'lowpass'; this.engF.frequency.value = 400; this.engF.Q.value = 2;
    this.engG = ctx.createGain(); this.engG.gain.value = 0;
    this.eng1.connect(this.engF); this.eng2.connect(this.engF); this.engF.connect(this.engG); this.engG.connect(this.master);
    this.eng1.start(); this.eng2.start();
    const loopNoise = (type: BiquadFilterType, freq: number, q: number) => {
      const s = ctx.createBufferSource(); s.buffer = nb; s.loop = true; const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(this.master); s.start(); return g;
    };
    this.skidG = loopNoise('bandpass', 1500, 3); this.windG = loopNoise('lowpass', 700, 0.5); this.rainG = loopNoise('highpass', 2500, 0.4); this.ambG = loopNoise('lowpass', 220, 0.3);
    this.ambG.gain.value = 0.06;
    this.radioG = ctx.createGain(); this.radioG.gain.value = 0.22; this.radioG.connect(this.master);
  }
  setVolume(v: number) { this.volume = v; if (this.master) this.master.gain.value = v; }
  /** rpm 0..1, load 0..1 */
  engine(rpm: number, load: number, on: boolean, speed: number, skid: number, rain: number, inCar: boolean) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    const f = 38 + rpm * 150;
    this.eng1.frequency.setTargetAtTime(f, t, 0.04); this.eng2.frequency.setTargetAtTime(f * 0.5, t, 0.04);
    this.engF.frequency.setTargetAtTime(280 + rpm * 900 + load * 700, t, 0.05);
    this.engG.gain.setTargetAtTime(on ? 0.1 + load * 0.1 + rpm * 0.05 : 0, t, 0.08);
    this.skidG.gain.setTargetAtTime(skid * 0.14, t, 0.05);
    this.windG.gain.setTargetAtTime(inCar ? Math.min(0.12, speed * 0.0025) : 0.015, t, 0.2);
    this.rainG.gain.setTargetAtTime(rain * 0.05, t, 0.5);
  }
  horn(on: boolean) {
    if (!this.ctx) return;
    if (on && !this.hornO) {
      const c = this.ctx; const g = c.createGain(); g.gain.value = 0.12; g.connect(this.master);
      const a = c.createOscillator(), b = c.createOscillator(); a.type = b.type = 'square'; a.frequency.value = 415; b.frequency.value = 523; a.connect(g); b.connect(g); a.start(); b.start();
      this.hornO = { a, b, g };
    } else if (!on && this.hornO) { const h = this.hornO; h.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02); h.a.stop(this.ctx.currentTime + 0.1); h.b.stop(this.ctx.currentTime + 0.1); this.hornO = null; }
  }
  private hornO: { a: OscillatorNode; b: OscillatorNode; g: GainNode } | null = null;
  thump(power: number) {
    if (!this.ctx) return; const c = this.ctx; const s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300 + power * 60; const g = c.createGain();
    g.gain.setValueAtTime(Math.min(0.6, 0.1 + power * 0.04), c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.5);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(); s.stop(c.currentTime + 0.6);
  }
  blip(freq = 880, dur = 0.12) {
    if (!this.ctx) return; const c = this.ctx; const o = c.createOscillator(); const g = c.createGain(); o.type = 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.1, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur); o.connect(g); g.connect(this.master); o.start(); o.stop(c.currentTime + dur);
  }
  door() { this.thump(2); }
  // Radio synthwave "Neo FM"
  radio(on: boolean) {
    this.radioOn = on; if (!this.ctx) return;
    if (on && this.radioTimer === null) { this.radioTimer = window.setInterval(() => this.radioTick(), 230); }
    if (!on && this.radioTimer !== null) { clearInterval(this.radioTimer); this.radioTimer = null; }
  }
  private radioTick() {
    const c = this.ctx; if (!c) return; const t = c.currentTime; const s = this.radioStep++;
    const prog = [45, 41, 48, 43]; const root = prog[Math.floor(s / 16) % 4];
    const note = (m: number, type: OscillatorType, dur: number, vol: number, when = 0) => {
      const o = c.createOscillator(); const g = c.createGain(); o.type = type; o.frequency.value = 440 * Math.pow(2, (m - 69) / 12);
      g.gain.setValueAtTime(0.0001, t + when); g.gain.exponentialRampToValueAtTime(vol, t + when + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + when + dur);
      o.connect(g); g.connect(this.radioG); o.start(t + when); o.stop(t + when + dur + 0.05);
    };
    note(root - 12 + (s % 2 ? 12 : 0), 'sawtooth', 0.22, 0.35);
    const arp = [0, 7, 12, 16, 12, 7, 3, 7]; note(root + 24 + arp[s % 8], 'triangle', 0.2, 0.22);
    if (s % 16 === 0) { note(root + 12, 'sine', 3.5, 0.2); note(root + 19, 'sine', 3.5, 0.15); }
    if (s % 4 === 0) { const b = c.createBufferSource(); b.buffer = this.noise; const g = c.createGain(); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 160; b.connect(f); f.connect(g); g.connect(this.radioG); b.start(t); b.stop(t + 0.15); }
  }
}
