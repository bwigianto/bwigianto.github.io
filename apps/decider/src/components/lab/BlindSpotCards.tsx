import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  FlaskConical,
  Lightbulb,
  Sparkles,
} from 'lucide-react';
import { useDecisions } from '../../context/DecisionContext';
import type { BlindSpotInsight } from '../../types/decision';

interface BlindSpotCardsProps {
  insights: BlindSpotInsight[];
  completedCount: number;
}

const SEVERITY_STYLES: Record<
  BlindSpotInsight['severity'],
  {
    border: string;
    bg: string;
    pill: string;
    iconWrap: string;
    label: string;
    Icon: typeof AlertOctagon;
  }
> = {
  alert: {
    border: 'border-rose-500/30 dark:border-rose-500/35',
    bg: 'bg-rose-500/[0.04] dark:bg-rose-500/[0.07]',
    pill: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/25',
    iconWrap: 'bg-rose-500/15 text-rose-600 dark:text-rose-400',
    label: 'High-Signal Blind Spot',
    Icon: AlertOctagon,
  },
  caution: {
    border: 'border-amber-500/30 dark:border-amber-500/35',
    bg: 'bg-amber-500/[0.04] dark:bg-amber-500/[0.07]',
    pill: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25',
    iconWrap: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
    label: 'Calibration Watch',
    Icon: AlertTriangle,
  },
  positive: {
    border: 'border-emerald-500/30 dark:border-emerald-500/35',
    bg: 'bg-emerald-500/[0.04] dark:bg-emerald-500/[0.07]',
    pill: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25',
    iconWrap: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
    label: 'Proven Edge',
    Icon: Sparkles,
  },
};

export function BlindSpotCards({ insights, completedCount }: BlindSpotCardsProps) {
  const { workspaceId, setWorkspaceId } = useDecisions();

  if (insights.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900/50 p-8 text-center">
        <div className="mx-auto w-11 h-11 rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-3">
          <FlaskConical className="w-5 h-5" />
        </div>
        <h3 className="text-base font-semibold text-slate-900 dark:text-white">
          Not enough data to trigger blind-spot detectors yet
        </h3>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-lg mx-auto">
          You have <strong className="text-slate-900 dark:text-slate-200">{completedCount}</strong>{' '}
          completed item{completedCount === 1 ? '' : 's'} in this workspace. Blind-spot detectors
          automatically fire once you log a few tasks, break calibrations, and decision outcome
          check-ins.
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {workspaceId !== 'demo-dave' && (
            <button
              type="button"
              onClick={() => setWorkspaceId('demo-dave')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm transition-colors cursor-pointer"
            >
              Explore Dave&apos;s Demo Sandbox
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
          {workspaceId !== 'demo-maya' && (
            <button
              type="button"
              onClick={() => setWorkspaceId('demo-maya')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 shadow-sm transition-colors cursor-pointer"
            >
              Explore Maya&apos;s Demo Sandbox
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Automated pattern detectors comparing your estimates, social visibility, break drag logs,
          and reviewed outcomes.
        </p>
        <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
          {insights.length} active signal{insights.length === 1 ? '' : 's'}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {insights.map((insight) => {
          const style = SEVERITY_STYLES[insight.severity];
          const Icon = style.Icon;
          return (
            <article
              key={insight.id}
              className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-colors ${style.border} ${style.bg}`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <div className={`p-2 rounded-xl shrink-0 ${style.iconWrap}`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {style.label}
                      </div>
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-white leading-snug mt-0.5">
                        {insight.title}
                      </h4>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold tabular-nums shrink-0 ${style.pill}`}
                  >
                    {insight.evidenceStat}
                  </span>
                </div>

                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  {insight.finding}
                </p>
              </div>

              <div className="rounded-xl bg-white/80 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800/80 p-3 flex items-start gap-2">
                <Lightbulb className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    Experiment:{' '}
                  </span>
                  {insight.recommendation}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
