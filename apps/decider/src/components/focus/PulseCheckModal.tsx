import { useMemo, useState } from 'react';
import {
  Activity,
  Check,
  CheckCircle2,
  Copy,
  GitBranchPlus,
  PauseCircle,
  Sparkles,
} from 'lucide-react';
import { useDecisions } from '../../context/DecisionContext';
import {
  generateHoldingReplies,
  generatePulseCheckNudge,
  getTimeOfDayBucket,
} from '../../engine/focusEngine';
import {
  BANDWIDTH_LABELS,
  DRAG_CAUSE_LABELS,
  type BandwidthState,
  type BreakCalibrationLog,
  type DragCause,
  type QueueItem,
} from '../../types/decision';

interface PulseCheckModalProps {
  isOpen: boolean;
  breakKind: 'short-break' | 'long-break';
  activeItem: QueueItem | null;
  consecutiveSkips: number;
  onResolved: () => void;
  onSkipped: () => void;
  onAdjustFocusMinutes: (mins: number) => void;
}

const DRAG_CAUSES: DragCause[] = [
  'bigger-scope',
  'hidden-decision',
  'perfectionism',
  'distracted-low-energy',
];

const BANDWIDTHS: BandwidthState[] = ['fresh', 'normal', 'depleted'];

export function PulseCheckModal({
  isOpen,
  breakKind,
  activeItem,
  consecutiveSkips,
  onResolved,
  onSkipped,
  onAdjustFocusMinutes,
}: PulseCheckModalProps) {
  const {
    timerSettings,
    taxonomyVersion,
    logBreakCalibration,
    spinOffBlockingDecision,
    setCompletionTargetId,
    parkItem,
  } = useDecisions();

  const [progressStatus, setProgressStatus] = useState<'finished' | 'on-track' | 'dragging'>(
    'on-track',
  );
  const [dragCause, setDragCause] = useState<DragCause | undefined>(undefined);
  const [revisedAdditionalPomos, setRevisedAdditionalPomos] = useState<number>(0);

  const [spinOffTitle, setSpinOffTitle] = useState('');
  const [spinOffDone, setSpinOffDone] = useState(false);

  const [unplannedEvent, setUnplannedEvent] = useState<'none' | 'pivoted' | 'parked-for-later'>(
    'none',
  );
  const [unplannedTitle, setUnplannedTitle] = useState('');
  const [copiedScriptIdx, setCopiedScriptIdx] = useState<number | null>(null);

  const [bandwidthUpdate, setBandwidthUpdate] = useState<BandwidthState>('normal');
  const [isSaving, setIsSaving] = useState(false);

  const nudge = useMemo(
    () =>
      generatePulseCheckNudge({
        activeItem,
        progressStatus,
        dragCause,
        consecutiveSkips,
      }),
    [activeItem, progressStatus, dragCause, consecutiveSkips],
  );

  if (!isOpen) return null;

  const holdingScripts =
    unplannedEvent === 'parked-for-later'
      ? generateHoldingReplies(unplannedTitle || 'this request', 'tomorrow morning')
      : [];

  const resetLocalState = () => {
    setProgressStatus('on-track');
    setDragCause(undefined);
    setRevisedAdditionalPomos(0);
    setSpinOffTitle('');
    setSpinOffDone(false);
    setUnplannedEvent('none');
    setUnplannedTitle('');
    setCopiedScriptIdx(null);
  };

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
    onAdjustFocusMinutes(5);
  };

  const handleSave = async () => {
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
        skipped: false,
      };

      let newUnplannedItem: QueueItem | undefined;
      if (unplannedEvent !== 'none' && unplannedTitle.trim()) {
        const isParked = unplannedEvent === 'parked-for-later';
        newUnplannedItem = {
          id: `task-${Date.now()}`,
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
          options: [],
          wasUnplannedPivot: unplannedEvent === 'pivoted',
          tags: [],
          tagStatus: 'pending',
          taxonomyVersion,
          socialContext: 'external-ask',
          bandwidth: bandwidthUpdate,
          internalState: 'external-pressure',
          deadlineReality: isParked ? 'felt-self-imposed' : 'real-today',
          parkedReason: isParked ? 'Parked during Pulse Check to protect focus.' : undefined,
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

      if (progressStatus === 'finished' && activeItem) {
        setCompletionTargetId(activeItem.id);
      }

      resetLocalState();
      onResolved();
    } finally {
      setIsSaving(false);
    }
  };

  const handleSkip = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const log: BreakCalibrationLog = {
        id: `cal-${Date.now()}`,
        timestamp: new Date().toISOString(),
        breakKind,
        activeItemId: activeItem?.id,
        activeItemTitle: activeItem?.title,
        progressStatus: 'on-track',
        unplannedEvent: 'none',
        skipped: true,
      };
      await logBreakCalibration(log);
      resetLocalState();
      onSkipped();
    } finally {
      setIsSaving(false);
    }
  };

  const handleShipNow = () => {
    if (!activeItem) return;
    setCompletionTargetId(activeItem.id);
    resetLocalState();
    onResolved();
  };

  const handleParkNow = async () => {
    if (!activeItem) return;
    const defaultScript = generateHoldingReplies(activeItem.title, 'tomorrow morning')[0]?.script;
    await parkItem(
      activeItem.id,
      'Parked during Pulse Check to prevent low-value overrun.',
      'Tomorrow morning',
      defaultScript,
    );
    resetLocalState();
    onResolved();
  };

  const nudgeStyles =
    nudge.tone === 'rose'
      ? 'border-rose-500/40 bg-rose-500/10 text-rose-900 dark:text-rose-100'
      : nudge.tone === 'amber'
        ? 'border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-100'
        : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-900 dark:text-emerald-100';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pulse Check"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6 dark:border-slate-700 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Pulse Check
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {breakKind === 'long-break'
                  ? 'Long break complete — calibrate before the next cycle.'
                  : 'Break complete — quick calibration before starting your next Focus block.'}
              </p>
            </div>
          </div>
          {activeItem && (
            <span className="shrink-0 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              {activeItem.actualMinutes}m / {activeItem.estimatedMinutes}m
            </span>
          )}
        </div>

        {/* Wry & Direct Coach Nudge */}
        <div className={`mt-4 rounded-2xl border p-3.5 ${nudgeStyles}`}>
          <div className="flex items-center gap-1.5 text-xs font-bold">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>{nudge.headline}</span>
          </div>
          <p className="mt-1 text-xs leading-relaxed opacity-90">{nudge.body}</p>
        </div>

        {/* Question 1: Progress */}
        <div className="mt-4 space-y-2">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
            1. How did that block go{activeItem ? ` on "${activeItem.title}"` : ''}?
          </label>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['finished', 'Finished'],
                ['on-track', 'On Track'],
                ['dragging', 'Dragging'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setProgressStatus(val)}
                className={`rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                  progressStatus === val
                    ? val === 'finished'
                      ? 'border-emerald-500 bg-emerald-600 text-white shadow-sm'
                      : val === 'dragging'
                        ? 'border-rose-500 bg-rose-600 text-white shadow-sm'
                        : 'border-sky-500 bg-sky-600 text-white shadow-sm'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Dragging Diagnosis & Readjustment */}
        {progressStatus === 'dragging' && (
          <div className="mt-4 space-y-3 rounded-2xl border border-rose-500/25 bg-rose-500/[0.04] p-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                What caused the drag?
              </label>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                {DRAG_CAUSES.map((cause) => (
                  <button
                    key={cause}
                    type="button"
                    onClick={() => setDragCause(cause)}
                    className={`rounded-xl border px-2.5 py-2 text-left text-xs font-medium transition ${
                      dragCause === cause
                        ? 'border-rose-500 bg-rose-500/20 text-rose-900 dark:text-rose-100'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                    }`}
                  >
                    {DRAG_CAUSE_LABELS[cause]}
                  </button>
                ))}
              </div>
            </div>

            {/* Re-estimate */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Add extra blocks to budget:
              </span>
              <div className="flex gap-1.5">
                {[0, 1, 2, 3].map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setRevisedAdditionalPomos(p)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold tabular-nums transition ${
                      revisedAdditionalPomos === p
                        ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-950'
                        : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                    }`}
                  >
                    +{p}p
                  </button>
                ))}
              </div>
            </div>

            {/* Spin Off Blocker */}
            {dragCause === 'hidden-decision' && activeItem && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200">
                  <GitBranchPlus className="h-3.5 w-3.5" />
                  Spin Off 5m Blocking Decision
                </div>
                {spinOffDone ? (
                  <p className="mt-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    Spun off to top of queue and set next Focus block to 5m.
                  </p>
                ) : (
                  <div className="mt-2 flex gap-2">
                    <input
                      type="text"
                      value={spinOffTitle}
                      onChange={(e) => setSpinOffTitle(e.target.value)}
                      placeholder="What decision is blocking this task?"
                      className="flex-1 rounded-xl border border-amber-500/30 bg-white px-3 py-1.5 text-xs text-black placeholder:text-slate-400 focus:outline-none dark:bg-slate-950 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      disabled={!spinOffTitle.trim()}
                      onClick={() => void handleSpinOff()}
                      className="rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
                    >
                      Spin Off
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Quick 1-click Readjustment Actions */}
        {activeItem && progressStatus !== 'finished' && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleShipNow}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-500/20 dark:text-emerald-200"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Ship as Good Enough
            </button>
            <button
              type="button"
              onClick={() => void handleParkNow()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <PauseCircle className="h-3.5 w-3.5" />
              Park for Later
            </button>
            {dragCause === 'distracted-low-energy' && (
              <button
                type="button"
                onClick={() => onAdjustFocusMinutes(15)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs font-semibold text-sky-800 transition hover:bg-sky-500/20 dark:text-sky-200"
              >
                Drop Next Block to 15m
              </button>
            )}
          </div>
        )}

        {/* Question 2: Unplanned Detour */}
        <div className="mt-4 space-y-2">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
            2. Did an unplanned request interrupt you?
          </label>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['none', 'No detour'],
                ['pivoted', 'Pivoted to it'],
                ['parked-for-later', 'Parked it cleanly'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setUnplannedEvent(val)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  unplannedEvent === val
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-950'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {unplannedEvent !== 'none' && (
            <div className="space-y-2 pt-1">
              <input
                type="text"
                value={unplannedTitle}
                onChange={(e) => setUnplannedTitle(e.target.value)}
                placeholder="What was the unplanned request?"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-black placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              {holdingScripts.length > 0 && (
                <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Copy a quick holding reply:
                  </div>
                  {holdingScripts.slice(0, 2).map((h, idx) => (
                    <div
                      key={h.label}
                      className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300"
                    >
                      <span className="truncate">{h.script}</span>
                      <button
                        type="button"
                        onClick={() => void handleCopyScript(h.script, idx)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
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

        {/* Long Break Bandwidth Check */}
        {breakKind === 'long-break' && (
          <div className="mt-4 space-y-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              3. Energy check after the long break:
            </label>
            <div className="grid grid-cols-3 gap-2">
              {BANDWIDTHS.map((bw) => (
                <button
                  key={bw}
                  type="button"
                  onClick={() => setBandwidthUpdate(bw)}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    bandwidthUpdate === bw
                      ? 'border-indigo-500 bg-indigo-600 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  {BANDWIDTH_LABELS[bw]}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSkip()}
            className="text-xs font-medium text-slate-400 underline-offset-2 transition hover:text-slate-600 hover:underline dark:text-slate-500 dark:hover:text-slate-300"
          >
            Skip for now{consecutiveSkips > 0 ? ` (${consecutiveSkips} skipped)` : ''}
          </button>

          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-2 rounded-2xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-500 disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" />
            {progressStatus === 'finished'
              ? 'Save & Seal Item'
              : 'Save & Unlock Next Focus Block'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default PulseCheckModal;
