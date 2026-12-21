import { useMemo, useState } from 'react';
import { BarChart3, Eye, FlaskConical, Gauge, Tag } from 'lucide-react';
import { useDecisions } from '../../context/DecisionContext';
import {
  computeUnifiedAnalytics,
  discoverBlindSpotInsights,
} from '../../engine/analyticsEngine';
import { BlindSpotCards } from './BlindSpotCards';
import { CrossTabExplorer } from './CrossTabExplorer';
import { EffortAndDecisionOverview } from './EffortAndDecisionOverview';
import { TagProposalBanner } from './TagProposalBanner';
import { TaxonomyManager } from './TaxonomyManager';

type LabSubTab = 'overview' | 'blind-spots' | 'cross-tab' | 'taxonomy';

export function LabWorkspace() {
  const { items, calibrations, tags, pendingTagProposals, workspaceId } = useDecisions();
  const [subTab, setSubTab] = useState<LabSubTab>('overview');

  const summary = useMemo(
    () => computeUnifiedAnalytics(items, calibrations),
    [items, calibrations],
  );

  const insights = useMemo(
    () => discoverBlindSpotInsights(items, calibrations),
    [items, calibrations],
  );

  const completedTotal = summary.completedTasksCount + summary.completedDecisionsCount;

  const tabs: {
    id: LabSubTab;
    label: string;
    icon: typeof Gauge;
    badge?: number;
  }[] = [
    { id: 'overview', label: 'Overview & Calibration', icon: Gauge },
    {
      id: 'blind-spots',
      label: 'Blind-Spot Detectors',
      icon: Eye,
      badge: insights.length > 0 ? insights.length : undefined,
    },
    { id: 'cross-tab', label: 'Cross-Tab Explorer', icon: BarChart3 },
    {
      id: 'taxonomy',
      label: 'Taxonomy & Tags',
      icon: Tag,
      badge: pendingTagProposals.length > 0 ? pendingTagProposals.length : undefined,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Studio Header */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 shrink-0">
            <FlaskConical className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              Self-Scientist Studio
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Personal calibration telemetry across effort estimation, break drag, and decision
              outcomes
              {workspaceId !== 'personal' && (
                <span className="ml-1.5 font-medium text-indigo-600 dark:text-indigo-400">
                  ({workspaceId === 'demo-dave' ? "Dave's Sandbox" : "Maya's Sandbox"})
                </span>
              )}
            </p>
          </div>
        </div>

        {/* 3-Tab Studio Switcher */}
        <nav
          aria-label="Lab sections"
          className="inline-flex flex-wrap items-center gap-1 rounded-2xl bg-slate-100 dark:bg-slate-900 p-1 border border-slate-200 dark:border-slate-800"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {tab.badge !== undefined && (
                  <span
                    className={`ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                      tab.id === 'taxonomy'
                        ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                        : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Pending Tag Proposals Banner */}
      <TagProposalBanner />

      {/* Active Studio Panel */}
      {subTab === 'overview' && <EffortAndDecisionOverview summary={summary} />}
      {subTab === 'blind-spots' && (
        <BlindSpotCards insights={insights} completedCount={completedTotal} />
      )}
      {subTab === 'cross-tab' && <CrossTabExplorer items={items} tags={tags} />}
      {subTab === 'taxonomy' && <TaxonomyManager />}
    </div>
  );
}

export default LabWorkspace;
