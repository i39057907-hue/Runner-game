// One Web Audio mixer: sources -> bus (sfx | music) -> master -> limiter -> out.
// Recorded CC0 sounds for coin/jump/land/steps/impact; the rest is synthesized.
import type { GameEvent, GameState } from "./sim";

const FILES = {
  coin: "/audio/coin.ogg",
  jump: "/audio/jump.ogg",
  land: "/audio/land.ogg",
  steps: "/audio/walking.ogg",
  hit: "/audio/break.ogg",
  fall: "/audio/fall.ogg",
} as const;
type SoundName = keyof typeof FILES;

// D minor adventure loop, 16 steps per bar.
const BASS = [38, 38, 34, 34, 36, 36, 33, 33]; // D2 D2 Bb1 Bb1 C2 C2 A1 A1 (one per bar)
const ARP = [0, 7, 12, 15, 12, 7, 12, 19]; // offsets over the bar's root
const LEAD = [
  74, 0, 77, 0, 76, 74, 0, 72, 74, 0, 0, 69, 0, 0, 0, 0, 70, 0, 74, 0, 72, 70, 0, 69, 70, 0, 0, 65,
  0, 0, 0, 0, 72, 0, 76, 0, 74, 72, 0, 71, 72, 0, 0, 67, 0, 0, 0, 0, 69, 0, 73, 0, 76, 0, 73, 0, 69,
  0, 0, 0, 0, 0, 0, 0,
];
const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

export function createAudio() {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let sfx: GainNode | null = null;
  let music: GainNode | null = null;
  let analyser: AnalyserNode | null = null;
  let noise: AudioBuffer | null = null;
  const buffers = new Map<SoundName, AudioBuffer>();
  let muted = false;
  let musicOn = false;
  let nextNote = 0;
  let stepIndex = 0;
  let scheduler: ReturnType<typeof setInterval> | null = null;
  let steps: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  let drone: { gain: GainNode } | null = null;
  let lastCoin = 0;
  let coinStreak = 0;

  function ensure(): AudioContext | null {
    if (ctx) return ctx;
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    const c = new Ctor();
    ctx = c;
    const limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.ratio.value = 12;
    master = c.createGain();
    master.gain.value = muted ? 0 : 0.9;
    analyser = c.createAnalyser();
    master.connect(limiter).connect(analyser).connect(c.destination);
    sfx = c.createGain();
    sfx.gain.value = 0.9;
    sfx.connect(master);
    music = c.createGain();
    music.gain.value = 0.32;
    music.connect(master);

    noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    for (const name of Object.keys(FILES) as SoundName[]) {
      fetch(FILES[name])
        .then((r) => r.arrayBuffer())
        .then((b) => c.decodeAudioData(b))
        .then((buf) => buffers.set(name, buf))
        .catch(() => undefined);
    }
    return c;
  }

  function play(name: SoundName, volume = 1, rate = 1) {
    const buf = buffers.get(name);
    if (!ctx || !sfx || !buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = volume;
    src.connect(g).connect(sfx);
    src.start();
  }

  function tone(
    out: AudioNode,
    type: OscillatorType,
    freq: number,
    at: number,
    dur: number,
    vol: number,
    endFreq?: number,
  ) {
    if (!ctx) return;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, at + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + dur + 0.05);
  }

  function noiseBurst(
    out: AudioNode,
    at: number,
    dur: number,
    vol: number,
    filter: BiquadFilterType,
    f0: number,
    f1: number,
  ) {
    if (!ctx || !noise) return;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.setValueAtTime(f0, at);
    f.frequency.exponentialRampToValueAtTime(f1, at + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(f).connect(g).connect(out);
    src.start(at);
    src.stop(at + dur + 0.05);
  }

  function growl(long = false) {
    if (!ctx || !sfx) return;
    const at = ctx.currentTime;
    const dur = long ? 2.2 : 1.3;
    const out = ctx.createBiquadFilter();
    out.type = "lowpass";
    out.frequency.setValueAtTime(260, at);
    out.frequency.linearRampToValueAtTime(900, at + dur * 0.35);
    out.frequency.linearRampToValueAtTime(180, at + dur);
    const trem = ctx.createGain();
    trem.gain.value = 0.6;
    const lfo = ctx.createOscillator();
    lfo.type = "sawtooth";
    lfo.frequency.value = 27;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.4;
    lfo.connect(lfoGain).connect(trem.gain);
    lfo.start(at);
    lfo.stop(at + dur + 0.1);
    out.connect(trem).connect(sfx);
    tone(out, "sawtooth", 95, at, dur, 0.5, 48);
    tone(out, "sawtooth", 143, at, dur, 0.3, 61);
    tone(out, "square", 47, at, dur, 0.35, 34);
    noiseBurst(out, at, dur, 0.35, "bandpass", 700, 250);
  }

  function magic() {
    if (!ctx || !sfx) return;
    const at = ctx.currentTime;
    noiseBurst(sfx, at, 1.1, 0.16, "bandpass", 500, 6000);
    [62, 69, 74, 77, 81, 86, 89].forEach((n, i) => {
      if (sfx) tone(sfx, "sine", midi(n + 12), at + i * 0.07, 0.7, 0.09);
    });
    tone(sfx, "triangle", 880, at, 1.2, 0.06, 220);
  }

  function gameOver() {
    if (!ctx || !sfx) return;
    const at = ctx.currentTime + 0.5;
    [62, 58, 55, 50].forEach((n, i) => {
      if (!sfx) return;
      tone(sfx, "triangle", midi(n), at + i * 0.3, 0.6, 0.22);
      tone(sfx, "sawtooth", midi(n - 12), at + i * 0.3, 0.6, 0.08);
    });
  }

  function scheduleMusic() {
    if (!ctx || !music || !musicOn) return;
    const stepLen = 60 / 132 / 4;
    if (nextNote < ctx.currentTime) nextNote = ctx.currentTime + 0.05;
    while (nextNote < ctx.currentTime + 0.25) {
      const bar = Math.floor(stepIndex / 16) % BASS.length;
      const inBar = stepIndex % 16;
      const root = BASS[bar] ?? 38;
      if (inBar % 4 === 0) tone(music, "triangle", midi(root), nextNote, stepLen * 3.6, 0.5);
      if (inBar % 2 === 0) {
        const off = ARP[(inBar / 2) % ARP.length] ?? 0;
        tone(music, "square", midi(root + 12 + off), nextNote, stepLen * 1.6, 0.07);
      }
      const lead = LEAD[(stepIndex >> 1) % LEAD.length] ?? 0;
      if (stepIndex % 2 === 0 && lead > 0) {
        tone(music, "sawtooth", midi(lead), nextNote, stepLen * 3.4, 0.09);
        tone(music, "sine", midi(lead), nextNote, stepLen * 3.4, 0.14);
      }
      // drums: low tom on the beat, shaker on off-beats
      if (inBar % 8 === 0) tone(music, "sine", 110, nextNote, 0.22, 0.6, 45);
      if (inBar % 8 === 4 || inBar === 14) tone(music, "sine", 170, nextNote, 0.16, 0.35, 80);
      if (inBar % 2 === 1) noiseBurst(music, nextNote, 0.05, 0.08, "highpass", 6000, 8000);
      nextNote += stepLen;
      stepIndex++;
    }
  }

  function startMusic() {
    const c = ensure();
    if (!c || !master) return;
    void c.resume();
    musicOn = true;
    if (!scheduler) scheduler = setInterval(scheduleMusic, 60);
    if (!drone && music) {
      // low suspense drone that swells while the monster is in sight
      const g = c.createGain();
      g.gain.value = 0;
      const f = c.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = 220;
      for (const freq of [49, 51.5, 73.4]) {
        const o = c.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = freq;
        o.connect(f);
        o.start();
      }
      f.connect(g).connect(master);
      drone = { gain: g };
    }
  }

  function stopMusic() {
    musicOn = false;
    if (scheduler) {
      clearInterval(scheduler);
      scheduler = null;
    }
    if (ctx && drone) drone.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
    setSteps(false, 1);
  }

  function setSteps(on: boolean, rate: number) {
    if (!ctx || !sfx) return;
    if (on && !steps) {
      const buf = buffers.get("steps");
      if (!buf) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain).connect(sfx);
      src.start();
      steps = { src, gain };
    }
    if (steps) {
      steps.gain.gain.setTargetAtTime(on ? 0.5 : 0, ctx.currentTime, 0.04);
      steps.src.playbackRate.setTargetAtTime(rate, ctx.currentTime, 0.1);
    }
  }

  return {
    /** Call from a user gesture. */
    unlock() {
      const c = ensure();
      if (c && c.state !== "running") void c.resume();
    },
    startMusic,
    stopMusic,
    pause() {
      setSteps(false, 1);
      if (ctx && ctx.state === "running") void ctx.suspend();
    },
    resume() {
      if (ctx && ctx.state !== "running") void ctx.resume();
    },
    setMuted(value: boolean) {
      muted = value;
      if (ctx && master) master.gain.setTargetAtTime(value ? 0 : 0.9, ctx.currentTime, 0.03);
    },
    /** Per-frame: footsteps follow the run, the drone follows the monster. */
    update(state: GameState, running: boolean) {
      if (!ctx) return;
      const onFoot = running && state.grounded && state.slideT <= 0 && state.phase === "running";
      setSteps(onFoot, 0.9 + state.speed / 22);
      if (drone) {
        const want = running && state.monster.visible ? 0.1 + state.threat * 0.05 : 0;
        drone.gain.gain.setTargetAtTime(want, ctx.currentTime, 0.4);
      }
      if (music) {
        const duck = state.monster.visible && running ? 0.2 : 0.32;
        music.gain.setTargetAtTime(duck, ctx.currentTime, 0.3);
      }
    },
    onEvent(e: GameEvent) {
      if (!ctx || !sfx) return;
      const now = ctx.currentTime;
      switch (e.type) {
        case "jump":
          play("jump", 0.8);
          tone(sfx, "sine", 300, now, 0.18, 0.12, 620);
          break;
        case "land":
          play("land", 0.9);
          break;
        case "slide":
          noiseBurst(sfx, now, 0.5, 0.3, "bandpass", 2400, 500);
          break;
        case "coin": {
          coinStreak = now - lastCoin < 0.5 ? Math.min(coinStreak + 1, 8) : 0;
          lastCoin = now;
          play("coin", 0.55, 1 + coinStreak * 0.06);
          tone(sfx, "sine", 1320 * (1 + coinStreak * 0.06), now, 0.18, 0.07, 1980);
          break;
        }
        case "hit":
          play("hit", 1);
          tone(sfx, "sine", 140, now, 0.3, 0.6, 40);
          noiseBurst(sfx, now, 0.25, 0.4, "lowpass", 1800, 200);
          break;
        case "monsterAppear":
          growl();
          break;
        case "monsterVanish":
          magic();
          break;
        case "gameover":
          growl(true);
          play("fall", 0.9, 0.7);
          gameOver();
          break;
        case "lane":
          noiseBurst(sfx, now, 0.09, 0.07, "highpass", 1500, 3500);
          break;
      }
    },
    /** Peak level 0..1 on the master bus, for checks. */
    level(): number {
      if (!analyser) return 0;
      const data = new Float32Array(analyser.fftSize);
      analyser.getFloatTimeDomainData(data);
      let peak = 0;
      for (const v of data) peak = Math.max(peak, Math.abs(v));
      return peak;
    },
    dispose() {
      stopMusic();
      if (ctx) void ctx.close();
      ctx = null;
    },
  };
}

export type GameAudio = ReturnType<typeof createAudio>;
