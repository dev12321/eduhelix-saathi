// Microphone level meter (noise suppression on). Drives the ring around the mic
// and the voice activity detector for server speech-to-text.
export class LevelMeter {
  stream: MediaStream | null = null;
  /** Why the last start() failed: no microphone, or no permission. */
  lastError: 'no-mic' | 'no-permission' | null = null;
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private time = new Float32Array(1024);
  private freq = new Uint8Array(64);

  async start(): Promise<MediaStream | null> {
    if (this.stream) return this.stream;
    this.lastError = null;
    if (!navigator.mediaDevices?.getUserMedia) return null;
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { noiseSuppression: true, echoCancellation: true, autoGainControl: true } });
      this.ctx = this.ctx || new AudioContext();
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      const src = this.ctx.createMediaStreamSource(this.stream);
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.time = new Float32Array(this.analyser.fftSize);
      this.freq = new Uint8Array(this.analyser.frequencyBinCount);
      src.connect(this.analyser);
      return this.stream;
    } catch (err) {
      const name = (err as { name?: string }).name;
      this.lastError = name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'NotReadableError' ? 'no-mic' : 'no-permission';
      this.stream?.getTracks().forEach((t) => t.stop());
      this.stream = null;
      return null;
    }
  }

  rms(): number {
    if (!this.analyser) return 0;
    this.analyser.getFloatTimeDomainData(this.time);
    let sum = 0;
    for (let i = 0; i < this.time.length; i++) sum += this.time[i] * this.time[i];
    return Math.sqrt(sum / this.time.length);
  }

  bars(n: number): number[] {
    if (!this.analyser) return Array(n).fill(0);
    this.analyser.getByteFrequencyData(this.freq);
    const usable = Math.floor(this.freq.length * 0.6);
    return Array.from({ length: n }, (_, i) => this.freq[Math.floor((i / n) * usable)] / 255);
  }

  stop(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.analyser = null;
  }
}
