import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Flame,
  Gauge,
  Scale,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingDown,
} from 'lucide-react';
import {
  DRAG_CAUSE_LABELS,
  FINISH_QUALITY_LABELS,
  LUCK_LABELS,
  type DragCause,
  type EffortMatrixPoint,
  type LuckAttribution,
  type UnifiedAnalyticsSummary,
} from '../../types/decision';

interface EffortAndDecisionOverviewProps {
  summary: UnifiedAnalyticsSummary;
}

const DRAG_CAUSE_ORDER: DragCause[] = [
  'hidden-decision',
  'perfectionism',
  'bigger-scope',
  'distracted-low-energy',
];

const DRAG_CAUSE_BAR_COLORS: Record<DragCause, string> = {
  'hidden-decision': 'bg-violet-500 dark:bg-violet-400',
  perfectionism: 'bg-amber-500 dark:bg-amber-400',
  'bigger-scope': 'bg-sky-500 dark:bg-sky-400',
  'distracted-low-energy': 'bg-rose-500 dark:bg-rose-400',
};

const LUCK_ORDER: LuckAttribution[] = [
  'earned-reward',
  'bad-luck',
  'dumb-luck',
  'lesson-learned',
];

const LUCK_BG_CLASSES: Record<LuckAttribution, string> = {
  'earned-reward':
    'bg-emerald-500/[0.07] border-emerald-500/25 dark:bg-emerald-500/10 dark:border-emerald-500/30',
  'bad-luck':
    'bg-sky-500/[0.07] border-sky-500/25 dark:bg-sky-500/10 dark:border-sky-500/30',
  'dumb-luck':
    'bg-amber-500/[0.07] border-amber-500/25 dark:bg-amber-500/10 dark:border-amber-500/30',
  'lesson-learned':
    'bg-rose-500/[0.07] border-rose-500/25 dark:bg-rose-500/10 dark:border-rose-500/30',
};

function deterministicJitter(id: string, range: number): number {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) % 997;
  }
  const normalized = (hash / 997) * 2 - 1; // -1..1
  return normalized * range;
}

function minutesToLogRatio(minutes: number): number {
  const clamped = Math.max(1, Math.min(180, minutes));
  // Log scale from 1m -> 0, 180m -> 1
  return Math.log(clamped) / Math.log(180);
}

export function EffortAndDecisionOverview({ summary }: EffortAndDecisionOverviewProps) {
  const [activePoint, setActivePoint] = useState<EffortMatrixPoint | null>(null);

  const totalDragCount = useMemo(
    () => DRAG_CAUSE_ORDER.reduce((sum, key) => sum + (summary.dragCauseCounts[key] || 0), 0),
    [summary.dragCauseCounts],
  );

  const maxDragCount = useMemo(
    () => Math.max(1, ...DRAG_CAUSE_ORDER.map((key) => summary.dragCauseCounts[key] || 0)),
    [summary.dragCauseCounts],
  );

  // Effort-vs-Stakes SVG geometry
  const matrixW = 560;
  const matrixH = 260;
  const padL = 52;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const plotW = matrixW - padL - padR;
  const plotH = matrixH - padT - padB;

  const yTicks = [1, 5, 15, 30, 60, 120, 180];
  const yForMinutes = (m: number) => padT + plotH * (1 - minutesToLogRatio(m));

  const stakeColumnCenterX = (stake: EffortMatrixPoint['stakeTier']) => {
    const colW = plotW / 3;
    if (stake === 'low') return padL + colW * 0.5;
    if (stake === 'medium') return padL + colW * 1.5;
    return padL + colW * 2.5;
  };

  // Confidence calibration SVG geometry
  const calW = 420;
  const calH = 220;
  const cPadL = 44;
  const cPadR = 18;
  const cPadT = 16;
  const cPadB = 32;
  const cPlotW = calW - cPadL - cPadR;
  const cPlotH = calH - cPadT - cPadB;

  const populatedBuckets = summary.calibrationBuckets.filter((b) => b.sampleSize > 0);
  const calX = (pct: number) => cPadL + ((Math.max(50, Math.min(100, pct)) - 50) / 50) * cPlotW;
  const calY = (pct: number) => cPadT + cPlotH * (1 - Math.max(0, Math.min(100, pct)) / 100);

  const calPolyline = populatedBuckets
    .map((b) => `${calX(b.avgPredicted).toFixed(1)},${calY(b.actualPositiveRate).toFixed(1)}`)
    .join(' ');

  const totalLuckReviewed = LUCK_ORDER.reduce((s, k) => s + (summary.luckQuadrants[k] || 0), 0);

  return (
    <div className="space-y-6">
      {/* Dual Proof Hero Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Card 1: Effort & Time Calibration */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <Clock className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Effort &amp; Time Calibration
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Planning accuracy, scope discipline &amp; break respect
                </p>
              </div>
            </div>
            <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              {summary.totalFocusHours}h logged
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800/80 p-3">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Effort Multiplier
              </div>
              <div className="mt-1 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                {summary.effortMultiplier !== null ? `${summary.effortMultiplier.toFixed(2)}×` : '—'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Actual vs Initial Est
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800/80 p-3">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                On-Budget Rate
              </div>
              <div className="mt-1 text-xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400">
                {summary.onBudgetRate !== null ? `${summary.onBudgetRate}%` : '—'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Within 1.15× estimate
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800/80 p-3 col-span-2 sm:col-span-1">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Overtime Refusals
              </div>
              <div className="mt-1 text-xl font-bold tracking-tight text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                <Flame className="w-4 h-4" />
                {summary.totalOvertimeRefusals}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                +5m break overrides
              </div>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-200/70 dark:border-slate-800/80 px-3.5 py-2.5 flex items-center justify-between">
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Good Enough vs Over-Polished
                </div>
                <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <span className="text-emerald-600 dark:text-emerald-400">
                    {summary.goodEnoughRate !== null ? `${summary.goodEnoughRate}%` : '—'}
                  </span>
                  <span className="mx-1.5 text-slate-400">/</span>
                  <span className="text-amber-600 dark:text-amber-400">
                    {summary.overPolishedRate !== null ? `${summary.overPolishedRate}%` : '—'}
                  </span>
                </div>
              </div>
              <CheckCircle2 className="w-4 h-4 text-emerald-500/80 shrink-0" />
            </div>

            <div className="rounded-xl border border-slate-200/70 dark:border-slate-800/80 px-3.5 py-2.5 flex items-center justify-between">
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Unplanned Pivots vs Parked
                </div>
                <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <span className="text-rose-600 dark:text-rose-400">
                    {summary.unplannedPivotsCount} pivoted
                  </span>
                  <span className="mx-1.5 text-slate-400">/</span>
                  <span className="text-sky-600 dark:text-sky-400">
                    {summary.parkedInterruptsCount} parked
                  </span>
                </div>
              </div>
              <Activity className="w-4 h-4 text-sky-500/80 shrink-0" />
            </div>
          </div>
        </section>

        {/* Card 2: Decision Calibration */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                <Scale className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Decision Calibration
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Speed-to-outcome proof, fear vs reality &amp; closure reps
                </p>
              </div>
            </div>
            <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-indigo-500/10 text-indigo-700 dark:text-indigo-300">
              {summary.alignmentScore}% aligned
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800/80 p-3">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Fast Decision Win Rate
              </div>
              <div className="mt-1 text-xl font-bold tracking-tight text-indigo-600 dark:text-indigo-400">
                {summary.fastDecisionSuccessRate !== null
                  ? `${summary.fastDecisionSuccessRate}%`
                  : '—'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                &le;10m (N={summary.fastDecisionSampleSize})
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800/80 p-3">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Fear &rarr; Actual Regret
              </div>
              <div className="mt-1 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                {summary.avgPredictedAnxiety !== null && summary.avgActualRegret !== null
                  ? `${summary.avgPredictedAnxiety} → ${summary.avgActualRegret}`
                  : '—'}
              </div>
              <div className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-0.5 flex items-center gap-1">
                <TrendingDown className="w-3 h-3" />
                {summary.forecastingGap !== null
                  ? `Gap: ${summary.forecastingGap >= 0 ? '+' : ''}${summary.forecastingGap} pts`
                  : 'Awaiting reviews'}
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800/80 p-3 col-span-2 sm:col-span-1">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Closure Reps
              </div>
              <div className="mt-1 text-xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" />
                {summary.totalClosureReps}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Rumination loops closed
              </div>
            </div>
          </div>

          <div className="mt-3 rounded-xl border border-slate-200/70 dark:border-slate-800/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
            <span className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
              Completed:{' '}
              <strong className="text-slate-900 dark:text-white">
                {summary.completedTasksCount} tasks
              </strong>{' '}
              &bull;{' '}
              <strong className="text-slate-900 dark:text-white">
                {summary.completedDecisionsCount} decisions
              </strong>
            </span>
            <span className="text-slate-500 dark:text-slate-400">
              {summary.dueCheckInsCount > 0
                ? `${summary.dueCheckInsCount} check-in${summary.dueCheckInsCount > 1 ? 's' : ''} due`
                : 'All check-ins up to date'}
            </span>
          </div>
        </section>
      </div>

      {/* Overrun & Drag Root-Cause Breakdown */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-500" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Overrun &amp; Drag Root-Cause Breakdown
            </h3>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {totalDragCount} logged drag event{totalDragCount === 1 ? '' : 's'}
          </span>
        </div>

        {totalDragCount === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
            No dragging blocks logged yet. Tag drag causes during Short Breaks to uncover what
            actually slows your Pomodoros down.
          </p>
        ) : (
          <div className="space-y-3">
            {DRAG_CAUSE_ORDER.map((cause) => {
              const count = summary.dragCauseCounts[cause] || 0;
              const pct = totalDragCount > 0 ? Math.round((count / totalDragCount) * 100) : 0;
              const widthPct = Math.round((count / maxDragCount) * 100);
              return (
                <div key={cause} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      {DRAG_CAUSE_LABELS[cause]}
                    </span>
                    <span className="tabular-nums text-slate-500 dark:text-slate-400">
                      <strong className="text-slate-900 dark:text-white">{count}</strong> ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${DRAG_CAUSE_BAR_COLORS[cause]}`}
                      style={{ width: `${count > 0 ? Math.max(4, widthPct) : 0}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Pure SVG Effort-vs-Stakes Calibration Matrix */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div>
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-emerald-500" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Effort-vs-Stakes Calibration Matrix
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Actual minutes (log scale, clamped 180m+) plotted against stakes. Hover or tap any
              marker for details.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-indigo-500 inline-block" />
              Decision
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[3px] bg-emerald-500 inline-block" />
              Execution Task
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" />
              Overthinking
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" />
              Rushed Risk
            </span>
          </div>
        </div>

        {summary.effortMatrixPoints.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            Complete tasks or decisions to plot your Effort-vs-Stakes calibration matrix.
          </div>
        ) : (
          <div className="space-y-3">
            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${matrixW} ${matrixH}`}
                className="w-full h-auto min-w-[440px] select-none"
                role="img"
                aria-label="Effort versus Stakes Calibration Matrix"
              >
                {/* Shaded Zone Backgrounds */}
                {/* Overthinking zone: Low stakes (>35m) & Medium stakes (>90m) */}
                <rect
                  x={padL}
                  y={padT}
                  width={plotW / 3}
                  height={Math.max(0, yForMinutes(35) - padT)}
                  className="fill-amber-500/10 dark:fill-amber-500/15"
                />
                <rect
                  x={padL + plotW / 3}
                  y={padT}
                  width={plotW / 3}
                  height={Math.max(0, yForMinutes(90) - padT)}
                  className="fill-amber-500/10 dark:fill-amber-500/15"
                />

                {/* Calibrated zones */}
                <rect
                  x={padL}
                  y={yForMinutes(35)}
                  width={plotW / 3}
                  height={Math.max(0, padT + plotH - yForMinutes(35))}
                  className="fill-emerald-500/[0.07] dark:fill-emerald-500/10"
                />
                <rect
                  x={padL + plotW / 3}
                  y={yForMinutes(90)}
                  width={plotW / 3}
                  height={Math.max(0, padT + plotH - yForMinutes(90))}
                  className="fill-emerald-500/[0.07] dark:fill-emerald-500/10"
                />
                <rect
                  x={padL + (plotW * 2) / 3}
                  y={padT}
                  width={plotW / 3}
                  height={Math.max(0, yForMinutes(5) - padT)}
                  className="fill-emerald-500/[0.07] dark:fill-emerald-500/10"
                />

                {/* Rushed risk zone: High stakes (<5m) */}
                <rect
                  x={padL + (plotW * 2) / 3}
                  y={yForMinutes(5)}
                  width={plotW / 3}
                  height={Math.max(0, padT + plotH - yForMinutes(5))}
                  className="fill-rose-500/10 dark:fill-rose-500/15"
                />

                {/* Zone watermarks */}
                <text
                  x={padL + 8}
                  y={padT + 14}
                  className="fill-amber-600/80 dark:fill-amber-400/80 text-[9px] font-semibold uppercase tracking-wider"
                >
                  Overthinking / Over-Investing
                </text>
                <text
                  x={padL + plotW - 8}
                  y={padT + plotH - 6}
                  textAnchor="end"
                  className="fill-rose-600/80 dark:fill-rose-400/80 text-[9px] font-semibold uppercase tracking-wider"
                >
                  Rushed Risk
                </text>
                <text
                  x={padL + plotW / 2}
                  y={padT + plotH - 6}
                  textAnchor="middle"
                  className="fill-emerald-600/75 dark:fill-emerald-400/75 text-[9px] font-semibold uppercase tracking-wider"
                >
                  Calibrated Zone
                </text>

                {/* Horizontal Gridlines & Y-Axis Labels */}
                {yTicks.map((tick) => {
                  const y = yForMinutes(tick);
                  return (
                    <g key={tick}>
                      <line
                        x1={padL}
                        x2={padL + plotW}
                        y1={y}
                        y2={y}
                        className="stroke-slate-200 dark:stroke-slate-800"
                        strokeDasharray={tick === 1 ? undefined : '3 3'}
                      />
                      <text
                        x={padL - 8}
                        y={y + 3}
                        textAnchor="end"
                        className="fill-slate-500 dark:fill-slate-400 text-[10px] tabular-nums"
                      >
                        {tick === 180 ? '180m+' : `${tick}m`}
                      </text>
                    </g>
                  );
                })}

                {/* Vertical Column Dividers & X-Axis Labels */}
                {[1, 2].map((idx) => (
                  <line
                    key={idx}
                    x1={padL + (plotW * idx) / 3}
                    x2={padL + (plotW * idx) / 3}
                    y1={padT}
                    y2={padT + plotH}
                    className="stroke-slate-200 dark:stroke-slate-800"
                  />
                ))}
                {(
                  [
                    { key: 'low', label: 'Low Stakes' },
                    { key: 'medium', label: 'Medium Stakes' },
                    { key: 'high', label: 'High Stakes' },
                  ] as const
                ).map((col) => (
                  <text
                    key={col.key}
                    x={stakeColumnCenterX(col.key)}
                    y={matrixH - 10}
                    textAnchor="middle"
                    className="fill-slate-600 dark:fill-slate-300 text-[11px] font-medium"
                  >
                    {col.label}
                  </text>
                ))}

                {/* Data Points */}
                {summary.effortMatrixPoints.map((pt) => {
                  const cx =
                    stakeColumnCenterX(pt.stakeTier) + deterministicJitter(pt.id, plotW / 9);
                  const cy = yForMinutes(pt.actualMinutes);
                  const isSelected = activePoint?.id === pt.id;

                  const fillClass =
                    pt.zone === 'overthinking'
                      ? 'fill-amber-500 dark:fill-amber-400'
                      : pt.zone === 'rushed-risk'
                        ? 'fill-rose-500 dark:fill-rose-400'
                        : pt.kind === 'decision'
                          ? 'fill-indigo-500 dark:fill-indigo-400'
                          : 'fill-emerald-500 dark:fill-emerald-400';

                  return (
                    <g
                      key={pt.id}
                      className="cursor-pointer"
                      onMouseEnter={() => setActivePoint(pt)}
                      onClick={() => setActivePoint(pt)}
                    >
                      {pt.kind === 'decision' ? (
                        <circle
                          cx={cx}
                          cy={cy}
                          r={isSelected ? 7.5 : 5.5}
                          className={`${fillClass} stroke-white dark:stroke-slate-950 transition-all`}
                          strokeWidth={isSelected ? 2.5 : 1.5}
                        />
                      ) : (
                        <rect
                          x={cx - (isSelected ? 6.5 : 5)}
                          y={cy - (isSelected ? 6.5 : 5)}
                          width={isSelected ? 13 : 10}
                          height={isSelected ? 13 : 10}
                          rx={2.5}
                          className={`${fillClass} stroke-white dark:stroke-slate-950 transition-all`}
                          strokeWidth={isSelected ? 2.5 : 1.5}
                        />
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Interactive Tooltip / Inspector Strip */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-3.5 py-2.5 min-h-[52px] flex flex-wrap items-center justify-between gap-2 text-xs">
              {activePoint ? (
                <>
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide shrink-0 ${
                        activePoint.kind === 'decision'
                          ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                          : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {activePoint.kind === 'decision' ? 'Decision' : 'Task'}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-white truncate">
                      {activePoint.title}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-300 tabular-nums">
                    <span>
                      Actual: <strong>{activePoint.actualMinutes}m</strong> (Est{' '}
                      {activePoint.initialEstimatedMinutes}m)
                    </span>
                    <span className="capitalize">Stakes: {activePoint.stakeTier}</span>
                    <span
                      className={`font-semibold ${
                        activePoint.zone === 'calibrated'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : activePoint.zone === 'overthinking'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {activePoint.zone === 'calibrated'
                        ? 'Calibrated'
                        : activePoint.zone === 'overthinking'
                          ? 'Overthinking'
                          : 'Rushed Risk'}
                    </span>
                    {activePoint.taskFinishQuality && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${FINISH_QUALITY_LABELS[activePoint.taskFinishQuality].badgeClass}`}
                      >
                        {FINISH_QUALITY_LABELS[activePoint.taskFinishQuality].label}
                      </span>
                    )}
                    {typeof activePoint.outcomeScore === 'number' && (
                      <span className="font-medium">
                        Outcome: {activePoint.outcomeScore >= 0 ? '+' : ''}
                        {activePoint.outcomeScore}
                      </span>
                    )}
                  </div>
                </>
              ) : (
                <span className="text-slate-500 dark:text-slate-400">
                  Hover or tap any circle (Decision) or rounded square (Task) above to inspect its
                  actual vs. estimated time and calibration zone.
                </span>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Bottom Row: Confidence Calibration Curve + Brier Score + Process-vs-Luck 2x2 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Confidence Calibration Curve + Brier Score */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 shadow-sm">
          <div className="flex items-start justify-between gap-2 mb-3">
            <div>
              <div className="flex items-center gap-2">
                <Gauge className="w-4 h-4 text-indigo-500" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Confidence Calibration Curve
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Predicted confidence vs. actual non-negative outcome rate
              </p>
            </div>
            <div className="text-right">
              <div className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Brier Score
              </div>
              <div className="text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                {summary.brierScore !== null ? summary.brierScore.toFixed(3) : '—'}
              </div>
            </div>
          </div>

          {populatedBuckets.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              Complete outcome check-ins on your decisions to plot your calibration curve and Brier
              score (0.000 = perfect).
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${calW} ${calH}`}
                className="w-full h-auto min-w-[320px] select-none"
                role="img"
                aria-label="Confidence Calibration Curve"
              >
                {/* Y gridlines */}
                {[0, 25, 50, 75, 100].map((pct) => {
                  const y = calY(pct);
                  return (
                    <g key={pct}>
                      <line
                        x1={cPadL}
                        x2={cPadL + cPlotW}
                        y1={y}
                        y2={y}
                        className="stroke-slate-200 dark:stroke-slate-800"
                        strokeDasharray={pct === 0 ? undefined : '3 3'}
                      />
                      <text
                        x={cPadL - 6}
                        y={y + 3}
                        textAnchor="end"
                        className="fill-slate-500 dark:fill-slate-400 text-[10px] tabular-nums"
                      >
                        {pct}%
                      </text>
                    </g>
                  );
                })}

                {/* X labels */}
                {[50, 60, 70, 80, 90, 100].map((pct) => (
                  <text
                    key={pct}
                    x={calX(pct)}
                    y={calH - 10}
                    textAnchor="middle"
                    className="fill-slate-500 dark:fill-slate-400 text-[10px] tabular-nums"
                  >
                    {pct}%
                  </text>
                ))}

                {/* Perfect Calibration Diagonal (50,50 -> 100,100) */}
                <line
                  x1={calX(50)}
                  y1={calY(50)}
                  x2={calX(100)}
                  y2={calY(100)}
                  className="stroke-slate-400 dark:stroke-slate-600"
                  strokeDasharray="5 4"
                  strokeWidth={1.5}
                />

                {/* Actual Curve */}
                {populatedBuckets.length >= 2 && (
                  <polyline
                    fill="none"
                    points={calPolyline}
                    className="stroke-indigo-500 dark:stroke-indigo-400"
                    strokeWidth={2.5}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                )}

                {/* Bucket Points */}
                {populatedBuckets.map((b) => (
                  <g key={b.label}>
                    <circle
                      cx={calX(b.avgPredicted)}
                      cy={calY(b.actualPositiveRate)}
                      r={5}
                      className="fill-indigo-600 dark:fill-indigo-400 stroke-white dark:stroke-slate-950"
                      strokeWidth={2}
                    />
                    <text
                      x={calX(b.avgPredicted)}
                      y={calY(b.actualPositiveRate) - 9}
                      textAnchor="middle"
                      className="fill-slate-700 dark:fill-slate-200 text-[9px] font-semibold tabular-nums"
                    >
                      {b.actualPositiveRate}% (n={b.sampleSize})
                    </text>
                  </g>
                ))}
              </svg>
            </div>
          )}
        </section>

        {/* Process-vs-Luck 2x2 */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 shadow-sm">
          <div className="flex items-start justify-between gap-2 mb-4">
            <div>
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4 text-emerald-500" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Process vs. Luck Attribution (2&times;2)
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Separating decision quality from outcome variance
              </p>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              N={totalLuckReviewed} reviewed
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {LUCK_ORDER.map((attr) => {
              const meta = LUCK_LABELS[attr];
              const count = summary.luckQuadrants[attr] || 0;
              const pct = totalLuckReviewed > 0 ? Math.round((count / totalLuckReviewed) * 100) : 0;
              return (
                <div
                  key={attr}
                  className={`rounded-xl border p-3.5 flex flex-col justify-between ${LUCK_BG_CLASSES[attr]}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className={`text-xs font-semibold ${meta.tone}`}>{meta.label}</span>
                    <span className="text-lg font-bold tabular-nums text-slate-900 dark:text-white leading-none">
                      {count}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                      {meta.subtitle}
                    </span>
                    {totalLuckReviewed > 0 && (
                      <span className="text-[11px] font-semibold tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                        {pct}%
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
