import type {
  DeadlineReality,
  DragCause,
  InternalState,
  ItemKind,
  QueueItem,
  Reversibility,
  StakeTier,
  TimeOfDayBucket,
  WinnerClarity,
} from '../types/decision';

export interface IntakeGuardrailInput {
  kind: ItemKind;
  stakeTier: StakeTier;
  reversibility: Reversibility;
  estimatedMinutes: number;
  clarity?: WinnerClarity;
  internalState: InternalState;
  deadlineReality: DeadlineReality;
  optionCount: number;
}

export interface IntakeGuardrailResult {
  suggestedMaxMinutes?: number;
  warnings: string[];
}

export function evaluateIntakeGuardrails(draft: IntakeGuardrailInput): IntakeGuardrailResult {
  const warnings: string[] = [];
  let suggestedMaxMinutes: number | undefined;

  // Recommend short Focus cap for low-stakes or two-way parity decisions
  if (
    draft.kind === 'decision' &&
    (draft.stakeTier === 'low' ||
      (draft.reversibility === 'two-way' && draft.clarity === 'parity-tie'))
  ) {
    suggestedMaxMinutes = 5;
  }

  // Catch over-budgeting low-stakes two-way doors
  if (draft.stakeTier === 'low' && draft.reversibility === 'two-way') {
    if (draft.kind === 'decision' && draft.estimatedMinutes > 10) {
      warnings.push(
        `Low-stakes two-way decision budgeted at ${draft.estimatedMinutes}m — cap at a 5m Focus block so it doesn't expand to fill 25m.`,
      );
      suggestedMaxMinutes = 5;
    } else if (draft.kind === 'task' && draft.estimatedMinutes > 25) {
      warnings.push(
        `Low-stakes reversible task budgeted at ${draft.estimatedMinutes}m — tighten your "Good Enough" bar to 1 Pomodoro (25m) max.`,
      );
      suggestedMaxMinutes = 25;
    }
  }

  // Catch narrow binary framing on medium/high decisions
  if (draft.kind === 'decision' && draft.optionCount <= 1 && draft.stakeTier !== 'low') {
    warnings.push(
      'Binary Yes/No framing on a non-trivial decision — add at least one Option C middle path before starting the clock.',
    );
  }

  // Catch felt / self-imposed urgency + open-loop itch
  if (
    draft.deadlineReality === 'felt-self-imposed' &&
    (draft.internalState === 'open-loop-itch' || draft.internalState === 'external-pressure')
  ) {
    warnings.push(
      'Felt urgency with no real deadline today — consider "Park on Purpose for Later" if today’s queue is already full.',
    );
  }

  return {
    suggestedMaxMinutes,
    warnings,
  };
}

export interface PulseCheckNudge {
  headline: string;
  body: string;
  tone: 'emerald' | 'amber' | 'rose';
}

export function generatePulseCheckNudge(params: {
  activeItem: QueueItem | null;
  progressStatus: 'finished' | 'on-track' | 'dragging';
  dragCause?: DragCause;
  consecutiveSkips: number;
}): PulseCheckNudge {
  const { activeItem, progressStatus, dragCause, consecutiveSkips } = params;

  if (consecutiveSkips >= 2 && progressStatus !== 'finished') {
    return {
      headline: `You've skipped ${consecutiveSkips} Pulse Checks in a row`,
      body: 'Flying blind is how a 15-minute task quietly eats your whole afternoon. Take 15 seconds to calibrate before starting the next block.',
      tone: 'rose',
    };
  }

  if (!activeItem) {
    return {
      headline: 'No active item on the board',
      body: 'Pick or add one clear target before starting your next Focus block so the clock has a job.',
      tone: 'amber',
    };
  }

  const ratio =
    activeItem.estimatedMinutes > 0
      ? activeItem.actualMinutes / activeItem.estimatedMinutes
      : 0;
  const isOverBudget = activeItem.actualMinutes > activeItem.estimatedMinutes && activeItem.estimatedMinutes > 0;
  const isLowStakes = activeItem.stakeTier === 'low';

  if (progressStatus === 'finished') {
    return {
      headline: 'Nice — lock it in and move on',
      body: isOverBudget
        ? `Done in ${activeItem.actualMinutes}m vs ${activeItem.estimatedMinutes}m budgeted. Seal it now and note the overrun so future estimates sharpen.`
        : `Wrapped in ${activeItem.actualMinutes}m (budget: ${activeItem.estimatedMinutes}m). Seal the win before scope creep sneaks back in.`,
      tone: 'emerald',
    };
  }

  if (progressStatus === 'dragging') {
    if (dragCause === 'perfectionism') {
      return {
        headline: 'Perfectionism is charging rent',
        body: isLowStakes
          ? `You're ${activeItem.actualMinutes}m into a low-stakes ${activeItem.reversibility} item (budget: ${activeItem.estimatedMinutes}m). Ship the 80% version right now.`
          : `Polishing past "Good Enough" at ${activeItem.actualMinutes}m / ${activeItem.estimatedMinutes}m. Either ship what you have or explicitly re-budget.`,
        tone: 'rose',
      };
    }

    if (dragCause === 'hidden-decision') {
      return {
        headline: 'A hidden decision is stalling execution',
        body: `Don't burn another 25m circling "${activeItem.title}". Spin off the blocking decision as a 5m Focus block and unblock yourself.`,
        tone: 'amber',
      };
    }

    if (dragCause === 'bigger-scope') {
      return {
        headline: 'Scope grew — own the new budget',
        body: `Currently at ${activeItem.actualMinutes}m vs ${activeItem.estimatedMinutes}m planned. Add the honest extra blocks below, or park it if it displaces higher-value work.`,
        tone: 'amber',
      };
    }

    if (dragCause === 'distracted-low-energy') {
      return {
        headline: 'Low battery beats willpower every time',
        body: `You're forcing "${activeItem.title}" on low energy. Drop the next Focus block to 15m, switch to a smaller win, or park it for later.`,
        tone: 'amber',
      };
    }

    if (isOverBudget && isLowStakes) {
      return {
        headline: `${Math.round(ratio * 100)}% of budget spent on a low-stakes item`,
        body: `You budgeted ${activeItem.estimatedMinutes}m for "${activeItem.title}" and you're at ${activeItem.actualMinutes}m. Pick a drag cause below and either ship, re-estimate, or park it.`,
        tone: 'rose',
      };
    }

    return {
      headline: 'Something is dragging — name it before restarting',
      body: `"${activeItem.title}" is at ${activeItem.actualMinutes}m / ${activeItem.estimatedMinutes}m. Tag the cause below so you readjust instead of repeating the same block.`,
      tone: 'amber',
    };
  }

  // On-track
  if (isOverBudget) {
    return {
      headline: `Heads up: past your ${activeItem.estimatedMinutes}m budget`,
      body: `You're at ${activeItem.actualMinutes}m on "${activeItem.title}" and marked "On track". Either bump the estimate honestly or ship the good-enough version.`,
      tone: 'amber',
    };
  }

  return {
    headline: 'Steady pace — ready for the next block',
    body: `${activeItem.actualMinutes}m logged of ${activeItem.estimatedMinutes}m budgeted on "${activeItem.title}". Confirm no unplanned detour crept in, then dive back in.`,
    tone: 'emerald',
  };
}

export function sendBrowserNotification(title: string, body: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    new Notification(title, {
      body,
      tag: 'decider-timer',
    });
  } catch {
    // Ignore restricted notification environments (e.g. mobile Safari without PWA SW)
  }
}

export function generateHoldingReplies(
  title: string,
  unparkLabel = 'tomorrow morning',
): { label: string; script: string }[] {
  const topic = title.trim() ? `on "${title.trim()}"` : 'on this';
  const when = unparkLabel.trim() || 'tomorrow morning';

  return [
    {
      label: 'Warm & Clear Boundary',
      script: `Got this ${topic} — I'm in a focus block and want to check my bandwidth before committing. I'll reply with a clear answer by ${when}.`,
    },
    {
      label: 'Quick Slack Hold',
      script: `Saw this! Parking it cleanly so I don't fire off a rushed reply — I'll follow up ${when}.`,
    },
    {
      label: 'Scope-Check Hold',
      script: `Thanks for flagging ${topic}. Let me check what this would displace on my plate and get back to you by ${when}.`,
    },
  ];
}

export function computeCheckInDueDate(stakeTier: StakeTier, completedAtIso: string): string {
  const d = new Date(completedAtIso);
  const days = stakeTier === 'low' ? 3 : stakeTier === 'medium' ? 14 : 30;
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

export function getTimeOfDayBucket(isoDate: string): TimeOfDayBucket {
  const d = new Date(isoDate);
  const hour = Number.isNaN(d.getTime()) ? 12 : d.getHours();
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 22) return 'evening';
  return 'late-night';
}

export function playTimerChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [587.33, 880]; // D5 -> A5 pleasant bell interval
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.16);
      gain.gain.setValueAtTime(0.001, now + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.16 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.16);
      osc.stop(now + idx * 0.16 + 0.6);
    });
  } catch {
    // Gracefully no-op in headless or restricted audio contexts
  }
}
