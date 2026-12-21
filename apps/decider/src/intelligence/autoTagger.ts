import type { StoredEmbedding } from '../db/storage';
import {
  normalizeTagSlug,
  type QueueItem,
  type Tag,
  type TagAssignment,
  type TagStatus,
} from '../types/decision';
import type { EmbedderClient } from './embedderClient';
import type { FewShotExample, LlmConfig, LlmProvider, TagCandidate } from './llm';
import {
  EMBEDDING_MODEL_ID,
  findSimilarTaggedItems,
  formatItemForIntelligence,
  hashText,
} from './vectors';

const DEFAULT_CONFIDENCE_THRESHOLD = 0.6;
const DEFAULT_MAX_TAGS = 4;

export interface AutoTaggerDeps {
  items: QueueItem[];
  tags: Tag[];
  taxonomyVersion: number;
  llmConfig: LlmConfig;
  embedder: Pick<EmbedderClient, 'embedPassage'>;
  llmProvider: Pick<LlmProvider, 'classifyItem'>;
  loadEmbeddings: (modelId?: string) => Promise<StoredEmbedding[]>;
  saveEmbedding: (rec: StoredEmbedding) => Promise<void>;
  onItemStart?: (itemId: string) => void;
  onItemTagged: (updated: QueueItem) => Promise<void>;
  isOnline: boolean;
  confidenceThreshold?: number;
  maxTags?: number;
}

export interface AutoTagRunResult {
  processedCount: number;
  taggedCount: number;
  needsReviewCount: number;
  skippedReason?: 'offline' | 'no-api-key' | 'no-active-tags' | 'no-pending-items';
}

export async function processPendingAutoTags(
  deps: AutoTaggerDeps,
): Promise<AutoTagRunResult> {
  const {
    items,
    tags,
    taxonomyVersion,
    llmConfig,
    embedder,
    llmProvider,
    loadEmbeddings,
    saveEmbedding,
    onItemStart,
    onItemTagged,
    isOnline,
    confidenceThreshold = DEFAULT_CONFIDENCE_THRESHOLD,
    maxTags = DEFAULT_MAX_TAGS,
  } = deps;

  if (!isOnline) {
    return {
      processedCount: 0,
      taggedCount: 0,
      needsReviewCount: 0,
      skippedReason: 'offline',
    };
  }

  if (!llmConfig.apiKey.trim()) {
    return {
      processedCount: 0,
      taggedCount: 0,
      needsReviewCount: 0,
      skippedReason: 'no-api-key',
    };
  }

  const activeTags = tags.filter((tag) => tag.active);
  if (activeTags.length === 0) {
    return {
      processedCount: 0,
      taggedCount: 0,
      needsReviewCount: 0,
      skippedReason: 'no-active-tags',
    };
  }

  const pendingItems = items.filter((item) => item.tagStatus === 'pending');
  if (pendingItems.length === 0) {
    return {
      processedCount: 0,
      taggedCount: 0,
      needsReviewCount: 0,
      skippedReason: 'no-pending-items',
    };
  }

  let storedEmbeddings: StoredEmbedding[] = [];
  try {
    storedEmbeddings = await loadEmbeddings(EMBEDDING_MODEL_ID);
  } catch (error) {
    console.warn('Auto-tagger failed to load cached embeddings; continuing without few-shot examples.', error);
  }
  const storedById = new Map<string, StoredEmbedding>();
  const vectorMap = new Map<string, Float32Array>();
  for (const rec of storedEmbeddings) {
    storedById.set(rec.itemId, rec);
    if (rec.vector.length > 0) {
      vectorMap.set(rec.itemId, rec.vector);
    }
  }

  const activeTagCandidates: TagCandidate[] = activeTags.map((tag) => ({
    id: tag.id,
    name: tag.name,
    definition: tag.definition,
  }));

  const activeIdByExactId = new Set(activeTags.map((tag) => tag.id));
  const activeIdBySlug = new Map<string, string>();
  for (const tag of activeTags) {
    activeIdBySlug.set(normalizeTagSlug(tag.name), tag.id);
  }

  let processedCount = 0;
  let taggedCount = 0;
  let needsReviewCount = 0;

  for (const item of pendingItems) {
    onItemStart?.(item.id);
    try {
      const itemText = formatItemForIntelligence(item);
      const textHash = hashText(itemText);

      const existing = storedById.get(item.id);
      let targetVector: Float32Array | undefined;
      if (existing && existing.textHash === textHash && existing.vector.length > 0) {
        targetVector = existing.vector;
      } else {
        try {
          const vector = await embedder.embedPassage(itemText);
          if (vector.length > 0) {
            targetVector = vector;
            const record: StoredEmbedding = {
              itemId: item.id,
              modelId: EMBEDDING_MODEL_ID,
              textHash,
              vector,
              updatedAt: new Date().toISOString(),
            };
            storedById.set(item.id, record);
            vectorMap.set(item.id, vector);
            try {
              await saveEmbedding(record);
            } catch (saveError) {
              console.warn(`Auto-tagger failed to cache embedding for item ${item.id}.`, saveError);
            }
          }
        } catch (embedError) {
          console.warn(
            `Auto-tagger could not embed item ${item.id}; classifying without few-shot examples.`,
            embedError,
          );
          targetVector = undefined;
        }
      }

      const fewShotExamples: FewShotExample[] = targetVector
        ? findSimilarTaggedItems({
            targetVector,
            excludeItemId: item.id,
            items,
            tags,
            embeddings: vectorMap,
            topK: 5,
          }).map((ex) => ({
            text: ex.text,
            tags: ex.tagNames,
          }))
        : [];

      const res = await llmProvider.classifyItem(
        itemText,
        activeTagCandidates,
        fewShotExamples,
        llmConfig,
      );

      const mappedAiIds: string[] = [];
      const seenIds = new Set<string>();
      for (const rawTag of res.tags) {
        if (mappedAiIds.length >= maxTags) break;
        const trimmed = rawTag.trim();
        const resolvedId = activeIdByExactId.has(trimmed)
          ? trimmed
          : activeIdBySlug.get(normalizeTagSlug(trimmed));
        if (resolvedId && !seenIds.has(resolvedId)) {
          seenIds.add(resolvedId);
          mappedAiIds.push(resolvedId);
        }
      }

      const userAssignments = item.tags.filter((assignment) => assignment.source === 'user');
      const userTagIds = new Set(userAssignments.map((assignment) => assignment.tagId));
      const aiAssignments: TagAssignment[] = mappedAiIds
        .filter((tagId) => !userTagIds.has(tagId))
        .map((tagId) => ({
          tagId,
          source: 'ai',
          confidence: res.confidence,
        }));
      const mergedTags = [...userAssignments, ...aiAssignments];

      const tagStatus: TagStatus =
        res.novelConcept || res.confidence < confidenceThreshold || mergedTags.length === 0
          ? 'needs-review'
          : 'tagged';

      const updatedItem: QueueItem = {
        ...item,
        tags: mergedTags,
        tagStatus,
        taxonomyVersion,
        updatedAt: new Date().toISOString(),
      };

      await onItemTagged(updatedItem);
      processedCount += 1;
      if (tagStatus === 'needs-review') {
        needsReviewCount += 1;
      } else {
        taggedCount += 1;
      }
    } catch (error) {
      console.warn(`Auto-tagger failed to classify item ${item.id}.`, error);
    }
  }

  return {
    processedCount,
    taggedCount,
    needsReviewCount,
  };
}
