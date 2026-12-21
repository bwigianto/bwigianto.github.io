import type { StoredEmbedding } from '../db/storage';
import {
  normalizeTagSlug,
  type QueueItem,
  type Tag,
  type TagAssignment,
  type TagProposal,
  type TagStatus,
} from '../types/decision';
import type { EmbedderClient } from './embedderClient';
import type { FewShotExample, LlmConfig, LlmProvider, TagCandidate } from './llm';
import {
  EMBEDDING_MODEL_ID,
  clusterNeedsReviewItems,
  cosineSimilarity,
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

export interface DiscoverTagProposalsDeps {
  items: QueueItem[];
  tags: Tag[];
  existingProposals: TagProposal[];
  llmConfig: LlmConfig;
  embedder?: Pick<EmbedderClient, 'embedPassage'>;
  llmProvider: Pick<LlmProvider, 'proposeTag'>;
  loadEmbeddings: (modelId?: string) => Promise<StoredEmbedding[]>;
  saveEmbedding?: (rec: StoredEmbedding) => Promise<void>;
  saveProposals: (proposals: TagProposal[]) => Promise<void>;
  isOnline: boolean;
  manualTrigger?: boolean;
  minTriggerItems?: number;
  minClusterSize?: number;
  similarityThreshold?: number;
  now?: () => string;
  createId?: (slug: string, index: number) => string;
}

export interface DiscoverTagProposalsResult {
  createdProposals: TagProposal[];
  allProposals: TagProposal[];
  skippedReason?:
    | 'offline'
    | 'no-api-key'
    | 'insufficient-items'
    | 'no-clusters'
    | 'no-new-proposals';
  message: string;
}

const DEFAULT_OVERLAP_THRESHOLD = 0.5;
const DEFAULT_SAMPLE_TITLE_LIMIT = 5;

export async function discoverTagProposals(
  deps: DiscoverTagProposalsDeps,
): Promise<DiscoverTagProposalsResult> {
  const {
    items,
    tags,
    existingProposals,
    llmConfig,
    embedder,
    llmProvider,
    loadEmbeddings,
    saveEmbedding,
    saveProposals,
    isOnline,
    manualTrigger = false,
    minTriggerItems = 6,
    minClusterSize = 3,
    similarityThreshold = 0.6,
    now = () => new Date().toISOString(),
    createId = (slug, index) => `prop-${Date.now()}-${slug}-${index}`,
  } = deps;

  if (!isOnline) {
    return {
      createdProposals: [],
      allProposals: existingProposals,
      skippedReason: 'offline',
      message: 'You are offline. Reconnect to check for new tag proposals.',
    };
  }

  if (!llmConfig.apiKey.trim()) {
    return {
      createdProposals: [],
      allProposals: existingProposals,
      skippedReason: 'no-api-key',
      message: 'Add a Gemini API key in Settings to discover new tag proposals.',
    };
  }

  const needsReviewItems = items.filter((item) => item.tagStatus === 'needs-review');
  if (!manualTrigger && needsReviewItems.length < minTriggerItems) {
    return {
      createdProposals: [],
      allProposals: existingProposals,
      skippedReason: 'insufficient-items',
      message: `Need at least ${minTriggerItems} needs-review items for automatic discovery (${needsReviewItems.length} found).`,
    };
  }
  if (needsReviewItems.length < minClusterSize) {
    return {
      createdProposals: [],
      allProposals: existingProposals,
      skippedReason: 'insufficient-items',
      message: `Need at least ${minClusterSize} needs-review items to form a tag cluster (${needsReviewItems.length} found).`,
    };
  }

  let storedEmbeddings: StoredEmbedding[] = [];
  try {
    storedEmbeddings = await loadEmbeddings(EMBEDDING_MODEL_ID);
  } catch (error) {
    console.warn('Tag proposal discovery failed to load embeddings.', error);
  }

  const itemsById = new Map<string, QueueItem>();
  for (const item of items) {
    itemsById.set(item.id, item);
  }

  const vectorMap = new Map<string, Float32Array>();
  for (const rec of storedEmbeddings) {
    if (rec.vector.length === 0) continue;
    const item = itemsById.get(rec.itemId);
    if (!item) continue;
    if (rec.textHash === hashText(formatItemForIntelligence(item))) {
      vectorMap.set(rec.itemId, rec.vector);
    }
  }

  let unembeddedNeedsReviewCount = 0;
  let embedFailureCount = 0;
  if (embedder) {
    for (const item of needsReviewItems) {
      if (vectorMap.has(item.id)) continue;
      unembeddedNeedsReviewCount += 1;
      try {
        const text = formatItemForIntelligence(item);
        const vector = await embedder.embedPassage(text);
        if (vector.length > 0) {
          vectorMap.set(item.id, vector);
          if (saveEmbedding) {
            try {
              await saveEmbedding({
                itemId: item.id,
                modelId: EMBEDDING_MODEL_ID,
                textHash: hashText(text),
                vector,
                updatedAt: now(),
              });
            } catch (saveError) {
              console.warn(
                `Tag proposal discovery failed to cache embedding for item ${item.id}.`,
                saveError,
              );
            }
          }
        } else {
          embedFailureCount += 1;
        }
      } catch (embedError) {
        embedFailureCount += 1;
        console.warn(
          `Tag proposal discovery could not embed item ${item.id}; skipping it from clustering.`,
          embedError,
        );
      }
    }
  }

  const clusters = clusterNeedsReviewItems(items, vectorMap, {
    minTriggerItems,
    minClusterSize,
    similarityThreshold,
    manualTrigger,
  });

  if (clusters.length === 0) {
    if (unembeddedNeedsReviewCount > 0 && embedFailureCount === unembeddedNeedsReviewCount) {
      return {
        createdProposals: [],
        allProposals: existingProposals,
        skippedReason: 'no-clusters',
        message:
          'Local embedding failed for un-embedded needs-review items, so clusters could not be built. Check Local search status and try again.',
      };
    }
    return {
      createdProposals: [],
      allProposals: existingProposals,
      skippedReason: 'no-clusters',
      message: `No similar clusters of ${minClusterSize}+ needs-review items found yet.`,
    };
  }

  const activeTags = tags.filter((tag) => tag.active);
  const activeTagCandidates: TagCandidate[] = activeTags.map((tag) => ({
    id: tag.id,
    name: tag.name,
    definition: tag.definition,
  }));
  const activeSlugs = new Set(
    activeTags.map((tag) => normalizeTagSlug(tag.name)).filter(Boolean),
  );

  const proposalsToCheck: TagProposal[] = [...existingProposals];
  const createdProposals: TagProposal[] = [];

  for (const cluster of clusters) {
    const clusterIds = cluster.map((item) => item.id);
    const overlapsExisting = proposalsToCheck.some((proposal) => {
      if (proposal.status !== 'pending' && proposal.status !== 'dismissed') {
        return false;
      }
      const existingIds = new Set(proposal.clusterItemIds);
      const overlapCount = clusterIds.filter((id) => existingIds.has(id)).length;
      return overlapCount / clusterIds.length >= DEFAULT_OVERLAP_THRESHOLD;
    });

    if (overlapsExisting) {
      continue;
    }

    try {
      const clusterTexts = cluster.map((item) => formatItemForIntelligence(item));
      const res = await llmProvider.proposeTag(clusterTexts, activeTagCandidates, llmConfig);
      const slug = normalizeTagSlug(res.name);
      const definition = res.definition.trim();

      if (!slug || !definition || activeSlugs.has(slug)) {
        continue;
      }

      const proposal: TagProposal = {
        id: createId(slug, createdProposals.length),
        suggestedName: slug,
        suggestedDefinition: definition,
        clusterItemIds: clusterIds,
        sampleTitles: cluster.slice(0, DEFAULT_SAMPLE_TITLE_LIMIT).map((item) => item.title),
        createdAt: now(),
        status: 'pending',
      };

      createdProposals.push(proposal);
      proposalsToCheck.push(proposal);
    } catch (error) {
      console.warn('Tag proposal discovery failed to generate proposal for cluster.', error);
    }
  }

  if (createdProposals.length === 0) {
    return {
      createdProposals: [],
      allProposals: existingProposals,
      skippedReason: 'no-new-proposals',
      message: 'No new tag proposals found (existing proposals or active tags cover these clusters).',
    };
  }

  const allProposals = [...createdProposals, ...existingProposals];
  await saveProposals(allProposals);

  return {
    createdProposals,
    allProposals,
    message: `Found ${createdProposals.length} new tag ${createdProposals.length === 1 ? 'proposal' : 'proposals'} for review.`,
  };
}

export interface ApproveTagProposalDeps {
  proposalId: string;
  name: string;
  definition: string;
  items: QueueItem[];
  tags: Tag[];
  taxonomyVersion: number;
  proposals: TagProposal[];
  llmConfig: LlmConfig;
  embedder: Pick<EmbedderClient, 'embedQuery'>;
  llmProvider: Pick<LlmProvider, 'verifyBackfillBatch'>;
  loadEmbeddings: (modelId?: string) => Promise<StoredEmbedding[]>;
  saveTag: (tag: Tag) => Promise<void>;
  saveTaxonomyVersion: (version: number) => Promise<void>;
  saveProposals: (proposals: TagProposal[]) => Promise<void>;
  onItemBackfilled: (updated: QueueItem, approvedTagId: string) => Promise<void>;
  isOnline?: boolean;
  maxCandidates?: number;
  now?: () => string;
}

export interface ApproveTagProposalResult {
  tag: Tag;
  updatedTags: Tag[];
  taxonomyVersion: number;
  updatedProposals: TagProposal[];
  matchedCount: number;
  message: string;
}

const DEFAULT_MAX_BACKFILL_CANDIDATES = 50;

export async function approveTagProposalAndBackfill(
  deps: ApproveTagProposalDeps,
): Promise<ApproveTagProposalResult> {
  const {
    proposalId,
    name,
    definition: rawDefinition,
    items,
    tags,
    taxonomyVersion,
    proposals,
    llmConfig,
    embedder,
    llmProvider,
    loadEmbeddings,
    saveTag,
    saveTaxonomyVersion,
    saveProposals,
    onItemBackfilled,
    isOnline = true,
    maxCandidates = DEFAULT_MAX_BACKFILL_CANDIDATES,
    now = () => new Date().toISOString(),
  } = deps;

  const finalName = normalizeTagSlug(name);
  if (!finalName) {
    throw new Error('Tag name must contain at least one letter or number.');
  }

  const finalDefinition = rawDefinition.trim();
  if (!finalDefinition) {
    throw new Error('Tag definition cannot be empty.');
  }

  const proposal = proposals.find((p) => p.id === proposalId);
  if (!proposal) {
    throw new Error('Tag proposal could not be found.');
  }

  const timestamp = now();
  const existingTag = tags.find((tag) => normalizeTagSlug(tag.name) === finalName);
  const defaultId = `tag-${finalName}`;
  const tagId =
    existingTag?.id ??
    (tags.some((tag) => tag.id === defaultId) ? `${defaultId}-${Date.now()}` : defaultId);

  const newTag: Tag = {
    id: tagId,
    name: finalName,
    definition: finalDefinition,
    active: true,
    createdAt: existingTag?.createdAt ?? timestamp,
  };

  const updatedTags = existingTag
    ? tags.map((tag) => (tag.id === existingTag.id ? newTag : tag))
    : [...tags, newTag];
  const nextTaxonomyVersion = taxonomyVersion + 1;
  const updatedProposals: TagProposal[] = proposals.map((p) =>
    p.id === proposalId
      ? {
          ...p,
          suggestedName: finalName,
          suggestedDefinition: finalDefinition,
          status: 'approved',
        }
      : p,
  );

  await saveTag(newTag);
  await saveTaxonomyVersion(nextTaxonomyVersion);
  await saveProposals(updatedProposals);

  if (!isOnline) {
    return {
      tag: newTag,
      updatedTags,
      taxonomyVersion: nextTaxonomyVersion,
      updatedProposals,
      matchedCount: 0,
      message: `Added "${newTag.name}". Reconnect to backfill historical items.`,
    };
  }

  if (!llmConfig.apiKey.trim()) {
    return {
      tag: newTag,
      updatedTags,
      taxonomyVersion: nextTaxonomyVersion,
      updatedProposals,
      matchedCount: 0,
      message: `Added "${newTag.name}". Add a Gemini API key in Settings to backfill historical items.`,
    };
  }

  const itemsById = new Map<string, QueueItem>();
  for (const item of items) {
    itemsById.set(item.id, item);
  }

  const candidateIdSet = new Set<string>();
  let queryVector: Float32Array | null = null;
  try {
    const vector = await embedder.embedQuery(`${newTag.name}: ${newTag.definition}`);
    if (vector.length > 0) {
      queryVector = vector;
    }
  } catch (error) {
    console.warn(
      `Backfill query embedding failed for "${newTag.name}"; falling back to cluster items only.`,
      error,
    );
  }

  if (queryVector) {
    let storedEmbeddings: StoredEmbedding[] = [];
    try {
      storedEmbeddings = await loadEmbeddings(EMBEDDING_MODEL_ID);
    } catch (error) {
      console.warn('Backfill failed to load stored embeddings; using cluster items only.', error);
    }

    const vectorMap = new Map<string, Float32Array>();
    for (const rec of storedEmbeddings) {
      if (rec.vector.length === 0) continue;
      const item = itemsById.get(rec.itemId);
      if (!item) continue;
      if (rec.textHash === hashText(formatItemForIntelligence(item))) {
        vectorMap.set(rec.itemId, rec.vector);
      }
    }

    const scored: Array<{ id: string; similarity: number }> = [];
    for (const item of items) {
      const vec = vectorMap.get(item.id);
      if (!vec) continue;
      scored.push({
        id: item.id,
        similarity: cosineSimilarity(queryVector, vec),
      });
    }

    scored.sort((a, b) => {
      if (b.similarity !== a.similarity) return b.similarity - a.similarity;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });

    for (const entry of scored.slice(0, Math.max(0, maxCandidates))) {
      candidateIdSet.add(entry.id);
    }
  }

  for (const clusterItemId of proposal.clusterItemIds) {
    if (itemsById.has(clusterItemId)) {
      candidateIdSet.add(clusterItemId);
    }
  }

  const candidates = Array.from(candidateIdSet).map((id) => ({
    id,
    text: formatItemForIntelligence(itemsById.get(id)!),
  }));

  if (candidates.length === 0) {
    return {
      tag: newTag,
      updatedTags,
      taxonomyVersion: nextTaxonomyVersion,
      updatedProposals,
      matchedCount: 0,
      message: `Added "${newTag.name}". No historical items matched.`,
    };
  }

  let matchingIds: string[] = [];
  try {
    const backfillRes = await llmProvider.verifyBackfillBatch(
      candidates,
      { id: newTag.id, name: newTag.name, definition: newTag.definition },
      llmConfig,
    );
    matchingIds = backfillRes.matchingIds;
  } catch (error) {
    console.warn(`Backfill verification failed for "${newTag.name}".`, error);
    return {
      tag: newTag,
      updatedTags,
      taxonomyVersion: nextTaxonomyVersion,
      updatedProposals,
      matchedCount: 0,
      message: `Added "${newTag.name}", but historical backfill failed. You can still apply it manually.`,
    };
  }

  let matchedCount = 0;
  const seenIds = new Set<string>();
  const backfilledAt = now();

  for (const id of matchingIds) {
    if (seenIds.has(id) || !candidateIdSet.has(id)) continue;
    seenIds.add(id);

    const item = itemsById.get(id);
    if (!item) continue;

    const alreadyHasTag = item.tags.some((assignment) => assignment.tagId === newTag.id);
    const shouldUpdateStatus = item.tagStatus === 'needs-review';
    if (alreadyHasTag && !shouldUpdateStatus) {
      continue;
    }

    const nextTags: TagAssignment[] = alreadyHasTag
      ? item.tags
      : [...item.tags, { tagId: newTag.id, source: 'ai' }];

    const updatedItem: QueueItem = {
      ...item,
      tags: nextTags,
      tagStatus: shouldUpdateStatus ? 'tagged' : item.tagStatus,
      taxonomyVersion: nextTaxonomyVersion,
      updatedAt: backfilledAt,
    };

    await onItemBackfilled(updatedItem, newTag.id);
    matchedCount += 1;
  }

  return {
    tag: newTag,
    updatedTags,
    taxonomyVersion: nextTaxonomyVersion,
    updatedProposals,
    matchedCount,
    message:
      matchedCount > 0
        ? `Added "${newTag.name}" and backfilled ${matchedCount} ${matchedCount === 1 ? 'item' : 'items'}.`
        : `Added "${newTag.name}". No additional items needed backfilling.`,
  };
}
