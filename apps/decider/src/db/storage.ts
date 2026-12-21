import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { DEFAULT_LLM_CONFIG, type LlmConfig } from '../intelligence/llm';
import {
  DEFAULT_TIMER_SETTINGS,
  type BreakCalibrationLog,
  type QueueItem,
  type TimerSettings,
  type WorkspaceDataBundle,
} from '../types/decision';

const DB_NAME = 'decider-pomodoro-v3';
const DB_VERSION = 1;

interface DeciderV3Schema extends DBSchema {
  items: {
    key: string;
    value: QueueItem;
  };
  calibrations: {
    key: string;
    value: BreakCalibrationLog;
  };
  kv: {
    key: string;
    value: unknown;
  };
}

let dbPromise: Promise<IDBPDatabase<DeciderV3Schema>> | null = null;

export function getDb(): Promise<IDBPDatabase<DeciderV3Schema>> {
  if (!dbPromise) {
    dbPromise = openDB<DeciderV3Schema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('items')) {
          db.createObjectStore('items', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('calibrations')) {
          db.createObjectStore('calibrations', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('kv')) {
          db.createObjectStore('kv');
        }
      },
    });
  }
  return dbPromise;
}

export async function resetDbConnectionForTests(): Promise<void> {
  if (dbPromise) {
    const db = await dbPromise;
    db.close();
    dbPromise = null;
  }
}

export async function loadPersonalWorkspaceData(): Promise<WorkspaceDataBundle> {
  const db = await getDb();
  const [items, calibrations, timerSettingsRaw] = await Promise.all([
    db.getAll('items'),
    db.getAll('calibrations'),
    db.get('kv', 'timerSettings'),
  ]);

  return {
    items: items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    calibrations: calibrations.sort((a, b) => b.timestamp.localeCompare(a.timestamp)),
    timerSettings: {
      ...DEFAULT_TIMER_SETTINGS,
      ...((timerSettingsRaw as Partial<TimerSettings> | undefined) ?? {}),
    },
  };
}

export async function saveQueueItem(item: QueueItem): Promise<void> {
  const db = await getDb();
  await db.put('items', item);
}

export async function deleteQueueItem(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('items', id);
}

export async function saveCalibrationLog(log: BreakCalibrationLog): Promise<void> {
  const db = await getDb();
  await db.put('calibrations', log);
}

export async function saveTimerSettings(settings: TimerSettings): Promise<void> {
  const db = await getDb();
  await db.put('kv', settings, 'timerSettings');
}

export async function loadThemePreference(): Promise<'dark' | 'light'> {
  const db = await getDb();
  const saved = await db.get('kv', 'theme');
  return saved === 'light' ? 'light' : 'dark';
}

export async function saveThemePreference(theme: 'dark' | 'light'): Promise<void> {
  const db = await getDb();
  await db.put('kv', theme, 'theme');
}

export async function exportWorkspaceJson(): Promise<string> {
  const data = await loadPersonalWorkspaceData();
  return JSON.stringify(
    {
      version: 3,
      exportedAt: new Date().toISOString(),
      ...data,
    },
    null,
    2,
  );
}

export async function importWorkspaceJson(jsonString: string): Promise<WorkspaceDataBundle> {
  const parsed = JSON.parse(jsonString) as Partial<WorkspaceDataBundle>;
  if (!Array.isArray(parsed.items)) {
    throw new Error('Invalid v3 backup file: missing "items" array.');
  }

  const db = await getDb();
  const tx = db.transaction(['items', 'calibrations', 'kv'], 'readwrite');
  await tx.objectStore('items').clear();
  await tx.objectStore('calibrations').clear();

  for (const item of parsed.items) {
    await tx.objectStore('items').put(item);
  }
  if (Array.isArray(parsed.calibrations)) {
    for (const cal of parsed.calibrations) {
      await tx.objectStore('calibrations').put(cal);
    }
  }
  if (parsed.timerSettings) {
    await tx.objectStore('kv').put(parsed.timerSettings, 'timerSettings');
  }
  await tx.done;

  return loadPersonalWorkspaceData();
}

export async function clearPersonalWorkspace(): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['items', 'calibrations'], 'readwrite');
  await tx.objectStore('items').clear();
  await tx.objectStore('calibrations').clear();
  await tx.done;
}

export async function loadLlmConfig(): Promise<LlmConfig> {
  const db = await getDb();
  const saved = (await db.get('kv', 'llmConfig')) as Partial<LlmConfig> | undefined;
  return {
    provider: 'gemini',
    modelId:
      typeof saved?.modelId === 'string' && saved.modelId.trim()
        ? saved.modelId.trim()
        : DEFAULT_LLM_CONFIG.modelId,
    apiKey: typeof saved?.apiKey === 'string' ? saved.apiKey : DEFAULT_LLM_CONFIG.apiKey,
  };
}

export async function saveLlmConfig(config: LlmConfig): Promise<void> {
  const db = await getDb();
  await db.put(
    'kv',
    {
      provider: 'gemini',
      modelId: config.modelId.trim() || DEFAULT_LLM_CONFIG.modelId,
      apiKey: config.apiKey.trim(),
    },
    'llmConfig',
  );
}
