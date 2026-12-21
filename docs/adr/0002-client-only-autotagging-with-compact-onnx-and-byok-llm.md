# Client-only auto-tagging with compact ONNX embeddings and BYOK LLM

Decider runs as a static GitHub Pages PWA shared with close family, with zero backend servers or shared credentials in the bundle. To power automatic **Tag** classification, few-shot retrieval, cluster-based **Tag Proposal** discovery, and historical backfill, we run `Snowflake/snowflake-arctic-embed-xs` (`q8` ONNX, ~23 MB, 384-dim) lazily inside a Web Worker via `@huggingface/transformers` and call `gemini-3.5-flash-lite` directly from the browser using each family member's restricted Bring-Your-Own-Key (BYOK) stored only in local IndexedDB. This preserves `$0` static hosting and `$0`/offline vector computation while staying safely within mobile Safari memory limits.

## Considered Options

- **`EmbeddingGemma` (`embeddinggemma-300m` / `embeddinggemma-2`) in-browser ONNX**: Runs 100% locally, but requires a ~350–400+ MB model download per device and risks exceeding iOS Safari Web Worker memory limits on mobile phones.
- **Cloud Embedding API (`gemini-embedding-001`)**: Requires 0 MB model download and negligible token cost, but makes similarity search and clustering dependent on network calls and an active API key even for purely local vector operations.
- **Backend proxy (Cloudflare Worker + database)**: Hides API keys server-side, but introduces authentication, operational maintenance, and a remote store for personal task and decision data.

## Consequences

- Persisted embeddings in IndexedDB are bound to `Snowflake/snowflake-arctic-embed-xs` (`384`-dim `CLS`-pooled normalized vectors); swapping embedding models later requires re-embedding stored **Queue Items** locally.
- JSON workspace backups must always strip the user's BYOK API key, and issued family keys should enforce Generative Language API scope, HTTP referrer origin restrictions, and a project budget cap.
