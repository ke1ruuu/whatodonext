// Pure Web Audio API Sound Effects & Ambient Generator
// Provides tactile Apple-like clicks, chimes, and focus soundscapes without external audio assets.

export type AmbientType = 'none' | 'whitenoise' | 'rain' | 'ocean' | 'cafe';

/** Ambient headroom, and the ramp every level change rides. A step would click. */
const AMBIENT_CEILING = 0.15;
const AMBIENT_FADE = 0.18;

class SoundFXEngine {
  private ctx: AudioContext | null = null;
  private isMuted: boolean = false;
  private ambientSource: AudioNode | null = null;
  private ambientGain: GainNode | null = null;
  private currentAmbientType: AmbientType = 'none';
  /** The level the bed sits at when audible, so mute and volume never rebuild it. */
  private ambientVolume: number = 0.3;

  private initCtx() {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    // The bed keeps playing while muted — only its gain moves — so unmuting has to
    // put the level back. Setting gain to 0 and never restoring it left the
    // soundscape silent for the rest of the session with its tile still lit.
    this.rampAmbient();
  }

  /** Where the ambient bed should sit right now. */
  private ambientTarget(): number {
    return this.isMuted ? 0 : this.ambientVolume * AMBIENT_CEILING;
  }

  /** Moves the live bed to that target. No reallocation, no discontinuity. */
  private rampAmbient() {
    const gain = this.ambientGain;
    const ctx = this.ctx;
    if (!gain || !ctx) return;
    try {
      const t = ctx.currentTime;
      gain.gain.cancelScheduledValues(t);
      gain.gain.setValueAtTime(gain.gain.value, t);
      gain.gain.linearRampToValueAtTime(this.ambientTarget(), t + AMBIENT_FADE);
    } catch {}
  }

  /**
   * Volume alone. Routing this through setAmbientSound meant every pointer event on
   * the slider tore down the graph and refilled a two-second noise buffer — hundreds
   * of thousands of Math.random() writes per drag, and an audible break in the bed
   * each time. This rides the gain node setAmbientSound already keeps.
   */
  public setAmbientVolume(volume: number) {
    this.ambientVolume = Math.max(0, Math.min(1, volume));
    if (this.currentAmbientType === 'none') return;
    // Volume coming back up after a muted or zero-volume start, with no bed to ride.
    if (!this.ambientGain) {
      this.setAmbientSound(this.currentAmbientType, this.ambientVolume);
      return;
    }
    this.rampAmbient();
  }

  public getMuted(): boolean {
    return this.isMuted;
  }

  // Soft tactile click (like iOS haptic tap)
  public playClick() {
    if (this.isMuted) return;
    const ctx = this.initCtx();
    if (!ctx) return;

    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      
      osc.type = 'sine';
      osc.frequency.setValueAtTime(800, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(200, ctx.currentTime + 0.03);

      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.03);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.03);
    } catch {
      // Ignore audio failure
    }
  }

  // Soft button pop
  public playPop() {
    if (this.isMuted) return;
    const ctx = this.initCtx();
    if (!ctx) return;

    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(440, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.06);

      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.06);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.06);
    } catch {}
  }

  // Apple-like task completion chime (E5 -> B5 -> E6 harmonic glockenspiel)
  public playComplete() {
    if (this.isMuted) return;
    const ctx = this.initCtx();
    if (!ctx) return;

    try {
      const notes = [659.25, 987.77, 1318.51]; // E5, B5, E6
      notes.forEach((freq, index) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, ctx.currentTime + index * 0.07);

        const startTime = ctx.currentTime + index * 0.07;
        gain.gain.setValueAtTime(0.18, startTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.45);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(startTime);
        osc.stop(startTime + 0.5);
      });
    } catch {}
  }

  // Goal or Milestone Celebration Fanfare (4-note rising shimmer)
  public playCelebration() {
    if (this.isMuted) return;
    const ctx = this.initCtx();
    if (!ctx) return;

    try {
      const chords = [523.25, 659.25, 783.99, 1046.50, 1318.51]; // C5, E5, G5, C6, E6
      chords.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        const start = ctx.currentTime + idx * 0.08;
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(0.2, start);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.8);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(start);
        osc.stop(start + 0.85);
      });
    } catch {}
  }

  // Focus mode start gong / soft Tibetan bell
  public playFocusStart() {
    if (this.isMuted) return;
    const ctx = this.initCtx();
    if (!ctx) return;

    try {
      const freqs = [432, 864, 1296];
      freqs.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, ctx.currentTime);

        const vol = i === 0 ? 0.25 : 0.08 / i;
        gain.gain.setValueAtTime(vol, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1.8);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 1.9);
      });
    } catch {}
  }

  // Ambient sound synthesizer for Zen Focus Mode
  public setAmbientSound(type: AmbientType, volume: number = 0.3) {
    const ctx = this.initCtx();
    if (!ctx) return;

    this.ambientVolume = Math.max(0, Math.min(1, volume));
    // Fade the outgoing bed rather than cutting it, so switching soundscapes
    // crossfades instead of clicking.
    this.stopAmbient(AMBIENT_FADE);
    this.currentAmbientType = type;

    if (type === 'none' || this.isMuted || this.ambientVolume <= 0) return;

    try {
      const bufferSize = 2 * ctx.sampleRate;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
      }

      const whiteNoise = ctx.createBufferSource();
      whiteNoise.buffer = noiseBuffer;
      whiteNoise.loop = true;

      const filter = ctx.createBiquadFilter();
      const gainNode = ctx.createGain();

      if (type === 'rain') {
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(900, ctx.currentTime);
        filter.Q.setValueAtTime(1.5, ctx.currentTime);
      } else if (type === 'ocean') {
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(450, ctx.currentTime);
        filter.Q.setValueAtTime(0.8, ctx.currentTime);
      } else if (type === 'cafe') {
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(320, ctx.currentTime);
      } else {
        // whitenoise / pink
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1500, ctx.currentTime);
      }

      gainNode.gain.setValueAtTime(0, ctx.currentTime);
      gainNode.gain.linearRampToValueAtTime(this.ambientTarget(), ctx.currentTime + AMBIENT_FADE);

      whiteNoise.connect(filter);
      filter.connect(gainNode);
      gainNode.connect(ctx.destination);

      whiteNoise.start(0);
      this.ambientSource = whiteNoise;
      this.ambientGain = gainNode;
    } catch {}
  }

  /**
   * Pass a fade to let the bed die away. The refs clear immediately either way, so a
   * replacement can be built over the top while the old one is still ramping out.
   */
  public stopAmbient(fadeSeconds: number = 0) {
    const src = this.ambientSource as AudioScheduledSourceNode | null;
    const gain = this.ambientGain;
    const ctx = this.ctx;

    this.ambientSource = null;
    this.ambientGain = null;
    this.currentAmbientType = 'none';

    const release = () => {
      try {
        src?.stop();
      } catch {}
      try {
        src?.disconnect();
      } catch {}
      try {
        gain?.disconnect();
      } catch {}
    };

    if (!src) {
      try {
        gain?.disconnect();
      } catch {}
      return;
    }

    if (fadeSeconds > 0 && ctx && gain) {
      try {
        const t = ctx.currentTime;
        gain.gain.cancelScheduledValues(t);
        gain.gain.setValueAtTime(gain.gain.value, t);
        gain.gain.linearRampToValueAtTime(0, t + fadeSeconds);
        src.stop(t + fadeSeconds);
        // Release the graph only once it has actually gone quiet.
        src.onended = () => {
          try {
            src.disconnect();
          } catch {}
          try {
            gain.disconnect();
          } catch {}
        };
      } catch {
        release();
      }
      return;
    }

    release();
  }
}

export const soundFX = new SoundFXEngine();
