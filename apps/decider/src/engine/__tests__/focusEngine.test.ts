import { describe, expect, it } from 'vitest';
import {
  computeCheckInDueDate,
  evaluateIntakeGuardrails,
  generateHoldingReplies,
  generatePulseCheckNudge,
  getTimeOfDayBucket,
} from '../focusEngine';
import type { QueueItem } from '../../types/decision';

describe('focusEngine', () => {
  it('recommends a 5m cap for low-stakes parity decisions and warns if over-budgeted', () => {
    const res = evaluateIntakeGuardrails({
      kind: 'decision',
      stakeTier: 'low',
      reversibility: 'two-way',
      estimatedMinutes: 25,
      clarity: 'parity-tie',
      internalState: 'fear-wrong',
      deadlineReality: 'felt-self-imposed',
      optionCount: 2,
    });
    expect(res.suggestedMaxMinutes).toBeLessThanOrEqual(5);
    expect(res.warnings.length).toBeGreaterThanOrEqual(1);
  });

  it('warns on binary framing for high-stakes decisions and felt urgency open-loop itch', () => {
    const res = evaluateIntakeGuardrails({
      kind: 'decision',
      stakeTier: 'high',
      reversibility: 'one-way',
      estimatedMinutes: 25,
      clarity: 'unexplored',
      internalState: 'open-loop-itch',
      deadlineReality: 'felt-self-imposed',
      optionCount: 1,
    });
    expect(res.warnings.some((w) => w.includes('Option C'))).toBe(true);
    expect(res.warnings.some((w) => w.includes('Park on Purpose'))).toBe(true);
  });

  it('generates wry coaching nudges for Pulse Check states', () => {
    const item: QueueItem = {
      id: 'task-1',
      kind: 'task',
      title: 'Polish README badges',
      createdAt: '2026-12-20T10:00:00.000Z',
      updatedAt: '2026-12-20T10:00:00.000Z',
      timeOfDayBucket: 'morning',
      status: 'queued',
      initialEstimatedMinutes: 25,
      estimatedMinutes: 25,
      estimatedPomos: 1,
      estimateConfidence: 'medium',
      actualMinutes: 50,
      completedPomos: 2,
      overtimeCount: 1,
      stakeTier: 'low',
      reversibility: 'two-way',
      options: [],
      tags: [],
      tagStatus: 'pending',
      taxonomyVersion: 1,
      socialContext: 'solo-private',
      bandwidth: 'normal',
      internalState: 'calm',
      deadlineReality: 'real-today',
      dragCauses: [],
      closureReps: 0,
      reopenedCount: 0,
    };

    const perfNudge = generatePulseCheckNudge({
      activeItem: item,
      progressStatus: 'dragging',
      dragCause: 'perfectionism',
      consecutiveSkips: 0,
    });
    expect(perfNudge.tone).toBe('rose');
    expect(perfNudge.headline).toContain('Perfectionism');

    const skipNudge = generatePulseCheckNudge({
      activeItem: item,
      progressStatus: 'on-track',
      consecutiveSkips: 2,
    });
    expect(skipNudge.tone).toBe('rose');
    expect(skipNudge.headline).toContain('skipped 2');
  });

  it('generates 3 holding replies, classifies time-of-day, and computes check-in dates', () => {
    const replies = generateHoldingReplies('Q4 Migration', 'Tomorrow 9 AM');
    expect(replies).toHaveLength(3);
    expect(replies[0].script).toContain('Tomorrow 9 AM');

    expect(getTimeOfDayBucket('2026-12-14T08:00:00')).toBe('morning');
    expect(getTimeOfDayBucket('2026-12-14T14:00:00')).toBe('afternoon');
    expect(getTimeOfDayBucket('2026-12-14T19:00:00')).toBe('evening');
    expect(getTimeOfDayBucket('2026-12-14T23:00:00')).toBe('late-night');

    expect(computeCheckInDueDate('low', '2026-12-01T10:00:00.000Z').startsWith('2026-12-04')).toBe(
      true,
    );
  });
});
