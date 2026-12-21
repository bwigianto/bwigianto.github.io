import type { QueueItem, Tag } from '../types/decision';

export const EMBEDDING_MODEL_ID = 'snowflake-arctic-embed-xs-q8';
export const QUERY_PREFIX = 'Represent this sentence for searching relevant passages: ';

const USER_TAG_BOOST = 0.08;
const DEFAULT_TOP_K = 5;
const DEFAULT_MIN_SIMILARITY = 0.25;

export interface SimilarTaggedExample {
  itemId: string;
  text: string;
  tagNames: string[];
  similarity: number;
  hasUserTags: boolean;
}

export function formatItemForIntelligence(item: QueueItem): string {
  const kindLabel = item.kind === 'task' ? '[Task]' : '[Decision]';
  const parts: string[] = [`${kindLabel} ${item.title.trim()}`];

  const goodEnoughBar = item.goodEnoughBar?.trim();
  if (goodEnoughBar) {
    parts.push(`Good enough: ${goodEnoughBar}`);
  }

  if (Array.isArray(item.options) && item.options.length > 0) {
    const optionLabels = item.options.map((opt) => opt.label.trim()).filter(Boolean);
    if (optionLabels.length > 0) {
      parts.push(`Options: ${optionLabels.join(' | ')}`);
    }
  }

  const notes = item.notes?.trim();
  if (notes) {
    parts.push(`Notes: ${notes}`);
  }

  return parts.join('\n');
}

export function hashText(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  if (a.length === 0 || a.length !== b.length) {
    return 0;
  }

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i += 1) {
    const va = a[i];
    const vb = b[i];
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }

  if (normA === 0 || normB === 0) {
    return 0;
  }

  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function findSimilarTaggedItems(params: {
  targetVector: Float32Array;
  excludeItemId?: string;
  items: QueueItem[];
  tags: Tag[];
  embeddings: Map<string, Float32Array>;
  topK?: number;
  minSimilarity?: number;
}): SimilarTaggedExample[] {
  const {
    targetVector,
    excludeItemId,
    items,
    tags,
    embeddings,
    topK = DEFAULT_TOP_K,
    minSimilarity = DEFAULT_MIN_SIMILARITY,
  } = params;

  if (topK <= 0 || targetVector.length === 0) {
    return [];
  }

  const activeTagsById = new Map<string, Tag>();
  for (const tag of tags) {
    if (tag.active) {
      activeTagsById.set(tag.id, tag);
    }
  }

  const scored: Array<{ example: SimilarTaggedExample; score: number }> = [];

  for (const item of items) {
    if (excludeItemId && item.id === excludeItemId) {
      continue;
    }

    const vector = embeddings.get(item.id);
    if (!vector) {
      continue;
    }

    const activeAssignments = item.tags.filter((assignment) =>
      activeTagsById.has(assignment.tagId),
    );
    if (activeAssignments.length === 0) {
      continue;
    }

    const similarity = cosineSimilarity(targetVector, vector);
    if (similarity < minSimilarity) {
      continue;
    }

    const hasUserTags = activeAssignments.some((assignment) => assignment.source === 'user');
    const tagNames = Array.from(
      new Set(activeAssignments.map((assignment) => activeTagsById.get(assignment.tagId)!.name)),
    );

    scored.push({
      example: {
        itemId: item.id,
        text: formatItemForIntelligence(item),
        tagNames,
        similarity,
        hasUserTags,
      },
      score: similarity + (hasUserTags ? USER_TAG_BOOST : 0),
    });
  }

  scored.sort((a, b) => b.score - a.score || b.example.similarity - a.example.similarity);

  return scored.slice(0, topK).map((entry) => entry.example);
}

const DEFAULT_MIN_TRIGGER_ITEMS = 6;
const DEFAULT_MIN_CLUSTER_SIZE = 3;
const DEFAULT_CLUSTER_SIMILARITY_THRESHOLD = 0.6;

function compareIdsAsc(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function clusterNeedsReviewItems(
  items: QueueItem[],
  embeddingsMap: Map<string, Float32Array>,
  opts?: {
    minTriggerItems?: number;
    minClusterSize?: number;
    similarityThreshold?: number;
    manualTrigger?: boolean;
  },
): QueueItem[][] {
  const minTriggerItems = opts?.minTriggerItems ?? DEFAULT_MIN_TRIGGER_ITEMS;
  const minClusterSize = opts?.minClusterSize ?? DEFAULT_MIN_CLUSTER_SIZE;
  const similarityThreshold = opts?.similarityThreshold ?? DEFAULT_CLUSTER_SIMILARITY_THRESHOLD;
  const manualTrigger = opts?.manualTrigger ?? false;

  let pool = items.filter(
    (item) => item.tagStatus === 'needs-review' && embeddingsMap.has(item.id),
  );

  if (!manualTrigger && pool.length < minTriggerItems) {
    return [];
  }
  if (pool.length < minClusterSize) {
    return [];
  }

  const clusters: QueueItem[][] = [];

  while (pool.length >= minClusterSize) {
    let bestCore: QueueItem | null = null;
    let bestNeighbors: QueueItem[] = [];

    for (let i = 0; i < pool.length; i += 1) {
      const candidate = pool[i];
      const candidateVector = embeddingsMap.get(candidate.id)!;
      const neighbors: QueueItem[] = [];

      for (let j = 0; j < pool.length; j += 1) {
        if (i === j) continue;
        const other = pool[j];
        const otherVector = embeddingsMap.get(other.id)!;
        if (cosineSimilarity(candidateVector, otherVector) >= similarityThreshold) {
          neighbors.push(other);
        }
      }

      if (
        bestCore === null ||
        neighbors.length > bestNeighbors.length ||
        (neighbors.length === bestNeighbors.length &&
          compareIdsAsc(candidate.id, bestCore.id) < 0)
      ) {
        bestCore = candidate;
        bestNeighbors = neighbors;
      }
    }

    if (!bestCore || bestNeighbors.length + 1 < minClusterSize) {
      break;
    }

    bestNeighbors.sort((a, b) => compareIdsAsc(a.id, b.id));
    const cluster = [bestCore, ...bestNeighbors];
    clusters.push(cluster);

    const assignedIds = new Set(cluster.map((item) => item.id));
    pool = pool.filter((item) => !assignedIds.has(item.id));
  }

  return clusters;
}
