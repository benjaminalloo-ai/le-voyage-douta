import { WATERFALLS, getWaterSurfaceHeight } from '../world/terrainMath';
import { clamp } from '../core/noise';
import type { WorldState } from '../core/types';
import type * as THREE from 'three';

/**
 * Zero-dependency procedural Web Audio ambient soundscape:
 * wind, spatialized waterfall roar, river babble, birds (day), crickets (night),
 * surface-aware footsteps, and gentle discovery chime.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private waterGain: GainNode | null = null;
  private waterFilter: BiquadFilterNode | null = null;
  private birdTimer = 1.5;
  private cricketTimer = 0.6;
  private unlocked = false;

  private paused = false;

  public unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended' && !this.paused) {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.45;
      this.masterGain.connect(this.ctx.destination);

      // Shared pink-ish noise buffer (3 seconds looping)
      const len = this.ctx.sampleRate * 3;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.950 * b2 + w * 0.048;
        data[i] = clamp((b0 + b1 + b2 + w * 0.08) * 1.4, -1, 1);
      }

      // Wind rush bed
      const windSrc = this.ctx.createBufferSource();
      windSrc.buffer = buf;
      windSrc.loop = true;
      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 380;
      this.windFilter.Q.value = 0.7;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.14;
      windSrc.connect(this.windFilter).connect(this.windGain).connect(this.masterGain);
      windSrc.start();

      // Spatialized waterfall / river roar bed
      const waterSrc = this.ctx.createBufferSource();
      waterSrc.buffer = buf;
      waterSrc.loop = true;
      this.waterFilter = this.ctx.createBiquadFilter();
      this.waterFilter.type = 'lowpass';
      this.waterFilter.frequency.value = 720;
      this.waterGain = this.ctx.createGain();
      this.waterGain.gain.value = 0.04;
      waterSrc.connect(this.waterFilter).connect(this.waterGain).connect(this.masterGain);
      waterSrc.start();

      this.unlocked = true;
    } catch {
      // Ignore if audio unavailable
    }
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (!this.ctx) return;
    if (paused && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    } else if (!paused && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public update(dt: number, playerPos: THREE.Vector3, state: WorldState, dayFactor: number): void {
    if (this.paused || !this.unlocked || !this.ctx || !this.masterGain || !this.windGain || !this.windFilter || !this.waterGain || !this.waterFilter) return;
    if (this.ctx.state === 'suspended' && !state.muted) {
      this.ctx.resume().catch(() => {});
    }
    this.masterGain.gain.setTargetAtTime(state.muted ? 0 : 0.45, this.ctx.currentTime, 0.15);

    // Wind scales with altitude + weather wind strength
    const altBoost = clamp((playerPos.y - 10) / 30, 0, 0.4);
    this.windGain.gain.setTargetAtTime(0.08 + state.windStrength * 0.18 + altBoost * 0.12 + (state.weather === 'rain' ? 0.16 : 0), this.ctx.currentTime, 0.2);
    this.windFilter.frequency.setTargetAtTime(280 + state.windStrength * 360 + altBoost * 240, this.ctx.currentTime, 0.2);

    // Closest waterfall roar + river proximity
    let wfDist = 999;
    for (const wf of WATERFALLS) {
      const d = Math.hypot(playerPos.x - wf.botX, playerPos.z - wf.botZ);
      if (d < wfDist) wfDist = d;
    }
    const wfGain = clamp(1.0 - wfDist / 95, 0, 1);
    const inWater = getWaterSurfaceHeight(playerPos.x, playerPos.z) !== null ? 0.25 : 0;
    this.waterGain.gain.setTargetAtTime(Math.max(0.02, wfGain * wfGain * 0.58 + inWater * 0.28), this.ctx.currentTime, 0.2);
    this.waterFilter.frequency.setTargetAtTime(420 + wfGain * 1450 + inWater * 500, this.ctx.currentTime, 0.2);

    // Daytime birds (spring/summer/autumn)
    if (dayFactor > 0.45 && state.season !== 'winter' && state.weather !== 'rain' && !state.muted) {
      this.birdTimer -= dt;
      if (this.birdTimer <= 0) {
        this.birdTimer = 2.5 + Math.random() * 5.0;
        this.playBirdChirp();
      }
    }

    // Nighttime soft crickets
    if (dayFactor < 0.25 && state.season !== 'winter' && !state.muted) {
      this.cricketTimer -= dt;
      if (this.cricketTimer <= 0) {
        this.cricketTimer = 0.8 + Math.random() * 1.4;
        this.playCricket();
      }
    }
  }

  private playBirdChirp(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    const base = 1850 + Math.random() * 1100;
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.exponentialRampToValueAtTime(base * 1.38, t + 0.08);
    osc.frequency.exponentialRampToValueAtTime(base * 0.92, t + 0.17);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.032, t + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
    osc.connect(g).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.21);
  }

  private playCricket(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = 3950 + Math.random() * 350;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.012, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    osc.connect(g).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.09);
  }

  public playFootstep(surface: 'grass' | 'wood' | 'water' | 'snow'): void {
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const freq = surface === 'wood' ? 145 : surface === 'water' ? 320 : surface === 'snow' ? 680 : 195;
    osc.type = surface === 'water' || surface === 'snow' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq + Math.random() * 40, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.45), t + 0.07);
    g.gain.setValueAtTime(surface === 'water' ? 0.06 : 0.04, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.085);
    osc.connect(g).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.09);
  }

  public playDiscoverChime(): void {
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.value = n;
      const st = t + idx * 0.09;
      g.gain.setValueAtTime(0.0001, st);
      g.gain.linearRampToValueAtTime(0.09, st + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, st + 0.85);
      osc.connect(g).connect(this.masterGain!);
      osc.start(st);
      osc.stop(st + 0.9);
    });
  }

  public playHarvest(kind: 'wood' | 'stone' | 'plant' | 'berry' | 'mushroom' | 'crystal'): void {
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    if (kind === 'crystal') {
      [880, 1318.5].forEach((freq, i) => {
        const osc = this.ctx!.createOscillator();
        const g = this.ctx!.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const st = t + i * 0.06;
        g.gain.setValueAtTime(0.0001, st);
        g.gain.linearRampToValueAtTime(0.08, st + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, st + 0.35);
        osc.connect(g).connect(this.masterGain!);
        osc.start(st);
        osc.stop(st + 0.38);
      });
      return;
    }
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    if (kind === 'wood') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(160, t);
      osc.frequency.exponentialRampToValueAtTime(72, t + 0.11);
    } else if (kind === 'stone') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(640 + Math.random() * 140, t);
      osc.frequency.exponentialRampToValueAtTime(240, t + 0.07);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(460, t);
      osc.frequency.exponentialRampToValueAtTime(680, t + 0.09);
    }
    g.gain.setValueAtTime(kind === 'stone' ? 0.045 : 0.09, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    osc.connect(g).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.14);
  }

  public playBuild(): void {
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    // Two soft wooden hammer taps + warm chord
    [0, 0.11].forEach((off) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(210, t + off);
      osc.frequency.exponentialRampToValueAtTime(90, t + off + 0.09);
      g.gain.setValueAtTime(0.11, t + off);
      g.gain.exponentialRampToValueAtTime(0.0001, t + off + 0.12);
      osc.connect(g).connect(this.masterGain!);
      osc.start(t + off);
      osc.stop(t + off + 0.13);
    });
    [392, 493.88, 587.33].forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.value = f;
      const st = t + 0.18 + idx * 0.04;
      g.gain.setValueAtTime(0.0001, st);
      g.gain.linearRampToValueAtTime(0.06, st + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, st + 0.55);
      osc.connect(g).connect(this.masterGain!);
      osc.start(st);
      osc.stop(st + 0.58);
    });
  }

  public playLevelUp(): void {
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 987.77, 1046.5].forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.value = f;
      const st = t + i * 0.075;
      g.gain.setValueAtTime(0.0001, st);
      g.gain.linearRampToValueAtTime(0.075, st + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, st + 0.65);
      osc.connect(g).connect(this.masterGain!);
      osc.start(st);
      osc.stop(st + 0.7);
    });
  }
}
