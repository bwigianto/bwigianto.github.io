import { useEffect, useState } from 'react';
import { CheckCircle2, Scale, Sparkles, X } from 'lucide-react';
import { useDecisions } from '../../context/DecisionContext';
import {
  LUCK_LABELS,
  type LuckAttribution,
  type OutcomeReview,
} from '../../types/decision';

const SCORE_OPTIONS: {
  value: OutcomeReview['outcomeScore'];
  label: string;
  activeClass: string;
}[] = [
  {
    value: -2,
    label: '-2 Major Regret',
    activeClass: 'border-rose-500 bg-rose-500/15 text-rose-700 dark:text-rose-300',
  },
  {
    value: -1,
    label: '-1 Minor Regret',
    activeClass: 'border-orange-500 bg-orange-500/15 text-orange-700 dark:text-orange-300',
  },
  {
    value: 0,
    label: '0 Neutral',
    activeClass: 'border-slate-500 bg-slate-500/15 text-slate-800 dark:text-slate-200',
  },
  {
    value: 1,
    label: '+1 Good',
    activeClass: 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300',
  },
  {
    value: 2,
    label: '+2 Great',
    activeClass: 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  },
];

const LUCK_ORDER: LuckAttribution[] = [
  'earned-reward',
  'bad-luck',
  'dumb-luck',
  'lesson-learned',
];

export function OutcomeCheckInModal() {
  const { checkInTargetId, setCheckInTargetId, items, submitOutcomeReview } = useDecisions();
  const targetItem = items.find((i) => i.id === checkInTargetId) ?? null;

  const [outcomeScore, setOutcomeScore] = useState<OutcomeReview['outcomeScore']>(1);
  const [actualRegret, setActualRegret] = useState<number>(2);
  const [attribution, setAttribution] = useState<LuckAttribution>('earned-reward');
  const [waitingCostRealized, setWaitingCostRealized] = useState<boolean>(false);
  const [reflectionNote, setReflectionNote] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!targetItem) return;
    if (targetItem.outcomeReview) {
      setOutcomeScore(targetItem.outcomeReview.outcomeScore);
      setActualRegret(targetItem.outcomeReview.actualRegret);
      setAttribution(targetItem.outcomeReview.attribution);
      setWaitingCostRealized(Boolean(targetItem.outcomeReview.waitingCostRealized));
      setReflectionNote(targetItem.outcomeReview.reflectionNote || '');
    } else {
      setOutcomeScore(1);
      setActualRegret(2);
      setAttribution('earned-reward');
      setWaitingCostRealized(false);
      setReflectionNote('');
    }
    setIsSaving(false);
  }, [targetItem?.id]);

  if (!targetItem) return null;

  const wasParked = Boolean(targetItem.parkedReason || targetItem.unparkLabel);
  const predictedWorry =
    typeof targetItem.predictedAnxietyOrUrgency === 'number'
      ? targetItem.predictedAnxietyOrUrgency
      : null;
  const fearDelta = predictedWorry !== null ? predictedWorry - actualRegret : null;

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const review: OutcomeReview = {
        reviewedAt: new Date().toISOString(),
        outcomeScore,
        actualRegret,
        attribution,
        waitingCostRealized: wasParked ? waitingCostRealized : undefined,
        reflectionNote: reflectionNote.trim(),
      };
      await submitOutcomeReview(targetItem.id, review);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="outcome-checkin-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="outcome-checkin-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                15-Second Outcome Check-In
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Calibrate Fear vs. Reality and separate process from luck.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCheckInTargetId(null)}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Close check-in modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="space-y-5 overflow-y-auto px-6 py-5">
          {/* Decision Context Snapshot */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              <Scale className="h-3.5 w-3.5" />
              Decision Snapshot
            </div>
            <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {targetItem.title}
            </p>
            {targetItem.chosenOptionLabel && (
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Chosen:{' '}
                <strong className="text-slate-800 dark:text-slate-200">
                  {targetItem.chosenOptionLabel}
                </strong>
              </p>
            )}
          </div>

          {/* 1. Outcome Score Pills */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              1. How did the outcome turn out?
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {SCORE_OPTIONS.map((opt) => {
                const selected = outcomeScore === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setOutcomeScore(opt.value)}
                    className={`rounded-xl border px-2.5 py-2 text-center text-xs font-semibold transition ${
                      selected
                        ? opt.activeClass
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400 dark:hover:bg-slate-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Actual Regret Slider with Live Fear-vs-Reality Delta */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="actual-regret-slider"
                className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400"
              >
                2. Actual Regret (0–10)
              </label>
              <div className="flex items-center gap-2 text-xs">
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {actualRegret}/10
                </span>
                {fearDelta !== null && (
                  <span
                    className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                      fearDelta > 0
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : fearDelta < 0
                          ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {fearDelta > 0
                      ? `${fearDelta} pts less than initial worry (${predictedWorry}/10)`
                      : fearDelta < 0
                        ? `${Math.abs(fearDelta)} pts more than initial worry (${predictedWorry}/10)`
                        : `Matched initial worry (${predictedWorry}/10)`}
                  </span>
                )}
              </div>
            </div>
            <input
              id="actual-regret-slider"
              type="range"
              min={0}
              max={10}
              step={1}
              value={actualRegret}
              onChange={(e) => setActualRegret(Number(e.target.value))}
              className="w-full accent-indigo-600"
            />
            <div className="flex justify-between text-[11px] text-slate-400">
              <span>0 — Zero regret</span>
              <span>5 — Mildly annoying</span>
              <span>10 — Deep regret</span>
            </div>
          </div>

          {/* 3. Process vs Luck 2x2 */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              3. Process vs. Luck Attribution
            </label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {LUCK_ORDER.map((key) => {
                const meta = LUCK_LABELS[key];
                const selected = attribution === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setAttribution(key)}
                    className={`rounded-xl border p-3 text-left transition ${
                      selected
                        ? 'border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-500/30'
                        : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:hover:bg-slate-800/80'
                    }`}
                  >
                    <div className={`text-xs font-semibold ${meta.tone}`}>{meta.label}</div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {meta.subtitle}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Waiting-Cost Toggle if Item was Parked */}
          {wasParked && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div>
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Did parking this item cause a real waiting cost?
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Helps calibrate whether &ldquo;Park on Purpose&rdquo; paid off.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={waitingCostRealized}
                onClick={() => setWaitingCostRealized((prev) => !prev)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
                  waitingCostRealized ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${
                    waitingCostRealized ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          )}

          {/* 4. Reflection Note */}
          <div className="space-y-1.5">
            <label
              htmlFor="outcome-reflection-note"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400"
            >
              4. One-line Reflection (Optional)
            </label>
            <textarea
              id="outcome-reflection-note"
              rows={2}
              value={reflectionNote}
              onChange={(e) => setReflectionNote(e.target.value)}
              placeholder="What would you tell your past self next time a similar choice comes up?"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 px-6 py-4 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setCheckInTargetId(null)}
            className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:opacity-60"
          >
            <CheckCircle2 className="h-4 w-4" />
            Save Outcome Check-In
          </button>
        </div>
      </div>
    </div>
  );
}

export default OutcomeCheckInModal;
