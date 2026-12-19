import { useEffect, useRef } from 'react';
import type { AvatarMood, AvatarState, AvatarStyle } from '../types';

interface HologramCanvasProps {
  style: AvatarStyle;
  state: AvatarState;
  mood: AvatarMood;
  density: 'standard' | 'dense';
}

interface SphereParticle {
  lat: number;
  lon: number;
  speed: number;
  size: number;
  hue: 'cyan' | 'violet' | 'mint';
  phase: number;
  xNorm: number;
  yNorm: number;
}

export function HologramCanvas({ style, state, mood, density }: HologramCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<AvatarState>(state);
  const styleRef = useRef<AvatarStyle>(style);
  const moodRef = useRef<AvatarMood>(mood);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    styleRef.current = style;
  }, [style]);

  useEffect(() => {
    moodRef.current = mood;
  }, [mood]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const count = density === 'dense' ? 190 : 125;
    const particles: SphereParticle[] = Array.from({ length: count }, (_, i) => {
      const y = 1 - (i / (count - 1)) * 2;
      const lat = Math.asin(Math.max(-1, Math.min(1, y)));
      const lon = ((Math.PI * (3 - Math.sqrt(5))) * i) % (Math.PI * 2);
      const r = i % 7;
      return {
        lat,
        lon,
        speed: 0.28 + (i % 5) * 0.03,
        size: 1.35 + (i % 4) * 0.45,
        hue: r === 0 ? 'mint' : r <= 2 ? 'violet' : 'cyan',
        phase: Math.random() * Math.PI * 2,
        xNorm: Math.random(),
        yNorm: Math.random(),
      };
    });

    let rafId = 0;
    let time = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { w, h };
    };

    const getPalette = (
      hue: 'cyan' | 'violet' | 'mint',
      alpha: number,
      curState: AvatarState,
      curMood: AvatarMood
    ) => {
      if (curState === 'listening') {
        return hue === 'violet'
          ? `rgba(255, 114, 150, ${alpha})`
          : `rgba(0, 255, 179, ${alpha})`;
      }
      if (curMood === 'Joy') {
        return hue === 'violet'
          ? `rgba(251, 191, 36, ${alpha})`
          : hue === 'mint'
            ? `rgba(52, 211, 153, ${alpha})`
            : `rgba(56, 239, 255, ${alpha})`;
      }
      if (curMood === 'Tearful') {
        return hue === 'violet'
          ? `rgba(129, 140, 248, ${alpha})`
          : `rgba(125, 211, 252, ${alpha})`;
      }
      if (curMood === 'Thinking' || curState === 'thinking') {
        return hue === 'cyan'
          ? `rgba(167, 139, 250, ${alpha})`
          : `rgba(56, 239, 255, ${alpha})`;
      }
      if (hue === 'violet') return `rgba(155, 107, 255, ${alpha})`;
      if (hue === 'mint') return `rgba(0, 255, 163, ${alpha})`;
      return `rgba(0, 229, 255, ${alpha})`;
    };

    const renderFrame = () => {
      const { w, h } = resize();
      const cx = w / 2;
      const cy = h / 2;
      const curState = stateRef.current;
      const curStyle = styleRef.current;
      const curMood = moodRef.current;

      const speedMult = prefersReduced
        ? 0.08
        : curState === 'speaking'
          ? 2.1
          : curState === 'listening'
            ? 1.7
            : curState === 'thinking' || curMood === 'Thinking'
              ? 2.2
              : curMood === 'Joy'
                ? 1.6
                : curMood === 'Tearful'
                  ? 0.65
                  : 1.0;

      time += 0.014 * speedMult;

      ctx.clearRect(0, 0, w, h);

      // Ambient holographic core glow keyed to mood & state
      const glowRadius = Math.min(w, h) * (curState === 'speaking' ? 0.48 : 0.42);
      const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, glowRadius);
      if (curState === 'listening') {
        grad.addColorStop(0, 'rgba(0, 255, 179, 0.22)');
        grad.addColorStop(0.55, 'rgba(0, 229, 255, 0.07)');
      } else if (curMood === 'Joy') {
        grad.addColorStop(0, 'rgba(251, 191, 36, 0.20)');
        grad.addColorStop(0.52, 'rgba(56, 239, 255, 0.12)');
      } else if (curMood === 'Tearful') {
        grad.addColorStop(0, 'rgba(125, 211, 252, 0.18)');
        grad.addColorStop(0.55, 'rgba(99, 102, 241, 0.08)');
      } else if (curMood === 'Thinking' || curState === 'thinking') {
        grad.addColorStop(0, 'rgba(155, 107, 255, 0.24)');
        grad.addColorStop(0.55, 'rgba(0, 229, 255, 0.08)');
      } else {
        grad.addColorStop(0, 'rgba(0, 229, 255, 0.19)');
        grad.addColorStop(0.55, 'rgba(155, 107, 255, 0.07)');
      }
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      if (curStyle === 'lady') {
        // Gentle drifting ambient particles & orbital halo behind Lady Hologram
        const haloR = Math.min(w, h) * 0.36;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.strokeStyle = getPalette('cyan', 0.16, curState, curMood);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(0, haloR * 0.62, haloR * 1.15, haloR * 0.22, 0, 0, Math.PI * 2);
        ctx.stroke();

        ctx.rotate(Math.sin(time * 0.35) * 0.06);
        ctx.strokeStyle = getPalette('violet', 0.13, curState, curMood);
        ctx.beginPath();
        ctx.ellipse(0, -6, haloR * 0.88, haloR * 0.88, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        for (let i = 0; i < Math.min(particles.length, 68); i++) {
          const p = particles[i];
          const px = p.xNorm * w + Math.sin(time * p.speed * 2 + p.phase) * 14;
          const driftY = curMood === 'Tearful' ? time * 18 * p.speed : -time * 12 * p.speed;
          const py = ((p.yNorm * h + driftY) % h + h) % h;
          const alpha = 0.2 + 0.55 * (0.5 + 0.5 * Math.sin(time * 2 + p.phase));
          ctx.fillStyle = getPalette(p.hue, alpha, curState, curMood);
          ctx.beginPath();
          ctx.arc(px, py, curMood === 'Tearful' ? 1.5 : p.size * 0.85, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (curStyle === 'globe') {
        const baseRadius = Math.min(w, h) * 0.31;
        const pulse =
          curState === 'speaking'
            ? Math.sin(time * 5.2) * 8
            : curState === 'listening'
              ? Math.sin(time * 4.1) * 6
              : curMood === 'Joy'
                ? Math.sin(time * 3.8) * 5
                : Math.sin(time * 1.4) * 2.5;
        const radius = baseRadius + pulse;

        ctx.save();
        ctx.translate(cx, cy);
        ctx.strokeStyle = getPalette('cyan', 0.22, curState, curMood);
        ctx.lineWidth = 1;

        for (let rIdx = 0; rIdx < 2; rIdx++) {
          ctx.save();
          ctx.rotate(rIdx === 0 ? time * 0.35 : -time * 0.25 + 1.05);
          ctx.beginPath();
          ctx.ellipse(0, 0, radius * 1.24, radius * (0.34 + rIdx * 0.14), 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();

        const rotY = time * 0.55;
        const rotX = Math.sin(time * 0.28) * 0.28;
        const projected = particles.map((p) => {
          const wobble =
            curState === 'speaking'
              ? Math.sin(p.phase + time * 6) * 4.8
              : curState === 'listening'
                ? Math.sin(p.phase + time * 4.5) * 3.5
                : Math.sin(p.phase + time * 1.6) * 1.1;
          const r = radius + wobble;
          const x0 = r * Math.cos(p.lat) * Math.cos(p.lon + rotY);
          const y0 = r * Math.sin(p.lat);
          const z0 = r * Math.cos(p.lat) * Math.sin(p.lon + rotY);

          const y1 = y0 * Math.cos(rotX) - z0 * Math.sin(rotX);
          const z1 = y0 * Math.sin(rotX) + z0 * Math.cos(rotX);

          const perspective = 320 / (320 - z1);
          return {
            x: cx + x0 * perspective,
            y: cy + y1 * perspective,
            z: z1,
            scale: perspective,
            size: p.size,
            hue: p.hue,
          };
        });

        projected.sort((a, b) => a.z - b.z);

        ctx.lineWidth = 0.65;
        for (let i = 0; i < projected.length; i++) {
          const a = projected[i];
          if (a.z < -radius * 0.15) continue;
          for (let j = i + 1; j < projected.length; j += 4) {
            const b = projected[j];
            if (b.z < -radius * 0.15) continue;
            const dx = a.x - b.x;
            const dy = a.y - b.y;
            const dist = dx * dx + dy * dy;
            if (dist < 760) {
              const alpha = (1 - dist / 760) * 0.18;
              ctx.strokeStyle = getPalette(a.hue, alpha, curState, curMood);
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.stroke();
            }
          }
        }

        for (const p of projected) {
          const depth = (p.z + radius) / (2 * radius);
          const alpha = 0.18 + Math.max(0, Math.min(1, depth)) * 0.82;
          const r = Math.max(0.8, p.size * p.scale * (0.72 + depth * 0.35));
          ctx.fillStyle = getPalette(p.hue, alpha, curState, curMood);
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        const ribbons = [
          { amp: 24, freq: 0.016, phase: 0, hue: 'cyan' as const, width: 2.2, alpha: 0.9 },
          { amp: 19, freq: 0.022, phase: 1.4, hue: 'violet' as const, width: 1.8, alpha: 0.78 },
          { amp: 15, freq: 0.029, phase: 2.8, hue: 'mint' as const, width: 1.5, alpha: 0.68 },
          { amp: 28, freq: 0.012, phase: 4.1, hue: 'cyan' as const, width: 1.1, alpha: 0.38 },
        ];

        const energy =
          curState === 'speaking'
            ? 2.15
            : curState === 'listening'
              ? 1.75
              : curState === 'thinking'
                ? 1.45
                : curMood === 'Joy'
                  ? 1.25
                  : curMood === 'Tearful'
                    ? 0.48
                    : 0.68;

        ctx.strokeStyle = 'rgba(148, 200, 230, 0.12)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(w * 0.08, cy);
        ctx.lineTo(w * 0.92, cy);
        ctx.stroke();

        ribbons.forEach((ribbon, rIdx) => {
          ctx.beginPath();
          ctx.strokeStyle = getPalette(ribbon.hue, ribbon.alpha, curState, curMood);
          ctx.lineWidth = ribbon.width;

          const startX = w * 0.06;
          const span = w * 0.88;
          for (let i = 0; i <= 96; i++) {
            const t = i / 96;
            const x = startX + t * span;
            const envelope = Math.sin(t * Math.PI);
            const yOffset =
              (Math.sin(x * ribbon.freq + time * (2.6 + rIdx * 0.45) + ribbon.phase) +
                Math.sin(x * ribbon.freq * 1.9 - time * 1.8 + rIdx) * 0.35) *
              ribbon.amp *
              energy *
              envelope;
            const y = cy + yOffset;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        });

        for (let i = 0; i < 28; i++) {
          const t = (i + 0.5) / 28;
          const x = w * 0.08 + t * w * 0.84;
          const envelope = Math.sin(t * Math.PI);
          const y = cy + Math.sin(x * 0.018 + time * 3.1 + i * 0.5) * 26 * energy * envelope;
          ctx.fillStyle = getPalette(
            i % 2 === 0 ? 'cyan' : 'violet',
            0.45 + 0.45 * envelope,
            curState,
            curMood
          );
          ctx.beginPath();
          ctx.arc(x, y, 1.8 + envelope * 1.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [density]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full block"
      aria-label={`Interactive holographic ${style} background`}
    />
  );
}
