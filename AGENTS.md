# Mikan development principles

## Model-first language understanding

Owner directive (2026-11-24): use as little regex and conditional language-routing logic as possible, across all Mikan runtimes and future features. Prefer the LLM for intent, meaning, scope, context, ambiguity, humor, relevance, planning, memory decisions, classification and tool selection. Supply the model with clear instructions, relevant bounded evidence and a small typed result contract. Let it return no-op when nothing should happen.

Do not add keyword gates, phrase-specific exceptions, regex classifiers, hardcoded topic trees or expanding if/else chains to compensate for a semantic failure. Reproduce failures with regression scenarios; improve the shared prompt, model selection, context or contract first. Keep model decisions observable and compare actual model outputs in Brain Lab where appropriate. Do not claim mocked outputs validate a live model.

Deterministic code still owns authentication, consent, privacy boundaries, schema/type checking, exact source-quote validation, retrieval/indexing, ID and duplicate checks, permissions, transaction integrity, resource limits, rate limits and safe execution. Use straightforward deterministic logic for tasks that do not require language understanding. Keep model-generated proposals separate from trusted data/actions; never execute arbitrary model code or silently overwrite owner records. Review exceptions explicitly instead of adding hidden linguistic heuristics. Avoid broad rewrites of unrelated code without tests; migrate existing semantic heuristics incrementally.

## Workflow

GitHub is implementation source of truth; Trello tracks work. Increment the NAS package and lockfile versions together for functional releases on preview; documentation-only checkpoint changes do not need a bump. Verify the installed version, commit and backend hash. Inspect current code before changes, keep the NAS experiment isolated until tested, preserve user data and credentials, and prefer shared runtime-independent modules over duplicate UI or semantic policy.

## Mikan project handoff

Start with the [master checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/main/resume.md), then read the checkpoint for the component you are working on. Check current code, open PRs, deployed versions and relevant Trello cards.

After meaningful findings, decisions, failures, changes or verification, update the affected component checkpoints and Trello cards. For cross-component work, update each affected checkpoint and link their shared work. Update the master only when priorities, dependencies or the index change. Keep each checkpoint under 500 words. Include the last verified state, open issues, next steps and useful links. Preserve unrelated work and keep private data out of public repos.

Local checkpoint lives in `desktop-resume.md` on `main`.

## Component map

- AI-Desktop-Companion hosts Windows Tauri/React desktop work on main. Beholder is the NAS backend. Check preview for active NAS work in nas/ and the shared Pocket Mikan web UI in src/web/. Check the installed channel independently.
- Android Mikan Launcher has its own build and release cycle. See launcher/README.md and launcher/FEATURES.md on feature/mikan-launcher-v01. Keep core navigation available offline.
- Strata runs local inference on the PC. Hindsight stores conversational memory. The Dungeon holds Markdown reference material. Foundations supply private context. Keep these roles distinct and preserve approval boundaries.
- MikanOS covers themes, artwork, KDE widgets and supporting scripts. Chronomancer handles reminder issues, scheduling and notification delivery. Consult the master roadmap for private repository links and service status.

Favor local, low-overhead solutions and existing shared code. Diagnose issues through normal chat and Brain Lab replay. Avoid test-only model instructions or changing tests to conceal production failures.
