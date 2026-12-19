import { useState } from 'react';
import type { AvatarMood, AvatarState } from '../types';

interface LadyHologramProps {
  mood: AvatarMood;
  state: AvatarState;
  isLiveMode?: boolean;
}

const HOLO_IMAGE_SRC = '/assets/aistudio/img_stonik_ethereal_smoke_holo_1797401805748_2__245e21c2.jpg';

export function LadyHologram({ mood, state, isLiveMode = false }: LadyHologramProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const animClass =
    mood === 'Joy'
      ? 'animate-lady-joy'
      : mood === 'Tearful'
        ? 'animate-lady-cry'
        : mood === 'Thinking' || state === 'thinking'
          ? 'animate-lady-think'
          : 'animate-lady-warmth';

  const filterStyle = (() => {
    if (isLiveMode || state === 'listening') {
      return 'hue-rotate(-18deg) saturate(1.28) brightness(1.16) contrast(1.06)';
    }
    if (mood === 'Joy') {
      return 'hue-rotate(-6deg) saturate(1.18) brightness(1.16) contrast(1.05)';
    }
    if (mood === 'Tearful') {
      return 'hue-rotate(24deg) saturate(1.14) brightness(0.95) contrast(1.08)';
    }
    if (mood === 'Thinking' || state === 'thinking') {
      return 'hue-rotate(52deg) saturate(1.2) brightness(1.08) contrast(1.06)';
    }
    return 'saturate(1.08) brightness(1.06) contrast(1.05)';
  })();

  const glowColor =
    isLiveMode || state === 'listening'
      ? 'rgba(52, 211, 153, 0.52)'
      : mood === 'Joy'
        ? 'rgba(186, 244, 255, 0.48)'
        : mood === 'Tearful'
          ? 'rgba(99, 155, 255, 0.42)'
          : mood === 'Thinking' || state === 'thinking'
            ? 'rgba(167, 139, 250, 0.46)'
            : 'rgba(110, 238, 255, 0.42)';

  const isActiveVoice = isLiveMode || state === 'speaking' || state === 'listening';

  return (
    <div
      className="pointer-events-none select-none relative w-full h-full flex items-center justify-center overflow-hidden"
      aria-hidden="true"
    >
      {/* Ambient radial depth behind the ethereal figure */}
      <div
        className={`absolute w-[72%] h-[78%] rounded-full blur-3xl transition-opacity duration-500 ${
          isActiveVoice ? 'animate-holo-core-pulse opacity-90' : 'opacity-55'
        }`}
        style={{
          background: `radial-gradient(circle, ${glowColor} 0%, rgba(0,0,0,0) 72%)`,
        }}
      />

      {/* Luminous ethereal smoke hologram portrait */}
      <div
        className={`relative w-[270px] h-[270px] sm:w-[300px] sm:h-[300px] lg:w-[340px] lg:h-[340px] flex items-center justify-center ${animClass}`}
      >
        {!imgFailed ? (
          <img
            src={HOLO_IMAGE_SRC}
            alt="Ethereal cyan holographic companion"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-contain mix-blend-screen transition-[filter] duration-500 ease-out"
            style={{
              filter: filterStyle,
              WebkitMaskImage:
                'radial-gradient(ellipse 52% 52% at 50% 48%, black 58%, transparent 100%)',
              maskImage:
                'radial-gradient(ellipse 52% 52% at 50% 48%, black 58%, transparent 100%)',
            }}
          />
        ) : (
          <div
            className="w-48 h-48 rounded-full blur-xl opacity-80"
            style={{
              background: `radial-gradient(circle, #eefcff 0%, ${glowColor} 45%, transparent 78%)`,
            }}
          />
        )}

        {/* Reactive luminous face-core shimmer when speaking or listening */}
        <div
          className={`absolute top-[22%] left-1/2 -translate-x-1/2 w-24 h-24 rounded-full mix-blend-screen transition-opacity duration-300 ${
            isActiveVoice
              ? 'animate-holo-core-pulse opacity-85'
              : mood === 'Joy'
                ? 'opacity-45'
                : 'opacity-20'
          }`}
          style={{
            background:
              state === 'listening'
                ? 'radial-gradient(circle, rgba(220,255,245,0.95) 0%, rgba(0,255,179,0.4) 48%, transparent 75%)'
                : mood === 'Thinking' || state === 'thinking'
                  ? 'radial-gradient(circle, rgba(235,225,255,0.9) 0%, rgba(155,107,255,0.38) 48%, transparent 75%)'
                  : 'radial-gradient(circle, rgba(230,252,255,0.95) 0%, rgba(56,239,255,0.38) 48%, transparent 75%)',
          }}
        />
      </div>
    </div>
  );
}
