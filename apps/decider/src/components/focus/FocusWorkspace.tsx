import { useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Check,
  Clock,
  Copy,
  GitBranchPlus,
  Inbox,
  PauseCircle,
} from 'lucide-react';
import { useDecisions } from '../../context/DecisionContext';
import { generateHoldingReplies } from '../../engine/focusEngine';
import type { QueueItem, TimerMode } from '../../types/decision';
import { CoinFlipModal } from './CoinFlipModal';
import { CompletionPulseModal } from './CompletionPulseModal';
import { IntakeCard } from './IntakeCard';
import { MorningDueStrip } from './MorningDueStrip';
import { PomodoroTimerCard } from './PomodoroTimerCard';
import { PulseCheckModal } from './PulseCheckModal';
import { QueueItemCard } from './QueueItemCard';

function formatHoursMinutes(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

function formatFinishAt(remainingMinutes: number): string {
  const finish = new Date(Date.now() + Math.max(0, remainingMinutes) * 60_000);
  return finish.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function FocusWorkspace() {
  const {
    items,
    selectedItemId,
    setSelectedItemId,
    setCompletionTargetId,
    parkItem,
    unparkItemToQueue,
    removeItem,
    spinOffBlockingDecision,
  } = useDecisions();

  const [timerMode, setTimerMode] = useState<TimerMode>('focus');
  const [focusOverrideMinutes, setFocusOverrideMinutes] = useState<number | null>(null);
  const [pulseCheckOpen, setPulseCheckOpen] = useState(false);
  const [pulseCheckPending, setPulseCheckPending] = useState(false);
  const [pulseCheckBreakKind, setPulseCheckBreakKind] = useState<'short-break' | 'long-break'>(
    'short-break',
  );
  const [consecutiveSkips, setConsecutiveSkips] = useState(0);

  // Coin Flip Modal state
  const [coinFlipState, setCoinFlipState] = useState<{
    isOpen: boolean;
    optionA: string;
    optionB: string;
  }>({ isOpen: false, optionA: 'Option A', optionB: 'Option B' });

  // Inline Spin-Off Decision state for a queued task
  const [spinOffTarget, setSpinOffTarget] = useState<QueueItem | null>(null);
  const [spinOffTitle, setSpinOffTitle] = useState('');

  // Clipboard feedback for parked holding replies
  const [copiedParkedId, setCopiedParkedId] = useState<string | null>(null);

  const queuedItems = useMemo(
    () => items.filter((item) => item.status === 'queued'),
    [items],
  );

  const parkedItems = useMemo(
    () => items.filter((item) => item.status === 'parked'),
    [items],
  );

  const activeItem = useMemo(() => {
    if (selectedItemId) {
      const found = queuedItems.find((i) => i.id === selectedItemId);
      if (found) return found;
    }
    return queuedItems[0] ?? null;
  }, [queuedItems, selectedItemId]);

  const queueSummary = useMemo(() => {
    const totalEstMins = queuedItems.reduce((sum, i) => sum + i.estimatedMinutes, 0);
    const totalDoneMins = queuedItems.reduce((sum, i) => sum + i.actualMinutes, 0);
    const remainingMins = queuedItems.reduce(
      (sum, i) => sum + Math.max(0, i.estimatedMinutes - i.actualMinutes),
      0,
    );
    return { totalEstMins, totalDoneMins, remainingMins };
  }, [queuedItems]);

  const handleSelectItem = (item: QueueItem) => {
    setSelectedItemId(item.id);
    setTimerMode('focus');
    if (item.kind === 'decision' && item.estimatedMinutes <= 10) {
      setFocusOverrideMinutes(5);
    } else {
      setFocusOverrideMinutes(null);
    }
  };

  const handlePulseCheckRequired = (breakKind: 'short-break' | 'long-break') => {
    setPulseCheckBreakKind(breakKind);
    setPulseCheckPending(true);
    setPulseCheckOpen(true);
  };

  const handleParkQueueItem = async (item: QueueItem) => {
    const defaultScript = generateHoldingReplies(item.title, 'tomorrow morning')[0]?.script;
    await parkItem(
      item.id,
      'Parked intentionally to protect today’s focus.',
      'Tomorrow morning',
      defaultScript,
    );
  };

  const handleCopyHoldingReply = async (item: QueueItem) => {
    const script =
      item.holdingReplyScript ||
      generateHoldingReplies(item.title, item.unparkLabel || 'tomorrow morning')[0]?.script ||
      '';
    if (!script) return;
    try {
      await navigator.clipboard.writeText(script);
      setCopiedParkedId(item.id);
      window.setTimeout(() => setCopiedParkedId(null), 1800);
    } catch {
      // Ignore clipboard errors in restricted environments
    }
  };

  const handleConfirmSpinOff = async () => {
    if (!spinOffTarget || !spinOffTitle.trim()) return;
    await spinOffBlockingDecision(spinOffTarget.id, spinOffTitle.trim(), [
      'Option A',
      'Option B',
    ]);
    setTimerMode('focus');
    setFocusOverrideMinutes(5);
    setSpinOffTarget(null);
    setSpinOffTitle('');
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-12">
      {/* 1. Morning Due Delayed Decision Outcome Check-Ins */}
      <MorningDueStrip />

      {/* 2. Pomodoro Timer Card */}
      <PomodoroTimerCard
        activeItem={activeItem}
        mode={timerMode}
        focusOverrideMinutes={focusOverrideMinutes}
        pulseCheckPending={pulseCheckPending}
        onFocusOverrideChange={setFocusOverrideMinutes}
        onModeChange={setTimerMode}
        onPulseCheckRequired={handlePulseCheckRequired}
        onOpenCoinFlip={(optionA, optionB) =>
          setCoinFlipState({ isOpen: true, optionA, optionB })
        }
      />

      {/* 3. Manual Pulse Check Trigger */}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => {
            setPulseCheckBreakKind(
              timerMode === 'long-break' ? 'long-break' : 'short-break',
            );
            setPulseCheckOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <Activity className="h-3.5 w-3.5 text-amber-500" />
          Run Pulse Check
        </button>
      </div>

      {/* 4. Today's Queue */}
      <section aria-label="Today's Queue" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Today&apos;s Queue
            </h2>
            <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {queuedItems.length}
            </span>
          </div>

          {/* Pomofocus-style summary strip */}
          <div className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium tabular-nums text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
            <Clock className="h-3.5 w-3.5 text-emerald-500" />
            <span>
              Est: <strong className="text-slate-900 dark:text-white">{formatHoursMinutes(queueSummary.totalEstMins)}</strong>
            </span>
            <span className="text-slate-300 dark:text-slate-700">·</span>
            <span>
              Done: <strong className="text-slate-900 dark:text-white">{formatHoursMinutes(queueSummary.totalDoneMins)}</strong>
            </span>
            <span className="text-slate-300 dark:text-slate-700">·</span>
            <span>
              Finish at <strong className="text-emerald-600 dark:text-emerald-400">~{formatFinishAt(queueSummary.remainingMins)}</strong>
            </span>
          </div>
        </div>

        {/* Inline Spin-Off Decision Bar */}
        {spinOffTarget && (
          <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-200">
              <GitBranchPlus className="h-3.5 w-3.5" />
              Spin Off 5m Blocking Decision from &ldquo;{spinOffTarget.title}&rdquo;
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <input
                type="text"
                value={spinOffTitle}
                onChange={(e) => setSpinOffTitle(e.target.value)}
                placeholder="What blocking decision needs a quick 5-minute Focus block?"
                className="min-w-[200px] flex-1 rounded-xl border border-amber-500/30 bg-white px-3 py-1.5 text-xs text-black placeholder:text-slate-400 focus:outline-none dark:bg-slate-950 dark:text-slate-100"
              />
              <button
                type="button"
                disabled={!spinOffTitle.trim()}
                onClick={() => void handleConfirmSpinOff()}
                className="rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
              >
                Create &amp; Set 5m
              </button>
              <button
                type="button"
                onClick={() => {
                  setSpinOffTarget(null);
                  setSpinOffTitle('');
                }}
                className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-white/60 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {queuedItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center dark:border-slate-800 dark:bg-slate-900/40">
            <Inbox className="mx-auto h-6 w-6 text-slate-400" />
            <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-300">
              Your queue is clear.
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Add your next Execution Task or Decision below to start a focused block.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {queuedItems.map((item) => (
              <QueueItemCard
                key={item.id}
                item={item}
                isSelected={activeItem?.id === item.id}
                onSelect={handleSelectItem}
                onComplete={(id) => setCompletionTargetId(id)}
                onPark={(it) => void handleParkQueueItem(it)}
                onDelete={(id) => void removeItem(id)}
                onSpinOffDecision={(parent) => {
                  setSpinOffTarget(parent);
                  setSpinOffTitle('');
                }}
              />
            ))}
          </div>
        )}
      </section>

      {/* 5. Always-Visible Full Characterization Intake */}
      <IntakeCard />

      {/* 6. Parked on Purpose (Contained Loops ✓) */}
      <section aria-label="Parked on Purpose" className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PauseCircle className="h-4 w-4 text-sky-500" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Parked on Purpose (Contained Loops ✓)
            </h2>
            <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-xs font-semibold tabular-nums text-sky-700 dark:text-sky-300">
              {parkedItems.length}
            </span>
          </div>
        </div>

        {parkedItems.length === 0 ? (
          <p className="rounded-2xl border border-slate-200/80 bg-slate-50/50 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400">
            No parked items yet. Parking non-urgent asks cleanly keeps your focus block intact.
          </p>
        ) : (
          <div className="space-y-2">
            {parkedItems.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900/80"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {item.title}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {item.unparkLabel ? `Revisit: ${item.unparkLabel}` : 'Parked cleanly'}
                    {item.parkedReason ? ` · ${item.parkedReason}` : ''}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopyHoldingReply(item)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    {copiedParkedId === item.id ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                        Copied Reply
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy Holding Reply
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void unparkItemToQueue(item.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-sky-500"
                  >
                    <ArrowUpRight className="h-3.5 w-3.5" />
                    Unpark to Queue
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 7. Modals */}
      <PulseCheckModal
        isOpen={pulseCheckOpen}
        breakKind={pulseCheckBreakKind}
        activeItem={activeItem}
        consecutiveSkips={consecutiveSkips}
        onResolved={() => {
          setPulseCheckOpen(false);
          setPulseCheckPending(false);
          setConsecutiveSkips(0);
        }}
        onSkipped={() => {
          setPulseCheckOpen(false);
          setPulseCheckPending(false);
          setConsecutiveSkips((prev) => prev + 1);
        }}
        onAdjustFocusMinutes={(mins) => {
          setTimerMode('focus');
          setFocusOverrideMinutes(mins);
        }}
      />
      <CompletionPulseModal />
      <CoinFlipModal
        isOpen={coinFlipState.isOpen}
        onClose={() => setCoinFlipState((prev) => ({ ...prev, isOpen: false }))}
        optionA={coinFlipState.optionA}
        optionB={coinFlipState.optionB}
      />
    </div>
  );
}

export default FocusWorkspace;
