export const VOICE_STORAGE_KEY = 'll_p_voice';
export const FACE_STORAGE_KEY = 'll_p_face';

export function computeCosineSimilarity(a: number[] | null, b: number[] | null): number {
  if (!a || !b || a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
  }
  return Math.max(0, Math.min(1, dot));
}

export function extractAudioVector(analyser: AnalyserNode, bins = 24): number[] {
  const arr = new Uint8Array(analyser.frequencyBinCount);
  analyser.getByteFrequencyData(arr);
  const step = Math.max(1, Math.floor(arr.length / bins));
  const vec: number[] = [];
  let normSq = 0;

  for (let i = 0; i < bins; i++) {
    let sum = 0;
    for (let j = 0; j < step; j++) {
      sum += arr[i * step + j] || 0;
    }
    const avg = sum / step;
    vec.push(avg);
    normSq += avg * avg;
  }

  const norm = Math.sqrt(normSq) || 1;
  return vec.map((v) => v / norm);
}

export function computeRms(analyser: AnalyserNode, buffer: Uint8Array<ArrayBuffer>): number {
  analyser.getByteTimeDomainData(buffer);
  let sum = 0;
  for (let i = 0; i < buffer.length; i++) {
    const n = (buffer[i] - 128) / 128;
    sum += n * n;
  }
  return Math.sqrt(sum / buffer.length);
}

export function extractFaceVector(video: HTMLVideoElement): number[] | null {
  if (!video || !video.videoWidth || !video.videoHeight) return null;
  const size = 16;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(video, 0, 0, size, size);
  const data = ctx.getImageData(0, 0, size, size).data;
  const vec: number[] = [];
  let normSq = 0;

  for (let i = 0; i < data.length; i += 4) {
    const gray = data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11;
    vec.push(gray);
    normSq += gray * gray;
  }

  const norm = Math.sqrt(normSq) || 1;
  return vec.map((v) => v / norm);
}

export function loadSavedVector(key: string): number[] | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.every((n) => typeof n === 'number') ? parsed : null;
  } catch {
    return null;
  }
}

export function saveVector(key: string, vec: number[]) {
  try {
    window.localStorage.setItem(key, JSON.stringify(vec));
  } catch {
    // Ignore storage errors gracefully
  }
}
