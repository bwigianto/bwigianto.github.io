import { afterEach, describe, expect, it, vi } from 'vitest';

class FakeWorker {
  static instances: FakeWorker[] = [];
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: ((event: MessageEvent) => void) | null = null;
  terminate = vi.fn();
  postMessage = vi.fn();

  constructor() {
    FakeWorker.instances.push(this);
  }
}

describe('embedderClient', () => {
  afterEach(() => {
    FakeWorker.instances = [];
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('clears sticky error on downloading/ready status and terminates worker on onerror', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const { embedderClient } = await import('../embedderClient');

    const promise = embedderClient.embedPassage('hello world');
    const worker = FakeWorker.instances[0];
    expect(worker).toBeDefined();

    worker.onmessage?.({
      data: { type: 'status', state: 'error', error: 'Boom' },
    } as MessageEvent);
    expect(embedderClient.getStatus()).toMatchObject({ state: 'error', error: 'Boom' });

    worker.onmessage?.({
      data: { type: 'status', state: 'downloading', progress: 10 },
    } as MessageEvent);
    expect(embedderClient.getStatus().state).toBe('downloading');
    expect(embedderClient.getStatus().error).toBeUndefined();

    worker.onmessage?.({
      data: { type: 'status', state: 'error', error: 'Second boom' },
    } as MessageEvent);
    worker.onmessage?.({
      data: { type: 'status', state: 'ready', progress: 100 },
    } as MessageEvent);
    expect(embedderClient.getStatus().state).toBe('ready');
    expect(embedderClient.getStatus().error).toBeUndefined();

    worker.onerror?.({ message: 'Fatal worker failure' } as ErrorEvent);
    await expect(promise).rejects.toThrow('Fatal worker failure');
    expect(worker.terminate).toHaveBeenCalledTimes(1);
    expect(embedderClient.getStatus()).toMatchObject({
      state: 'error',
      error: 'Fatal worker failure',
    });

    // Next embed call spawns a fresh worker instance.
    const secondPromise = embedderClient.embedPassage('retry');
    expect(FakeWorker.instances).toHaveLength(2);
    const secondWorker = FakeWorker.instances[1];
    const vec = new Float32Array([0.5, 0.5]);
    secondWorker.onmessage?.({
      data: { type: 'result', id: 2, buffer: vec.buffer },
    } as MessageEvent);
    await expect(secondPromise).resolves.toEqual(new Float32Array([0.5, 0.5]));
  });
});
