import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { DEFAULT_LLM_CONFIG, type LlmConfig } from '../intelligence/llm';
import {
  DEFAULT_TIMER_SETTINGS,
  STARTER_TAGS,
  type BreakCalibrationLog,
  type QueueItem,
  type Tag,
  type TagProposal,
  type TimerSettings,
  type WorkspaceDataBundle,
} from '../types/decision';

const DB_NAME = 'decider-pomodoro-v4';
const DB_VERSION = 1;

export interface StoredEmbedding {
  itemId: string;
  modelId: string;
  textHash: string;
  vector: Float32Array;
  updatedAt: string;
}

interface DeciderV4Schema extends DBSchema {
  items: {
    key: string;
    value: QueueItem;
  };
  calibrations: {
    key: string;
    value: BreakCalibrationLog;
  };
  tags: {
    key: string;
    value: Tag;
  };
  embeddings: {
    key: string;
    value: StoredEmbedding;
  };
  kv: {
    key: string;
    value: unknown;
  };
}

let dbPromise: Promise<IDBPDatabase<DeciderV4Schema>> | null = null;

function sortTags(tags: Tag[]): Tag[] {
  return [...tags].sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name),
  );
}

function normalizeImportedItem(raw: unknown): QueueItem {
  const { category: _legacyCategory, ...rest } = (raw ?? {}) as Partial<QueueItem> & {
    category?: unknown;
  };
  return {
    ...(rest as QueueItem),
    tags: Array.isArray(rest.tags) ? rest.tags : [],
    tagStatus: rest.tagStatus ?? 'pending',
    taxonomyVersion: typeof rest.taxonomyVersion === 'number' ? rest.taxonomyVersion : 1,
  };
}

export function getDb(): Promise<IDBPDatabase<DeciderV4Schema>> {
  if (!dbPromise) {
    dbPromise = openDB<DeciderV4Schema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('items')) {
          db.createObjectStore('items', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('calibrations')) {
          db.createObjectStore('calibrations', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('tags')) {
          db.createObjectStore('tags', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('embeddings')) {
          db.createObjectStore('embeddings', { keyPath: 'itemId' });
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
  const [items, calibrations, existingTags, taxonomyInitialized, taxonomyVersionRaw, timerSettingsRaw] =
    await Promise.all([
      db.getAll('items'),
      db.getAll('calibrations'),
      db.getAll('tags'),
      db.get('kv', 'taxonomyInitialized'),
      db.get('kv', 'taxonomyVersion'),
      db.get('kv', 'timerSettings'),
    ]);

  let tags = existingTags;
  let taxonomyVersion =
    typeof taxonomyVersionRaw === 'number' && taxonomyVersionRaw >= 1 ? taxonomyVersionRaw : 1;

  if (tags.length === 0 && !taxonomyInitialized) {
    const seeded = STARTER_TAGS.map((tag) => ({ ...tag }));
    const tx = db.transaction(['tags', 'kv'], 'readwrite');
    for (const tag of seeded) {
      await tx.objectStore('tags').put(tag);
    }
    await tx.objectStore('kv').put(true, 'taxonomyInitialized');
    await tx.objectStore('kv').put(1, 'taxonomyVersion');
    await tx.done;
    tags = seeded;
    taxonomyVersion = 1;
  }

  return {
    items: items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    calibrations: calibrations.sort((a, b) => b.timestamp.localeCompare(a.timestamp)),
    tags: sortTags(tags),
    taxonomyVersion,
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
  const tx = db.transaction(['items', 'embeddings'], 'readwrite');
  await tx.objectStore('items').delete(id);
  await tx.objectStore('embeddings').delete(id);
  await tx.done;
}

export async function loadAllEmbeddings(modelId?: string): Promise<StoredEmbedding[]> {
  const db = await getDb();
  const records = await db.getAll('embeddings');
  return modelId ? records.filter((rec) => rec.modelId === modelId) : records;
}

export async function saveEmbedding(rec: StoredEmbedding): Promise<void> {
  const db = await getDb();
  await db.put('embeddings', rec);
}

export async function deleteEmbedding(itemId: string): Promise<void> {
  const db = await getDb();
  await db.delete('embeddings', itemId);
}

export async function saveTag(tag: Tag): Promise<void> {
  const db = await getDb();
  await db.put('tags', tag);
}

export async function deleteTag(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('tags', id);
}

export async function saveTaxonomyVersion(v: number): Promise<void> {
  const db = await getDb();
  await db.put('kv', v, 'taxonomyVersion');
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
  const { items, calibrations, tags, taxonomyVersion, timerSettings } =
    await loadPersonalWorkspaceData();
  return JSON.stringify(
    {
      version: 4,
      exportedAt: new Date().toISOString(),
      items,
      calibrations,
      tags,
      taxonomyVersion,
      timerSettings,
    },
    null,
    2,
  );
}

export async function importWorkspaceJson(jsonString: string): Promise<WorkspaceDataBundle> {
  const parsed = JSON.parse(jsonString) as Partial<WorkspaceDataBundle> & { version?: number };
  if (!Array.isArray(parsed.items)) {
    throw new Error('Invalid backup file: missing "items" array.');
  }
  if (parsed.version !== undefined && parsed.version !== 3 && parsed.version !== 4) {
    throw new Error('Unsupported backup version. Expected v3 or v4.');
  }

  const tagsToImport =
    Array.isArray(parsed.tags) && parsed.tags.length > 0
      ? parsed.tags
      : STARTER_TAGS.map((tag) => ({ ...tag }));
  const taxonomyVersion =
    typeof parsed.taxonomyVersion === 'number' && parsed.taxonomyVersion >= 1
      ? parsed.taxonomyVersion
      : 1;

  const db = await getDb();
  const tx = db.transaction(['items', 'calibrations', 'embeddings', 'tags', 'kv'], 'readwrite');
  await tx.objectStore('items').clear();
  await tx.objectStore('calibrations').clear();
  await tx.objectStore('embeddings').clear();
  await tx.objectStore('tags').clear();

  for (const item of parsed.items) {
    await tx.objectStore('items').put(normalizeImportedItem(item));
  }
  if (Array.isArray(parsed.calibrations)) {
    for (const cal of parsed.calibrations) {
      await tx.objectStore('calibrations').put(cal);
    }
  }
  for (const tag of tagsToImport) {
    await tx.objectStore('tags').put(tag);
  }
  await tx.objectStore('kv').put(true, 'taxonomyInitialized');
  await tx.objectStore('kv').put(taxonomyVersion, 'taxonomyVersion');
  await tx.objectStore('kv').delete('tagProposals');
  if (parsed.timerSettings) {
    await tx.objectStore('kv').put(parsed.timerSettings, 'timerSettings');
  }
  await tx.done;

  return loadPersonalWorkspaceData();
}

export async function clearPersonalWorkspace(): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['items', 'calibrations', 'embeddings', 'tags', 'kv'], 'readwrite');
  await tx.objectStore('items').clear();
  await tx.objectStore('calibrations').clear();
  await tx.objectStore('embeddings').clear();
  await tx.objectStore('tags').clear();
  for (const tag of STARTER_TAGS) {
    await tx.objectStore('tags').put({ ...tag });
  }
  await tx.objectStore('kv').put(true, 'taxonomyInitialized');
  await tx.objectStore('kv').put(1, 'taxonomyVersion');
  await tx.objectStore('kv').delete('tagProposals');
  await tx.done;
}

export async function loadTagProposals(): Promise<TagProposal[]> {
  const db = await getDb();
  const saved = await db.get('kv', 'tagProposals');
  return Array.isArray(saved) ? (saved as TagProposal[]) : [];
}

export async function saveTagProposals(proposals: TagProposal[]): Promise<void> {
  const db = await getDb();
  await db.put('kv', proposals, 'tagProposals');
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
