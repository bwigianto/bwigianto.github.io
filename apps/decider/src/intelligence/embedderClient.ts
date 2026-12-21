import { QUERY_PREFIX } from './vectors';

export type EmbedderState = 'idle' | 'downloading' | 'ready' | 'error' | 'unavailable';

export interface EmbedderStatus {
  state: EmbedderState;
  progress?: number;
  error?: string;
  embeddedCount: number;
  totalCount: number;
}

export interface EmbedderClient {
  embedPassage(text: string): Promise<Float32Array>;
  embedQuery(text: string): Promise<Float32Array>;
  getStatus(): EmbedderStatus;
  subscribeStatus(cb: (status: EmbedderStatus) => void): () => void;
}

type WorkerResponse =
  | {
      type: 'status';
      state: 'idle' | 'downloading' | 'ready' | 'error';
      progress?: number;
      error?: string;
    }
  | {
      type: 'result';
      id: number;
      buffer: ArrayBuffer;
    }
  | {
      type: 'error';
      id: number;
      error: string;
    };

interface PendingRequest {
  resolve: (vector: Float32Array) => void;
  reject: (error: Error) => void;
}

function createUnavailableError(): Error {
  return new Error('Local embedding Web Worker is unavailable in this environment.');
}

function createEmbedderClient(): EmbedderClient {
  const isWorkerSupported = typeof Worker !== 'undefined';

  let status: EmbedderStatus = {
    state: isWorkerSupported ? 'idle' : 'unavailable',
    embeddedCount: 0,
    totalCount: 0,
  };

  let worker: Worker | null = null;
  let nextId = 1;
  const pending = new Map<number, PendingRequest>();
  const listeners = new Set<(status: EmbedderStatus) => void>();

  const emitStatus = (patch: Partial<EmbedderStatus>) => {
    status = {
      state: patch.state ?? status.state,
      progress: 'progress' in patch ? patch.progress : status.progress,
      error: 'error' in patch ? patch.error : status.error,
      embeddedCount: patch.embeddedCount ?? status.embeddedCount,
      totalCount: patch.totalCount ?? status.totalCount,
    };
    const snapshot = { ...status };
    for (const cb of listeners) {
      cb(snapshot);
    }
  };

  const rejectAllPending = (error: Error) => {
    for (const req of pending.values()) {
      req.reject(error);
    }
    pending.clear();
  };

  const ensureWorker = (): Worker | null => {
    if (!isWorkerSupported) {
      if (status.state !== 'unavailable') {
        emitStatus({ state: 'unavailable', progress: undefined, error: undefined });
      }
      return null;
    }

    if (worker) {
      return worker;
    }

    try {
      const instance = new Worker(new URL('./embedder.worker.ts', import.meta.url), {
        type: 'module',
      });

      instance.onmessage = (event: MessageEvent<WorkerResponse>) => {
        const msg = event.data;
        if (!msg) return;

        if (msg.type === 'status') {
          const shouldClearError =
            (msg.state === 'downloading' || msg.state === 'ready') && msg.error === undefined;
          emitStatus({
            state: msg.state,
            progress: msg.progress,
            error: shouldClearError ? undefined : msg.error,
          });
          return;
        }

        const req = pending.get(msg.id);
        if (!req) return;
        pending.delete(msg.id);

        if (msg.type === 'result') {
          req.resolve(new Float32Array(msg.buffer));
        } else if (msg.type === 'error') {
          req.reject(new Error(msg.error));
        }
      };

      instance.onerror = (event) => {
        const message = event.message || 'Local embedding worker failed to load.';
        emitStatus({ state: 'error', progress: undefined, error: message });
        rejectAllPending(new Error(message));
        instance.terminate();
        worker = null;
      };

      instance.onmessageerror = () => {
        const message = 'Local embedding worker message deserialization failed.';
        emitStatus({ state: 'error', progress: undefined, error: message });
        rejectAllPending(new Error(message));
      };

      worker = instance;
      return worker;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      emitStatus({ state: 'unavailable', progress: undefined, error: message });
      return null;
    }
  };

  const embedPassage = (text: string): Promise<Float32Array> => {
    const activeWorker = ensureWorker();
    if (!activeWorker) {
      return Promise.reject(createUnavailableError());
    }

    const id = nextId;
    nextId += 1;

    return new Promise<Float32Array>((resolve, reject) => {
      pending.set(id, { resolve, reject });
      try {
        activeWorker.postMessage({ type: 'embed', id, text });
      } catch (error) {
        pending.delete(id);
        const err = error instanceof Error ? error : new Error(String(error));
        emitStatus({ state: 'error', progress: undefined, error: err.message });
        reject(err);
      }
    });
  };

  const embedQuery = (text: string): Promise<Float32Array> => {
    return embedPassage(`${QUERY_PREFIX}${text}`);
  };

  const getStatus = (): EmbedderStatus => ({ ...status });

  const subscribeStatus = (cb: (nextStatus: EmbedderStatus) => void): (() => void) => {
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  };

  return {
    embedPassage,
    embedQuery,
    getStatus,
    subscribeStatus,
  };
}

export const embedderClient = createEmbedderClient();
