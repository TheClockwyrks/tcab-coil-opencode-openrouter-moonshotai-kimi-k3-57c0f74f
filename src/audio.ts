/**
 * Coil — Web Audio playback of the produced sound effects and music bed.
 *
 * Every sound is a committed .wav under assets/audio/ (produced with the
 * sfx-synth / sfx-sample / music tools), decoded with decodeAudioData and
 * played through a small gain graph. Audio starts only after the player's
 * first interaction (browsers block autoplay), and any decode/playback
 * failure is swallowed so the game never breaks.
 */

import { audioUrls } from "./assets";

/** Exact loop length of the music bed: 32 beats at 84 BPM. */
const MUSIC_LOOP_S = (32 * 60) / 84;

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private loadPromise: Promise<void> | null = null;
  private musicStarted = false;
  private muted = false;

  /** Create/resume the context and decode the WAVs. Call from a user gesture. */
  unlock(): void {
    try {
      if (!this.ctx) {
        const Ctor =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 1;
        this.master.connect(this.ctx.destination);
        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = 0.9;
        this.sfxGain.connect(this.master);
        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = 1.7; // the bed is authored quiet
        this.musicGain.connect(this.master);
        this.loadPromise = this.loadAll();
      }
      if (this.ctx.state === "suspended") void this.ctx.resume();
      void this.loadPromise?.then(() => this.startMusic());
    } catch {
      /* audio unavailable: the game plays on silently */
    }
  }

  private async loadAll(): Promise<void> {
    if (!this.ctx) return;
    const entries: [string, string][] = [
      ["eat", audioUrls.eat],
      ["comboUp", audioUrls.comboUp],
      ["death", audioUrls.death],
      ["music", audioUrls.music],
    ];
    await Promise.all(
      entries.map(async ([name, url]) => {
        try {
          const res = await fetch(url);
          const data = await res.arrayBuffer();
          const buf = await this.ctx!.decodeAudioData(data);
          this.buffers.set(name, buf);
        } catch {
          /* a missing or undecodable sound is skipped, never fatal */
        }
      }),
    );
  }

  private startMusic(): void {
    if (!this.ctx || !this.musicGain || this.musicStarted) return;
    const buf = this.buffers.get("music");
    if (!buf) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.loopStart = 0;
      src.loopEnd = Math.min(MUSIC_LOOP_S, buf.duration);
      src.connect(this.musicGain);
      src.start();
      this.musicStarted = true;
    } catch {
      /* ignore */
    }
  }

  /** Play a one-shot cue. delayS schedules it slightly ahead (combo-up). */
  play(name: "eat" | "comboUp" | "death", delayS = 0): void {
    if (!this.ctx || !this.sfxGain) return;
    const buf = this.buffers.get(name);
    if (!buf) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.sfxGain);
      src.start(this.ctx.currentTime + delayS);
    } catch {
      /* ignore */
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.01);
    }
  }
}
