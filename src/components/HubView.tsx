import { useEffect, useState } from 'react';
import {
  RefreshCw,
  Plus,
  Trash2,
  CheckCircle2,
  Circle,
  Play,
  Pause,
  ExternalLink,
  Volume2,
  Clock,
  Bell,
} from 'lucide-react';
import { ambientAudio, SOUNDSCAPE_PRESETS, type SoundscapeId } from '../utils/audio';
import { SelfHelpPanel } from './SelfHelpPanel';
import type {
  DailyPick,
  MemoryItem,
  ReminderItem,
  TodoItem,
  TodoKind,
  TodoPriority,
} from '../types';

interface HubViewProps {
  picks: DailyPick[];
  todos: TodoItem[];
  reminders: ReminderItem[];
  memories: MemoryItem[];
  languageCode: string;
  languageLabel: string;
  onUpdatePicks: (picks: DailyPick[]) => void;
  onAddTodo: (text: string, kind: TodoKind, priority: TodoPriority) => void;
  onToggleTodo: (id: string) => void;
  onDeleteTodo: (id: string) => void;
  onClearDoneTodos: () => void;
  onAddReminder: (title: string, delaySeconds: number) => void;
  onDeleteReminder: (id: string) => void;
  onSpeakText: (text: string) => void;
}

function formatCountdown(targetMs: number, nowMs: number): string {
  const diff = Math.max(0, Math.ceil((targetMs - nowMs) / 1000));
  const mins = Math.floor(diff / 60);
  const secs = diff % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function HubView({
  picks,
  todos,
  reminders,
  memories,
  languageCode,
  languageLabel,
  onUpdatePicks,
  onAddTodo,
  onToggleTodo,
  onDeleteTodo,
  onClearDoneTodos,
  onAddReminder,
  onDeleteReminder,
  onSpeakText,
}: HubViewProps) {
  const [refreshingPicks, setRefreshingPicks] = useState(false);
  const [picksError, setPicksError] = useState<string | null>(null);

  const [todoInput, setTodoInput] = useState('');
  const [todoKind, setTodoKind] = useState<TodoKind>('task');
  const [todoPriority, setTodoPriority] = useState<TodoPriority>('medium');
  const [todoFilter, setTodoFilter] = useState<'all' | 'active' | 'done'>('all');

  const [reminderTitle, setReminderTitle] = useState('');
  const [reminderSec, setReminderSec] = useState(60);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [mediaQuery, setMediaQuery] = useState('');
  const [activeSound, setActiveSound] = useState<SoundscapeId | null>(() =>
    ambientAudio.getActiveId()
  );
  const [volume, setVolume] = useState(0.55);

  useEffect(() => {
    ambientAudio.setVolume(volume);
  }, [volume]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const handleRefreshPicks = async () => {
    setRefreshingPicks(true);
    setPicksError(null);
    try {
      const res = await fetch('/api/picks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memories,
          todos,
          languageCode,
          languageLabel,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not refresh picks.');
      }
      if (Array.isArray(data.picks) && data.picks.length > 0) {
        onUpdatePicks(data.picks);
      }
    } catch (err) {
      setPicksError(err instanceof Error ? err.message : 'Unable to refresh picks right now.');
    } finally {
      setRefreshingPicks(false);
    }
  };

  const handleAddTodo = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = todoInput.trim();
    if (!trimmed) return;
    onAddTodo(trimmed, todoKind, todoPriority);
    setTodoInput('');
  };

  const handleScheduleReminder = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = reminderTitle.trim();
    if (!trimmed) return;
    onAddReminder(trimmed, reminderSec);
    setReminderTitle('');
  };

  const toggleSoundscape = (id: SoundscapeId) => {
    if (activeSound === id) {
      ambientAudio.stop();
      setActiveSound(null);
    } else {
      ambientAudio.play(id, volume);
      setActiveSound(id);
    }
  };

  const filteredTodos = todos.filter((t) =>
    todoFilter === 'active' ? !t.done : todoFilter === 'done' ? t.done : true
  );
  const doneCount = todos.filter((t) => t.done).length;
  const activeReminderCount = reminders.filter((r) => !r.done).length;

  const encodedQuery = encodeURIComponent(mediaQuery.trim() || 'focus instrumental music');
  const youtubeHref = `https://www.youtube.com/results?search_query=${encodedQuery}`;
  const webHref = `https://www.google.com/search?q=${encodedQuery}`;

  return (
    <div className="space-y-5 animate-view-enter">
      {/* Self-Help & Calm Toolkit */}
      <SelfHelpPanel onSpeakText={onSpeakText} />

      {/* Daily Personal Picks */}
      <section className="rounded-2xl border border-[#94c8e6]/15 bg-[#0b1221]/82 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="font-display font-semibold text-lg text-white">Daily Personal Picks</h2>
            <p className="text-[13px] text-[#8ba5c2] mt-0.5">
              Actionable focus ideas shaped around your saved memories and open tasks.
            </p>
          </div>
          <button
            type="button"
            onClick={handleRefreshPicks}
            disabled={refreshingPicks}
            className="inline-flex items-center gap-2 px-3.5 h-10 rounded-xl border border-cyan-400/30 bg-cyan-400/12 hover:bg-cyan-400/20 disabled:opacity-50 text-xs font-medium text-cyan-100 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshingPicks ? 'animate-spin' : ''}`} />
            {refreshingPicks ? 'Refreshing…' : 'Refresh picks'}
          </button>
        </div>

        {picksError && <p className="text-xs text-amber-300 mb-3">{picksError}</p>}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {picks.map((pick, idx) => (
            <article
              key={`${pick.title}-${idx}`}
              className="rounded-xl border border-[#94c8e6]/12 bg-[#070d19] p-4 flex flex-col gap-1.5"
            >
              <span className="text-xs text-cyan-300/90 font-medium">
                0{idx + 1}. {pick.category}
              </span>
              <h3 className="font-display font-semibold text-[15px] text-white leading-snug">
                {pick.title}
              </h3>
              <p className="text-[13px] text-[#9eb4cc] leading-relaxed">{pick.detail}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Autonomous Reminder Queue */}
      <section className="rounded-2xl border border-[#94c8e6]/15 bg-[#0b1221]/82 p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display font-semibold text-lg text-white">
              Autonomous Reminder Queue
            </h2>
            <p className="text-[13px] text-[#8ba5c2] mt-0.5">
              Schedule spoken alerts that automatically trigger in chat and via browser notifications.
            </p>
          </div>
          <span className="text-xs text-[#8ba5c2] font-mono-num whitespace-nowrap pt-1">
            {activeReminderCount} scheduled
          </span>
        </div>

        <form onSubmit={handleScheduleReminder} className="grid grid-cols-1 sm:grid-cols-[1fr_140px_auto] gap-2.5">
          <input
            type="text"
            value={reminderTitle}
            onChange={(e) => setReminderTitle(e.target.value)}
            placeholder="Reminder (e.g. Paani peena hai, Call Zeeshan…)"
            aria-label="Reminder title"
            className="h-11 px-3.5 rounded-xl bg-[#070d19] border border-[#94c8e6]/18 text-sm text-[#eef6ff] placeholder:text-[#6f88a6] focus:outline-none focus:border-cyan-400/60"
          />
          <select
            value={reminderSec}
            onChange={(e) => setReminderSec(Number(e.target.value))}
            aria-label="Reminder delay"
            className="h-11 px-3 rounded-xl bg-[#070d19] border border-[#94c8e6]/18 text-sm text-[#dcebfb] focus:outline-none focus:border-cyan-400/60"
          >
            <option value={15}>15 sec (Test)</option>
            <option value={60}>1 min</option>
            <option value={300}>5 min</option>
            <option value={900}>15 min</option>
          </select>
          <button
            type="submit"
            disabled={!reminderTitle.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-4 h-11 rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:bg-cyan-400/30 text-[#031018] text-sm font-semibold transition-colors whitespace-nowrap"
          >
            <Bell className="w-4 h-4" />
            Schedule
          </button>
        </form>

        <div className="divide-y divide-[#94c8e6]/10">
          {reminders.length === 0 ? (
            <p className="py-5 text-center text-sm text-[#7f9ab8]">
              No reminders queued yet. Try a 15-second test alert above.
            </p>
          ) : (
            reminders.map((rem) => (
              <div key={rem.id} className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {rem.done ? (
                    <CheckCircle2 className="w-4.5 h-4.5 text-emerald-400 shrink-0" />
                  ) : (
                    <Clock className="w-4.5 h-4.5 text-cyan-300 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p
                      className={`text-sm truncate ${
                        rem.done ? 'line-through text-[#6f88a6]' : 'text-[#eef6ff]'
                      }`}
                    >
                      {rem.title}
                    </p>
                    <p className="text-[11px] text-[#7f9ab8] font-mono-num">
                      {rem.done ? 'Triggered' : `Due in ${formatCountdown(rem.runAt, nowMs)}`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteReminder(rem.id)}
                  aria-label="Delete reminder"
                  className="w-9 h-9 rounded-lg text-[#8ba5c2] hover:text-rose-300 hover:bg-rose-500/10 flex items-center justify-center shrink-0 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {/* To-Do List & Notes Sync */}
        <section className="rounded-2xl border border-[#94c8e6]/15 bg-[#0b1221]/82 p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display font-semibold text-lg text-white">To-Do List & Notes</h2>
              <p className="text-[13px] text-[#8ba5c2] mt-0.5">
                Track tasks and quick notes saved locally on your device.
              </p>
            </div>
            <span className="text-xs text-[#8ba5c2] font-mono-num whitespace-nowrap pt-1">
              {todos.length - doneCount} open · {doneCount} done
            </span>
          </div>

          <form onSubmit={handleAddTodo} className="space-y-2.5">
            <div className="flex gap-2">
              <input
                type="text"
                value={todoInput}
                onChange={(e) => setTodoInput(e.target.value)}
                placeholder="Write a new task or quick note…"
                aria-label="New task or note"
                className="flex-1 min-w-0 h-11 px-3.5 rounded-xl bg-[#070d19] border border-[#94c8e6]/18 text-sm text-[#eef6ff] placeholder:text-[#6f88a6] focus:outline-none focus:border-cyan-400/60"
              />
              <button
                type="submit"
                disabled={!todoInput.trim()}
                className="inline-flex items-center gap-1.5 px-4 h-11 rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:bg-cyan-400/30 text-[#031018] text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Add
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={todoKind}
                onChange={(e) => setTodoKind(e.target.value as TodoKind)}
                aria-label="Item type"
                className="h-9 px-3 rounded-lg bg-[#070d19] border border-[#94c8e6]/16 text-xs text-[#dcebfb] focus:outline-none focus:border-cyan-400/50"
              >
                <option value="task">Task</option>
                <option value="note">Note</option>
              </select>
              <select
                value={todoPriority}
                onChange={(e) => setTodoPriority(e.target.value as TodoPriority)}
                aria-label="Priority"
                className="h-9 px-3 rounded-lg bg-[#070d19] border border-[#94c8e6]/16 text-xs text-[#dcebfb] focus:outline-none focus:border-cyan-400/50"
              >
                <option value="low">Low priority</option>
                <option value="medium">Medium priority</option>
                <option value="high">High priority</option>
              </select>
            </div>
          </form>

          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex p-1 rounded-lg bg-[#070d19] border border-[#94c8e6]/12">
              {(['all', 'active', 'done'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setTodoFilter(mode)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors ${
                    todoFilter === mode
                      ? 'bg-cyan-400/18 text-white'
                      : 'text-[#8ba5c2] hover:text-white'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
            {doneCount > 0 && (
              <button
                type="button"
                onClick={onClearDoneTodos}
                className="text-xs text-[#8ba5c2] hover:text-rose-300 transition-colors"
              >
                Clear completed
              </button>
            )}
          </div>

          <div className="divide-y divide-[#94c8e6]/10">
            {filteredTodos.length === 0 ? (
              <p className="py-7 text-center text-sm text-[#7f9ab8]">
                {todos.length === 0 ? 'Your list is clear. Add a task or note above.' : 'No items in this view.'}
              </p>
            ) : (
              filteredTodos.map((item) => (
                <div key={item.id} className="py-3 flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onToggleTodo(item.id)}
                    className="flex items-start gap-3 text-left flex-1 min-w-0 group"
                  >
                    {item.done ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <Circle className="w-5 h-5 text-[#6f88a6] group-hover:text-cyan-300 shrink-0 mt-0.5 transition-colors" />
                    )}
                    <div className="min-w-0">
                      <p
                        className={`text-sm leading-snug break-words ${
                          item.done ? 'line-through text-[#6f88a6]' : 'text-[#eef6ff]'
                        }`}
                      >
                        {item.text}
                      </p>
                      <p className="text-[11px] text-[#7f9ab8] mt-0.5">
                        {item.kind === 'note' ? 'Note' : 'Task'}
                        <span aria-hidden="true"> · </span>
                        {item.priority === 'high'
                          ? 'High priority'
                          : item.priority === 'low'
                            ? 'Low priority'
                            : 'Medium priority'}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteTodo(item.id)}
                    aria-label="Delete task"
                    className="w-9 h-9 rounded-lg text-[#8ba5c2] hover:text-rose-300 hover:bg-rose-500/10 flex items-center justify-center shrink-0 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Life line Player */}
        <section className="rounded-2xl border border-[#94c8e6]/15 bg-[#0b1221]/82 p-5 space-y-5">
          <div>
            <h2 className="font-display font-semibold text-lg text-white">Life line Player</h2>
            <p className="text-[13px] text-[#8ba5c2] mt-0.5">
              Play built-in focus soundscapes or launch quick audio and video searches.
            </p>
          </div>

          <div className="space-y-2">
            {SOUNDSCAPE_PRESETS.map((preset) => {
              const isPlaying = activeSound === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => toggleSoundscape(preset.id)}
                  className={`w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-left transition-colors min-h-[56px] ${
                    isPlaying
                      ? 'border-cyan-400/45 bg-cyan-400/12 text-white'
                      : 'border-[#94c8e6]/12 bg-[#070d19] hover:border-[#94c8e6]/25 text-[#dcebfb]'
                  }`}
                >
                  <div>
                    <p className="text-sm font-medium">{preset.title}</p>
                    <p className="text-xs text-[#8ba5c2]">{preset.subtitle}</p>
                  </div>
                  <span
                    className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                      isPlaying ? 'bg-cyan-400 text-[#031018]' : 'bg-white/[0.06] text-cyan-300'
                    }`}
                  >
                    {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3 pt-1">
            <Volume2 className="w-4 h-4 text-[#8ba5c2] shrink-0" />
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              aria-label="Ambient player volume"
              className="flex-1 accent-cyan-400"
            />
            <span className="text-xs text-[#8ba5c2] font-mono-num w-9 text-right">
              {Math.round(volume * 100)}%
            </span>
          </div>

          <div className="pt-4 border-t border-[#94c8e6]/10 space-y-3">
            <h3 className="text-sm font-medium text-[#dcebfb]">Quick Media Search</h3>
            <input
              type="text"
              value={mediaQuery}
              onChange={(e) => setMediaQuery(e.target.value)}
              placeholder="Song, naat, podcast, or video name…"
              aria-label="Media search query"
              className="w-full h-11 px-3.5 rounded-xl bg-[#070d19] border border-[#94c8e6]/18 text-sm text-[#eef6ff] placeholder:text-[#6f88a6] focus:outline-none focus:border-cyan-400/60"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <a
                href={youtubeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-[#031018] text-sm font-semibold transition-colors whitespace-nowrap"
              >
                YouTube
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href={webHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl border border-[#94c8e6]/20 bg-white/[0.04] hover:bg-white/[0.08] text-[#eef6ff] text-sm font-medium transition-colors whitespace-nowrap"
              >
                Web Search
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
