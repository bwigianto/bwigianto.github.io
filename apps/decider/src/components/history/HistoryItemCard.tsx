import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Flame,
  Scale,
  ShieldCheck,
  Sparkles,
  Target,
} from 'lucide-react';
import { useDecisions } from '../../context/DecisionContext';
import {
  CATEGORY_LABELS,
  DRAG_CAUSE_LABELS,
  FINISH_QUALITY_LABELS,
  LUCK_LABELS,
  SOCIAL_CONTEXT_LABELS,
  type QueueItem,
} from '../../types/decision';

interface HistoryItemCardProps {
  item: QueueItem;
  isDueCheckIn?: boolean;
  onOpenRumination: (item: QueueItem) => void;
}

const OUTCOME_SCORE_META: Record<
  -2 | -1 | 0 | 1 | 2,
  { label: string; badgeClass: string }
> = {
  [-2]: {
    label: '-2 Major Regret',
    badgeClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30',
  },
  [-1]: {
    label: '-1 Minor Regret',
    badgeClass: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border border-orange-500/30',
  },
  [0]: {
    label: '0 Neutral / Fine',
    badgeClass: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border border-slate-500/30',
  },
  [1]: {
    label: '+1 Good',
    badgeClass: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30',
  },
  [2]: {
    label: '+2 Great',
    badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30',
  },
};

const STAKE_BADGE_CLASS: Record<QueueItem['stakeTier'], string> = {
  low: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  medium: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  high: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
};

function formatDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function HistoryItemCard({
  item,
  isDueCheckIn = false,
  onOpenRumination,
}: HistoryItemCardProps) {
  const { setCheckInTargetId } = useDecisions();
  const isDecision = item.kind === 'decision';

  const hasEstimate = item.initialEstimatedMinutes > 0;
  const multiplier = hasEstimate ? item.actualMinutes / item.initialEstimatedMinutes : null;
  const multiplierClass =
    multiplier === null
      ? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
      : multiplier <= 1.15
        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
        : multiplier <= 1.5
          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
          : 'bg-rose-500/15 text-rose-700 dark:text-rose-300';

  const fearDelta =
    item.outcomeReview && typeof item.predictedAnxietyOrUrgency === 'number'
      ? item.predictedAnxietyOrUrgency - item.outcomeReview.actualRegret
      : null;

  return (
    <article
      className={`rounded-2xl border bg-white p-5 shadow-sm transition dark:bg-slate-900 ${
        isDueCheckIn
          ? 'border-amber-500/50 ring-1 ring-amber-500/20 dark:border-amber-500/40'
          : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
      }`}
    >
      {/* Top Meta Row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                isDecision
                  ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                  : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {isDecision ? <Scale className="h-3 w-3" /> : <Target className="h-3 w-3" />}
              {isDecision ? 'Decision' : 'Task'}
            </span>

            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${STAKE_BADGE_CLASS[item.stakeTier]}`}
            >
              {item.stakeTier} stakes
            </span>

            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {CATEGORY_LABELS[item.category]}
            </span>

            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {SOCIAL_CONTEXT_LABELS[item.socialContext]}
            </span>

            {item.completedAt && (
              <span className="text-[11px] text-slate-400 dark:text-slate-500">
                • {formatDate(item.completedAt)}
              </span>
            )}
          </div>

          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {item.title}
          </h3>
        </div>

        {/* Effort Badge */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-950/60">
            <Clock className="h-3.5 w-3.5 text-slate-400" />
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              Actual {item.actualMinutes}m
            </span>
            <span className="text-slate-400">vs</span>
            <span className="text-slate-600 dark:text-slate-400">
              Initial Est {item.initialEstimatedMinutes}m
            </span>
            {multiplier !== null && (
              <span
                className={`ml-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-bold ${multiplierClass}`}
              >
                {multiplier.toFixed(1)}×
              </span>
            )}
          </div>

          {item.overtimeCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 px-2 py-1.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
              <Flame className="h-3 w-3" />
              +{item.overtimeCount} OT
            </span>
          )}
        </div>
      </div>

      {/* Body: Task vs Decision Details */}
      <div className="mt-4 space-y-3">
        {!isDecision ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              {item.taskFinishQuality && (
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${FINISH_QUALITY_LABELS[item.taskFinishQuality].badgeClass}`}
                >
                  {FINISH_QUALITY_LABELS[item.taskFinishQuality].label}
                </span>
              )}
              {item.dragCauses.map((cause) => (
                <span
                  key={cause}
                  className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300"
                >
                  <AlertTriangle className="h-3 w-3" />
                  {DRAG_CAUSE_LABELS[cause]}
                </span>
              ))}
            </div>

            {item.goodEnoughBar && (
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/50">
                <span className="font-semibold text-slate-600 dark:text-slate-400">
                  Good-Enough bar:{' '}
                </span>
                <span className="text-slate-800 dark:text-slate-200">{item.goodEnoughBar}</span>
              </div>
            )}
          </>
        ) : (
          <>
            {/* Decision Snapshot */}
            <div className="grid gap-2.5 sm:grid-cols-2">
              {item.chosenOptionLabel && (
                <div className="rounded-xl border border-indigo-500/20 bg-indigo-500/[0.06] px-3.5 py-2.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                    Chosen Option
                  </div>
                  <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {item.chosenOptionLabel}
                  </div>
                </div>
              )}

              {item.acceptedTradeoff && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/50">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Accepted Trade-off
                  </div>
                  <div className="mt-0.5 text-xs text-slate-700 dark:text-slate-300">
                    {item.acceptedTradeoff}
                  </div>
                </div>
              )}
            </div>

            {(typeof item.predictedConfidence === 'number' ||
              typeof item.predictedAnxietyOrUrgency === 'number') && (
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
                {typeof item.predictedConfidence === 'number' && (
                  <span>
                    Predicted Confidence:{' '}
                    <strong className="text-slate-900 dark:text-slate-100">
                      {item.predictedConfidence}%
                    </strong>
                  </span>
                )}
                {typeof item.predictedAnxietyOrUrgency === 'number' && (
                  <span>
                    Initial Worry:{' '}
                    <strong className="text-slate-900 dark:text-slate-100">
                      {item.predictedAnxietyOrUrgency}/10
                    </strong>
                  </span>
                )}
              </div>
            )}

            {/* Outcome Review Block */}
            {item.outcomeReview && (
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.05] p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${OUTCOME_SCORE_META[item.outcomeReview.outcomeScore].badgeClass}`}
                    >
                      {OUTCOME_SCORE_META[item.outcomeReview.outcomeScore].label}
                    </span>

                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Actual Regret:{' '}
                      <strong>{item.outcomeReview.actualRegret}/10</strong>
                      {fearDelta !== null && (
                        <span
                          className={`ml-1.5 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
                            fearDelta > 0
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : fearDelta < 0
                                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {fearDelta > 0
                            ? `${fearDelta} pts less regret than feared`
                            : fearDelta < 0
                              ? `${Math.abs(fearDelta)} pts more regret than feared`
                              : 'Matched forecast'}
                        </span>
                      )}
                    </span>
                  </div>

                  <span
                    className={`text-xs font-semibold ${LUCK_LABELS[item.outcomeReview.attribution].tone}`}
                  >
                    {LUCK_LABELS[item.outcomeReview.attribution].label}
                  </span>
                </div>

                {item.outcomeReview.reflectionNote && (
                  <p className="text-xs italic text-slate-600 dark:text-slate-300">
                    &ldquo;{item.outcomeReview.reflectionNote}&rdquo;
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Footer Actions */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5 dark:border-slate-800/80">
        <div className="flex flex-wrap items-center gap-2">
          {isDecision && (
            <button
              type="button"
              onClick={() => setCheckInTargetId(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                isDueCheckIn
                  ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                  : item.outcomeReview
                    ? 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                    : 'bg-indigo-600 text-white hover:bg-indigo-500'
              }`}
            >
              {item.outcomeReview ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {item.outcomeReview ? 'Edit Outcome Check-In' : '15s Outcome Check-In'}
            </button>
          )}

          {(item.closureReps || 0) > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              {item.closureReps} Closure {item.closureReps === 1 ? 'Rep' : 'Reps'}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => onOpenRumination(item)}
          className="text-xs font-medium text-slate-500 underline-offset-4 transition hover:text-slate-800 hover:underline dark:text-slate-400 dark:hover:text-slate-200"
        >
          Second-Guessing / Reopen?
        </button>
      </div>
    </article>
  );
}

export default HistoryItemCard;
