import { describe, expect, it } from 'vitest';
import type { QueueItem, Tag } from '../../types/decision';
import {
  EMBEDDING_MODEL_ID,
  QUERY_PREFIX,
  clusterNeedsReviewItems,
  cosineSimilarity,
  findSimilarTaggedItems,
  formatItemForIntelligence,
  hashText,
} from '../vectors';

function makeItem(overrides: Partial<QueueItem> = {}): QueueItem {
  return {
    id: overrides.id ?? 'item-1',
    kind: overrides.kind ?? 'task',
    title: overrides.title ?? 'Default item',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    timeOfDayBucket: 'morning',
    status: 'queued',
    initialEstimatedMinutes: 25,
    estimatedMinutes: 25,
    estimatedPomos: 1,
    estimateConfidence: 'medium',
    actualMinutes: 0,
    completedPomos: 0,
    overtimeCount: 0,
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
    ...overrides,
  };
}

const SAMPLE_TAGS: Tag[] = [
  {
    id: 'tag-finance',
    name: 'finance',
    definition: 'Bills, taxes, and investments.',
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'tag-health',
    name: 'health',
    definition: 'Medical care, exercise, and sleep.',
    active: true,
    createdAt: '2026-01-01T00:00:01.000Z',
  },
  {
    id: 'tag-legacy',
    name: 'legacy',
    definition: 'Deactivated topic.',
    active: false,
    createdAt: '2026-01-01T00:00:02.000Z',
  },
];

describe('vectors intelligence utilities', () => {
  it('exports expected model ID and Arctic query prefix', () => {
    expect(EMBEDDING_MODEL_ID).toBe('snowflake-arctic-embed-xs-q8');
    expect(QUERY_PREFIX).toBe('Represent this sentence for searching relevant passages: ');
  });

  it('formatItemForIntelligence combines kind, title, notes, goodEnoughBar, and options cleanly', () => {
    const task = makeItem({
      kind: 'task',
      title: '  File quarterly taxes  ',
      goodEnoughBar: '  Confirmation PDF saved  ',
      notes: '  Use Form 1040-ES  ',
    });
    expect(formatItemForIntelligence(task)).toBe(
      '[Task] File quarterly taxes\nGood enough: Confirmation PDF saved\nNotes: Use Form 1040-ES',
    );

    const decision = makeItem({
      kind: 'decision',
      title: 'Choose dentist plan',
      options: [
        { id: 'o1', label: ' PPO ' },
        { id: 'o2', label: '   ' },
        { id: 'o3', label: 'HMO' },
      ],
    });
    expect(formatItemForIntelligence(decision)).toBe(
      '[Decision] Choose dentist plan\nOptions: PPO | HMO',
    );

    const bareTask = makeItem({ kind: 'task', title: 'Call mom', notes: '   ' });
    expect(formatItemForIntelligence(bareTask)).toBe('[Task] Call mom');
  });

  it('hashText computes deterministic FNV-1a 32-bit hex digests', () => {
    // Known FNV-1a 32-bit reference test vectors.
    expect(hashText('')).toBe('811c9dc5');
    expect(hashText('a')).toBe('e40c292c');
    expect(hashText('foobar')).toBe('bf9cf968');
    expect(hashText('Pay taxes')).not.toBe(hashText('Pay tax'));
  });

  it('cosineSimilarity computes accurate scores and returns 0 safely for invalid inputs', () => {
    expect(
      cosineSimilarity(new Float32Array([1, 0, 0]), new Float32Array([1, 0, 0])),
    ).toBeCloseTo(1, 6);
    expect(
      cosineSimilarity(new Float32Array([1, 0]), new Float32Array([0, 1])),
    ).toBeCloseTo(0, 6);
    expect(
      cosineSimilarity(new Float32Array([1, 2]), new Float32Array([-1, -2])),
    ).toBeCloseTo(-1, 6);

    // Edge cases
    expect(cosineSimilarity(new Float32Array([]), new Float32Array([]))).toBe(0);
    expect(cosineSimilarity(new Float32Array([1, 0]), new Float32Array([1, 0, 0]))).toBe(0);
    expect(cosineSimilarity(new Float32Array([0, 0]), new Float32Array([1, 0]))).toBe(0);
  });

  it('findSimilarTaggedItems prioritizes user-tagged items (+0.08 boost), enforces minSimilarity, excludes target item, and ignores inactive tags', () => {
    const targetVector = new Float32Array([1, 0, 0]);

    const items: QueueItem[] = [
      makeItem({
        id: 'self',
        title: 'Target item',
        tags: [{ tagId: 'tag-finance', source: 'user' }],
      }),
      makeItem({
        id: 'ai-high',
        title: 'AI item slightly higher raw similarity',
        tags: [{ tagId: 'tag-finance', source: 'ai', confidence: 0.9 }],
      }),
      makeItem({
        id: 'user-boosted',
        title: 'User verified item close behind',
        tags: [{ tagId: 'tag-finance', source: 'user' }],
      }),
      makeItem({
        id: 'below-threshold',
        title: 'Unrelated user item below minSimilarity',
        tags: [{ tagId: 'tag-health', source: 'user' }],
      }),
      makeItem({
        id: 'inactive-only',
        title: 'Only inactive tag assigned',
        tags: [{ tagId: 'tag-legacy', source: 'user' }],
      }),
      makeItem({
        id: 'no-embedding',
        title: 'Missing embedding vector',
        tags: [{ tagId: 'tag-finance', source: 'user' }],
      }),
      makeItem({
        id: 'mixed-tags',
        title: 'Has one active and one inactive tag',
        tags: [
          { tagId: 'tag-health', source: 'ai' },
          { tagId: 'tag-legacy', source: 'user' },
        ],
      }),
    ];

    const embeddings = new Map<string, Float32Array>([
      ['self', new Float32Array([1, 0, 0])],
      ['ai-high', new Float32Array([0.9, 0.4358899, 0])], // cos = 0.90
      ['user-boosted', new Float32Array([0.85, 0.5267827, 0])], // cos = 0.85 -> boosted 0.93 > 0.90
      ['below-threshold', new Float32Array([0.2, 0.9797959, 0])], // cos = 0.20 < 0.25 cutoff
      ['inactive-only', new Float32Array([1, 0, 0])],
      ['mixed-tags', new Float32Array([0.5, 0.8660254, 0])], // cos = 0.50, active tag is AI-only
    ]);

    const results = findSimilarTaggedItems({
      targetVector,
      excludeItemId: 'self',
      items,
      tags: SAMPLE_TAGS,
      embeddings,
      topK: 5,
      minSimilarity: 0.25,
    });

    expect(results.map((r) => r.itemId)).toEqual(['user-boosted', 'ai-high', 'mixed-tags']);

    expect(results[0]).toMatchObject({
      itemId: 'user-boosted',
      text: '[Task] User verified item close behind',
      tagNames: ['finance'],
      hasUserTags: true,
    });
    expect(results[0].similarity).toBeCloseTo(0.85, 4);

    expect(results[1]).toMatchObject({
      itemId: 'ai-high',
      tagNames: ['finance'],
      hasUserTags: false,
    });
    expect(results[1].similarity).toBeCloseTo(0.9, 4);

    expect(results[2]).toMatchObject({
      itemId: 'mixed-tags',
      tagNames: ['health'],
      hasUserTags: false,
    });
    expect(results[2].similarity).toBeCloseTo(0.5, 4);
  });

  it('findSimilarTaggedItems respects topK limit and defaults', () => {
    const targetVector = new Float32Array([1, 0]);
    const items = Array.from({ length: 7 }, (_, i) =>
      makeItem({
        id: `item-${i}`,
        title: `Item ${i}`,
        tags: [{ tagId: 'tag-finance', source: 'ai' }],
      }),
    );
    const embeddings = new Map(
      items.map((item, i) => [item.id, new Float32Array([0.4 + i * 0.08, 0.5])]),
    );

    expect(
      findSimilarTaggedItems({ targetVector, items, tags: SAMPLE_TAGS, embeddings }),
    ).toHaveLength(5);

    expect(
      findSimilarTaggedItems({ targetVector, items, tags: SAMPLE_TAGS, embeddings, topK: 2 }),
    ).toHaveLength(2);
  });
});

describe('clusterNeedsReviewItems', () => {
  it('requires 6+ needs-review items by default, allows 3+ when manualTrigger is true, and ignores non-needs-review items or missing embeddings', () => {
    const items = [
      makeItem({ id: 'nr-1', title: 'Prep lunches', tagStatus: 'needs-review' }),
      makeItem({ id: 'nr-2', title: 'Cook dinner batch', tagStatus: 'needs-review' }),
      makeItem({ id: 'nr-3', title: 'Grocery list', tagStatus: 'needs-review' }),
      makeItem({ id: 'tagged-1', title: 'Already tagged meal', tagStatus: 'tagged' }),
      makeItem({ id: 'pending-1', title: 'Pending meal', tagStatus: 'pending' }),
      makeItem({ id: 'nr-no-vec', title: 'Needs review without embedding', tagStatus: 'needs-review' }),
    ];

    const embeddings = new Map<string, Float32Array>([
      ['nr-1', new Float32Array([1, 0, 0])],
      ['nr-2', new Float32Array([0.95, 0.31225, 0])],
      ['nr-3', new Float32Array([0.9, 0.43589, 0])],
      ['tagged-1', new Float32Array([1, 0, 0])],
      ['pending-1', new Float32Array([1, 0, 0])],
    ]);

    // Auto trigger: only 3 eligible needs-review items (< 6)
    expect(clusterNeedsReviewItems(items, embeddings)).toEqual([]);

    // Manual trigger: 3 eligible items satisfy minClusterSize=3
    const manualClusters = clusterNeedsReviewItems(items, embeddings, { manualTrigger: true });
    expect(manualClusters).toHaveLength(1);
    expect(manualClusters[0].map((item) => item.id).sort()).toEqual(['nr-1', 'nr-2', 'nr-3']);

    // Manual trigger with fewer than minClusterSize (3) returns []
    expect(
      clusterNeedsReviewItems(items.slice(0, 2), embeddings, { manualTrigger: true }),
    ).toEqual([]);
  });

  it('forms multiple clusters deterministically when 6+ needs-review items exist and breaks ties by item.id ascending', () => {
    const items = [
      // Cluster B listed first, identical density (3 items each, all pairwise >= 0.60)
      makeItem({ id: 'z-3', title: 'Fix faucet', tagStatus: 'needs-review' }),
      makeItem({ id: 'z-1', title: 'Patch drywall', tagStatus: 'needs-review' }),
      makeItem({ id: 'z-2', title: 'Replace filter', tagStatus: 'needs-review' }),
      // Cluster A listed later with smaller ids — should be emitted first on tie
      makeItem({ id: 'a-2', title: 'Prep oats', tagStatus: 'needs-review' }),
      makeItem({ id: 'a-3', title: 'Roast veggies', tagStatus: 'needs-review' }),
      makeItem({ id: 'a-1', title: 'Buy spices', tagStatus: 'needs-review' }),
      // Isolated outlier (cosine 0 with both clusters)
      makeItem({ id: 'outlier', title: 'Renew passport', tagStatus: 'needs-review' }),
    ];

    const embeddings = new Map<string, Float32Array>([
      ['a-1', new Float32Array([1, 0, 0, 0, 0])],
      ['a-2', new Float32Array([0.95, 0.31225, 0, 0, 0])],
      ['a-3', new Float32Array([0.92, 0.39192, 0, 0, 0])],
      ['z-1', new Float32Array([0, 0, 1, 0, 0])],
      ['z-2', new Float32Array([0, 0, 0.95, 0.31225, 0])],
      ['z-3', new Float32Array([0, 0, 0.92, 0.39192, 0])],
      ['outlier', new Float32Array([0, 0, 0, 0, 1])],
    ]);

    const clusters = clusterNeedsReviewItems(items, embeddings);
    expect(clusters).toHaveLength(2);
    expect(clusters[0][0].id).toBe('a-1');
    expect(clusters[0].map((item) => item.id).sort()).toEqual(['a-1', 'a-2', 'a-3']);
    expect(clusters[1][0].id).toBe('z-1');
    expect(clusters[1].map((item) => item.id).sort()).toEqual(['z-1', 'z-2', 'z-3']);
  });
});
