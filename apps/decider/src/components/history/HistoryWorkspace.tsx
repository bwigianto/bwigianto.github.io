import { useMemo, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Filter,
  Scale,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
} from 'lucide-react';
import { useDecisions } from '../../context/DecisionContext';
import { type QueueItem } from '../../types/decision';
import { HistoryItemCard } from './HistoryItemCard';
import { RuminationModal } from './RuminationModal';

type HistoryFilter = 'all' | 'tasks' | 'decisions' | 'overrun' | 'due-checkin';

function isItemDueCheckIn(item: QueueItem, nowMs: number): boolean {
  return Boolean(
    item.kind === 'decision' &&
      item.status === 'completed' &&
      item.checkInDueAt &&
      new Date(item.checkInDueAt).getTime() <= nowMs,
  );
}

function isItemOverrunOrOverPolished(item: QueueItem): boolean {
  const overrun =
    item.initialEstimatedMinutes > 0 &&
    item.actualMinutes > item.initialEstimatedMinutes * 1.25;
  return item.taskFinishQuality === 'over-polished' || overrun;
}

export function HistoryWorkspace() {
  const { items, tags, setCheckInTargetId } = useDecisions();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<HistoryFilter>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [ruminationItem, setRuminationItem] = useState<QueueItem | null>(null);

  const tagNameById = useMemo(() => new Map(tags.map((t) => [t.id, t.name])), [tags]);

  const nowMs = Date.now();

  const completedItems = useMemo(() => {
    return items
      .filter((i) => i.status === 'completed' || i.status === 'reviewed')
      .sort((a, b) => {
        const tA = new Date(a.completedAt || a.updatedAt).getTime();
        const tB = new Date(b.completedAt || b.updatedAt).getTime();
        return tB - tA;
      });
  }, [items]);

  const dueCheckIns = useMemo(
    () => completedItems.filter((i) => isItemDueCheckIn(i, nowMs)),
    [completedItems, nowMs],
  );

  const stats = useMemo(() => {
    const completedTasks = completedItems.filter((i) => i.kind === 'task').length;
    const sealedDecisions = completedItems.filter((i) => i.kind === 'decision').length;
    const goodEnoughStops = completedItems.filter(
      (i) => i.kind === 'task' && i.taskFinishQuality === 'good-enough',
    ).length;
    const closureReps = items.reduce((sum, i) => sum + (i.closureReps || 0), 0);
    return {
      completedTasks,
      sealedDecisions,
      goodEnoughStops,
      closureReps,
      dueCheckInsCount: dueCheckIns.length,
    };
  }, [completedItems, dueCheckIns.length, items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return completedItems.filter((item) => {
      if (activeFilter === 'tasks' && item.kind !== 'task') return false;
      if (activeFilter === 'decisions' && item.kind !== 'decision') return false;
      if (activeFilter === 'overrun' && !isItemOverrunOrOverPolished(item)) return false;
      if (activeFilter === 'due-checkin' && !isItemDueCheckIn(item, nowMs)) return false;
      if (tagFilter !== 'all' && !item.tags.some((t) => t.tagId === tagFilter)) return false;
      if (q) {
        const tagNames = item.tags
          .map((t) => tagNameById.get(t.tagId) ?? t.tagId.replace(/^tag-/, ''))
          .join(' ');
        const haystack = [
          item.title,
          item.chosenOptionLabel,
          item.acceptedTradeoff,
          item.goodEnoughBar,
          item.outcomeReview?.reflectionNote,
          tagNames,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [activeFilter, completedItems, nowMs, searchQuery, tagFilter, tagNameById]);

  const filterPills: { id: HistoryFilter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'tasks', label: 'Tasks' },
    { id: 'decisions', label: 'Decisions' },
    { id: 'overrun', label: 'Overrun / Over-Polished' },
    { id: 'due-checkin', label: `Due Check-In (${dueCheckIns.length})` },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12">
      {/* Top Summary Strip */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Target className="h-3.5 w-3.5 text-emerald-500" />
            Completed Tasks
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-slate-100">
            {stats.completedTasks}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Scale className="h-3.5 w-3.5 text-indigo-500" />
            Sealed Decisions
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-slate-100">
            {stats.sealedDecisions}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
            Good-Enough Stops
          </div>
          <div className="mt-1.5 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {stats.goodEnoughStops}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-sky-500" />
            Closure Reps
          </div>
          <div className="mt-1.5 text-2xl font-bold text-sky-600 dark:text-sky-400">
            {stats.closureReps}
          </div>
        </div>

        <div className="col-span-2 rounded-2xl border border-slate-200 bg-white p-4 sm:col-span-1 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <BellRing className="h-3.5 w-3.5 text-amber-500" />
            Due Outcome Check-Ins
          </div>
          <div
            className={`mt-1.5 text-2xl font-bold ${
              stats.dueCheckInsCount > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {stats.dueCheckInsCount}
          </div>
        </div>
      </section>

      {/* Highlighted Due Decision Outcome Check-Ins Section */}
      {dueCheckIns.length > 0 && (
        <section className="rounded-2xl border border-amber-500/40 bg-amber-500/[0.07] p-5 dark:border-amber-500/30 dark:bg-amber-500/[0.08]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BellRing className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              <h2 className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                Due Decision Outcome Check-Ins ({dueCheckIns.length})
              </h2>
            </div>
            <span className="text-xs text-amber-800/80 dark:text-amber-300/80">
              15 seconds each — closes the Fear-vs-Reality loop
            </span>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            {dueCheckIns.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-white px-4 py-3 shadow-sm dark:border-amber-500/20 dark:bg-slate-900"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {item.title}
                  </p>
                  {item.chosenOptionLabel && (
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      Chose: {item.chosenOptionLabel}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setCheckInTargetId(item.id)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  15s Check-In
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Search & Filter Bar */}
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search completed tasks, decisions, trade-offs, reflections..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
            />
          </div>

          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-slate-400" />
            <select
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value)}
              aria-label="Filter by tag"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option
                value="all"
                className="bg-white text-black dark:bg-slate-950 dark:text-white"
              >
                All Tags
              </option>
              {tags.map((tag) => (
                <option
                  key={tag.id}
                  value={tag.id}
                  className="bg-white text-black dark:bg-slate-950 dark:text-white"
                >
                  {tag.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {filterPills.map((pill) => {
            const active = activeFilter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setActiveFilter(pill.id)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* History List */}
      <section className="space-y-3">
        {filteredItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white/60 px-6 py-12 text-center dark:border-slate-700 dark:bg-slate-900/50">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No completed items match your current filters.
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Complete tasks or seal decisions in the Focus tab to build your calibration history.
            </p>
          </div>
        ) : (
          filteredItems.map((item) => (
            <HistoryItemCard
              key={item.id}
              item={item}
              isDueCheckIn={isItemDueCheckIn(item, nowMs)}
              onOpenRumination={(target) => setRuminationItem(target)}
            />
          ))
        )}
      </section>

      <RuminationModal item={ruminationItem} onClose={() => setRuminationItem(null)} />
    </div>
  );
}

export default HistoryWorkspace;
