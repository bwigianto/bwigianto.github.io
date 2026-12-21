import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  clearPersonalWorkspace,
  deleteQueueItem,
  exportWorkspaceJson,
  importWorkspaceJson,
  loadAllEmbeddings,
  loadLlmConfig,
  loadPersonalWorkspaceData,
  loadTagProposals,
  loadThemePreference,
  saveCalibrationLog,
  saveEmbedding,
  saveLlmConfig,
  saveQueueItem,
  saveTag,
  saveTagProposals,
  saveTaxonomyVersion,
  saveThemePreference,
  saveTimerSettings,
} from '../db/storage';
import {
  approveTagProposalAndBackfill,
  discoverTagProposals,
  processPendingAutoTags,
} from '../intelligence/autoTagger';
import { embedderClient, type EmbedderStatus } from '../intelligence/embedderClient';
import { DEFAULT_LLM_CONFIG, geminiProvider, type LlmConfig } from '../intelligence/llm';
import {
  EMBEDDING_MODEL_ID,
  formatItemForIntelligence,
  hashText,
} from '../intelligence/vectors';
import { createDaveDemoDataset, createMayaDemoDataset } from '../data/demoDatasets';
import { computeCheckInDueDate, getTimeOfDayBucket } from '../engine/focusEngine';
import {
  DEFAULT_TIMER_SETTINGS,
  STARTER_TAGS,
  normalizeTagSlug,
  type ActiveTab,
  type BreakCalibrationLog,
  type OutcomeReview,
  type QueueItem,
  type Tag,
  type TagProposal,
  type TaskFinishQuality,
  type TimerSettings,
  type WorkspaceDataBundle,
  type WorkspaceId,
} from '../types/decision';

interface DecisionContextValue {
  workspaceId: WorkspaceId;
  setWorkspaceId: (id: WorkspaceId) => void;
  resetCurrentDemo: () => void;
  isLoading: boolean;

  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;

  items: QueueItem[];
  calibrations: BreakCalibrationLog[];
  tags: Tag[];
  taxonomyVersion: number;
  tagProposals: TagProposal[];
  pendingTagProposals: TagProposal[];
  isCheckingProposals: boolean;
  timerSettings: TimerSettings;
  llmConfig: LlmConfig;
  hasLlmKey: boolean;
  activeTaggingItemIds: string[];
  embedderStatus: EmbedderStatus;
  theme: 'dark' | 'light';
  toggleTheme: () => void;

  selectedItemId: string | null;
  setSelectedItemId: (id: string | null) => void;

  checkInTargetId: string | null;
  setCheckInTargetId: (id: string | null) => void;

  completionTargetId: string | null;
  setCompletionTargetId: (id: string | null) => void;

  upsertItem: (item: QueueItem) => Promise<void>;
  removeItem: (id: string) => Promise<void>;
  upsertTag: (input: {
    id?: string;
    name: string;
    definition: string;
    active?: boolean;
  }) => Promise<Tag>;
  toggleTagActive: (tagId: string) => Promise<void>;
  assignUserTag: (itemId: string, tagId: string) => Promise<void>;
  removeTagFromItem: (itemId: string, tagId: string) => Promise<void>;
  recordTimerWork: (
    itemId: string,
    elapsedMinutes: number,
    completedPomoIncrement: number,
    wasOvertime?: boolean,
  ) => Promise<void>;
  spinOffBlockingDecision: (
    parentTaskId: string,
    decisionTitle: string,
    optionsLabels: string[],
  ) => Promise<QueueItem>;
  logBreakCalibration: (
    log: BreakCalibrationLog,
    options?: { revisedAdditionalPomos?: number; newUnplannedItem?: QueueItem },
  ) => Promise<void>;
  completeTaskWithPulse: (
    id: string,
    finishQuality: TaskFinishQuality,
    note?: string,
  ) => Promise<void>;
  sealDecisionWithSnapshot: (
    id: string,
    payload: {
      chosenOptionLabel: string;
      acceptedTradeoff?: string;
      predictedConfidence: number;
      predictedAnxietyOrUrgency: number;
    },
  ) => Promise<void>;
  parkItem: (
    id: string,
    parkedReason: string,
    unparkLabel: string,
    holdingReplyScript?: string,
  ) => Promise<void>;
  unparkItemToQueue: (id: string) => Promise<void>;
  recordClosureRep: (id: string) => Promise<void>;
  reopenCompletedItem: (id: string, newFactReason: string) => Promise<void>;
  submitOutcomeReview: (id: string, review: OutcomeReview) => Promise<void>;
  updateTimerSettings: (settings: TimerSettings) => Promise<void>;
  updateLlmConfig: (config: LlmConfig) => Promise<void>;
  discoverNewTagsNow: () => Promise<{ createdCount: number; message: string }>;
  approveTagProposal: (
    proposalId: string,
    name: string,
    definition: string,
  ) => Promise<{ matchedCount: number; message: string }>;
  dismissTagProposal: (proposalId: string) => Promise<void>;

  exportJson: () => Promise<string>;
  importJson: (jsonString: string) => Promise<void>;
  resetPersonalData: () => Promise<void>;
}

const DecisionContext = createContext<DecisionContextValue | null>(null);

export function DecisionProvider({ children }: { children: ReactNode }) {
  const [workspaceId, setWorkspaceIdState] = useState<WorkspaceId>('personal');
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<ActiveTab>('focus');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [checkInTargetId, setCheckInTargetId] = useState<string | null>(null);
  const [completionTargetId, setCompletionTargetId] = useState<string | null>(null);

  const [personalData, setPersonalData] = useState<WorkspaceDataBundle>({
    items: [],
    calibrations: [],
    tags: STARTER_TAGS.map((tag) => ({ ...tag })),
    taxonomyVersion: 1,
    timerSettings: { ...DEFAULT_TIMER_SETTINGS },
  });
  const [daveData, setDaveData] = useState<WorkspaceDataBundle>(() => createDaveDemoDataset());
  const [mayaData, setMayaData] = useState<WorkspaceDataBundle>(() => createMayaDemoDataset());

  const [workerEmbedderStatus, setWorkerEmbedderStatus] = useState<EmbedderStatus>(() =>
    embedderClient.getStatus(),
  );
  const [embedCounts, setEmbedCounts] = useState<{ embeddedCount: number; totalCount: number }>({
    embeddedCount: 0,
    totalCount: 0,
  });
  const [llmConfig, setLlmConfig] = useState<LlmConfig>({ ...DEFAULT_LLM_CONFIG });
  const [tagProposals, setTagProposals] = useState<TagProposal[]>([]);
  const [isCheckingProposals, setIsCheckingProposals] = useState(false);
  const [activeTaggingItemIds, setActiveTaggingItemIds] = useState<string[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  const [autoTagTick, setAutoTagTick] = useState(0);

  const mountedRef = useRef(true);
  const autoTagRunningRef = useRef(false);
  const autoTagRerunRequestedRef = useRef(false);
  const autoTagRunKeysRef = useRef<Set<string>>(new Set());
  const autoTagRunConfigKeyRef = useRef('');
  const proposalDiscoveryRunningRef = useRef(false);
  const proposalMutationQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const lastAutoDiscoverySignatureRef = useRef<string>('');
  const [embedRefreshTick, setEmbedRefreshTick] = useState(0);

  const personalItemsRef = useRef<QueueItem[]>(personalData.items);
  personalItemsRef.current = personalData.items;
  const daveItemsRef = useRef<QueueItem[]>(daveData.items);
  daveItemsRef.current = daveData.items;
  const mayaItemsRef = useRef<QueueItem[]>(mayaData.items);
  mayaItemsRef.current = mayaData.items;
  const personalTagsRef = useRef<Tag[]>(personalData.tags);
  personalTagsRef.current = personalData.tags;
  const personalTaxonomyVersionRef = useRef<number>(personalData.taxonomyVersion);
  personalTaxonomyVersionRef.current = personalData.taxonomyVersion;
  const tagProposalsRef = useRef<TagProposal[]>(tagProposals);
  tagProposalsRef.current = tagProposals;
  const llmConfigRef = useRef<LlmConfig>(llmConfig);
  llmConfigRef.current = llmConfig;
  const isOnlineRef = useRef<boolean>(isOnline);
  isOnlineRef.current = isOnline;

  const hasLlmKey = Boolean(llmConfig.apiKey.trim());

  const getItemsRefForWorkspace = useCallback((ws: WorkspaceId) => {
    if (ws === 'personal') return personalItemsRef;
    if (ws === 'demo-dave') return daveItemsRef;
    return mayaItemsRef;
  }, []);

  const personalEmbeddingSignature = useMemo(
    () =>
      personalData.items
        .map((item) => `${item.id}:${hashText(formatItemForIntelligence(item))}`)
        .sort()
        .join('|'),
    [personalData.items],
  );

  const personalPendingSignature = useMemo(
    () =>
      personalData.items
        .filter((item) => item.tagStatus === 'pending')
        .map((item) => `${item.id}:${hashText(formatItemForIntelligence(item))}`)
        .sort()
        .join('|'),
    [personalData.items],
  );

  const hasActivePersonalTags = useMemo(
    () => personalData.tags.some((tag) => tag.active),
    [personalData.tags],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => {
      setIsOnline(true);
      setAutoTagTick((n) => n + 1);
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    return embedderClient.subscribeStatus(setWorkerEmbedderStatus);
  }, []);

  useEffect(() => {
    if (isLoading || workspaceId !== 'personal') {
      return;
    }

    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | undefined;

    const scheduleBackgroundEmbedding = async () => {
      const itemsSnapshot = personalItemsRef.current;
      let existingRecords = [] as Awaited<ReturnType<typeof loadAllEmbeddings>>;
      try {
        existingRecords = await loadAllEmbeddings(EMBEDDING_MODEL_ID);
      } catch {
        return;
      }
      if (cancelled) return;

      const existingById = new Map(existingRecords.map((rec) => [rec.itemId, rec]));
      let upToDateCount = 0;
      const pending: Array<{ itemId: string; text: string; textHash: string }> = [];

      for (const item of itemsSnapshot) {
        const text = formatItemForIntelligence(item);
        const textHash = hashText(text);
        const existing = existingById.get(item.id);
        if (existing && existing.textHash === textHash && existing.vector.length > 0) {
          upToDateCount += 1;
        } else {
          pending.push({ itemId: item.id, text, textHash });
        }
      }

      setEmbedCounts({ embeddedCount: upToDateCount, totalCount: itemsSnapshot.length });

      if (pending.length === 0 || embedderClient.getStatus().state === 'unavailable') {
        return;
      }

      timerId = setTimeout(() => {
        void (async () => {
          let embeddedSoFar = upToDateCount;
          for (const entry of pending) {
            if (cancelled) return;
            try {
              const vector = await embedderClient.embedPassage(entry.text);
              if (cancelled) return;
              await saveEmbedding({
                itemId: entry.itemId,
                modelId: EMBEDDING_MODEL_ID,
                textHash: entry.textHash,
                vector,
                updatedAt: new Date().toISOString(),
              });
              embeddedSoFar += 1;
              if (!cancelled) {
                setEmbedCounts({
                  embeddedCount: embeddedSoFar,
                  totalCount: itemsSnapshot.length,
                });
              }
            } catch {
              // Degrade quietly when worker is unavailable or offline.
              return;
            }
          }
        })();
      }, 1500);
    };

    void scheduleBackgroundEmbedding();

    return () => {
      cancelled = true;
      if (timerId !== undefined) {
        clearTimeout(timerId);
      }
    };
  }, [isLoading, workspaceId, personalEmbeddingSignature, embedRefreshTick]);

  const embedderStatus = useMemo<EmbedderStatus>(
    () => ({
      ...workerEmbedderStatus,
      embeddedCount: embedCounts.embeddedCount,
      totalCount: embedCounts.totalCount,
    }),
    [workerEmbedderStatus, embedCounts],
  );

  useEffect(() => {
    if (typeof navigator !== 'undefined') {
      navigator.storage?.persist?.().catch(() => {});
    }
  }, []);

  const persistTagProposals = useCallback(async (next: TagProposal[]) => {
    tagProposalsRef.current = next;
    if (mountedRef.current) {
      setTagProposals(next);
    }
    await saveTagProposals(next);
  }, []);

  const runProposalDiscovery = useCallback(
    async (manualTrigger: boolean): Promise<{ createdCount: number; message: string }> => {
      if (proposalDiscoveryRunningRef.current) {
        return {
          createdCount: 0,
          message: 'Already checking for new tag proposals…',
        };
      }

      proposalDiscoveryRunningRef.current = true;
      if (mountedRef.current) {
        setIsCheckingProposals(true);
      }

      try {
        const result = await discoverTagProposals({
          items: personalItemsRef.current,
          tags: personalTagsRef.current,
          existingProposals: tagProposalsRef.current,
          llmConfig: llmConfigRef.current,
          embedder: embedderClient,
          llmProvider: geminiProvider,
          loadEmbeddings: loadAllEmbeddings,
          saveEmbedding,
          saveProposals: persistTagProposals,
          isOnline:
            typeof navigator === 'undefined'
              ? isOnlineRef.current
              : navigator.onLine && isOnlineRef.current,
          manualTrigger,
        });

        return {
          createdCount: result.createdProposals.length,
          message: result.message,
        };
      } finally {
        proposalDiscoveryRunningRef.current = false;
        if (mountedRef.current) {
          setIsCheckingProposals(false);
        }
      }
    },
    [persistTagProposals],
  );

  const runProposalMutation = useCallback(<T,>(operation: () => Promise<T>): Promise<T> => {
    const result = proposalMutationQueueRef.current.then(operation, operation);
    proposalMutationQueueRef.current = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }, []);

  useEffect(() => {
    if (isLoading || workspaceId !== 'personal') return;
    if (!isOnline || !llmConfig.apiKey.trim()) return;
    if (!hasActivePersonalTags || !personalPendingSignature) return;

    const pendingKeys = personalPendingSignature.split('|');
    const currentConfigKey = `${llmConfig.modelId.trim()}::${llmConfig.apiKey.trim()}`;
    if (autoTagRunningRef.current) {
      const hasNewPendingWork = pendingKeys.some(
        (key) => !autoTagRunKeysRef.current.has(key),
      );
      if (hasNewPendingWork || currentConfigKey !== autoTagRunConfigKeyRef.current) {
        autoTagRerunRequestedRef.current = true;
      }
      return;
    }

    autoTagRunningRef.current = true;
    autoTagRerunRequestedRef.current = false;
    autoTagRunKeysRef.current = new Set(pendingKeys);
    autoTagRunConfigKeyRef.current = currentConfigKey;

    void (async () => {
      try {
        await processPendingAutoTags({
          items: personalItemsRef.current,
          tags: personalTagsRef.current,
          taxonomyVersion: personalTaxonomyVersionRef.current,
          llmConfig: llmConfigRef.current,
          embedder: embedderClient,
          llmProvider: geminiProvider,
          loadEmbeddings: loadAllEmbeddings,
          saveEmbedding,
          isOnline:
            typeof navigator === 'undefined'
              ? isOnlineRef.current
              : navigator.onLine && isOnlineRef.current,
          onItemStart: (itemId) => {
            if (mountedRef.current) {
              setActiveTaggingItemIds([itemId]);
            }
          },
          onItemTagged: async (updated) => {
            const latest = personalItemsRef.current.find((i) => i.id === updated.id);
            if (!latest) return;

            const latestUserAssignments = latest.tags.filter((t) => t.source === 'user');
            const latestUserTagIds = new Set(latestUserAssignments.map((t) => t.tagId));
            const mergedTags = [
              ...latestUserAssignments,
              ...updated.tags.filter(
                (t) => t.source === 'ai' && !latestUserTagIds.has(t.tagId),
              ),
            ];
            const mergedItem: QueueItem = {
              ...latest,
              tags: mergedTags,
              tagStatus:
                formatItemForIntelligence(latest) !== formatItemForIntelligence(updated)
                  ? 'pending'
                  : updated.tagStatus,
              taxonomyVersion: updated.taxonomyVersion,
              updatedAt: updated.updatedAt,
            };

            personalItemsRef.current = personalItemsRef.current.map((i) =>
              i.id === mergedItem.id ? mergedItem : i,
            );
            if (mountedRef.current) {
              setPersonalData((prev) => ({
                ...prev,
                items: prev.items.map((i) => (i.id === mergedItem.id ? mergedItem : i)),
              }));
            }
            await saveQueueItem(mergedItem);
          },
        });
      } finally {
        autoTagRunningRef.current = false;
        autoTagRunKeysRef.current = new Set();
        autoTagRunConfigKeyRef.current = '';
        if (mountedRef.current) {
          setActiveTaggingItemIds([]);
          if (autoTagRerunRequestedRef.current) {
            autoTagRerunRequestedRef.current = false;
            setAutoTagTick((n) => n + 1);
          }
        }
        const needsReviewIds = personalItemsRef.current
          .filter((i) => i.tagStatus === 'needs-review')
          .map((i) => i.id)
          .sort();
        const currentNeedsReviewSignature = needsReviewIds.join('|');
        const onlineNow =
          typeof navigator === 'undefined'
            ? isOnlineRef.current
            : navigator.onLine && isOnlineRef.current;
        if (
          needsReviewIds.length >= 6 &&
          currentNeedsReviewSignature !== lastAutoDiscoverySignatureRef.current &&
          !proposalDiscoveryRunningRef.current &&
          onlineNow &&
          llmConfigRef.current.apiKey.trim()
        ) {
          lastAutoDiscoverySignatureRef.current = currentNeedsReviewSignature;
          void runProposalDiscovery(false);
        }
      }
    })();
  }, [
    isLoading,
    workspaceId,
    isOnline,
    llmConfig,
    hasActivePersonalTags,
    personalPendingSignature,
    autoTagTick,
    runProposalDiscovery,
  ]);

  useEffect(() => {
    let active = true;
    Promise.all([
      loadPersonalWorkspaceData(),
      loadThemePreference(),
      loadLlmConfig(),
      loadTagProposals(),
    ])
      .then(([bundle, savedTheme, savedLlmConfig, savedProposals]) => {
        if (!active) return;
        personalItemsRef.current = bundle.items;
        personalTagsRef.current = bundle.tags;
        personalTaxonomyVersionRef.current = bundle.taxonomyVersion;
        tagProposalsRef.current = savedProposals;
        setPersonalData(bundle);
        setTheme(savedTheme);
        setLlmConfig(savedLlmConfig);
        setTagProposals(savedProposals);
        setIsLoading(false);
      })
      .catch(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      void saveThemePreference(next);
      return next;
    });
  }, []);

  const currentBundle =
    workspaceId === 'personal'
      ? personalData
      : workspaceId === 'demo-dave'
        ? daveData
        : mayaData;

  const updateCurrentBundle = useCallback(
    (updater: (prev: WorkspaceDataBundle) => WorkspaceDataBundle) => {
      if (workspaceId === 'personal') setPersonalData(updater);
      else if (workspaceId === 'demo-dave') setDaveData(updater);
      else setMayaData(updater);
    },
    [workspaceId],
  );

  const setWorkspaceId = useCallback((id: WorkspaceId) => {
    setWorkspaceIdState(id);
    setSelectedItemId(null);
    setCheckInTargetId(null);
    setCompletionTargetId(null);
  }, []);

  const resetCurrentDemo = useCallback(() => {
    if (workspaceId === 'demo-dave') {
      const next = createDaveDemoDataset();
      daveItemsRef.current = next.items;
      setDaveData(next);
    } else if (workspaceId === 'demo-maya') {
      const next = createMayaDemoDataset();
      mayaItemsRef.current = next.items;
      setMayaData(next);
    }
    setSelectedItemId(null);
  }, [workspaceId]);

  const upsertItem = useCallback(
    async (item: QueueItem) => {
      const itemsRef = getItemsRefForWorkspace(workspaceId);
      const existing = itemsRef.current.find((i) => i.id === item.id);
      const shouldResetTagStatus =
        existing !== undefined &&
        formatItemForIntelligence(existing) !== formatItemForIntelligence(item);
      const updated: QueueItem = {
        ...item,
        tagStatus: shouldResetTagStatus ? 'pending' : item.tagStatus,
        updatedAt: new Date().toISOString(),
      };
      itemsRef.current = existing
        ? itemsRef.current.map((i) => (i.id === updated.id ? updated : i))
        : [updated, ...itemsRef.current];
      updateCurrentBundle((prev) => {
        const existsInPrev = prev.items.some((i) => i.id === updated.id);
        return {
          ...prev,
          items: existsInPrev
            ? prev.items.map((i) => (i.id === updated.id ? updated : i))
            : [updated, ...prev.items],
        };
      });
      if (workspaceId === 'personal') await saveQueueItem(updated);
    },
    [getItemsRefForWorkspace, updateCurrentBundle, workspaceId],
  );

  const removeItem = useCallback(
    async (id: string) => {
      const itemsRef = getItemsRefForWorkspace(workspaceId);
      itemsRef.current = itemsRef.current.filter((i) => i.id !== id);
      updateCurrentBundle((prev) => ({
        ...prev,
        items: prev.items.filter((i) => i.id !== id),
      }));
      if (selectedItemId === id) setSelectedItemId(null);
      if (workspaceId === 'personal') await deleteQueueItem(id);
    },
    [getItemsRefForWorkspace, selectedItemId, updateCurrentBundle, workspaceId],
  );

  const upsertTag = useCallback(
    async (input: { id?: string; name: string; definition: string; active?: boolean }) => {
      const slug = normalizeTagSlug(input.name);
      const definition = input.definition.trim();
      if (!slug) {
        throw new Error('Tag name must contain at least one letter or number.');
      }
      if (!definition) {
        throw new Error('Tag definition cannot be empty.');
      }

      const currentTags =
        workspaceId === 'personal' ? personalTagsRef.current : currentBundle.tags;
      const currentVersion =
        workspaceId === 'personal'
          ? personalTaxonomyVersionRef.current
          : currentBundle.taxonomyVersion;

      const existingById = input.id
        ? currentTags.find((t) => t.id === input.id)
        : undefined;
      const duplicate = currentTags.find(
        (t) => t.name === slug && t.id !== existingById?.id,
      );
      if (duplicate) {
        throw new Error(`Tag "${slug}" already exists.`);
      }

      const defaultId = `tag-${slug}`;
      const id =
        existingById?.id ??
        (currentTags.some((t) => t.id === defaultId)
          ? `${defaultId}-${Date.now()}`
          : defaultId);

      const nextTag: Tag = {
        id,
        name: slug,
        definition,
        active: input.active ?? existingById?.active ?? true,
        createdAt: existingById?.createdAt ?? new Date().toISOString(),
      };
      const exists = currentTags.some((t) => t.id === nextTag.id);
      const nextTags = exists
        ? currentTags.map((t) => (t.id === nextTag.id ? nextTag : t))
        : [...currentTags, nextTag];
      const nextVersion = currentVersion + 1;

      if (workspaceId === 'personal') {
        personalTagsRef.current = nextTags;
        personalTaxonomyVersionRef.current = nextVersion;
      }

      updateCurrentBundle((prev) => ({
        ...prev,
        tags: nextTags,
        taxonomyVersion: nextVersion,
      }));

      if (workspaceId === 'personal') {
        await saveTag(nextTag);
        await saveTaxonomyVersion(nextVersion);
      }

      return nextTag;
    },
    [currentBundle.tags, currentBundle.taxonomyVersion, updateCurrentBundle, workspaceId],
  );

  const toggleTagActive = useCallback(
    async (tagId: string) => {
      const currentTags =
        workspaceId === 'personal' ? personalTagsRef.current : currentBundle.tags;
      const currentVersion =
        workspaceId === 'personal'
          ? personalTaxonomyVersionRef.current
          : currentBundle.taxonomyVersion;
      const target = currentTags.find((t) => t.id === tagId);
      if (!target) return;
      const nextTag: Tag = { ...target, active: !target.active };
      const nextTags = currentTags.map((t) => (t.id === tagId ? nextTag : t));
      const nextVersion = currentVersion + 1;

      if (workspaceId === 'personal') {
        personalTagsRef.current = nextTags;
        personalTaxonomyVersionRef.current = nextVersion;
      }

      updateCurrentBundle((prev) => ({
        ...prev,
        tags: nextTags,
        taxonomyVersion: nextVersion,
      }));

      if (workspaceId === 'personal') {
        await saveTag(nextTag);
        await saveTaxonomyVersion(nextVersion);
      }
    },
    [currentBundle.tags, currentBundle.taxonomyVersion, updateCurrentBundle, workspaceId],
  );

  const assignUserTag = useCallback(
    async (itemId: string, tagId: string) => {
      const target = getItemsRefForWorkspace(workspaceId).current.find((i) => i.id === itemId);
      if (!target) return;
      const exists = target.tags.some((t) => t.tagId === tagId);
      const nextTags = exists
        ? target.tags.map((t) => (t.tagId === tagId ? { tagId, source: 'user' as const } : t))
        : [...target.tags, { tagId, source: 'user' as const }];
      await upsertItem({
        ...target,
        tags: nextTags,
        tagStatus: target.tagStatus === 'pending' ? 'tagged' : target.tagStatus,
      });
    },
    [getItemsRefForWorkspace, upsertItem, workspaceId],
  );

  const removeTagFromItem = useCallback(
    async (itemId: string, tagId: string) => {
      const target = getItemsRefForWorkspace(workspaceId).current.find((i) => i.id === itemId);
      if (!target) return;
      const nextTags = target.tags.filter((t) => t.tagId !== tagId);
      if (nextTags.length === target.tags.length) return;
      await upsertItem({
        ...target,
        tags: nextTags,
      });
    },
    [getItemsRefForWorkspace, upsertItem, workspaceId],
  );

  const recordTimerWork = useCallback(
    async (
      itemId: string,
      elapsedMinutes: number,
      completedPomoIncrement: number,
      wasOvertime = false,
    ) => {
      const target = getItemsRefForWorkspace(workspaceId).current.find((i) => i.id === itemId);
      if (!target) return;
      await upsertItem({
        ...target,
        actualMinutes: Math.max(0, Math.round(target.actualMinutes + elapsedMinutes)),
        completedPomos: target.completedPomos + completedPomoIncrement,
        overtimeCount: target.overtimeCount + (wasOvertime ? 1 : 0),
      });
    },
    [getItemsRefForWorkspace, upsertItem, workspaceId],
  );

  const spinOffBlockingDecision = useCallback(
    async (parentTaskId: string, decisionTitle: string, optionsLabels: string[]) => {
      const parent = getItemsRefForWorkspace(workspaceId).current.find(
        (i) => i.id === parentTaskId,
      );
      const nowIso = new Date().toISOString();
      const newDecision: QueueItem = {
        id: `dec-${Date.now()}`,
        kind: 'decision',
        title: decisionTitle.trim(),
        createdAt: nowIso,
        updatedAt: nowIso,
        timeOfDayBucket: getTimeOfDayBucket(nowIso),
        status: 'queued',
        initialEstimatedMinutes: 5,
        estimatedMinutes: 5,
        estimatedPomos: 0.2,
        estimateConfidence: 'high',
        actualMinutes: 0,
        completedPomos: 0,
        overtimeCount: 0,
        stakeTier: 'low',
        reversibility: 'two-way',
        options: optionsLabels
          .map((l) => l.trim())
          .filter(Boolean)
          .map((label, idx) => ({ id: `opt-${Date.now()}-${idx}`, label })),
        clarity: 'parity-tie',
        parentTaskId,
        tags: parent ? parent.tags.map((t) => ({ tagId: t.tagId, source: 'ai' })) : [],
        tagStatus: 'pending',
        taxonomyVersion:
          workspaceId === 'personal'
            ? personalTaxonomyVersionRef.current
            : currentBundle.taxonomyVersion,
        socialContext: parent?.socialContext ?? 'solo-private',
        bandwidth: parent?.bandwidth ?? 'normal',
        internalState: 'fear-wrong',
        deadlineReality: 'real-today',
        dragCauses: [],
        closureReps: 0,
        reopenedCount: 0,
      };
      await upsertItem(newDecision);
      if (parent && !parent.dragCauses.includes('hidden-decision')) {
        await upsertItem({
          ...parent,
          dragCauses: [...parent.dragCauses, 'hidden-decision'],
        });
      }
      setSelectedItemId(newDecision.id);
      return newDecision;
    },
    [currentBundle.taxonomyVersion, getItemsRefForWorkspace, upsertItem, workspaceId],
  );

  const logBreakCalibration = useCallback(
    async (
      log: BreakCalibrationLog,
      options?: { revisedAdditionalPomos?: number; newUnplannedItem?: QueueItem },
    ) => {
      updateCurrentBundle((prev) => ({
        ...prev,
        calibrations: [log, ...prev.calibrations],
      }));
      if (workspaceId === 'personal') await saveCalibrationLog(log);

      if (log.activeItemId) {
        const target = getItemsRefForWorkspace(workspaceId).current.find(
          (i) => i.id === log.activeItemId,
        );
        if (target) {
          const nextDragCauses =
            log.dragCause && !target.dragCauses.includes(log.dragCause)
              ? [...target.dragCauses, log.dragCause]
              : target.dragCauses;
          const addPomos = options?.revisedAdditionalPomos ?? 0;
          if (addPomos > 0 || nextDragCauses.length !== target.dragCauses.length) {
            await upsertItem({
              ...target,
              dragCauses: nextDragCauses,
              // NOTE: Preserve initialEstimatedMinutes! Only update current estimatedMinutes/Pomos
              estimatedPomos: target.estimatedPomos + addPomos,
              estimatedMinutes:
                target.estimatedMinutes + addPomos * currentBundle.timerSettings.focusMinutes,
            });
          }
        }
      }

      if (options?.newUnplannedItem) {
        await upsertItem(options.newUnplannedItem);
      }
    },
    [
      currentBundle.timerSettings.focusMinutes,
      getItemsRefForWorkspace,
      updateCurrentBundle,
      upsertItem,
      workspaceId,
    ],
  );

  const completeTaskWithPulse = useCallback(
    async (id: string, finishQuality: TaskFinishQuality, note?: string) => {
      const target = getItemsRefForWorkspace(workspaceId).current.find((i) => i.id === id);
      if (!target) return;
      const nowIso = new Date().toISOString();
      await upsertItem({
        ...target,
        status: 'completed',
        completedAt: nowIso,
        taskFinishQuality: finishQuality,
        notes: note ? [target.notes, note].filter(Boolean).join('\n') : target.notes,
        actualMinutes: Math.max(target.actualMinutes, target.actualMinutes === 0 ? target.estimatedMinutes : target.actualMinutes),
      });
      if (selectedItemId === id) setSelectedItemId(null);
      setCompletionTargetId(null);
    },
    [getItemsRefForWorkspace, selectedItemId, upsertItem, workspaceId],
  );

  const sealDecisionWithSnapshot = useCallback(
    async (
      id: string,
      payload: {
        chosenOptionLabel: string;
        acceptedTradeoff?: string;
        predictedConfidence: number;
        predictedAnxietyOrUrgency: number;
      },
    ) => {
      const target = getItemsRefForWorkspace(workspaceId).current.find((i) => i.id === id);
      if (!target) return;
      const nowIso = new Date().toISOString();
      await upsertItem({
        ...target,
        status: 'completed',
        completedAt: nowIso,
        chosenOptionLabel: payload.chosenOptionLabel,
        acceptedTradeoff: payload.acceptedTradeoff,
        predictedConfidence: payload.predictedConfidence,
        predictedAnxietyOrUrgency: payload.predictedAnxietyOrUrgency,
        checkInDueAt: computeCheckInDueDate(target.stakeTier, nowIso),
        actualMinutes: Math.max(1, target.actualMinutes || target.estimatedMinutes),
      });
      if (selectedItemId === id) setSelectedItemId(null);
      setCompletionTargetId(null);
    },
    [getItemsRefForWorkspace, selectedItemId, upsertItem, workspaceId],
  );

  const parkItem = useCallback(
    async (id: string, parkedReason: string, unparkLabel: string, holdingReplyScript?: string) => {
      const target = getItemsRefForWorkspace(workspaceId).current.find((i) => i.id === id);
      if (!target) return;
      await upsertItem({
        ...target,
        status: 'parked',
        parkedReason,
        unparkLabel,
        holdingReplyScript,
      });
      if (selectedItemId === id) setSelectedItemId(null);
    },
    [getItemsRefForWorkspace, selectedItemId, upsertItem, workspaceId],
  );

  const unparkItemToQueue = useCallback(
    async (id: string) => {
      const target = getItemsRefForWorkspace(workspaceId).current.find((i) => i.id === id);
      if (!target) return;
      await upsertItem({
        ...target,
        status: 'queued',
      });
      setSelectedItemId(id);
    },
    [getItemsRefForWorkspace, upsertItem, workspaceId],
  );

  const recordClosureRep = useCallback(
    async (id: string) => {
      const target = getItemsRefForWorkspace(workspaceId).current.find((i) => i.id === id);
      if (!target) return;
      await upsertItem({
        ...target,
        closureReps: (target.closureReps || 0) + 1,
      });
    },
    [getItemsRefForWorkspace, upsertItem, workspaceId],
  );

  const reopenCompletedItem = useCallback(
    async (id: string, newFactReason: string) => {
      const target = getItemsRefForWorkspace(workspaceId).current.find((i) => i.id === id);
      if (!target) return;
      await upsertItem({
        ...target,
        status: 'queued',
        reopenedCount: (target.reopenedCount || 0) + 1,
        notes: [target.notes, `[Reopened: ${newFactReason}]`].filter(Boolean).join('\n'),
      });
      setSelectedItemId(id);
      setActiveTab('focus');
    },
    [getItemsRefForWorkspace, upsertItem, workspaceId],
  );

  const submitOutcomeReview = useCallback(
    async (id: string, review: OutcomeReview) => {
      const target = getItemsRefForWorkspace(workspaceId).current.find((i) => i.id === id);
      if (!target) return;
      await upsertItem({
        ...target,
        status: 'reviewed',
        outcomeReview: review,
      });
      setCheckInTargetId(null);
    },
    [getItemsRefForWorkspace, upsertItem, workspaceId],
  );

  const updateTimerSettings = useCallback(async (settings: TimerSettings) => {
    setPersonalData((prev) => ({ ...prev, timerSettings: settings }));
    setDaveData((prev) => ({ ...prev, timerSettings: settings }));
    setMayaData((prev) => ({ ...prev, timerSettings: settings }));
    await saveTimerSettings(settings);
  }, []);

  const updateLlmConfig = useCallback(async (config: LlmConfig) => {
    const normalized: LlmConfig = {
      provider: 'gemini',
      modelId: config.modelId.trim() || DEFAULT_LLM_CONFIG.modelId,
      apiKey: config.apiKey.trim(),
    };
    await saveLlmConfig(normalized);
    llmConfigRef.current = normalized;
    setLlmConfig(normalized);
  }, []);

  const discoverNewTagsNow = useCallback(async () => {
    if (workspaceId !== 'personal') {
      return {
        createdCount: 0,
        message: 'Switch to My Today to discover new tag proposals.',
      };
    }
    return runProposalDiscovery(true);
  }, [runProposalDiscovery, workspaceId]);

  const approveTagProposal = useCallback(
    async (
      proposalId: string,
      name: string,
      definition: string,
    ): Promise<{ matchedCount: number; message: string }> => {
      if (workspaceId !== 'personal') {
        return {
          matchedCount: 0,
          message: 'Switch to My Today to approve tag proposals.',
        };
      }

      return runProposalMutation(async () => {
        const result = await approveTagProposalAndBackfill({
          proposalId,
          name,
          definition,
          items: personalItemsRef.current,
          tags: personalTagsRef.current,
          taxonomyVersion: personalTaxonomyVersionRef.current,
          proposals: tagProposalsRef.current,
          llmConfig: llmConfigRef.current,
          embedder: embedderClient,
          llmProvider: geminiProvider,
          loadEmbeddings: loadAllEmbeddings,
          saveTag: async (savedTag) => {
            const exists = personalTagsRef.current.some((t) => t.id === savedTag.id);
            const nextTags = exists
              ? personalTagsRef.current.map((t) => (t.id === savedTag.id ? savedTag : t))
              : [...personalTagsRef.current, savedTag];
            personalTagsRef.current = nextTags;
            if (mountedRef.current) {
              setPersonalData((prev) => ({
                ...prev,
                tags: nextTags,
              }));
            }
            await saveTag(savedTag);
          },
          saveTaxonomyVersion: async (nextVersion) => {
            personalTaxonomyVersionRef.current = nextVersion;
            if (mountedRef.current) {
              setPersonalData((prev) => ({
                ...prev,
                taxonomyVersion: nextVersion,
              }));
            }
            await saveTaxonomyVersion(nextVersion);
          },
          saveProposals: persistTagProposals,
          onItemBackfilled: async (updated, approvedTagId) => {
            const latest = personalItemsRef.current.find((i) => i.id === updated.id);
            if (!latest) return;

            const approvedAssignment = updated.tags.find(
              (t) => t.tagId === approvedTagId && t.source === 'ai',
            );
            const alreadyHasApprovedTag = latest.tags.some(
              (existing) => existing.tagId === approvedTagId,
            );
            const nextTags =
              approvedAssignment && !alreadyHasApprovedTag
                ? [...latest.tags, approvedAssignment]
                : latest.tags;
            const nextStatus =
              latest.tagStatus === 'needs-review' && updated.tagStatus === 'tagged'
                ? 'tagged'
                : latest.tagStatus;

            const mergedItem: QueueItem = {
              ...latest,
              tags: nextTags,
              tagStatus: nextStatus,
              taxonomyVersion: updated.taxonomyVersion,
              updatedAt: updated.updatedAt,
            };

            personalItemsRef.current = personalItemsRef.current.map((i) =>
              i.id === mergedItem.id ? mergedItem : i,
            );
            if (mountedRef.current) {
              setPersonalData((prev) => ({
                ...prev,
                items: prev.items.map((i) => (i.id === mergedItem.id ? mergedItem : i)),
              }));
            }
            await saveQueueItem(mergedItem);
          },
          isOnline:
            typeof navigator === 'undefined'
              ? isOnlineRef.current
              : navigator.onLine && isOnlineRef.current,
        });

        return {
          matchedCount: result.matchedCount,
          message: result.message,
        };
      });
    },
    [persistTagProposals, runProposalMutation, workspaceId],
  );

  const dismissTagProposal = useCallback(
    async (proposalId: string) => {
      if (workspaceId !== 'personal') return;
      await runProposalMutation(async () => {
        const next = tagProposalsRef.current.map((p) =>
          p.id === proposalId ? { ...p, status: 'dismissed' as const } : p,
        );
        await persistTagProposals(next);
      });
    },
    [persistTagProposals, runProposalMutation, workspaceId],
  );

  const exportJson = useCallback(() => exportWorkspaceJson(), []);

  const importJson = useCallback(async (jsonString: string) => {
    const bundle = await importWorkspaceJson(jsonString);
    personalItemsRef.current = bundle.items;
    personalTagsRef.current = bundle.tags;
    personalTaxonomyVersionRef.current = bundle.taxonomyVersion;
    tagProposalsRef.current = [];
    lastAutoDiscoverySignatureRef.current = '';
    setTagProposals([]);
    setEmbedCounts({ embeddedCount: 0, totalCount: bundle.items.length });
    setEmbedRefreshTick((n) => n + 1);
    setPersonalData(bundle);
    setWorkspaceIdState('personal');
  }, []);

  const resetPersonalData = useCallback(async () => {
    await clearPersonalWorkspace();
    const resetTags = STARTER_TAGS.map((tag) => ({ ...tag }));
    personalItemsRef.current = [];
    personalTagsRef.current = resetTags;
    personalTaxonomyVersionRef.current = 1;
    tagProposalsRef.current = [];
    lastAutoDiscoverySignatureRef.current = '';
    setTagProposals([]);
    setEmbedCounts({ embeddedCount: 0, totalCount: 0 });
    setEmbedRefreshTick((n) => n + 1);
    setPersonalData((prev) => ({
      items: [],
      calibrations: [],
      tags: resetTags,
      taxonomyVersion: 1,
      timerSettings: prev.timerSettings,
    }));
    setSelectedItemId(null);
  }, []);

  const visibleTagProposals = useMemo(
    () => (workspaceId === 'personal' ? tagProposals : []),
    [workspaceId, tagProposals],
  );

  const pendingTagProposals = useMemo(
    () => visibleTagProposals.filter((proposal) => proposal.status === 'pending'),
    [visibleTagProposals],
  );

  const value = useMemo<DecisionContextValue>(
    () => ({
      workspaceId,
      setWorkspaceId,
      resetCurrentDemo,
      isLoading,
      activeTab,
      setActiveTab,
      items: currentBundle.items,
      calibrations: currentBundle.calibrations,
      tags: currentBundle.tags,
      taxonomyVersion: currentBundle.taxonomyVersion,
      tagProposals: visibleTagProposals,
      pendingTagProposals,
      isCheckingProposals,
      timerSettings: currentBundle.timerSettings,
      llmConfig,
      hasLlmKey,
      activeTaggingItemIds,
      embedderStatus,
      theme,
      toggleTheme,
      selectedItemId,
      setSelectedItemId,
      checkInTargetId,
      setCheckInTargetId,
      completionTargetId,
      setCompletionTargetId,
      upsertItem,
      removeItem,
      upsertTag,
      toggleTagActive,
      assignUserTag,
      removeTagFromItem,
      recordTimerWork,
      spinOffBlockingDecision,
      logBreakCalibration,
      completeTaskWithPulse,
      sealDecisionWithSnapshot,
      parkItem,
      unparkItemToQueue,
      recordClosureRep,
      reopenCompletedItem,
      submitOutcomeReview,
      updateTimerSettings,
      updateLlmConfig,
      discoverNewTagsNow,
      approveTagProposal,
      dismissTagProposal,
      exportJson,
      importJson,
      resetPersonalData,
    }),
    [
      workspaceId,
      setWorkspaceId,
      resetCurrentDemo,
      isLoading,
      activeTab,
      currentBundle,
      visibleTagProposals,
      pendingTagProposals,
      isCheckingProposals,
      llmConfig,
      hasLlmKey,
      activeTaggingItemIds,
      embedderStatus,
      theme,
      toggleTheme,
      selectedItemId,
      checkInTargetId,
      completionTargetId,
      upsertItem,
      removeItem,
      upsertTag,
      toggleTagActive,
      assignUserTag,
      removeTagFromItem,
      recordTimerWork,
      spinOffBlockingDecision,
      logBreakCalibration,
      completeTaskWithPulse,
      sealDecisionWithSnapshot,
      parkItem,
      unparkItemToQueue,
      recordClosureRep,
      reopenCompletedItem,
      submitOutcomeReview,
      updateTimerSettings,
      updateLlmConfig,
      discoverNewTagsNow,
      approveTagProposal,
      dismissTagProposal,
      exportJson,
      importJson,
      resetPersonalData,
    ],
  );

  return <DecisionContext.Provider value={value}>{children}</DecisionContext.Provider>;
}

export function useDecisions(): DecisionContextValue {
  const ctx = useContext(DecisionContext);
  if (!ctx) throw new Error('useDecisions must be used inside <DecisionProvider>');
  return ctx;
}
