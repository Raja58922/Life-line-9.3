import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Send,
  Volume2,
  Square,
  Pin,
  Trash2,
  Brain,
  Orbit,
  Waves,
  Sparkles,
  Heart,
  Smile,
  CloudRain,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  Radio,
  Camera,
  CameraOff,
  ScanFace,
  ShieldCheck,
  AudioLines,
  Copy,
  Check,
  Globe,
  ExternalLink,
  PhoneOff,
  Loader2,
  SlidersHorizontal,
} from 'lucide-react';
import { HologramCanvas } from './HologramCanvas';
import { LadyHologram } from './LadyHologram';
import { FormattedMessage } from './FormattedMessage';
import type { LiveSessionStatus } from '../utils/liveAudioClient';
import type {
  AvatarMood,
  AvatarState,
  AvatarStyle,
  ChatMessage,
  EmotionTone,
  Persona,
  VoiceEngine,
} from '../types';

export type StudioMode = 'chat' | 'live';

interface TurnGroup {
  id: string;
  user?: ChatMessage;
  assistant?: ChatMessage;
  inner?: ChatMessage;
  timestamp: number;
}

interface AssistantViewProps {
  messages: ChatMessage[];
  persona: Persona;
  mood: AvatarMood;
  studioMode: StudioMode;
  thinkDeeper: boolean;
  webSearch: boolean;
  selfAskEnabled: boolean;
  isReflecting: boolean;
  avatarStyle: AvatarStyle;
  avatarState: AvatarState;
  particleDensity: 'standard' | 'dense';
  isStreaming: boolean;
  isListening: boolean;
  isRecordingVoiceMsg: boolean;
  isLiveMode: boolean;
  liveStatus: LiveSessionStatus;
  liveMicMuted: boolean;
  liveLevel: number;
  liveUserTranscript: string;
  liveAiTranscript: string;
  vadEnabled: boolean;
  vadGateOpen: boolean;
  voiceEnrolled: boolean;
  faceEnrolled: boolean;
  faceCamActive: boolean;
  faceCamRef: React.RefObject<HTMLVideoElement | null>;
  idNotice: string | null;
  liveHeardText: string;
  speakingMessageId: string | null;
  voiceError: string | null;
  interimTranscript: string;
  languageLabel: string;
  pinnedMemoryCount: number;
  userName: string;
  voiceEngine: VoiceEngine;
  emotionTone: EmotionTone;
  customTtsUrl: string;
  voiceEngineLabel: string;
  liveFallbackActive: boolean;
  onChangeVoiceConfig: (patch: {
    voiceEngine?: VoiceEngine;
    emotionTone?: EmotionTone;
    customTtsUrl?: string;
  }) => void;
  onSelectPersona: (persona: Persona) => void;
  onSelectMood: (mood: AvatarMood) => void;
  onSelectStudioMode: (mode: StudioMode) => void;
  onToggleThinkDeeper: () => void;
  onToggleWebSearch: () => void;
  onToggleSelfAsk: () => void;
  onTriggerSelfAsk: () => void;
  onToggleLiveMode: () => void;
  onToggleLiveMicMute: () => void;
  onToggleVad: () => void;
  onEnrollVoice: () => void;
  onToggleFaceCam: () => void;
  onEnrollFace: () => void;
  onCheckFace: () => void;
  onSelectAvatarStyle: (style: AvatarStyle) => void;
  onSendMessage: (text: string) => void;
  onToggleVoice: () => void;
  onSpeakMessage: (msg: ChatMessage) => void;
  onStopSpeaking: () => void;
  onPinMemory: (text: string) => void;
  onClearChat: () => void;
}

const PERSONAS: Persona[] = ['Assistant', 'Best Friend', 'Mentor', 'Girlfriend'];

const MOODS: Array<{ id: AvatarMood; label: string; icon: typeof Heart }> = [
  { id: 'Warmth', label: 'Warmth', icon: Heart },
  { id: 'Joy', label: 'Hasna', icon: Smile },
  { id: 'Tearful', label: 'Rona', icon: CloudRain },
  { id: 'Thinking', label: 'Sochna', icon: Brain },
];

const STYLES: Array<{ id: AvatarStyle; label: string; icon: typeof Orbit }> = [
  { id: 'lady', label: 'Lady', icon: Sparkles },
  { id: 'globe', label: 'Globe', icon: Orbit },
  { id: 'wave', label: 'Wave', icon: Waves },
];

const STARTER_PROMPTS = [
  'Aaj ka din productive kaise banayein?',
  'Mujhe hasane wali koi achi baat sunao',
  'Help me plan a 30-day learning goal',
];

function groupIntoTurns(messages: ChatMessage[]): TurnGroup[] {
  const groups: TurnGroup[] = [];
  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];
    if (msg.role === 'user') {
      const next = messages[i + 1];
      if (next && next.role === 'assistant') {
        groups.push({
          id: `${msg.id}-${next.id}`,
          user: msg,
          assistant: next,
          timestamp: next.timestamp,
        });
        i += 1;
      } else {
        groups.push({
          id: msg.id,
          user: msg,
          timestamp: msg.timestamp,
        });
      }
    } else if (msg.role === 'inner') {
      groups.push({
        id: msg.id,
        inner: msg,
        timestamp: msg.timestamp,
      });
    } else {
      groups.push({
        id: msg.id,
        assistant: msg,
        timestamp: msg.timestamp,
      });
    }
  }
  return groups;
}

export function AssistantView({
  messages,
  persona,
  mood,
  studioMode,
  thinkDeeper,
  webSearch,
  selfAskEnabled,
  isReflecting,
  avatarStyle,
  avatarState,
  particleDensity,
  isStreaming,
  isListening,
  isRecordingVoiceMsg,
  isLiveMode,
  liveStatus,
  liveMicMuted,
  liveLevel,
  liveUserTranscript,
  liveAiTranscript,
  vadEnabled,
  vadGateOpen,
  voiceEnrolled,
  faceEnrolled,
  faceCamActive,
  faceCamRef,
  idNotice,
  liveHeardText,
  speakingMessageId,
  voiceError,
  interimTranscript,
  languageLabel,
  pinnedMemoryCount,
  userName,
  voiceEngine,
  emotionTone,
  customTtsUrl,
  voiceEngineLabel,
  liveFallbackActive,
  onChangeVoiceConfig,
  onSelectPersona,
  onSelectMood,
  onSelectStudioMode,
  onToggleThinkDeeper,
  onToggleWebSearch,
  onToggleSelfAsk,
  onTriggerSelfAsk,
  onToggleLiveMode,
  onToggleLiveMicMute,
  onToggleVad,
  onEnrollVoice,
  onToggleFaceCam,
  onEnrollFace,
  onCheckFace,
  onSelectAvatarStyle,
  onSendMessage,
  onToggleVoice,
  onSpeakMessage,
  onStopSpeaking,
  onPinMemory,
  onClearChat,
}: AssistantViewProps) {
  const [input, setInput] = useState('');
  const [feedScope, setFeedScope] = useState<'top3' | 'all'>('top3');
  const [voiceDrawerOpen, setVoiceDrawerOpen] = useState(false);
  const [expandedThoughts, setExpandedThoughts] = useState<Record<string, boolean>>({});
  const [pinnedNoticeId, setPinnedNoticeId] = useState<string | null>(null);
  const [copiedNoticeId, setCopiedNoticeId] = useState<string | null>(null);
  const feedScrollRef = useRef<HTMLDivElement | null>(null);

  const turns = useMemo(() => groupIntoTurns(messages).reverse(), [messages]);
  const visibleTurns = feedScope === 'top3' ? turns.slice(0, 3) : turns;

  // Always keep newest answer visible right at the top (no reverse-scroll bug)
  useEffect(() => {
    if (studioMode === 'chat' && feedScrollRef.current) {
      feedScrollRef.current.scrollTop = 0;
    }
  }, [messages.length, studioMode, feedScope]);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;
    setInput('');
    onSendMessage(trimmed);
  };

  const handlePin = (msg: ChatMessage) => {
    const snippet = msg.text.replace(/\s+/g, ' ').trim().slice(0, 180);
    onPinMemory(snippet);
    setPinnedNoticeId(msg.id);
    window.setTimeout(() => setPinnedNoticeId((cur) => (cur === msg.id ? null : cur)), 1600);
  };

  const handleCopy = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.text);
      setCopiedNoticeId(msg.id);
      window.setTimeout(() => setCopiedNoticeId((cur) => (cur === msg.id ? null : cur)), 1600);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const liveActive = isLiveMode || liveStatus === 'listening' || liveStatus === 'speaking' || liveStatus === 'connecting';

  const stateText = isRecordingVoiceMsg
    ? 'Recording voice… tap to send'
    : liveStatus === 'connecting'
      ? 'Connecting live audio…'
      : liveStatus === 'speaking'
        ? 'Live · Speaking'
        : liveStatus === 'listening'
          ? liveMicMuted
            ? 'Live · Mic Muted'
            : 'Live · Listening'
          : vadGateOpen
            ? 'VAD Auto-On · Listening'
            : avatarState === 'listening'
              ? 'Listening'
              : avatarState === 'thinking'
                ? thinkDeeper
                  ? 'Thinking deeper'
                  : isReflecting
                    ? 'Reflecting softly'
                    : 'Thinking'
                : avatarState === 'speaking'
                  ? 'Speaking'
                  : `${mood} · ${persona}`;

  const renderMessageActions = (msg: ChatMessage) => {
    const isThisSpeaking = speakingMessageId === msg.id;
    return (
      <div className="mt-1.5 flex flex-wrap items-center gap-2.5 text-[11px] text-[#7f9ab8]">
        <span className="font-mono-num">
          {new Date(msg.timestamp).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}
        </span>
        {msg.text && !msg.error && (
          <>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => (isThisSpeaking ? onStopSpeaking() : onSpeakMessage(msg))}
              className="inline-flex items-center gap-1 hover:text-cyan-300 transition-colors"
            >
              {isThisSpeaking ? (
                <>
                  <Square className="w-3 h-3 fill-current" />
                  Stop
                </>
              ) : (
                <>
                  <Volume2 className="w-3 h-3" />
                  Listen
                </>
              )}
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => void handleCopy(msg)}
              className="inline-flex items-center gap-1 hover:text-cyan-300 transition-colors"
            >
              {copiedNoticeId === msg.id ? (
                <>
                  <Check className="w-3 h-3 text-emerald-300" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  Copy
                </>
              )}
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => handlePin(msg)}
              className="inline-flex items-center gap-1 hover:text-cyan-300 transition-colors"
            >
              <Pin className="w-3 h-3" />
              {pinnedNoticeId === msg.id ? 'Saved' : 'Save memory'}
            </button>
          </>
        )}
      </div>
    );
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[400px_1fr] gap-5 items-stretch animate-view-enter">
      {/* Left Column: Expressive Hologram Stage & Mood/Mind Controls */}
      <section className="flex flex-col gap-3.5">
        <div
          className={`relative rounded-2xl border overflow-hidden h-[300px] sm:h-[330px] lg:h-[390px] flex flex-col transition-colors duration-300 ${
            vadGateOpen || liveActive ? 'border-emerald-400/50' : 'border-[#94c8e6]/15'
          } ${avatarStyle === 'lady' ? 'bg-[#02050c]' : 'bg-[#08101f]/82'}`}
        >
          <div className="relative flex-1 min-h-0">
            <HologramCanvas
              style={avatarStyle}
              state={vadGateOpen ? 'listening' : avatarState}
              mood={mood}
              density={particleDensity}
            />
            {avatarStyle === 'lady' && (
              <div className="absolute inset-0 flex items-center justify-center">
                <LadyHologram
                  mood={mood}
                  state={vadGateOpen ? 'listening' : avatarState}
                  isLiveMode={liveActive || vadGateOpen}
                />
              </div>
            )}
          </div>

          <div className="px-4 py-3 border-t border-[#94c8e6]/10 bg-[#060c18]/80 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-[#eef6ff] truncate">{stateText}</p>
              <p className="text-[11.5px] text-[#8ba5c2] truncate">
                {userName ? `${userName} · ` : ''}
                {languageLabel}
                <span aria-hidden="true"> · </span>
                Voice {voiceEnrolled ? 'OK' : '--'}
                <span aria-hidden="true"> · </span>
                Face {faceEnrolled ? 'OK' : '--'}
              </p>
            </div>

            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-white/[0.04] border border-[#94c8e6]/14 shrink-0">
              {STYLES.map(({ id, label, icon: Icon }) => {
                const active = avatarStyle === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSelectAvatarStyle(id)}
                    title={`${label} view`}
                    className={`inline-flex items-center gap-1 px-2.5 h-8 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                      active ? 'bg-cyan-400/22 text-white' : 'text-[#8ba5c2] hover:text-white'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    <span className="hidden sm:inline">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Emotional Mood Controls */}
        <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Avatar mood">
          {MOODS.map(({ id, label, icon: Icon }) => {
            const active = mood === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectMood(id)}
                className={`flex items-center justify-center gap-1.5 h-10 px-2 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  active
                    ? id === 'Joy'
                      ? 'bg-amber-400/18 border-amber-300/45 text-amber-100'
                      : id === 'Tearful'
                        ? 'bg-sky-400/18 border-sky-300/45 text-sky-100'
                        : id === 'Thinking'
                          ? 'bg-violet-400/18 border-violet-300/45 text-violet-100'
                          : 'bg-cyan-400/18 border-cyan-300/45 text-white'
                    : 'bg-[#0b1324] border-[#94c8e6]/12 text-[#8ba5c2] hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* Companion Persona */}
        <div
          className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-xl bg-[#0b1324] border border-[#94c8e6]/12"
          role="tablist"
          aria-label="Companion persona"
        >
          {PERSONAS.map((item) => {
            const active = persona === item;
            return (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectPersona(item)}
                className={`py-2 px-1.5 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap min-h-[38px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  active
                    ? item === 'Girlfriend'
                      ? 'bg-rose-400/20 text-rose-100 border border-rose-300/40'
                      : 'bg-cyan-400/18 text-white border border-cyan-400/35'
                    : 'text-[#8ba5c2] hover:text-[#eef6ff] border border-transparent'
                }`}
              >
                {item}
              </button>
            );
          })}
        </div>

        {/* Think Deeper, Web Search & Self-Ask */}
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={onToggleThinkDeeper}
            aria-pressed={thinkDeeper}
            className={`flex flex-col items-center justify-center gap-0.5 px-2 h-12 rounded-xl border transition-colors text-[11px] font-medium whitespace-nowrap ${
              thinkDeeper
                ? 'bg-violet-500/18 border-violet-400/40 text-white'
                : 'bg-[#0b1324] border-[#94c8e6]/12 text-[#c8dcf0] hover:border-[#94c8e6]/25'
            }`}
          >
            <span className="inline-flex items-center gap-1">
              <Brain className="w-3.5 h-3.5 text-violet-300" />
              Deeper
            </span>
            <span className="text-[10px] text-cyan-300">{thinkDeeper ? 'On' : 'Off'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleWebSearch}
            aria-pressed={webSearch}
            className={`flex flex-col items-center justify-center gap-0.5 px-2 h-12 rounded-xl border transition-colors text-[11px] font-medium whitespace-nowrap ${
              webSearch
                ? 'bg-cyan-500/18 border-cyan-400/45 text-white'
                : 'bg-[#0b1324] border-[#94c8e6]/12 text-[#c8dcf0] hover:border-[#94c8e6]/25'
            }`}
          >
            <span className="inline-flex items-center gap-1">
              <Globe className="w-3.5 h-3.5 text-cyan-300" />
              Web Search
            </span>
            <span className="text-[10px] text-cyan-300">{webSearch ? 'On' : 'Off'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleSelfAsk}
            aria-pressed={selfAskEnabled}
            className={`flex flex-col items-center justify-center gap-0.5 px-2 h-12 rounded-xl border transition-colors text-[11px] font-medium whitespace-nowrap ${
              selfAskEnabled
                ? 'bg-amber-400/14 border-amber-300/35 text-amber-100'
                : 'bg-[#0b1324] border-[#94c8e6]/12 text-[#c8dcf0] hover:border-[#94c8e6]/25'
            }`}
          >
            <span className="inline-flex items-center gap-1">
              <HelpCircle className="w-3.5 h-3.5 text-amber-300" />
              Self-Ask
            </span>
            <span className="text-[10px] text-amber-200">{selfAskEnabled ? 'On' : 'Off'}</span>
          </button>
        </div>

        {/* Live Voice & Khud Sawal */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onToggleLiveMode}
            aria-pressed={isLiveMode}
            className={`w-full h-10 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
              isLiveMode
                ? 'border-emerald-400/55 bg-emerald-400/20 text-emerald-100 hover:bg-emerald-400/28'
                : 'border-[#94c8e6]/16 bg-white/[0.03] hover:bg-white/[0.07] text-[#dcebfb]'
            }`}
          >
            <Radio className={`w-3.5 h-3.5 ${isLiveMode ? 'text-emerald-300' : 'text-cyan-300'}`} />
            {isLiveMode ? 'Live: ON' : 'Live Voice'}
          </button>

          <button
            type="button"
            onClick={onTriggerSelfAsk}
            disabled={isReflecting || isStreaming}
            className="w-full h-10 rounded-xl border border-[#94c8e6]/16 bg-white/[0.03] hover:bg-white/[0.07] disabled:opacity-50 text-xs font-medium text-[#dcebfb] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <HelpCircle className="w-3.5 h-3.5 text-amber-300" />
            {isReflecting ? 'Reflecting…' : 'Khud Sawal'}
          </button>
        </div>
      </section>

      {/* Right Column: Dual Mode Studio (Chat Top-3 / Direct Live) */}
      <section className="flex flex-col rounded-2xl border border-[#94c8e6]/15 bg-[#0b1221]/82 overflow-hidden min-h-[450px] lg:h-[calc(100vh-128px)] lg:max-h-[780px]">
        {/* Header with Dual Mode Switch (Chat | Live) & Top-3 Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 border-b border-[#94c8e6]/10 shrink-0">
          <div className="flex items-center gap-2.5">
            <div
              className="inline-flex p-0.5 rounded-lg bg-[#050b16] border border-[#94c8e6]/16"
              role="tablist"
              aria-label="Interaction mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={studioMode === 'chat'}
                onClick={() => onSelectStudioMode('chat')}
                className={`px-3 h-8 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  studioMode === 'chat'
                    ? 'bg-cyan-400 text-[#031018]'
                    : 'text-[#8ba5c2] hover:text-white'
                }`}
              >
                Chat
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={studioMode === 'live'}
                onClick={() => onSelectStudioMode('live')}
                className={`px-3 h-8 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  studioMode === 'live'
                    ? 'bg-emerald-400 text-[#031018]'
                    : 'text-[#8ba5c2] hover:text-white'
                }`}
              >
                Live
              </button>
            </div>

            {studioMode === 'chat' && (
              <div className="inline-flex p-0.5 rounded-lg bg-white/[0.03] border border-[#94c8e6]/12">
                <button
                  type="button"
                  onClick={() => setFeedScope('top3')}
                  className={`px-2.5 h-7 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                    feedScope === 'top3'
                      ? 'bg-cyan-400/20 text-white'
                      : 'text-[#8ba5c2] hover:text-white'
                  }`}
                >
                  Top 3
                </button>
                <button
                  type="button"
                  onClick={() => setFeedScope('all')}
                  className={`px-2.5 h-7 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                    feedScope === 'all'
                      ? 'bg-cyan-400/20 text-white'
                      : 'text-[#8ba5c2] hover:text-white'
                  }`}
                >
                  All ({turns.length})
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setVoiceDrawerOpen((v) => !v)}
              aria-expanded={voiceDrawerOpen}
              className={`inline-flex items-center gap-1.5 px-3 h-8 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                voiceDrawerOpen
                  ? 'border-cyan-400/50 bg-cyan-400/18 text-white'
                  : 'border-[#94c8e6]/16 bg-white/[0.03] text-[#cde2f7] hover:text-white hover:border-cyan-400/35'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Voice
            </button>
            {speakingMessageId && (
              <button
                type="button"
                onClick={onStopSpeaking}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-cyan-400/30 bg-cyan-400/12 text-xs font-medium text-cyan-200 hover:bg-cyan-400/20 transition-colors whitespace-nowrap"
              >
                <Square className="w-3 h-3 fill-current" />
                Stop audio
              </button>
            )}
            <button
              type="button"
              onClick={onClearChat}
              disabled={messages.length <= 1 || isStreaming}
              title="Clear conversation"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-[#8ba5c2] hover:text-white hover:bg-white/[0.06] disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          </div>
        </div>

        {/* Voice Engine & Emotion Tone Drawer (Quota -> Free Auto Fallback) */}
        {voiceDrawerOpen && (
          <div className="px-4 py-3 border-b border-[#94c8e6]/12 bg-[#071020]/90 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-cyan-300">
                Voice Engine (Quota -&gt; Free Fallback)
              </p>
              <span className="text-[11px] text-emerald-300 truncate">{voiceEngineLabel}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="text-[11px] text-[#8ba5c2]">Engine mode</span>
                <select
                  value={voiceEngine}
                  onChange={(e) =>
                    onChangeVoiceConfig({ voiceEngine: e.target.value as VoiceEngine })
                  }
                  className="w-full h-9 px-2.5 rounded-lg bg-[#040a15] border border-[#94c8e6]/20 text-xs text-[#eef6ff] focus:outline-none focus:border-cyan-400/60"
                >
                  <option value="server_ai">Gemini Live Audio (Auto Free Fallback)</option>
                  <option value="free_soft">Free Soft Browser Voice (No Quota)</option>
                  <option value="custom_free">Custom Free TTS Webhook URL</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] text-[#8ba5c2]">Emotion tone</span>
                <select
                  value={emotionTone}
                  onChange={(e) =>
                    onChangeVoiceConfig({ emotionTone: e.target.value as EmotionTone })
                  }
                  className="w-full h-9 px-2.5 rounded-lg bg-[#040a15] border border-[#94c8e6]/20 text-xs text-[#eef6ff] focus:outline-none focus:border-cyan-400/60"
                >
                  <option value="warm">Warm Human</option>
                  <option value="empathy">Soft Empathy</option>
                  <option value="calm">Calm Breath</option>
                </select>
              </label>
            </div>
            {voiceEngine === 'custom_free' && (
              <label className="block space-y-1">
                <span className="text-[11px] text-[#8ba5c2]">
                  Optional free TTS endpoint (?text= appended)
                </span>
                <input
                  type="url"
                  value={customTtsUrl}
                  onChange={(e) => onChangeVoiceConfig({ customTtsUrl: e.target.value })}
                  placeholder="https://your-tts-endpoint.example/speak?text="
                  className="w-full h-9 px-3 rounded-lg bg-[#040a15] border border-[#94c8e6]/20 text-xs text-[#eef6ff] placeholder:text-[#6f88a6] focus:outline-none focus:border-cyan-400/60"
                />
              </label>
            )}
          </div>
        )}

        {/* Silent VAD + Voice ID + Face ID Compact Control Row */}
        <div className="px-4 py-2.5 border-b border-[#94c8e6]/10 bg-[#070e1c]/70 flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleVad}
            aria-pressed={vadEnabled}
            className={`inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg border text-[11px] font-medium transition-colors whitespace-nowrap ${
              vadEnabled
                ? 'border-emerald-400/45 bg-emerald-400/16 text-emerald-100'
                : 'border-[#94c8e6]/16 bg-white/[0.03] text-[#9eb6cf] hover:text-white'
            }`}
          >
            <AudioLines className="w-3.5 h-3.5" />
            Auto-VAD: {vadEnabled ? (vadGateOpen ? 'Active' : 'Silent') : 'Off'}
          </button>

          <button
            type="button"
            onClick={onEnrollVoice}
            className={`inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg border text-[11px] font-medium transition-colors whitespace-nowrap ${
              voiceEnrolled
                ? 'border-cyan-400/35 bg-cyan-400/12 text-cyan-100'
                : 'border-[#94c8e6]/16 bg-white/[0.03] text-[#9eb6cf] hover:text-white'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {voiceEnrolled ? 'Retrain Voice' : 'Train Voice'}
          </button>

          <button
            type="button"
            onClick={onToggleFaceCam}
            className={`inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg border text-[11px] font-medium transition-colors whitespace-nowrap ${
              faceCamActive
                ? 'border-rose-400/40 bg-rose-500/16 text-rose-100'
                : 'border-[#94c8e6]/16 bg-white/[0.03] text-[#9eb6cf] hover:text-white'
            }`}
          >
            {faceCamActive ? <CameraOff className="w-3.5 h-3.5" /> : <Camera className="w-3.5 h-3.5" />}
            {faceCamActive ? 'Cam Off' : 'Face Cam'}
          </button>

          {faceCamActive && (
            <>
              <button
                type="button"
                onClick={onEnrollFace}
                className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg border border-cyan-400/35 bg-cyan-400/14 text-cyan-100 text-[11px] font-medium hover:bg-cyan-400/22 transition-colors whitespace-nowrap"
              >
                <ScanFace className="w-3.5 h-3.5" />
                Save Face
              </button>
              <button
                type="button"
                onClick={onCheckFace}
                className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg border border-violet-400/35 bg-violet-400/14 text-violet-100 text-[11px] font-medium hover:bg-violet-400/22 transition-colors whitespace-nowrap"
              >
                Check Face
              </button>
            </>
          )}

          <span className="ml-auto text-[11px] text-[#7f9ab8] font-mono-num hidden sm:inline">
            {pinnedMemoryCount} pinned
          </span>
        </div>

        {/* Inline Notice or Face Cam Preview */}
        {(faceCamActive || idNotice) && (
          <div className="px-4 pt-3 space-y-2 shrink-0">
            {faceCamActive && (
              <div className="rounded-xl overflow-hidden border border-cyan-400/25 bg-black max-w-[260px]">
                <video
                  ref={faceCamRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-[140px] object-cover"
                />
              </div>
            )}
            {idNotice && (
              <p className="text-xs text-cyan-200">{idNotice}</p>
            )}
          </div>
        )}

        {/* Dual Mode Body */}
        {studioMode === 'live' ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-5 overflow-y-auto holo-scroll">
            <div className="max-w-md space-y-2">
              <p className="font-display font-semibold text-xl text-white">
                {liveStatus === 'connecting'
                  ? 'Connecting Direct Audio…'
                  : liveStatus === 'speaking'
                    ? 'Life line Ai is Speaking…'
                    : liveStatus === 'listening'
                      ? liveMicMuted
                        ? 'Microphone Muted'
                        : 'Listening Directly to Your Voice…'
                      : 'Direct Native Audio Live'}
              </p>
              <p className="text-sm text-[#9ab3cd] leading-relaxed">
                {liveFallbackActive
                  ? `Free Soft Voice fallback active (${voiceEngineLabel}). Har turn ke baad khud listen hoga — bina auto-beep spam ke.`
                  : liveActive
                    ? 'Aapki awaaz seedha Gemini Live tak ja rahi hai aur jawab seedha awaaz mein wapas aa raha hai.'
                    : 'Start Live Voice to talk directly voice-to-voice in real time — with automatic Free Soft Voice fallback if quota runs out.'}
              </p>
            </div>

            {liveActive && (
              <div className="w-full max-w-xs h-2 rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-75 ${
                    liveStatus === 'speaking' ? 'bg-cyan-400' : 'bg-emerald-400'
                  }`}
                  style={{ width: `${Math.max(liveStatus === 'speaking' ? 65 : 6, Math.round(liveLevel * 100))}%` }}
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onToggleLiveMode}
                className={`inline-flex items-center gap-2 px-6 h-12 rounded-xl border text-sm font-semibold transition-colors whitespace-nowrap ${
                  liveActive
                    ? 'bg-rose-500/22 border-rose-400/55 text-rose-100 hover:bg-rose-500/32'
                    : 'bg-emerald-400 text-[#031018] border-emerald-300 hover:bg-emerald-300'
                }`}
              >
                {liveStatus === 'connecting' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : liveActive ? (
                  <PhoneOff className="w-4 h-4" />
                ) : (
                  <Radio className="w-4 h-4" />
                )}
                {liveStatus === 'connecting'
                  ? 'Connecting…'
                  : liveActive
                    ? 'End Live Voice'
                    : 'Start Live Voice'}
              </button>

              {liveActive && (
                <button
                  type="button"
                  onClick={onToggleLiveMicMute}
                  className={`inline-flex items-center gap-2 px-5 h-12 rounded-xl border text-sm font-semibold transition-colors whitespace-nowrap ${
                    liveMicMuted
                      ? 'bg-amber-400/20 border-amber-300/50 text-amber-100'
                      : 'bg-white/[0.06] text-[#eef6ff] border-[#94c8e6]/25 hover:bg-white/[0.1]'
                  }`}
                >
                  {liveMicMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  {liveMicMuted ? 'Unmute Mic' : 'Mute Mic'}
                </button>
              )}
            </div>

            {(liveUserTranscript || liveAiTranscript || liveHeardText) && (
              <div className="w-full max-w-lg space-y-2.5 text-left">
                {liveUserTranscript && (
                  <div className="rounded-xl border border-violet-400/25 bg-[#21193b]/70 px-4 py-3">
                    <p className="text-[11px] font-medium text-violet-300 mb-1">You (live audio)</p>
                    <p className="text-sm text-[#f3efff] leading-relaxed">{liveUserTranscript}</p>
                  </div>
                )}
                {liveAiTranscript && (
                  <div className="rounded-xl border border-cyan-400/25 bg-[#0e1b30]/85 px-4 py-3">
                    <p className="text-[11px] font-medium text-cyan-300 mb-1">Life line Ai</p>
                    <p className="text-sm text-[#e8f4ff] leading-relaxed">{liveAiTranscript}</p>
                  </div>
                )}
                {!liveUserTranscript && !liveAiTranscript && liveHeardText && (
                  <p className="text-xs text-[#9ab3cd] text-center">{liveHeardText}</p>
                )}
              </div>
            )}

            {!liveAiTranscript && turns[0]?.assistant?.text && (
              <div className="w-full max-w-lg rounded-2xl border border-cyan-400/20 bg-[#0e1b30]/75 p-4 text-left">
                <p className="text-[11px] font-medium text-cyan-300 mb-1.5">Latest reply</p>
                <FormattedMessage text={turns[0].assistant.text} />
              </div>
            )}

            {voiceError && <p className="text-xs text-amber-300 max-w-md">{voiceError}</p>}
          </div>
        ) : (
          <>
            {/* TOP Input Composer (Chat Mode) */}
            <form
              onSubmit={handleSubmit}
              className="p-3 border-b border-[#94c8e6]/12 bg-[#070d19]/90 flex items-center gap-2 shrink-0"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Yahan likhein ya mic se bolein…"
                aria-label="Message input"
                className="flex-1 min-w-0 h-11 px-4 rounded-xl bg-[#0e1729] border border-[#94c8e6]/18 text-sm text-[#eef6ff] placeholder:text-[#6f88a6] focus:outline-none focus:border-cyan-400/60 transition-colors"
              />
              <button
                type="button"
                onClick={onToggleVoice}
                disabled={isStreaming && !isRecordingVoiceMsg}
                title={isRecordingVoiceMsg || isListening ? 'Stop and send voice message' : 'Record voice message'}
                aria-label={isRecordingVoiceMsg || isListening ? 'Stop and send voice message' : 'Record voice message'}
                className={`w-11 h-11 shrink-0 rounded-xl border flex items-center justify-center transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  isRecordingVoiceMsg
                    ? 'bg-rose-500/24 border-rose-400/65 text-rose-100'
                    : isListening || vadGateOpen
                      ? 'bg-emerald-500/22 border-emerald-400/60 text-emerald-200'
                      : 'bg-[#0e1729] border-[#94c8e6]/22 text-cyan-300 hover:bg-cyan-400/12 hover:border-cyan-400/45'
                }`}
              >
                {isRecordingVoiceMsg || isListening ? (
                  <Square className="w-4 h-4 fill-current" />
                ) : (
                  <Mic className="w-[18px] h-[18px]" />
                )}
              </button>
              <button
                type="submit"
                disabled={!input.trim() || isStreaming}
                title="Send message"
                aria-label="Send message"
                className="w-11 h-11 shrink-0 rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:bg-cyan-400/30 disabled:text-[#04101a]/70 text-[#031018] flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
              >
                <Send className="w-[18px] h-[18px]" />
              </button>
            </form>

            {(isListening || isRecordingVoiceMsg || voiceError || vadGateOpen) && (
              <div className="px-4 pt-2.5 shrink-0">
                {isRecordingVoiceMsg ? (
                  <p className="text-xs text-emerald-300">
                    Recording voice message… tap Stop to send directly.
                  </p>
                ) : isListening || vadGateOpen ? (
                  <p className="text-xs text-emerald-300 truncate">
                    {interimTranscript || 'Listening… speak now'}
                  </p>
                ) : (
                  <p className="text-xs text-amber-300">{voiceError}</p>
                )}
              </div>
            )}

            {messages.length <= 1 && (
              <div className="px-4 pt-2.5 flex gap-2 overflow-x-auto holo-scroll shrink-0">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => onSendMessage(prompt)}
                    disabled={isStreaming}
                    className="shrink-0 px-3 py-2 rounded-xl border border-[#94c8e6]/15 bg-white/[0.03] hover:bg-white/[0.07] text-xs text-[#cfe2f5] whitespace-nowrap transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}

            {/* Top-3 Newest First Turn Cards (Zero Reverse-Scroll Bug) */}
            <div ref={feedScrollRef} className="flex-1 overflow-y-auto holo-scroll p-4 space-y-3">
              {visibleTurns.map((turn, idx) => {
                const isLatest = idx === 0;
                const assistantMsg = turn.assistant;
                const innerMsg = turn.inner;
                const thoughtOpen = assistantMsg ? Boolean(expandedThoughts[assistantMsg.id]) : false;

                return (
                  <article
                    key={turn.id}
                    className={`rounded-2xl border p-4 space-y-3 transition-colors ${
                      isLatest
                        ? 'border-cyan-400/40 bg-[#0d192e]/90'
                        : 'border-[#94c8e6]/14 bg-[#091222]/78'
                    }`}
                  >
                    {turn.user && (
                      <div className="flex flex-col items-end">
                        <div className="max-w-[92%] rounded-xl px-3.5 py-2.5 bg-[#21193b] border border-violet-400/28 text-[#f3efff] text-sm leading-relaxed break-words">
                          {turn.user.text}
                        </div>
                        {turn.user.sourceTag && (
                          <span className="mt-1 text-[10.5px] text-[#8ba5c2]">
                            {turn.user.sourceTag}
                          </span>
                        )}
                      </div>
                    )}

                    {innerMsg && (
                      <div className="rounded-xl px-3.5 py-2.5 bg-amber-400/10 border border-amber-300/26 text-amber-50">
                        <p className="text-[11px] font-medium text-amber-200/90 mb-1">
                          Inner thought · Khud Sawal
                        </p>
                        <FormattedMessage text={innerMsg.text} />
                        {renderMessageActions(innerMsg)}
                      </div>
                    )}

                    {assistantMsg && (
                      <div
                        className={`rounded-xl px-3.5 py-2.5 ${
                          assistantMsg.error
                            ? 'bg-rose-500/12 border border-rose-400/30 text-rose-100'
                            : 'bg-[#0e1e36] border border-cyan-400/16 text-[#e8f4ff]'
                        }`}
                      >
                        {assistantMsg.thought && (
                          <div className="mb-2">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedThoughts((prev) => ({
                                  ...prev,
                                  [assistantMsg.id]: !prev[assistantMsg.id],
                                }))
                              }
                              className="inline-flex items-center gap-1 text-[11.5px] font-medium text-violet-300 hover:text-violet-200"
                            >
                              <Brain className="w-3 h-3" />
                              Reasoning
                              {thoughtOpen ? (
                                <ChevronUp className="w-3 h-3" />
                              ) : (
                                <ChevronDown className="w-3 h-3" />
                              )}
                            </button>
                            {thoughtOpen && (
                              <p className="mt-1.5 text-xs leading-relaxed text-[#a8bdd6] whitespace-pre-wrap">
                                {assistantMsg.thought}
                              </p>
                            )}
                          </div>
                        )}

                        {assistantMsg.text ? (
                          <FormattedMessage text={assistantMsg.text} />
                        ) : isStreaming ? (
                          <p className="text-sm text-cyan-200/80">
                            {thinkDeeper ? 'Thinking deeply…' : webSearch ? 'Searching & composing…' : 'Composing reply…'}
                          </p>
                        ) : null}

                        {assistantMsg.sources && assistantMsg.sources.length > 0 && (
                          <div className="mt-2.5 pt-2 border-t border-cyan-400/12 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                            <span className="text-[10.5px] font-medium text-[#7f9ab8]">Sources:</span>
                            {assistantMsg.sources.map((src) => {
                              let label = src.title?.trim() || '';
                              if (!label) {
                                try {
                                  label = new URL(src.url).hostname.replace(/^www\./, '');
                                } catch {
                                  label = 'Source';
                                }
                              }
                              return (
                                <a
                                  key={src.url}
                                  href={src.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] text-cyan-300 hover:text-cyan-200 underline underline-offset-2 decoration-cyan-400/35"
                                >
                                  <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                  <span className="max-w-[180px] truncate">{label}</span>
                                </a>
                              );
                            })}
                          </div>
                        )}

                        {renderMessageActions(assistantMsg)}
                      </div>
                    )}
                  </article>
                );
              })}

              {feedScope === 'top3' && turns.length > 3 && (
                <button
                  type="button"
                  onClick={() => setFeedScope('all')}
                  className="w-full py-2.5 rounded-xl border border-dashed border-[#94c8e6]/18 text-xs text-[#8ba5c2] hover:text-white hover:border-cyan-400/35 transition-colors"
                >
                  Show earlier turns ({turns.length - 3} more)
                </button>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
