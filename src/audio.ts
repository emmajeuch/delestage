// Tous les sons sont synthétisés ici (Web Audio), aucun fichier.
// Chaque ennemi a son bruit, placé dans l'espace : c'est ainsi qu'on les repère.

type Dest = AudioNode;

export class Sound {
  ctx!: AudioContext;
  master!: GainNode;
  private noiseBuf!: AudioBuffer;
  private hum!: GainNode;
  private ambience!: GainNode;
  private voices: PannerNode[] = [];
  private next: number[] = [];
  private heartAt = 0;
  private crackleAt = 0;
  volume = 0.8;
  started = false;

  start() {
    if (this.started) return void this.ctx.resume();
    this.started = true;
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    const comp = this.ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 2;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // ambiance : pluie, vent, grondement grave
    this.ambience = this.ctx.createGain();
    this.ambience.gain.value = 1;
    this.ambience.connect(this.master);
    const rain = this.loopNoise();
    const rf = this.filter('lowpass', 1400, 0.5);
    const rg = this.gain(0.09);
    rain.connect(rf).connect(rg).connect(this.ambience);
    const wind = this.loopNoise();
    const wf = this.filter('bandpass', 450, 2.5);
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoAmt = this.gain(250);
    lfo.connect(lfoAmt).connect(wf.frequency);
    lfo.start();
    wind.connect(wf).connect(this.gain(0.07)).connect(this.ambience);
    for (const f of [55, 58.3]) {
      const o = this.ctx.createOscillator();
      o.frequency.value = f;
      o.connect(this.gain(0.035)).connect(this.ambience);
      o.start();
    }
    // le groupe électrogène : 60 Hz, comme le courant là-bas
    this.hum = this.gain(0);
    this.hum.connect(this.master);
    const saw = this.ctx.createOscillator();
    saw.type = 'sawtooth';
    saw.frequency.value = 60;
    saw.connect(this.filter('lowpass', 260, 1)).connect(this.gain(0.05)).connect(this.hum);
    saw.start();
    const buzz = this.ctx.createOscillator();
    buzz.frequency.value = 120;
    buzz.connect(this.gain(0.012)).connect(this.hum);
    buzz.start();

    for (let i = 0; i < 12; i++) {
      const p = this.ctx.createPanner();
      p.panningModel = 'HRTF';
      p.distanceModel = 'inverse';
      p.refDistance = 2.5;
      p.rolloffFactor = 1.6;
      p.maxDistance = 60;
      p.connect(this.master);
      this.voices.push(p);
    }
  }

  setVolume(v: number) {
    this.volume = v;
    if (this.started) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  suspend() {
    if (this.started) this.ctx.suspend();
  }

  resume() {
    if (this.started) this.ctx.resume();
  }

  // --- briques ---
  private gain(v: number) {
    const g = this.ctx.createGain();
    g.gain.value = v;
    return g;
  }
  private filter(type: BiquadFilterType, f: number, q: number) {
    const b = this.ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    return b;
  }
  private loopNoise() {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    s.start(0, Math.random() * 2);
    return s;
  }
  private env(g: GainNode, when: number, peak: number, attack: number, dur: number) {
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(peak, when + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  }
  tone(freq: number, dur: number, opts: { type?: OscillatorType; gain?: number; to?: number; when?: number; dest?: Dest; attack?: number } = {}) {
    if (!this.started) return;
    const when = opts.when ?? this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = opts.type ?? 'sine';
    o.frequency.setValueAtTime(freq, when);
    if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, when + dur);
    const g = this.ctx.createGain();
    this.env(g, when, opts.gain ?? 0.2, opts.attack ?? 0.005, dur);
    o.connect(g).connect(opts.dest ?? this.master);
    o.start(when);
    o.stop(when + dur + 0.05);
  }
  noise(dur: number, opts: { type?: BiquadFilterType; f?: number; q?: number; to?: number; gain?: number; when?: number; dest?: Dest; attack?: number } = {}) {
    if (!this.started) return;
    const when = opts.when ?? this.ctx.currentTime;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = this.filter(opts.type ?? 'bandpass', opts.f ?? 1000, opts.q ?? 1);
    if (opts.to) f.frequency.exponentialRampToValueAtTime(opts.to, when + dur);
    const g = this.ctx.createGain();
    this.env(g, when, opts.gain ?? 0.2, opts.attack ?? 0.005, dur);
    s.connect(f).connect(g).connect(opts.dest ?? this.master);
    s.start(when, Math.random() * 1.5);
    s.stop(when + dur + 0.05);
  }

  // --- sons du jeu ---
  setPower(p: number) {
    if (this.started) this.hum.gain.setTargetAtTime(p, this.ctx.currentTime, 0.08);
  }
  step() {
    this.noise(0.06, { type: 'bandpass', f: 900 + Math.random() * 500, q: 0.8, gain: 0.07 });
    if (Math.random() < 0.08) this.tone(2400 + Math.random() * 600, 0.07, { gain: 0.015, to: 2000 }); // semelle sur le lino
  }
  crumb() {
    const t = this.ctx?.currentTime ?? 0;
    this.tone(2600 + Math.random() * 300, 0.03, { gain: 0.05, type: 'triangle', when: t });
    this.tone(3300, 0.025, { gain: 0.03, type: 'triangle', when: t + 0.04 });
  }
  flare() {
    this.noise(0.6, { type: 'bandpass', f: 300, to: 3500, q: 0.7, gain: 0.5, attack: 0.02 });
    this.noise(1.2, { type: 'lowpass', f: 900, gain: 0.25, attack: 0.1 });
  }
  frightEnd() {
    for (let i = 0; i < 5; i++) this.noise(0.05, { type: 'highpass', f: 2000, gain: 0.15, when: this.ctx.currentTime + i * 0.09 });
  }
  eat() {
    this.noise(0.5, { type: 'highpass', f: 3000, gain: 0.25 });
    this.tone(700, 0.7, { type: 'sawtooth', gain: 0.12, to: 60 });
  }
  death() {
    const t = this.ctx.currentTime;
    for (const k of [1, 1.06, 0.94]) this.tone(950 * k, 1.3, { type: 'sawtooth', gain: 0.22, to: 240 * k, when: t, attack: 0.01 });
    this.noise(1.4, { type: 'bandpass', f: 1800, q: 0.6, gain: 0.5, to: 400 });
    this.tone(45, 1.5, { gain: 0.6, to: 30, when: t + 0.05 });
  }
  extraLife() {
    for (const f of [880, 1320]) this.tone(f, 1.4, { gain: 0.08 });
  }
  bonusSpawn() {
    this.noise(0.8, { type: 'bandpass', f: 2200, q: 3, gain: 0.12 });
    const t = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) this.tone(1050, 0.08, { type: 'square', gain: 0.04, when: t + 0.9 + i * 0.16 });
  }
  bonusEat() {
    const t = this.ctx.currentTime;
    [660, 880, 990].forEach((f, i) => this.tone(f, 0.5, { gain: 0.08, when: t + i * 0.09 }));
  }
  radio() {
    // talkie : souffle, puis des bribes de voix
    const t = this.ctx.currentTime;
    this.noise(0.25, { type: 'bandpass', f: 1800, q: 2, gain: 0.25 });
    for (let i = 0; i < 7; i++)
      this.tone(320 + Math.random() * 260, 0.09, { type: 'sawtooth', gain: 0.05, when: t + 0.3 + i * 0.12, dest: this.radioBus() });
    this.noise(1.3, { type: 'bandpass', f: 2200, q: 1.5, gain: 0.08, when: t + 0.25 });
  }
  private radioBus() {
    const f = this.filter('bandpass', 1500, 2);
    f.connect(this.master);
    return f;
  }
  powerCut() {
    this.tone(90, 0.9, { gain: 0.35, to: 25 });
    this.noise(0.12, { type: 'highpass', f: 2500, gain: 0.25 });
    this.setPower(0);
  }
  powerOn() {
    const t = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) this.tone(30, 0.25, { type: 'sawtooth', gain: 0.25, to: 55, when: t + i * 0.3 });
    setTimeout(() => this.setPower(1), 900);
  }
  thunder(delay: number) {
    const when = this.ctx.currentTime + delay;
    this.noise(3.5, { type: 'lowpass', f: 400, to: 60, gain: 0.7, when, attack: 0.04 });
    this.noise(0.4, { type: 'lowpass', f: 1500, gain: 0.25, when, attack: 0.01 });
  }
  siren() {
    // sirène d'alerte tornade, au loin
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(260, t);
    o.frequency.linearRampToValueAtTime(640, t + 6);
    o.frequency.linearRampToValueAtTime(260, t + 13);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05, t + 2);
    g.gain.setValueAtTime(0.05, t + 10);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 13);
    o.connect(this.filter('lowpass', 900, 0.7)).connect(g).connect(this.ambience);
    o.start(t);
    o.stop(t + 13.2);
  }
  whisper(pan: number) {
    const p = this.ctx.createStereoPanner();
    p.pan.value = pan;
    p.connect(this.master);
    const t = this.ctx.currentTime;
    for (let i = 0; i < 6; i++)
      this.noise(0.18 + Math.random() * 0.2, { type: 'bandpass', f: 2600 + Math.random() * 1500, q: 6, gain: 0.12, when: t + i * 0.22, dest: p, attack: 0.05 });
  }
  stinger() {
    for (const f of [311, 330, 466]) this.tone(f, 1.6, { type: 'triangle', gain: 0.09, attack: 0.02 });
    this.noise(0.3, { type: 'highpass', f: 4000, gain: 0.15 });
  }
  levelClear() {
    this.powerOn();
    const t = this.ctx.currentTime;
    [392, 494, 587].forEach((f, i) => this.tone(f, 1.8, { gain: 0.06, when: t + 0.4 + i * 0.25 }));
  }

  // Écoute à la place du joueur ; les voix suivent les ennemis.
  // Écoute à la place du joueur ; chaque monstre a sa voix, placée dans l'espace.
  update(
    listener: { x: number; z: number; yaw: number },
    enemies: { x: number; z: number; kind: string; state: string; stun: boolean; fake: boolean; moving: boolean }[],
    threat: number,
    fright: number,
  ) {
    if (!this.started || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const L = this.ctx.listener;
    if (L.positionX) {
      L.positionX.setValueAtTime(listener.x, t);
      L.positionY.setValueAtTime(1.6, t);
      L.positionZ.setValueAtTime(listener.z, t);
      L.forwardX.setValueAtTime(-Math.sin(listener.yaw), t);
      L.forwardY.setValueAtTime(0, t);
      L.forwardZ.setValueAtTime(-Math.cos(listener.yaw), t);
      L.upX.setValueAtTime(0, t);
      L.upY.setValueAtTime(1, t);
      L.upZ.setValueAtTime(0, t);
    } else {
      L.setPosition(listener.x, 1.6, listener.z);
      L.setOrientation(-Math.sin(listener.yaw), 0, -Math.cos(listener.yaw), 0, 1, 0);
    }
    enemies.forEach((e, i) => {
      const v = this.voices[i];
      if (!v || e.fake) return;
      if (v.positionX) {
        v.positionX.setValueAtTime(e.x, t);
        v.positionY.setValueAtTime(1.5, t);
        v.positionZ.setValueAtTime(e.z, t);
      } else v.setPosition(e.x, 1.5, e.z);
      if (t < (this.next[i] ?? 0)) return;
      if (e.stun) {
        // aveuglé : il gémit
        this.tone(640, 0.6, { gain: 0.14, to: 300, dest: v, when: t, attack: 0.05 });
        this.next[i] = t + 1.4 + Math.random() * 0.5;
        return;
      }
      switch (e.kind) {
        case 'roue':
          if (!e.moving) return void (this.next[i] = t + 0.5);
          this.squeak(v, t, 1);
          this.next[i] = t + (e.state === 'chase' ? 0.45 : 0.7) + Math.random() * 0.25;
          break;
        case 'toux':
          if (e.state === 'warn') return void (this.next[i] = t + 2);
          this.cough(v, t);
          this.next[i] = t + 2.5 + Math.random() * 3;
          break;
        case 'echo':
          // un frottement de pieds nus, seulement quand il bouge
          if (e.moving) this.noise(0.25, { type: 'bandpass', f: 380, q: 1.2, gain: 0.35, dest: v, when: t, attack: 0.03 });
          this.next[i] = t + 0.28;
          break;
        case 'drap':
          if (e.state === 'dormant') {
            // un souffle lent sous le linge
            this.noise(1.2, { type: 'lowpass', f: 500, gain: 0.08, dest: v, when: t, attack: 0.5 });
            this.next[i] = t + 3 + Math.random() * 2;
          } else {
            this.noise(0.15, { type: 'bandpass', f: 900 + Math.random() * 400, q: 0.8, gain: 0.3, dest: v, when: t });
            this.next[i] = t + 0.35 + Math.random() * 0.2;
          }
          break;
        case 'bip':
          this.tone(980, 0.07, { gain: 0.22, dest: v, when: t });
          this.next[i] = t + (e.state === 'chase' ? 0.35 : 0.95);
          break;
        case 'disj':
          // bourdonnement électrique, grésillements
          this.tone(50, 0.9, { type: 'sawtooth', gain: 0.25, dest: v, when: t, attack: 0.1 });
          this.tone(100, 0.9, { type: 'square', gain: 0.05, dest: v, when: t, attack: 0.1 });
          for (let k = 0; k < 4; k++) this.noise(0.03, { type: 'highpass', f: 3000, gain: 0.2, dest: v, when: t + Math.random() * 0.8 });
          this.next[i] = t + 0.85;
          break;
      }
    });
    // cœur : plus vite quand un monstre est près
    if (threat > 0.12 && t >= this.heartAt) {
      const g = 0.15 + threat * 0.5;
      this.tone(58, 0.14, { gain: g, to: 40, when: t });
      this.tone(52, 0.16, { gain: g * 0.7, to: 36, when: t + 0.17 });
      this.heartAt = t + 60 / (62 + threat * 90);
    }
    if (fright > 0 && t >= this.crackleAt) {
      this.noise(0.03, { type: 'highpass', f: 2500 + Math.random() * 3000, gain: 0.06 + Math.random() * 0.06 });
      this.crackleAt = t + 0.03 + Math.random() * 0.12;
    }
  }

  // --- nouveaux sons de la v4 ---
  coughAt(i: number) {
    const v = this.voices[i];
    if (!v) return;
    const t = this.ctx.currentTime;
    for (let k = 0; k < 4; k++) this.noise(0.16, { type: 'bandpass', f: 600 - k * 50, q: 1.2, gain: 0.7, dest: v, when: t + k * 0.25, attack: 0.008 });
  }
  shriek(i: number) {
    const v = this.voices[i] ?? this.master;
    this.tone(1300, 0.7, { type: 'sawtooth', gain: 0.25, to: 420, dest: v });
    this.noise(0.6, { type: 'bandpass', f: 2200, q: 0.8, gain: 0.4, dest: v, to: 600 });
  }
  throwAt(i: number) {
    const v = this.voices[i] ?? this.master;
    this.noise(0.25, { type: 'bandpass', f: 700, to: 2400, q: 1, gain: 0.3, dest: v });
  }
  hit() {
    this.tone(90, 0.3, { gain: 0.5, to: 40 });
    this.noise(0.3, { type: 'lowpass', f: 800, gain: 0.4 });
  }
  power(id: string) {
    const t = this.ctx.currentTime;
    if (id === 'adrenaline') {
      this.noise(0.5, { type: 'bandpass', f: 300, to: 2000, q: 1, gain: 0.3 });
      for (let k = 0; k < 4; k++) this.tone(62, 0.12, { gain: 0.5, to: 40, when: t + k * 0.22 });
    } else if (id === 'flash') {
      this.tone(2000, 0.5, { gain: 0.08, to: 6000 });
      this.noise(0.25, { type: 'highpass', f: 1500, gain: 0.6, when: t + 0.45 });
    } else if (id === 'cameras') {
      this.radio();
    } else {
      this.tone(60, 1.2, { type: 'sine', gain: 0.4, to: 120, attack: 0.1 });
      this.tone(180, 1.2, { type: 'triangle', gain: 0.06, attack: 0.1 });
    }
  }
  frenzy() {
    const t = this.ctx.currentTime;
    for (let k = 0; k < 6; k++) this.tone(k % 2 ? 520 : 690, 0.3, { type: 'square', gain: 0.07, when: t + k * 0.35 });
    this.tone(45, 2.5, { gain: 0.5, to: 30, attack: 0.05 });
  }
  key() {
    const t = this.ctx.currentTime;
    this.tone(1800, 0.4, { type: 'triangle', gain: 0.1, when: t });
    this.tone(2400, 0.5, { type: 'triangle', gain: 0.08, when: t + 0.08 });
    this.tone(36, 3, { type: 'sawtooth', gain: 0.25, to: 28, when: t + 0.4, attack: 0.3 });
  }
  elevator() {
    const t = this.ctx.currentTime;
    this.tone(880, 1.2, { gain: 0.12, when: t });
    this.tone(660, 1.5, { gain: 0.1, when: t + 0.4 });
  }

  private squeak(dest: Dest, when: number, k: number) {
    this.tone(1150 * k, 0.16, { gain: 0.3, to: 1400 * k, dest, when, attack: 0.02 });
    this.tone(1400 * k, 0.12, { gain: 0.2, to: 1000 * k, dest, when: when + 0.16 });
    this.noise(0.4, { type: 'lowpass', f: 220, gain: 0.25, dest, when });
  }

  private cough(dest: Dest, when: number) {
    const n = 2 + Math.floor(Math.random() * 2);
    for (let k = 0; k < n; k++) this.noise(0.13, { type: 'bandpass', f: 650 - k * 60, q: 1.4, gain: 0.5, dest, when: when + k * 0.21, attack: 0.008 });
  }
}
