import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_LLM_CONFIG,
  GeminiProvider,
  type LlmConfig,
  type TagCandidate,
} from '../llm';

const TEST_CONFIG: LlmConfig = {
  ...DEFAULT_LLM_CONFIG,
  apiKey: '  AIzaTestSecretKey123  ',
};

const SAMPLE_TAGS: TagCandidate[] = [
  { id: 'health', name: 'Health', definition: 'Medical care, exercise, sleep, and nutrition.' },
  { id: 'finance', name: 'Finance', definition: 'Budgeting, taxes, bills, and investments.' },
];

function jsonResponse(body: unknown, status = 200, statusText = 'OK'): Response {
  return new Response(JSON.stringify(body), {
    status,
    statusText,
    headers: { 'Content-Type': 'application/json' },
  });
}

function geminiTextResponse(payload: unknown): Response {
  return jsonResponse({
    candidates: [
      {
        content: {
          parts: [{ text: JSON.stringify(payload) }],
        },
      },
    ],
  });
}

describe('GeminiProvider', () => {
  it('classifyItem sends API key in x-goog-api-key header (never URL) with JSON responseSchema and parses result', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      geminiTextResponse({
        tags: ['finance'],
        confidence: 0.91,
        novelConcept: false,
      }),
    );
    const provider = new GeminiProvider(fetchMock);

    const result = await provider.classifyItem(
      'File quarterly estimated tax payment',
      SAMPLE_TAGS,
      [{ text: 'Pay property tax bill', tags: ['finance'] }],
      TEST_CONFIG,
    );

    expect(result).toEqual({
      tags: ['finance'],
      confidence: 0.91,
      novelConcept: false,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
    );
    expect(String(url)).not.toContain('key=');
    expect(String(url)).not.toContain('AIzaTestSecretKey123');

    const headers = new Headers(init?.headers);
    expect(headers.get('x-goog-api-key')).toBe('AIzaTestSecretKey123');

    const body = JSON.parse(String(init?.body));
    expect(body.generationConfig.responseMimeType).toBe('application/json');
    expect(body.generationConfig.responseSchema).toBeDefined();
    expect(body.generationConfig.responseSchema.type).toBe('OBJECT');
    expect(body.generationConfig.temperature).toBe(0.1);
  });

  it('proposeTag normalizes proposed name to at most two lowercase hyphen-separated words', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      geminiTextResponse({
        name: '  Home_Maintenance & Repairs!! ',
        definition: 'Recurring upkeep, fixes, and chores around the house.',
      }),
    );
    const provider = new GeminiProvider(fetchMock);

    const result = await provider.proposeTag(
      ['Fix leaky kitchen faucet', 'Schedule gutter cleaning', 'Replace furnace filter'],
      SAMPLE_TAGS,
      TEST_CONFIG,
    );

    expect(result).toEqual({
      name: 'home-maintenance',
      definition: 'Recurring upkeep, fixes, and chores around the house.',
    });

    const [, init] = fetchMock.mock.calls[0];
    const body = JSON.parse(String(init?.body));
    expect(body.generationConfig.responseMimeType).toBe('application/json');
    expect(body.generationConfig.responseSchema.required).toEqual(['name', 'definition']);
  });

  it('verifyBackfillBatch returns only valid matching candidate IDs', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      geminiTextResponse({
        matchingIds: ['item-1', 'item-3', 'hallucinated-id', 'item-1'],
      }),
    );
    const provider = new GeminiProvider(fetchMock);

    const result = await provider.verifyBackfillBatch(
      [
        { id: 'item-1', text: 'Replace furnace filter' },
        { id: 'item-2', text: 'Book dentist checkup' },
        { id: 'item-3', text: 'Schedule gutter cleaning' },
      ],
      {
        id: 'home-maintenance',
        name: 'home-maintenance',
        definition: 'Recurring upkeep, fixes, and chores around the house.',
      },
      TEST_CONFIG,
    );

    expect(result).toEqual({ matchingIds: ['item-1', 'item-3'] });

    const [, init] = fetchMock.mock.calls[0];
    const body = JSON.parse(String(init?.body));
    expect(body.generationConfig.responseMimeType).toBe('application/json');
    expect(body.generationConfig.responseSchema.required).toEqual(['matchingIds']);
  });

  it('testConnection returns ok=true with modelId on valid structured handshake', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(geminiTextResponse({ status: 'ok' }));
    const provider = new GeminiProvider(fetchMock);

    const result = await provider.testConnection(TEST_CONFIG);

    expect(result.ok).toBe(true);
    expect(result.modelId).toBe('gemini-3.5-flash-lite');
    expect(result.message).toContain('gemini-3.5-flash-lite');

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).not.toContain('key=');
    expect(new Headers(init?.headers).get('x-goog-api-key')).toBe('AIzaTestSecretKey123');
    const body = JSON.parse(String(init?.body));
    expect(body.generationConfig.responseMimeType).toBe('application/json');
    expect(body.generationConfig.responseSchema).toBeDefined();
  });

  it('testConnection fails cleanly without calling fetch when API key is empty', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const provider = new GeminiProvider(fetchMock);

    const result = await provider.testConnection({ ...TEST_CONFIG, apiKey: '   ' });

    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/API key/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [400, /400/],
    [401, /401/],
    [403, /403/],
    [404, /404/],
    [429, /429/],
  ])('testConnection returns actionable message on HTTP %i', async (status, pattern) => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({ error: { message: 'Upstream failure detail' } }, status),
    );
    const provider = new GeminiProvider(fetchMock);

    const result = await provider.testConnection(TEST_CONFIG);

    expect(result.ok).toBe(false);
    expect(result.modelId).toBe('gemini-3.5-flash-lite');
    expect(result.message).toMatch(pattern);
    expect(result.message).toContain('Upstream failure detail');
  });

  it('testConnection reports network errors clearly', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch'));
    const provider = new GeminiProvider(fetchMock);

    const result = await provider.testConnection(TEST_CONFIG);

    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/network/i);
    expect(result.message).toContain('Failed to fetch');
  });

  it('testConnection reports malformed JSON content clearly', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        candidates: [{ content: { parts: [{ text: '{not-json' }] } }],
      }),
    );
    const provider = new GeminiProvider(fetchMock);

    const result = await provider.testConnection(TEST_CONFIG);

    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/malformed json/i);
  });
});
