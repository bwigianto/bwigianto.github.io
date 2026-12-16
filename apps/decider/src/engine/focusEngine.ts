import type {
  DeadlineReality,
  InternalState,
  ItemKind,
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
  recommendedTimerMode: 'focus' | 'snap';
  suggestedMaxMinutes?: number;
  warnings: string[];
}

export function evaluateIntakeGuardrails(draft: IntakeGuardrailInput): IntakeGuardrailResult {
  const warnings: string[] = [];
  let recommendedTimerMode: 'focus' | 'snap' = 'focus';
  let suggestedMaxMinutes: number | undefined;

  // Recommend Snap Cap for low-stakes or two-way parity decisions
  if (
    draft.kind === 'decision' &&
    (draft.stakeTier === 'low' ||
      (draft.reversibility === 'two-way' && draft.clarity === 'parity-tie'))
  ) {
    recommendedTimerMode = 'snap';
    suggestedMaxMinutes = draft.clarity === 'parity-tie' ? 3 : 5;
  }

  // Catch over-budgeting low-stakes two-way doors
  if (draft.stakeTier === 'low' && draft.reversibility === 'two-way') {
    if (draft.kind === 'decision' && draft.estimatedMinutes > 10) {
      warnings.push(
        `Low-stakes two-way decision budgeted at ${draft.estimatedMinutes}m — cap at a 3–5m Snap block so it doesn't expand to fill 25m.`,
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
    recommendedTimerMode,
    suggestedMaxMinutes,
    warnings,
  };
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
