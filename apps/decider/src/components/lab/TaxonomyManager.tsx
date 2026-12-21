import { useMemo, useState, type FormEvent } from 'react';
import { Check, Loader2, Pencil, Plus, Power, Sparkles, Tag as TagIcon, X } from 'lucide-react';
import { useDecisions } from '../../context/DecisionContext';
import { EmbedderStatusPill } from '../common/EmbedderStatusPill';
import { normalizeTagSlug, type Tag } from '../../types/decision';

export function TaxonomyManager() {
  const {
    items,
    tags,
    taxonomyVersion,
    embedderStatus,
    isCheckingProposals,
    upsertTag,
    toggleTagActive,
    discoverNewTagsNow,
  } = useDecisions();

  const [newName, setNewName] = useState('');
  const [newDefinition, setNewDefinition] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [proposalFeedback, setProposalFeedback] = useState<{
    message: string;
    hasCreated: boolean;
  } | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDefinition, setEditDefinition] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const tagCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      for (const assignment of item.tags) {
        counts.set(assignment.tagId, (counts.get(assignment.tagId) ?? 0) + 1);
      }
    }
    return counts;
  }, [items]);

  const activeCount = useMemo(() => tags.filter((t) => t.active).length, [tags]);
  const newSlugPreview = normalizeTagSlug(newName);
  const editSlugPreview = normalizeTagSlug(editName);

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    setCreateError(null);
    if (!newSlugPreview) {
      setCreateError('Enter a short tag name using letters or numbers.');
      return;
    }
    if (!newDefinition.trim()) {
      setCreateError('Add a concise one-sentence definition for this tag.');
      return;
    }

    setIsCreating(true);
    try {
      await upsertTag({ name: newName, definition: newDefinition });
      setNewName('');
      setNewDefinition('');
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Unable to create tag.');
    } finally {
      setIsCreating(false);
    }
  };

  const startEditing = (tag: Tag) => {
    setEditingId(tag.id);
    setEditName(tag.name);
    setEditDefinition(tag.definition);
    setEditError(null);
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditName('');
    setEditDefinition('');
    setEditError(null);
  };

  const handleSaveEdit = async (tag: Tag) => {
    setEditError(null);
    if (!editSlugPreview) {
      setEditError('Tag name must include letters or numbers.');
      return;
    }
    if (!editDefinition.trim()) {
      setEditError('Definition cannot be empty.');
      return;
    }

    setIsSavingEdit(true);
    try {
      await upsertTag({
        id: tag.id,
        name: editName,
        definition: editDefinition,
        active: tag.active,
      });
      cancelEditing();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to update tag.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleCheckProposals = async () => {
    setProposalFeedback(null);
    const result = await discoverNewTagsNow();
    setProposalFeedback({
      message: result.message,
      hasCreated: result.createdCount > 0,
    });
  };

  return (
    <div className="space-y-5">
      {/* Header Summary + Create Form */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/70">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
              <TagIcon className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Taxonomy &amp; Tags
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Define concise topics so filtering, multi-tag rollups, and manual tags stay sharp.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold tabular-nums">
            <button
              type="button"
              disabled={isCheckingProposals}
              onClick={() => void handleCheckProposals()}
              className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-500/20 disabled:opacity-60 dark:text-indigo-200 cursor-pointer"
            >
              {isCheckingProposals ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Checking…
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  Check for New Tags
                </>
              )}
            </button>
            <EmbedderStatusPill status={embedderStatus} />
            <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-emerald-700 dark:text-emerald-300">
              {activeCount} / {tags.length} active
            </span>
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              v{taxonomyVersion}
            </span>
          </div>
        </div>

        {proposalFeedback && (
          <div
            className={`mt-3 flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
              proposalFeedback.hasCreated
                ? 'border-indigo-500/30 bg-indigo-500/10 text-indigo-800 dark:text-indigo-200'
                : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200'
            }`}
          >
            <span>{proposalFeedback.message}</span>
            <button
              type="button"
              onClick={() => setProposalFeedback(null)}
              aria-label="Dismiss check feedback"
              className="rounded p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <form onSubmit={(e) => void handleCreate(e)} className="mt-4 space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
          <div className="grid gap-3 md:grid-cols-[12rem_1fr_auto] md:items-end">
            <label className="block space-y-1">
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                New Tag Name
              </span>
              <input
                type="text"
                value={newName}
                onChange={(e) => {
                  setNewName(e.target.value);
                  if (createError) setCreateError(null);
                }}
                placeholder="e.g., deep work"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:bg-slate-900"
              />
            </label>

            <label className="block space-y-1">
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                One-Sentence Definition
              </span>
              <input
                type="text"
                value={newDefinition}
                onChange={(e) => {
                  setNewDefinition(e.target.value);
                  if (createError) setCreateError(null);
                }}
                placeholder="What kinds of tasks and decisions belong under this tag?"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:bg-slate-900"
              />
            </label>

            <button
              type="submit"
              disabled={isCreating}
              className="inline-flex h-[38px] items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Tag
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              {newName.trim() ? (
                <>
                  Saved as slug:{' '}
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                    {newSlugPreview || '—'}
                  </code>
                </>
              ) : (
                'Slugs are lowercase, hyphenated, and capped at 2 words.'
              )}
            </span>
            {createError && (
              <span className="font-medium text-rose-600 dark:text-rose-400">{createError}</span>
            )}
          </div>
        </form>
      </section>

      {/* Tag Directory */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900/70">
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {tags.map((tag) => {
            const count = tagCounts.get(tag.id) ?? 0;
            const isEditing = editingId === tag.id;

            return (
              <div key={tag.id} className="py-3.5 first:pt-0 last:pb-0">
                {isEditing ? (
                  <div className="space-y-2.5 rounded-xl border border-indigo-500/30 bg-indigo-500/[0.04] p-3">
                    <div className="grid gap-2.5 sm:grid-cols-[12rem_1fr]">
                      <label className="space-y-1">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Name
                        </span>
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => {
                            setEditName(e.target.value);
                            if (editError) setEditError(null);
                          }}
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:bg-slate-900"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Definition
                        </span>
                        <input
                          type="text"
                          value={editDefinition}
                          onChange={(e) => {
                            setEditDefinition(e.target.value);
                            if (editError) setEditError(null);
                          }}
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:bg-slate-900"
                        />
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Slug preview:{' '}
                        <code className="rounded bg-white px-1.5 py-0.5 font-mono text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                          {editSlugPreview || '—'}
                        </code>
                        {editError && (
                          <span className="ml-2 font-medium text-rose-600 dark:text-rose-400">
                            {editError}
                          </span>
                        )}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={cancelEditing}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                        >
                          <X className="h-3 w-3" />
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isSavingEdit}
                          onClick={() => void handleSaveEdit(tag)}
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
                        >
                          <Check className="h-3 w-3" />
                          Save
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                            tag.active
                              ? 'border-indigo-500/30 bg-indigo-500/10 text-indigo-700 dark:text-indigo-200'
                              : 'border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          {tag.name}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {count} {count === 1 ? 'item' : 'items'}
                        </span>
                        {!tag.active && (
                          <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                            Inactive
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {tag.definition}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => startEditing(tag)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        <Pencil className="h-3 w-3" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleTagActive(tag.id)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                          tag.active
                            ? 'border-slate-200 bg-slate-50 text-slate-600 hover:border-amber-400 hover:text-amber-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-amber-300'
                            : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300'
                        }`}
                      >
                        <Power className="h-3 w-3" />
                        {tag.active ? 'Deactivate' : 'Activate'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

export default TaxonomyManager;
