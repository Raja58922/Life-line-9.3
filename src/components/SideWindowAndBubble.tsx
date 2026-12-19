import { useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Smile,
  CloudRain,
  HelpCircle,
  X,
  GripVertical,
  PanelRightOpen,
} from 'lucide-react';
import type { AvatarMood, AvatarState } from '../types';

interface SideWindowAndBubbleProps {
  windowOpen: boolean;
  bubbleVisible: boolean;
  mood: AvatarMood;
  avatarState: AvatarState;
  latestThought: string;
  isListening: boolean;
  isLiveMode: boolean;
  onCloseWindow: () => void;
  onOpenWindowFromBubble: () => void;
  onToggleVoice: () => void;
  onSelfAsk: () => void;
  onTriggerJoy: () => void;
  onTriggerTearful: () => void;
  onOpenChat: () => void;
}

export function SideWindowAndBubble({
  windowOpen,
  bubbleVisible,
  mood,
  avatarState,
  latestThought,
  isListening,
  isLiveMode,
  onCloseWindow,
  onOpenWindowFromBubble,
  onToggleVoice,
  onSelfAsk,
  onTriggerJoy,
  onTriggerTearful,
  onOpenChat,
}: SideWindowAndBubbleProps) {
  const [dockSide, setDockSide] = useState<'left' | 'right'>('right');
  const [topY, setTopY] = useState(110);
  const draggingRef = useRef<{ offsetY: number } | null>(null);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = { offsetY: e.clientY - topY };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const nextY = Math.max(66, Math.min(window.innerHeight - 210, e.clientY - draggingRef.current.offsetY));
    setTopY(nextY);
    setDockSide(e.clientX < window.innerWidth / 2 ? 'left' : 'right');
  };

  const handlePointerUp = () => {
    draggingRef.current = null;
  };

  const stateLabel = isLiveMode
    ? avatarState === 'listening'
      ? 'Live · Listening'
      : avatarState === 'speaking'
        ? 'Live · Speaking'
        : 'Live'
    : avatarState === 'listening'
      ? 'Listening'
      : avatarState === 'thinking'
        ? 'Thinking'
        : avatarState === 'speaking'
          ? 'Speaking'
          : mood;

  return (
    <>
      {windowOpen && (
        <aside
          style={{ top: `${topY}px` }}
          className={`fixed z-50 w-[212px] bg-[#061020]/95 backdrop-blur-md border shadow-[0_14px_38px_rgba(0,0,0,0.52)] p-3 flex flex-col gap-2.5 touch-none select-none ${
            isLiveMode ? 'border-emerald-400/50' : 'border-cyan-400/35'
          } ${
            dockSide === 'right'
              ? 'right-0 rounded-l-2xl border-r-0'
              : 'left-0 rounded-r-2xl border-l-0'
          }`}
          aria-label="Floating companion side window"
        >
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className="flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing"
          >
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300">
              <GripVertical className="w-3.5 h-3.5 text-slate-400" />
              Side Window
            </span>
            <button
              type="button"
              onClick={onCloseWindow}
              aria-label="Close side window"
              className="w-7 h-7 rounded-lg hover:bg-white/10 text-slate-300 flex items-center justify-center"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenChat}
            className="text-left rounded-xl bg-white/[0.04] hover:bg-white/[0.08] px-2.5 py-2 transition-colors"
          >
            <p className="text-[11px] font-medium text-white">Life line Ai · {stateLabel}</p>
            <p className="text-[11px] text-[#9eb6cf] mt-0.5 line-clamp-2 leading-snug">
              {latestThought}
            </p>
          </button>

          <div className="grid grid-cols-4 gap-1.5">
            <button
              type="button"
              onClick={onToggleVoice}
              title={isListening ? 'Stop voice' : 'Speak'}
              aria-label={isListening ? 'Stop voice' : 'Speak'}
              className={`h-9 rounded-lg border flex items-center justify-center transition-colors ${
                isListening
                  ? 'bg-rose-500/25 border-rose-400/50 text-rose-100'
                  : 'bg-cyan-400/12 border-cyan-400/25 text-cyan-200 hover:bg-cyan-400/22'
              }`}
            >
              {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={onSelfAsk}
              title="Self-Ask reflection"
              aria-label="Self-Ask reflection"
              className="h-9 rounded-lg border border-amber-400/25 bg-amber-400/10 text-amber-200 hover:bg-amber-400/20 flex items-center justify-center transition-colors"
            >
              <HelpCircle className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onTriggerJoy}
              title="Cheerful reaction"
              aria-label="Cheerful reaction"
              className="h-9 rounded-lg border border-[#94c8e6]/18 bg-white/[0.04] text-emerald-200 hover:bg-white/[0.1] flex items-center justify-center transition-colors"
            >
              <Smile className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onTriggerTearful}
              title="Tearful / gentle comfort"
              aria-label="Tearful comfort reaction"
              className="h-9 rounded-lg border border-[#94c8e6]/18 bg-white/[0.04] text-sky-200 hover:bg-white/[0.1] flex items-center justify-center transition-colors"
            >
              <CloudRain className="w-3.5 h-3.5" />
            </button>
          </div>
        </aside>
      )}

      {bubbleVisible && !windowOpen && (
        <button
          type="button"
          onClick={onOpenWindowFromBubble}
          className={`fixed top-[54%] z-40 inline-flex items-center gap-1.5 px-3 py-2.5 bg-[#061224]/95 border border-cyan-400/45 text-cyan-200 text-xs font-semibold shadow-[0_8px_24px_rgba(0,0,0,0.45)] backdrop-blur-md transition-colors hover:bg-cyan-400/18 ${
            dockSide === 'right'
              ? 'right-0 rounded-l-2xl border-r-0'
              : 'left-0 rounded-r-2xl border-l-0'
          }`}
          aria-label="Open side assistant window"
        >
          <PanelRightOpen className="w-3.5 h-3.5" />
          AI
        </button>
      )}
    </>
  );
}
