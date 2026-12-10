/**
 * Calm ambient sound, made on the device with Web Audio (no audio files): soft brown noise
 * through a low-pass filter, slowly swelling like a breeze. Off by default; starts only on a tap.
 */
export class Ambient {
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;

  start() {
    if (this.ctx) {
      void this.ctx.resume();
      this.gain?.gain.setTargetAtTime(0.08, this.ctx.currentTime, 0.8);
      return;
    }
    const Ctor = window.AudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    const seconds = 4;
    const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    let seed = 12345;
    for (let i = 0; i < d.length; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const white = (seed / 0x7fffffff) * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      d[i] = last * 3.5;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 600;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.03;
    lfo.connect(lfoGain).connect(gain.gain);
    src.connect(lp).connect(gain).connect(ctx.destination);
    src.start();
    lfo.start();
    gain.gain.setTargetAtTime(0.08, ctx.currentTime, 0.8);
    this.ctx = ctx;
    this.gain = gain;
  }

  stop() {
    if (!this.ctx || !this.gain) return;
    this.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3);
    const ctx = this.ctx;
    setTimeout(() => void ctx.suspend(), 1200);
  }

  dispose() {
    void this.ctx?.close();
    this.ctx = null;
    this.gain = null;
  }
}
