# Mikan development principles

## Model-first language understanding

Owner directive (2026-11-24): use as little regex and conditional language-routing logic as possible, across all Mikan runtimes and future features. Prefer the LLM for intent, meaning, scope, context, ambiguity, humor, relevance, planning, memory decisions, classification and tool selection. Supply the model with clear instructions, relevant bounded evidence and a small typed result contract. Let it return no-op when nothing should happen.

Do not add keyword gates, phrase-specific exceptions, regex classifiers, hardcoded topic trees or expanding if/else chains to compensate for a semantic failure. Reproduce failures with regression scenarios; improve the shared prompt, model selection, context or contract first. Keep model decisions observable and compare actual model outputs in Brain Lab where appropriate. Do not claim mocked outputs validate a live model.

Deterministic code still owns authentication, consent, privacy boundaries, schema/type checking, exact source-quote validation, retrieval/indexing, ID and duplicate checks, permissions, transaction integrity, resource limits, rate limits and safe execution. Use straightforward deterministic logic for tasks that do not require language understanding. Keep model-generated proposals separate from trusted data/actions; never execute arbitrary model code or silently overwrite owner records. Review exceptions explicitly instead of adding hidden linguistic heuristics. Avoid broad rewrites of unrelated code without tests; migrate existing semantic heuristics incrementally.

## Workflow

GitHub is implementation source of truth; Trello tracks work. Inspect current code before changes, keep the NAS experiment isolated until tested, preserve user data and credentials, and prefer shared runtime-independent modules over duplicate UI or semantic policy.

## Mikan project handoff

Start each session by reading the [current resume.md on main](https://github.com/capnolithyl/AI-Desktop-Companion/blob/main/resume.md) and the Mikan master roadmap on the AI Desktop Companion Trello board. Check the relevant repository, branch, open PRs and deployed version before editing. GitHub records implementation. Trello records priorities, decisions and verification. Update existing cards before creating new ones.

After a meaningful finding, decision, failed approach, implementation, deployment, validation or handoff, refresh the canonical resume.md on main in the same session. Re-read the latest copy before writing, preserve concurrent work and verify the saved result. If access is blocked, state what remains unsaved. Skip unchanged or purely conversational turns.

Keep the checkpoint under 500 words. Replace stale text. Include date, active goal, last verified state, unresolved failures, next concrete checks and a few paths or links. Separate observed facts from hypotheses, merged code from installed builds, and automated tests from live evidence. Leave history in Git and Trello. Never commit personal records, raw diagnostics, private infrastructure details or credentials.

## Component map

- AI-Desktop-Companion hosts Windows Tauri/React desktop work on main. Beholder is the NAS backend. Check preview for active NAS work in nas/ and the shared Pocket Mikan web UI in src/web/. Check the installed channel independently.
- Android Mikan Launcher has its own build and release cycle. See launcher/README.md and launcher/FEATURES.md on feature/mikan-launcher-v01. Keep core navigation available offline.
- Strata runs local inference on the PC. Hindsight stores conversational memory. The Dungeon holds Markdown reference material. Foundations supply private context. Keep these roles distinct and preserve approval boundaries.
- MikanOS covers themes, artwork, KDE widgets and supporting scripts. Chronomancer handles reminder issues, scheduling and notification delivery. Consult the master roadmap for private repository links and service status.

Favor local, low-overhead solutions and existing shared code. Diagnose issues through normal chat and Brain Lab replay. Avoid test-only model instructions or changing tests to conceal production failures.
