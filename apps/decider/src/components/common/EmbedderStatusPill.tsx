import { AlertCircle, CheckCircle2, CircleDashed, Loader2, WifiOff } from 'lucide-react';
import type { EmbedderStatus } from '../../intelligence/embedderClient';

interface EmbedderStatusPillProps {
  status: EmbedderStatus;
}

export function EmbedderStatusPill({ status }: EmbedderStatusPillProps) {
  const { state, progress, error, embeddedCount, totalCount } = status;

  let label = 'Idle';
  let toneClass =
    'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300';
  let icon = <CircleDashed className="h-3 w-3 shrink-0" />;

  if (state === 'downloading') {
    label = progress !== undefined ? `Downloading ${progress}%` : 'Downloading…';
    toneClass =
      'border-indigo-500/30 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300';
    icon = <Loader2 className="h-3 w-3 shrink-0 animate-spin" />;
  } else if (state === 'ready') {
    label = 'Ready';
    toneClass =
      'border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
    icon = <CheckCircle2 className="h-3 w-3 shrink-0" />;
  } else if (state === 'unavailable') {
    label = 'Unavailable';
    toneClass =
      'border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-400';
    icon = <WifiOff className="h-3 w-3 shrink-0" />;
  } else if (state === 'error') {
    label = 'Error';
    toneClass =
      'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300';
    icon = <AlertCircle className="h-3 w-3 shrink-0" />;
  }

  return (
    <span
      title={error || 'Local search model (snowflake-arctic-embed-xs-q8)'}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold tabular-nums ${toneClass}`}
    >
      {icon}
      <span>Local search: {label}</span>
      <span className="opacity-75">
        · {embeddedCount}/{totalCount}
      </span>
    </span>
  );
}

export default EmbedderStatusPill;
