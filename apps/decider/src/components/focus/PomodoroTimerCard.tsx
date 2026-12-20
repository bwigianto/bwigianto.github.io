import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Coins,
  FastForward,
  Flame,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import { useDecisions } from '../../context/DecisionContext';
import { playTimerChime, sendBrowserNotification } from '../../engine/focusEngine';
import {
  TIMER_MODE_META,
  type QueueItem,
  type TimerMode,
} from '../../types/decision';

interface PomodoroTimerCardProps {
  activeItem: QueueItem | null;
  mode: TimerMode;
  focusOverrideMinutes: number | null;
  pulseCheckPending: boolean;
  onFocusOverrideChange: (mins: number | null) => void;
  onModeChange: (mode: TimerMode) => void;
  onPulseCheckRequired: (breakKind: 'short-break' | 'long-break') => void;
  onOpenCoinFlip: (optionA: string, optionB: string) => void;
}

const DEFAULT_DOC_TITLE = 'Decider — Right-Size Every Decision';

function formatClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function PomodoroTimerCard({
  activeItem,
  mode,
  focusOverrideMinutes,
  pulseCheckPending,
  onFocusOverrideChange,
  onModeChange,
  onPulseCheckRequired,
  onOpenCoinFlip,
}: PomodoroTimerCardProps) {
  const { timerSettings, recordTimerWork, setCompletionTargetId } = useDecisions();

  const [sessionFocusCount, setSessionFocusCount] = useState(0);
  const [isOvertimeBlock, setIsOvertimeBlock] = useState(false);
  const [canTriggerOvertime, setCanTriggerOvertime] = useState(false);

  const focusQuickPresets = useMemo(() => {
    const set = new Set<number>([5, 15, timerSettings.focusMinutes]);
    return Array.from(set).sort((a, b) => a - b);
  }, [timerSettings.focusMinutes]);

  const effectiveFocusMinutes = focusOverrideMinutes ?? timerSettings.focusMinutes;

  const getModeDurationSeconds = useCallback(
    (targetMode: TimerMode, customFocusMins?: number | null) => {
      if (targetMode === 'focus') {
        return (customFocusMins ?? focusOverrideMinutes ?? timerSettings.focusMinutes) * 60;
      }
      if (targetMode === 'short-break') return timerSettings.shortBreakMinutes * 60;
      return timerSettings.longBreakMinutes * 60;
    },
    [
      focusOverrideMinutes,
      timerSettings.focusMinutes,
      timerSettings.longBreakMinutes,
      timerSettings.shortBreakMinutes,
    ],
  );

  const [totalDurationSeconds, setTotalDurationSeconds] = useState(() =>
    getModeDurationSeconds(mode),
  );
  const [remainingSeconds, setRemainingSeconds] = useState(() =>
    getModeDurationSeconds(mode),
  );
  const [isRunning, setIsRunning] = useState(false);

  const targetEndMsRef = useRef<number | null>(null);
  const prevModeRef = useRef<TimerMode>(mode);
  const prevFocusOverrideRef = useRef<number | null>(focusOverrideMinutes);

  // Sync duration when mode or focus duration override changes externally
  useEffect(() => {
    const modeChanged = prevModeRef.current !== mode;
    const overrideChanged = prevFocusOverrideRef.current !== focusOverrideMinutes;
    if (modeChanged || (mode === 'focus' && overrideChanged && !isRunning)) {
      prevModeRef.current = mode;
      prevFocusOverrideRef.current = focusOverrideMinutes;
      const nextDuration = getModeDurationSeconds(mode);
      setTotalDurationSeconds(nextDuration);
      setRemainingSeconds(nextDuration);
      setIsRunning(false);
      targetEndMsRef.current = null;
      if (mode === 'focus') {
        setCanTriggerOvertime(false);
        setIsOvertimeBlock(false);
      }
    }
  }, [mode, focusOverrideMinutes, isRunning, getModeDurationSeconds]);

  const finishWorkBlockAndStartBreak = useCallback(
    (useFullBlockDuration: boolean) => {
      const elapsedSec = useFullBlockDuration
        ? totalDurationSeconds
        : Math.max(60, totalDurationSeconds - remainingSeconds);
      const elapsedMins = Math.max(1, Math.round(elapsedSec / 60));
      const pomoInc =
        mode === 'focus' && !isOvertimeBlock
          ? Number((elapsedMins / Math.max(1, timerSettings.focusMinutes)).toFixed(2))
          : 0;

      if (activeItem) {
        void recordTimerWork(activeItem.id, elapsedMins, pomoInc, isOvertimeBlock);
      }

      if (timerSettings.soundEnabled) {
        playTimerChime();
      }

      const nextCount = sessionFocusCount + 1;
      setSessionFocusCount(nextCount);
      setIsOvertimeBlock(false);
      setCanTriggerOvertime(true);

      const breakKind: 'short-break' | 'long-break' =
        nextCount % Math.max(1, timerSettings.longBreakInterval) === 0
          ? 'long-break'
          : 'short-break';

      const breakMinutes =
        breakKind === 'long-break'
          ? timerSettings.longBreakMinutes
          : timerSettings.shortBreakMinutes;

      if (timerSettings.notificationsEnabled) {
        sendBrowserNotification(
          'Focus block complete',
          `${breakKind === 'long-break' ? 'Long' : 'Short'} break (${breakMinutes}m) started. Step away — Pulse Check will wait until you return.`,
        );
      }

      const breakDuration = getModeDurationSeconds(breakKind);
      prevModeRef.current = breakKind;
      onModeChange(breakKind);
      setTotalDurationSeconds(breakDuration);
      setRemainingSeconds(breakDuration);
      targetEndMsRef.current = Date.now() + breakDuration * 1000;
      setIsRunning(true);
    },
    [
      activeItem,
      getModeDurationSeconds,
      isOvertimeBlock,
      mode,
      onModeChange,
      recordTimerWork,
      remainingSeconds,
      sessionFocusCount,
      timerSettings.focusMinutes,
      timerSettings.longBreakInterval,
      timerSettings.longBreakMinutes,
      timerSettings.notificationsEnabled,
      timerSettings.shortBreakMinutes,
      timerSettings.soundEnabled,
      totalDurationSeconds,
    ],
  );

  const finishBreakAndTriggerPulseCheck = useCallback(
    (completedBreakKind: 'short-break' | 'long-break') => {
      if (timerSettings.soundEnabled) {
        playTimerChime();
      }
      if (timerSettings.notificationsEnabled) {
        sendBrowserNotification(
          'Break complete — Pulse Check',
          activeItem
            ? `Time to calibrate "${activeItem.title}" before your next Focus block.`
            : 'Take 15 seconds for a Pulse Check before your next Focus block.',
        );
      }
      setIsRunning(false);
      targetEndMsRef.current = null;
      setCanTriggerOvertime(false);

      // Prepare next Focus timer (paused until Pulse Check is resolved)
      const nextDuration = getModeDurationSeconds('focus');
      prevModeRef.current = 'focus';
      onModeChange('focus');
      setTotalDurationSeconds(nextDuration);
      setRemainingSeconds(nextDuration);

      onPulseCheckRequired(completedBreakKind);
    },
    [
      activeItem,
      getModeDurationSeconds,
      onModeChange,
      onPulseCheckRequired,
      timerSettings.notificationsEnabled,
      timerSettings.soundEnabled,
    ],
  );

  // Wall-clock accurate countdown loop
  useEffect(() => {
    if (!isRunning) return;
    if (targetEndMsRef.current === null) {
      targetEndMsRef.current = Date.now() + remainingSeconds * 1000;
    }

    const tick = () => {
      if (targetEndMsRef.current === null) return;
      const diffMs = targetEndMsRef.current - Date.now();
      if (diffMs <= 0) {
        targetEndMsRef.current = null;
        setRemainingSeconds(0);
        if (mode === 'focus') {
          finishWorkBlockAndStartBreak(true);
        } else {
          finishBreakAndTriggerPulseCheck(mode);
        }
      } else {
        setRemainingSeconds(Math.ceil(diffMs / 1000));
      }
    };

    const intervalId = window.setInterval(tick, 250);
    return () => window.clearInterval(intervalId);
  }, [
    finishBreakAndTriggerPulseCheck,
    finishWorkBlockAndStartBreak,
    isRunning,
    mode,
    remainingSeconds,
  ]);

  // Live document.title while running; restore on pause/unmount
  useEffect(() => {
    if (isRunning) {
      const modeLabel = isOvertimeBlock ? 'Overtime' : TIMER_MODE_META[mode].shortLabel;
      const itemPart = activeItem ? ` — ${activeItem.title}` : '';
      document.title = `${formatClock(remainingSeconds)} · ${modeLabel}${itemPart}`;
    } else {
      document.title = DEFAULT_DOC_TITLE;
    }
    return () => {
      document.title = DEFAULT_DOC_TITLE;
    };
  }, [activeItem, isOvertimeBlock, isRunning, mode, remainingSeconds]);

  const handleTabSelect = (nextMode: TimerMode) => {
    prevModeRef.current = nextMode;
    onModeChange(nextMode);
    const nextDuration = getModeDurationSeconds(nextMode);
    setTotalDurationSeconds(nextDuration);
    setRemainingSeconds(nextDuration);
    setIsRunning(false);
    setIsOvertimeBlock(false);
    if (nextMode === 'focus') {
      setCanTriggerOvertime(false);
    }
    targetEndMsRef.current = null;
  };

  const handleFocusPreset = (mins: number) => {
    const override = mins === timerSettings.focusMinutes ? null : mins;
    prevFocusOverrideRef.current = override;
    onFocusOverrideChange(override);
    const nextDuration = mins * 60;
    setTotalDurationSeconds(nextDuration);
    setRemainingSeconds(nextDuration);
    setIsRunning(false);
    setIsOvertimeBlock(false);
    targetEndMsRef.current = null;
  };

  const handleToggleStartPause = () => {
    if (mode === 'focus' && pulseCheckPending) {
      onPulseCheckRequired('short-break');
      return;
    }
    if (isRunning) {
      if (targetEndMsRef.current !== null) {
        const left = Math.max(0, Math.ceil((targetEndMsRef.current - Date.now()) / 1000));
        setRemainingSeconds(left);
      }
      targetEndMsRef.current = null;
      setIsRunning(false);
    } else {
      const startFrom = remainingSeconds > 0 ? remainingSeconds : totalDurationSeconds;
      setRemainingSeconds(startFrom);
      targetEndMsRef.current = Date.now() + startFrom * 1000;
      setIsRunning(true);
    }
  };

  const handleReset = () => {
    setIsRunning(false);
    targetEndMsRef.current = null;
    const duration = isOvertimeBlock ? 5 * 60 : getModeDurationSeconds(mode);
    setTotalDurationSeconds(duration);
    setRemainingSeconds(duration);
  };

  const handleStartOvertime = () => {
    const overtimeSeconds = 5 * 60;
    prevModeRef.current = 'focus';
    onModeChange('focus');
    setIsOvertimeBlock(true);
    setCanTriggerOvertime(false);
    setTotalDurationSeconds(overtimeSeconds);
    setRemainingSeconds(overtimeSeconds);
    targetEndMsRef.current = Date.now() + overtimeSeconds * 1000;
    setIsRunning(true);
  };

  const modeMeta = TIMER_MODE_META[mode];
  const isWorkMode = mode === 'focus';
  const progressPct =
    totalDurationSeconds > 0
      ? Math.min(100, Math.max(0, ((totalDurationSeconds - remainingSeconds) / totalDurationSeconds) * 100))
      : 0;

  return (
    <section
      aria-label="Pomodoro Timer"
      className={`rounded-3xl border p-5 shadow-sm transition sm:p-6 ${modeMeta.ringClass}`}
    >
      {/* 3 Clean Mode Tabs */}
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        {(
          [
            ['focus', `Focus (${effectiveFocusMinutes}m)`],
            ['short-break', `Short Break (${timerSettings.shortBreakMinutes}m)`],
            ['long-break', `Long Break (${timerSettings.longBreakMinutes}m)`],
          ] as const
        ).map(([m, label]) => {
          const active = mode === m;
          return (
            <button
              key={m}
              type="button"
              onClick={() => handleTabSelect(m)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                active
                  ? 'bg-slate-900 text-white shadow-sm dark:bg-white dark:text-slate-950'
                  : 'text-slate-600 hover:bg-slate-900/5 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* Quick Focus Duration Pills (5m / 15m / default) */}
      {mode === 'focus' && (
        <div className="mt-3 flex items-center justify-center gap-1.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Length:
          </span>
          {focusQuickPresets.map((mins) => {
            const active = effectiveFocusMinutes === mins;
            return (
              <button
                key={mins}
                type="button"
                onClick={() => handleFocusPreset(mins)}
                className={`rounded-lg border px-2.5 py-0.5 text-xs font-semibold tabular-nums transition ${
                  active
                    ? 'border-emerald-500 bg-emerald-500/20 text-emerald-800 dark:text-emerald-200'
                    : 'border-slate-300/70 bg-white/60 text-slate-600 hover:bg-white dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-300'
                }`}
              >
                {mins}m
              </button>
            );
          })}
        </div>
      )}

      {/* Giant Tabular Clock */}
      <div className="mt-5 text-center">
        {isOvertimeBlock && (
          <div className="mb-1 inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
            <Flame className="h-3 w-3" />
            +5m Overtime Block (Logged as Overrun)
          </div>
        )}
        <div className="text-6xl font-bold tracking-tight tabular-nums text-slate-900 sm:text-7xl dark:text-white">
          {formatClock(remainingSeconds)}
        </div>
        <div className="mx-auto mt-3 h-1.5 max-w-xs overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              mode === 'focus'
                ? 'bg-emerald-500'
                : mode === 'short-break'
                  ? 'bg-sky-500'
                  : 'bg-indigo-500'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
        {!isWorkMode && (
          <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
            Step away and recharge — your Pulse Check will pop up when the break ends.
          </p>
        )}
      </div>

      {/* Primary Controls */}
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={handleToggleStartPause}
          className={`inline-flex min-w-[132px] items-center justify-center gap-2 rounded-2xl px-6 py-3 text-sm font-bold tracking-wide shadow-md transition ${
            isRunning
              ? 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white'
              : mode === 'short-break'
                ? 'bg-sky-600 text-white hover:bg-sky-500'
                : mode === 'long-break'
                  ? 'bg-indigo-600 text-white hover:bg-indigo-500'
                  : 'bg-emerald-600 text-white hover:bg-emerald-500'
          }`}
        >
          {isRunning ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          {isRunning ? 'PAUSE' : 'START'}
        </button>

        <button
          type="button"
          onClick={handleReset}
          title="Reset timer"
          className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white/80 px-3.5 py-3 text-xs font-semibold text-slate-700 transition hover:bg-white dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <RotateCcw className="h-4 w-4" />
          Reset
        </button>

        {isWorkMode ? (
          <button
            type="button"
            onClick={() => finishWorkBlockAndStartBreak(false)}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white/80 px-3.5 py-3 text-xs font-semibold text-slate-700 transition hover:border-sky-400 hover:text-sky-700 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-200 dark:hover:border-sky-500 dark:hover:text-sky-300"
          >
            <FastForward className="h-4 w-4" />
            Finish Block → Break
          </button>
        ) : (
          <button
            type="button"
            onClick={() => finishBreakAndTriggerPulseCheck(mode)}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-amber-400/60 bg-amber-500/15 px-3.5 py-3 text-xs font-semibold text-amber-800 transition hover:bg-amber-500/25 dark:border-amber-500/40 dark:text-amber-200"
          >
            <FastForward className="h-4 w-4" />
            End Break → Pulse Check
          </button>
        )}

        {!isWorkMode && canTriggerOvertime && (
          <button
            type="button"
            onClick={handleStartOvertime}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-3 text-xs font-semibold text-rose-700 transition hover:bg-rose-500/25 dark:text-rose-300"
          >
            <Flame className="h-4 w-4" />
            +5m Overtime
          </button>
        )}
      </div>

      {/* Active Item Banner */}
      <div className="mt-5 rounded-2xl border border-slate-200/80 bg-white/85 p-3.5 dark:border-slate-800 dark:bg-slate-900/80">
        {activeItem ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <span>Active {activeItem.kind === 'decision' ? 'Decision' : 'Task'}</span>
                <span>·</span>
                <span className="tabular-nums">
                  Block #{sessionFocusCount + 1}
                </span>
              </div>
              <div className="mt-0.5 truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                {activeItem.title}
              </div>

              {activeItem.kind === 'task' && activeItem.goodEnoughBar && (
                <div className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    &ldquo;Good Enough&rdquo; Bar:{' '}
                  </span>
                  {activeItem.goodEnoughBar}
                </div>
              )}

              {activeItem.kind === 'decision' && activeItem.options.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {activeItem.options.map((opt) => (
                    <span
                      key={opt.id}
                      className="rounded-lg bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-200"
                    >
                      {opt.label}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeItem.kind === 'decision' && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenCoinFlip(
                      activeItem.options[0]?.label || 'Option A',
                      activeItem.options[1]?.label || 'Option B',
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-500/20 dark:text-amber-200"
                >
                  <Coins className="h-3.5 w-3.5" />
                  Coin-Flip Gut Check
                </button>
              )}

              <button
                type="button"
                onClick={() => setCompletionTargetId(activeItem.id)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {activeItem.kind === 'decision' ? 'Seal' : 'Check Off'}
              </button>
            </div>
          </div>
        ) : (
          <div className="text-center text-xs text-slate-500 dark:text-slate-400">
            Select a queued task or decision below to attach it to the timer.
          </div>
        )}
      </div>
    </section>
  );
}

export default PomodoroTimerCard;
