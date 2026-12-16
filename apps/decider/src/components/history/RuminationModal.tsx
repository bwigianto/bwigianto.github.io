import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useDecisions } from '../../context/DecisionContext';
import { FINISH_QUALITY_LABELS, type QueueItem } from '../../types/decision';

interface RuminationModalProps {
  item: QueueItem | null;
  onClose: () => void;
}

export function RuminationModal({ item, onClose }: RuminationModalProps) {
  const { recordClosureRep, reopenCompletedItem } = useDecisions();
  const [showReopen, setShowReopen] = useState(false);
  const [newFactReason, setNewFactReason] = useState('');
  const [justHeldLine, setJustHeldLine] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setShowReopen(false);
    setNewFactReason('');
    setJustHeldLine(false);
    setIsSubmitting(false);
  }, [item?.id]);

  if (!item) return null;

  const isDecision = item.kind === 'decision';
  const canReopen = newFactReason.trim().length >= 5 && !isSubmitting;

  const handleHoldTheLine = async () => {
    setIsSubmitting(true);
    try {
      await recordClosureRep(item.id);
      setJustHeldLine(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReopen = async () => {
    if (!canReopen) return;
    setIsSubmitting(true);
    try {
      await reopenCompletedItem(item.id, newFactReason.trim());
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rumination-modal-title"
    >
      <div className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="rumination-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Second-Guess Interceptor
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Is this a concrete new fact, or just post-closure doubt?
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-5 px-6 py-5">
          {/* Original Snapshot */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Original {isDecision ? 'Decision Snapshot' : 'Task Snapshot'}
              </span>
              {(item.closureReps || 0) > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                  <ShieldCheck className="h-3 w-3" />
                  {item.closureReps} Closure {item.closureReps === 1 ? 'Rep' : 'Reps'}
                </span>
              )}
            </div>
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {item.title}
            </p>

            {isDecision ? (
              <div className="mt-3 space-y-2 text-xs">
                {item.chosenOptionLabel && (
                  <div className="rounded-lg bg-white px-3 py-2 dark:bg-slate-900">
                    <span className="font-medium text-slate-500 dark:text-slate-400">
                      Chosen option:{' '}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {item.chosenOptionLabel}
                    </span>
                  </div>
                )}
                {item.acceptedTradeoff && (
                  <div className="rounded-lg bg-white px-3 py-2 dark:bg-slate-900">
                    <span className="font-medium text-slate-500 dark:text-slate-400">
                      Accepted trade-off:{' '}
                    </span>
                    <span className="text-slate-700 dark:text-slate-300">
                      {item.acceptedTradeoff}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-3 space-y-2 text-xs">
                {item.taskFinishQuality && (
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium ${FINISH_QUALITY_LABELS[item.taskFinishQuality].badgeClass}`}
                  >
                    {FINISH_QUALITY_LABELS[item.taskFinishQuality].label}
                  </span>
                )}
                {item.goodEnoughBar && (
                  <div className="rounded-lg bg-white px-3 py-2 dark:bg-slate-900">
                    <span className="font-medium text-slate-500 dark:text-slate-400">
                      Good-Enough bar:{' '}
                    </span>
                    <span className="text-slate-700 dark:text-slate-300">
                      {item.goodEnoughBar}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Primary Hold-the-Line CTA or Feedback */}
          {justHeldLine ? (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-center">
              <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">
                <Sparkles className="h-5 w-5" />
              </div>
              <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-200">
                Closure Rep Logged! (+1)
              </p>
              <p className="mt-1 text-xs text-emerald-700/90 dark:text-emerald-300/90">
                You resisted reopening on noise. That strengthens your closure muscle.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Back to History
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleHoldTheLine}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-500 disabled:opacity-60"
            >
              <ShieldCheck className="h-4 w-4" />
              It&apos;s Doubt — Hold the Line (+1 Closure Rep)
            </button>
          )}

          {/* Secondary Collapsible Reopen Path */}
          {!justHeldLine && (
            <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowReopen((prev) => !prev)}
                className="flex w-full items-center justify-between text-xs font-medium text-slate-500 transition hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
              >
                <span>A concrete new fact actually changed</span>
                {showReopen ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </button>

              {showReopen && (
                <div className="mt-3 space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-3.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    What specific new fact wasn&apos;t known when you closed this?
                  </label>
                  <textarea
                    rows={2}
                    value={newFactReason}
                    onChange={(e) => setNewFactReason(e.target.value)}
                    placeholder="e.g., Vendor changed pricing by 40%, or stakeholder updated the hard requirement..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Requires at least 5 characters to unlock.
                    </span>
                    <button
                      type="button"
                      disabled={!canReopen}
                      onClick={handleReopen}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-500 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Unlock &amp; Return to Queue
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default RuminationModal;
