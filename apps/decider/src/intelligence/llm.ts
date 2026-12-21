export interface LlmConfig {
  provider: 'gemini';
  modelId: string;
  apiKey: string;
}

export const PRESET_GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash-lite',
  'gemini-flash-lite-latest',
] as const;

export const DEFAULT_LLM_CONFIG: LlmConfig = {
  provider: 'gemini',
  modelId: 'gemini-3.5-flash-lite',
  apiKey: '',
};

export interface TagCandidate {
  id: string;
  name: string;
  definition: string;
}

export interface FewShotExample {
  text: string;
  tags: string[];
}

export interface ClassifyItemResult {
  tags: string[];
  confidence: number;
  novelConcept: boolean;
}

export interface ProposeTagResult {
  name: string;
  definition: string;
}

export interface BackfillResult {
  matchingIds: string[];
}

export interface TestConnectionResult {
  ok: boolean;
  modelId: string;
  message: string;
}

export interface LlmProvider {
  testConnection(config: LlmConfig): Promise<TestConnectionResult>;
  classifyItem(
    itemText: string,
    tags: TagCandidate[],
    fewShotExamples: FewShotExample[],
    config: LlmConfig,
  ): Promise<ClassifyItemResult>;
  proposeTag(
    clusterTexts: string[],
    existingTags: TagCandidate[],
    config: LlmConfig,
  ): Promise<ProposeTagResult>;
  verifyBackfillBatch(
    candidates: Array<{ id: string; text: string }>,
    newTag: TagCandidate,
    config: LlmConfig,
  ): Promise<BackfillResult>;
}

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const CLASSIFY_SCHEMA = {
  type: 'OBJECT',
  properties: {
    tags: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
    confidence: { type: 'NUMBER' },
    novelConcept: { type: 'BOOLEAN' },
  },
  required: ['tags', 'confidence', 'novelConcept'],
};

const PROPOSE_TAG_SCHEMA = {
  type: 'OBJECT',
  properties: {
    name: { type: 'STRING' },
    definition: { type: 'STRING' },
  },
  required: ['name', 'definition'],
};

const BACKFILL_SCHEMA = {
  type: 'OBJECT',
  properties: {
    matchingIds: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
  },
  required: ['matchingIds'],
};

const HANDSHAKE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    status: { type: 'STRING' },
  },
  required: ['status'],
};

interface GeminiApiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
  error?: {
    message?: string;
  };
}

export class GeminiProvider implements LlmProvider {
  private readonly fetchFn: typeof fetch;

  constructor(fetchFn: typeof fetch = (...args) => fetch(...args)) {
    this.fetchFn = fetchFn;
  }

  private async requestJson<T>(
    prompt: string,
    responseSchema: Record<string, unknown>,
    config: LlmConfig,
  ): Promise<T> {
    const apiKey = config.apiKey.trim();
    const modelId = config.modelId.trim();

    if (!apiKey) {
      throw new Error('Gemini API key is missing. Add your key in Settings first.');
    }
    if (!modelId) {
      throw new Error('Gemini model ID is missing. Select or enter a model ID in Settings.');
    }

    const endpoint = `${GEMINI_API_BASE}/${encodeURIComponent(modelId)}:generateContent`;

    let response: Response;
    try {
      response = await this.fetchFn(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema,
            temperature: 0.1,
          },
        }),
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(
        `Network error contacting Gemini API: ${detail}. Check your connection and API key referrer restrictions.`,
      );
    }

    if (!response.ok) {
      let detail = '';
      try {
        const errorBody = (await response.json()) as GeminiApiResponse;
        if (typeof errorBody?.error?.message === 'string') {
          detail = errorBody.error.message.trim();
        }
      } catch {
        // Error body may not be JSON.
      }
      throw new Error(formatGeminiHttpError(response.status, response.statusText, modelId, detail));
    }

    let payload: GeminiApiResponse;
    try {
      payload = (await response.json()) as GeminiApiResponse;
    } catch {
      throw new Error('Gemini returned an invalid JSON response body.');
    }

    const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof rawText !== 'string' || !rawText.trim()) {
      throw new Error('Gemini response did not include structured JSON text output.');
    }

    try {
      return JSON.parse(rawText) as T;
    } catch {
      throw new Error('Gemini returned malformed JSON content.');
    }
  }

  async classifyItem(
    itemText: string,
    tags: TagCandidate[],
    fewShotExamples: FewShotExample[],
    config: LlmConfig,
  ): Promise<ClassifyItemResult> {
    const taxonomyBlock = tags
      .map((tag) => `- id: "${tag.id}" | name: "${tag.name}" | definition: ${tag.definition}`)
      .join('\n');

    const examplesBlock =
      fewShotExamples.length > 0
        ? fewShotExamples
            .map((ex, idx) => `${idx + 1}. "${ex.text}" -> tags: ${JSON.stringify(ex.tags)}`)
            .join('\n')
        : 'None';

    const prompt = [
      'Classify the following Decider Queue Item against the user Taxonomy.',
      'Return matching Tag IDs from the Taxonomy, a confidence score between 0 and 1, and novelConcept=true if the item clearly represents a recurring topic not covered by any existing Tag.',
      '',
      'Taxonomy:',
      taxonomyBlock || '(empty)',
      '',
      'Few-shot examples:',
      examplesBlock,
      '',
      `Queue Item: "${itemText}"`,
    ].join('\n');

    const parsed = await this.requestJson<Partial<ClassifyItemResult>>(
      prompt,
      CLASSIFY_SCHEMA,
      config,
    );

    const parsedTags = Array.isArray(parsed.tags)
      ? parsed.tags.filter((tag): tag is string => typeof tag === 'string' && tag.trim().length > 0)
      : [];
    const confidence =
      typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence)
        ? Math.min(1, Math.max(0, parsed.confidence))
        : 0;
    const novelConcept = typeof parsed.novelConcept === 'boolean' ? parsed.novelConcept : false;

    return { tags: parsedTags, confidence, novelConcept };
  }

  async testConnection(config: LlmConfig): Promise<TestConnectionResult> {
    const modelId = config.modelId.trim();
    if (!config.apiKey.trim()) {
      return {
        ok: false,
        modelId,
        message: 'Enter a Gemini API key before testing.',
      };
    }
    if (!modelId) {
      return {
        ok: false,
        modelId: '',
        message: 'Select or enter a Gemini model ID before testing.',
      };
    }

    try {
      const parsed = await this.requestJson<{ status?: string }>(
        'Respond with {"status":"ok"} to confirm connectivity.',
        HANDSHAKE_SCHEMA,
        config,
      );
      if (typeof parsed.status !== 'string' || !parsed.status.trim()) {
        return {
          ok: false,
          modelId,
          message: 'Gemini responded, but the structured handshake payload was invalid.',
        };
      }
      return {
        ok: true,
        modelId,
        message: `Connected to ${modelId}.`,
      };
    } catch (error) {
      return {
        ok: false,
        modelId,
        message: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async proposeTag(
    clusterTexts: string[],
    existingTags: TagCandidate[],
    config: LlmConfig,
  ): Promise<ProposeTagResult> {
    const existingBlock = existingTags
      .map((tag) => `- ${tag.name}: ${tag.definition}`)
      .join('\n');
    const clusterBlock = clusterTexts.map((text, idx) => `${idx + 1}. "${text}"`).join('\n');

    const prompt = [
      'Propose one concise new Tag for this cluster of Decider Queue Items that did not fit the existing Taxonomy.',
      'Rules:',
      '- name: short lowercase slug, 1 to 2 words, hyphen-separated, using only [a-z0-9-].',
      '- definition: one clear sentence describing what belongs under this Tag.',
      '- Do not duplicate an existing Tag.',
      '',
      'Existing Taxonomy:',
      existingBlock || '(empty)',
      '',
      'Queue Item cluster:',
      clusterBlock || '(empty)',
    ].join('\n');

    const parsed = await this.requestJson<Partial<ProposeTagResult>>(
      prompt,
      PROPOSE_TAG_SCHEMA,
      config,
    );

    const name = slugifyProposedTag(typeof parsed.name === 'string' ? parsed.name : '');
    const definition = typeof parsed.definition === 'string' ? parsed.definition.trim() : '';

    if (!name) {
      throw new Error('Gemini returned an empty proposed tag name.');
    }
    if (!definition) {
      throw new Error('Gemini returned an empty proposed tag definition.');
    }

    return { name, definition };
  }

  async verifyBackfillBatch(
    candidates: Array<{ id: string; text: string }>,
    newTag: TagCandidate,
    config: LlmConfig,
  ): Promise<BackfillResult> {
    if (candidates.length === 0) {
      return { matchingIds: [] };
    }

    const allowedIds = new Set(candidates.map((candidate) => candidate.id));
    const candidatesBlock = candidates
      .map((candidate) => `- id: "${candidate.id}" | text: "${candidate.text}"`)
      .join('\n');

    const prompt = [
      'Determine which candidate Decider Queue Items clearly belong under the approved Tag below.',
      'Return only matching candidate IDs from the provided list.',
      '',
      `Approved Tag: "${newTag.name}" (id: "${newTag.id}")`,
      `Definition: ${newTag.definition}`,
      '',
      'Candidates:',
      candidatesBlock,
    ].join('\n');

    const parsed = await this.requestJson<Partial<BackfillResult>>(
      prompt,
      BACKFILL_SCHEMA,
      config,
    );

    const matchingIds: string[] = [];
    const seen = new Set<string>();
    if (Array.isArray(parsed.matchingIds)) {
      for (const id of parsed.matchingIds) {
        if (typeof id === 'string' && allowedIds.has(id) && !seen.has(id)) {
          seen.add(id);
          matchingIds.push(id);
        }
      }
    }

    return { matchingIds };
  }
}

function formatGeminiHttpError(
  status: number,
  statusText: string,
  modelId: string,
  detail: string,
): string {
  const suffix = detail ? ` (${detail})` : '';
  switch (status) {
    case 400:
      return `Invalid Gemini request (HTTP 400). Check your API key format and model ID.${suffix}`;
    case 401:
      return `Unauthorized (HTTP 401). Verify your Gemini API key is valid and active.${suffix}`;
    case 403:
      return `Access denied (HTTP 403). Check API key restrictions (Generative Language API enabled and HTTP referrer matches this origin).${suffix}`;
    case 404:
      return `Model "${modelId}" not found (HTTP 404). Choose another preset or verify the custom model ID.${suffix}`;
    case 429:
      return `Rate limit or quota exceeded (HTTP 429). Wait briefly or check your Gemini API quota and budget cap.${suffix}`;
    default:
      return `Gemini API request failed (HTTP ${status}${statusText ? ` ${statusText}` : ''}).${suffix}`;
  }
}

function slugifyProposedTag(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .split('-')
    .filter(Boolean)
    .slice(0, 2)
    .join('-');
}

export const geminiProvider = new GeminiProvider();
