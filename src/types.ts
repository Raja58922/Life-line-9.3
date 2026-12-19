export type TabId = 'home' | 'memory' | 'hub' | 'settings';

export type Persona = 'Assistant' | 'Best Friend' | 'Mentor' | 'Girlfriend';

export type AvatarStyle = 'lady' | 'globe' | 'wave';

export type AvatarMood = 'Warmth' | 'Joy' | 'Tearful' | 'Thinking';

export type AvatarState = 'idle' | 'listening' | 'thinking' | 'speaking';

export type VoiceGender = 'female' | 'male';

export type VoiceTone = 'soft' | 'laugh' | 'cry' | 'think';

export type VoiceEngine = 'server_ai' | 'free_soft' | 'custom_free';

export type EmotionTone = 'warm' | 'empathy' | 'calm';

export interface UserProfile {
  name: string;
  email: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'inner';
  text: string;
  thought?: string;
  timestamp: number;
  persona?: Persona;
  mood?: AvatarMood;
  sourceTag?: string;
  sources?: Array<{ url: string; title?: string }>;
  error?: boolean;
}

export interface MemoryItem {
  id: string;
  text: string;
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface VisualMemoryItem {
  id: string;
  imageDataUrl: string;
  caption: string;
  prompt: string;
  createdAt: number;
}

export type TodoPriority = 'low' | 'medium' | 'high';
export type TodoKind = 'task' | 'note';

export interface TodoItem {
  id: string;
  text: string;
  done: boolean;
  kind: TodoKind;
  priority: TodoPriority;
  createdAt: number;
}

export interface ReminderItem {
  id: string;
  title: string;
  runAt: number;
  done: boolean;
  createdAt: number;
}

export interface DailyPick {
  category: string;
  title: string;
  detail: string;
}

export interface AppSettings {
  languageCode: string;
  voiceGender: VoiceGender;
  voiceTone: VoiceTone;
  voiceEngine: VoiceEngine;
  emotionTone: EmotionTone;
  customTtsUrl: string;
  voiceUri: string;
  speechRate: number;
  autoSpeak: boolean;
  selfAskEnabled: boolean;
  defaultAvatarStyle: AvatarStyle;
  particleDensity: 'standard' | 'dense';
}
