import { useState } from 'react';
import { Check, Loader2, Sparkles, X } from 'lucide-react';
import { useDecisions } from '../../context/DecisionContext';
import { normalizeTagSlug, type TagProposal } from '../../types/decision';

interface ProposalDraft {
  name: string;
  definition: string;
}

export function TagProposalBanner() {
  const { pendingTagProposals, approveTagProposal, dismissTagProposal } = useDecisions();

  const [drafts, setDrafts] = useState<Record<string, ProposalDraft>>({});
  const [busyIds, setBusyIds] = useState<Set<string>>(() => new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);

  if (pendingTagProposals.length === 0 && !feedback) {
    return null;
  }

  const getDraft = (proposal: TagProposal): ProposalDraft =>
    drafts[proposal.id] ?? {
      name: proposal.suggestedName,
      definition: proposal.suggestedDefinition,
    };

  const updateDraft = (proposal: TagProposal, patch: Partial<ProposalDraft>) => {
    const current = getDraft(proposal);
    setDrafts((prev) => ({
      ...prev,
      [proposal.id]: { ...current, ...patch },
    }));
    if (errors[proposal.id]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[proposal.id];
        return next;
      });
    }
  };

  const setProposalBusy = (id: string, busy: boolean) => {
    setBusyIds((prev) => {
      const next = new Set(prev);
      if (busy) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const handleApprove = async (proposal: TagProposal) => {
    if (busyIds.has(proposal.id)) return;
    const draft = getDraft(proposal);
    const slug = normalizeTagSlug(draft.name);
    if (!slug) {
      setErrors((prev) => ({
        ...prev,
        [proposal.id]: 'Enter a short tag slug using letters or numbers.',
      }));
      return;
    }
    if (!draft.definition.trim()) {
      setErrors((prev) => ({
        ...prev,
        [proposal.id]: 'Enter a one-sentence definition for this tag.',
      }));
      return;
    }

    setProposalBusy(proposal.id, true);
    setFeedback(null);
    setErrors((prev) => {
      const next = { ...prev };
      delete next[proposal.id];
      return next;
    });

    try {
      const result = await approveTagProposal(proposal.id, draft.name, draft.definition);
      setFeedback(result.message);
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[proposal.id];
        return next;
      });
    } catch (error) {
      setErrors((prev) => ({
        ...prev,
        [proposal.id]: error instanceof Error ? error.message : 'Unable to approve tag proposal.',
      }));
    } finally {
      setProposalBusy(proposal.id, false);
    }
  };

  const handleDismiss = async (proposal: TagProposal) => {
    if (busyIds.has(proposal.id)) return;
    setProposalBusy(proposal.id, true);
    try {
      await dismissTagProposal(proposal.id);
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[proposal.id];
        return next;
      });
    } finally {
      setProposalBusy(proposal.id, false);
    }
  };

  return (
    <section aria-label="Tag proposals" className="space-y-3">
      {feedback && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-200">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss feedback"
            className="rounded-md p-0.5 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {pendingTagProposals.map((proposal) => {
        const draft = getDraft(proposal);
        const slugPreview = normalizeTagSlug(draft.name);
        const isBusy = busyIds.has(proposal.id);
        const errorMessage = errors[proposal.id];

        return (
          <article
            key={proposal.id}
            className="rounded-2xl border border-indigo-500/30 bg-indigo-500/[0.06] p-4 shadow-sm sm:p-5 dark:border-indigo-500/35 dark:bg-indigo-950/30"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    New Tag Proposal
                  </h3>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Discovered from a cluster of similar needs-review items.
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-indigo-700 dark:text-indigo-200">
                {proposal.clusterItemIds.length} similar items
              </span>
            </div>

            <div className="mt-3.5 grid gap-3 md:grid-cols-[13rem_1fr]">
              <label className="block space-y-1">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Tag Slug (1–2 words)
                </span>
                <input
                  type="text"
                  value={draft.name}
                  disabled={isBusy}
                  onChange={(e) => updateDraft(proposal, { name: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:bg-slate-900"
                />
                <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                  Saved as:{' '}
                  <code className="rounded bg-white/80 px-1 py-0.5 font-mono text-[11px] text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                    {slugPreview || '—'}
                  </code>
                </span>
              </label>

              <label className="block space-y-1">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  One-Sentence Definition
                </span>
                <input
                  type="text"
                  value={draft.definition}
                  disabled={isBusy}
                  onChange={(e) => updateDraft(proposal, { definition: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:bg-slate-900"
                />
              </label>
            </div>

            {proposal.sampleTitles.length > 0 && (
              <div className="mt-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Sample Cluster Items
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {proposal.sampleTitles.map((title, idx) => (
                    <span
                      key={`${proposal.id}-sample-${idx}`}
                      className="rounded-lg border border-slate-200/80 bg-white/80 px-2.5 py-1 text-xs text-slate-700 dark:border-slate-700/80 dark:bg-slate-900/80 dark:text-slate-200"
                    >
                      {title}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <div className="min-h-[1rem] text-xs font-medium text-rose-600 dark:text-rose-400">
                {errorMessage}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleDismiss(proposal)}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                  Dismiss
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleApprove(proposal)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:opacity-60 cursor-pointer"
                >
                  {isBusy ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Backfilling…
                    </>
                  ) : (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Approve &amp; Backfill
                    </>
                  )}
                </button>
              </div>
            </div>
          </article>
        );
      })}
    </section>
  );
}

export default TagProposalBanner;
