import { useState } from 'react';
import {
  BellRing,
  Check,
  CheckCircle2,
  Coffee,
  Copy,
  GitBranchPlus,
  PauseCircle,
  X,
} from 'lucide-react';
import { useDecisions } from '../../context/DecisionContext';
import { generateHoldingReplies, getTimeOfDayBucket } from '../../engine/focusEngine';
import {
  BANDWIDTH_LABELS,
  DRAG_CAUSE_LABELS,
  type BandwidthState,
  type BreakCalibrationLog,
  type DragCause,
  type QueueItem,
} from '../../types/decision';

interface BreakCalibrationCardProps {
  breakKind: 'short-break' | 'long-break';
  activeItem: QueueItem | null;
  onDismiss: () => void;
}

const DRAG_CAUSES: DragCause[] = [
  'bigger-scope',
  'hidden-decision',
  'perfectionism',
  'distracted-low-energy',
];

const BANDWIDTHS: BandwidthState[] = ['fresh', 'normal', 'depleted'];

export function BreakCalibrationCard({
  breakKind,
  activeItem,
  onDismiss,
}: BreakCalibrationCardProps) {
  const {
    items,
    calibrations,
    timerSettings,
    logBreakCalibration,
    spinOffBlockingDecision,
    setCompletionTargetId,
    setCheckInTargetId,
    parkItem,
  } = useDecisions();

  const [progressStatus, setProgressStatus] = useState<'finished' | 'on-track' | 'dragging'>(
    'on-track',
  );
  const [dragCause, setDragCause] = useState<DragCause | undefined>(undefined);
  const [revisedAdditionalPomos, setRevisedAdditionalPomos] = useState<number>(0);

  // Spin-off hidden decision inline
  const [spinOffTitle, setSpinOffTitle] = useState('');
  const [spinOffDone, setSpinOffDone] = useState(false);

  // Unplanned pivot check
  const [unplannedEvent, setUnplannedEvent] = useState<'none' | 'pivoted' | 'parked-for-later'>(
    'none',
  );
  const [unplannedTitle, setUnplannedTitle] = useState('');
  const [copiedScriptIdx, setCopiedScriptIdx] = useState<number | null>(null);

  // Long break bandwidth
  const [bandwidthUpdate, setBandwidthUpdate] = useState<BandwidthState>('normal');

  const [saved, setSaved] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const holdingScripts =
    unplannedEvent === 'parked-for-later'
      ? generateHoldingReplies(unplannedTitle || 'this request', 'tomorrow morning')
      : [];

  const handleCopyScript = async (script: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(script);
      setCopiedScriptIdx(idx);
      window.setTimeout(() => setCopiedScriptIdx(null), 1800);
    } catch {
      // Ignore clipboard errors in restricted environments
    }
  };

  const handleSpinOff = async () => {
    if (!activeItem || !spinOffTitle.trim()) return;
    await spinOffBlockingDecision(activeItem.id, spinOffTitle.trim(), ['Option A', 'Option B']);
    setSpinOffDone(true);
    setSpinOffTitle('');
  };

  const handleSaveShortCalibration = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const log: BreakCalibrationLog = {
        id: `cal-${Date.now()}`,
        timestamp: nowIso,
        breakKind,
        activeItemId: activeItem?.id,
        activeItemTitle: activeItem?.title,
        progressStatus,
        dragCause: progressStatus === 'dragging' ? dragCause : undefined,
        unplannedEvent,
        unplannedTitle: unplannedEvent !== 'none' ? unplannedTitle.trim() || undefined : undefined,
        bandwidthUpdate: breakKind === 'long-break' ? bandwidthUpdate : undefined,
      };

      let newUnplannedItem: QueueItem | undefined;
      if (unplannedEvent !== 'none' && unplannedTitle.trim()) {
        const isParked = unplannedEvent === 'parked-for-later';
        newUnplannedItem = {
          id: `unp-${Date.now()}`,
          kind: 'task',
          title: unplannedTitle.trim(),
          createdAt: nowIso,
          updatedAt: nowIso,
          timeOfDayBucket: getTimeOfDayBucket(nowIso),
          status: isParked ? 'parked' : 'queued',
          initialEstimatedMinutes: timerSettings.focusMinutes,
          estimatedMinutes: timerSettings.focusMinutes,
          estimatedPomos: 1,
          estimateConfidence: 'low',
          actualMinutes: 0,
          completedPomos: 0,
          overtimeCount: 0,
          stakeTier: 'low',
          reversibility: 'two-way',
          recommendedTimerMode: 'focus',
          options: [],
          wasUnplannedPivot: !isParked,
          category: 'comms-commitments',
          socialContext: 'external-ask',
          bandwidth: 'normal',
          internalState: 'external-pressure',
          deadlineReality: isParked ? 'felt-self-imposed' : 'real-today',
          parkedReason: isParked ? 'Interrupted during focus block — parked cleanly.' : undefined,
          unparkLabel: isParked ? 'Tomorrow morning' : undefined,
          holdingReplyScript: isParked ? holdingScripts[0]?.script : undefined,
          dragCauses: [],
          closureReps: 0,
          reopenedCount: 0,
        };
      }

      await logBreakCalibration(log, {
        revisedAdditionalPomos:
          progressStatus === 'dragging' && revisedAdditionalPomos > 0
            ? revisedAdditionalPomos
            : undefined,
        newUnplannedItem,
      });
      setSaved(true);
    } finally {
      setIsSaving(false);
    }
  };

  // Long break retro stats
  const todayStr = new Date().toISOString().slice(0, 10);
  const todayItems = items.filter(
    (i) => i.updatedAt.startsWith(todayStr) || i.status === 'queued',
  );
  const totalEstMins = todayItems.reduce((sum, i) => sum + i.initialEstimatedMinutes, 0);
  const totalActualMins = todayItems.reduce((sum, i) => sum + i.actualMinutes, 0);
  const unplannedPivotsToday = calibrations.filter(
    (c) => c.timestamp.startsWith(todayStr) && c.unplannedEvent === 'pivoted',
  ).length;

  const dueDecisions = items.filter(
    (item) =>
      item.kind === 'decision' &&
      item.status === 'completed' &&
      Boolean(item.checkInDueAt) &&
      new Date(item.checkInDueAt as string).getTime() <= Date.now(),
  );

  const lowStakesQueued = items.filter(
    (item) => item.status === 'queued' && item.stakeTier === 'low',
  );

  if (saved) {
    return (
      <section className="rounded-2xl border border-sky-500/35 bg-sky-500/10 p-5 text-center shadow-sm">
        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-sky-500/20 text-sky-600 dark:text-sky-300">
          <Coffee className="h-5 w-5" />
        </div>
        <h3 className="mt-2.5 text-base font-semibold text-slate-900 dark:text-slate-100">
          Calibration Saved — Enjoy Your Break
        </h3>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
          Step away from the screen, stretch, and let your brain reset.
        </p>
        <button
          type="button"
          onClick={onDismiss}
          className="mt-3 rounded-xl border border-sky-500/30 bg-white/80 px-3.5 py-1.5 text-xs font-semibold text-sky-700 transition hover:bg-white dark:bg-slate-900/70 dark:text-sky-300"
        >
          Hide Panel
        </button>
      </section>
    );
  }

  return (
    <section
      aria-label={breakKind === 'short-break' ? 'Short Break 15s Pulse' : 'Long Break 45s Retro'}
      className={`rounded-2xl border p-5 shadow-sm ${
        breakKind === 'long-break'
          ? 'border-indigo-500/35 bg-indigo-500/[0.06]'
          : 'border-sky-500/35 bg-sky-500/[0.06]'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${
              breakKind === 'long-break'
                ? 'bg-indigo-500/20 text-indigo-700 dark:text-indigo-300'
                : 'bg-sky-500/20 text-sky-700 dark:text-sky-300'
            }`}
          >
            {breakKind === 'long-break' ? 'Long Break · 45s Block Retro' : 'Short Break · 15s Pulse'}
          </span>
          <h3 className="mt-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
            {breakKind === 'long-break'
              ? 'Zoom Out & Prune Before the Next Sprint'
              : activeItem
                ? `How did "${activeItem.title}" go?`
                : 'Quick Block Calibration'}
          </h3>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-200/60 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          aria-label="Dismiss break calibration"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {breakKind === 'short-break' ? (
        <div className="mt-4 space-y-4">
          {/* Progress on Active Item */}
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Progress on Active Item
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setProgressStatus('finished');
                  if (activeItem) setCompletionTargetId(activeItem.id);
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  progressStatus === 'finished'
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Finished!
              </button>
              <button
                type="button"
                onClick={() => setProgressStatus('on-track')}
                className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  progressStatus === 'on-track'
                    ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                On Track
              </button>
              <button
                type="button"
                onClick={() => setProgressStatus('dragging')}
                className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  progressStatus === 'dragging'
                    ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-200'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                Dragging / Over Estimate
              </button>
            </div>

            {progressStatus === 'dragging' && (
              <div className="mt-3 space-y-3 rounded-xl border border-amber-500/30 bg-white/80 p-3 dark:bg-slate-900/70">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Primary Drag Cause
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {DRAG_CAUSES.map((cause) => (
                      <button
                        key={cause}
                        type="button"
                        onClick={() => setDragCause(cause)}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                          dragCause === cause
                            ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-200'
                            : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {DRAG_CAUSE_LABELS[cause]}
                      </button>
                    ))}
                  </div>
                </div>

                {dragCause === 'hidden-decision' && activeItem && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-200">
                      <GitBranchPlus className="h-3.5 w-3.5" />
                      Spin Off 3m Snap Decision
                    </div>
                    {spinOffDone ? (
                      <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-300">
                        Spun off and selected in queue ✓
                      </p>
                    ) : (
                      <div className="mt-1.5 flex gap-2">
                        <input
                          type="text"
                          value={spinOffTitle}
                          onChange={(e) => setSpinOffTitle(e.target.value)}
                          placeholder="What exact decision is blocking this task?"
                          className="flex-1 rounded-lg border border-amber-500/30 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:bg-slate-950 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          disabled={!spinOffTitle.trim()}
                          onClick={() => void handleSpinOff()}
                          className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-40"
                        >
                          Spin Off
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Revise remaining estimate:
                  </span>
                  {[0, 1, 2].map((add) => (
                    <button
                      key={add}
                      type="button"
                      onClick={() => setRevisedAdditionalPomos(add)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                        revisedAdditionalPomos === add
                          ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                          : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {add === 0 ? 'Keep Est' : `+${add} Pomo${add > 1 ? 's' : ''}`}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Unplanned Pivot Check */}
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Did anything unexpected come up (Slack ask, urgent request)?
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {(
                [
                  ['none', 'No — stayed on plan'],
                  ['pivoted', 'Yes — I pivoted to it'],
                  ['parked-for-later', 'Yes — Park on Purpose for later'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setUnplannedEvent(val)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    unplannedEvent === val
                      ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {unplannedEvent !== 'none' && (
              <div className="mt-2.5 space-y-2.5 rounded-xl border border-slate-200 bg-white/80 p-3 dark:border-slate-700 dark:bg-slate-900/70">
                <input
                  type="text"
                  value={unplannedTitle}
                  onChange={(e) => setUnplannedTitle(e.target.value)}
                  placeholder={
                    unplannedEvent === 'pivoted'
                      ? 'What did you pivot to?'
                      : 'What are you parking cleanly for later?'
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />

                {unplannedEvent === 'parked-for-later' && holdingScripts.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      1-Click Holding Reply Scripts:
                    </div>
                    {holdingScripts.map((s, idx) => (
                      <div
                        key={s.label}
                        className="flex items-start justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50 p-2 text-xs dark:border-slate-800 dark:bg-slate-950/60"
                      >
                        <div>
                          <div className="font-semibold text-slate-700 dark:text-slate-200">
                            {s.label}
                          </div>
                          <p className="mt-0.5 text-slate-600 dark:text-slate-400">{s.script}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCopyScript(s.script, idx)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                          {copiedScriptIdx === idx ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-500" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Copy
                            </>
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSaveShortCalibration()}
              className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-500 disabled:opacity-50"
            >
              Save 15s Calibration ✓
            </button>
          </div>
        </div>
      ) : (
        /* Long Break 45s Block Retro */
        <div className="mt-4 space-y-4">
          {/* Today's Est-vs-Actual Summary */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-indigo-500/20 bg-white/80 p-3 dark:bg-slate-900/70">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Today Est
              </div>
              <div className="mt-0.5 text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {totalEstMins}m
              </div>
            </div>
            <div className="rounded-xl border border-indigo-500/20 bg-white/80 p-3 dark:bg-slate-900/70">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Today Actual
              </div>
              <div className="mt-0.5 text-base font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
                {totalActualMins}m
              </div>
            </div>
            <div className="rounded-xl border border-indigo-500/20 bg-white/80 p-3 dark:bg-slate-900/70">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Unplanned Pivots
              </div>
              <div className="mt-0.5 text-base font-bold tabular-nums text-amber-600 dark:text-amber-400">
                {unplannedPivotsToday}
              </div>
            </div>
          </div>

          {/* Quick Bandwidth Selector */}
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Current Bandwidth Check
            </div>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {BANDWIDTHS.map((bw) => (
                <button
                  key={bw}
                  type="button"
                  onClick={() => setBandwidthUpdate(bw)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    bandwidthUpdate === bw
                      ? 'border-indigo-500 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                      : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  {BANDWIDTH_LABELS[bw]}
                </button>
              ))}
            </div>
          </div>

          {/* Due Delayed Decision Check-Ins */}
          {dueDecisions.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                <BellRing className="h-3.5 w-3.5" />
                Due Decision Outcome Check-Ins
              </div>
              {dueDecisions.slice(0, 3).map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/25 bg-white/80 px-3 py-2 text-xs dark:bg-slate-900/70"
                >
                  <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                    {d.title}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCheckInTargetId(d.id)}
                    className="shrink-0 rounded-lg bg-amber-500 px-2.5 py-1 font-semibold text-slate-950 hover:bg-amber-400"
                  >
                    15s Check-In
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* 1-Click Park Remaining Low-Stakes Queued Items */}
          {lowStakesQueued.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Prune Low-Stakes Queue Items?
              </div>
              {lowStakesQueued.slice(0, 4).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900/70"
                >
                  <span className="truncate text-slate-700 dark:text-slate-300">{item.title}</span>
                  <button
                    type="button"
                    onClick={() =>
                      void parkItem(
                        item.id,
                        'Pruned during Long Break retro to protect energy.',
                        'Tomorrow morning',
                        generateHoldingReplies(item.title, 'tomorrow morning')[0]?.script,
                      )
                    }
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <PauseCircle className="h-3 w-3" />
                    Park
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSaveShortCalibration()}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:opacity-50"
            >
              Save Block Retro ✓
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

export default BreakCalibrationCard;
