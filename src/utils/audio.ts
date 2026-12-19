export type SoundscapeId = 'rain' | 'cosmic' | 'alpha' | 'lofi';

export interface SoundscapePreset {
  id: SoundscapeId;
  title: string;
  subtitle: string;
}

export const SOUNDSCAPE_PRESETS: SoundscapePreset[] = [
  { id: 'rain', title: 'Soft Rain', subtitle: 'Filtered brown noise ambience' },
  { id: 'cosmic', title: 'Orbital Hum', subtitle: 'Deep harmonic synth drone' },
  { id: 'alpha', title: 'Alpha Focus', subtitle: 'Gentle 10 Hz binaural calm' },
  { id: 'lofi', title: 'Warm Haze', subtitle: 'Low-pass pink noise texture' },
];

class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private activeNodes: AudioNode[] = [];
  private activeId: SoundscapeId | null = null;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.25;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public setVolume(value: number) {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(Math.max(0, Math.min(1, value)) * 0.45, this.ctx.currentTime, 0.08);
    }
  }

  public stop() {
    this.activeNodes.forEach((node) => {
      try {
        if ('stop' in node && typeof (node as AudioScheduledSourceNode).stop === 'function') {
          (node as AudioScheduledSourceNode).stop();
        }
        node.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    });
    this.activeNodes = [];
    this.activeId = null;
  }

  public play(id: SoundscapeId, volume: number) {
    this.stop();
    const ctx = this.ensureContext();
    if (!this.masterGain) return;
    this.setVolume(volume);

    if (id === 'rain' || id === 'lofi') {
      const bufferSize = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = buffer.getChannelData(0);
      let lastOut = 0.0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        output[i] = id === 'rain' ? (lastOut + 0.04 * white) / 1.04 : (lastOut + 0.02 * white) / 1.02;
        lastOut = output[i];
        output[i] *= id === 'rain' ? 2.4 : 3.2;
      }

      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = id === 'rain' ? 'bandpass' : 'lowpass';
      filter.frequency.value = id === 'rain' ? 680 : 320;
      filter.Q.value = id === 'rain' ? 0.45 : 0.7;

      const subGain = ctx.createGain();
      subGain.gain.value = 0.65;

      noise.connect(filter);
      filter.connect(subGain);
      subGain.connect(this.masterGain);
      noise.start();

      this.activeNodes.push(noise, filter, subGain);
    } else if (id === 'cosmic') {
      const freqs = [65.41, 98.0, 130.81];
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        osc.type = idx === 0 ? 'sine' : 'triangle';
        osc.frequency.value = f;

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 260 + idx * 80;

        const g = ctx.createGain();
        g.gain.value = idx === 0 ? 0.28 : 0.1;

        osc.connect(filter);
        filter.connect(g);
        g.connect(this.masterGain!);
        osc.start();
        this.activeNodes.push(osc, filter, g);
      });
    } else if (id === 'alpha') {
      const leftOsc = ctx.createOscillator();
      const rightOsc = ctx.createOscillator();
      leftOsc.type = 'sine';
      rightOsc.type = 'sine';
      leftOsc.frequency.value = 180;
      rightOsc.frequency.value = 190; // 10 Hz alpha difference

      const merger = ctx.createChannelMerger(2);
      const gain = ctx.createGain();
      gain.gain.value = 0.22;

      leftOsc.connect(merger, 0, 0);
      rightOsc.connect(merger, 0, 1);
      merger.connect(gain);
      gain.connect(this.masterGain);

      leftOsc.start();
      rightOsc.start();
      this.activeNodes.push(leftOsc, rightOsc, merger, gain);
    }

    this.activeId = id;
  }

  public getActiveId(): SoundscapeId | null {
    return this.activeId;
  }
}

export const ambientAudio = new AmbientAudioEngine();
