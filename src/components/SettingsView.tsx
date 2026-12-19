import { useMemo, useState } from 'react';
import { Volume2, Download, Trash2, Search, Bell, User } from 'lucide-react';
import { SUPPORTED_LANGUAGES, getLanguageByCode } from '../data/languages';
import type {
  AppSettings,
  AvatarStyle,
  UserProfile,
  VoiceGender,
  VoiceTone,
} from '../types';

interface SettingsViewProps {
  settings: AppSettings;
  profile: UserProfile;
  availableVoices: SpeechSynthesisVoice[];
  notifPermission: NotificationPermission | 'unsupported';
  onChangeSettings: (patch: Partial<AppSettings>) => void;
  onOpenProfile: () => void;
  onRequestNotifications: () => void;
  onTestVoice: () => void;
  onExportData: () => void;
  onClearAllData: () => void;
}

export function SettingsView({
  settings,
  profile,
  availableVoices,
  notifPermission,
  onChangeSettings,
  onOpenProfile,
  onRequestNotifications,
  onTestVoice,
  onExportData,
  onClearAllData,
}: SettingsViewProps) {
  const [langSearch, setLangSearch] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  const selectedLang = getLanguageByCode(settings.languageCode);

  const filteredLanguages = useMemo(() => {
    const q = langSearch.trim().toLowerCase();
    if (!q) return SUPPORTED_LANGUAGES;
    return SUPPORTED_LANGUAGES.filter(
      (l) =>
        l.label.toLowerCase().includes(q) ||
        l.nativeName.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q) ||
        l.region.toLowerCase().includes(q)
    );
  }, [langSearch]);

  const rankedVoices = useMemo(() => {
    const prefix = selectedLang.speechCode.split('-')[0].toLowerCase();
    const seen = new Set<string>();
    const uniqueVoices: SpeechSynthesisVoice[] = [];
    for (const voice of availableVoices) {
      const id = voice.voiceURI || `${voice.name}::${voice.lang}`;
      if (seen.has(id)) continue;
      seen.add(id);
      uniqueVoices.push(voice);
    }
    return uniqueVoices.sort((a, b) => {
      const aMatch = a.lang.toLowerCase().startsWith(prefix) ? 1 : 0;
      const bMatch = b.lang.toLowerCase().startsWith(prefix) ? 1 : 0;
      if (aMatch !== bMatch) return bMatch - aMatch;
      return a.name.localeCompare(b.name);
    });
  }, [availableVoices, selectedLang.speechCode]);

  const notifStatusText =
    notifPermission === 'granted'
      ? 'Alerts enabled'
      : notifPermission === 'denied'
        ? 'Blocked in browser'
        : notifPermission === 'unsupported'
          ? 'Not supported'
          : 'Enable alerts';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start animate-view-enter">
      {/* Language Selector (78 Languages) */}
      <section className="rounded-2xl border border-[#94c8e6]/15 bg-[#0b1221]/82 p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display font-semibold text-lg text-white">Language</h2>
            <p className="text-[13px] text-[#8ba5c2] mt-0.5">
              Choose from <span className="font-mono-num">{SUPPORTED_LANGUAGES.length}</span> supported languages for chat, voice input, and replies.
            </p>
          </div>
          <span className="text-xs text-cyan-300 whitespace-nowrap pt-1">
            {selectedLang.label}
          </span>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[#6f88a6] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={langSearch}
            onChange={(e) => setLangSearch(e.target.value)}
            placeholder="Filter languages (Urdu, English, Arabic, Hindi…)"
            aria-label="Search languages"
            className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#070d19] border border-[#94c8e6]/18 text-sm text-[#eef6ff] placeholder:text-[#6f88a6] focus:outline-none focus:border-cyan-400/60"
          />
        </div>

        <div
          className="max-h-[340px] overflow-y-auto holo-scroll rounded-xl border border-[#94c8e6]/12 bg-[#070d19] divide-y divide-[#94c8e6]/8"
          role="listbox"
          aria-label="Language options"
        >
          {filteredLanguages.map((lang) => {
            const active = settings.languageCode === lang.code;
            return (
              <button
                key={lang.code}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => onChangeSettings({ languageCode: lang.code })}
                className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors ${
                  active
                    ? 'bg-cyan-400/14 text-white'
                    : 'text-[#d6e7f7] hover:bg-white/[0.04]'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{lang.label}</p>
                  <p className="text-xs text-[#7f9ab8] truncate">
                    {lang.nativeName}
                    <span aria-hidden="true"> · </span>
                    {lang.region}
                  </p>
                </div>
                <span className="text-[11px] font-mono text-[#7f9ab8] shrink-0">
                  {active ? 'Selected' : lang.code}
                </span>
              </button>
            );
          })}
          {filteredLanguages.length === 0 && (
            <p className="py-6 text-center text-sm text-[#7f9ab8]">
              No languages match "{langSearch}".
            </p>
          )}
        </div>
      </section>

      {/* Voice, Profile, Display & Data */}
      <div className="space-y-5">
        <section className="rounded-2xl border border-[#94c8e6]/15 bg-[#0b1221]/82 p-5 space-y-4">
          <div>
            <h2 className="font-display font-semibold text-lg text-white">Voice & Expression</h2>
            <p className="text-[13px] text-[#8ba5c2] mt-0.5">
              Customize expressive voice tone presets, speed, and automatic spoken replies.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#8ba5c2] mb-1.5">
                Voice tone preset
              </label>
              <select
                value={settings.voiceTone}
                onChange={(e) => onChangeSettings({ voiceTone: e.target.value as VoiceTone })}
                className="w-full h-11 px-3 rounded-xl bg-[#070d19] border border-[#94c8e6]/18 text-sm text-[#eef6ff] focus:outline-none focus:border-cyan-400/60"
              >
                <option value="soft">Soft Gentle</option>
                <option value="laugh">Playful Laugh</option>
                <option value="cry">Tearful Whisper</option>
                <option value="think">Thoughtful Slow</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#8ba5c2] mb-1.5">
                Preferred voice
              </label>
              <select
                value={settings.voiceGender}
                onChange={(e) => onChangeSettings({ voiceGender: e.target.value as VoiceGender })}
                className="w-full h-11 px-3 rounded-xl bg-[#070d19] border border-[#94c8e6]/18 text-sm text-[#eef6ff] focus:outline-none focus:border-cyan-400/60"
              >
                <option value="female">Female Natural</option>
                <option value="male">Male Natural</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#8ba5c2] mb-1.5">
              Base speech speed ({settings.speechRate.toFixed(2)}×)
            </label>
            <div className="h-11 px-3 rounded-xl bg-[#070d19] border border-[#94c8e6]/18 flex items-center">
              <input
                type="range"
                min="0.7"
                max="1.35"
                step="0.05"
                value={settings.speechRate}
                onChange={(e) => onChangeSettings({ speechRate: Number(e.target.value) })}
                aria-label="Speech rate"
                className="w-full accent-cyan-400"
              />
            </div>
          </div>

          {rankedVoices.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-[#8ba5c2] mb-1.5">
                Specific device voice (optional)
              </label>
              <select
                value={settings.voiceUri}
                onChange={(e) => onChangeSettings({ voiceUri: e.target.value })}
                className="w-full h-11 px-3 rounded-xl bg-[#070d19] border border-[#94c8e6]/18 text-sm text-[#eef6ff] focus:outline-none focus:border-cyan-400/60"
              >
                <option value="">Automatic match for language</option>
                {rankedVoices.slice(0, 40).map((voice, idx) => (
                  <option
                    key={`${voice.voiceURI || voice.name}::${voice.lang}::${idx}`}
                    value={voice.voiceURI}
                  >
                    {voice.name} ({voice.lang})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span className="text-sm text-[#dcebfb]">Auto-speak new replies</span>
              <button
                type="button"
                role="switch"
                aria-checked={settings.autoSpeak}
                onClick={() => onChangeSettings({ autoSpeak: !settings.autoSpeak })}
                className={`w-12 h-7 rounded-full transition-colors p-1 flex items-center ${
                  settings.autoSpeak ? 'bg-cyan-400 justify-end' : 'bg-white/15 justify-start'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-[#050912] block" />
              </button>
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span className="text-sm text-[#dcebfb]">Autonomous Self-Ask reflections</span>
              <button
                type="button"
                role="switch"
                aria-checked={settings.selfAskEnabled}
                onClick={() => onChangeSettings({ selfAskEnabled: !settings.selfAskEnabled })}
                className={`w-12 h-7 rounded-full transition-colors p-1 flex items-center ${
                  settings.selfAskEnabled ? 'bg-amber-400 justify-end' : 'bg-white/15 justify-start'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-[#050912] block" />
              </button>
            </label>
          </div>

          <button
            type="button"
            onClick={onTestVoice}
            className="w-full inline-flex items-center justify-center gap-2 h-11 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-[#031018] text-sm font-semibold transition-colors"
          >
            <Volume2 className="w-4 h-4" />
            Test voice tone
          </button>
        </section>

        <section className="rounded-2xl border border-[#94c8e6]/15 bg-[#0b1221]/82 p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display font-semibold text-lg text-white">
              Profile, Display & Data
            </h2>
            <button
              type="button"
              onClick={onOpenProfile}
              className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg border border-[#94c8e6]/18 bg-white/[0.04] hover:bg-white/[0.08] text-xs font-medium text-[#eef6ff] transition-colors whitespace-nowrap"
            >
              <User className="w-3.5 h-3.5 text-cyan-300" />
              {profile.name || 'Edit profile'}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#8ba5c2] mb-1.5">
                Default avatar
              </label>
              <select
                value={settings.defaultAvatarStyle}
                onChange={(e) =>
                  onChangeSettings({ defaultAvatarStyle: e.target.value as AvatarStyle })
                }
                className="w-full h-11 px-3 rounded-xl bg-[#070d19] border border-[#94c8e6]/18 text-sm text-[#eef6ff] focus:outline-none focus:border-cyan-400/60"
              >
                <option value="lady">Hologram Lady</option>
                <option value="globe">Holographic Globe</option>
                <option value="wave">Harmonic Wave</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#8ba5c2] mb-1.5">
                Particle density
              </label>
              <select
                value={settings.particleDensity}
                onChange={(e) =>
                  onChangeSettings({
                    particleDensity: e.target.value as 'standard' | 'dense',
                  })
                }
                className="w-full h-11 px-3 rounded-xl bg-[#070d19] border border-[#94c8e6]/18 text-sm text-[#eef6ff] focus:outline-none focus:border-cyan-400/60"
              >
                <option value="standard">Standard</option>
                <option value="dense">Dense</option>
              </select>
            </div>
          </div>

          <button
            type="button"
            onClick={onRequestNotifications}
            disabled={notifPermission === 'granted' || notifPermission === 'unsupported'}
            className="w-full inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl border border-cyan-400/25 bg-cyan-400/10 hover:bg-cyan-400/18 disabled:opacity-65 text-sm font-medium text-cyan-100 transition-colors"
          >
            <Bell className="w-4 h-4" />
            {notifStatusText}
          </button>

          <div className="flex flex-wrap gap-2.5 pt-1">
            <button
              type="button"
              onClick={onExportData}
              className="flex-1 min-w-[150px] inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl border border-[#94c8e6]/20 bg-white/[0.04] hover:bg-white/[0.08] text-sm font-medium text-[#eef6ff] transition-colors"
            >
              <Download className="w-4 h-4" />
              Export backup
            </button>

            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="flex-1 min-w-[150px] inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl border border-rose-400/25 bg-rose-500/10 hover:bg-rose-500/18 text-sm font-medium text-rose-200 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                Reset local data
              </button>
            ) : (
              <div className="flex-1 min-w-[180px] flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClearAllData();
                    setConfirmReset(false);
                  }}
                  className="flex-1 h-11 px-3 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-sm font-semibold transition-colors"
                >
                  Confirm reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="h-11 px-3 rounded-xl border border-[#94c8e6]/20 text-sm text-[#dcebfb] hover:bg-white/[0.06]"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
