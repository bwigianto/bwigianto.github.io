import {
  Check,
  CheckSquare,
  Flame,
  GitBranchPlus,
  PauseCircle,
  Play,
  Scale,
  Trash2,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  CONFIDENCE_LABELS,
  type QueueItem,
} from '../../types/decision';

interface QueueItemCardProps {
  item: QueueItem;
  isSelected: boolean;
  onSelect: (item: QueueItem) => void;
  onComplete: (id: string) => void;
  onPark: (item: QueueItem) => void;
  onDelete: (id: string) => void;
  onSpinOffDecision?: (parentTask: QueueItem) => void;
}

const STAKE_BADGE: Record<QueueItem['stakeTier'], string> = {
  low: 'bg-slate-500/15 text-slate-600 dark:text-slate-300',
  medium: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  high: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
};

export function QueueItemCard({
  item,
  isSelected,
  onSelect,
  onComplete,
  onPark,
  onDelete,
  onSpinOffDecision,
}: QueueItemCardProps) {
  const isOverrun = item.actualMinutes > item.estimatedMinutes;
  const isDecision = item.kind === 'decision';

  return (
    <div
      className={`group rounded-2xl border p-3.5 transition ${
        isSelected
          ? isDecision
            ? 'border-amber-500/70 bg-amber-500/[0.06] shadow-sm'
            : 'border-emerald-500/70 bg-emerald-500/[0.06] shadow-sm'
          : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/80 dark:hover:border-slate-700'
      }`}
    >
      <div className="flex items-start gap-3">
        {/* Checkoff Circle */}
        <button
          type="button"
          onClick={() => onComplete(item.id)}
          title={isDecision ? 'Seal Decision' : 'Complete Task'}
          className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-slate-300 text-transparent transition hover:border-emerald-500 hover:bg-emerald-500/15 hover:text-emerald-600 dark:border-slate-600 dark:hover:border-emerald-400 dark:hover:text-emerald-400"
          aria-label={isDecision ? `Seal ${item.title}` : `Complete ${item.title}`}
        >
          <Check className="h-3.5 w-3.5" />
        </button>

        {/* Main Content */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                isDecision
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {isDecision ? (
                <Scale className="h-3 w-3" />
              ) : (
                <CheckSquare className="h-3 w-3" />
              )}
              {isDecision ? 'Decision' : 'Task'}
            </span>

            <span
              className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold capitalize ${STAKE_BADGE[item.stakeTier]}`}
            >
              {item.stakeTier} stakes
            </span>

            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {CONFIDENCE_LABELS[item.estimateConfidence].label}
            </span>

            <span className="hidden rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 sm:inline dark:bg-slate-800/70 dark:text-slate-400">
              {CATEGORY_LABELS[item.category]}
            </span>

            {item.wasUnplannedPivot && (
              <span className="rounded-md bg-purple-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-purple-700 dark:text-purple-300">
                Unplanned Pivot
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onSelect(item)}
            className="mt-1 block w-full text-left text-sm font-semibold text-slate-900 transition hover:text-emerald-600 dark:text-slate-100 dark:hover:text-emerald-400"
          >
            {item.title}
          </button>

          {/* Good-Enough bar or Options subtitle */}
          {!isDecision && item.goodEnoughBar && (
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium text-slate-600 dark:text-slate-300">Good enough:</span>{' '}
              {item.goodEnoughBar}
            </p>
          )}

          {isDecision && item.options.length > 0 && (
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium text-slate-600 dark:text-slate-300">Options:</span>{' '}
              {item.options.map((o) => o.label).join(' · ')}
            </p>
          )}

          {/* Action Row */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            {/* Actual / Est Badge */}
            <div className="flex items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-semibold tabular-nums ${
                  isOverrun
                    ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                    : item.actualMinutes > 0
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {item.actualMinutes}m / {item.estimatedMinutes}m
                {!isDecision && ` (${item.completedPomos}/${item.estimatedPomos}p)`}
              </span>

              {item.overtimeCount > 0 && (
                <span className="inline-flex items-center gap-0.5 rounded-lg bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  <Flame className="h-3 w-3" />+{item.overtimeCount} OT
                </span>
              )}
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onSelect(item)}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  isSelected
                    ? isDecision
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-emerald-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <Play className="h-3 w-3" />
                {isSelected
                  ? 'Active'
                  : item.recommendedTimerMode === 'snap'
                    ? 'Snap'
                    : 'Focus'}
              </button>

              {!isDecision && onSpinOffDecision && (
                <button
                  type="button"
                  onClick={() => onSpinOffDecision(item)}
                  title="Spin off a hidden blocking decision"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 transition hover:border-amber-400 hover:text-amber-700 dark:border-slate-700 dark:text-slate-300 dark:hover:border-amber-500 dark:hover:text-amber-300"
                >
                  <GitBranchPlus className="h-3 w-3" />
                  <span className="hidden sm:inline">Spin Off Decision</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onPark(item)}
                title="Park on Purpose"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <PauseCircle className="h-3 w-3" />
                Park
              </button>

              <button
                type="button"
                onClick={() => onDelete(item.id)}
                title="Delete item"
                aria-label={`Delete ${item.title}`}
                className="rounded-lg p-1 text-slate-400 transition hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default QueueItemCard;
