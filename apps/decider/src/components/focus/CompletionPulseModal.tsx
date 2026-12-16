import { useEffect, useState } from 'react';
import { CheckCircle2, Scale, X } from 'lucide-react';
import { useDecisions } from '../../context/DecisionContext';
import { FINISH_QUALITY_LABELS, type TaskFinishQuality } from '../../types/decision';

const FINISH_QUALITIES: TaskFinishQuality[] = [
  'good-enough',
  'over-polished',
  'rushed-corners',
];

export function CompletionPulseModal() {
  const {
    items,
    completionTargetId,
    setCompletionTargetId,
    completeTaskWithPulse,
    sealDecisionWithSnapshot,
  } = useDecisions();

  const target = completionTargetId
    ? items.find((i) => i.id === completionTargetId) ?? null
    : null;

  // Task completion state
  const [finishQuality, setFinishQuality] = useState<TaskFinishQuality>('good-enough');
  const [taskNote, setTaskNote] = useState('');

  // Decision seal state
  const [chosenOption, setChosenOption] = useState('');
  const [acceptedTradeoff, setAcceptedTradeoff] = useState('');
  const [predictedConfidence, setPredictedConfidence] = useState(75);
  const [predictedAnxiety, setPredictedAnxiety] = useState(4);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!target) return;
    setFinishQuality('good-enough');
    setTaskNote('');
    setChosenOption(target.chosenOptionLabel || target.options[0]?.label || '');
    setAcceptedTradeoff(target.acceptedTradeoff || '');
    setPredictedConfidence(target.predictedConfidence ?? 75);
    setPredictedAnxiety(target.predictedAnxietyOrUrgency ?? 4);
    setIsSubmitting(false);
  }, [target]);

  if (!target) return null;

  const handleClose = () => {
    if (!isSubmitting) setCompletionTargetId(null);
  };

  const handleCompleteTask = async () => {
    setIsSubmitting(true);
    try {
      await completeTaskWithPulse(target.id, finishQuality, taskNote.trim() || undefined);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSealDecision = async () => {
    if (!chosenOption.trim()) return;
    setIsSubmitting(true);
    try {
      await sealDecisionWithSnapshot(target.id, {
        chosenOptionLabel: chosenOption.trim(),
        acceptedTradeoff: acceptedTradeoff.trim() || undefined,
        predictedConfidence,
        predictedAnxietyOrUrgency: predictedAnxiety,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const actualDisplay = target.actualMinutes > 0 ? target.actualMinutes : target.estimatedMinutes;
  const overrun = actualDisplay > target.initialEstimatedMinutes;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={target.kind === 'task' ? 'Complete Task Pulse' : 'Seal Decision Snapshot'}
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                target.kind === 'task'
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
              }`}
            >
              {target.kind === 'task' ? (
                <CheckCircle2 className="h-5 w-5" />
              ) : (
                <Scale className="h-5 w-5" />
              )}
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {target.kind === 'task' ? 'Complete Task Pulse' : 'Seal Decision Snapshot'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">{target.title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {target.kind === 'task' ? (
          <div className="mt-5 space-y-4">
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                  Initial Est
                </div>
                <div className="mt-0.5 text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {target.initialEstimatedMinutes}m
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                  Actual Logged
                </div>
                <div
                  className={`mt-0.5 text-lg font-bold tabular-nums ${
                    overrun
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {actualDisplay}m
                </div>
              </div>
            </div>

            {target.goodEnoughBar && (
              <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] px-3 py-2 text-xs text-slate-700 dark:text-slate-300">
                <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                  &ldquo;Good Enough&rdquo; Bar:{' '}
                </span>
                {target.goodEnoughBar}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                How did you finish?
              </label>
              <div className="mt-2 grid gap-2">
                {FINISH_QUALITIES.map((quality) => {
                  const meta = FINISH_QUALITY_LABELS[quality];
                  const active = finishQuality === quality;
                  return (
                    <button
                      key={quality}
                      type="button"
                      onClick={() => setFinishQuality(quality)}
                      className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-sm font-medium transition ${
                        active
                          ? 'border-emerald-500 bg-emerald-500/10 text-slate-900 dark:text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span>{meta.label}</span>
                      <span
                        className={`h-3.5 w-3.5 rounded-full border-2 ${
                          active
                            ? 'border-emerald-500 bg-emerald-500'
                            : 'border-slate-300 dark:border-slate-600'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label
                htmlFor="completion-task-note"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
              >
                Optional Note
              </label>
              <input
                id="completion-task-note"
                type="text"
                value={taskNote}
                onChange={(e) => setTaskNote(e.target.value)}
                placeholder="Any takeaway for next time?"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={handleClose}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleCompleteTask()}
                disabled={isSubmitting}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
              >
                Complete Task ✓
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Chosen Option
              </label>
              {target.options.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {target.options.map((opt) => {
                    const active = chosenOption === opt.label;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setChosenOption(opt.label)}
                        className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                          active
                            ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-200'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              )}
              <input
                type="text"
                value={chosenOption}
                onChange={(e) => setChosenOption(e.target.value)}
                placeholder="Type or select the chosen path..."
                className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="decision-tradeoff"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
              >
                Accepted Trade-off (Optional)
              </label>
              <input
                id="decision-tradeoff"
                type="text"
                value={acceptedTradeoff}
                onChange={(e) => setAcceptedTradeoff(e.target.value)}
                placeholder="What downside are you consciously accepting?"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <span>Predicted Confidence</span>
                  <span className="tabular-nums text-amber-600 dark:text-amber-400">
                    {predictedConfidence}%
                  </span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={100}
                  step={5}
                  value={predictedConfidence}
                  onChange={(e) => setPredictedConfidence(Number(e.target.value))}
                  className="mt-2 w-full accent-amber-500"
                />
                <div className="mt-1 flex justify-between text-[10px] text-slate-400">
                  <span>50% Coin-flip</span>
                  <span>100% Certain</span>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <span>Current Worry / Urgency</span>
                  <span className="tabular-nums text-rose-600 dark:text-rose-400">
                    {predictedAnxiety}/10
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={10}
                  step={1}
                  value={predictedAnxiety}
                  onChange={(e) => setPredictedAnxiety(Number(e.target.value))}
                  className="mt-2 w-full accent-rose-500"
                />
                <div className="mt-1 flex justify-between text-[10px] text-slate-400">
                  <span>0 Calm</span>
                  <span>10 Intense</span>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={handleClose}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSealDecision()}
                disabled={isSubmitting || !chosenOption.trim()}
                className="rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
              >
                Seal Decision ✓
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default CompletionPulseModal;
