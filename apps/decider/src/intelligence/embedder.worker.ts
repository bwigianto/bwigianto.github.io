import {
  env,
  pipeline,
  type FeatureExtractionPipeline,
  type ProgressInfo,
} from '@huggingface/transformers';

type WorkerRequest = {
  type: 'embed';
  id: number;
  text: string;
};

type WorkerStatusState = 'idle' | 'downloading' | 'ready' | 'error';

type WorkerResponse =
  | {
      type: 'status';
      state: WorkerStatusState;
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

interface WorkerScope {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerResponse, transfer?: Transferable[]): void;
}

const workerSelf = self as unknown as WorkerScope;

const MODEL_NAME = 'Snowflake/snowflake-arctic-embed-xs';

env.allowLocalModels = false;

let extractorPromise: Promise<FeatureExtractionPipeline> | null = null;

function postStatus(state: WorkerStatusState, progress?: number, error?: string): void {
  const message: WorkerResponse = { type: 'status', state };
  if (progress !== undefined) message.progress = progress;
  if (error !== undefined) message.error = error;
  workerSelf.postMessage(message);
}

function getExtractor(): Promise<FeatureExtractionPipeline> {
  if (!extractorPromise) {
    postStatus('downloading', 0);

    let sawTotalProgress = false;
    let lastPercent = -1;
    const fileTotals = new Map<string, { loaded: number; total: number }>();

    const handleProgress = (info: ProgressInfo) => {
      if (info.status === 'progress_total') {
        sawTotalProgress = true;
        const percent = Math.round(Math.min(100, Math.max(0, info.progress)));
        if (percent !== lastPercent) {
          lastPercent = percent;
          postStatus('downloading', percent);
        }
        return;
      }

      if (info.status === 'progress' && !sawTotalProgress) {
        if (info.total > 0) {
          fileTotals.set(info.file, { loaded: info.loaded, total: info.total });
          let loadedSum = 0;
          let totalSum = 0;
          for (const entry of fileTotals.values()) {
            loadedSum += entry.loaded;
            totalSum += entry.total;
          }
          const percent = Math.round(
            Math.min(100, Math.max(0, (loadedSum / totalSum) * 100)),
          );
          if (percent !== lastPercent) {
            lastPercent = percent;
            postStatus('downloading', percent);
          }
        } else {
          const percent = Math.round(Math.min(100, Math.max(0, info.progress)));
          if (percent !== lastPercent) {
            lastPercent = percent;
            postStatus('downloading', percent);
          }
        }
      }
    };

    extractorPromise = pipeline('feature-extraction', MODEL_NAME, {
      dtype: 'q8',
      progress_callback: handleProgress,
    })
      .then((instance) => {
        postStatus('ready', 100);
        return instance;
      })
      .catch((error: unknown) => {
        extractorPromise = null;
        const message = error instanceof Error ? error.message : String(error);
        postStatus('error', undefined, message);
        throw error;
      });
  }

  return extractorPromise;
}

workerSelf.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  if (!req || req.type !== 'embed') {
    return;
  }

  try {
    const extractor = await getExtractor();
    const output = await extractor(req.text, { pooling: 'cls', normalize: true });
    const vector = new Float32Array(output.data as ArrayLike<number>);
    workerSelf.postMessage(
      { type: 'result', id: req.id, buffer: vector.buffer },
      [vector.buffer],
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    workerSelf.postMessage({ type: 'error', id: req.id, error: message });
  }
};
