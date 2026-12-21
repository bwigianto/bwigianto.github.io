# Decider

Decider helps a person right-size effort on tasks and decisions, protect focused work blocks from reactive detours, and calibrate judgment over time.

## Language

### Queue & Work Items

**Queue Item**:
A unit of work or judgment tracked in Decider, either an **Execution Task** or a **Decision**.
_Avoid_: Todo, ticket, card, task (when referring to both tasks and decisions)

**Execution Task**:
A **Queue Item** whose goal is shipping a concrete deliverable against a **Good Enough Bar**.
_Avoid_: Todo, action item

**Decision**:
A **Queue Item** whose goal is choosing among candidate options under explicit stakes and **Reversibility**.
_Avoid_: Choice, dilemma

**Good Enough Bar**:
The minimum acceptable completion threshold for an **Execution Task**, defined upfront to prevent over-polishing.
_Avoid_: Acceptance criteria, definition of done

**Reversibility**:
Whether a **Queue Item** is a two-way door (cheap to undo) or a one-way door (costly or permanent).
_Avoid_: Risk level

**Parked Item**:
A **Queue Item** intentionally deferred out of today's active queue with a revisit window and an optional **Holding Reply** so it does not fracture focus.
_Avoid_: Backlog item, snoozed task

**Holding Reply**:
A short boundary message sent to an external requester acknowledging an ask and stating when it will be revisited.
_Avoid_: Auto-reply, canned response

### Timer & Calibration

**Focus Block**:
A single timed countdown dedicated to one active **Queue Item**.
_Avoid_: Sprint, work session, snap block

**Overtime Block**:
An explicit extra five-minute **Focus Block** logged as an overrun when refusing to stop at the bell.
_Avoid_: Grace period, extension

**Pulse Check**:
An interruptive post-break check-in gating the next **Focus Block** that diagnoses progress, surfaces **Drag Causes**, and prompts readjustment.
_Avoid_: Break calibration, snap cap, standup

**Drag Cause**:
The reason an active **Queue Item** is stalling beyond its budget: bigger scope, a hidden blocking **Decision**, perfectionism, or low energy.
_Avoid_: Blocker reason, delay type

**Outcome Review**:
A delayed reflection on a sealed **Decision** scoring how it turned out, actual regret, and luck-versus-process attribution.
_Avoid_: Post-mortem, retrospective

### Tagging & Taxonomy

**Tag**:
A named topic with a one-sentence definition in the **Taxonomy**, attached to **Queue Items** for filtering and pattern analysis (unifying and replacing fixed categories).
_Avoid_: Category, bucket, folder, label

**Taxonomy**:
The user's evolving collection of active **Tags** and their definitions against which **Queue Items** are classified.
_Avoid_: Category list, codebook

**Tag Assignment**:
An attachment of a **Tag** to a **Queue Item** recording whether the user or AI applied it, so user-applied tags are never overwritten by AI or backfill runs.
_Avoid_: Auto-category

**Tag Proposal**:
A candidate new **Tag** and definition discovered from a cluster of **Queue Items** that lacked a strong match in the current **Taxonomy**, awaiting user approval before backfilling older items.
_Avoid_: Suggested category, raw cluster

