import {
  BANDWIDTH_LABELS,
  CONFIDENCE_LABELS,
  DEADLINE_LABELS,
  INTERNAL_STATE_LABELS,
  SOCIAL_CONTEXT_LABELS,
  TIME_OF_DAY_LABELS,
  type BlindSpotInsight,
  type BreakCalibrationLog,
  type CalibrationBucket,
  type CrossTabDimension,
  type CrossTabItemFilter,
  type CrossTabMetric,
  type CrossTabRow,
  type DragCause,
  type EffortMatrixPoint,
  type LuckAttribution,
  type QueueItem,
  type Tag,
  type UnifiedAnalyticsSummary,
} from '../types/decision';

function avg(nums: number[]): number | null {
  if (nums.length === 0) return null;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

export function computeUnifiedAnalytics(
  items: QueueItem[],
  calibrations: BreakCalibrationLog[],
): UnifiedAnalyticsSummary {
  const nowMs = Date.now();
  const completedOrReviewed = items.filter(
    (i) => i.status === 'completed' || i.status === 'reviewed',
  );
  const completedTasks = completedOrReviewed.filter((i) => i.kind === 'task');
  const completedDecisions = completedOrReviewed.filter((i) => i.kind === 'decision');
  const reviewedDecisions = items.filter((i) => i.kind === 'decision' && i.outcomeReview);

  const queuedCount = items.filter((i) => i.status === 'queued').length;
  const parkedCount = items.filter((i) => i.status === 'parked').length;
  const dueCheckInsCount = items.filter(
    (i) =>
      i.kind === 'decision' &&
      i.status === 'completed' &&
      i.checkInDueAt &&
      new Date(i.checkInDueAt).getTime() <= nowMs,
  ).length;

  const totalActualMinutes = items.reduce((s, i) => s + (i.actualMinutes || 0), 0);
  const totalFocusHours = Number((totalActualMinutes / 60).toFixed(1));

  // Effort Estimation Multiplier (Actual / Initial Estimate)
  const estItems = completedOrReviewed.filter((i) => i.initialEstimatedMinutes > 0 && i.actualMinutes > 0);
  const sumActual = estItems.reduce((s, i) => s + i.actualMinutes, 0);
  const sumInitialEst = estItems.reduce((s, i) => s + i.initialEstimatedMinutes, 0);
  const effortMultiplier =
    sumInitialEst > 0 ? Number((sumActual / sumInitialEst).toFixed(2)) : null;

  const onBudgetCount = estItems.filter(
    (i) => i.actualMinutes <= i.initialEstimatedMinutes * 1.15,
  ).length;
  const onBudgetRate =
    estItems.length > 0 ? Math.round((onBudgetCount / estItems.length) * 100) : null;

  // Task Finish Quality
  const tasksWithQuality = completedTasks.filter((t) => t.taskFinishQuality);
  const goodEnoughCount = tasksWithQuality.filter(
    (t) => t.taskFinishQuality === 'good-enough',
  ).length;
  const overPolishedCount = tasksWithQuality.filter(
    (t) => t.taskFinishQuality === 'over-polished',
  ).length;
  const goodEnoughRate =
    tasksWithQuality.length > 0
      ? Math.round((goodEnoughCount / tasksWithQuality.length) * 100)
      : null;
  const overPolishedRate =
    tasksWithQuality.length > 0
      ? Math.round((overPolishedCount / tasksWithQuality.length) * 100)
      : null;

  const totalOvertimeRefusals = items.reduce((s, i) => s + (i.overtimeCount || 0), 0);

  const dragCauseCounts: Record<DragCause, number> = {
    'bigger-scope': 0,
    'hidden-decision': 0,
    perfectionism: 0,
    'distracted-low-energy': 0,
  };
  for (const cal of calibrations) {
    if (cal.dragCause) dragCauseCounts[cal.dragCause] += 1;
  }
  if (calibrations.length === 0) {
    for (const item of items) {
      for (const cause of item.dragCauses) {
        dragCauseCounts[cause] += 1;
      }
    }
  }

  const unplannedPivotsCount =
    calibrations.filter((c) => c.unplannedEvent === 'pivoted').length ||
    items.filter((i) => i.wasUnplannedPivot).length;
  const parkedInterruptsCount =
    calibrations.filter((c) => c.unplannedEvent === 'parked-for-later').length +
    items.filter((i) => i.status === 'parked').length;

  // Effort-vs-Stakes Matrix (Tasks + Decisions)
  const effortMatrixPoints: EffortMatrixPoint[] = completedOrReviewed.map((i) => {
    let zone: EffortMatrixPoint['zone'] = 'calibrated';
    const maxCalibrated =
      i.kind === 'decision'
        ? i.stakeTier === 'low'
          ? 10
          : i.stakeTier === 'medium'
            ? 30
            : 120
        : i.stakeTier === 'low'
          ? 35
          : i.stakeTier === 'medium'
            ? 90
            : 240;

    if (i.stakeTier !== 'high' && i.actualMinutes > maxCalibrated) {
      zone = 'overthinking';
    } else if (i.stakeTier === 'high' && i.actualMinutes < 5 && i.kind === 'decision') {
      zone = 'rushed-risk';
    }
    return {
      id: i.id,
      kind: i.kind,
      title: i.title,
      stakeTier: i.stakeTier,
      actualMinutes: i.actualMinutes,
      initialEstimatedMinutes: i.initialEstimatedMinutes,
      zone,
      outcomeScore: i.outcomeReview?.outcomeScore,
      taskFinishQuality: i.taskFinishQuality,
    };
  });

  const calibratedPoints = effortMatrixPoints.filter((p) => p.zone === 'calibrated').length;
  const alignmentScore =
    effortMatrixPoints.length > 0
      ? Math.round((calibratedPoints / effortMatrixPoints.length) * 100)
      : 100;

  // Decision Quality & Fear-vs-Reality
  const fastDecisions = reviewedDecisions.filter((d) => d.actualMinutes <= 10);
  const fastSuccess = fastDecisions.filter((d) => (d.outcomeReview?.outcomeScore ?? 0) >= 0).length;
  const fastDecisionSuccessRate =
    fastDecisions.length > 0 ? Math.round((fastSuccess / fastDecisions.length) * 100) : null;

  const avgPredictedAnxiety = avg(
    reviewedDecisions
      .map((d) => d.predictedAnxietyOrUrgency)
      .filter((v): v is number => typeof v === 'number'),
  );
  const avgActualRegret = avg(reviewedDecisions.map((d) => d.outcomeReview!.actualRegret));
  const forecastingGap =
    avgPredictedAnxiety !== null && avgActualRegret !== null
      ? Number((avgPredictedAnxiety - avgActualRegret).toFixed(1))
      : null;

  const totalClosureReps = items.reduce((s, i) => s + (i.closureReps || 0), 0);

  const brierTerms = reviewedDecisions
    .filter((d) => typeof d.predictedConfidence === 'number')
    .map((d) => {
      const p = Math.min(1, Math.max(0, (d.predictedConfidence ?? 75) / 100));
      const y = (d.outcomeReview?.outcomeScore ?? 0) >= 0 ? 1 : 0;
      return (p - y) ** 2;
    });
  const brierScore = brierTerms.length > 0 ? Number((avg(brierTerms) ?? 0).toFixed(3)) : null;

  const bucketDefs = [
    { label: '50–59%', min: 50, max: 59 },
    { label: '60–69%', min: 60, max: 69 },
    { label: '70–79%', min: 70, max: 79 },
    { label: '80–89%', min: 80, max: 89 },
    { label: '90–100%', min: 90, max: 100 },
  ];

  const calibrationBuckets: CalibrationBucket[] = bucketDefs.map((b) => {
    const inBucket = reviewedDecisions.filter(
      (d) =>
        typeof d.predictedConfidence === 'number' &&
        d.predictedConfidence >= b.min &&
        d.predictedConfidence <= b.max,
    );
    const positive = inBucket.filter((d) => (d.outcomeReview?.outcomeScore ?? 0) >= 0).length;
    return {
      label: b.label,
      minConfidence: b.min,
      maxConfidence: b.max,
      avgPredicted:
        inBucket.length > 0
          ? Math.round(
              inBucket.reduce((s, d) => s + (d.predictedConfidence ?? 75), 0) / inBucket.length,
            )
          : Math.round((b.min + b.max) / 2),
      actualPositiveRate: inBucket.length > 0 ? Math.round((positive / inBucket.length) * 100) : 0,
      sampleSize: inBucket.length,
    };
  });

  const luckQuadrants: Record<LuckAttribution, number> = {
    'earned-reward': 0,
    'bad-luck': 0,
    'dumb-luck': 0,
    'lesson-learned': 0,
  };
  for (const d of reviewedDecisions) {
    if (d.outcomeReview) luckQuadrants[d.outcomeReview.attribution] += 1;
  }

  return {
    completedTasksCount: completedTasks.length,
    completedDecisionsCount: completedDecisions.length,
    queuedCount,
    parkedCount,
    dueCheckInsCount,
    totalFocusHours,
    effortMultiplier,
    onBudgetRate,
    goodEnoughRate,
    overPolishedRate,
    totalOvertimeRefusals,
    dragCauseCounts,
    unplannedPivotsCount,
    parkedInterruptsCount,
    alignmentScore,
    fastDecisionSuccessRate,
    fastDecisionSampleSize: fastDecisions.length,
    avgPredictedAnxiety: avgPredictedAnxiety !== null ? Number(avgPredictedAnxiety.toFixed(1)) : null,
    avgActualRegret: avgActualRegret !== null ? Number(avgActualRegret.toFixed(1)) : null,
    forecastingGap,
    totalClosureReps,
    brierScore,
    calibrationBuckets,
    luckQuadrants,
    effortMatrixPoints,
  };
}

export function discoverBlindSpotInsights(
  items: QueueItem[],
  calibrations: BreakCalibrationLog[],
): BlindSpotInsight[] {
  const insights: BlindSpotInsight[] = [];
  const completed = items.filter((i) => i.status === 'completed' || i.status === 'reviewed');

  // 1. Visibility / Criticism-Shield Effort Multiplier
  const visible = completed.filter(
    (i) => i.socialContext === 'solo-visible' && i.initialEstimatedMinutes > 0,
  );
  const priv = completed.filter(
    (i) => i.socialContext === 'solo-private' && i.initialEstimatedMinutes > 0,
  );
  if (visible.length >= 2 && priv.length >= 2) {
    const visRatio =
      visible.reduce((s, i) => s + i.actualMinutes, 0) /
      visible.reduce((s, i) => s + i.initialEstimatedMinutes, 0);
    const privRatio =
      priv.reduce((s, i) => s + i.actualMinutes, 0) /
      priv.reduce((s, i) => s + i.initialEstimatedMinutes, 0);
    if (visRatio - privRatio >= 0.35) {
      insights.push({
        id: 'visibility-effort-multiplier',
        title: 'Criticism-Shield Effort Inflation',
        finding: `Work visible to others takes ${visRatio.toFixed(2)}× your initial estimate vs. ${privRatio.toFixed(2)}× on private solo items.`,
        evidenceStat: `${visRatio.toFixed(2)}× vs ${privRatio.toFixed(2)}×`,
        recommendation:
          'Write a crisp "Good Enough" bar before starting visible tasks and honor the 00:00 break bell instead of taking overtime.',
        severity: 'alert',
      });
    }
  }

  // 2. Fuzzy-Scope Planning Fallacy
  const lowConf = completed.filter(
    (i) => i.estimateConfidence === 'low' && i.initialEstimatedMinutes > 0,
  );
  const highConf = completed.filter(
    (i) => i.estimateConfidence === 'high' && i.initialEstimatedMinutes > 0,
  );
  if (lowConf.length >= 2 && highConf.length >= 2) {
    const lowRatio =
      lowConf.reduce((s, i) => s + i.actualMinutes, 0) /
      lowConf.reduce((s, i) => s + i.initialEstimatedMinutes, 0);
    const highRatio =
      highConf.reduce((s, i) => s + i.actualMinutes, 0) /
      highConf.reduce((s, i) => s + i.initialEstimatedMinutes, 0);
    if (lowRatio - highRatio >= 0.35) {
      insights.push({
        id: 'fuzzy-scope-planning-fallacy',
        title: 'Fuzzy-Scope Planning Fallacy',
        finding: `Items tagged "Low Confidence (Fuzzy)" overrun to ${lowRatio.toFixed(2)}× estimate vs. ${highRatio.toFixed(2)}× on routine items.`,
        evidenceStat: `+${Math.round((lowRatio - 1) * 100)}% overrun`,
        recommendation:
          'When scope confidence is Low, pad your Pomodoro estimate by 1.5× or start with a 1-Pomo scoping block.',
        severity: 'caution',
      });
    }
  }

  // 3. Hidden Unmade Decisions & Perfectionism Driving Overruns
  const dragLogs = calibrations.filter((c) => c.dragCause);
  if (dragLogs.length >= 3) {
    const hiddenOrPerf = dragLogs.filter(
      (c) => c.dragCause === 'hidden-decision' || c.dragCause === 'perfectionism',
    ).length;
    const pct = Math.round((hiddenOrPerf / dragLogs.length) * 100);
    if (pct >= 40) {
      insights.push({
        id: 'hidden-decision-drag',
        title: 'Hidden Decisions & Perfectionism Drive Your Overruns',
        finding: `${pct}% of your dragging Pomodoro blocks were caused by an unmade blocking decision or polishing past "Good Enough".`,
        evidenceStat: `${hiddenOrPerf}/${dragLogs.length} drag blocks`,
        recommendation:
          'Use "Spin Off 5m Decision" during your Pulse Check when a task stalls.',
        severity: 'alert',
      });
    }
  }

  // 4. Reactive Unplanned Slack Pivots vs Parked Items
  const pivotedReviewed = items.filter((i) => i.wasUnplannedPivot && i.outcomeReview);
  const plannedReviewed = items.filter((i) => !i.wasUnplannedPivot && i.outcomeReview);
  if (pivotedReviewed.length >= 2 && plannedReviewed.length >= 2) {
    const pivRegret = avg(pivotedReviewed.map((i) => i.outcomeReview!.actualRegret)) ?? 0;
    const planRegret = avg(plannedReviewed.map((i) => i.outcomeReview!.actualRegret)) ?? 0;
    if (pivRegret - planRegret >= 2.0) {
      insights.push({
        id: 'reactive-pivot-regret',
        title: 'Reactive Slack Pivots Backfire',
        finding: `Unplanned mid-block pivots averaged ${pivRegret.toFixed(1)}/10 regret compared to ${planRegret.toFixed(1)}/10 on planned or parked decisions.`,
        evidenceStat: `${(pivRegret - planRegret).toFixed(1)} pts higher regret`,
        recommendation:
          'When an external ask hits mid-Pomodoro, log it as "Park on Purpose" during Short Break and send a 1-line holding reply.',
        severity: 'alert',
      });
    }
  }

  // 5. Option-Widening ROI on Decisions
  const binaryDecs = items.filter(
    (i) => i.kind === 'decision' && i.options.length <= 1 && i.outcomeReview,
  );
  const wideDecs = items.filter(
    (i) => i.kind === 'decision' && i.options.length >= 3 && i.outcomeReview,
  );
  if (binaryDecs.length >= 2 && wideDecs.length >= 2) {
    const binScore = avg(binaryDecs.map((i) => i.outcomeReview!.outcomeScore)) ?? 0;
    const wideScore = avg(wideDecs.map((i) => i.outcomeReview!.outcomeScore)) ?? 0;
    if (wideScore - binScore >= 0.5) {
      insights.push({
        id: 'option-widening-roi',
        title: 'Option-Widening ROI (Rule of 3+)',
        finding: `Decisions with 3+ options averaged ${wideScore >= 0 ? '+' : ''}${wideScore.toFixed(1)} outcome vs. ${binScore >= 0 ? '+' : ''}${binScore.toFixed(1)} on binary Yes/No framing.`,
        evidenceStat: `+${(wideScore - binScore).toFixed(1)} outcome lift`,
        recommendation:
          'Whenever an external ask feels like Yes or No, force yourself to write a third middle option before deciding.',
        severity: 'positive',
      });
    }
  }

  return insights;
}

function getDimensionKeysAndLabels(
  item: QueueItem,
  dimension: CrossTabDimension,
  tagNameById: Map<string, string>,
): { key: string; label: string }[] {
  switch (dimension) {
    case 'kind':
      return [
        {
          key: item.kind,
          label: item.kind === 'task' ? 'Execution Tasks' : 'Decisions',
        },
      ];
    case 'tag': {
      if (item.tags.length === 0) {
        return [{ key: 'untagged', label: 'Untagged' }];
      }
      const seen = new Set<string>();
      const results: { key: string; label: string }[] = [];
      for (const assignment of item.tags) {
        if (seen.has(assignment.tagId)) continue;
        seen.add(assignment.tagId);
        results.push({
          key: assignment.tagId,
          label: tagNameById.get(assignment.tagId) ?? assignment.tagId.replace(/^tag-/, ''),
        });
      }
      return results;
    }
    case 'socialContext':
      return [{ key: item.socialContext, label: SOCIAL_CONTEXT_LABELS[item.socialContext] }];
    case 'estimateConfidence':
      return [
        {
          key: item.estimateConfidence,
          label: CONFIDENCE_LABELS[item.estimateConfidence].label,
        },
      ];
    case 'stakeTier':
      return [
        {
          key: item.stakeTier,
          label:
            item.stakeTier === 'low'
              ? 'Low Stakes'
              : item.stakeTier === 'medium'
                ? 'Medium Stakes'
                : 'High Stakes',
        },
      ];
    case 'internalState':
      return [{ key: item.internalState, label: INTERNAL_STATE_LABELS[item.internalState] }];
    case 'bandwidth':
      return [{ key: item.bandwidth, label: BANDWIDTH_LABELS[item.bandwidth] }];
    case 'timeOfDayBucket':
      return [{ key: item.timeOfDayBucket, label: TIME_OF_DAY_LABELS[item.timeOfDayBucket] }];
    case 'deadlineReality':
      return [{ key: item.deadlineReality, label: DEADLINE_LABELS[item.deadlineReality] }];
  }
}

export function computeCrossTab(
  items: QueueItem[],
  filter: CrossTabItemFilter,
  dimension: CrossTabDimension,
  metric: CrossTabMetric,
  tags: Tag[] = [],
): CrossTabRow[] {
  const scoped = items.filter((i) => {
    if (filter !== 'all' && i.kind !== filter) return false;
    return i.status === 'completed' || i.status === 'reviewed';
  });

  const tagNameById = new Map(tags.map((t) => [t.id, t.name]));
  const groups = new Map<string, { label: string; items: QueueItem[] }>();
  for (const item of scoped) {
    const entries = getDimensionKeysAndLabels(item, dimension, tagNameById);
    for (const { key, label } of entries) {
      const existing = groups.get(key);
      if (existing) existing.items.push(item);
      else groups.set(key, { label, items: [item] });
    }
  }

  const rows: CrossTabRow[] = [];
  for (const [key, { label, items: groupItems }] of groups.entries()) {
    const reviewed = groupItems.filter((i) => i.outcomeReview);
    let value = 0;
    let formattedValue = '—';
    let secondaryStat = `N=${groupItems.length}`;

    switch (metric) {
      case 'effortMultiplier': {
        const valid = groupItems.filter((i) => i.initialEstimatedMinutes > 0 && i.actualMinutes > 0);
        if (valid.length === 0) continue;
        const sumA = valid.reduce((s, i) => s + i.actualMinutes, 0);
        const sumE = valid.reduce((s, i) => s + i.initialEstimatedMinutes, 0);
        value = Number((sumA / sumE).toFixed(2));
        formattedValue = `${value.toFixed(2)}×`;
        secondaryStat = `${Math.round(sumA / valid.length)}m actual vs ${Math.round(sumE / valid.length)}m est`;
        break;
      }
      case 'avgActualMinutes': {
        value = Math.round(avg(groupItems.map((i) => i.actualMinutes)) ?? 0);
        formattedValue = `${value}m`;
        secondaryStat = `${groupItems.length} completed`;
        break;
      }
      case 'overPolishedOrOverrunRate': {
        const bad = groupItems.filter(
          (i) =>
            i.taskFinishQuality === 'over-polished' ||
            (i.initialEstimatedMinutes > 0 && i.actualMinutes > i.initialEstimatedMinutes * 1.25),
        ).length;
        value = Math.round((bad / groupItems.length) * 100);
        formattedValue = `${value}%`;
        secondaryStat = `${bad} of ${groupItems.length} overrun/over-polished`;
        break;
      }
      case 'avgOutcomeScore': {
        if (reviewed.length === 0) continue;
        value = Number((avg(reviewed.map((i) => i.outcomeReview!.outcomeScore)) ?? 0).toFixed(2));
        formattedValue = `${value >= 0 ? '+' : ''}${value.toFixed(1)}`;
        secondaryStat = `N=${reviewed.length} reviewed`;
        break;
      }
      case 'avgActualRegret': {
        if (reviewed.length === 0) continue;
        value = Number((avg(reviewed.map((i) => i.outcomeReview!.actualRegret)) ?? 0).toFixed(1));
        formattedValue = `${value.toFixed(1)}/10`;
        secondaryStat = `N=${reviewed.length} reviewed`;
        break;
      }
      case 'forecastGap': {
        const withPred = reviewed.filter((i) => typeof i.predictedAnxietyOrUrgency === 'number');
        if (withPred.length === 0) continue;
        value = Number(
          (
            avg(withPred.map((i) => i.predictedAnxietyOrUrgency! - i.outcomeReview!.actualRegret)) ??
            0
          ).toFixed(1),
        );
        formattedValue = `${value >= 0 ? '+' : ''}${value.toFixed(1)}`;
        secondaryStat = `Predicted vs actual regret (N=${withPred.length})`;
        break;
      }
    }

    rows.push({
      key,
      label,
      sampleSize: groupItems.length,
      value,
      formattedValue,
      secondaryStat,
    });
  }

  return rows.sort((a, b) => b.value - a.value);
}
