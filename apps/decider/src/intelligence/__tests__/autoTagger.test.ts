import { describe, expect, it, vi } from 'vitest';
import type { StoredEmbedding } from '../../db/storage';
import type { QueueItem, Tag, TagProposal } from '../../types/decision';
import type { LlmConfig } from '../llm';
import {
  approveTagProposalAndBackfill,
  discoverTagProposals,
  processPendingAutoTags,
  type ApproveTagProposalDeps,
  type AutoTaggerDeps,
  type DiscoverTagProposalsDeps,
} from '../autoTagger';
import {
  EMBEDDING_MODEL_ID,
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
    definition: 'Bills, taxes, budgets, and investments.',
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
    id: 'tag-admin',
    name: 'admin',
    definition: 'Paperwork and account upkeep.',
    active: true,
    createdAt: '2026-01-01T00:00:02.000Z',
  },
  {
    id: 'tag-family',
    name: 'family',
    definition: 'Partner, kids, parents, and household milestones.',
    active: true,
    createdAt: '2026-01-01T00:00:03.000Z',
  },
  {
    id: 'tag-career',
    name: 'career',
    definition: 'Workplace deliverables and professional growth.',
    active: true,
    createdAt: '2026-01-01T00:00:04.000Z',
  },
  {
    id: 'tag-legacy',
    name: 'legacy',
    definition: 'Inactive historical tag.',
    active: false,
    createdAt: '2026-01-01T00:00:05.000Z',
  },
];

const VALID_LLM_CONFIG: LlmConfig = {
  provider: 'gemini',
  modelId: 'gemini-3.5-flash-lite',
  apiKey: 'test-api-key',
};

function makeDeps(overrides: Partial<AutoTaggerDeps> = {}) {
  const embedPassage = vi.fn<AutoTaggerDeps['embedder']['embedPassage']>(
    async () => new Float32Array([1, 0, 0]),
  );
  const classifyItem = vi.fn<AutoTaggerDeps['llmProvider']['classifyItem']>(async () => ({
    tags: ['finance'],
    confidence: 0.9,
    novelConcept: false,
  }));
  const loadEmbeddings = vi.fn<AutoTaggerDeps['loadEmbeddings']>(
    async (): Promise<StoredEmbedding[]> => [],
  );
  const saveEmbedding = vi.fn<AutoTaggerDeps['saveEmbedding']>(async () => {});
  const onItemStart = vi.fn<NonNullable<AutoTaggerDeps['onItemStart']>>();
  const onItemTagged = vi.fn<AutoTaggerDeps['onItemTagged']>(async () => {});

  const deps: AutoTaggerDeps = {
    items: [makeItem({ id: 'pending-1', title: 'Pay quarterly taxes' })],
    tags: SAMPLE_TAGS,
    taxonomyVersion: 3,
    llmConfig: VALID_LLM_CONFIG,
    embedder: { embedPassage },
    llmProvider: { classifyItem },
    loadEmbeddings,
    saveEmbedding,
    onItemStart,
    onItemTagged,
    isOnline: true,
    ...overrides,
  };

  return {
    deps,
    embedPassage: deps.embedder.embedPassage,
    classifyItem: deps.llmProvider.classifyItem,
    loadEmbeddings: deps.loadEmbeddings,
    saveEmbedding: deps.saveEmbedding,
    onItemStart,
    onItemTagged,
  };
}

describe('processPendingAutoTags', () => {
  it('quietly defers without calling embedder or LLM when offline, missing API key, no active tags, or no pending items', async () => {
    const offline = makeDeps({ isOnline: false });
    await expect(processPendingAutoTags(offline.deps)).resolves.toEqual({
      processedCount: 0,
      taggedCount: 0,
      needsReviewCount: 0,
      skippedReason: 'offline',
    });
    expect(offline.classifyItem).not.toHaveBeenCalled();
    expect(offline.embedPassage).not.toHaveBeenCalled();
    expect(offline.loadEmbeddings).not.toHaveBeenCalled();

    const noKey = makeDeps({ llmConfig: { ...VALID_LLM_CONFIG, apiKey: '   ' } });
    await expect(processPendingAutoTags(noKey.deps)).resolves.toEqual({
      processedCount: 0,
      taggedCount: 0,
      needsReviewCount: 0,
      skippedReason: 'no-api-key',
    });
    expect(noKey.classifyItem).not.toHaveBeenCalled();
    expect(noKey.embedPassage).not.toHaveBeenCalled();

    const noActiveTags = makeDeps({
      tags: SAMPLE_TAGS.filter((t) => !t.active),
    });
    await expect(processPendingAutoTags(noActiveTags.deps)).resolves.toEqual({
      processedCount: 0,
      taggedCount: 0,
      needsReviewCount: 0,
      skippedReason: 'no-active-tags',
    });
    expect(noActiveTags.classifyItem).not.toHaveBeenCalled();

    const noPending = makeDeps({
      items: [makeItem({ id: 'done-1', tagStatus: 'tagged' })],
    });
    await expect(processPendingAutoTags(noPending.deps)).resolves.toEqual({
      processedCount: 0,
      taggedCount: 0,
      needsReviewCount: 0,
      skippedReason: 'no-pending-items',
    });
    expect(noPending.classifyItem).not.toHaveBeenCalled();
  });

  it('reuses cached embeddings on matching textHash, re-embeds stale/missing items, and passes top-5 similar tagged items as few-shot examples', async () => {
    const cachedPending = makeItem({
      id: 'pending-cached',
      title: 'Review brokerage statement',
      tagStatus: 'pending',
    });
    const stalePending = makeItem({
      id: 'pending-stale',
      title: 'Schedule dental checkup',
      tagStatus: 'pending',
    });
    const freshPending = makeItem({
      id: 'pending-fresh',
      title: 'File federal tax extension',
      tagStatus: 'pending',
    });

    const similarItems = Array.from({ length: 6 }, (_, idx) =>
      makeItem({
        id: `ref-${idx}`,
        title: `Finance reference ${idx}`,
        tagStatus: 'tagged',
        tags: [
          {
            tagId: 'tag-finance',
            source: idx < 2 ? 'user' : 'ai',
          },
        ],
      }),
    );

    const cachedText = formatItemForIntelligence(cachedPending);
    const cachedVector = new Float32Array([1, 0, 0]);
    const freshVector = new Float32Array([0.9, 0.4358899, 0]);

    const storedEmbeddings: StoredEmbedding[] = [
      {
        itemId: cachedPending.id,
        modelId: EMBEDDING_MODEL_ID,
        textHash: hashText(cachedText),
        vector: cachedVector,
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      {
        itemId: stalePending.id,
        modelId: EMBEDDING_MODEL_ID,
        textHash: 'stale000',
        vector: new Float32Array([0, 1, 0]),
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      ...similarItems.map((item, idx) => ({
        itemId: item.id,
        modelId: EMBEDDING_MODEL_ID,
        textHash: hashText(formatItemForIntelligence(item)),
        vector: new Float32Array([0.95 - idx * 0.05, 0.3, 0]),
        updatedAt: '2026-12-01T00:00:00.000Z',
      })),
    ];

    const harness = makeDeps({
      items: [cachedPending, stalePending, freshPending, ...similarItems],
      taxonomyVersion: 7,
      loadEmbeddings: vi.fn(async () => storedEmbeddings),
      embedder: {
        embedPassage: vi.fn(async () => freshVector),
      },
      llmProvider: {
        classifyItem: vi.fn(async (_text, _tags, _fewShot) => ({
          tags: ['finance'],
          confidence: 0.88,
          novelConcept: false,
        })),
      },
    });

    const result = await processPendingAutoTags(harness.deps);

    expect(result).toEqual({
      processedCount: 3,
      taggedCount: 3,
      needsReviewCount: 0,
    });
    expect(harness.loadEmbeddings).toHaveBeenCalledTimes(1);
    expect(harness.loadEmbeddings).toHaveBeenCalledWith(EMBEDDING_MODEL_ID);
    expect(harness.onItemStart.mock.calls.map((c) => c[0])).toEqual([
      'pending-cached',
      'pending-stale',
      'pending-fresh',
    ]);

    // Cached item reused; stale and fresh items were re-embedded and saved
    expect(harness.deps.embedder.embedPassage).toHaveBeenCalledTimes(2);
    expect(harness.deps.embedder.embedPassage).toHaveBeenNthCalledWith(
      1,
      formatItemForIntelligence(stalePending),
    );
    expect(harness.deps.embedder.embedPassage).toHaveBeenNthCalledWith(
      2,
      formatItemForIntelligence(freshPending),
    );
    expect(harness.saveEmbedding).toHaveBeenCalledTimes(2);
    expect(harness.saveEmbedding).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        itemId: stalePending.id,
        modelId: EMBEDDING_MODEL_ID,
        textHash: hashText(formatItemForIntelligence(stalePending)),
        vector: freshVector,
      }),
    );

    // Only active tags passed to classifyItem, and top-5 similar items passed as few-shot examples
    const firstClassifyCall = vi.mocked(harness.deps.llmProvider.classifyItem).mock.calls[0];
    expect(firstClassifyCall[0]).toBe(cachedText);
    expect(firstClassifyCall[1].map((t) => t.id)).toEqual([
      'tag-finance',
      'tag-health',
      'tag-admin',
      'tag-family',
      'tag-career',
    ]);
    expect(firstClassifyCall[2]).toHaveLength(5);
    expect(firstClassifyCall[2][0]).toEqual({
      text: '[Task] Finance reference 0',
      tags: ['finance'],
    });
    expect(firstClassifyCall[3]).toEqual(VALID_LLM_CONFIG);

    expect(harness.onItemTagged).toHaveBeenCalledTimes(3);
    expect(harness.onItemTagged.mock.calls[0][0]).toMatchObject({
      id: cachedPending.id,
      tagStatus: 'tagged',
      taxonomyVersion: 7,
      tags: [{ tagId: 'tag-finance', source: 'ai', confidence: 0.88 }],
    });
  });

  it('strictly preserves user tags, replaces old AI tags, maps case/slug/id names, deduplicates, and caps AI tags at maxTags (4)', async () => {
    const item = makeItem({
      id: 'pending-user-tags',
      title: 'Plan family budget and medical receipts',
      tags: [
        { tagId: 'tag-family', source: 'user' },
        { tagId: 'tag-legacy', source: 'user' },
        { tagId: 'tag-career', source: 'ai', confidence: 0.7 },
      ],
      tagStatus: 'pending',
    });

    const harness = makeDeps({
      items: [item],
      taxonomyVersion: 5,
      llmProvider: {
        classifyItem: vi.fn(async () => ({
          // Mix of exact ID, mixed-case name, duplicate slug, inactive tag, unknown tag, and >4 candidates
          tags: [
            'tag-family',
            'Finance',
            'finance',
            'tag-admin',
            'HEALTH',
            'career',
            'legacy',
            'nonexistent',
          ],
          confidence: 0.85,
          novelConcept: false,
        })),
      },
    });

    const result = await processPendingAutoTags(harness.deps);

    expect(result).toEqual({
      processedCount: 1,
      taggedCount: 1,
      needsReviewCount: 0,
    });

    expect(harness.onItemTagged).toHaveBeenCalledTimes(1);
    const updated = harness.onItemTagged.mock.calls[0][0];
    // User tags untouched (including inactive tag-legacy); old AI tag-career replaced;
    // capped at first 4 unique active mapped IDs (tag-family, tag-finance, tag-admin, tag-health),
    // excluding tag-family duplicate since user already owns it.
    expect(updated.tags).toEqual([
      { tagId: 'tag-family', source: 'user' },
      { tagId: 'tag-legacy', source: 'user' },
      { tagId: 'tag-finance', source: 'ai', confidence: 0.85 },
      { tagId: 'tag-admin', source: 'ai', confidence: 0.85 },
      { tagId: 'tag-health', source: 'ai', confidence: 0.85 },
    ]);
    expect(updated.tagStatus).toBe('tagged');
    expect(updated.taxonomyVersion).toBe(5);
  });

  it('flags needs-review on novelConcept, low confidence (< 0.6), or zero mapped tags', async () => {
    const items = [
      makeItem({ id: 'novel', title: 'Train sourdough starter' }),
      makeItem({ id: 'low-conf', title: 'Sort vague notes' }),
      makeItem({ id: 'no-tags', title: 'Mystery errand' }),
      makeItem({ id: 'boundary-ok', title: 'Pay rent', tags: [] }),
    ];

    const classifyItem = vi.fn<AutoTaggerDeps['llmProvider']['classifyItem']>(
      async (text) => {
        if (text.includes('sourdough')) {
          return { tags: ['tag-admin'], confidence: 0.95, novelConcept: true };
        }
        if (text.includes('vague')) {
          return { tags: ['tag-admin'], confidence: 0.59, novelConcept: false };
        }
        if (text.includes('Mystery')) {
          return { tags: ['unknown-tag', 'legacy'], confidence: 0.9, novelConcept: false };
        }
        return { tags: ['finance'], confidence: 0.6, novelConcept: false };
      },
    );

    const harness = makeDeps({ items, llmProvider: { classifyItem } });
    const result = await processPendingAutoTags(harness.deps);

    expect(result).toEqual({
      processedCount: 4,
      taggedCount: 1,
      needsReviewCount: 3,
    });

    const statuses = new Map(
      harness.onItemTagged.mock.calls.map(([updated]) => [updated.id, updated.tagStatus]),
    );
    expect(statuses.get('novel')).toBe('needs-review');
    expect(statuses.get('low-conf')).toBe('needs-review');
    expect(statuses.get('no-tags')).toBe('needs-review');
    expect(statuses.get('boundary-ok')).toBe('tagged');
  });

  it('falls back cleanly to empty few-shot examples when embedder rejects', async () => {
    const harness = makeDeps({
      items: [makeItem({ id: 'pending-1', title: 'Call doctor office' })],
      embedder: {
        embedPassage: vi.fn(async () => {
          throw new Error('Worker unavailable');
        }),
      },
      llmProvider: {
        classifyItem: vi.fn(async () => ({
          tags: ['health'],
          confidence: 0.82,
          novelConcept: false,
        })),
      },
    });

    const result = await processPendingAutoTags(harness.deps);

    expect(result).toEqual({
      processedCount: 1,
      taggedCount: 1,
      needsReviewCount: 0,
    });
    expect(harness.saveEmbedding).not.toHaveBeenCalled();
    expect(harness.classifyItem).toHaveBeenCalledWith(
      '[Task] Call doctor office',
      expect.any(Array),
      [],
      VALID_LLM_CONFIG,
    );
    expect(harness.onItemTagged).toHaveBeenCalledTimes(1);
    expect(harness.onItemTagged.mock.calls[0][0].tags).toEqual([
      { tagId: 'tag-health', source: 'ai', confidence: 0.82 },
    ]);
  });

  it('logs and continues to remaining pending items when one item LLM call throws', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const items = [
        makeItem({
          id: 'fail-item',
          title: 'First failing item',
          tags: [{ tagId: 'tag-family', source: 'user' }],
        }),
        makeItem({ id: 'ok-item', title: 'Second succeeding item' }),
      ];

      const classifyItem = vi.fn<AutoTaggerDeps['llmProvider']['classifyItem']>(
        async (text) => {
          if (text.includes('First failing')) {
            throw new Error('HTTP 429 rate limited');
          }
          return { tags: ['career'], confidence: 0.91, novelConcept: false };
        },
      );

      const harness = makeDeps({ items, llmProvider: { classifyItem } });
      const result = await processPendingAutoTags(harness.deps);

      expect(result).toEqual({
        processedCount: 1,
        taggedCount: 1,
        needsReviewCount: 0,
      });
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(harness.onItemTagged).toHaveBeenCalledTimes(1);
      expect(harness.onItemTagged.mock.calls[0][0]).toMatchObject({
        id: 'ok-item',
        tagStatus: 'tagged',
        tags: [{ tagId: 'tag-career', source: 'ai', confidence: 0.91 }],
      });
    } finally {
      warnSpy.mockRestore();
    }
  });
});

function makeDiscoverDeps(overrides: Partial<DiscoverTagProposalsDeps> = {}) {
  const proposeTag = vi.fn<DiscoverTagProposalsDeps['llmProvider']['proposeTag']>(async () => ({
    name: 'Meal Prep!',
    definition: 'Planning groceries, cooking batches, and tracking weekly meals.',
  }));
  const embedPassage = vi.fn<NonNullable<DiscoverTagProposalsDeps['embedder']>['embedPassage']>(
    async () => new Float32Array([1, 0, 0]),
  );
  const loadEmbeddings = vi.fn<DiscoverTagProposalsDeps['loadEmbeddings']>(
    async (): Promise<StoredEmbedding[]> => [],
  );
  const saveEmbedding = vi.fn<NonNullable<DiscoverTagProposalsDeps['saveEmbedding']>>(
    async () => {},
  );
  const saveProposals = vi.fn<DiscoverTagProposalsDeps['saveProposals']>(async () => {});

  const deps: DiscoverTagProposalsDeps = {
    items: [],
    tags: SAMPLE_TAGS,
    existingProposals: [],
    llmConfig: VALID_LLM_CONFIG,
    embedder: { embedPassage },
    llmProvider: { proposeTag },
    loadEmbeddings,
    saveEmbedding,
    saveProposals,
    isOnline: true,
    ...overrides,
  };

  return {
    deps,
    proposeTag,
    embedPassage,
    loadEmbeddings,
    saveEmbedding,
    saveProposals,
  };
}

describe('discoverTagProposals', () => {
  it('quietly skips with descriptive reason and message when offline, missing API key, or insufficient needs-review items', async () => {
    const offline = makeDiscoverDeps({ isOnline: false });
    const offlineRes = await discoverTagProposals(offline.deps);
    expect(offlineRes.createdProposals).toEqual([]);
    expect(offlineRes.skippedReason).toBe('offline');
    expect(offlineRes.message.toLowerCase()).toContain('offline');
    expect(offline.saveProposals).not.toHaveBeenCalled();

    const noKey = makeDiscoverDeps({ llmConfig: { ...VALID_LLM_CONFIG, apiKey: '  ' } });
    const noKeyRes = await discoverTagProposals(noKey.deps);
    expect(noKeyRes.createdProposals).toEqual([]);
    expect(noKeyRes.skippedReason).toBe('no-api-key');
    expect(noKeyRes.message.toLowerCase()).toContain('api key');
    expect(noKey.saveProposals).not.toHaveBeenCalled();

    const fewItems = Array.from({ length: 5 }, (_, idx) =>
      makeItem({ id: `nr-${idx}`, title: `Meal ${idx}`, tagStatus: 'needs-review' }),
    );
    const autoInsufficient = makeDiscoverDeps({ items: fewItems, manualTrigger: false });
    const autoRes = await discoverTagProposals(autoInsufficient.deps);
    expect(autoRes.createdProposals).toEqual([]);
    expect(autoRes.skippedReason).toBe('insufficient-items');
    expect(autoRes.message).toContain('6');

    const manualInsufficient = makeDiscoverDeps({
      items: fewItems.slice(0, 2),
      manualTrigger: true,
    });
    const manualRes = await discoverTagProposals(manualInsufficient.deps);
    expect(manualRes.createdProposals).toEqual([]);
    expect(manualRes.skippedReason).toBe('insufficient-items');
    expect(manualRes.message).toContain('3');
  });

  it('suppresses clusters overlapping >= 50% with pending/dismissed proposals, normalizes slugs, skips existing active slugs, and caps sampleTitles at 5', async () => {
    // Cluster 1: 6 meal-prep items (caps sampleTitles at 5)
    const mealItems = Array.from({ length: 6 }, (_, idx) =>
      makeItem({ id: `meal-${idx + 1}`, title: `Meal task ${idx + 1}`, tagStatus: 'needs-review' }),
    );
    // Cluster 2: 3 repair items, 2/3 overlap with dismissed proposal (66% >= 50% -> skipped)
    const repairItems = [
      makeItem({ id: 'rep-1', title: 'Fix faucet', tagStatus: 'needs-review' }),
      makeItem({ id: 'rep-2', title: 'Patch drywall', tagStatus: 'needs-review' }),
      makeItem({ id: 'rep-3', title: 'Paint trim', tagStatus: 'needs-review' }),
    ];
    // Cluster 3: 3 finance-like items — LLM proposes "FINANCE" (matches active tag -> skipped)
    const financeItems = [
      makeItem({ id: 'fin-1', title: 'Audit crypto fees', tagStatus: 'needs-review' }),
      makeItem({ id: 'fin-2', title: 'Check bond yield', tagStatus: 'needs-review' }),
      makeItem({ id: 'fin-3', title: 'Rebalance ETFs', tagStatus: 'needs-review' }),
    ];
    // Cluster 4: 3 empty-slug items — LLM proposes "!!!" (normalizes to '' -> skipped)
    const junkItems = [
      makeItem({ id: 'junk-1', title: 'Misc A', tagStatus: 'needs-review' }),
      makeItem({ id: 'junk-2', title: 'Misc B', tagStatus: 'needs-review' }),
      makeItem({ id: 'junk-3', title: 'Misc C', tagStatus: 'needs-review' }),
    ];

    const embeddings: StoredEmbedding[] = [
      ...mealItems.map((item) => ({
        itemId: item.id,
        modelId: EMBEDDING_MODEL_ID,
        textHash: hashText(formatItemForIntelligence(item)),
        vector: new Float32Array([1, 0, 0, 0]),
        updatedAt: '2026-12-01T00:00:00.000Z',
      })),
      ...repairItems.map((item) => ({
        itemId: item.id,
        modelId: EMBEDDING_MODEL_ID,
        textHash: hashText(formatItemForIntelligence(item)),
        vector: new Float32Array([0, 1, 0, 0]),
        updatedAt: '2026-12-01T00:00:00.000Z',
      })),
      ...financeItems.map((item) => ({
        itemId: item.id,
        modelId: EMBEDDING_MODEL_ID,
        textHash: hashText(formatItemForIntelligence(item)),
        vector: new Float32Array([0, 0, 1, 0]),
        updatedAt: '2026-12-01T00:00:00.000Z',
      })),
      ...junkItems.map((item) => ({
        itemId: item.id,
        modelId: EMBEDDING_MODEL_ID,
        textHash: hashText(formatItemForIntelligence(item)),
        vector: new Float32Array([0, 0, 0, 1]),
        updatedAt: '2026-12-01T00:00:00.000Z',
      })),
    ];

    const existingProposals: TagProposal[] = [
      {
        id: 'prop-dismissed',
        suggestedName: 'home-repair',
        suggestedDefinition: 'Household repairs.',
        clusterItemIds: ['rep-1', 'rep-2', 'old-rep-x'],
        sampleTitles: ['Fix faucet', 'Patch drywall'],
        createdAt: '2026-11-30T00:00:00.000Z',
        status: 'dismissed',
      },
      {
        id: 'prop-approved-meals',
        suggestedName: 'old-meals',
        suggestedDefinition: 'Approved earlier.',
        // Approved proposals should NOT suppress discovery of new clusters
        clusterItemIds: ['meal-1', 'meal-2', 'meal-3', 'meal-4', 'meal-5', 'meal-6'],
        sampleTitles: ['Meal task 1'],
        createdAt: '2026-11-29T00:00:00.000Z',
        status: 'approved',
      },
    ];

    const proposeTag = vi.fn<DiscoverTagProposalsDeps['llmProvider']['proposeTag']>(
      async (texts) => {
        if (texts[0].includes('Meal task')) {
          return {
            name: 'Meal Prep Weekly Extra',
            definition: 'Batch cooking, groceries, and weekly food planning.',
          };
        }
        if (texts[0].includes('Audit crypto')) {
          return { name: 'FINANCE', definition: 'Investments and fees.' };
        }
        return { name: '!!!', definition: 'Invalid slug.' };
      },
    );

    const harness = makeDiscoverDeps({
      items: [...mealItems, ...repairItems, ...financeItems, ...junkItems],
      existingProposals,
      loadEmbeddings: vi.fn(async () => embeddings),
      llmProvider: { proposeTag },
      now: () => '2026-12-21T03:00:00.000Z',
      createId: (slug, idx) => `prop-${slug}-${idx}`,
    });

    const result = await discoverTagProposals(harness.deps);

    expect(proposeTag).toHaveBeenCalledTimes(3); // repair cluster skipped due to 66% overlap
    expect(result.createdProposals).toHaveLength(1);
    expect(result.createdProposals[0]).toEqual({
      id: 'prop-meal-prep-0',
      suggestedName: 'meal-prep',
      suggestedDefinition: 'Batch cooking, groceries, and weekly food planning.',
      clusterItemIds: ['meal-1', 'meal-2', 'meal-3', 'meal-4', 'meal-5', 'meal-6'],
      sampleTitles: [
        'Meal task 1',
        'Meal task 2',
        'Meal task 3',
        'Meal task 4',
        'Meal task 5',
      ],
      createdAt: '2026-12-21T03:00:00.000Z',
      status: 'pending',
    });
    expect(harness.saveProposals).toHaveBeenCalledTimes(1);
    expect(harness.saveProposals).toHaveBeenCalledWith([
      result.createdProposals[0],
      ...existingProposals,
    ]);
  });

  it('re-embeds stale needs-review embeddings and reports local embedding failure when all un-embedded items fail', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const items = [
        makeItem({ id: 'nr-1', title: 'Prep lunches', tagStatus: 'needs-review' }),
        makeItem({ id: 'nr-2', title: 'Cook dinners', tagStatus: 'needs-review' }),
        makeItem({ id: 'nr-3', title: 'Buy groceries', tagStatus: 'needs-review' }),
      ];

      // Stale embedding for nr-1 (wrong textHash), missing for nr-2 and nr-3.
      const staleEmbeddings: StoredEmbedding[] = [
        {
          itemId: 'nr-1',
          modelId: EMBEDDING_MODEL_ID,
          textHash: 'stale-hash',
          vector: new Float32Array([1, 0, 0]),
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
      ];

      const reembedHarness = makeDiscoverDeps({
        items,
        manualTrigger: true,
        loadEmbeddings: vi.fn(async () => staleEmbeddings),
        embedder: {
          embedPassage: vi.fn(async () => new Float32Array([0, 1, 0])),
        },
        now: () => '2026-12-21T05:00:00.000Z',
        createId: (slug, idx) => `prop-${slug}-${idx}`,
      });

      const reembedRes = await discoverTagProposals(reembedHarness.deps);
      expect(reembedHarness.deps.embedder!.embedPassage).toHaveBeenCalledTimes(3);
      expect(reembedHarness.saveEmbedding).toHaveBeenCalledTimes(3);
      expect(reembedRes.createdProposals).toHaveLength(1);

      // All un-embedded items fail -> clear local embedding failure message.
      const failingHarness = makeDiscoverDeps({
        items,
        manualTrigger: true,
        loadEmbeddings: vi.fn(async () => staleEmbeddings),
        embedder: {
          embedPassage: vi.fn(async () => {
            throw new Error('Worker crashed');
          }),
        },
      });

      const failRes = await discoverTagProposals(failingHarness.deps);
      expect(failRes.createdProposals).toEqual([]);
      expect(failRes.skippedReason).toBe('no-clusters');
      expect(failRes.message.toLowerCase()).toContain('local embedding failed');
      expect(failRes.message).not.toContain('No similar clusters of 3+ needs-review items found yet.');
    } finally {
      warnSpy.mockRestore();
    }
  });
});

function makeApproveDeps(overrides: Partial<ApproveTagProposalDeps> = {}) {
  const embedQuery = vi.fn<ApproveTagProposalDeps['embedder']['embedQuery']>(
    async () => new Float32Array([1, 0]),
  );
  const verifyBackfillBatch = vi.fn<
    ApproveTagProposalDeps['llmProvider']['verifyBackfillBatch']
  >(async () => ({ matchingIds: [] }));
  const loadEmbeddings = vi.fn<ApproveTagProposalDeps['loadEmbeddings']>(
    async (): Promise<StoredEmbedding[]> => [],
  );
  const saveTag = vi.fn<ApproveTagProposalDeps['saveTag']>(async () => {});
  const saveTaxonomyVersion = vi.fn<ApproveTagProposalDeps['saveTaxonomyVersion']>(
    async () => {},
  );
  const saveProposals = vi.fn<ApproveTagProposalDeps['saveProposals']>(async () => {});
  const onItemBackfilled = vi.fn<ApproveTagProposalDeps['onItemBackfilled']>(async () => {});

  const defaultProposal: TagProposal = {
    id: 'prop-1',
    suggestedName: 'meal-prep',
    suggestedDefinition: 'Planning groceries and batch cooking.',
    clusterItemIds: ['cluster-1', 'cluster-2', 'cluster-3'],
    sampleTitles: ['Prep lunches', 'Cook dinners', 'Buy groceries'],
    createdAt: '2026-12-21T02:00:00.000Z',
    status: 'pending',
  };

  const deps: ApproveTagProposalDeps = {
    proposalId: defaultProposal.id,
    name: 'Meal Prep Weekly',
    definition: '  Planning groceries, batch cooking, and weekly meals.  ',
    items: [],
    tags: SAMPLE_TAGS,
    taxonomyVersion: 4,
    proposals: [defaultProposal],
    llmConfig: VALID_LLM_CONFIG,
    embedder: { embedQuery },
    llmProvider: { verifyBackfillBatch },
    loadEmbeddings,
    saveTag,
    saveTaxonomyVersion,
    saveProposals,
    onItemBackfilled,
    isOnline: true,
    ...overrides,
  };

  return {
    deps,
    embedQuery,
    verifyBackfillBatch,
    loadEmbeddings,
    saveTag,
    saveTaxonomyVersion,
    saveProposals,
    onItemBackfilled,
  };
}

describe('approveTagProposalAndBackfill', () => {
  it('creates tag, bumps taxonomyVersion, approves proposal, ranks top-50 by cosine union clusterItemIds, preserves user tags, and transitions needs-review to tagged', async () => {
    const clusterItems = [
      makeItem({
        id: 'cluster-1',
        title: 'Cluster item with user tag',
        tagStatus: 'needs-review',
        tags: [{ tagId: 'tag-family', source: 'user' }],
      }),
      makeItem({
        id: 'cluster-2',
        title: 'Cluster item without embedding',
        tagStatus: 'needs-review',
        tags: [],
      }),
      makeItem({
        id: 'cluster-3',
        title: 'Cluster item rejected by verifier',
        tagStatus: 'needs-review',
        tags: [],
      }),
    ];

    // 55 historical items with embeddings: items 0..49 have higher cosine than 50..54
    const historyItems = Array.from({ length: 55 }, (_, idx) =>
      makeItem({
        id: `hist-${String(idx).padStart(2, '0')}`,
        title: `History item ${idx}`,
        tagStatus: idx === 0 ? 'tagged' : 'needs-review',
        tags:
          idx === 0
            ? [
                { tagId: 'tag-meal-prep', source: 'user' },
                { tagId: 'tag-admin', source: 'ai', confidence: 0.7 },
              ]
            : [{ tagId: 'tag-admin', source: 'user' }],
      }),
    );

    const embeddings: StoredEmbedding[] = [
      // cluster-1 has very low cosine similarity (0.0), yet must still be unioned!
      {
        itemId: 'cluster-1',
        modelId: EMBEDDING_MODEL_ID,
        textHash: hashText(formatItemForIntelligence(clusterItems[0])),
        vector: new Float32Array([0, 1]),
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      // cluster-2 has NO embedding at all, yet must still be unioned!
      // cluster-3 omitted too
      ...historyItems.map((item, idx) => ({
        itemId: item.id,
        modelId: EMBEDDING_MODEL_ID,
        textHash: hashText(formatItemForIntelligence(item)),
        // Cosine decreases monotonically with idx (1.0 down to ~0.46)
        vector: new Float32Array([1 - idx * 0.01, Math.sqrt(Math.max(0, 1 - (1 - idx * 0.01) ** 2))]),
        updatedAt: '2026-12-01T00:00:00.000Z',
      })),
    ];

    const verifyBackfillBatch = vi.fn<
      ApproveTagProposalDeps['llmProvider']['verifyBackfillBatch']
    >(async (candidates) => {
      // Only include existing items in candidate set: top 50 (hist-00..hist-49) + union cluster-1..3 (3 items)
      // cluster-deleted should not appear.
      const candidateIds = new Set(candidates.map((c) => c.id));
      expect(candidates).toHaveLength(53);
      expect(candidateIds.has('hist-00')).toBe(true);
      expect(candidateIds.has('hist-49')).toBe(true);
      expect(candidateIds.has('hist-50')).toBe(false);
      expect(candidateIds.has('cluster-1')).toBe(true);
      expect(candidateIds.has('cluster-2')).toBe(true);
      expect(candidateIds.has('cluster-3')).toBe(true);
      expect(candidateIds.has('cluster-deleted')).toBe(false);

      return { matchingIds: ['cluster-1', 'cluster-2', 'hist-00', 'hist-01', 'hallucinated-id'] };
    });

    const proposalWithDeleted: TagProposal = {
      id: 'prop-1',
      suggestedName: 'meal-prep',
      suggestedDefinition: 'Initial definition.',
      clusterItemIds: ['cluster-1', 'cluster-2', 'cluster-3', 'cluster-deleted'],
      sampleTitles: ['Cluster 1'],
      createdAt: '2026-12-21T02:00:00.000Z',
      status: 'pending',
    };

    const harness = makeApproveDeps({
      items: [...clusterItems, ...historyItems],
      proposals: [proposalWithDeleted],
      loadEmbeddings: vi.fn(async () => embeddings),
      llmProvider: { verifyBackfillBatch },
      now: () => '2026-12-21T04:00:00.000Z',
    });

    const result = await approveTagProposalAndBackfill(harness.deps);

    expect(result.tag).toEqual({
      id: 'tag-meal-prep',
      name: 'meal-prep',
      definition: 'Planning groceries, batch cooking, and weekly meals.',
      active: true,
      createdAt: '2026-12-21T04:00:00.000Z',
    });
    expect(result.taxonomyVersion).toBe(5);
    expect(harness.saveTag).toHaveBeenCalledWith(result.tag);
    expect(harness.saveTaxonomyVersion).toHaveBeenCalledWith(5);
    expect(harness.saveProposals).toHaveBeenCalledWith([
      {
        ...proposalWithDeleted,
        suggestedName: 'meal-prep',
        suggestedDefinition: 'Planning groceries, batch cooking, and weekly meals.',
        status: 'approved',
      },
    ]);
    expect(harness.embedQuery).toHaveBeenCalledWith(
      'meal-prep: Planning groceries, batch cooking, and weekly meals.',
    );

    // hist-00 already carries tag-meal-prep as source:'user' and is already 'tagged', so it should NOT be modified.
    expect(result.matchedCount).toBe(3);
    expect(harness.onItemBackfilled).toHaveBeenCalledTimes(3);
    expect(harness.onItemBackfilled.mock.calls.every(([, tagId]) => tagId === 'tag-meal-prep')).toBe(true);

    const updatedById = new Map(
      harness.onItemBackfilled.mock.calls.map(([item]) => [item.id, item]),
    );
    expect(updatedById.get('cluster-1')).toMatchObject({
      tagStatus: 'tagged',
      tags: [
        { tagId: 'tag-family', source: 'user' },
        { tagId: 'tag-meal-prep', source: 'ai' },
      ],
    });
    expect(updatedById.get('cluster-2')).toMatchObject({
      tagStatus: 'tagged',
      tags: [{ tagId: 'tag-meal-prep', source: 'ai' }],
    });
    expect(updatedById.get('hist-01')).toMatchObject({
      tagStatus: 'tagged',
      tags: [
        { tagId: 'tag-admin', source: 'user' },
        { tagId: 'tag-meal-prep', source: 'ai' },
      ],
    });
  });

  it('falls back gracefully to clusterItemIds only when embedder.embedQuery rejects', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const items = [
        makeItem({ id: 'cluster-1', title: 'Prep lunches', tagStatus: 'needs-review' }),
        makeItem({ id: 'cluster-2', title: 'Cook dinners', tagStatus: 'needs-review' }),
        makeItem({ id: 'hist-other', title: 'Unrelated history item', tagStatus: 'tagged' }),
      ];
      const embeddings: StoredEmbedding[] = [
        {
          itemId: 'hist-other',
          modelId: EMBEDDING_MODEL_ID,
          textHash: hashText(formatItemForIntelligence(items[2])),
          vector: new Float32Array([1, 0]),
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
      ];

      const verifyBackfillBatch = vi.fn<
        ApproveTagProposalDeps['llmProvider']['verifyBackfillBatch']
      >(async (candidates) => {
        expect(candidates.map((c) => c.id).sort()).toEqual(['cluster-1', 'cluster-2']);
        return { matchingIds: ['cluster-1', 'cluster-2'] };
      });

      const harness = makeApproveDeps({
        items,
        loadEmbeddings: vi.fn(async () => embeddings),
        embedder: {
          embedQuery: vi.fn(async () => {
            throw new Error('ONNX worker crashed');
          }),
        },
        llmProvider: { verifyBackfillBatch },
      });

      const result = await approveTagProposalAndBackfill(harness.deps);

      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(result.matchedCount).toBe(2);
      expect(harness.onItemBackfilled).toHaveBeenCalledTimes(2);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('skips stale embeddings during backfill ranking while still unioning proposal.clusterItemIds', async () => {
    const clusterItem = makeItem({
      id: 'cluster-stale',
      title: 'Cluster stale item',
      tagStatus: 'needs-review',
    });
    const staleHistory = makeItem({
      id: 'hist-stale',
      title: 'Edited history item',
      tagStatus: 'tagged',
    });
    const freshHistory = makeItem({
      id: 'hist-fresh',
      title: 'Fresh history item',
      tagStatus: 'tagged',
    });

    const embeddings: StoredEmbedding[] = [
      {
        itemId: staleHistory.id,
        modelId: EMBEDDING_MODEL_ID,
        textHash: 'wrong-hash',
        vector: new Float32Array([1, 0]),
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      {
        itemId: freshHistory.id,
        modelId: EMBEDDING_MODEL_ID,
        textHash: hashText(formatItemForIntelligence(freshHistory)),
        vector: new Float32Array([0.8, 0.6]),
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    ];

    const verifyBackfillBatch = vi.fn<
      ApproveTagProposalDeps['llmProvider']['verifyBackfillBatch']
    >(async (candidates) => {
      expect(candidates.map((c) => c.id).sort()).toEqual(['cluster-stale', 'hist-fresh']);
      return { matchingIds: ['cluster-stale'] };
    });

    const harness = makeApproveDeps({
      items: [clusterItem, staleHistory, freshHistory],
      proposals: [
        {
          id: 'prop-1',
          suggestedName: 'meal-prep',
          suggestedDefinition: 'Planning groceries and batch cooking.',
          clusterItemIds: ['cluster-stale'],
          sampleTitles: ['Cluster stale item'],
          createdAt: '2026-12-21T02:00:00.000Z',
          status: 'pending',
        },
      ],
      loadEmbeddings: vi.fn(async () => embeddings),
      llmProvider: { verifyBackfillBatch },
    });

    const result = await approveTagProposalAndBackfill(harness.deps);
    expect(result.matchedCount).toBe(1);
    expect(harness.onItemBackfilled).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'cluster-stale' }),
      'tag-meal-prep',
    );
  });
});
