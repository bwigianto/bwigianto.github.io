import { describe, expect, it } from 'vitest';
import {
  computeCrossTab,
  computeUnifiedAnalytics,
  discoverBlindSpotInsights,
} from '../analyticsEngine';
import { createDaveDemoDataset, createMayaDemoDataset } from '../../data/demoDatasets';
import { STARTER_TAGS, normalizeTagSlug, type QueueItem } from '../../types/decision';

describe('v4 unified analyticsEngine', () => {
  it('computes unified effort multiplier, task finish quality, and decision telemetry for Dave', () => {
    const dave = createDaveDemoDataset();
    const summary = computeUnifiedAnalytics(dave.items, dave.calibrations);

    expect(summary.queuedCount).toBe(2);
    expect(summary.dueCheckInsCount).toBe(1);
    expect(summary.effortMultiplier).not.toBeNull();
    expect(summary.effortMultiplier!).toBeGreaterThan(1.2);
    expect(summary.totalOvertimeRefusals).toBeGreaterThan(0);
    expect(summary.dragCauseCounts['hidden-decision']).toBeGreaterThanOrEqual(2);
    expect(summary.fastDecisionSuccessRate).toBe(100);
    expect(summary.forecastingGap).not.toBeNull();
    expect(summary.forecastingGap!).toBeGreaterThan(4);
  });

  it('discovers blind-spot insights for both Dave and Maya datasets', () => {
    const dave = createDaveDemoDataset();
    const daveInsights = discoverBlindSpotInsights(dave.items, dave.calibrations);
    expect(daveInsights.some((i) => i.id === 'hidden-decision-drag')).toBe(true);

    const maya = createMayaDemoDataset();
    const mayaInsights = discoverBlindSpotInsights(maya.items, maya.calibrations);
    expect(mayaInsights.some((i) => i.id === 'reactive-pivot-regret')).toBe(true);
    expect(mayaInsights.some((i) => i.id === 'option-widening-roi')).toBe(true);
  });

  it('slices cross-tabs by item kind filter, dimension, and metric', () => {
    const dave = createDaveDemoDataset();
    const rows = computeCrossTab(dave.items, 'task', 'estimateConfidence', 'effortMultiplier');
    expect(rows.length).toBeGreaterThanOrEqual(2);
    const lowConf = rows.find((r) => r.key === 'low');
    const highConf = rows.find((r) => r.key === 'high');
    expect(lowConf).toBeDefined();
    expect(highConf).toBeDefined();
    expect(lowConf!.value).toBeGreaterThan(highConf!.value);
  });

  it('rolls up multi-tagged items into every assigned tag and untagged items into Untagged', () => {
    const baseItem = createDaveDemoDataset().items.find((i) => i.status === 'completed')!;
    const multiTagged: QueueItem = {
      ...baseItem,
      id: 'multi-1',
      initialEstimatedMinutes: 20,
      actualMinutes: 40,
      tags: [
        { tagId: 'tag-purchase', source: 'user' },
        { tagId: 'tag-finance', source: 'ai', confidence: 0.88 },
      ],
      tagStatus: 'tagged',
    };
    const untagged: QueueItem = {
      ...baseItem,
      id: 'untagged-1',
      initialEstimatedMinutes: 20,
      actualMinutes: 20,
      tags: [],
      tagStatus: 'pending',
    };

    const rows = computeCrossTab(
      [multiTagged, untagged],
      'all',
      'tag',
      'effortMultiplier',
      STARTER_TAGS,
    );

    const purchaseRow = rows.find((r) => r.key === 'tag-purchase');
    const financeRow = rows.find((r) => r.key === 'tag-finance');
    const untaggedRow = rows.find((r) => r.key === 'untagged');

    expect(purchaseRow).toMatchObject({ label: 'purchase', sampleSize: 1, value: 2 });
    expect(financeRow).toMatchObject({ label: 'finance', sampleSize: 1, value: 2 });
    expect(untaggedRow).toMatchObject({ label: 'Untagged', sampleSize: 1, value: 1 });
  });

  it('normalizes tag slugs cleanly and caps to at most 2 hyphen-separated words', () => {
    expect(normalizeTagSlug('  Career  ')).toBe('career');
    expect(normalizeTagSlug('Tech & Build!')).toBe('tech-build');
    expect(normalizeTagSlug('One_Two_Three Four')).toBe('one-two');
    expect(normalizeTagSlug('--Deep   Work__Now--')).toBe('deep-work');
    expect(normalizeTagSlug('!!!   ')).toBe('');
  });
});
