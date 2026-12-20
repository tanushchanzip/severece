/**
 * File: /lib/game/audio.ts
 * Reason: Complete acoustic & physical-modeling Web Audio engine replacing electronic
 * sawtooth synth loops and harsh blips with genuine physical foley and a brooding
 * 92 BPM dark-orchestral Colosseum score:
 * - True stereo stone amphitheater ConvolverNode reverb with early wall reflections
 * - Pre-baked White, Pink (-3dB/oct), and Brown (-6dB/oct) acoustic noise buffers
 * - Euler-Bernoulli free-free steel bar inharmonic modal synthesis with stereo beating
 * - Laminar + edge-whistle (tachikaze) stereo-panned sword air-shear whooshes
 * - Acoustic O-Daiko / Shime-Daiko Taiko war drums + hardwood rim knocks
 * - Bowed cello & contrabass ostinato sculpted through wooden-body formant filters
 * - Cathedral dark choir vowel-formant swells & authentic low brass horn blooms
 * - Living nocturnal Colosseum crowd bed that breathes and roars on parries/kills
 */

import type { SpecialAttackId } from './types';

/**
 * Euler-Bernoulli free-free metallic bar inharmonic overtone ratios.
 * Reason: Real forged sword blades vibrate at non-integer physical modes rather than
 * harmonic synth octaves, giving clashes and parries unmistakable realistic steel shimmer.
 */
const STEEL_BAR_MODES = [1.0, 2.756, 5.404, 8.933, 13.34] as const;

/**
 * Generates a subtle warm tape/tube saturation curve (gentle odd+even harmonic warmth,
 * never harsh fuzz distortion) so acoustic drums and heavy steel impacts feel analog and full.
 */
function createWarmSaturationCurve(drive = 3.2): Float32Array<ArrayBuffer> {
  const samples = 1024;
  const buffer = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buffer);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = Math.tanh(x * drive) / Math.tanh(drive);
  }
  return curve;
}

/**
 * Synthesizes a realistic stereo open-air stone Colosseum Impulse Response:
 * distinct early stone-podium reflection taps (14ms–95ms, stereo decorrelated)
 * followed by a progressively high-frequency-damped warm limestone diffuse tail.
 */
function createColosseumImpulse(ctx: AudioContext, durationSec = 1.85): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * durationSec);
  const impulse = ctx.createBuffer(2, length, rate);

  const earlyTapsL = [0.014, 0.027, 0.043, 0.068, 0.094];
  const earlyTapsR = [0.017, 0.031, 0.049, 0.073, 0.102];

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    const taps = ch === 0 ? earlyTapsL : earlyTapsR;
    let lpState = 0;

    for (let i = 0; i < length; i++) {
      const t = i / length;
      // Progressive stone air-absorption damps high frequencies faster over time
      const coeff = 0.22 + t * 0.68;
      const white = Math.random() * 2 - 1;
      lpState = lpState * coeff + white * (1 - coeff);

      const env = Math.pow(1 - t, 3.1);
      data[i] = lpState * env * 0.55;
    }

    // Stamp realistic early masonry reflection spikes into the impulse
    taps.forEach((sec, idx) => {
      const idxSample = Math.floor(sec * rate);
      if (idxSample < length) {
        const tapGain = 0.58 / (idx * 0.55 + 1);
        const sign = idx % 2 === 0 ? 1 : -1;
        for (let k = 0; k < 24 && idxSample + k < length; k++) {
          data[idxSample + k] += sign * tapGain * Math.exp(-k * 0.25);
        }
      }
    });
  }
  return impulse;
}

/**
 * Generates pre-baked White, Pink (-3dB/oct Paul Kellet), and Brown (-6dB/oct) noise
 * buffers for realistic wind whooshes, stone rubble, crowd ambience, and metallic grit.
 */
function createAcousticNoiseBuffers(ctx: AudioContext): {
  white: AudioBuffer;
  pink: AudioBuffer;
  brown: AudioBuffer;
} {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * 2.5);

  const white = ctx.createBuffer(1, length, rate);
  const pink = ctx.createBuffer(1, length, rate);
  const brown = ctx.createBuffer(1, length, rate);

  const wData = white.getChannelData(0);
  const pData = pink.getChannelData(0);
  const bData = brown.getChannelData(0);

  // Paul Kellet pink noise state variables
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  let lastBrown = 0;

  for (let i = 0; i < length; i++) {
    const w = Math.random() * 2 - 1;
    wData[i] = w;

    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.96900 * b2 + w * 0.1538520;
    b3 = 0.86650 * b3 + w * 0.3104856;
    b4 = 0.55000 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.0168980;
    pData[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11));
    b6 = w * 0.115926;

    lastBrown = (lastBrown + 0.028 * w) / 1.028;
    bData[i] = Math.max(-1, Math.min(1, lastBrown * 3.1));
  }

  return { white, pink, brown };
}

/**
 * Acoustic & physical-modeling procedural audio engine for SEVERANCE.
 * Delivers real-feeling Damascus steel resonance, laminar air-cut whooshes,
 * acoustic Taiko war drums, bowed cello ostinatos, dark choral swells, and
 * living Colosseum crowd ambience with zero external audio assets.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private dryBus: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private warmBus: GainNode | null = null;
  private musicBus: GainNode | null = null;

  private whiteNoise: AudioBuffer | null = null;
  private pinkNoise: AudioBuffer | null = null;
  private brownNoise: AudioBuffer | null = null;

  // Continuous subtle nocturnal Colosseum crowd & night-wind ambience nodes
  private crowdBedSource: AudioBufferSourceNode | null = null;
  private crowdBedGain: GainNode | null = null;

  private muted = false;
  private musicActive = false;
  private musicIntensity: 0 | 1 | 2 = 0; // 0 = Taiko + Cello, 1 = +Dark Choir, 2 = +War Horns & Double Taiko
  private seqTimer: number | null = null;
  private nextStepTime = 0;
  private stepIndex = 0;

  /**
   * Unlocks Web Audio on first user gesture and routes the mastering chain:
   * Dry / Warm Analog Bus / Stone Colosseum Convolver -> Master DynamicsCompressor -> MasterGain.
   */
  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();

      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -12;
      compressor.knee.value = 16;
      compressor.ratio.value = 4.5;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.16;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.72;

      this.dryBus = this.ctx.createGain();
      this.dryBus.gain.value = 0.95;

      // Stereo Colosseum stone amphitheater convolution reverb
      const convolver = this.ctx.createConvolver();
      convolver.buffer = createColosseumImpulse(this.ctx, 1.85);
      const reverbTone = this.ctx.createBiquadFilter();
      reverbTone.type = 'lowpass';
      reverbTone.frequency.value = 4400;
      this.reverbSend = this.ctx.createGain();
      this.reverbSend.gain.value = 0.42;

      // Subtle warm tape saturation bus for Taiko drums, low brass, and heavy body impacts
      const saturator = this.ctx.createWaveShaper();
      saturator.curve = createWarmSaturationCurve(2.8);
      saturator.oversample = '2x';
      const warmOut = this.ctx.createGain();
      warmOut.gain.value = 0.78;
      this.warmBus = this.ctx.createGain();
      this.warmBus.gain.value = 1.0;

      // Dedicated orchestral score bus balanced cleanly underneath visceral combat SFX
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 0.68;

      this.dryBus.connect(compressor);
      this.reverbSend.connect(convolver);
      convolver.connect(reverbTone);
      reverbTone.connect(compressor);
      this.warmBus.connect(saturator);
      saturator.connect(warmOut);
      warmOut.connect(compressor);
      this.musicBus.connect(compressor);

      compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      const buffers = createAcousticNoiseBuffers(this.ctx);
      this.whiteNoise = buffers.white;
      this.pinkNoise = buffers.pink;
      this.brownNoise = buffers.brown;
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    if (this.musicActive) {
      this.startAmbienceBed();
      if (this.seqTimer === null) {
        this.startSequencer();
      }
    }
  }

  /** Toggles global audio mute immediately. */
  public setMuted(nextMuted: boolean): void {
    this.muted = nextMuted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(nextMuted ? 0 : 0.72, this.ctx.currentTime, 0.025);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  /** Scales orchestral arrangement intensity dynamically with player Style Rank. */
  public setMusicIntensity(level: 0 | 1 | 2): void {
    this.musicIntensity = level;
  }

  /** Starts or stops both the brooding dark-orchestral score and subtle Colosseum crowd bed. */
  public setAmbientActive(active: boolean): void {
    this.musicActive = active;
    if (active) {
      if (this.ctx) {
        this.startAmbienceBed();
        if (this.seqTimer === null) {
          this.startSequencer();
        }
      }
    } else {
      this.stopSequencer();
      this.stopAmbienceBed();
    }
  }

  /** Launches a quiet, realistic distant night-stadium murmur bed beneath combat. */
  private startAmbienceBed(): void {
    if (!this.ctx || !this.pinkNoise || !this.reverbSend || this.crowdBedSource) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkNoise;
    src.loop = true;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'bandpass';
    lp.frequency.value = 340;
    lp.Q.value = 0.85;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 1.4);

    src.connect(lp);
    lp.connect(gain);
    gain.connect(this.reverbSend);
    src.start(now);

    this.crowdBedSource = src;
    this.crowdBedGain = gain;
  }

  private stopAmbienceBed(): void {
    if (this.crowdBedGain && this.ctx) {
      try {
        this.crowdBedGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.15);
      } catch {
        // Ignore gain stop error if context closed
      }
    }
    if (this.crowdBedSource) {
      const ref = this.crowdBedSource;
      this.crowdBedSource = null;
      this.crowdBedGain = null;
      window.setTimeout(() => {
        try {
          ref.stop();
        } catch {
          // Ignore already-stopped source
        }
      }, 450);
    }
  }

  /**
   * Launches a 92 BPM dark-orchestral lookahead step sequencer (16th-note resolution).
   * Reason: 92 BPM carries real gladiatorial weight & orchestral grandeur instead of
   * sounding like a frantic electronic chiptune loop.
   */
  private startSequencer(): void {
    if (!this.ctx || this.seqTimer !== null) return;
    this.stepIndex = 0;
    this.nextStepTime = this.ctx.currentTime + 0.06;
    const stepDur = 60 / 92 / 4; // 163ms per 16th note

    this.seqTimer = window.setInterval(() => {
      if (!this.ctx || !this.musicActive || this.muted) return;
      if (this.nextStepTime < this.ctx.currentTime - 0.3) {
        this.nextStepTime = this.ctx.currentTime + 0.05;
      }
      while (this.nextStepTime < this.ctx.currentTime + 0.18) {
        this.scheduleOrchestralStep(this.stepIndex, this.nextStepTime, stepDur);
        this.nextStepTime += stepDur;
        this.stepIndex = (this.stepIndex + 1) % 64; // 4-bar cinematic phrase
      }
    }, 40);
  }

  private stopSequencer(): void {
    if (this.seqTimer !== null) {
      clearInterval(this.seqTimer);
      this.seqTimer = null;
    }
  }

  /**
   * Synthesizes an authentic acoustic O-Daiko (deep war drum) or Shime-Daiko strike:
   * leather beater contact slap + resonant hide pitch drop + warm Colosseum hall boom.
   */
  private triggerTaiko(t: number, deep: boolean, velocity: number): void {
    if (!this.ctx || !this.warmBus || !this.reverbSend || !this.musicBus || !this.pinkNoise) return;

    // 1. Tensioned animal-hide resonant membrane with natural pitch bend
    const body = this.ctx.createOscillator();
    body.type = 'sine';
    const startF = deep ? 112 : 215;
    const endF = deep ? 43 : 118;
    const dur = deep ? 0.56 : 0.24;
    body.frequency.setValueAtTime(startF, t);
    body.frequency.exponentialRampToValueAtTime(endF, t + (deep ? 0.14 : 0.065));

    const bodyEnv = this.ctx.createGain();
    bodyEnv.gain.setValueAtTime(0.001, t);
    bodyEnv.gain.linearRampToValueAtTime(velocity * (deep ? 0.52 : 0.28), t + 0.006);
    bodyEnv.gain.exponentialRampToValueAtTime(0.0008, t + dur);

    body.connect(bodyEnv);
    bodyEnv.connect(this.musicBus);
    bodyEnv.connect(this.reverbSend);
    body.start(t);
    body.stop(t + dur + 0.03);

    // 2. Leather mallet / drumskin attack slap transient (eliminates synthetic sine feel)
    const slap = this.ctx.createBufferSource();
    slap.buffer = this.pinkNoise;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(deep ? 320 : 1280, t);
    bp.Q.value = deep ? 1.1 : 1.8;

    const slapEnv = this.ctx.createGain();
    slapEnv.gain.setValueAtTime(velocity * (deep ? 0.34 : 0.26), t);
    slapEnv.gain.exponentialRampToValueAtTime(0.001, t + (deep ? 0.075 : 0.042));

    slap.connect(bp);
    bp.connect(slapEnv);
    slapEnv.connect(this.musicBus);
    slapEnv.connect(this.reverbSend);
    slap.start(t);
    slap.stop(t + 0.09);
  }

  /** Synthesizes a dry wooden Taiko rim knock (Ka) for realistic rhythmic articulation. */
  private triggerWoodRim(t: number, velocity: number): void {
    if (!this.ctx || !this.musicBus || !this.reverbSend) return;
    [780, 1490].forEach((f, idx) => {
      if (!this.ctx || !this.musicBus || !this.reverbSend) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f * this.jitter(0.03), t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(velocity * (idx === 0 ? 0.12 : 0.07), t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.045);
      osc.connect(g);
      g.connect(this.musicBus);
      g.connect(this.reverbSend);
      osc.start(t);
      osc.stop(t + 0.055);
    });
  }

  /**
   * Synthesizes a realistic bowed Cello / Contrabass note sculpted through a wooden
   * string-instrument body formant resonator (240Hz main belly + 680Hz bridge) with
   * natural 40ms bow-hair onset and subtle rosin texture.
   */
  private triggerBowedCello(t: number, freq: number, dur: number, velocity: number): void {
    if (!this.ctx || !this.musicBus || !this.reverbSend) return;

    // Slightly detuned double-section strings (ensemble cello + contrabass thickness)
    const oscA = this.ctx.createOscillator();
    const oscB = this.ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscB.type = 'sawtooth';
    oscA.frequency.setValueAtTime(freq, t);
    oscB.frequency.setValueAtTime(freq * 1.0045, t);

    // Subtle acoustic string vibrato (5.1 Hz)
    const vib = this.ctx.createOscillator();
    const vibDepth = this.ctx.createGain();
    vib.frequency.value = 5.1;
    vibDepth.gain.value = freq * 0.0055;
    vib.connect(vibDepth);
    vibDepth.connect(oscA.frequency);
    vibDepth.connect(oscB.frequency);

    // Wooden cello body formant filter bank (kills raw harsh electronic sawtooth buzz!)
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(freq * 4.2, t);
    lp.frequency.linearRampToValueAtTime(freq * 6.0, t + Math.min(0.09, dur * 0.35));
    lp.frequency.exponentialRampToValueAtTime(Math.max(220, freq * 2.4), t + dur);
    lp.Q.value = 1.4;

    const bodyPeak = this.ctx.createBiquadFilter();
    bodyPeak.type = 'peaking';
    bodyPeak.frequency.value = 245;
    bodyPeak.Q.value = 2.2;
    bodyPeak.gain.value = 5.5;

    const env = this.ctx.createGain();
    const attack = Math.min(0.055, dur * 0.25);
    env.gain.setValueAtTime(0.0008, t);
    env.gain.linearRampToValueAtTime(velocity * 0.16, t + attack);
    env.gain.setValueAtTime(velocity * 0.14, Math.max(t + attack, t + dur * 0.72));
    env.gain.exponentialRampToValueAtTime(0.0006, t + dur + 0.08);

    oscA.connect(lp);
    oscB.connect(lp);
    lp.connect(bodyPeak);
    bodyPeak.connect(env);
    env.connect(this.musicBus);
    env.connect(this.reverbSend);

    oscA.start(t);
    oscB.start(t);
    vib.start(t);
    const stopAt = t + dur + 0.1;
    oscA.stop(stopAt);
    oscB.stop(stopAt);
    vib.stop(stopAt);
  }

  /**
   * Synthesizes a dark cathedral choral swell using dual human vocal-tract vowel
   * formants ("Oh/Ah" at 490Hz & 1040Hz) floating softly through the stone reverb.
   */
  private triggerChoirChord(t: number, freqs: number[], dur: number, level: number): void {
    if (!this.ctx || !this.reverbSend || !this.musicBus) return;

    const formantA = this.ctx.createBiquadFilter();
    formantA.type = 'bandpass';
    formantA.frequency.value = 490;
    formantA.Q.value = 3.2;

    const formantB = this.ctx.createBiquadFilter();
    formantB.type = 'bandpass';
    formantB.frequency.value = 1040;
    formantB.Q.value = 3.8;

    const sum = this.ctx.createGain();
    sum.gain.setValueAtTime(0.0008, t);
    sum.gain.linearRampToValueAtTime(level, t + dur * 0.35);
    sum.gain.exponentialRampToValueAtTime(0.0006, t + dur);

    formantA.connect(sum);
    formantB.connect(sum);
    sum.connect(this.reverbSend);
    sum.connect(this.musicBus);

    freqs.forEach((f) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f * this.jitter(0.004), t);
      osc.connect(formantA);
      osc.connect(formantB);
      osc.start(t);
      osc.stop(t + dur + 0.05);
    });
  }

  /**
   * Synthesizes an authentic low orchestral Brass / War-Horn bloom with natural
   * embouchure lip-scoop and brass harmonic filter opening.
   */
  private triggerWarHorn(t: number, freq: number, dur: number, level: number): void {
    if (!this.ctx || !this.warmBus || !this.reverbSend || !this.musicBus) return;

    const oscA = this.ctx.createOscillator();
    const oscB = this.ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscB.type = 'sawtooth';
    // Natural brass lip-scoop into pitch over first 70ms
    oscA.frequency.setValueAtTime(freq * 0.985, t);
    oscA.frequency.linearRampToValueAtTime(freq, t + 0.075);
    oscB.frequency.setValueAtTime(freq * 1.004, t);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(190, t);
    lp.frequency.exponentialRampToValueAtTime(980, t + Math.min(0.24, dur * 0.35));
    lp.frequency.exponentialRampToValueAtTime(260, t + dur);
    lp.Q.value = 2.0;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(level, t + 0.14);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);

    oscA.connect(lp);
    oscB.connect(lp);
    lp.connect(g);
    g.connect(this.musicBus);
    g.connect(this.reverbSend);

    oscA.start(t);
    oscB.start(t);
    oscA.stop(t + dur + 0.05);
    oscB.stop(t + dur + 0.05);
  }

  /**
   * Schedules one 16th-note slice of the 4-bar 92 BPM dark-orchestral Colosseum score:
   * - Driving acoustic Taiko & Gran Cassa war-drum percussion
   * - Bowed cello & contrabass D-Phrygian ostinato
   * - Solemn dark choir chords (Style B+) and low war-horn swells (Style S+)
   */
  private scheduleOrchestralStep(step: number, t: number, stepDur: number): void {
    const bar = Math.floor(step / 16); // 0..3
    const s = step % 16;

    // 1. Deep O-Daiko War Drums (heavy ceremonial gladiatorial cadence)
    if (s === 0) {
      this.triggerTaiko(t, true, 0.92);
    } else if (s === 6 || s === 10) {
      this.triggerTaiko(t, true, 0.72);
    } else if (s === 14 && (bar === 1 || bar === 3 || this.musicIntensity >= 1)) {
      this.triggerTaiko(t, true, 0.65);
    }

    // 2. Mid Shime-Daiko & Hardwood Rim Cadence
    if (s === 4 || s === 12) {
      this.triggerTaiko(t, false, 0.78);
    } else if (s === 3 || s === 7 || s === 11 || (this.musicIntensity >= 2 && s === 15)) {
      this.triggerWoodRim(t, s === 11 ? 0.8 : 0.55);
    }

    // 3. Bowed Cello & Contrabass D-Phrygian Ostinato (D2=73.42, Eb2=77.78, F2=87.31, G2=98.0, A2=110.0, C2=65.41)
    const celloBars: (number | null)[][] = [
      [73.42, null, 73.42, null, 87.31, null, 73.42, null, 77.78, null, 73.42, null, 65.41, null, 73.42, null],
      [73.42, null, 73.42, null, 110.0, null, 98.0, null, 87.31, null, 77.78, null, 73.42, null, null, null],
      [77.78, null, 77.78, null, 98.0, null, 87.31, null, 77.78, null, 73.42, null, 65.41, null, 73.42, null],
      [110.0, null, 98.0, null, 87.31, null, 77.78, null, 73.42, null, null, null, 65.41, null, 73.42, null],
    ];
    const celloFreq = celloBars[bar][s];
    if (celloFreq) {
      this.triggerBowedCello(t, celloFreq, stepDur * 2.1, s === 0 ? 0.92 : 0.74);
      // Sub-octave contrabass pedal anchor on bar downbeats
      if (s === 0) {
        this.triggerBowedCello(t, celloFreq * 0.5, stepDur * 7.5, 0.65);
      }
    }

    // 4. Solemn Cathedral Choir Pad on bar downbeats (enters at Style Rank B+ or bars 0/2)
    if (s === 0 && (this.musicIntensity >= 1 || bar === 0 || bar === 2)) {
      const choirProgression: number[][] = [
        [146.83, 220.0, 293.66], // D minor open fifth
        [155.56, 220.0, 311.13], // Eb Phrygian tension
        [130.81, 196.0, 261.63], // C solemn cadence
        [146.83, 220.0, 349.23], // D minor full chord
      ];
      const choirGain = this.musicIntensity >= 2 ? 0.14 : this.musicIntensity === 1 ? 0.1 : 0.065;
      this.triggerChoirChord(t, choirProgression[bar], stepDur * 14.5, choirGain);
    }

    // 5. Low Orchestral War-Horn Swell at high intensity (Style S/SS/SSS fury!)
    if (this.musicIntensity >= 2 && s === 0 && (bar === 0 || bar === 2)) {
      this.triggerWarHorn(t, bar === 0 ? 73.42 : 77.78, stepDur * 11, 0.22);
    }
  }

  /** Small natural pitch variance helper so repeated physical strikes never sound robotic. */
  private jitter(amount = 0.06): number {
    return 1 - amount + Math.random() * amount * 2;
  }

  /**
   * Core Physical-Modeling Steel Bar Resonator:
   * Fires Euler-Bernoulli inharmonic modes with paired beating partials and stereo spread
   * so sword impacts, parries, and clashes sound like real forged high-carbon steel.
   */
  private triggerSteelModes(
    now: number,
    baseFreq: number,
    durationSec: number,
    gainLevel: number,
    modeCount: number,
    pan = 0
  ): void {
    if (!this.ctx || !this.dryBus || !this.reverbSend) return;

    const panner = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    const outDry = this.dryBus;
    const outRev = this.reverbSend;

    if (panner) {
      panner.pan.value = Math.max(-0.85, Math.min(0.85, pan));
      panner.connect(outDry);
      panner.connect(outRev);
    }

    const dest = panner ?? outDry;

    for (let i = 0; i < Math.min(modeCount, STEEL_BAR_MODES.length); i++) {
      const f = baseFreq * STEEL_BAR_MODES[i];
      if (f > 14500) continue; // Keep cleanly below Nyquist

      // Higher metallic modes damp naturally faster than lower fundamental modes
      const modeDur = durationSec / (1 + i * 0.45);
      const modeAmp = gainLevel / (1 + i * 0.85);

      // Detuned pair produces realistic shimmering metal beating (3–6 Hz)
      [1.0, 1.0038 + i * 0.0007].forEach((detune, pairIdx) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f * detune, now);
        // Very slight micro-drop in pitch as steel energy relaxes
        osc.frequency.exponentialRampToValueAtTime(f * detune * 0.994, now + modeDur);

        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0005, now);
        g.gain.linearRampToValueAtTime(modeAmp * (pairIdx === 0 ? 0.65 : 0.45), now + 0.0025);
        g.gain.exponentialRampToValueAtTime(0.0004, now + modeDur);

        osc.connect(g);
        g.connect(dest);
        if (!panner) g.connect(outRev);
        osc.start(now);
        osc.stop(now + modeDur + 0.02);
      });
    }
  }

  /**
   * Plays a realistic two-layer laminar + edge-whistle (tachikaze) greatsword air-shear
   * with directional stereo pan matching each of the 4 combo slashes (zero cheesy oscillators).
   */
  public playSlash(comboStep: 1 | 2 | 3 | 4): void {
    if (this.muted || !this.ctx || !this.dryBus || !this.reverbSend || !this.pinkNoise || !this.brownNoise) return;
    const now = this.ctx.currentTime;
    const j = this.jitter(0.06);
    const isHeavy = comboStep >= 3;
    const dur = comboStep === 4 ? 0.28 : comboStep === 3 ? 0.24 : 0.17;

    const panner = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    if (panner) {
      const startPan = comboStep === 1 ? -0.55 : comboStep === 2 ? 0.55 : comboStep === 3 ? -0.65 : 0;
      const endPan = comboStep === 1 ? 0.55 : comboStep === 2 ? -0.55 : comboStep === 3 ? 0.65 : 0;
      panner.pan.setValueAtTime(startPan, now);
      panner.pan.linearRampToValueAtTime(endPan, now + dur);
      panner.connect(this.dryBus);
      panner.connect(this.reverbSend);
    }
    const target = panner ?? this.dryBus;

    // Layer 1: Broad turbulent flat-of-blade air displacement (pink noise sweep)
    const bodySrc = this.ctx.createBufferSource();
    bodySrc.buffer = this.pinkNoise;
    const bodyFilter = this.ctx.createBiquadFilter();
    bodyFilter.type = 'bandpass';
    bodyFilter.frequency.setValueAtTime(240 * j, now);
    bodyFilter.frequency.exponentialRampToValueAtTime((isHeavy ? 640 : 820) * j, now + dur * 0.36);
    bodyFilter.frequency.exponentialRampToValueAtTime(165 * j, now + dur);
    bodyFilter.Q.value = 1.9;

    const bodyGain = this.ctx.createGain();
    bodyGain.gain.setValueAtTime(0.001, now);
    bodyGain.gain.linearRampToValueAtTime(isHeavy ? 0.72 : 0.52, now + dur * 0.28);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    bodySrc.connect(bodyFilter);
    bodyFilter.connect(bodyGain);
    bodyGain.connect(target);
    bodySrc.start(now, Math.random() * 0.8);
    bodySrc.stop(now + dur + 0.04);

    // Layer 2: Authentic sharp blade-fuller wind-whistle (tachikaze edge slice)
    const edgeSrc = this.ctx.createBufferSource();
    edgeSrc.buffer = this.pinkNoise;
    const edgeFilter = this.ctx.createBiquadFilter();
    edgeFilter.type = 'bandpass';
    edgeFilter.frequency.setValueAtTime((comboStep === 4 ? 1350 : 1850) * j, now);
    edgeFilter.frequency.exponentialRampToValueAtTime((comboStep === 4 ? 2650 : 3450) * j, now + dur * 0.34);
    edgeFilter.frequency.exponentialRampToValueAtTime(920 * j, now + dur);
    edgeFilter.Q.value = 5.4;

    const edgeGain = this.ctx.createGain();
    edgeGain.gain.setValueAtTime(0.001, now);
    edgeGain.gain.linearRampToValueAtTime(isHeavy ? 0.34 : 0.24, now + dur * 0.25);
    edgeGain.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.92);

    edgeSrc.connect(edgeFilter);
    edgeFilter.connect(edgeGain);
    edgeGain.connect(target);
    edgeSrc.start(now, Math.random() * 0.8);
    edgeSrc.stop(now + dur + 0.04);

    // Layer 3: Subtle low air-pressure weight on heavy greatsword finishers
    if (isHeavy) {
      const weightSrc = this.ctx.createBufferSource();
      weightSrc.buffer = this.brownNoise;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 180;
      const wg = this.ctx.createGain();
      wg.gain.setValueAtTime(0.001, now);
      wg.gain.linearRampToValueAtTime(0.45, now + dur * 0.3);
      wg.gain.exponentialRampToValueAtTime(0.001, now + dur);
      weightSrc.connect(lp);
      lp.connect(wg);
      wg.connect(this.warmBus ?? this.dryBus);
      weightSrc.start(now, Math.random() * 0.8);
      weightSrc.stop(now + dur + 0.05);
    }
  }

  /**
   * Plays a visceral, physically modeled forged-steel hit:
   * (1) 14ms razor metallic edge-bite contact transient crack,
   * (2) Real Euler-Bernoulli inharmonic beating steel modes resonating in stone reverb,
   * (3) Heavy kinetic armor/body thud + low-mid impact crunch on unguarded cleaves.
   */
  public playSteelHit(heavy: boolean, guarded: boolean): void {
    if (this.muted || !this.ctx || !this.dryBus || !this.reverbSend || !this.warmBus || !this.pinkNoise) return;
    const now = this.ctx.currentTime;
    const j = this.jitter(0.07);

    // Layer 1: Microscopic 14ms high-carbon steel edge-bite contact crack
    const crack = this.ctx.createBufferSource();
    crack.buffer = this.pinkNoise;
    const biteFilter = this.ctx.createBiquadFilter();
    biteFilter.type = 'bandpass';
    biteFilter.frequency.setValueAtTime((guarded ? 4600 : 3200) * j, now);
    biteFilter.Q.value = guarded ? 2.4 : 1.4;
    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(heavy ? 0.85 : 0.6, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + (guarded ? 0.036 : 0.048));
    crack.connect(biteFilter);
    biteFilter.connect(cg);
    cg.connect(this.dryBus);
    cg.connect(this.reverbSend);
    crack.start(now, Math.random() * 0.8);
    crack.stop(now + 0.06);

    // Layer 2: Forged steel Euler-Bernoulli modal ring with natural stereo beating
    const fundamental = (guarded ? 760 : heavy ? 420 : 540) * j;
    const ringDur = guarded ? 0.62 : heavy ? 0.54 : 0.36;
    this.triggerSteelModes(now, fundamental, ringDur, heavy ? 0.34 : 0.24, 5, (Math.random() - 0.5) * 0.3);

    // Layer 3: Visceral physical kinetic impact weight (sub-membrane thump + armor crunch)
    if (!guarded) {
      const punch = this.ctx.createOscillator();
      punch.type = 'sine';
      punch.frequency.setValueAtTime(heavy ? 128 : 104, now);
      punch.frequency.exponentialRampToValueAtTime(36, now + (heavy ? 0.16 : 0.1));
      const pg = this.ctx.createGain();
      pg.gain.setValueAtTime(heavy ? 0.72 : 0.48, now);
      pg.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.19 : 0.12));
      punch.connect(pg);
      pg.connect(this.warmBus);
      punch.start(now);
      punch.stop(now + 0.21);

      // Armor/stone cleave mid-low physical crunch
      const crunch = this.ctx.createBufferSource();
      crunch.buffer = this.pinkNoise;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'bandpass';
      lp.frequency.setValueAtTime(520 * j, now);
      lp.Q.value = 1.2;
      const crg = this.ctx.createGain();
      crg.gain.setValueAtTime(heavy ? 0.52 : 0.34, now);
      crg.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.11 : 0.07));
      crunch.connect(lp);
      lp.connect(crg);
      crg.connect(this.warmBus);
      crunch.start(now, Math.random() * 0.8);
      crunch.stop(now + 0.13);
    }
  }

  /**
   * Plays an unforgettable, razor-pure Sekiro-grade hammered steel deflection CLANG-SHING!
   * Zero cartoon synth sweeps — pure physical edge contact + twin beating steel bar resonance.
   */
  public playPerfectParry(): void {
    if (this.muted || !this.ctx || !this.dryBus || !this.reverbSend || !this.warmBus || !this.whiteNoise) return;
    const now = this.ctx.currentTime;

    // 1. Instantaneous blindingly crisp steel-edge contact TINK!
    const snap = this.ctx.createBufferSource();
    snap.buffer = this.whiteNoise;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(5400, now);
    hp.Q.value = 2.6;
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.88, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
    snap.connect(hp);
    hp.connect(sg);
    sg.connect(this.dryBus);
    sg.connect(this.reverbSend);
    snap.start(now, Math.random() * 0.6);
    snap.stop(now + 0.045);

    // 2. Twin interacting blades singing in high-tension Euler-Bernoulli steel shimmer (1.25s tail)
    this.triggerSteelModes(now, 880, 1.15, 0.36, 5, -0.22);
    this.triggerSteelModes(now + 0.008, 1245, 1.25, 0.28, 4, 0.24);

    // 3. Tight resonant sub-shockwave felt in the hilt
    const shock = this.ctx.createOscillator();
    shock.type = 'sine';
    shock.frequency.setValueAtTime(148, now);
    shock.frequency.exponentialRampToValueAtTime(42, now + 0.18);
    const shg = this.ctx.createGain();
    shg.gain.setValueAtTime(0.68, now);
    shg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    shock.connect(shg);
    shg.connect(this.warmBus);
    shock.start(now);
    shock.stop(now + 0.24);
  }

  /**
   * Plays an authentic metallic blade-on-blade friction grind + dual dissonant ring
   * when two active swings collide mid-air in a live Blade Clash.
   */
  public playBladeClash(): void {
    if (this.muted || !this.ctx || !this.dryBus || !this.reverbSend || !this.pinkNoise) return;
    const now = this.ctx.currentTime;

    // 95ms steel-scraping-steel friction slide
    const scrape = this.ctx.createBufferSource();
    scrape.buffer = this.pinkNoise;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1950, now);
    bp.frequency.exponentialRampToValueAtTime(5200, now + 0.095);
    bp.Q.value = 6.5;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.55, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    scrape.connect(bp);
    bp.connect(g);
    g.connect(this.dryBus);
    g.connect(this.reverbSend);
    scrape.start(now, Math.random() * 0.6);
    scrape.stop(now + 0.16);

    // Dual colliding blade pitches ringing out across left/right stereo field
    this.triggerSteelModes(now, 695 * this.jitter(0.04), 0.85, 0.34, 5, -0.35);
    this.triggerSteelModes(now + 0.012, 912 * this.jitter(0.04), 0.78, 0.28, 4, 0.35);
  }

  /**
   * Plays a warm, authentic Colosseum spectator roar swelling organically across
   * the stone amphitheater on Perfect Parries, Blade Clashes, Ripostes, and KOs.
   */
  public playCrowdRoar(intensity = 0.8): void {
    if (this.muted || !this.ctx || !this.reverbSend || !this.pinkNoise) return;
    const now = this.ctx.currentTime;
    const amt = Math.min(1, Math.max(0.25, intensity));

    // Human vocal-crowd formant clusters (chest 380Hz + voice 880Hz + breath 1650Hz)
    [
      { freq: 380, q: 1.4, peak: 0.24 * amt, dur: 1.75 },
      { freq: 880, q: 1.8, peak: 0.15 * amt, dur: 1.55 },
      { freq: 1650, q: 2.2, peak: 0.07 * amt, dur: 1.2 },
    ].forEach((band, idx) => {
      if (!this.ctx || !this.reverbSend || !this.pinkNoise) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.pinkNoise;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(band.freq * 0.88, now);
      bp.frequency.linearRampToValueAtTime(band.freq * 1.14, now + 0.38);
      bp.frequency.exponentialRampToValueAtTime(band.freq * 0.82, now + band.dur);
      bp.Q.value = band.q;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(band.peak, now + 0.26 + idx * 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + band.dur);

      src.connect(bp);
      bp.connect(g);
      g.connect(this.reverbSend);
      src.start(now, Math.random() * 0.9);
      src.stop(now + band.dur + 0.08);
    });
  }

  /** Plays a deep, ominous brass war-horn call when a rival champion ignites Phase 2 Enrage. */
  public playPhaseAwakening(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.triggerWarHorn(now, 73.42, 1.35, 0.34);
    this.triggerWarHorn(now + 0.06, 110.0, 1.25, 0.24);
    this.triggerTaiko(now, true, 0.95);
  }

  /**
   * Plays a realistic metallic scabbard-draw / steel-gleam telegraph cue before enemy heavy strikes
   * (filtered steel scrape + subtle resonant chime instead of a synthetic triangle beep).
   */
  public playTelegraph(): void {
    if (this.muted || !this.ctx || !this.dryBus || !this.reverbSend || !this.pinkNoise) return;
    const now = this.ctx.currentTime;

    // Subtle rising blade-draw shimmer
    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkNoise;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1600, now);
    bp.frequency.exponentialRampToValueAtTime(4200, now + 0.22);
    bp.Q.value = 9.0;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.dryBus);
    g.connect(this.reverbSend);
    src.start(now, Math.random() * 0.8);
    src.stop(now + 0.3);

    this.triggerSteelModes(now + 0.04, 1320, 0.32, 0.11, 3, 0);
  }

  /** Plays a razor-sharp pressurized air-boom + singing steel lunge on Charged Impale release. */
  public playImpaleRelease(): void {
    if (this.muted || !this.ctx || !this.warmBus || !this.reverbSend || !this.brownNoise) return;
    const now = this.ctx.currentTime;

    this.playSlash(4);
    this.triggerSteelModes(now, 640, 0.45, 0.22, 4, 0);

    // Sonic pressure thump
    const boom = this.ctx.createOscillator();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(150, now);
    boom.frequency.exponentialRampToValueAtTime(34, now + 0.24);
    const bg = this.ctx.createGain();
    bg.gain.setValueAtTime(0.62, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    boom.connect(bg);
    bg.connect(this.warmBus);
    bg.connect(this.reverbSend);
    boom.start(now);
    boom.stop(now + 0.28);
  }

  /** Plays a ground-shaking seismic masonry impact thunder on aerial Helm-Breaker Dive Slam. */
  public playDiveSlam(): void {
    if (this.muted || !this.ctx || !this.warmBus || !this.reverbSend) return;
    const now = this.ctx.currentTime;

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(135, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.45);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.88, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    sub.connect(sg);
    sg.connect(this.warmBus);
    sg.connect(this.reverbSend);
    sub.start(now);
    sub.stop(now + 0.5);

    this.triggerSteelModes(now, 320, 0.72, 0.28, 4, 0);
    this.playPhysicsImpact(1.0);
  }

  /**
   * Plays realistic cascading stone masonry & gravel debris foley whenever Rapier3D
   * travertine columns and iron war-braziers collide or topple onto the arena floor.
   */
  public playPhysicsImpact(intensity: number): void {
    if (this.muted || !this.ctx || !this.warmBus || !this.reverbSend || !this.pinkNoise || !this.brownNoise) return;
    const now = this.ctx.currentTime;
    const clamped = Math.min(1, Math.max(0.25, intensity));

    // Heavy stone-on-stone contact thud
    const thud = this.ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(92 * this.jitter(0.1), now);
    thud.frequency.exponentialRampToValueAtTime(34, now + 0.14);
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(0.55 * clamped, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    thud.connect(tg);
    tg.connect(this.warmBus);
    thud.start(now);
    thud.stop(now + 0.18);

    // 5 micro-staggered cascading limestone chunks & settling gravel scatter
    const offsets = [0, 0.032, 0.075, 0.13, 0.21];
    offsets.forEach((offset, idx) => {
      if (!this.ctx || !this.warmBus || !this.reverbSend || !this.pinkNoise) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.pinkNoise;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime((480 + idx * 140) * this.jitter(0.15), now + offset);
      bp.Q.value = 1.6;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime((0.42 / (idx * 0.65 + 1)) * clamped, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.14 + idx * 0.02);

      src.connect(bp);
      bp.connect(g);
      g.connect(this.warmBus);
      g.connect(this.reverbSend);
      src.start(now + offset, Math.random() * 0.9);
      src.stop(now + offset + 0.24);
    });
  }

  /** Plays a sharp acoustic wind-burst on Phantom Dash or Levitation Surge. */
  public playDash(): void {
    if (this.muted || !this.ctx || !this.dryBus || !this.reverbSend || !this.pinkNoise) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkNoise;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1450, now);
    bp.frequency.exponentialRampToValueAtTime(240, now + 0.18);
    bp.Q.value = 1.5;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.46, now + 0.018);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.dryBus);
    g.connect(this.reverbSend);
    src.start(now, Math.random() * 0.8);
    src.stop(now + 0.22);
  }

  /** Plays signature physical-acoustic Wrath Art releases (steel volleys, war-horns, seismic slams). */
  public playSpecial(id: SpecialAttackId): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (id === 'crimson_judgement') {
      this.playImpaleRelease();
      this.triggerSteelModes(now + 0.03, 520, 0.78, 0.34, 5, 0);
      return;
    }

    if (id === 'phantom_guillotine') {
      this.triggerWarHorn(now, 65.41, 0.72, 0.28);
      this.playDiveSlam();
      return;
    }

    // Thousand Severances: rapid cascading real steel daggers singing across stereo panorama
    for (let i = 0; i < 6; i++) {
      const start = now + i * 0.052;
      const pan = ((i % 2 === 0 ? -1 : 1) * (0.2 + i * 0.1));
      this.triggerSteelModes(start, (920 + i * 115) * this.jitter(0.03), 0.36, 0.16, 4, pan);
    }
  }

  /** Plays a heavy armored crunch + muted low-end concussion when taking an unguarded hit. */
  public playPlayerHurt(): void {
    if (this.muted || !this.ctx || !this.warmBus || !this.pinkNoise) return;
    const now = this.ctx.currentTime;

    const body = this.ctx.createOscillator();
    body.type = 'sine';
    body.frequency.setValueAtTime(118, now);
    body.frequency.exponentialRampToValueAtTime(34, now + 0.22);
    const bg = this.ctx.createGain();
    bg.gain.setValueAtTime(0.75, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    body.connect(bg);
    bg.connect(this.warmBus);
    body.start(now);
    body.stop(now + 0.27);

    const grit = this.ctx.createBufferSource();
    grit.buffer = this.pinkNoise;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(980, now);
    lp.frequency.exponentialRampToValueAtTime(180, now + 0.16);
    const gg = this.ctx.createGain();
    gg.gain.setValueAtTime(0.55, now);
    gg.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    grit.connect(lp);
    lp.connect(gg);
    gg.connect(this.warmBus);
    grit.start(now, Math.random() * 0.8);
    grit.stop(now + 0.2);
  }

  /** Plays a solemn, majestic cathedral brass & choir chord on round clear / tournament victory. */
  public playVictoryChord(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.triggerTaiko(now, true, 0.9);
    this.triggerWarHorn(now, 146.83, 1.85, 0.28);
    this.triggerWarHorn(now + 0.08, 220.0, 1.75, 0.22);
    this.triggerChoirChord(now + 0.05, [293.66, 369.99, 440.0, 587.33], 2.1, 0.18);
  }

  /** Plays a heavy iron funeral bell toll & low cello lament upon defeat. */
  public playDefeatToll(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    // Deep cast-iron cathedral funeral bell modal toll
    this.triggerSteelModes(now, 146.83, 2.2, 0.36, 5, 0);
    this.triggerBowedCello(now + 0.1, 73.42, 1.8, 0.8);
    this.triggerBowedCello(now + 0.55, 65.41, 1.6, 0.72);
  }

  /** Cleanly halts sequencer timers, crowd bed, and disposes AudioContext on unmount. */
  public dispose(): void {
    this.stopSequencer();
    this.stopAmbienceBed();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.masterGain = null;
    this.dryBus = null;
    this.reverbSend = null;
    this.warmBus = null;
    this.musicBus = null;
    this.whiteNoise = null;
    this.pinkNoise = null;
    this.brownNoise = null;
  }
}
