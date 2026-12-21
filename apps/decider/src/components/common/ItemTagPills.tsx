import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Plus, X } from 'lucide-react';
import { useDecisions } from '../../context/DecisionContext';
import type { QueueItem } from '../../types/decision';

interface ItemTagPillsProps {
  item: QueueItem;
  isTagging?: boolean;
}

export function ItemTagPills({ item, isTagging }: ItemTagPillsProps) {
  const { tags, assignUserTag, removeTagFromItem, activeTaggingItemIds, hasLlmKey } =
    useDecisions();
  const showTagging = isTagging ?? (hasLlmKey && activeTaggingItemIds.includes(item.id));
  const [menuOpen, setMenuOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const tagById = useMemo(() => new Map(tags.map((t) => [t.id, t])), [tags]);

  const assignedIds = useMemo(
    () => new Set(item.tags.map((assignment) => assignment.tagId)),
    [item.tags],
  );

  const availableTags = useMemo(
    () => tags.filter((t) => t.active && !assignedIds.has(t.id)),
    [assignedIds, tags],
  );

  useEffect(() => {
    if (!menuOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  return (
    <div
      ref={containerRef}
      className="relative inline-flex flex-wrap items-center gap-1"
      onClick={(e) => e.stopPropagation()}
    >
      {item.tags.map((assignment) => {
        const tag = tagById.get(assignment.tagId);
        const label = tag?.name ?? assignment.tagId.replace(/^tag-/, '');
        const isUser = assignment.source === 'user';

        return (
          <span
            key={assignment.tagId}
            title={
              isUser
                ? `${tag?.definition ? `${tag.definition} — ` : ''}User-applied tag`
                : `${tag?.definition ? `${tag.definition} — ` : ''}AI-applied tag`
            }
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium leading-tight transition ${
              isUser
                ? 'border-indigo-500/35 bg-indigo-500/10 text-indigo-700 dark:border-indigo-400/35 dark:bg-indigo-500/15 dark:text-indigo-200'
                : 'border-slate-200 bg-slate-100/80 text-slate-600 dark:border-slate-700/80 dark:bg-slate-800/70 dark:text-slate-300'
            } ${tag && !tag.active ? 'opacity-65' : ''}`}
          >
            {isUser && (
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-indigo-500 dark:bg-indigo-300"
              />
            )}
            <span>{label}</span>
            <button
              type="button"
              onClick={() => void removeTagFromItem(item.id, assignment.tagId)}
              aria-label={`Remove tag ${label}`}
              className="rounded-full p-0.5 text-current opacity-60 transition hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/10"
            >
              <X className="h-2.5 w-2.5" />
            </button>
          </span>
        );
      })}

      {showTagging && (
        <span
          role="status"
          className="inline-flex items-center gap-1 rounded-full border border-indigo-400/30 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-medium leading-tight text-indigo-600 dark:border-indigo-400/30 dark:bg-indigo-500/15 dark:text-indigo-300"
        >
          <Loader2 className="h-2.5 w-2.5 animate-spin" aria-hidden="true" />
          <span>Tagging…</span>
        </span>
      )}

      <div className="relative">
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          disabled={availableTags.length === 0}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          aria-label={`Add tag to ${item.title}`}
          title={availableTags.length === 0 ? 'All active tags assigned' : 'Add tag'}
          className="inline-flex h-[19px] w-[19px] items-center justify-center rounded-full border border-dashed border-slate-300 bg-transparent text-slate-500 transition hover:border-indigo-400 hover:bg-indigo-500/10 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-600 dark:text-slate-400 dark:hover:border-indigo-400 dark:hover:text-indigo-300"
        >
          <Plus className="h-2.5 w-2.5" />
        </button>

        {menuOpen && availableTags.length > 0 && (
          <div
            role="menu"
            aria-label="Available tags"
            className="absolute left-0 top-full z-30 mt-1 w-48 rounded-xl border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
          >
            {availableTags.map((tag) => (
              <button
                key={tag.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  void assignUserTag(item.id, tag.id);
                  setMenuOpen(false);
                }}
                className="flex w-full flex-col items-start rounded-lg px-2.5 py-1.5 text-left transition hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {tag.name}
                </span>
                <span className="line-clamp-1 text-[10px] text-slate-500 dark:text-slate-400">
                  {tag.definition}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default ItemTagPills;
