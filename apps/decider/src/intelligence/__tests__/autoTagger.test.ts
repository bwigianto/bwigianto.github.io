import { describe, expect, it, vi } from 'vitest';
import type { StoredEmbedding } from '../../db/storage';
import type { QueueItem, Tag } from '../../types/decision';
import type { LlmConfig } from '../llm';
import { processPendingAutoTags, type AutoTaggerDeps } from '../autoTagger';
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
