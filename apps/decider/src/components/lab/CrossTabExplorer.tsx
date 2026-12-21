import { useMemo, useState } from 'react';
import { BarChart3, Filter, SlidersHorizontal } from 'lucide-react';
import { computeCrossTab } from '../../engine/analyticsEngine';
import type {
  CrossTabDimension,
  CrossTabItemFilter,
  CrossTabMetric,
  QueueItem,
  Tag,
} from '../../types/decision';

interface CrossTabExplorerProps {
  items: QueueItem[];
  tags: Tag[];
}

const ITEM_FILTER_OPTIONS: { value: CrossTabItemFilter; label: string }[] = [
  { value: 'all', label: 'All Items' },
  { value: 'task', label: 'Execution Tasks' },
  { value: 'decision', label: 'Decisions' },
];

const DIMENSION_OPTIONS: { value: CrossTabDimension; label: string }[] = [
  { value: 'tag', label: 'Tag' },
  { value: 'socialContext', label: 'Social Context' },
  { value: 'estimateConfidence', label: 'Estimate Confidence' },
  { value: 'stakeTier', label: 'Stake Tier' },
  { value: 'internalState', label: 'Internal State' },
  { value: 'bandwidth', label: 'Bandwidth' },
  { value: 'timeOfDayBucket', label: 'Time of Day' },
  { value: 'deadlineReality', label: 'Deadline Reality' },
  { value: 'kind', label: 'Item Kind (Task vs Decision)' },
];

const METRIC_OPTIONS: { value: CrossTabMetric; label: string; hint: string }[] = [
  {
    value: 'effortMultiplier',
    label: 'Effort Multiplier (Actual / Est)',
    hint: 'Values > 1.00× indicate planning fallacy overruns',
  },
  {
    value: 'avgActualMinutes',
    label: 'Avg Actual Minutes',
    hint: 'Mean logged time per completed item',
  },
  {
    value: 'overPolishedOrOverrunRate',
    label: 'Overrun / Over-Polished Rate',
    hint: 'Share exceeding 1.25× estimate or marked over-polished',
  },
  {
    value: 'avgOutcomeScore',
    label: 'Avg Outcome Score (-2 to +2)',
    hint: 'Reviewed decisions only',
  },
  {
    value: 'avgActualRegret',
    label: 'Avg Actual Regret (0–10)',
    hint: 'Lower is better; reviewed decisions only',
  },
  {
    value: 'forecastGap',
    label: 'Fear vs. Regret Forecast Gap',
    hint: 'Positive = reality was kinder than predicted anxiety',
  },
];

function getBarWidthPct(value: number, maxAbs: number, metric: CrossTabMetric): number {
  if (metric === 'overPolishedOrOverrunRate') {
    return Math.max(4, Math.min(100, value));
  }
  if (maxAbs <= 0) return 0;
  return Math.max(6, Math.min(100, Math.round((Math.abs(value) / maxAbs) * 100)));
}

function getBarColorClass(value: number, metric: CrossTabMetric): string {
  switch (metric) {
    case 'effortMultiplier':
      if (value >= 1.35) return 'bg-rose-500 dark:bg-rose-400';
      if (value >= 1.15) return 'bg-amber-500 dark:bg-amber-400';
      return 'bg-emerald-500 dark:bg-emerald-400';
    case 'overPolishedOrOverrunRate':
      if (value >= 50) return 'bg-rose-500 dark:bg-rose-400';
      if (value >= 25) return 'bg-amber-500 dark:bg-amber-400';
      return 'bg-emerald-500 dark:bg-emerald-400';
    case 'avgOutcomeScore':
      return value >= 0
        ? 'bg-emerald-500 dark:bg-emerald-400'
        : 'bg-rose-500 dark:bg-rose-400';
    case 'avgActualRegret':
      if (value >= 5) return 'bg-rose-500 dark:bg-rose-400';
      if (value >= 3) return 'bg-amber-500 dark:bg-amber-400';
      return 'bg-emerald-500 dark:bg-emerald-400';
    case 'forecastGap':
      return value >= 0
        ? 'bg-indigo-500 dark:bg-indigo-400'
        : 'bg-amber-500 dark:bg-amber-400';
    case 'avgActualMinutes':
    default:
      return 'bg-sky-500 dark:bg-sky-400';
  }
}

export function CrossTabExplorer({ items, tags }: CrossTabExplorerProps) {
  const [itemFilter, setItemFilter] = useState<CrossTabItemFilter>('all');
  const [dimension, setDimension] = useState<CrossTabDimension>('tag');
  const [metric, setMetric] = useState<CrossTabMetric>('effortMultiplier');

  const rows = useMemo(
    () => computeCrossTab(items, itemFilter, dimension, metric, tags),
    [items, itemFilter, dimension, metric, tags],
  );

  const maxAbs = useMemo(() => {
    if (rows.length === 0) return 1;
    return Math.max(0.01, ...rows.map((r) => Math.abs(r.value)));
  }, [rows]);

  const activeMetricMeta = METRIC_OPTIONS.find((m) => m.value === metric);

  return (
    <div className="space-y-5">
      {/* Control Bar */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-indigo-500" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Cross-Tab Slicer
            </h3>
          </div>

          {/* Item Filter Pills */}
          <div className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-950 p-1 border border-slate-200/80 dark:border-slate-800">
            {ITEM_FILTER_OPTIONS.map((opt) => {
              const active = itemFilter === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setItemFilter(opt.value)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mb-1.5">
              <Filter className="w-3.5 h-3.5" />
              Group By (X-Axis)
            </span>
            <select
              value={dimension}
              onChange={(e) => setDimension(e.target.value as CrossTabDimension)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
            >
              {DIMENSION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mb-1.5">
              <BarChart3 className="w-3.5 h-3.5" />
              Metric (Y-Axis)
            </span>
            <select
              value={metric}
              onChange={(e) => setMetric(e.target.value as CrossTabMetric)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
            >
              {METRIC_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {activeMetricMeta && (
          <p className="text-xs text-slate-500 dark:text-slate-400">{activeMetricMeta.hint}</p>
        )}
      </section>

      {/* Results Chart */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 shadow-sm">
        {rows.length === 0 ? (
          <div className="py-10 text-center space-y-1.5">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No matching records for this slice
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Try switching the Item Filter to &ldquo;All Items&rdquo; or selecting an effort metric
              if you haven&apos;t reviewed decision outcomes yet.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {rows.map((row) => {
              const widthPct = getBarWidthPct(row.value, maxAbs, metric);
              const barColor = getBarColorClass(row.value, metric);
              return (
                <div key={row.key} className="space-y-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {row.label}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-medium tabular-nums bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                        N={row.sampleSize}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-2.5 tabular-nums">
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {row.secondaryStat}
                      </span>
                      <span className="text-sm font-bold text-slate-900 dark:text-white min-w-[3.5rem] text-right">
                        {row.formattedValue}
                      </span>
                    </div>
                  </div>
                  <div className="h-3 w-full rounded-full bg-slate-100 dark:bg-slate-800/90 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
