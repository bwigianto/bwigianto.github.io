import { useEffect, useState } from 'react';
import { Coins, RotateCw, Sparkles, X } from 'lucide-react';

interface CoinFlipModalProps {
  isOpen: boolean;
  onClose: () => void;
  optionA: string;
  optionB: string;
  onChoose?: (chosenLabel: string) => void;
}

export function CoinFlipModal({
  isOpen,
  onClose,
  optionA,
  optionB,
  onChoose,
}: CoinFlipModalProps) {
  const [isFlipping, setIsFlipping] = useState(false);
  const [result, setResult] = useState<'A' | 'B' | null>(null);
  const [flipCount, setFlipCount] = useState(0);

  const labelA = optionA.trim() || 'Option A';
  const labelB = optionB.trim() || 'Option B';

  useEffect(() => {
    if (!isOpen) {
      setIsFlipping(false);
      setResult(null);
      setFlipCount(0);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const triggerFlip = () => {
    if (isFlipping) return;
    setIsFlipping(true);
    setResult(null);
    setFlipCount((c) => c + 1);
    window.setTimeout(() => {
      const winner: 'A' | 'B' = Math.random() < 0.5 ? 'A' : 'B';
      setResult(winner);
      setIsFlipping(false);
    }, 650);
  };

  const landedLabel = result === 'A' ? labelA : result === 'B' ? labelB : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Coin-Flip Gut Check"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <Coins className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Coin-Flip Gut Check
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Notice your instant reaction when it lands.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Close coin flip modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
          <div
            className={`rounded-xl border p-3 transition ${
              result === 'A'
                ? 'border-amber-500 bg-amber-500/10 text-amber-900 dark:text-amber-200'
                : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-300'
            }`}
          >
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Heads · A
            </div>
            <div className="mt-1 font-medium">{labelA}</div>
          </div>
          <div
            className={`rounded-xl border p-3 transition ${
              result === 'B'
                ? 'border-amber-500 bg-amber-500/10 text-amber-900 dark:text-amber-200'
                : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-300'
            }`}
          >
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Tails · B
            </div>
            <div className="mt-1 font-medium">{labelB}</div>
          </div>
        </div>

        <div className="my-6 flex flex-col items-center justify-center">
          <button
            type="button"
            onClick={triggerFlip}
            disabled={isFlipping}
            className={`relative flex h-28 w-28 flex-col items-center justify-center rounded-full border-4 transition-all duration-500 ${
              isFlipping
                ? 'animate-spin border-amber-400 bg-amber-500/20 text-amber-600 dark:text-amber-300'
                : result
                  ? 'border-amber-500 bg-gradient-to-br from-amber-400/25 to-amber-600/25 text-amber-700 shadow-lg shadow-amber-500/15 dark:text-amber-200'
                  : 'border-slate-300 bg-slate-100 text-slate-600 hover:border-amber-400 hover:bg-amber-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            <span className="text-2xl font-bold">
              {isFlipping ? '···' : result ? (result === 'A' ? 'A' : 'B') : 'FLIP'}
            </span>
            <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-widest opacity-75">
              {isFlipping ? 'Spinning' : result ? (result === 'A' ? 'Heads' : 'Tails') : 'Tap'}
            </span>
          </button>

          {landedLabel && !isFlipping && (
            <div className="mt-4 w-full rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-center">
              <div className="flex items-center justify-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                <Sparkles className="h-3.5 w-3.5" />
                Coin Landed On
              </div>
              <div className="mt-1 text-base font-bold text-slate-900 dark:text-white">
                {landedLabel}
              </div>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">
                Did you feel <strong>relieved</strong> or secretly <strong>disappointed</strong>?
                Your gut reaction is the real answer.
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={triggerFlip}
            disabled={isFlipping}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RotateCw className={`h-3.5 w-3.5 ${isFlipping ? 'animate-spin' : ''}`} />
            {flipCount > 0 ? 'Flip Again' : 'Flip Coin'}
          </button>

          <div className="flex items-center gap-2">
            {onChoose && landedLabel && (
              <button
                type="button"
                onClick={() => {
                  onChoose(landedLabel);
                  onClose();
                }}
                className="rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
              >
                Go With {result === 'A' ? 'A' : 'B'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default CoinFlipModal;
