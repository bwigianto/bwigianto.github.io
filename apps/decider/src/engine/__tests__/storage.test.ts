import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearPersonalWorkspace,
  deleteEmbedding,
  deleteQueueItem,
  deleteTag,
  exportWorkspaceJson,
  getDb,
  importWorkspaceJson,
  loadAllEmbeddings,
  loadLlmConfig,
  loadPersonalWorkspaceData,
  loadTagProposals,
  resetDbConnectionForTests,
  saveCalibrationLog,
  saveEmbedding,
  saveLlmConfig,
  saveQueueItem,
  saveTag,
  saveTagProposals,
  saveTaxonomyVersion,
  type StoredEmbedding,
} from '../../db/storage';
import { DEFAULT_LLM_CONFIG } from '../../intelligence/llm';
import { createDaveDemoDataset } from '../../data/demoDatasets';
import { STARTER_TAGS } from '../../types/decision';

describe('v4 IndexedDB storage layer', () => {
  beforeEach(async () => {
    await resetDbConnectionForTests();
    const db = await getDb();
    await db.clear('kv');
    await clearPersonalWorkspace();
  });

  it('seeds starter tags on first load and persists tag changes and taxonomyVersion', async () => {
    const db = await getDb();
    await db.clear('tags');
    await db.delete('kv', 'taxonomyInitialized');
    await db.delete('kv', 'taxonomyVersion');

    const initial = await loadPersonalWorkspaceData();
    expect(initial.tags).toHaveLength(9);
    expect(initial.tags.map((t) => t.name)).toEqual(STARTER_TAGS.map((t) => t.name));
    expect(initial.taxonomyVersion).toBe(1);

    const customTag = {
      id: 'tag-health',
      name: 'health',
      definition: 'Medical appointments, workouts, sleep, and nutrition habits.',
      active: true,
      createdAt: '2026-12-21T00:00:00.000Z',
    };
    await saveTag(customTag);
    await saveTaxonomyVersion(2);

    const updated = await loadPersonalWorkspaceData();
    expect(updated.tags.some((t) => t.id === 'tag-health')).toBe(true);
    expect(updated.taxonomyVersion).toBe(2);

    await deleteTag('tag-health');
    const afterDelete = await loadPersonalWorkspaceData();
    expect(afterDelete.tags.some((t) => t.id === 'tag-health')).toBe(false);
  });

  it('persists, loads, exports v4 JSON without llmConfig, and imports v4 backups', async () => {
    const dave = createDaveDemoDataset();
    await saveQueueItem(dave.items[0]);
    await saveCalibrationLog(dave.calibrations[0]);

    const db = await getDb();
    await db.put('kv', { apiKey: 'secret-test-key' }, 'llmConfig');

    const exported = await exportWorkspaceJson();
    const parsedExport = JSON.parse(exported) as Record<string, unknown>;
    expect(parsedExport.version).toBe(4);
    expect(parsedExport.taxonomyVersion).toBe(1);
    expect(Array.isArray(parsedExport.tags)).toBe(true);
    expect(exported).not.toContain('secret-test-key');
    expect(exported).not.toContain('llmConfig');

    await saveEmbedding({
      itemId: dave.items[0].id,
      modelId: 'snowflake-arctic-embed-xs-q8',
      textHash: 'abcd1234',
      vector: new Float32Array([0.1, 0.2]),
      updatedAt: '2026-12-21T00:00:00.000Z',
    });
    await clearPersonalWorkspace();
    expect((await loadPersonalWorkspaceData()).items).toHaveLength(0);
    expect((await loadPersonalWorkspaceData()).tags).toHaveLength(9);
    expect(await db.get('embeddings', dave.items[0].id)).toBeUndefined();

    const restored = await importWorkspaceJson(exported);
    expect(restored.items).toHaveLength(1);
    expect(restored.items[0].title).toBe(dave.items[0].title);
    expect(restored.calibrations).toHaveLength(1);
    expect(restored.tags).toHaveLength(9);
    expect(restored.taxonomyVersion).toBe(1);
    expect(await db.get('kv', 'llmConfig')).toEqual({ apiKey: 'secret-test-key' });
  });

  it('imports legacy v3 backups, strips category, defaults tags, and preserves llmConfig', async () => {
    const db = await getDb();
    await db.put('kv', { apiKey: 'keep-my-key' }, 'llmConfig');

    const v3Backup = JSON.stringify({
      version: 3,
      exportedAt: '2026-12-01T00:00:00.000Z',
      items: [
        {
          id: 'legacy-1',
          kind: 'task',
          title: 'Legacy item',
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
          category: 'work',
          socialContext: 'solo-private',
          bandwidth: 'normal',
          internalState: 'calm',
          deadlineReality: 'real-today',
          dragCauses: [],
          closureReps: 0,
          reopenedCount: 0,
        },
      ],
      calibrations: [],
    });

    const restored = await importWorkspaceJson(v3Backup);
    expect(restored.items).toHaveLength(1);
    expect('category' in restored.items[0]).toBe(false);
    expect(restored.items[0].tags).toEqual([]);
    expect(restored.items[0].tagStatus).toBe('pending');
    expect(restored.items[0].taxonomyVersion).toBe(1);
    expect(restored.tags).toHaveLength(9);
    expect(restored.taxonomyVersion).toBe(1);
    expect(await db.get('kv', 'llmConfig')).toEqual({ apiKey: 'keep-my-key' });
  });

  it('persists llmConfig locally, excludes API key from JSON exports, and preserves it across backup imports', async () => {
    expect(await loadLlmConfig()).toEqual(DEFAULT_LLM_CONFIG);

    const secretKey = 'AIzaLocalOnlyFamilyKey';
    await saveLlmConfig({
      provider: 'gemini',
      modelId: 'gemini-2.5-flash-lite',
      apiKey: secretKey,
    });

    expect(await loadLlmConfig()).toEqual({
      provider: 'gemini',
      modelId: 'gemini-2.5-flash-lite',
      apiKey: secretKey,
    });

    const dave = createDaveDemoDataset();
    await saveQueueItem(dave.items[0]);

    const exported = await exportWorkspaceJson();
    expect(exported).not.toContain(secretKey);
    expect(exported).not.toContain('llmConfig');

    const backupWithInjectedKey = JSON.stringify({
      ...JSON.parse(exported),
      llmConfig: {
        provider: 'gemini',
        modelId: 'evil-model',
        apiKey: 'should-not-overwrite',
      },
    });

    await importWorkspaceJson(backupWithInjectedKey);
    expect(await loadLlmConfig()).toEqual({
      provider: 'gemini',
      modelId: 'gemini-2.5-flash-lite',
      apiKey: secretKey,
    });
  });

  it('saves, filters, deletes Float32Array embeddings and removes them on deleteQueueItem', async () => {
    const dave = createDaveDemoDataset();
    const itemA = dave.items[0];
    const itemB = dave.items[1];
    await saveQueueItem(itemA);
    await saveQueueItem(itemB);

    const recA: StoredEmbedding = {
      itemId: itemA.id,
      modelId: 'snowflake-arctic-embed-xs-q8',
      textHash: '1111aaaa',
      vector: new Float32Array([0.25, 0.5, 0.75]),
      updatedAt: '2026-12-21T01:00:00.000Z',
    };
    const recB: StoredEmbedding = {
      itemId: itemB.id,
      modelId: 'other-model',
      textHash: '2222bbbb',
      vector: new Float32Array([0.9, 0.1, 0.0]),
      updatedAt: '2026-12-21T01:05:00.000Z',
    };

    await saveEmbedding(recA);
    await saveEmbedding(recB);

    const all = await loadAllEmbeddings();
    expect(all).toHaveLength(2);

    const filtered = await loadAllEmbeddings('snowflake-arctic-embed-xs-q8');
    expect(filtered).toHaveLength(1);
    expect(filtered[0].itemId).toBe(itemA.id);
    expect(filtered[0].vector).toBeInstanceOf(Float32Array);
    expect(Array.from(filtered[0].vector)).toEqual([0.25, 0.5, 0.75]);

    await deleteEmbedding(itemB.id);
    expect(await loadAllEmbeddings()).toHaveLength(1);

    await deleteQueueItem(itemA.id);
    expect((await loadPersonalWorkspaceData()).items.some((i) => i.id === itemA.id)).toBe(false);
    expect(await loadAllEmbeddings()).toHaveLength(0);
  });

  it('persists, loads, and clears tagProposals on clearPersonalWorkspace', async () => {
    expect(await loadTagProposals()).toEqual([]);

    const proposals = [
      {
        id: 'prop-1',
        suggestedName: 'meal-prep',
        suggestedDefinition: 'Planning groceries, cooking batches, and tracking weekly meals.',
        clusterItemIds: ['a', 'b', 'c'],
        sampleTitles: ['Plan lunches', 'Buy groceries', 'Prep oats'],
        createdAt: '2026-12-21T02:00:00.000Z',
        status: 'pending' as const,
      },
      {
        id: 'prop-2',
        suggestedName: 'home-repair',
        suggestedDefinition: 'Fixing appliances, plumbing, and household maintenance.',
        clusterItemIds: ['d', 'e', 'f'],
        sampleTitles: ['Fix faucet', 'Patch drywall', 'Replace filter'],
        createdAt: '2026-12-21T01:00:00.000Z',
        status: 'dismissed' as const,
      },
    ];

    await saveTagProposals(proposals);
    expect(await loadTagProposals()).toEqual(proposals);

    await clearPersonalWorkspace();
    expect(await loadTagProposals()).toEqual([]);
  });

  it('clears stale embeddings and tagProposals on importWorkspaceJson', async () => {
    const dave = createDaveDemoDataset();
    await saveQueueItem(dave.items[0]);
    await saveEmbedding({
      itemId: dave.items[0].id,
      modelId: 'snowflake-arctic-embed-xs-q8',
      textHash: 'stale-hash',
      vector: new Float32Array([0.1, 0.2, 0.3]),
      updatedAt: '2026-12-21T00:00:00.000Z',
    });
    await saveTagProposals([
      {
        id: 'prop-stale',
        suggestedName: 'stale-topic',
        suggestedDefinition: 'Should be cleared on import.',
        clusterItemIds: [dave.items[0].id],
        sampleTitles: [dave.items[0].title],
        createdAt: '2026-12-21T00:00:00.000Z',
        status: 'pending',
      },
    ]);

    const backup = await exportWorkspaceJson();
    await importWorkspaceJson(backup);

    expect(await loadAllEmbeddings()).toEqual([]);
    expect(await loadTagProposals()).toEqual([]);
  });
});
