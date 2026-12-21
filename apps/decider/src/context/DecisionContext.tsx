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
  loadPersonalWorkspaceData,
  loadThemePreference,
  saveCalibrationLog,
  saveEmbedding,
  saveQueueItem,
  saveTag,
  saveTaxonomyVersion,
  saveThemePreference,
  saveTimerSettings,
} from '../db/storage';
import { embedderClient, type EmbedderStatus } from '../intelligence/embedderClient';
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
  timerSettings: TimerSettings;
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

  const personalItemsRef = useRef<QueueItem[]>(personalData.items);
  personalItemsRef.current = personalData.items;

  const personalEmbeddingSignature = useMemo(
    () =>
      personalData.items
        .map((item) => `${item.id}:${hashText(formatItemForIntelligence(item))}`)
        .sort()
        .join('|'),
    [personalData.items],
  );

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
  }, [isLoading, workspaceId, personalEmbeddingSignature]);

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

  useEffect(() => {
    let active = true;
    Promise.all([loadPersonalWorkspaceData(), loadThemePreference()])
      .then(([bundle, savedTheme]) => {
        if (!active) return;
        setPersonalData(bundle);
        setTheme(savedTheme);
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
    if (workspaceId === 'demo-dave') setDaveData(createDaveDemoDataset());
    else if (workspaceId === 'demo-maya') setMayaData(createMayaDemoDataset());
    setSelectedItemId(null);
  }, [workspaceId]);

  const upsertItem = useCallback(
    async (item: QueueItem) => {
      const updated: QueueItem = { ...item, updatedAt: new Date().toISOString() };
      updateCurrentBundle((prev) => {
        const exists = prev.items.some((i) => i.id === updated.id);
        return {
          ...prev,
          items: exists
            ? prev.items.map((i) => (i.id === updated.id ? updated : i))
            : [updated, ...prev.items],
        };
      });
      if (workspaceId === 'personal') await saveQueueItem(updated);
    },
    [updateCurrentBundle, workspaceId],
  );

  const removeItem = useCallback(
    async (id: string) => {
      updateCurrentBundle((prev) => ({
        ...prev,
        items: prev.items.filter((i) => i.id !== id),
      }));
      if (selectedItemId === id) setSelectedItemId(null);
      if (workspaceId === 'personal') await deleteQueueItem(id);
    },
    [selectedItemId, updateCurrentBundle, workspaceId],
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

      const existingById = input.id
        ? currentBundle.tags.find((t) => t.id === input.id)
        : undefined;
      const duplicate = currentBundle.tags.find(
        (t) => t.name === slug && t.id !== existingById?.id,
      );
      if (duplicate) {
        throw new Error(`Tag "${slug}" already exists.`);
      }

      const defaultId = `tag-${slug}`;
      const id =
        existingById?.id ??
        (currentBundle.tags.some((t) => t.id === defaultId)
          ? `${defaultId}-${Date.now()}`
          : defaultId);

      const nextTag: Tag = {
        id,
        name: slug,
        definition,
        active: input.active ?? existingById?.active ?? true,
        createdAt: existingById?.createdAt ?? new Date().toISOString(),
      };
      const nextVersion = currentBundle.taxonomyVersion + 1;

      updateCurrentBundle((prev) => {
        const exists = prev.tags.some((t) => t.id === nextTag.id);
        return {
          ...prev,
          tags: exists
            ? prev.tags.map((t) => (t.id === nextTag.id ? nextTag : t))
            : [...prev.tags, nextTag],
          taxonomyVersion: nextVersion,
        };
      });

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
      const target = currentBundle.tags.find((t) => t.id === tagId);
      if (!target) return;
      const nextTag: Tag = { ...target, active: !target.active };
      const nextVersion = currentBundle.taxonomyVersion + 1;

      updateCurrentBundle((prev) => ({
        ...prev,
        tags: prev.tags.map((t) => (t.id === tagId ? nextTag : t)),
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
      const target = currentBundle.items.find((i) => i.id === itemId);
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
    [currentBundle.items, upsertItem],
  );

  const removeTagFromItem = useCallback(
    async (itemId: string, tagId: string) => {
      const target = currentBundle.items.find((i) => i.id === itemId);
      if (!target) return;
      const nextTags = target.tags.filter((t) => t.tagId !== tagId);
      if (nextTags.length === target.tags.length) return;
      await upsertItem({
        ...target,
        tags: nextTags,
      });
    },
    [currentBundle.items, upsertItem],
  );

  const recordTimerWork = useCallback(
    async (
      itemId: string,
      elapsedMinutes: number,
      completedPomoIncrement: number,
      wasOvertime = false,
    ) => {
      const target = currentBundle.items.find((i) => i.id === itemId);
      if (!target) return;
      await upsertItem({
        ...target,
        actualMinutes: Math.max(0, Math.round(target.actualMinutes + elapsedMinutes)),
        completedPomos: target.completedPomos + completedPomoIncrement,
        overtimeCount: target.overtimeCount + (wasOvertime ? 1 : 0),
      });
    },
    [currentBundle.items, upsertItem],
  );

  const spinOffBlockingDecision = useCallback(
    async (parentTaskId: string, decisionTitle: string, optionsLabels: string[]) => {
      const parent = currentBundle.items.find((i) => i.id === parentTaskId);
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
        taxonomyVersion: currentBundle.taxonomyVersion,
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
    [currentBundle.items, upsertItem],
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
        const target = currentBundle.items.find((i) => i.id === log.activeItemId);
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
    [currentBundle.items, currentBundle.timerSettings.focusMinutes, updateCurrentBundle, upsertItem, workspaceId],
  );

  const completeTaskWithPulse = useCallback(
    async (id: string, finishQuality: TaskFinishQuality, note?: string) => {
      const target = currentBundle.items.find((i) => i.id === id);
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
    [currentBundle.items, selectedItemId, upsertItem],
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
      const target = currentBundle.items.find((i) => i.id === id);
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
    [currentBundle.items, selectedItemId, upsertItem],
  );

  const parkItem = useCallback(
    async (id: string, parkedReason: string, unparkLabel: string, holdingReplyScript?: string) => {
      const target = currentBundle.items.find((i) => i.id === id);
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
    [currentBundle.items, selectedItemId, upsertItem],
  );

  const unparkItemToQueue = useCallback(
    async (id: string) => {
      const target = currentBundle.items.find((i) => i.id === id);
      if (!target) return;
      await upsertItem({
        ...target,
        status: 'queued',
      });
      setSelectedItemId(id);
    },
    [currentBundle.items, upsertItem],
  );

  const recordClosureRep = useCallback(
    async (id: string) => {
      const target = currentBundle.items.find((i) => i.id === id);
      if (!target) return;
      await upsertItem({
        ...target,
        closureReps: (target.closureReps || 0) + 1,
      });
    },
    [currentBundle.items, upsertItem],
  );

  const reopenCompletedItem = useCallback(
    async (id: string, newFactReason: string) => {
      const target = currentBundle.items.find((i) => i.id === id);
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
    [currentBundle.items, upsertItem],
  );

  const submitOutcomeReview = useCallback(
    async (id: string, review: OutcomeReview) => {
      const target = currentBundle.items.find((i) => i.id === id);
      if (!target) return;
      await upsertItem({
        ...target,
        status: 'reviewed',
        outcomeReview: review,
      });
      setCheckInTargetId(null);
    },
    [currentBundle.items, upsertItem],
  );

  const updateTimerSettings = useCallback(async (settings: TimerSettings) => {
    setPersonalData((prev) => ({ ...prev, timerSettings: settings }));
    setDaveData((prev) => ({ ...prev, timerSettings: settings }));
    setMayaData((prev) => ({ ...prev, timerSettings: settings }));
    await saveTimerSettings(settings);
  }, []);

  const exportJson = useCallback(() => exportWorkspaceJson(), []);

  const importJson = useCallback(async (jsonString: string) => {
    const bundle = await importWorkspaceJson(jsonString);
    setPersonalData(bundle);
    setWorkspaceIdState('personal');
  }, []);

  const resetPersonalData = useCallback(async () => {
    await clearPersonalWorkspace();
    setPersonalData((prev) => ({
      items: [],
      calibrations: [],
      tags: STARTER_TAGS.map((tag) => ({ ...tag })),
      taxonomyVersion: 1,
      timerSettings: prev.timerSettings,
    }));
    setSelectedItemId(null);
  }, []);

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
      timerSettings: currentBundle.timerSettings,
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
