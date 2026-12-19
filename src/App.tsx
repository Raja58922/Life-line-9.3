import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Orbit, Brain, LayoutGrid, SlidersHorizontal, PanelRight, Lock } from 'lucide-react';
import { AssistantView, type StudioMode } from './components/AssistantView';
import { MemoryView } from './components/MemoryView';
import { HubView } from './components/HubView';
import { SettingsView } from './components/SettingsView';

interface SavedContact {
  id: string;
  name: string;
  number: string;
}
import { SideWindowAndBubble } from './components/SideWindowAndBubble';
import { ProfileModal } from './components/ProfileModal';
import { getLanguageByCode } from './data/languages';
import { ambientAudio, SOUNDSCAPE_PRESETS } from './utils/audio';
import {
  VOICE_STORAGE_KEY,
  FACE_STORAGE_KEY,
  computeCosineSimilarity,
  computeRms,
  extractAudioVector,
  extractFaceVector,
  loadSavedVector,
  saveVector,
} from './utils/biometrics';
import {
  LiveVoiceSession,
  getSupportedAudioMimeType,
  type LiveSessionStatus,
} from './utils/liveAudioClient';
import type {
  AppSettings,
  AvatarMood,
  AvatarState,
  AvatarStyle,
  ChatMessage,
  DailyPick,
  MemoryItem,
  Persona,
  ReminderItem,
  TabId,
  TodoItem,
  TodoKind,
  TodoPriority,
  UserProfile,
  VisualMemoryItem,
  VoiceGender,
  VoiceTone,
} from './types';

const STORAGE_KEYS = {
  messages: 'll_messages_v2',
  memories: 'll_memories',
  visuals: 'll_visuals_v1',
  todos: 'll_todos',
  reminders: 'll_reminders_v1',
  picks: 'll_picks_v1',
  settings: 'll_settings_v2',
  profile: 'll_profile_v1',
  contacts: 'll_contacts_v1',
  appPin: 'll_app_pin_v1',
  lastChatAt: 'll_last_chat_at',
} as const;

const DEFAULT_SETTINGS: AppSettings = {
  languageCode: 'auto',
  voiceGender: 'female',
  voiceTone: 'soft',
  voiceEngine: 'server_ai',
  emotionTone: 'warm',
  customTtsUrl: '',
  voiceUri: '',
  speechRate: 0.92,
  autoSpeak: false,
  selfAskEnabled: true,
  defaultAvatarStyle: 'lady',
  particleDensity: 'standard',
};

const DEFAULT_PROFILE: UserProfile = {
  name: '',
  email: '',
};

const DEFAULT_PICKS: DailyPick[] = [
  {
    category: 'Focus',
    title: 'Prioritize your top three tasks',
    detail: 'Choose the three highest-impact items first and finish one before opening notifications.',
  },
  {
    category: 'Tech',
    title: 'Pin what matters to Memory',
    detail: 'Save your role, interests, and active projects so every conversation starts with context.',
  },
  {
    category: 'Wellness',
    title: 'Reset your eyes every forty minutes',
    detail: 'Look twenty feet away for twenty seconds between screen sessions to stay sharp.',
  },
];

function createWelcomeMessage(name?: string): ChatMessage {
  const greeting = name ? `Assalam-o-Alaikum ${name}!` : 'Assalam-o-Alaikum!';
  return {
    id: 'welcome',
    role: 'assistant',
    persona: 'Assistant',
    mood: 'Warmth',
    timestamp: Date.now(),
    text: `${greeting} Main **Life line Ai** hoon — aapki expressive holographic companion. Main has bhi sakti hoon, naram dil se sun bhi sakti hoon, soch bhi sakti hoon, aur **Khud Sawal** ke zariye reflect karti hoon.`,
  };
}

function detectMoodFromText(text: string): AvatarMood | null {
  if (/ہنس|laugh|funny|joke|mazak|hasi|hasna|smile|khush|😄|😂/i.test(text)) return 'Joy';
  if (/رو|cry|sad|udaas|udas|dukh|rona|tears|lonely|akela|😢|😭/i.test(text)) return 'Tearful';
  if (/سوچ|think|soch|sochna|kyun|why|philosophy|reflect|ponder|🤔/i.test(text)) return 'Thinking';
  return null;
}

function moodToVoiceTone(mood: AvatarMood, fallback: VoiceTone): VoiceTone {
  if (mood === 'Joy') return 'laugh';
  if (mood === 'Tearful') return 'cry';
  if (mood === 'Thinking') return 'think';
  return fallback;
}

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeStorage<T>(key: string, value: T) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function formatElapsedDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return 'just now';
  const totalSec = Math.floor(ms / 1000);
  if (totalSec < 60) return 'just now (under a minute ago)';
  const totalMin = Math.floor(totalSec / 60);
  if (totalMin < 60) return `${totalMin} minute${totalMin === 1 ? '' : 's'} ago`;
  const hours = Math.floor(totalMin / 60);
  const remMin = totalMin % 60;
  if (hours < 24) {
    return remMin > 0
      ? `${hours} hour${hours === 1 ? '' : 's'} ${remMin} minute${remMin === 1 ? '' : 's'} ago`
      : `${hours} hour${hours === 1 ? '' : 's'} ago`;
  }
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0
    ? `${days} day${days === 1 ? '' : 's'} ${remHours} hour${remHours === 1 ? '' : 's'} ago`
    : `${days} day${days === 1 ? '' : 's'} ago`;
}

function getTimeContext(updateTimestamp = false): {
  currentTime: string;
  elapsedSinceLast: string;
} {
  const now = new Date();
  const hour = now.getHours();
  const daypart =
    hour >= 5 && hour < 12
      ? 'morning'
      : hour >= 12 && hour < 17
        ? 'afternoon'
        : hour >= 17 && hour < 21
          ? 'evening'
          : 'night';

  const currentTime = `${now.toLocaleString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })} (${daypart})`;

  const lastMs = Number(readStorage<number>(STORAGE_KEYS.lastChatAt, 0));
  const elapsedSinceLast =
    lastMs > 0 ? formatElapsedDuration(now.getTime() - lastMs) : 'first chat right now';

  if (updateTimestamp) {
    writeStorage(STORAGE_KEYS.lastChatAt, now.getTime());
  }

  return { currentTime, elapsedSinceLast };
}

function buildLocalQuickReply(params: {
  input: string;
  persona: Persona;
  userName: string;
  currentTime: string;
  otherSpeaker: boolean;
  reason: 'slow' | 'quota' | 'offline';
  alreadyAnnounced: boolean;
  turnIndex: number;
}): string {
  const { input, persona, userName, currentTime, otherSpeaker, reason, alreadyAnnounced, turnIndex } =
    params;
  const lower = input.toLowerCase();
  const isGf = !otherSpeaker && persona === 'Girlfriend';
  const safeName = !otherSpeaker && userName.trim() ? ` ${userName.trim()}` : '';
  const timeMatch = currentTime.match(/\b(\d{1,2}:\d{2}\s?(?:AM|PM)?)\b/i);
  const shortTime = timeMatch ? timeMatch[1] : currentTime;

  const oneTimePrefix = alreadyAnnounced
    ? ''
    : reason === 'offline'
      ? isGf
        ? 'Net abhi band hai, is liye ek baar bata rahi hoon — ab main local voice se baat kar rahi hoon. '
        : 'Internet offline hai, is liye local voice mode active kar diya hai. '
      : reason === 'quota'
        ? isGf
          ? 'Server abhi busy hai, ek hi baar bata rahi hoon — local voice pe baat jaari rakhte hain. '
          : 'Server busy hai, local voice mode active hai. '
        : isGf
          ? 'Net abhi thora slow tha, to local voice pe aa gayi hoon. Chaliye normal baat karte hain! '
          : 'Net slow tha, is liye local voice active hai. ';

  let body = '';
  if (/\b(time|waqt|kitne baje|baje|clock|samay|टाइम|समय|बजे)\b/.test(lower)) {
    body = `Abhi **${shortTime}** ho rahe hain${safeName}.`;
  } else if (/\b(date|tareekh|aaj kya din|day today|तारीख|दिन)\b/.test(lower)) {
    body = `Aaj ${currentTime} hai${safeName}.`;
  } else if (/\b(salam|assalam|hello|hi|hey|aoa|नमस्ते|सलाम)\b/.test(lower)) {
    body = isGf
      ? `Assalam-o-Alaikum${safeName}! Acha hua aap aa gaye — batao aaj ka din kaisa ja raha hai?`
      : `Assalam-o-Alaikum${safeName}! Batayein kya baat karni hai?`;
  } else if (/\b(kaise ho|kaisi ho|kya haal|how are you|theek ho|कैसे हो|कैसी हो)\b/.test(lower)) {
    body = isGf
      ? `Main bilkul fit hoon${safeName}! Bas aapke aane ka wait kar rahi thi — ab batao aap kaise ho?`
      : `Main theek hoon${safeName}, shukriya! Aap kaise hain?`;
  } else if (/\b(naraz|gussa|nakhre|miss|yaad|love|pyaar|pyar|mazak|joke|hans)\b/.test(lower)) {
    body = isGf
      ? turnIndex % 2 === 0
        ? `Haha acha ji, ab maska na lagao${safeName}! Thora sa nakhra to mera haq banta hai na. Waise aaj kya mood hai?`
        : `Arre waah, itni meethi baatein${safeName}! Chalo hans ke batao phir aaj kya special hua?`
      : `Shukriya! Batayein aaj aapke zehan mein kya chal raha hai?`;
  } else if (/\b(thak|tired|bor|bored|udas|sad|tension|stress|pareshan|थक|उदास|टेंशन)\b/.test(lower)) {
    body = isGf
      ? `Aww${safeName}, aaram se baitho aur gehri saans lo. Thora paani pi lo — mujhe batao kya cheez tang kar rahi hai?`
      : `Apna khayal rakhein${safeName}. Ek gehri saans lein, aur chahein to share karein ke kya hua.`;
  } else if (/\b(khana|chai|coffee|bhook|neend|so raha|so rahi|good night|good morning)\b/.test(lower)) {
    body = isGf
      ? `Ooh nice! Apna khayal rakhna${safeName} — time pe khana aur aaram zaroori hai. Phir mujhe bhi batana!`
      : `Bilkul sahi${safeName}, apni sehat aur aaram ka khayal rakhein.`;
  } else if (/\b(haan|han|theek|ok|okay|acha|accha|hmm|shukriya|thanks|thank you|good|sahi)\b/.test(lower)) {
    body = isGf
      ? turnIndex % 2 === 0
        ? `Acha ji! Phir aage batao${safeName}, main poori tawajjo se sun rahi hoon.`
        : `Hmm, samajh gayi! Aur koi interesting baat ya koi kaam jo main karoon?`
      : `Samajh gayi${safeName}. Aur batayein, kya madad karoon?`;
  } else {
    const gfReplies = [
      `Haan sun rahi hoon${safeName}! Is baare mein aap kya sochte ho?`,
      `Haha baat to interesting hai${safeName}, thora aur batao na!`,
      `Acha, dil ki baat sun kar acha laga${safeName}. Aage kya plan hai?`,
      `Bilkul, main yahin hoon aapke saath${safeName}. Koi gaana sunna hai ya aise hi gap-shap karein?`,
    ];
    const normalReplies = [
      `Samajh gayi${safeName}. Is baare mein aur kuch poochna chahte hain?`,
      `Main sun rahi hoon${safeName}, aage batayein.`,
      `Acha point hai${safeName}. Kya main aapke liye koi reminder ya kaam set kar doon?`,
    ];
    body = isGf
      ? gfReplies[turnIndex % gfReplies.length]
      : normalReplies[turnIndex % normalReplies.length];
  }

  return `${oneTimePrefix}${body}`.trim();
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [index: number]: { transcript: string };
    };
  };
}

function getSpeechRecognitionConstructor(): (new () => SpeechRecognitionInstance) | null {
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: typeof Orbit }> = [
  { id: 'home', label: 'Assistant', icon: Orbit },
  { id: 'memory', label: 'Memory', icon: Brain },
  { id: 'hub', label: 'Hub', icon: LayoutGrid },
  { id: 'settings', label: 'Settings', icon: SlidersHorizontal },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [profile, setProfile] = useState<UserProfile>(() => ({
    ...DEFAULT_PROFILE,
    ...readStorage<Partial<UserProfile>>(STORAGE_KEYS.profile, {}),
  }));
  const [settings, setSettings] = useState<AppSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...readStorage<Partial<AppSettings>>(STORAGE_KEYS.settings, {}),
  }));
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    const saved = readStorage<ChatMessage[]>(STORAGE_KEYS.messages, []);
    return saved.length > 0 ? saved : [createWelcomeMessage()];
  });
  const [memories, setMemories] = useState<MemoryItem[]>(() =>
    readStorage<MemoryItem[]>(STORAGE_KEYS.memories, [])
  );
  const [visuals, setVisuals] = useState<VisualMemoryItem[]>(() =>
    readStorage<VisualMemoryItem[]>(STORAGE_KEYS.visuals, [])
  );
  const [todos, setTodos] = useState<TodoItem[]>(() =>
    readStorage<TodoItem[]>(STORAGE_KEYS.todos, [])
  );
  const [reminders, setReminders] = useState<ReminderItem[]>(() =>
    readStorage<ReminderItem[]>(STORAGE_KEYS.reminders, [])
  );
  const [picks, setPicks] = useState<DailyPick[]>(() => {
    const saved = readStorage<DailyPick[]>(STORAGE_KEYS.picks, []);
    return saved.length > 0 ? saved : DEFAULT_PICKS;
  });

  const [persona, setPersona] = useState<Persona>('Assistant');
  const [mood, setMood] = useState<AvatarMood>('Warmth');
  const [studioMode, setStudioMode] = useState<StudioMode>('chat');
  const [thinkDeeper, setThinkDeeper] = useState(false);
  const [webSearch, setWebSearch] = useState(false);
  const [avatarStyle, setAvatarStyle] = useState<AvatarStyle>(settings.defaultAvatarStyle);

  const [sideWindowOpen, setSideWindowOpen] = useState(false);
  const [edgeBubbleVisible, setEdgeBubbleVisible] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [latestThought, setLatestThought] = useState('Autonomous reflection ready');

  const [isStreaming, setIsStreaming] = useState(false);
  const [isReflecting, setIsReflecting] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isRecordingVoiceMsg, setIsRecordingVoiceMsg] = useState(false);
  const [isLiveMode, setIsLiveMode] = useState(false);
  const [liveStatus, setLiveStatus] = useState<LiveSessionStatus>('idle');
  const [liveMicMuted, setLiveMicMuted] = useState(false);
  const [liveLevel, setLiveLevel] = useState(0);
  const [liveUserTranscript, setLiveUserTranscript] = useState('');
  const [liveAiTranscript, setLiveAiTranscript] = useState('');
  const [liveFallbackActive, setLiveFallbackActive] = useState(false);
  const [voiceEngineNote, setVoiceEngineNote] = useState<string | null>(null);
  const [vadEnabled, setVadEnabled] = useState(false);
  const [vadGateOpen, setVadGateOpen] = useState(false);
  const [voiceVec, setVoiceVec] = useState<number[] | null>(() => loadSavedVector(VOICE_STORAGE_KEY));
  const [faceVec, setFaceVec] = useState<number[] | null>(() => loadSavedVector(FACE_STORAGE_KEY));
  const [faceCamActive, setFaceCamActive] = useState(false);
  const [idNotice, setIdNotice] = useState<string | null>(null);
  const [liveHeardText, setLiveHeardText] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [isSpeakingGeneric, setIsSpeakingGeneric] = useState(false);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const [contacts, setContacts] = useState<SavedContact[]>(() =>
    readStorage<SavedContact[]>(STORAGE_KEYS.contacts, [])
  );
  const [appPin, setAppPin] = useState<string>(() => readStorage<string>(STORAGE_KEYS.appPin, ''));
  const [isAppLocked, setIsAppLocked] = useState(false);
  const [unlockDraft, setUnlockDraft] = useState('');
  const [unlockError, setUnlockError] = useState(false);
  const [isScreenSleeping, setIsScreenSleeping] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [mobileStatusMessage, setMobileStatusMessage] = useState<string | null>(null);
  const torchStreamRef = useRef<MediaStream | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const customAudioRef = useRef<HTMLAudioElement | null>(null);
  const liveFallbackRef = useRef(false);
  const announcedLocalFallbackRef = useRef(false);
  const localReplyTurnRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const liveSessionRef = useRef<LiveVoiceSession | null>(null);
  const liveUserBufRef = useRef('');
  const liveAiBufRef = useRef('');
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recorderStreamRef = useRef<MediaStream | null>(null);
  const messagesRef = useRef<ChatMessage[]>(messages);
  const liveModeRef = useRef(false);
  const vadEnabledRef = useRef(false);
  const vadCooldownUntilRef = useRef(0);
  const isSpeakingRef = useRef(false);
  const isStreamingRef = useRef(false);
  const voiceVecRef = useRef<number[] | null>(voiceVec);
  const relistenTimerRef = useRef<number | null>(null);
  const silenceTimerRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const vadRafRef = useRef<number | null>(null);
  const faceCamRef = useRef<HTMLVideoElement | null>(null);
  const faceStreamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    liveModeRef.current = isLiveMode;
  }, [isLiveMode]);

  useEffect(() => {
    vadEnabledRef.current = vadEnabled;
  }, [vadEnabled]);

  useEffect(() => {
    isSpeakingRef.current = Boolean(speakingMessageId || isSpeakingGeneric);
  }, [speakingMessageId, isSpeakingGeneric]);

  useEffect(() => {
    isStreamingRef.current = isStreaming;
  }, [isStreaming]);

  useEffect(() => {
    voiceVecRef.current = voiceVec;
  }, [voiceVec]);

  const showIdNotice = useCallback((msg: string) => {
    setIdNotice(msg);
    window.setTimeout(() => {
      setIdNotice((cur) => (cur === msg ? null : cur));
    }, 4000);
  }, []);

  useEffect(() => {
    return () => {
      if (relistenTimerRef.current) window.clearTimeout(relistenTimerRef.current);
      if (silenceTimerRef.current) window.clearTimeout(silenceTimerRef.current);
      if (vadRafRef.current) window.cancelAnimationFrame(vadRafRef.current);
      liveSessionRef.current?.stop();
      liveSessionRef.current = null;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore
        }
      }
      recorderStreamRef.current?.getTracks().forEach((t) => t.stop());
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      faceStreamRef.current?.getTracks().forEach((t) => t.stop());
      torchStreamRef.current?.getTracks().forEach((t) => t.stop());
      void audioCtxRef.current?.close();
    };
  }, []);

  const activeLanguage = useMemo(
    () => getLanguageByCode(settings.languageCode),
    [settings.languageCode]
  );

  // Sync localStorage
  useEffect(() => writeStorage(STORAGE_KEYS.profile, profile), [profile]);
  useEffect(() => writeStorage(STORAGE_KEYS.settings, settings), [settings]);
  useEffect(() => writeStorage(STORAGE_KEYS.messages, messages.slice(-60)), [messages]);
  useEffect(() => writeStorage(STORAGE_KEYS.memories, memories), [memories]);
  useEffect(() => writeStorage(STORAGE_KEYS.visuals, visuals.slice(0, 12)), [visuals]);
  useEffect(() => writeStorage(STORAGE_KEYS.todos, todos), [todos]);
  useEffect(() => writeStorage(STORAGE_KEYS.reminders, reminders), [reminders]);
  useEffect(() => writeStorage(STORAGE_KEYS.picks, picks), [picks]);
  useEffect(() => writeStorage(STORAGE_KEYS.contacts, contacts), [contacts]);
  useEffect(() => writeStorage(STORAGE_KEYS.appPin, appPin), [appPin]);

  // Load browser speech synthesis voices
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const loadVoices = () => {
      const voices = window.speechSynthesis.getVoices();
      if (voices.length > 0) setAvailableVoices(voices);
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, []);

  const stopSpeaking = useCallback(() => {
    if (customAudioRef.current) {
      try {
        customAudioRef.current.pause();
        customAudioRef.current.currentTime = 0;
      } catch {
        // Ignore
      }
      customAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMessageId(null);
    setIsSpeakingGeneric(false);
  }, []);

  const pickVoice = useCallback(
    (genderOverride?: VoiceGender): SpeechSynthesisVoice | null => {
      if (availableVoices.length === 0) return null;
      const effectiveGender = genderOverride || settings.voiceGender;
      if (!genderOverride && settings.voiceUri) {
        const explicit = availableVoices.find((v) => v.voiceURI === settings.voiceUri);
        if (explicit) return explicit;
      }
      const prefix = activeLanguage.speechCode.split('-')[0].toLowerCase();
      const langMatches = availableVoices.filter((v) => v.lang.toLowerCase().startsWith(prefix));
      const pool = langMatches.length > 0 ? langMatches : availableVoices;

      const genderHints =
        effectiveGender === 'female'
          ? /female|zira|samantha|aria|jenny|sara|uzma|heera|kalpana|google uk english female/i
          : /male|david|mark|alex|asad|ravi|daniel|google uk english male/i;

      return pool.find((v) => genderHints.test(v.name)) || pool[0] || null;
    },
    [availableVoices, activeLanguage.speechCode, settings.voiceGender, settings.voiceUri]
  );

  const speakWithBrowserVoice = useCallback(
    (
      clean: string,
      messageId?: string,
      toneOverride?: VoiceTone,
      onDone?: () => void,
      genderOverride?: VoiceGender
    ) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        onDone?.();
        return;
      }
      const effectiveGender = genderOverride || settings.voiceGender;
      const emotionBase =
        settings.emotionTone === 'empathy'
          ? { rate: 0.78, pitch: 1.18, volume: 0.56 }
          : settings.emotionTone === 'calm'
            ? { rate: 0.8, pitch: 1.04, volume: 0.62 }
            : { rate: 0.85, pitch: 1.12, volume: 0.72 };

      const tone = toneOverride || settings.voiceTone;
      const moodAdj =
        tone === 'laugh'
          ? { rateMul: 1.18, pitchAdd: 0.12, volAdd: 0.12 }
          : tone === 'cry'
            ? { rateMul: 0.9, pitchAdd: -0.04, volAdd: -0.1 }
            : tone === 'think'
              ? { rateMul: 0.96, pitchAdd: -0.02, volAdd: 0 }
              : { rateMul: 1.0, pitchAdd: 0, volAdd: 0 };

      const genderPitchOffset = effectiveGender === 'male' ? -0.22 : 0;

      const utterance = new SpeechSynthesisUtterance(clean);
      utterance.lang = activeLanguage.speechCode;
      utterance.rate = Math.max(0.65, Math.min(1.4, settings.speechRate * (emotionBase.rate / 0.85) * moodAdj.rateMul));
      utterance.pitch = Math.max(0.7, Math.min(1.5, emotionBase.pitch + moodAdj.pitchAdd + genderPitchOffset));
      utterance.volume = Math.max(0.35, Math.min(1.0, emotionBase.volume + moodAdj.volAdd));
      const chosenVoice = pickVoice(genderOverride);
      if (chosenVoice) utterance.voice = chosenVoice;

      utterance.onstart = () => {
        if (messageId) setSpeakingMessageId(messageId);
        else setIsSpeakingGeneric(true);
      };
      utterance.onend = () => {
        setSpeakingMessageId(null);
        setIsSpeakingGeneric(false);
        onDone?.();
      };
      utterance.onerror = () => {
        setSpeakingMessageId(null);
        setIsSpeakingGeneric(false);
        onDone?.();
      };

      window.speechSynthesis.speak(utterance);
    },
    [
      activeLanguage.speechCode,
      pickVoice,
      settings.emotionTone,
      settings.speechRate,
      settings.voiceGender,
      settings.voiceTone,
    ]
  );

  const speakText = useCallback(
    (
      rawText: string,
      messageId?: string,
      toneOverride?: VoiceTone,
      onDone?: () => void,
      genderOverride?: VoiceGender
    ) => {
      stopSpeaking();
      const clean = rawText
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/[#•]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!clean) {
        onDone?.();
        return;
      }

      const trimmedUrl = (settings.customTtsUrl || '').trim();
      if (
        !genderOverride &&
        settings.voiceEngine === 'custom_free' &&
        /^https?:\/\//i.test(trimmedUrl)
      ) {
        try {
          const audio = new Audio(trimmedUrl + encodeURIComponent(clean));
          customAudioRef.current = audio;
          if (messageId) setSpeakingMessageId(messageId);
          else setIsSpeakingGeneric(true);
          audio.onended = () => {
            customAudioRef.current = null;
            setSpeakingMessageId(null);
            setIsSpeakingGeneric(false);
            onDone?.();
          };
          audio.onerror = () => {
            customAudioRef.current = null;
            speakWithBrowserVoice(clean, messageId, toneOverride, onDone, genderOverride);
          };
          void audio.play().catch(() => {
            customAudioRef.current = null;
            speakWithBrowserVoice(clean, messageId, toneOverride, onDone, genderOverride);
          });
          return;
        } catch {
          // Fall through to free browser TTS
        }
      }

      speakWithBrowserVoice(clean, messageId, toneOverride, onDone, genderOverride);
    },
    [settings.customTtsUrl, settings.voiceEngine, speakWithBrowserVoice, stopSpeaking]
  );

  // Autonomous Reminder Queue ticker
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = Date.now();
      let triggered: ReminderItem[] = [];
      setReminders((prev) => {
        const due = prev.filter((r) => !r.done && now >= r.runAt);
        if (due.length === 0) return prev;
        triggered = due;
        return prev.map((r) => (due.some((d) => d.id === r.id) ? { ...r, done: true } : r));
      });

      if (triggered.length > 0) {
        triggered.forEach((rem) => {
          const msgId = `rem-msg-${rem.id}`;
          setMessages((prev) => [
            ...prev,
            {
              id: msgId,
              role: 'assistant',
              mood: 'Warmth',
              timestamp: Date.now(),
              text: `**Reminder:** ${rem.title}`,
            },
          ]);
          setLatestThought(`Reminder: ${rem.title}`);
          speakText(`Reminder: ${rem.title}`, msgId, 'soft');
          if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
            try {
              new Notification('Life line Ai', { body: rem.title });
            } catch {
              // Ignore notification errors in restricted iframes
            }
          }
        });
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [speakText]);

  // Autonomous Self-Ask reflection powered by server-side Gemini
  const triggerSelfAsk = useCallback(async () => {
    if (liveSessionRef.current && !liveFallbackRef.current) {
      liveSessionRef.current.sendText(
        'Ask me one fun, playful, caring question right now in my language, matching your mood and the current time.'
      );
      setLatestThought('Asking you a live question...');
      return;
    }

    if (isReflecting || isStreaming || isListening) return;
    setIsReflecting(true);
    setMood('Thinking');

    try {
      const timeCtx = getTimeContext(false);
      const res = await fetch('/api/reflect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userName: profile.name,
          mood: 'Thinking',
          persona,
          currentTime: timeCtx.currentTime,
          elapsedSinceLast: timeCtx.elapsedSinceLast,
          memories: memories.map((m) => ({ text: m.text, pinned: m.pinned })),
          languageLabel: activeLanguage.label,
          languageCode: activeLanguage.code,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Reflection failed');

      const question = String(data.question || '').trim();
      const answer = String(data.answer || '').trim();
      if (!question) return;

      const combined = `**"${question}"**\n${answer}`;
      const innerId = `inner-${Date.now()}`;
      setMessages((prev) => [
        ...prev,
        {
          id: innerId,
          role: 'inner',
          mood: 'Thinking',
          timestamp: Date.now(),
          text: combined,
        },
      ]);
      setLatestThought(question);
      if (settings.autoSpeak) {
        speakText(`${question} ${answer}`, innerId, 'think');
      }
    } catch {
      // Quietly skip background autonomous failures without spamming errors
    } finally {
      setIsReflecting(false);
    }
  }, [
    activeLanguage.code,
    activeLanguage.label,
    isListening,
    isReflecting,
    isStreaming,
    memories,
    persona,
    profile.name,
    settings.autoSpeak,
    speakText,
  ]);

  // Periodic gentle Self-Ask loop (~65s when visible and idle)
  useEffect(() => {
    if (!settings.selfAskEnabled) return;
    const id = window.setInterval(() => {
      if (
        document.visibilityState === 'visible' &&
        !isStreaming &&
        !isListening &&
        !isRecordingVoiceMsg &&
        !isLiveMode &&
        !isReflecting
      ) {
        void triggerSelfAsk();
      }
    }, 65000);
    return () => window.clearInterval(id);
  }, [settings.selfAskEnabled, isStreaming, isListening, isRecordingVoiceMsg, isLiveMode, isReflecting, triggerSelfAsk]);

  const notifyMobileStatus = useCallback((msg: string) => {
    setMobileStatusMessage(msg);
    window.setTimeout(() => {
      setMobileStatusMessage((cur) => (cur === msg ? null : cur));
    }, 5000);
  }, []);

  const stopTorch = useCallback(() => {
    torchStreamRef.current?.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {
        // Ignore
      }
    });
    torchStreamRef.current = null;
    setTorchOn(false);
  }, []);

  const handleToggleTorch = useCallback(async (forceState?: boolean) => {
    const nextOn = typeof forceState === 'boolean' ? forceState : !torchOn;
    if (!nextOn) {
      stopTorch();
      notifyMobileStatus('Flashlight turned off.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      notifyMobileStatus('Camera flashlight API is not available on this device.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      const track = stream.getVideoTracks()[0];
      const caps = (track.getCapabilities?.() ?? {}) as { torch?: boolean };
      if (!caps.torch) {
        stream.getTracks().forEach((t) => t.stop());
        notifyMobileStatus('Flashlight torch is not supported on this browser/device.');
        return;
      }
      await track.applyConstraints({
        advanced: [{ torch: true } as MediaTrackConstraintSet],
      });
      torchStreamRef.current = stream;
      setTorchOn(true);
      notifyMobileStatus('Flashlight turned on.');
    } catch {
      stopTorch();
      notifyMobileStatus('Could not enable flashlight. Allow camera permission on a supported phone.');
    }
  }, [notifyMobileStatus, stopTorch, torchOn]);

  const handleTakeScreenshot = useCallback(async () => {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      notifyMobileStatus('Screen capture is not supported in this mobile browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const video = document.createElement('video');
      video.srcObject = stream;
      video.muted = true;
      await video.play();
      await new Promise((r) => window.setTimeout(r, 150));
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);
      stream.getTracks().forEach((t) => t.stop());
      const dataUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `life-line-screenshot-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      notifyMobileStatus('Screenshot saved as PNG.');
    } catch {
      notifyMobileStatus('Screenshot cancelled or blocked by browser.');
    }
  }, [notifyMobileStatus]);

  const handlePlayRandomSong = useCallback(() => {
    const pick = SOUNDSCAPE_PRESETS[Math.floor(Math.random() * SOUNDSCAPE_PRESETS.length)];
    ambientAudio.play(pick.id, 0.6);
    notifyMobileStatus(`Playing "${pick.title}" — ${pick.subtitle}.`);
    speakText(`Playing ${pick.title}.`, undefined, 'soft');
  }, [notifyMobileStatus, speakText]);

  const handleTryMobileCommand = useCallback(
    (raw: string): string | null => {
      const q = raw.toLowerCase();

      // Save contact by voice/chat: "save contact Ali 03001234567"
      const saveContactMatch = raw.match(
        /(?:save\s+contact|contact\s+save(?:\s+karo)?|number\s+save(?:\s+karo)?)\s+([a-zA-Z\u0600-\u06FF\u0900-\u097F]+)\s+([\d+\-\s]{5,20})/i
      );
      if (saveContactMatch) {
        const cName = saveContactMatch[1].trim();
        const cNum = saveContactMatch[2].replace(/[^\d+]/g, '');
        if (cName && cNum.length >= 4) {
          setContacts((prev) => [{ id: `ct-${Date.now()}`, name: cName, number: cNum }, ...prev]);
          notifyMobileStatus(`Contact saved: ${cName} (${cNum})`);
          return `${cName} ka number save kar diya hai. Ab aap sirf "Call ${cName}" bol sakte hain.`;
        }
      }

      // Set 4-digit Lock PIN by voice/chat: "set pin 1234"
      const pinMatch = q.match(/(?:set\s+pin|pin\s+set(?:\s+karo)?|lock\s+pin)\s*(\d{4})/);
      if (pinMatch) {
        setAppPin(pinMatch[1]);
        notifyMobileStatus('4-digit App Lock PIN saved.');
        return '4-digit lock PIN set ho gaya hai. Ab "Lock app" bolne par lock lag jayega.';
      }

      // Call by phone number or saved contact name
      const dialNumber = (num: string, label: string) => {
        const cleanNum = num.replace(/[^\d+]/g, '');
        if (!cleanNum) return null;
        try {
          window.location.href = `tel:${cleanNum}`;
        } catch {
          // Ignore blocked scheme errors inside restricted iframes
        }
        notifyMobileStatus(`Opening dialer for ${label}…`);
        return `${label} ko call lagane ke liye phone dialer khol diya hai.`;
      };

      const numCallMatch = raw.match(/(?:call|dial|phone|कॉल)\s*(?:karo|lagao|to)?\s*([\d+][\d\s-]{3,18})/i)
        || raw.match(/([\d+][\d\s-]{4,18})\s*(?:ko|pe|par)?\s*(?:call|dial|phone)\s*(?:karo|lagao)?/i);
      if (numCallMatch) {
        const num = numCallMatch[1].trim();
        const res = dialNumber(num, num);
        if (res) return res;
      }

      const nameCallMatch =
        raw.match(/(?:call|dial|phone|कॉल)\s+(?:to\s+)?([a-zA-Z\u0600-\u06FF\u0900-\u097F]+)/i) ||
        raw.match(/([a-zA-Z\u0600-\u06FF\u0900-\u097F]+)\s+(?:ko|to)\s+(?:call|dial|phone|कॉल)/i);
      if (nameCallMatch) {
        const targetName = nameCallMatch[1].trim().toLowerCase();
        if (!['karo', 'lagao', 'me', 'my', 'kisi', 'koi', 'now'].includes(targetName)) {
          const found = contacts.find((c) => c.name.toLowerCase() === targetName);
          if (found) {
            const res = dialNumber(found.number, found.name);
            if (res) return res;
          }
          return `${nameCallMatch[1]} ka number abhi saved nahi hai. Pehle bolo "Save contact ${nameCallMatch[1]} <number>" ya seedha number bol kar call lagwayein.`;
        }
      }

      if (
        /\b(flash|flashlight|torch)\s*(on|chalu|jala|jalao|start)\b/.test(q) ||
        /(लाइट|टॉर्च)\s*(ऑन|जलाओ|चालू)/.test(raw)
      ) {
        void handleToggleTorch(true);
        return 'Flashlight on karne ki koshish kar rahi hoon.';
      }
      if (
        /\b(flash|flashlight|torch)\s*(off|band|bujha|bujhao|stop)\b/.test(q) ||
        /(लाइट|टॉर्च)\s*(ऑफ|बंद|बुझाओ)/.test(raw)
      ) {
        void handleToggleTorch(false);
        return 'Flashlight band kar di hai.';
      }
      if (/\b(screenshot|screen\s*shot)\b/.test(q) || /स्क्रीनशॉट/.test(raw)) {
        void handleTakeScreenshot();
        return 'Screenshot capture start kar diya hai.';
      }
      if (
        /\b(screen\s*off|sleep\s*mode|black\s*screen|screen\s*band)\b/.test(q) ||
        /स्क्रीन\s*(ऑफ|बंद)/.test(raw)
      ) {
        setIsScreenSleeping(true);
        return 'Screen sleep mode on kar diya hai. Wapas aane ke liye screen tap karein.';
      }
      if (/\b(screen\s*on|wake\s*up)\b/.test(q)) {
        setIsScreenSleeping(false);
        return 'Screen wapas on kar di hai.';
      }
      if (
        /\b(lock\s*app|mobile\s*lock|app\s*lock|lock\s*screen|phone\s*lock|lock\s*karo)\b/.test(q) ||
        /(मोबाइल|ऐप|स्क्रीन)\s*लॉक/.test(raw)
      ) {
        if (appPin.length === 4) {
          setIsAppLocked(true);
          return 'App lock kar di hai.';
        }
        notifyMobileStatus('Say "Set PIN 1234" to create your lock PIN.');
        return 'Lock lagane se pehle bolo "Set PIN" aur apna 4-digit code (jaise Set PIN 1234).';
      }
      if (/\b(stop\s*song|stop\s*music|gaana\s*band|music\s*band)\b/.test(q)) {
        ambientAudio.stop();
        notifyMobileStatus('Music stopped.');
        return 'Music band kar diya hai.';
      }
      if (
        /\b(random\s*song|play\s*song|gaana|gana\s*bajao|song\s*play|music\s*play|play\s*music)\b/.test(q) ||
        /(गाना|म्यूजिक)\s*(बजाओ|चलाओ)/.test(raw)
      ) {
        handlePlayRandomSong();
        return 'Ek random relaxing track chala diya hai.';
      }
      if (/\b(self\s*help|breathe|breathing|anxiety|stress|panic|sukoon)\b/.test(q)) {
        setActiveTab('hub');
        return 'Main ne Self-Help & Calm Toolkit khol diya hai. Chaliye saath mein gehri saans lete hain.';
      }
      return null;
    },
    [appPin.length, contacts, handlePlayRandomSong, handleTakeScreenshot, handleToggleTorch, notifyMobileStatus]
  );

  const sendMessage = useCallback(
    async (text: string, sourceTag?: string) => {
      const trimmed = text.trim();
      if (!trimmed || isStreamingRef.current) return;

      stopSpeaking();
      setVoiceError(null);

      const cmdReply = handleTryMobileCommand(trimmed);
      if (cmdReply) {
        const now = Date.now();
        const aiMsgId = `cmd-a-${now + 1}`;
        setMessages((prev) => [
          ...prev,
          { id: `cmd-u-${now}`, role: 'user', text: trimmed, sourceTag: sourceTag || 'Command', timestamp: now },
          { id: aiMsgId, role: 'assistant', text: cmdReply, persona, mood: 'Warmth', timestamp: now + 1 },
        ]);
        speakText(cmdReply, aiMsgId, 'soft');
        return;
      }

      const detected = detectMoodFromText(trimmed);
      const nextMood = detected || mood;
      if (detected) setMood(detected);

      const tag = sourceTag || 'Typed';
      const isVoiceTurn = tag !== 'Typed';
      const otherSpeaker = tag.startsWith('Other Voice');
      const timeCtx = getTimeContext(true);

      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: trimmed,
        sourceTag: tag,
        timestamp: Date.now(),
      };
      const aiMsgId = `a-${Date.now() + 1}`;
      const placeholderAi: ChatMessage = {
        id: aiMsgId,
        role: 'assistant',
        text: '',
        persona,
        mood: nextMood,
        timestamp: Date.now() + 1,
      };

      const historyForApi = [...messagesRef.current, userMsg]
        .filter((m) => (m.role === 'user' || m.role === 'assistant') && !m.error && m.text.trim().length > 0)
        .slice(thinkDeeper ? -14 : -10)
        .map((m) => ({ role: m.role, text: m.text }));

      setMessages((prev) => [...prev, userMsg, placeholderAi]);
      setIsStreaming(true);
      isStreamingRef.current = true;

      const triggerLocalVoiceFallback = (reason: 'slow' | 'quota' | 'offline') => {
        const alreadyAnnounced = announcedLocalFallbackRef.current;
        const turnIndex = localReplyTurnRef.current++;
        const localReply = buildLocalQuickReply({
          input: trimmed,
          persona,
          userName: profile.name,
          currentTime: timeCtx.currentTime,
          otherSpeaker,
          reason,
          alreadyAnnounced,
          turnIndex,
        });
        announcedLocalFallbackRef.current = true;
        if (!alreadyAnnounced) {
          setVoiceEngineNote(
            reason === 'offline'
              ? 'Offline -> Local Mobile Voice'
              : reason === 'quota'
                ? 'Quota Busy -> Local Mobile Voice'
                : 'Slow Net -> Local Mobile Voice'
          );
        }
        setMessages((prev) =>
          prev.map((m) => (m.id === aiMsgId ? { ...m, text: localReply, error: false } : m))
        );
        vadCooldownUntilRef.current = Date.now() + 700;
        speakWithBrowserVoice(
          localReply,
          aiMsgId,
          moodToVoiceTone(nextMood, settings.voiceTone),
          () => {
            vadCooldownUntilRef.current = Date.now() + 600;
          },
          otherSpeaker ? 'male' : undefined
        );
      };

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        triggerLocalVoiceFallback('offline');
        setIsStreaming(false);
        isStreamingRef.current = false;
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;
      let timedOut = false;
      let gotFirstChunk = false;
      const slowNetTimer = window.setTimeout(
        () => {
          if (!gotFirstChunk) {
            timedOut = true;
            controller.abort();
          }
        },
        thinkDeeper ? 18000 : 8500
      );

      let fullReply = '';
      let fullThought = '';
      let collectedSources: Array<{ url: string; title?: string }> = [];

      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            messages: historyForApi,
            character: persona,
            mood: nextMood,
            userName: profile.name,
            languageLabel: activeLanguage.label,
            languageCode: activeLanguage.code,
            thinkDeeper,
            webSearch,
            currentTime: timeCtx.currentTime,
            elapsedSinceLast: timeCtx.elapsedSinceLast,
            otherSpeaker,
            memories: memories.map((m) => ({ text: m.text, pinned: m.pinned })),
          }),
        });

        if (!res.ok) {
          const errPayload = await res.json().catch(() => ({}));
          throw new Error(errPayload.error || `Request failed (${res.status}).`);
        }

        const reader = res.body?.getReader();
        if (!reader) throw new Error('Streaming response unavailable.');

        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const events = buffer.split('\n\n');
          buffer = events.pop() || '';

          for (const rawEvent of events) {
            const line = rawEvent.split('\n').find((l) => l.startsWith('data: '));
            if (!line) continue;
            const jsonStr = line.slice(6).trim();
            if (!jsonStr) continue;

            try {
              const evt = JSON.parse(jsonStr) as {
                type: string;
                text?: string;
                error?: string;
                sources?: Array<{ url: string; title?: string }>;
              };
              if (evt.type === 'delta' && evt.text) {
                if (!gotFirstChunk) {
                  gotFirstChunk = true;
                  announcedLocalFallbackRef.current = false;
                  window.clearTimeout(slowNetTimer);
                }
                fullReply += evt.text;
                setMessages((prev) =>
                  prev.map((m) => (m.id === aiMsgId ? { ...m, text: fullReply } : m))
                );
              } else if (evt.type === 'thought' && evt.text) {
                fullThought += evt.text;
                setMessages((prev) =>
                  prev.map((m) => (m.id === aiMsgId ? { ...m, thought: fullThought } : m))
                );
              } else if (evt.type === 'sources' && Array.isArray(evt.sources)) {
                collectedSources = evt.sources;
                setMessages((prev) =>
                  prev.map((m) => (m.id === aiMsgId ? { ...m, sources: collectedSources } : m))
                );
              } else if (evt.type === 'error') {
                throw new Error(evt.error || 'Unable to complete response.');
              }
            } catch (parseErr) {
              if (parseErr instanceof Error && parseErr.message !== 'Unexpected end of JSON input') {
                throw parseErr;
              }
            }
          }
        }

        if (!fullReply.trim()) {
          throw new Error('No reply received. Please try again.');
        }

        vadCooldownUntilRef.current = Date.now() + 700;
        if (settings.autoSpeak || isVoiceTurn) {
          speakText(
            fullReply,
            aiMsgId,
            moodToVoiceTone(nextMood, settings.voiceTone),
            () => {
              vadCooldownUntilRef.current = Date.now() + 600;
            },
            otherSpeaker ? 'male' : undefined
          );
        }
      } catch (err) {
        if (timedOut && !fullReply.trim()) {
          triggerLocalVoiceFallback('slow');
          return;
        }
        if ((err as Error)?.name === 'AbortError') return;
        const message = err instanceof Error ? err.message : 'Connection error. Please try again.';
        if (!fullReply.trim()) {
          const isQuota = /quota|429|rate limit|503|overload|unavailable/i.test(message);
          const isNet = /network|fetch|timeout|offline|failed/i.test(message);
          if (isQuota || isNet) {
            triggerLocalVoiceFallback(isQuota ? 'quota' : 'slow');
            return;
          }
        }
        setMessages((prev) =>
          prev.map((m) => (m.id === aiMsgId ? { ...m, text: message, error: true } : m))
        );
      } finally {
        window.clearTimeout(slowNetTimer);
        setIsStreaming(false);
        isStreamingRef.current = false;
        abortRef.current = null;
      }
    },
    [
      activeLanguage.code,
      activeLanguage.label,
      memories,
      mood,
      persona,
      profile.name,
      settings.autoSpeak,
      settings.voiceTone,
      speakText,
      speakWithBrowserVoice,
      stopSpeaking,
      handleTryMobileCommand,
      thinkDeeper,
      webSearch,
    ]
  );

  const sendVoiceAudioMessage = useCallback(
    async (audioBase64: string, mimeType: string, sourceTag: string) => {
      if (isStreamingRef.current) return;
      stopSpeaking();
      setVoiceError(null);

      const otherSpeaker = sourceTag.startsWith('Other Voice');
      const timeCtx = getTimeContext(true);

      const userMsgId = `u-${Date.now()}`;
      const aiMsgId = `a-${Date.now() + 1}`;
      const userMsg: ChatMessage = {
        id: userMsgId,
        role: 'user',
        text: 'Voice message',
        sourceTag,
        timestamp: Date.now(),
      };
      const placeholderAi: ChatMessage = {
        id: aiMsgId,
        role: 'assistant',
        text: '',
        persona,
        mood,
        timestamp: Date.now() + 1,
      };

      const historyForApi = messagesRef.current
        .filter((m) => (m.role === 'user' || m.role === 'assistant') && !m.error && m.text.trim().length > 0)
        .slice(-6)
        .map((m) => ({ role: m.role, text: m.text }));

      setMessages((prev) => [...prev, userMsg, placeholderAi]);
      setIsStreaming(true);
      isStreamingRef.current = true;

      const triggerLocalVoiceReply = (reason: 'slow' | 'quota' | 'offline') => {
        const alreadyAnnounced = announcedLocalFallbackRef.current;
        const turnIndex = localReplyTurnRef.current++;
        const localReply = buildLocalQuickReply({
          input: 'hello',
          persona,
          userName: profile.name,
          currentTime: timeCtx.currentTime,
          otherSpeaker,
          reason,
          alreadyAnnounced,
          turnIndex,
        });
        announcedLocalFallbackRef.current = true;
        if (!alreadyAnnounced) {
          setVoiceEngineNote(
            reason === 'offline'
              ? 'Offline -> Local Mobile Voice'
              : reason === 'quota'
                ? 'Quota Busy -> Local Mobile Voice'
                : 'Slow Net -> Local Mobile Voice'
          );
        }
        setMessages((prev) =>
          prev.map((m) => (m.id === aiMsgId ? { ...m, text: localReply, error: false } : m))
        );
        vadCooldownUntilRef.current = Date.now() + 700;
        speakWithBrowserVoice(
          localReply,
          aiMsgId,
          moodToVoiceTone(mood, settings.voiceTone),
          () => {
            vadCooldownUntilRef.current = Date.now() + 600;
          },
          otherSpeaker ? 'male' : undefined
        );
      };

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        triggerLocalVoiceReply('offline');
        setIsStreaming(false);
        isStreamingRef.current = false;
        return;
      }

      const voiceController = new AbortController();
      let voiceTimedOut = false;
      const voiceTimer = window.setTimeout(
        () => {
          voiceTimedOut = true;
          voiceController.abort();
        },
        thinkDeeper ? 18000 : 10000
      );

      try {
        const res = await fetch('/api/voice-chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: voiceController.signal,
          body: JSON.stringify({
            audioBase64,
            mimeType,
            messages: historyForApi,
            character: persona,
            mood,
            userName: profile.name,
            languageLabel: activeLanguage.label,
            languageCode: activeLanguage.code,
            thinkDeeper,
            currentTime: timeCtx.currentTime,
            elapsedSinceLast: timeCtx.elapsedSinceLast,
            otherSpeaker,
            memories: memories.map((m) => ({ text: m.text, pinned: m.pinned })),
          }),
        });

        const data = (await res.json().catch(() => ({}))) as {
          transcript?: string;
          reply?: string;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || `Voice request failed (${res.status}).`);
        }

        const transcript = (data.transcript || '').trim();
        const reply = (data.reply || '').trim();
        if (!reply) throw new Error('No voice reply returned.');
        announcedLocalFallbackRef.current = false;

        if (transcript) {
          const cmdReply = handleTryMobileCommand(transcript);
          if (cmdReply) {
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id === userMsgId) return { ...m, text: transcript };
                if (m.id === aiMsgId) return { ...m, text: cmdReply };
                return m;
              })
            );
            setLiveHeardText(`${sourceTag}: ${transcript}`);
            vadCooldownUntilRef.current = Date.now() + 600;
            speakText(cmdReply, aiMsgId, 'soft', undefined, otherSpeaker ? 'male' : undefined);
            return;
          }
        }

        const detected = detectMoodFromText(`${transcript} ${reply}`);
        const nextMood = detected || mood;
        if (detected) setMood(detected);

        setMessages((prev) =>
          prev.map((m) => {
            if (m.id === userMsgId && transcript) return { ...m, text: transcript };
            if (m.id === aiMsgId) return { ...m, text: reply, mood: nextMood };
            return m;
          })
        );
        if (transcript) {
          setLiveHeardText(`${sourceTag}: ${transcript}`);
        }

        vadCooldownUntilRef.current = Date.now() + 700;
        speakText(
          reply,
          aiMsgId,
          moodToVoiceTone(nextMood, settings.voiceTone),
          () => {
            vadCooldownUntilRef.current = Date.now() + 600;
          },
          otherSpeaker ? 'male' : undefined
        );
      } catch (err) {
        if (voiceTimedOut) {
          triggerLocalVoiceReply('slow');
          return;
        }
        const message = err instanceof Error ? err.message : 'Voice message failed. Please try again.';
        const isQuota = /quota|429|rate limit|503|overload|unavailable/i.test(message);
        const isNet = /network|fetch|timeout|offline|abort|failed/i.test(message);
        if (isQuota || isNet) {
          triggerLocalVoiceReply(isQuota ? 'quota' : 'slow');
          return;
        }
        setVoiceError(message);
        setMessages((prev) =>
          prev.map((m) => (m.id === aiMsgId ? { ...m, text: message, error: true } : m))
        );
      } finally {
        window.clearTimeout(voiceTimer);
        setIsStreaming(false);
        isStreamingRef.current = false;
      }
    },
    [
      activeLanguage.code,
      activeLanguage.label,
      memories,
      mood,
      persona,
      profile.name,
      settings.voiceTone,
      speakText,
      speakWithBrowserVoice,
      handleTryMobileCommand,
      stopSpeaking,
      thinkDeeper,
    ]
  );

  const startVoiceListeningRef = useRef<() => void>(() => {});

  const startVoiceListening = useCallback(() => {
    if (recognitionRef.current) return;
    setVoiceError(null);

    const SpeechRec = getSpeechRecognitionConstructor();
    if (!SpeechRec) {
      setVoiceError('Voice recognition is not supported in this browser. Try Chrome or Edge.');
      setIsLiveMode(false);
      return;
    }

    stopSpeaking();
    const recognition = new SpeechRec();
    recognition.lang = activeLanguage.speechCode;
    recognition.interimResults = true;
    recognition.continuous = false;

    let finalText = '';
    let latestInterim = '';
    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const transcript = res[0]?.transcript || '';
        if (res.isFinal) finalText += transcript + ' ';
        else interim += transcript;
      }
      latestInterim = interim.trim();
      setInterimTranscript(`${finalText} ${latestInterim}`.trim());
    };

    recognition.onerror = (event) => {
      const code = event?.error || '';
      if (code === 'not-allowed') {
        setVoiceError('Microphone access was blocked. Allow microphone permission to use voice.');
      } else if (code !== 'aborted' && code !== 'no-speech') {
        setVoiceError('Voice recognition paused. Tap Mic again to record a direct voice message.');
      }
      setIsListening(false);
      setInterimTranscript('');
    };

    recognition.onend = () => {
      setIsListening(false);
      // Use finalText first, falling back to latestInterim so mobile Chrome never drops spoken words!
      const captured = `${finalText} ${latestInterim}`.trim();
      setInterimTranscript('');
      recognitionRef.current = null;
      if (captured) {
        let tag = 'Voice';
        if (analyserRef.current && voiceVecRef.current) {
          const pct = Math.round(
            computeCosineSimilarity(extractAudioVector(analyserRef.current), voiceVecRef.current) * 100
          );
          tag = pct >= 72 ? `Voice Match ${pct}%` : `Other Voice ${pct}%`;
        }
        setLiveHeardText(`${tag}: ${captured}`);
        setActiveTab('home');
        vadCooldownUntilRef.current = Date.now() + 900;
        void sendMessage(captured, tag);
      } else {
        vadCooldownUntilRef.current = Date.now() + 400;
      }
    };

    recognitionRef.current = recognition;
    setIsListening(true);
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setIsListening(false);
      setVoiceError('Could not start microphone. Please try again.');
    }
  }, [activeLanguage.speechCode, sendMessage, stopSpeaking]);

  useEffect(() => {
    startVoiceListeningRef.current = startVoiceListening;
  }, [startVoiceListening]);

  // Silent Auto-VAD microphone pipeline (RMS gate opens on speech, stops recognition on silence)
  const ensureMicAnalyser = useCallback(async (): Promise<AnalyserNode | null> => {
    if (analyserRef.current) {
      if (audioCtxRef.current?.state === 'suspended') {
        await audioCtxRef.current.resume().catch(() => {});
      }
      return analyserRef.current;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      showIdNotice('Microphone is not available in this browser.');
      return null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);

      micStreamRef.current = stream;
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;

      const buf = new Uint8Array(new ArrayBuffer(analyser.fftSize));
      const loop = () => {
        if (!analyserRef.current) return;
        const rms = computeRms(analyserRef.current, buf);
        const now = Date.now();
        if (
          vadEnabledRef.current &&
          !liveModeRef.current &&
          !isSpeakingRef.current &&
          !isStreamingRef.current &&
          now >= vadCooldownUntilRef.current &&
          rms > 0.042
        ) {
          setVadGateOpen(true);
          if (!recognitionRef.current) {
            startVoiceListeningRef.current();
          }
          if (silenceTimerRef.current) window.clearTimeout(silenceTimerRef.current);
          silenceTimerRef.current = window.setTimeout(() => {
            setVadGateOpen(false);
            // Stop recognition on silence so onend actually fires and sends the reply!
            if (recognitionRef.current) {
              try {
                recognitionRef.current.stop();
              } catch {
                // Ignore
              }
            }
          }, 750);
        }
        vadRafRef.current = window.requestAnimationFrame(loop);
      };
      vadRafRef.current = window.requestAnimationFrame(loop);
      return analyser;
    } catch {
      showIdNotice('Microphone permission is needed for Auto-VAD and Voice ID.');
      return null;
    }
  }, [showIdNotice]);

  const toggleVad = useCallback(async () => {
    if (vadEnabled) {
      setVadEnabled(false);
      vadEnabledRef.current = false;
      setVadGateOpen(false);
      if (silenceTimerRef.current) window.clearTimeout(silenceTimerRef.current);
      recognitionRef.current?.stop();
      recognitionRef.current = null;
      setIsListening(false);
      showIdNotice('Auto-VAD turned off.');
      return;
    }
    const analyser = await ensureMicAnalyser();
    if (!analyser) return;
    setVadEnabled(true);
    vadEnabledRef.current = true;
    showIdNotice('Auto-VAD active: opens silently when you speak.');
  }, [ensureMicAnalyser, showIdNotice, vadEnabled]);

  const enrollVoice = useCallback(async () => {
    const analyser = await ensureMicAnalyser();
    if (!analyser) return;
    showIdNotice('Listening for 1 second to learn your voice…');
    const samples: number[][] = [];
    for (let i = 0; i < 5; i++) {
      await new Promise((r) => window.setTimeout(r, 200));
      samples.push(extractAudioVector(analyser));
    }
    if (samples.length === 0) return;
    const avg = samples[0].map(
      (_, idx) => samples.reduce((sum, vec) => sum + vec[idx], 0) / samples.length
    );
    setVoiceVec(avg);
    saveVector(VOICE_STORAGE_KEY, avg);
    showIdNotice('Voice ID saved locally.');
    speakText('Voice ID saved.', undefined, 'soft');
  }, [ensureMicAnalyser, showIdNotice, speakText]);

  const toggleFaceCam = useCallback(async () => {
    if (faceCamActive) {
      faceStreamRef.current?.getTracks().forEach((t) => t.stop());
      faceStreamRef.current = null;
      if (faceCamRef.current) faceCamRef.current.srcObject = null;
      setFaceCamActive(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      showIdNotice('Camera is not available in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user' },
        audio: false,
      });
      faceStreamRef.current = stream;
      setFaceCamActive(true);
      requestAnimationFrame(() => {
        if (faceCamRef.current) faceCamRef.current.srcObject = stream;
      });
    } catch {
      showIdNotice('Camera permission is needed for Face ID.');
    }
  }, [faceCamActive, showIdNotice]);

  const enrollFace = useCallback(() => {
    const video = faceCamRef.current;
    const vec = video ? extractFaceVector(video) : null;
    if (!vec) {
      showIdNotice('Open Face Cam first so a snapshot can be captured.');
      return;
    }
    setFaceVec(vec);
    saveVector(FACE_STORAGE_KEY, vec);
    showIdNotice('Face ID saved locally.');
    speakText('Face ID saved.', undefined, 'soft');
  }, [showIdNotice, speakText]);

  const checkFace = useCallback(() => {
    const video = faceCamRef.current;
    const vec = video ? extractFaceVector(video) : null;
    if (!vec || !faceVec) {
      showIdNotice('Open Face Cam and save your face first.');
      return;
    }
    const pct = Math.round(computeCosineSimilarity(vec, faceVec) * 100);
    const msg = pct >= 85 ? `Face matched ${pct}%` : `Different face (${pct}%)`;
    showIdNotice(msg);
    speakText(msg, undefined, 'soft');
  }, [faceVec, showIdNotice, speakText]);

  const stopLiveSession = useCallback(() => {
    liveSessionRef.current?.stop();
    liveSessionRef.current = null;
    if (liveFallbackRef.current && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
      recognitionRef.current = null;
    }
    liveFallbackRef.current = false;
    setLiveFallbackActive(false);
    setIsLiveMode(false);
    liveModeRef.current = false;
    setIsListening(false);
    setLiveStatus('idle');
    setLiveMicMuted(false);
    setLiveLevel(0);
  }, []);

  // Single-shot Free Soft Voice fallback loop for Live Mode (zero OS beep spam on errors!)
  const startLiveFallbackTurn = useCallback(() => {
    if (!liveFallbackRef.current || !liveModeRef.current) return;
    const SpeechRec = getSpeechRecognitionConstructor();
    if (!SpeechRec) {
      setVoiceError('Speech recognition is unavailable for Free Soft fallback in this browser.');
      setLiveStatus('error');
      return;
    }
    if (recognitionRef.current) return;

    const rec = new SpeechRec();
    rec.lang = activeLanguage.speechCode;
    rec.continuous = false;
    rec.interimResults = true;

    let finalText = '';
    let latestInterim = '';
    setLiveStatus('listening');
    setIsListening(true);

    rec.onresult = (event: SpeechRecognitionEventLike) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const t = res[0]?.transcript || '';
        if (res.isFinal) finalText += t + ' ';
        else interim += t;
      }
      latestInterim = interim.trim();
      setLiveUserTranscript(`${finalText} ${latestInterim}`.trim());
    };

    rec.onerror = () => {
      // Single-shot: never auto-restart on error to prevent OS beep spam loops
      recognitionRef.current = null;
      setIsListening(false);
      setLiveStatus('idle');
      setVoiceError('Mic paused — tap Start Live Voice to speak again.');
    };

    rec.onend = () => {
      recognitionRef.current = null;
      setIsListening(false);
      const captured = `${finalText} ${latestInterim}`.trim();
      if (!captured) {
        if (liveFallbackRef.current) setLiveStatus('idle');
        return;
      }
      setLiveUserTranscript(captured);
      const liveCmdReply = handleTryMobileCommand(captured);
      if (liveCmdReply) {
        const now = Date.now();
        setLiveAiTranscript(liveCmdReply);
        setMessages((prev) => [
          ...prev,
          { id: `fb-cmd-u-${now}`, role: 'user', text: captured, sourceTag: 'Live Command', timestamp: now },
          { id: `fb-cmd-a-${now + 1}`, role: 'assistant', text: liveCmdReply, persona, mood, timestamp: now + 1 },
        ]);
        setLiveStatus('speaking');
        speakText(liveCmdReply, undefined, 'soft', () => {
          if (liveFallbackRef.current && liveModeRef.current) {
            startLiveFallbackTurn();
          }
        });
        return;
      }
      setLiveStatus('connecting');
      void (async () => {
        try {
          const timeCtx = getTimeContext(true);
          const res = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              messages: [
                ...messagesRef.current
                  .filter((m) => (m.role === 'user' || m.role === 'assistant') && !m.error && m.text.trim())
                  .slice(-9)
                  .map((m) => ({ role: m.role, text: m.text })),
                { role: 'user', text: captured },
              ],
              character: persona,
              mood,
              userName: profile.name,
              languageLabel: activeLanguage.label,
              languageCode: activeLanguage.code,
              thinkDeeper: false,
              currentTime: timeCtx.currentTime,
              elapsedSinceLast: timeCtx.elapsedSinceLast,
              memories: memories.map((m) => ({ text: m.text, pinned: m.pinned })),
            }),
          });
          if (!res.ok) throw new Error('fallback-error');
          const reader = res.body?.getReader();
          let reply = '';
          if (reader) {
            const dec = new TextDecoder();
            let buf = '';
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              buf += dec.decode(value, { stream: true });
              const chunks = buf.split('\n\n');
              buf = chunks.pop() || '';
              for (const raw of chunks) {
                const line = raw.split('\n').find((l) => l.startsWith('data: '));
                if (!line) continue;
                try {
                  const evt = JSON.parse(line.slice(6)) as { type?: string; text?: string };
                  if (evt.type === 'delta' && evt.text) {
                    reply += evt.text;
                    setLiveAiTranscript(reply);
                  }
                } catch {
                  // Ignore partial JSON
                }
              }
            }
          }
          const finalReply = reply.trim() || buildLocalQuickReply({
            input: captured,
            persona,
            userName: profile.name,
            currentTime: timeCtx.currentTime,
            otherSpeaker: false,
            reason: 'slow',
            alreadyAnnounced: announcedLocalFallbackRef.current,
            turnIndex: localReplyTurnRef.current++,
          });
          announcedLocalFallbackRef.current = false;
          setLiveAiTranscript(finalReply);
          const now = Date.now();
          setMessages((prev) => [
            ...prev,
            { id: `fb-u-${now}`, role: 'user', text: captured, sourceTag: 'Live (Free)', timestamp: now },
            { id: `fb-a-${now + 1}`, role: 'assistant', text: finalReply, persona, mood, timestamp: now + 1 },
          ]);
          setLiveStatus('speaking');
          speakText(finalReply, undefined, moodToVoiceTone(mood, settings.voiceTone), () => {
            if (liveFallbackRef.current && liveModeRef.current) {
              startLiveFallbackTurn();
            }
          });
        } catch {
          const alreadyAnnounced = announcedLocalFallbackRef.current;
          const timeCtx = getTimeContext(false);
          const fallbackReply = buildLocalQuickReply({
            input: captured,
            persona,
            userName: profile.name,
            currentTime: timeCtx.currentTime,
            otherSpeaker: false,
            reason: 'quota',
            alreadyAnnounced,
            turnIndex: localReplyTurnRef.current++,
          });
          announcedLocalFallbackRef.current = true;
          if (!alreadyAnnounced) setVoiceEngineNote('Quota Busy -> Local Mobile Voice');
          setLiveAiTranscript(fallbackReply);
          setLiveStatus('speaking');
          speakText(fallbackReply, undefined, 'soft', () => {
            if (liveFallbackRef.current && liveModeRef.current) {
              startLiveFallbackTurn();
            }
          });
        }
      })();
    };

    recognitionRef.current = rec;
    try {
      rec.start();
    } catch {
      recognitionRef.current = null;
      setIsListening(false);
    }
  }, [
    activeLanguage.code,
    activeLanguage.label,
    activeLanguage.speechCode,
    memories,
    mood,
    persona,
    profile.name,
    settings.voiceTone,
    speakText,
    handleTryMobileCommand,
  ]);

  const toggleLiveMode = useCallback(() => {
    if (relistenTimerRef.current) {
      window.clearTimeout(relistenTimerRef.current);
      relistenTimerRef.current = null;
    }
    if (isLiveMode || liveSessionRef.current || liveFallbackRef.current) {
      stopLiveSession();
      setStudioMode('chat');
      return;
    }

    // Stop any competing mic/TTS activity before starting Live Mode
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore
      }
    }
    setIsListening(false);
    setIsRecordingVoiceMsg(false);
    stopSpeaking();
    setVoiceError(null);

    setIsLiveMode(true);
    liveModeRef.current = true;
    setStudioMode('live');
    setActiveTab('home');
    setLiveMicMuted(false);
    setLiveUserTranscript('');
    setLiveAiTranscript('');
    liveUserBufRef.current = '';
    liveAiBufRef.current = '';

    // If user chose Free Soft Voice / Custom Free TTS OR is offline, use local mobile voice mode immediately
    if (
      settings.voiceEngine !== 'server_ai' ||
      (typeof navigator !== 'undefined' && navigator.onLine === false)
    ) {
      liveFallbackRef.current = true;
      setLiveFallbackActive(true);
      setLatestThought(
        typeof navigator !== 'undefined' && navigator.onLine === false
          ? 'Offline — Local Mobile Voice active'
          : 'Free Soft Voice live mode active'
      );
      startLiveFallbackTurn();
      return;
    }

    setLiveFallbackActive(false);
    liveFallbackRef.current = false;
    setLatestThought('Direct native audio live active');

    const session = new LiveVoiceSession({
      onStatus: (status) => {
        if (liveFallbackRef.current) return;
        setLiveStatus(status);
        if (status === 'idle') {
          setIsLiveMode(false);
          liveModeRef.current = false;
          liveSessionRef.current = null;
        }
      },
      onInputTranscript: (delta) => {
        liveUserBufRef.current += delta;
        setLiveUserTranscript(liveUserBufRef.current.trim());
      },
      onOutputTranscript: (delta) => {
        liveAiBufRef.current += delta;
        setLiveAiTranscript(liveAiBufRef.current.trim());
      },
      onTurnComplete: () => {
        const uText = liveUserBufRef.current.trim();
        const aText = liveAiBufRef.current.trim();
        if (uText || aText) {
          const now = Date.now();
          setMessages((prev) => [
            ...prev,
            ...(uText
              ? [
                  {
                    id: `live-u-${now}`,
                    role: 'user' as const,
                    text: uText,
                    sourceTag: 'Live Audio',
                    timestamp: now,
                  },
                ]
              : []),
            ...(aText
              ? [
                  {
                    id: `live-a-${now + 1}`,
                    role: 'assistant' as const,
                    text: aText,
                    persona,
                    mood,
                    timestamp: now + 1,
                  },
                ]
              : []),
          ]);
          if (uText) {
            setLiveHeardText(`Live Audio: ${uText}`);
            writeStorage(STORAGE_KEYS.lastChatAt, now);
            handleTryMobileCommand(uText);
          }
          if (aText) {
            announcedLocalFallbackRef.current = false;
          }
        }
        liveUserBufRef.current = '';
        liveAiBufRef.current = '';
      },
      onError: (msg) => {
        // Automatic Quota -> Free Soft Voice fallback when server live audio hits limits or fails
        const isQuotaOrUnavailable = /quota|429|rate limit|secret|configured|connect/i.test(msg);
        if (isQuotaOrUnavailable && liveModeRef.current) {
          liveSessionRef.current?.stop();
          liveSessionRef.current = null;
          setVoiceEngineNote('Quota Over -> Free Soft TTS');
          setVoiceError('Gemini Live unavailable right now — switched automatically to Free Soft Voice.');
          liveFallbackRef.current = true;
          setLiveFallbackActive(true);
          startLiveFallbackTurn();
        } else {
          setVoiceError(msg);
        }
      },
      onLevel: (lvl) => {
        setLiveLevel(lvl);
      },
    });

    const liveTimeCtx = getTimeContext(false);
    liveSessionRef.current = session;
    void session.start({
      persona,
      mood,
      userName: profile.name,
      languageLabel: activeLanguage.label,
      languageCode: activeLanguage.code,
      voiceGender: settings.voiceGender,
      currentTime: liveTimeCtx.currentTime,
      elapsedSinceLast: liveTimeCtx.elapsedSinceLast,
      memories: memories.map((m) => ({ text: m.text, pinned: m.pinned })),
    });
  }, [
    activeLanguage.code,
    activeLanguage.label,
    isLiveMode,
    memories,
    mood,
    persona,
    profile.name,
    settings.voiceEngine,
    settings.voiceGender,
    startLiveFallbackTurn,
    handleTryMobileCommand,
    stopLiveSession,
    stopSpeaking,
  ]);

  const toggleLiveMicMute = useCallback(() => {
    setLiveMicMuted((prev) => {
      const next = !prev;
      liveSessionRef.current?.setMuted(next);
      return next;
    });
  }, []);

  // Direct audio voice message recorder for Chat mode (always gets a reply!)
  const toggleVoice = useCallback(async () => {
    if (isLiveMode) {
      toggleLiveMicMute();
      return;
    }

    // Stop active direct recording and upload to /api/voice-chat
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
      setIsRecordingVoiceMsg(false);
      return;
    }

    // Stop active SpeechRecognition fallback
    if (isListening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
      setIsListening(false);
      return;
    }

    if (isStreamingRef.current) return;
    stopSpeaking();
    setVoiceError(null);

    if (typeof MediaRecorder !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
        });
        recorderStreamRef.current = stream;
        const mimeType = getSupportedAudioMimeType();
        const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
        recordedChunksRef.current = [];

        recorder.ondataavailable = (evt) => {
          if (evt.data && evt.data.size > 0) {
            recordedChunksRef.current.push(evt.data);
          }
        };

        recorder.onstop = () => {
          const chunks = recordedChunksRef.current;
          const usedMime = recorder.mimeType || mimeType || 'audio/webm';
          recorderStreamRef.current?.getTracks().forEach((t) => t.stop());
          recorderStreamRef.current = null;
          mediaRecorderRef.current = null;
          setIsRecordingVoiceMsg(false);

          if (chunks.length === 0) {
            setVoiceError('No audio captured. Please tap Mic, speak clearly, then tap Stop.');
            return;
          }

          let tag = 'Voice Audio';
          if (analyserRef.current && voiceVecRef.current) {
            const pct = Math.round(
              computeCosineSimilarity(extractAudioVector(analyserRef.current), voiceVecRef.current) * 100
            );
            tag = pct >= 72 ? `Voice Match ${pct}%` : `Other Voice ${pct}%`;
          }

          const blob = new Blob(chunks, { type: usedMime });
          if (blob.size < 400) {
            setVoiceError('Recording was too short. Please speak a bit longer and tap Stop.');
            return;
          }
          const reader = new FileReader();
          reader.onloadend = () => {
            if (typeof reader.result === 'string') {
              void sendVoiceAudioMessage(reader.result, usedMime, tag);
            }
          };
          reader.readAsDataURL(blob);
        };

        mediaRecorderRef.current = recorder;
        recorder.start(250);
        setIsRecordingVoiceMsg(true);
        return;
      } catch {
        setVoiceError('Microphone permission is needed to send a voice message.');
        return;
      }
    }

    startVoiceListening();
  }, [isListening, isLiveMode, sendVoiceAudioMessage, startVoiceListening, stopSpeaking, toggleLiveMicMute]);

  const avatarState: AvatarState =
    liveStatus === 'speaking' || speakingMessageId || isSpeakingGeneric
      ? 'speaking'
      : liveStatus === 'listening' || isListening || isRecordingVoiceMsg
        ? 'listening'
        : isStreaming || isReflecting || liveStatus === 'connecting'
          ? 'thinking'
          : 'idle';

  const handleAddMemory = (text: string, pinned = false) => {
    const now = Date.now();
    setMemories((prev) => [
      {
        id: `mem-${now}-${Math.random().toString(36).slice(2, 6)}`,
        text,
        pinned,
        createdAt: now,
        updatedAt: now,
      },
      ...prev,
    ]);
  };

  const handleUpdateSettings = (patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      if (patch.defaultAvatarStyle) setAvatarStyle(patch.defaultAvatarStyle);
      return next;
    });
  };

  const handleTriggerJoy = () => {
    setMood('Joy');
    const nameLabel = profile.name || 'dost';
    const text = `Haha, ${nameLabel} ki baat sun kar chehre par muskaan aa gayi!`;
    const msgId = `joy-${Date.now()}`;
    setMessages((prev) => [...prev, { id: msgId, role: 'inner', mood: 'Joy', timestamp: Date.now(), text }]);
    setLatestThought(text);
    speakText(text, msgId, 'laugh');
  };

  const handleTriggerTearful = () => {
    setMood('Tearful');
    const text = 'Kabhi kabhi yaadein aur thakan dil ko naram kar deti hain… main yahin aapke saath hoon.';
    const msgId = `cry-${Date.now()}`;
    setMessages((prev) => [...prev, { id: msgId, role: 'inner', mood: 'Tearful', timestamp: Date.now(), text }]);
    setLatestThought(text);
    speakText(text, msgId, 'cry');
  };

  const handleRequestNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifPermission('unsupported');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setNotifPermission(perm);
    } catch {
      setNotifPermission('denied');
    }
  };

  const handleExportData = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      profile,
      memories,
      todos,
      reminders,
      settings,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `life-line-ai-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleClearAllData = () => {
    if (relistenTimerRef.current) {
      window.clearTimeout(relistenTimerRef.current);
      relistenTimerRef.current = null;
    }
    stopLiveSession();
    stopTorch();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore
      }
    }
    recorderStreamRef.current?.getTracks().forEach((t) => t.stop());
    recorderStreamRef.current = null;
    setIsRecordingVoiceMsg(false);
    setContacts([]);
    setAppPin('');
    setIsAppLocked(false);
    setIsScreenSleeping(false);
    setVadEnabled(false);
    vadEnabledRef.current = false;
    setVadGateOpen(false);
    setVoiceVec(null);
    setFaceVec(null);
    setStudioMode('chat');
    setLiveHeardText('');
    setLiveUserTranscript('');
    setLiveAiTranscript('');
    faceStreamRef.current?.getTracks().forEach((t) => t.stop());
    faceStreamRef.current = null;
    setFaceCamActive(false);
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    setIsListening(false);
    abortRef.current?.abort();
    stopSpeaking();
    setMessages([createWelcomeMessage()]);
    setMemories([]);
    setVisuals([]);
    setTodos([]);
    setReminders([]);
    setPicks(DEFAULT_PICKS);
    setSettings(DEFAULT_SETTINGS);
    setProfile(DEFAULT_PROFILE);
    setAvatarStyle('lady');
    setMood('Warmth');
    [...Object.values(STORAGE_KEYS), VOICE_STORAGE_KEY, FACE_STORAGE_KEY].forEach((k) => {
      try {
        window.localStorage.removeItem(k);
      } catch {
        // Ignore
      }
    });
  };

  const handleTestVoice = () => {
    const namePart = profile.name ? ` ${profile.name}` : '';
    const sample =
      settings.voiceTone === 'laugh'
        ? `Haha${namePart}, yeh sunkar bahut acha laga!`
        : settings.voiceTone === 'cry'
          ? `Main thodi naram aur jazbaati hoon, par hamesha aapke saath hoon.`
          : activeLanguage.code.startsWith('ur') || activeLanguage.code === 'auto'
            ? `Assalam-o-Alaikum${namePart}, main Life line Ai hoon. Aapki holographic companion ready hai.`
            : activeLanguage.code.startsWith('hi')
              ? `Namaste${namePart}, main Life line Ai hoon. Aapka assistant taiyar hai.`
              : activeLanguage.code.startsWith('ar')
                ? 'مرحباً، أنا Life line Ai. مساعدتك جاهزة للمساعدة.'
                : `Hello${namePart}, I am Life line Ai. Your holographic companion is ready.`;
    speakText(sample, undefined, settings.voiceTone);
  };

  const pinnedMemoryCount = memories.filter((m) => m.pinned).length;

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Bar Contract: Brand | Nav Links (desktop) | Side Window CTA */}
      <header className="sticky top-0 z-30 h-14 bg-[#050912]/88 backdrop-blur-md border-b border-[#94c8e6]/12">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-lg"
          >
            <span
              className="w-8 h-8 rounded-full flex items-center justify-center animate-holo-spin shrink-0"
              style={{
                background: 'conic-gradient(from 0deg, #00e5ff, #9b6bff, #00ffa3, #00e5ff)',
              }}
              aria-hidden="true"
            >
              <span className="w-[26px] h-[26px] rounded-full bg-[#050912] flex items-center justify-center animate-holo-spin-reverse font-display font-bold text-[10px] tracking-tight text-cyan-300">
                LL
              </span>
            </span>
            <span className="font-display font-semibold text-[16px] tracking-tight text-white whitespace-nowrap shrink-0">
              Life line Ai
            </span>
          </button>

          <nav className="hidden md:flex items-center gap-7" aria-label="Primary navigation">
            {NAV_ITEMS.map(({ id, label }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded ${
                    active ? 'text-white' : 'text-[#8ba5c2] hover:text-[#eef6ff]'
                  }`}
                >
                  {label}
                  {active && (
                    <span
                      className="absolute left-0 right-0 -bottom-[17px] h-[2px] bg-cyan-400 rounded-full"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => {
              if (sideWindowOpen) {
                setSideWindowOpen(false);
                setEdgeBubbleVisible(true);
              } else {
                setSideWindowOpen(true);
                setEdgeBubbleVisible(false);
              }
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 h-9 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              sideWindowOpen
                ? 'border-cyan-400/50 bg-cyan-400/18 text-white'
                : 'border-[#94c8e6]/22 bg-white/[0.04] text-[#dcebfb] hover:border-cyan-400/40'
            }`}
          >
            <PanelRight className="w-3.5 h-3.5" />
            Side Window
          </button>
        </div>
      </header>

      {/* Edge-docking Floating Side Window & Mobile Edge Bubble */}
      <SideWindowAndBubble
        windowOpen={sideWindowOpen}
        bubbleVisible={edgeBubbleVisible}
        mood={mood}
        avatarState={avatarState}
        latestThought={latestThought}
        isListening={isListening}
        isLiveMode={isLiveMode}
        onCloseWindow={() => {
          setSideWindowOpen(false);
          setEdgeBubbleVisible(true);
        }}
        onOpenWindowFromBubble={() => {
          setSideWindowOpen(true);
          setEdgeBubbleVisible(false);
        }}
        onToggleVoice={toggleVoice}
        onSelfAsk={() => void triggerSelfAsk()}
        onTriggerJoy={handleTriggerJoy}
        onTriggerTearful={handleTriggerTearful}
        onOpenChat={() => setActiveTab('home')}
      />

      {/* Local Profile Modal */}
      <ProfileModal
        open={profileOpen}
        profile={profile}
        onSave={setProfile}
        onClose={() => setProfileOpen(false)}
      />

      {/* Main Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-8">
        {activeTab === 'home' && (
          <AssistantView
            messages={messages}
            persona={persona}
            mood={mood}
            studioMode={studioMode}
            thinkDeeper={thinkDeeper}
            webSearch={webSearch}
            selfAskEnabled={settings.selfAskEnabled}
            isReflecting={isReflecting}
            avatarStyle={avatarStyle}
            avatarState={avatarState}
            particleDensity={settings.particleDensity}
            isStreaming={isStreaming}
            isListening={isListening}
            isRecordingVoiceMsg={isRecordingVoiceMsg}
            isLiveMode={isLiveMode}
            liveStatus={liveStatus}
            liveMicMuted={liveMicMuted}
            liveLevel={liveLevel}
            liveUserTranscript={liveUserTranscript}
            liveAiTranscript={liveAiTranscript}
            vadEnabled={vadEnabled}
            vadGateOpen={vadGateOpen}
            voiceEnrolled={Boolean(voiceVec)}
            faceEnrolled={Boolean(faceVec)}
            faceCamActive={faceCamActive}
            faceCamRef={faceCamRef}
            idNotice={idNotice}
            liveHeardText={liveHeardText}
            speakingMessageId={speakingMessageId}
            voiceError={voiceError}
            interimTranscript={interimTranscript}
            languageLabel={activeLanguage.label}
            pinnedMemoryCount={pinnedMemoryCount}
            userName={profile.name}
            voiceEngine={settings.voiceEngine}
            emotionTone={settings.emotionTone}
            customTtsUrl={settings.customTtsUrl}
            voiceEngineLabel={
              voiceEngineNote ||
              (settings.voiceEngine === 'free_soft'
                ? 'Free Soft TTS'
                : settings.voiceEngine === 'custom_free'
                  ? 'Custom Free TTS'
                  : 'Gemini Live -> Free Fallback')
            }
            liveFallbackActive={liveFallbackActive}
            onChangeVoiceConfig={(patch) => {
              setVoiceEngineNote(null);
              handleUpdateSettings(patch);
            }}
            onSelectPersona={setPersona}
            onSelectMood={(m) => {
              if (m === 'Joy') handleTriggerJoy();
              else if (m === 'Tearful') handleTriggerTearful();
              else setMood(m);
            }}
            onSelectStudioMode={(nextMode) => {
              setStudioMode(nextMode);
            }}
            onToggleThinkDeeper={() => setThinkDeeper((v) => !v)}
            onToggleWebSearch={() => setWebSearch((v) => !v)}
            onToggleSelfAsk={() =>
              handleUpdateSettings({ selfAskEnabled: !settings.selfAskEnabled })
            }
            onTriggerSelfAsk={() => void triggerSelfAsk()}
            onToggleLiveMode={toggleLiveMode}
            onToggleLiveMicMute={toggleLiveMicMute}
            onToggleVad={() => void toggleVad()}
            onEnrollVoice={() => void enrollVoice()}
            onToggleFaceCam={() => void toggleFaceCam()}
            onEnrollFace={enrollFace}
            onCheckFace={checkFace}
            onSelectAvatarStyle={setAvatarStyle}
            onSendMessage={(txt) => void sendMessage(txt, 'Typed')}
            onToggleVoice={toggleVoice}
            onSpeakMessage={(msg) =>
              speakText(msg.text, msg.id, msg.mood ? moodToVoiceTone(msg.mood, settings.voiceTone) : undefined)
            }
            onStopSpeaking={stopSpeaking}
            onPinMemory={(text) => handleAddMemory(text, true)}
            onClearChat={() => {
              abortRef.current?.abort();
              stopSpeaking();
              setMessages([createWelcomeMessage(profile.name)]);
            }}
          />
        )}

        {activeTab === 'memory' && (
          <MemoryView
            memories={memories}
            visuals={visuals}
            languageCode={activeLanguage.code}
            languageLabel={activeLanguage.label}
            onAddMemory={(text) => handleAddMemory(text, false)}
            onTogglePin={(id) =>
              setMemories((prev) =>
                prev.map((m) =>
                  m.id === id ? { ...m, pinned: !m.pinned, updatedAt: Date.now() } : m
                )
              )
            }
            onUpdateMemory={(id, text) =>
              setMemories((prev) =>
                prev.map((m) => (m.id === id ? { ...m, text, updatedAt: Date.now() } : m))
              )
            }
            onDeleteMemory={(id) => setMemories((prev) => prev.filter((m) => m.id !== id))}
            onAddVisual={(item) =>
              setVisuals((prev) => [
                { ...item, id: `vis-${Date.now()}`, createdAt: Date.now() },
                ...prev,
              ])
            }
            onDeleteVisual={(id) => setVisuals((prev) => prev.filter((v) => v.id !== id))}
            onSpeakText={(text) => speakText(text)}
          />
        )}

        {activeTab === 'hub' && (
          <HubView
            picks={picks}
            todos={todos}
            reminders={reminders}
            memories={memories}
            languageCode={activeLanguage.code}
            languageLabel={activeLanguage.label}
            onUpdatePicks={setPicks}
            onAddTodo={(text: string, kind: TodoKind, priority: TodoPriority) =>
              setTodos((prev) => [
                {
                  id: `td-${Date.now()}`,
                  text,
                  done: false,
                  kind,
                  priority,
                  createdAt: Date.now(),
                },
                ...prev,
              ])
            }
            onToggleTodo={(id) =>
              setTodos((prev) => prev.map((t) => (t.id === id ? { ...t, done: !t.done } : t)))
            }
            onDeleteTodo={(id) => setTodos((prev) => prev.filter((t) => t.id !== id))}
            onClearDoneTodos={() => setTodos((prev) => prev.filter((t) => !t.done))}
            onAddReminder={(title, delaySeconds) =>
              setReminders((prev) => [
                {
                  id: `rem-${Date.now()}`,
                  title,
                  runAt: Date.now() + delaySeconds * 1000,
                  done: false,
                  createdAt: Date.now(),
                },
                ...prev,
              ])
            }
            onDeleteReminder={(id) => setReminders((prev) => prev.filter((r) => r.id !== id))}
            onSpeakText={(text) => speakText(text)}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            settings={settings}
            profile={profile}
            availableVoices={availableVoices}
            notifPermission={notifPermission}
            onChangeSettings={handleUpdateSettings}
            onOpenProfile={() => setProfileOpen(true)}
            onRequestNotifications={() => void handleRequestNotifications()}
            onTestVoice={handleTestVoice}
            onExportData={handleExportData}
            onClearAllData={handleClearAllData}
          />
        )}
      </main>

      {/* Mobile Thumb-Zone Bottom Tab Bar */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#050912]/94 backdrop-blur-md border-t border-[#94c8e6]/14 pb-safe"
        aria-label="Mobile navigation"
      >
        <div className="grid grid-cols-4 h-16 items-center">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`h-full flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400 ${
                  active ? 'text-cyan-300' : 'text-[#8ba5c2]'
                }`}
              >
                <Icon className="w-[21px] h-[21px]" strokeWidth={active ? 2.2 : 1.8} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* AMOLED Screen Sleep Overlay */}
      {isScreenSleeping && (
        <button
          type="button"
          onClick={() => setIsScreenSleeping(false)}
          aria-label="Wake screen"
          className="fixed inset-0 z-50 bg-black flex flex-col items-center justify-center gap-2 text-center cursor-pointer"
        >
          <span className="text-xs text-slate-600">Screen Sleep Mode</span>
          <span className="text-[11px] text-slate-700">Tap anywhere to wake</span>
        </button>
      )}

      {/* Local 4-Digit App Lock Overlay */}
      {isAppLocked && (
        <div
          className="fixed inset-0 z-50 bg-[#030711]/98 backdrop-blur-xl flex flex-col items-center justify-center p-6"
          role="dialog"
          aria-modal="true"
          aria-label="App locked"
        >
          <div className="w-full max-w-xs rounded-2xl border border-[#94c8e6]/18 bg-[#0b1221] p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-rose-500/18 border border-rose-400/40 flex items-center justify-center mx-auto">
              <Lock className="w-5 h-5 text-rose-300" />
            </div>
            <div>
              <h2 className="font-display font-semibold text-lg text-white">Life line Ai Locked</h2>
              <p className="text-xs text-[#8ba5c2] mt-1">Enter your 4-digit PIN to unlock.</p>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (unlockDraft === appPin) {
                  setIsAppLocked(false);
                  setUnlockDraft('');
                  setUnlockError(false);
                } else {
                  setUnlockError(true);
                  setUnlockDraft('');
                }
              }}
              className="space-y-3"
            >
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={unlockDraft}
                onChange={(e) => {
                  setUnlockError(false);
                  setUnlockDraft(e.target.value.replace(/\D/g, '').slice(0, 4));
                }}
                placeholder="••••"
                aria-label="Unlock PIN"
                autoFocus
                className="w-full h-12 text-center tracking-[0.5em] text-xl font-mono-num rounded-xl bg-[#050b16] border border-[#94c8e6]/22 text-white focus:outline-none focus:border-cyan-400/60"
              />
              {unlockError && <p className="text-xs text-rose-300">Incorrect PIN. Try again.</p>}
              <button
                type="submit"
                disabled={unlockDraft.length !== 4}
                className="w-full h-11 rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:bg-cyan-400/30 text-[#031018] text-sm font-semibold transition-colors"
              >
                Unlock
              </button>
            </form>
          </div>
        </div>
      )}

      {mobileStatusMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl border border-cyan-400/35 bg-[#061124]/95 text-xs font-medium text-cyan-100 shadow-lg max-w-[92vw] text-center"
        >
          {mobileStatusMessage}
        </div>
      )}
    </div>
  );
}
