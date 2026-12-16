import { BellRing, ChevronRight } from 'lucide-react';
import { useDecisions } from '../../context/DecisionContext';

export function MorningDueStrip() {
  const { items, setCheckInTargetId } = useDecisions();
  const nowMs = Date.now();

  const dueDecisions = items.filter(
    (item) =>
      item.kind === 'decision' &&
      item.status === 'completed' &&
      Boolean(item.checkInDueAt) &&
      new Date(item.checkInDueAt as string).getTime() <= nowMs,
  );

  if (dueDecisions.length === 0) return null;

  return (
    <section
      aria-label="Due Decision Outcome Check-Ins"
      className="rounded-2xl border border-amber-500/35 bg-gradient-to-r from-amber-500/10 via-amber-500/[0.06] to-sky-500/10 p-4 shadow-sm"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-700 dark:text-amber-300">
            <BellRing className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {dueDecisions.length} Delayed Decision Check-In
                {dueDecisions.length === 1 ? '' : 's'} Due
              </h2>
              <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                15s Reality Loop
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
              Close the fear-vs-reality loop so your calibration stats stay honest.
            </p>
          </div>
        </div>
      </div>

      <div className="mt-3 space-y-2">
        {dueDecisions.slice(0, 3).map((item) => (
          <div
            key={item.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/20 bg-white/80 px-3 py-2 dark:bg-slate-900/70"
          >
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                {item.title}
              </div>
              {item.chosenOptionLabel && (
                <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                  Chose: <span className="font-medium">{item.chosenOptionLabel}</span>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setCheckInTargetId(item.id)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
            >
              15s Outcome Check-In
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

export default MorningDueStrip;
