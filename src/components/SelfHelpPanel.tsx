import { useEffect, useState } from 'react';
import {
  Wind,
  Play,
  Square,
  CheckCircle2,
  Circle,
  Sparkles,
  Volume2,
  HeartHandshake,
  RotateCcw,
} from 'lucide-react';

interface SelfHelpPanelProps {
  onSpeakText: (text: string) => void;
}

const BREATH_PHASES = [
  { label: 'Inhale slowly', seconds: 4, color: 'text-cyan-300', ring: 'border-cyan-400/70 scale-105' },
  { label: 'Hold gently', seconds: 4, color: 'text-violet-300', ring: 'border-violet-400/70 scale-105' },
  { label: 'Exhale softly', seconds: 6, color: 'text-emerald-300', ring: 'border-emerald-400/70 scale-95' },
] as const;

const GROUNDING_STEPS = [
  { count: '5', label: 'Five things you can see right now' },
  { count: '4', label: 'Four things you can physically touch' },
  { count: '3', label: 'Three gentle sounds you can hear' },
  { count: '2', label: 'Two scents around you right now' },
  { count: '1', label: 'One calm truth or small thing you are grateful for' },
];

const AFFIRMATIONS = [
  'Main dheere dheere saans le raha/rahi hoon. Har mushkil waqt guzar jata hai, aur main sambhal sakta/sakti hoon.',
  'Ek waqt par sirf ek chhota qadam. Mujhe aaj sab kuch perfect nahi karna, sirf aage barhna hai.',
  'Mera sukoon zaroori hai. Main apne dimagh ko thoda aaram de sakta/sakti hoon.',
  'Jo mere control mein hai, us par focus karunga/karungi; baaki waqt aur Allah ke hawale.',
  'You have already survived every hard day before today. Breathe, slow down, and give yourself kindness.',
];

export function SelfHelpPanel({ onSpeakText }: SelfHelpPanelProps) {
  const [breathing, setBreathing] = useState(false);
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [secsLeft, setSecsLeft] = useState<number>(BREATH_PHASES[0].seconds);
  const [cycles, setCycles] = useState(0);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [affirmationIdx, setAffirmationIdx] = useState(0);

  useEffect(() => {
    if (!breathing) return;
    const id = window.setInterval(() => {
      setSecsLeft((prev) => {
        if (prev > 1) return prev - 1;
        setPhaseIdx((curPhase) => {
          const next = (curPhase + 1) % BREATH_PHASES.length;
          if (next === 0) setCycles((c) => c + 1);
          setSecsLeft(BREATH_PHASES[next].seconds);
          return next;
        });
        return prev;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [breathing]);

  const toggleBreathing = () => {
    if (breathing) {
      setBreathing(false);
      setPhaseIdx(0);
      setSecsLeft(BREATH_PHASES[0].seconds);
    } else {
      setPhaseIdx(0);
      setSecsLeft(BREATH_PHASES[0].seconds);
      setBreathing(true);
    }
  };

  const nextAffirmation = () => {
    setAffirmationIdx((i) => (i + 1) % AFFIRMATIONS.length);
  };

  const currentPhase = BREATH_PHASES[phaseIdx];
  const currentAffirmation = AFFIRMATIONS[affirmationIdx];

  return (
    <section className="rounded-2xl border border-[#94c8e6]/15 bg-[#0b1221]/82 p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display font-semibold text-lg text-white flex items-center gap-2">
            <HeartHandshake className="w-5 h-5 text-emerald-300" />
            Self-Help &amp; Calm Toolkit
          </h2>
          <p className="text-[13px] text-[#8ba5c2] mt-0.5">
            Guided breathing, grounding steps, and gentle reminders whenever you feel stressed or tired.
          </p>
        </div>
        <span className="text-xs text-emerald-300 font-mono-num whitespace-nowrap pt-1">
          {cycles} breath {cycles === 1 ? 'cycle' : 'cycles'}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Guided 4-4-6 Breathing */}
        <div className="rounded-xl border border-[#94c8e6]/12 bg-[#070d19] p-4 flex flex-col items-center text-center gap-3.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#b5cbe2]">
            <Wind className="w-3.5 h-3.5 text-cyan-300" />
            4-4-6 Calm Breathing
          </div>
          <div
            className={`w-28 h-28 rounded-full border-2 flex flex-col items-center justify-center transition-transform duration-1000 ${
              breathing ? currentPhase.ring : 'border-[#94c8e6]/25 scale-100'
            }`}
          >
            <span className="font-mono-num text-2xl font-semibold text-white">
              {breathing ? `${secsLeft}s` : '4·4·6'}
            </span>
            <span className={`text-[11px] font-medium mt-0.5 ${breathing ? currentPhase.color : 'text-[#8ba5c2]'}`}>
              {breathing ? currentPhase.label : 'Ready'}
            </span>
          </div>
          <button
            type="button"
            onClick={toggleBreathing}
            className={`inline-flex items-center gap-2 px-5 h-10 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
              breathing
                ? 'bg-rose-500/20 border border-rose-400/50 text-rose-100 hover:bg-rose-500/30'
                : 'bg-emerald-400 text-[#031018] hover:bg-emerald-300'
            }`}
          >
            {breathing ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            {breathing ? 'Stop breathing' : 'Start breathing'}
          </button>
        </div>

        {/* 5-4-3-2-1 Grounding */}
        <div className="rounded-xl border border-[#94c8e6]/12 bg-[#070d19] p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#b5cbe2]">5-4-3-2-1 Grounding Exercise</span>
            <button
              type="button"
              onClick={() => setChecked({})}
              className="inline-flex items-center gap-1 text-[11px] text-[#8ba5c2] hover:text-cyan-300 transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          </div>
          <div className="space-y-1.5">
            {GROUNDING_STEPS.map((step) => {
              const isDone = Boolean(checked[step.count]);
              return (
                <button
                  key={step.count}
                  type="button"
                  onClick={() => setChecked((prev) => ({ ...prev, [step.count]: !prev[step.count] }))}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-white/[0.04] text-left transition-colors"
                >
                  {isDone ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <Circle className="w-4 h-4 text-[#6f88a6] shrink-0" />
                  )}
                  <span className="font-mono-num text-xs font-semibold text-cyan-300 w-3 shrink-0">
                    {step.count}
                  </span>
                  <span className={`text-xs leading-snug ${isDone ? 'line-through text-[#6f88a6]' : 'text-[#dcebfb]'}`}>
                    {step.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Gentle Affirmation + Voice Playback */}
      <div className="rounded-xl border border-cyan-400/18 bg-[#0e1b30]/75 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-sm text-[#e8f4ff] leading-relaxed flex-1">{currentAffirmation}</p>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onSpeakText(currentAffirmation)}
            className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-lg border border-cyan-400/35 bg-cyan-400/14 text-xs font-medium text-cyan-100 hover:bg-cyan-400/22 transition-colors whitespace-nowrap"
          >
            <Volume2 className="w-3.5 h-3.5" />
            Listen
          </button>
          <button
            type="button"
            onClick={nextAffirmation}
            className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-lg border border-[#94c8e6]/20 bg-white/[0.04] text-xs font-medium text-[#dcebfb] hover:bg-white/[0.08] transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            Next tip
          </button>
        </div>
      </div>

      <p className="text-[11.5px] text-[#7f9ab8]">
        If you ever feel deeply overwhelmed, please reach out to a trusted friend, family member, or local support helpline.
      </p>
    </section>
  );
}
