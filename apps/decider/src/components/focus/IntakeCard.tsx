import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  PauseCircle,
  Plus,
  Scale,
  Sparkles,
  X,
} from 'lucide-react';
import { useDecisions } from '../../context/DecisionContext';
import {
  evaluateIntakeGuardrails,
  generateHoldingReplies,
  getTimeOfDayBucket,
} from '../../engine/focusEngine';
import {
  BANDWIDTH_LABELS,
  CATEGORY_LABELS,
  CONFIDENCE_LABELS,
  DEADLINE_LABELS,
  INTERNAL_STATE_LABELS,
  SOCIAL_CONTEXT_LABELS,
  type BandwidthState,
  type DeadlineReality,
  type EstimateConfidence,
  type InternalState,
  type ItemCategory,
  type ItemKind,
  type QueueItem,
  type Reversibility,
  type SocialContext,
  type StakeTier,
  type WinnerClarity,
} from '../../types/decision';

const TASK_POMO_PRESETS = [1, 2, 3, 4] as const;
const DECISION_MINUTE_PRESETS = [5, 15, 25] as const;

const CATEGORIES = Object.keys(CATEGORY_LABELS) as ItemCategory[];
const SOCIAL_CONTEXTS = Object.keys(SOCIAL_CONTEXT_LABELS) as SocialContext[];
const BANDWIDTHS = Object.keys(BANDWIDTH_LABELS) as BandwidthState[];
const INTERNAL_STATES = Object.keys(INTERNAL_STATE_LABELS) as InternalState[];
const DEADLINES = Object.keys(DEADLINE_LABELS) as DeadlineReality[];

export function IntakeCard() {
  const { upsertItem, timerSettings, setSelectedItemId } = useDecisions();

  const [kind, setKind] = useState<ItemKind>('task');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');

  // Core essentials
  const [estimatedPomos, setEstimatedPomos] = useState<number>(1);
  const [decisionMinutes, setDecisionMinutes] = useState<number>(5);
  const [stakeTier, setStakeTier] = useState<StakeTier>('low');

  // Secondary fields tucked behind "More options"
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [estimateConfidence, setEstimateConfidence] = useState<EstimateConfidence>('medium');
  const [reversibility, setReversibility] = useState<Reversibility>('two-way');
  const [goodEnoughBar, setGoodEnoughBar] = useState('');
  const [optionInputs, setOptionInputs] = useState<string[]>(['', '']);
  const [clarity, setClarity] = useState<WinnerClarity>('parity-tie');

  // Context Metadata (kept with clean defaults for Analytics Lab & future auto-tagging)
  const [category, setCategory] = useState<ItemCategory>('work');
  const [socialContext, setSocialContext] = useState<SocialContext>('solo-private');
  const [bandwidth, setBandwidth] = useState<BandwidthState>('normal');
  const [internalState, setInternalState] = useState<InternalState>('calm');
  const [deadlineReality, setDeadlineReality] = useState<DeadlineReality>('real-today');

  const [isSubmitting, setIsSubmitting] = useState(false);

  const estimatedMinutes =
    kind === 'task'
      ? Math.max(5, Math.round(estimatedPomos * timerSettings.focusMinutes))
      : decisionMinutes;

  const filledOptions = useMemo(
    () => optionInputs.map((o) => o.trim()).filter(Boolean),
    [optionInputs],
  );

  const guardrails = useMemo(
    () =>
      evaluateIntakeGuardrails({
        kind,
        stakeTier,
        reversibility,
        estimatedMinutes,
        clarity: kind === 'decision' ? clarity : undefined,
        internalState,
        deadlineReality,
        optionCount: filledOptions.length,
      }),
    [
      kind,
      stakeTier,
      reversibility,
      estimatedMinutes,
      clarity,
      internalState,
      deadlineReality,
      filledOptions.length,
    ],
  );

  const handleAddOption = () => {
    setOptionInputs((prev) => [...prev, '']);
  };

  const handleOptionChange = (idx: number, val: string) => {
    setOptionInputs((prev) => prev.map((item, i) => (i === idx ? val : item)));
  };

  const handleRemoveOption = (idx: number) => {
    if (optionInputs.length <= 2) return;
    setOptionInputs((prev) => prev.filter((_, i) => i !== idx));
  };

  const resetForm = () => {
    setTitle('');
    setNotes('');
    setGoodEnoughBar('');
    setOptionInputs(['', '']);
  };

  const handleSubmit = async (targetStatus: 'queued' | 'parked') => {
    if (!title.trim() || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      const id = `${kind === 'task' ? 'task' : 'dec'}-${Date.now()}`;
      const holding =
        targetStatus === 'parked' ? generateHoldingReplies(title.trim(), 'tomorrow morning')[0] : null;

      const newItem: QueueItem = {
        id,
        kind,
        title: title.trim(),
        notes: notes.trim() || undefined,
        createdAt: nowIso,
        updatedAt: nowIso,
        timeOfDayBucket: getTimeOfDayBucket(nowIso),
        status: targetStatus,
        initialEstimatedMinutes: estimatedMinutes,
        estimatedMinutes,
        estimatedPomos:
          kind === 'task'
            ? estimatedPomos
            : Number((estimatedMinutes / Math.max(1, timerSettings.focusMinutes)).toFixed(2)),
        estimateConfidence,
        actualMinutes: 0,
        completedPomos: 0,
        overtimeCount: 0,
        stakeTier,
        reversibility,
        goodEnoughBar: kind === 'task' ? goodEnoughBar.trim() || undefined : undefined,
        options:
          kind === 'decision'
            ? filledOptions.map((label, idx) => ({ id: `opt-${Date.now()}-${idx}`, label }))
            : [],
        clarity: kind === 'decision' ? clarity : undefined,
        category,
        socialContext,
        bandwidth,
        internalState,
        deadlineReality,
        parkedReason:
          targetStatus === 'parked' ? 'Parked intentionally during intake to protect focus.' : undefined,
        unparkLabel: targetStatus === 'parked' ? 'Tomorrow morning' : undefined,
        holdingReplyScript: holding?.script,
        dragCauses: [],
        closureReps: 0,
        reopenedCount: 0,
      };

      await upsertItem(newItem);
      if (targetStatus === 'queued') {
        setSelectedItemId(newItem.id);
      }
      resetForm();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section
      aria-label="Add Task or Decision"
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/90"
    >
      {/* Header + Kind Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Add Next Item
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Capture what you&apos;re working on or deciding in seconds.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-950">
          <button
            type="button"
            onClick={() => setKind('task')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              kind === 'task'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <CheckSquare className="h-3.5 w-3.5" />
            Task
          </button>
          <button
            type="button"
            onClick={() => setKind('decision')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              kind === 'decision'
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <Scale className="h-3.5 w-3.5" />
            Decision
          </button>
        </div>
      </div>

      {/* Essential 1: Title */}
      <div className="mt-4">
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && title.trim()) {
              e.preventDefault();
              void handleSubmit('queued');
            }
          }}
          placeholder={
            kind === 'task'
              ? 'What are you shipping? (e.g., Draft Q3 onboarding checklist)'
              : 'What are you deciding? (e.g., Postgres vs SQLite for prototype)'
          }
          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-black placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-emerald-500 dark:focus:bg-slate-900"
        />
      </div>

      {/* Essentials 2 & 3: Estimate + Stakes */}
      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {kind === 'task'
              ? `Estimate (${estimatedMinutes}m)`
              : `Time Budget (${decisionMinutes}m)`}
          </label>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {kind === 'task'
              ? TASK_POMO_PRESETS.map((pomo) => (
                  <button
                    key={pomo}
                    type="button"
                    onClick={() => setEstimatedPomos(pomo)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold tabular-nums transition ${
                      estimatedPomos === pomo
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300'
                    }`}
                  >
                    {pomo}p
                  </button>
                ))
              : DECISION_MINUTE_PRESETS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setDecisionMinutes(mins)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold tabular-nums transition ${
                      decisionMinutes === mins
                        ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-200'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300'
                    }`}
                  >
                    {mins}m
                  </button>
                ))}
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Stakes
          </label>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {(['low', 'high'] as StakeTier[]).map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => setStakeTier(tier)}
                className={`rounded-lg border px-3 py-1 text-xs font-semibold capitalize transition ${
                  stakeTier === tier
                    ? tier === 'high'
                      ? 'border-rose-500 bg-rose-500/15 text-rose-700 dark:text-rose-300'
                      : 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300'
                }`}
              >
                {tier}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Live Guardrail Warnings */}
      {guardrails.warnings.length > 0 && (
        <div className="mt-3.5 space-y-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3">
          {guardrails.warnings.map((warning, i) => (
            <div
              key={i}
              className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200"
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>{warning}</span>
            </div>
          ))}
        </div>
      )}

      {/* Collapsible More Options (preserves full Analytics Lab metadata) */}
      <div className="mt-4">
        <button
          type="button"
          onClick={() => setShowMoreOptions((prev) => !prev)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
        >
          {showMoreOptions ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
          More options
        </button>

        {showMoreOptions && (
          <div className="mt-3 space-y-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50">
            {/* Optional note */}
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Note / Constraint
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional brief note or constraint..."
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-black placeholder:text-slate-400 focus:border-slate-400 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:bg-slate-900"
              />
            </div>

            {/* Confidence & Reversibility */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Estimate Confidence
                </label>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {(['high', 'medium', 'low'] as EstimateConfidence[]).map((conf) => (
                    <button
                      key={conf}
                      type="button"
                      onClick={() => setEstimateConfidence(conf)}
                      title={CONFIDENCE_LABELS[conf].hint}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                        estimateConfidence === conf
                          ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                    >
                      {conf === 'high' ? 'High' : conf === 'medium' ? 'Medium' : 'Low'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Reversibility (Door)
                </label>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setReversibility('two-way')}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                      reversibility === 'two-way'
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    Two-Way
                  </button>
                  <button
                    type="button"
                    onClick={() => setReversibility('one-way')}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                      reversibility === 'one-way'
                        ? 'border-rose-500 bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    One-Way
                  </button>
                </div>
              </div>
            </div>

            {/* Type-Specific Row */}
            <div>
              {kind === 'task' ? (
                <div>
                  <label
                    htmlFor="intake-good-enough"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
                  >
                    &ldquo;Good Enough&rdquo; Done Bar
                  </label>
                  <input
                    id="intake-good-enough"
                    type="text"
                    value={goodEnoughBar}
                    onChange={(e) => setGoodEnoughBar(e.target.value)}
                    placeholder="e.g., Bullet outline shared in Slack — no custom graphics"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-black placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:bg-slate-900"
                  />
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Candidate Options
                      </label>
                      <button
                        type="button"
                        onClick={handleAddOption}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 hover:text-amber-500 dark:text-amber-400"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Option {String.fromCharCode(65 + optionInputs.length)}
                      </button>
                    </div>
                    <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
                      {optionInputs.map((opt, idx) => (
                        <div key={idx} className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={opt}
                            onChange={(e) => handleOptionChange(idx, e.target.value)}
                            placeholder={`Option ${String.fromCharCode(65 + idx)}`}
                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-black placeholder:text-slate-400 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:bg-slate-900"
                          />
                          {optionInputs.length > 2 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveOption(idx)}
                              className="rounded-lg p-1 text-slate-400 hover:text-rose-500"
                              aria-label="Remove option"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Clarity
                    </label>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {(
                        [
                          ['clear-lean', 'Clear Lean'],
                          ['parity-tie', 'Close-Call Parity'],
                          ['unexplored', 'Unexplored'],
                        ] as const
                      ).map(([val, label]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setClarity(val)}
                          className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                            clarity === val
                              ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-200'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Context & Calibration Metadata */}
            <div className="space-y-3 border-t border-slate-200 pt-3 dark:border-slate-800">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <Sparkles className="h-3.5 w-3.5 text-sky-500" />
                Context Metadata
              </div>

              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Category
                </div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`rounded-lg border px-2 py-0.5 text-[11px] font-medium transition ${
                        category === cat
                          ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                    >
                      {CATEGORY_LABELS[cat]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Social Visibility / Pressure
                </div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {SOCIAL_CONTEXTS.map((sc) => (
                    <button
                      key={sc}
                      type="button"
                      onClick={() => setSocialContext(sc)}
                      className={`rounded-lg border px-2 py-0.5 text-[11px] font-medium transition ${
                        socialContext === sc
                          ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                    >
                      {SOCIAL_CONTEXT_LABELS[sc]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Bandwidth
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {BANDWIDTHS.map((bw) => (
                      <button
                        key={bw}
                        type="button"
                        onClick={() => setBandwidth(bw)}
                        className={`rounded-lg border px-2 py-0.5 text-[11px] font-medium transition ${
                          bandwidth === bw
                            ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        {BANDWIDTH_LABELS[bw]}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Gut Pull
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {INTERNAL_STATES.map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setInternalState(st)}
                        className={`rounded-lg border px-2 py-0.5 text-[11px] font-medium transition ${
                          internalState === st
                            ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-200'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        {INTERNAL_STATE_LABELS[st]}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Deadline Reality
                </div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {DEADLINES.map((dl) => (
                    <button
                      key={dl}
                      type="button"
                      onClick={() => setDeadlineReality(dl)}
                      className={`rounded-lg border px-2 py-0.5 text-[11px] font-medium transition ${
                        deadlineReality === dl
                          ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                    >
                      {DEADLINE_LABELS[dl]}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Submit Buttons */}
      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          disabled={!title.trim() || isSubmitting}
          onClick={() => void handleSubmit('parked')}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <PauseCircle className="h-3.5 w-3.5" />
          Park for Later
        </button>
        <button
          type="button"
          disabled={!title.trim() || isSubmitting}
          onClick={() => void handleSubmit('queued')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold shadow-sm transition disabled:opacity-40 ${
            kind === 'task'
              ? 'bg-emerald-600 text-white hover:bg-emerald-500'
              : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
          }`}
        >
          <Plus className="h-3.5 w-3.5" />
          Add to Queue
        </button>
      </div>
    </section>
  );
}

export default IntakeCard;
