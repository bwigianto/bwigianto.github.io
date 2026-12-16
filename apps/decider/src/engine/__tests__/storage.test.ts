import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearPersonalWorkspace,
  exportWorkspaceJson,
  importWorkspaceJson,
  loadPersonalWorkspaceData,
  resetDbConnectionForTests,
  saveCalibrationLog,
  saveQueueItem,
} from '../../db/storage';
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
});
