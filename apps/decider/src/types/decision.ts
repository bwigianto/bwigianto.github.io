export type WorkspaceId = 'personal' | 'demo-dave' | 'demo-maya';
export type ActiveTab = 'focus' | 'lab' | 'history';

export type ItemKind = 'task' | 'decision';
export type TimerMode = 'focus' | 'short-break' | 'long-break';
export type ItemStatus = 'queued' | 'parked' | 'completed' | 'reviewed';

export type EstimateConfidence = 'high' | 'medium' | 'low';
export type StakeTier = 'low' | 'medium' | 'high';
export type Reversibility = 'two-way' | 'one-way';
export type WinnerClarity = 'clear-lean' | 'parity-tie' | 'unexplored';

export type TagStatus = 'pending' | 'tagged' | 'needs-review';

export interface Tag {
  id: string;
  name: string;
  definition: string;
  active: boolean;
  createdAt: string;
}

export interface TagAssignment {
  tagId: string;
  source: 'user' | 'ai';
  confidence?: number;
}

export interface TagProposal {
  id: string;
  suggestedName: string;
  suggestedDefinition: string;
  clusterItemIds: string[];
  sampleTitles: string[];
  createdAt: string;
  status: 'pending' | 'approved' | 'dismissed';
}

export function normalizeTagSlug(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .split('-')
    .filter(Boolean)
    .slice(0, 2)
    .join('-');
}

export const STARTER_TAGS: Tag[] = [
  {
    id: 'tag-career',
    name: 'career',
    definition: 'Job deliverables, workplace projects, and professional growth.',
    active: true,
    createdAt: '2026-01-01T00:00:01.000Z',
  },
  {
    id: 'tag-comms',
    name: 'comms',
    definition: 'Replies, messages, meetings, and external commitments to others.',
    active: true,
    createdAt: '2026-01-01T00:00:02.000Z',
  },
  {
    id: 'tag-finance',
    name: 'finance',
    definition: 'Budgets, bills, taxes, investments, and ongoing financial accounts.',
    active: true,
    createdAt: '2026-01-01T00:00:03.000Z',
  },
  {
    id: 'tag-purchase',
    name: 'purchase',
    definition: 'Researching, comparing, or buying products, gear, and services.',
    active: true,
    createdAt: '2026-01-01T00:00:04.000Z',
  },
  {
    id: 'tag-admin',
    name: 'admin',
    definition: 'Paperwork, legal, medical, account upkeep, and bureaucratic chores.',
    active: true,
    createdAt: '2026-01-01T00:00:05.000Z',
  },
  {
    id: 'tag-logistics',
    name: 'logistics',
    definition: 'Travel, moving, scheduling, deliveries, and coordinating plans.',
    active: true,
    createdAt: '2026-01-01T00:00:06.000Z',
  },
  {
    id: 'tag-hobbies',
    name: 'hobbies',
    definition: 'Ongoing skill, craft, fitness, coding, or creative pursuits.',
    active: true,
    createdAt: '2026-01-01T00:00:07.000Z',
  },
  {
    id: 'tag-fun',
    name: 'fun',
    definition: 'Pure leisure, entertainment, social outings, and play.',
    active: true,
    createdAt: '2026-01-01T00:00:08.000Z',
  },
  {
    id: 'tag-family',
    name: 'family',
    definition: 'Partner, kids, parents, household relationships, and shared family milestones.',
    active: true,
    createdAt: '2026-01-01T00:00:09.000Z',
  },
];

export type SocialContext =
  | 'solo-private'
  | 'solo-visible'
  | 'shared-joint'
  | 'external-ask';

export type BandwidthState = 'fresh' | 'normal' | 'depleted';

export type InternalState =
  | 'calm'
  | 'fear-wrong'
  | 'open-loop-itch'
  | 'external-pressure';

export type DeadlineReality = 'real-today' | 'flexible-real' | 'felt-self-imposed';
export type TimeOfDayBucket = 'morning' | 'afternoon' | 'evening' | 'late-night';

export type DragCause =
  | 'bigger-scope'
  | 'hidden-decision'
  | 'perfectionism'
  | 'distracted-low-energy';

export type TaskFinishQuality = 'good-enough' | 'over-polished' | 'rushed-corners';

export type LuckAttribution =
  | 'earned-reward'
  | 'bad-luck'
  | 'dumb-luck'
  | 'lesson-learned';

export interface DecisionOption {
  id: string;
  label: string;
}

export interface OutcomeReview {
  reviewedAt: string;
  outcomeScore: -2 | -1 | 0 | 1 | 2;
  actualRegret: number; // 0-10
  attribution: LuckAttribution;
  waitingCostRealized?: boolean;
  reflectionNote: string;
}

export interface QueueItem {
  id: string;
  kind: ItemKind;
  title: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  timeOfDayBucket: TimeOfDayBucket;
  status: ItemStatus;

  // Effort & Estimation Telemetry
  initialEstimatedMinutes: number; // Immutable initial estimate for Planning Fallacy math
  estimatedMinutes: number;        // Current budget
  estimatedPomos: number;          // e.g. 0.5, 1, 2, 3...
  estimateConfidence: EstimateConfidence;
  actualMinutes: number;
  completedPomos: number;
  overtimeCount: number;           // Times user clicked '+5m Overtime' refusing break

  // Stakes & Decision Architecture
  stakeTier: StakeTier;
  reversibility: Reversibility;

  // Task-Specific vs Decision-Specific Scoping
  goodEnoughBar?: string;          // Task: 1-line minimum done bar
  options: DecisionOption[];       // Decision: candidate options
  clarity?: WinnerClarity;         // Decision: clear-lean | parity-tie | unexplored
  parentTaskId?: string;           // Set when spun off as a hidden blocking decision from a dragging task
  wasUnplannedPivot?: boolean;     // True if added via Break Calibration as an unexpected Slack/urgent pivot

  // Taxonomy & Context Metadata
  tags: TagAssignment[];
  tagStatus: TagStatus;
  taxonomyVersion: number;
  socialContext: SocialContext;
  bandwidth: BandwidthState;
  internalState: InternalState;
  deadlineReality: DeadlineReality;

  // Park on Purpose Metadata
  parkedReason?: string;
  unparkLabel?: string;
  holdingReplyScript?: string;

  // Drag & Rumination Telemetry
  dragCauses: DragCause[];
  closureReps: number;
  reopenedCount: number;

  // Completion Reflection (Task vs Decision)
  taskFinishQuality?: TaskFinishQuality;
  chosenOptionLabel?: string;
  acceptedTradeoff?: string;
  predictedConfidence?: number;       // 50-100 (for decisions)
  predictedAnxietyOrUrgency?: number; // 0-10 (for decisions)
  checkInDueAt?: string;              // ISO date for delayed decision outcome check-in

  // Delayed Outcome Feedback Loop (Decisions)
  outcomeReview?: OutcomeReview;
}

export interface BreakCalibrationLog {
  id: string;
  timestamp: string;
  breakKind: 'short-break' | 'long-break';
  activeItemId?: string;
  activeItemTitle?: string;
  progressStatus: 'finished' | 'on-track' | 'dragging';
  dragCause?: DragCause;
  unplannedEvent: 'none' | 'pivoted' | 'parked-for-later';
  unplannedTitle?: string;
  bandwidthUpdate?: BandwidthState;
  skipped?: boolean;
}

export interface TimerSettings {
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  longBreakInterval: number;
  soundEnabled: boolean;
  notificationsEnabled: boolean;
}

export interface WorkspaceDataBundle {
  items: QueueItem[];
  calibrations: BreakCalibrationLog[];
  tags: Tag[];
  taxonomyVersion: number;
  timerSettings: TimerSettings;
}

export interface EffortMatrixPoint {
  id: string;
  kind: ItemKind;
  title: string;
  stakeTier: StakeTier;
  actualMinutes: number;
  initialEstimatedMinutes: number;
  zone: 'calibrated' | 'overthinking' | 'rushed-risk';
  outcomeScore?: number;
  taskFinishQuality?: TaskFinishQuality;
}

export interface CalibrationBucket {
  label: string;
  minConfidence: number;
  maxConfidence: number;
  avgPredicted: number;
  actualPositiveRate: number;
  sampleSize: number;
}

export interface UnifiedAnalyticsSummary {
  completedTasksCount: number;
  completedDecisionsCount: number;
  queuedCount: number;
  parkedCount: number;
  dueCheckInsCount: number;
  totalFocusHours: number;

  // Effort & Time Calibration
  effortMultiplier: number | null; // sum(actual) / sum(initialEstimated)
  onBudgetRate: number | null;
  goodEnoughRate: number | null;
  overPolishedRate: number | null;
  totalOvertimeRefusals: number;
  dragCauseCounts: Record<DragCause, number>;
  unplannedPivotsCount: number;
  parkedInterruptsCount: number;

  // Decision Quality & Fear-vs-Reality
  alignmentScore: number;
  fastDecisionSuccessRate: number | null;
  fastDecisionSampleSize: number;
  avgPredictedAnxiety: number | null;
  avgActualRegret: number | null;
  forecastingGap: number | null;
  totalClosureReps: number;
  brierScore: number | null;
  calibrationBuckets: CalibrationBucket[];
  luckQuadrants: Record<LuckAttribution, number>;
  effortMatrixPoints: EffortMatrixPoint[];
}

export interface BlindSpotInsight {
  id: string;
  title: string;
  finding: string;
  evidenceStat: string;
  recommendation: string;
  severity: 'positive' | 'caution' | 'alert';
}

export type CrossTabItemFilter = 'all' | 'task' | 'decision';

export type CrossTabDimension =
  | 'tag'
  | 'socialContext'
  | 'estimateConfidence'
  | 'stakeTier'
  | 'internalState'
  | 'bandwidth'
  | 'timeOfDayBucket'
  | 'deadlineReality'
  | 'kind';

export type CrossTabMetric =
  | 'effortMultiplier'
  | 'avgActualMinutes'
  | 'overPolishedOrOverrunRate'
  | 'avgOutcomeScore'
  | 'avgActualRegret'
  | 'forecastGap';

export interface CrossTabRow {
  key: string;
  label: string;
  sampleSize: number;
  value: number;
  formattedValue: string;
  secondaryStat: string;
}

// ============================================================
// Display Labels & Metadata Dictionaries
// ============================================================

export const SOCIAL_CONTEXT_LABELS: Record<SocialContext, string> = {
  'solo-private': 'Solo (Private)',
  'solo-visible': 'Visible / Judged',
  'shared-joint': 'Shared / Joint',
  'external-ask': 'External Ask',
};

export const INTERNAL_STATE_LABELS: Record<InternalState, string> = {
  calm: 'Calm & Clear',
  'fear-wrong': 'Fear of Error / Criticism',
  'open-loop-itch': 'Itch to Check Box',
  'external-pressure': 'External Pressure',
};

export const BANDWIDTH_LABELS: Record<BandwidthState, string> = {
  fresh: 'Fresh',
  normal: 'Normal',
  depleted: 'Depleted',
};

export const CONFIDENCE_LABELS: Record<EstimateConfidence, { label: string; hint: string }> = {
  high: { label: 'High (Routine)', hint: 'Done this before, clear scope' },
  medium: { label: 'Medium', hint: 'Some unknowns' },
  low: { label: 'Low (Fuzzy)', hint: 'Unfamiliar or ambiguous scope' },
};

export const DEADLINE_LABELS: Record<DeadlineReality, string> = {
  'real-today': 'Real Deadline Today',
  'flexible-real': 'Real Deadline Later',
  'felt-self-imposed': 'Felt / Self-Imposed Urgency',
};

export const TIME_OF_DAY_LABELS: Record<TimeOfDayBucket, string> = {
  morning: 'Morning (5a–12p)',
  afternoon: 'Afternoon (12p–5p)',
  evening: 'Evening (5p–10p)',
  'late-night': 'Late Night (10p–5a)',
};

export const DRAG_CAUSE_LABELS: Record<DragCause, string> = {
  'bigger-scope': 'Bigger Scope Than Expected',
  'hidden-decision': 'Stuck on Hidden Unmade Decision',
  perfectionism: 'Perfectionism / Past "Good Enough"',
  'distracted-low-energy': 'Distracted / Low Energy',
};

export const FINISH_QUALITY_LABELS: Record<
  TaskFinishQuality,
  { label: string; badgeClass: string }
> = {
  'good-enough': {
    label: 'Stopped at "Good Enough" ✓',
    badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30',
  },
  'over-polished': {
    label: 'Over-Polished / Gold-Plated',
    badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30',
  },
  'rushed-corners': {
    label: 'Rushed / Cut Corners',
    badgeClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30',
  },
};

export const LUCK_LABELS: Record<
  LuckAttribution,
  { label: string; subtitle: string; tone: string }
> = {
  'earned-reward': {
    label: 'Earned Reward',
    subtitle: 'Right-sized process + good outcome',
    tone: 'text-emerald-600 dark:text-emerald-400',
  },
  'bad-luck': {
    label: 'Good Process, Bad Luck',
    subtitle: 'Sound process, unforeseeable break',
    tone: 'text-sky-600 dark:text-sky-400',
  },
  'dumb-luck': {
    label: 'Rushed / Flawed, Dumb Luck',
    subtitle: 'Process had blind spots, worked out anyway',
    tone: 'text-amber-600 dark:text-amber-400',
  },
  'lesson-learned': {
    label: 'Lesson Learned',
    subtitle: 'Process flaw contributed to bad outcome',
    tone: 'text-rose-600 dark:text-rose-400',
  },
};

export const TIMER_MODE_META: Record<
  TimerMode,
  { label: string; shortLabel: string; accent: string; ringClass: string }
> = {
  focus: {
    label: 'Focus',
    shortLabel: 'Focus',
    accent: 'text-emerald-600 dark:text-emerald-400',
    ringClass: 'border-emerald-500/30 bg-emerald-500/[0.04]',
  },
  'short-break': {
    label: 'Short Break',
    shortLabel: 'Short Break',
    accent: 'text-sky-600 dark:text-sky-400',
    ringClass: 'border-sky-500/30 bg-sky-500/[0.04]',
  },
  'long-break': {
    label: 'Long Break',
    shortLabel: 'Long Break',
    accent: 'text-indigo-600 dark:text-indigo-400',
    ringClass: 'border-indigo-500/30 bg-indigo-500/[0.04]',
  },
};

export const DEFAULT_TIMER_SETTINGS: TimerSettings = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  longBreakInterval: 4,
  soundEnabled: true,
  notificationsEnabled: false,
};
