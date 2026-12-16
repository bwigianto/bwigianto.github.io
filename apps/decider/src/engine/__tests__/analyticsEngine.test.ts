import { describe, expect, it } from 'vitest';
import {
  computeCrossTab,
  computeUnifiedAnalytics,
  discoverBlindSpotInsights,
} from '../analyticsEngine';
import { createDaveDemoDataset, createMayaDemoDataset } from '../../data/demoDatasets';

describe('v3 unified analyticsEngine', () => {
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
});
