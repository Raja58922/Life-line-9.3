export type LiveSessionStatus = 'idle' | 'connecting' | 'listening' | 'speaking' | 'error';

export interface LiveSessionConfig {
  persona: string;
  mood: string;
  userName: string;
  languageLabel: string;
  languageCode: string;
  voiceGender: 'female' | 'male';
  memories: Array<{ text: string; pinned?: boolean }>;
  currentTime?: string;
  elapsedSinceLast?: string;
}

export interface LiveSessionCallbacks {
  onStatus: (status: LiveSessionStatus) => void;
  onInputTranscript: (deltaText: string) => void;
  onOutputTranscript: (deltaText: string) => void;
  onTurnComplete: () => void;
  onError: (message: string) => void;
  onLevel?: (level: number) => void;
}

export function float32ToBase64Pcm16(samples: Float32Array): string {
  const int16 = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    int16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64Pcm16ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 0x8000;
  }
  return float32;
}

export function getSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

export class LiveVoiceSession {
  private ws: WebSocket | null = null;
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private micStream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private silentGain: GainNode | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;
  private muted = false;
  private closed = false;
  private isReady = false;
  private callbacks: LiveSessionCallbacks;

  constructor(callbacks: LiveSessionCallbacks) {
    this.callbacks = callbacks;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
  }

  async start(config: LiveSessionConfig): Promise<void> {
    if (this.closed) return;
    this.callbacks.onStatus('connecting');

    if (!navigator.mediaDevices?.getUserMedia) {
      this.callbacks.onError('Microphone access is not available in this browser.');
      this.callbacks.onStatus('error');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });

      if (this.closed) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      this.micStream = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

      // Dedicated contexts: 16kHz input capture, 24kHz Gemini Live PCM output
      this.inputCtx = new AudioCtx({ sampleRate: 16000 });
      this.outputCtx = new AudioCtx({ sampleRate: 24000 });
      await Promise.all([
        this.inputCtx.resume().catch(() => {}),
        this.outputCtx.resume().catch(() => {}),
      ]);

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/live`);
      this.ws = ws;

      ws.onopen = () => {
        if (this.closed) return;
        ws.send(JSON.stringify({ type: 'setup', ...config }));
        this.setupMicPipeline();
      };

      ws.onmessage = (event) => {
        if (this.closed) return;
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            audio?: string;
            text?: string;
            message?: string;
          };

          if (msg.type === 'ready') {
            this.isReady = true;
            this.callbacks.onStatus('listening');
          } else if (msg.type === 'audio' && msg.audio) {
            this.enqueueAudio(msg.audio);
          } else if (msg.type === 'inputTranscript' && msg.text) {
            this.callbacks.onInputTranscript(msg.text);
          } else if (msg.type === 'outputTranscript' && msg.text) {
            this.callbacks.onOutputTranscript(msg.text);
          } else if (msg.type === 'interrupted') {
            this.stopQueuedPlayback();
            this.callbacks.onStatus('listening');
          } else if (msg.type === 'turnComplete') {
            this.callbacks.onTurnComplete();
            if (this.activeSources.size === 0 && this.isReady) {
              this.callbacks.onStatus('listening');
            }
          } else if (msg.type === 'error') {
            this.callbacks.onError(msg.message || 'Live voice connection error.');
            this.callbacks.onStatus('error');
          } else if (msg.type === 'closed') {
            this.stop();
          }
        } catch {
          // Ignore invalid JSON frames
        }
      };

      ws.onerror = () => {
        if (this.closed) return;
        this.callbacks.onError('Could not connect to live voice stream.');
        this.callbacks.onStatus('error');
      };

      ws.onclose = () => {
        if (!this.closed) {
          this.stop();
        }
      };
    } catch {
      this.callbacks.onError('Microphone permission is required for Live Voice.');
      this.callbacks.onStatus('error');
      this.stop();
    }
  }

  private setupMicPipeline() {
    if (!this.inputCtx || !this.micStream) return;
    const source = this.inputCtx.createMediaStreamSource(this.micStream);
    const processor = this.inputCtx.createScriptProcessor(2048, 1, 1);
    const silent = this.inputCtx.createGain();
    silent.gain.value = 0;

    source.connect(processor);
    processor.connect(silent);
    silent.connect(this.inputCtx.destination);

    processor.onaudioprocess = (event) => {
      if (this.closed || this.muted || !this.ws || this.ws.readyState !== WebSocket.OPEN || !this.isReady) {
        this.callbacks.onLevel?.(0);
        return;
      }

      const samples = event.inputBuffer.getChannelData(0);
      let sum = 0;
      for (let i = 0; i < samples.length; i++) {
        sum += samples[i] * samples[i];
      }
      const rms = Math.sqrt(sum / samples.length);
      this.callbacks.onLevel?.(Math.min(1, rms * 8));

      // Resample defensively if the browser ignored the 16000Hz request
      const inRate = this.inputCtx?.sampleRate || 16000;
      let pcmSamples = samples;
      if (inRate !== 16000 && inRate > 0) {
        const ratio = inRate / 16000;
        const outLen = Math.max(1, Math.floor(samples.length / ratio));
        const resampled = new Float32Array(outLen);
        for (let i = 0; i < outLen; i++) {
          resampled[i] = samples[Math.min(samples.length - 1, Math.floor(i * ratio))];
        }
        pcmSamples = resampled;
      }

      const audio = float32ToBase64Pcm16(pcmSamples);
      this.ws.send(JSON.stringify({ type: 'audio', audio }));
    };

    this.sourceNode = source;
    this.processorNode = processor;
    this.silentGain = silent;
  }

  private enqueueAudio(base64: string) {
    if (!this.outputCtx || this.closed) return;
    if (this.outputCtx.state === 'suspended') {
      void this.outputCtx.resume().catch(() => {});
    }

    const float32 = base64Pcm16ToFloat32(base64);
    const buffer = this.outputCtx.createBuffer(1, float32.length, 24000);
    buffer.getChannelData(0).set(float32);

    const src = this.outputCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.outputCtx.destination);

    const now = this.outputCtx.currentTime;
    const startAt = Math.max(now + 0.02, this.nextStartTime);
    this.nextStartTime = startAt + buffer.duration;

    this.activeSources.add(src);
    this.callbacks.onStatus('speaking');

    src.onended = () => {
      this.activeSources.delete(src);
      if (this.activeSources.size === 0 && !this.closed && this.isReady) {
        this.callbacks.onStatus('listening');
      }
    };

    src.start(startAt);
  }

  private stopQueuedPlayback() {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped sources
      }
    }
    this.activeSources.clear();
    this.nextStartTime = 0;
  }

  sendText(text: string) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.isReady) {
      this.ws.send(JSON.stringify({ type: 'text', text }));
    }
  }

  sendImageFrame(base64Jpeg: string, mimeType = 'image/jpeg') {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.isReady) {
      this.ws.send(JSON.stringify({ type: 'image', data: base64Jpeg, mimeType }));
    }
  }

  stop() {
    if (this.closed) return;
    this.closed = true;
    this.isReady = false;
    this.stopQueuedPlayback();

    try {
      this.processorNode?.disconnect();
      this.sourceNode?.disconnect();
      this.silentGain?.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    this.processorNode = null;
    this.sourceNode = null;
    this.silentGain = null;

    this.micStream?.getTracks().forEach((t) => t.stop());
    this.micStream = null;

    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }

    if (this.inputCtx) {
      void this.inputCtx.close().catch(() => {});
      this.inputCtx = null;
    }
    if (this.outputCtx) {
      void this.outputCtx.close().catch(() => {});
      this.outputCtx = null;
    }

    this.callbacks.onLevel?.(0);
    this.callbacks.onStatus('idle');
  }
}
