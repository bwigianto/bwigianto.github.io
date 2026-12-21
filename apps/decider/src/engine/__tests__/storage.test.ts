import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearPersonalWorkspace,
  exportWorkspaceJson,
  importWorkspaceJson,
  loadLlmConfig,
  loadPersonalWorkspaceData,
  resetDbConnectionForTests,
  saveCalibrationLog,
  saveLlmConfig,
  saveQueueItem,
} from '../../db/storage';
import { DEFAULT_LLM_CONFIG } from '../../intelligence/llm';
import { createDaveDemoDataset } from '../../data/demoDatasets';

describe('v3 IndexedDB storage layer', () => {
  beforeEach(async () => {
    await resetDbConnectionForTests();
    await clearPersonalWorkspace();
  });

  it('persists, loads, exports, and imports queue items and break calibrations', async () => {
    const dave = createDaveDemoDataset();
    await saveQueueItem(dave.items[0]);
    await saveCalibrationLog(dave.calibrations[0]);

    const loaded = await loadPersonalWorkspaceData();
    expect(loaded.items).toHaveLength(1);
    expect(loaded.calibrations).toHaveLength(1);

    const exported = await exportWorkspaceJson();
    await clearPersonalWorkspace();
    expect((await loadPersonalWorkspaceData()).items).toHaveLength(0);

    const restored = await importWorkspaceJson(exported);
    expect(restored.items).toHaveLength(1);
    expect(restored.items[0].title).toBe(dave.items[0].title);
    expect(restored.calibrations).toHaveLength(1);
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
});
