# Local Strata inference (preview)
This is an opt-in host-pinned variant of the existing OpenAI-compatible adapter. It is not a migration of SQLite, Hindsight, or Dungeon. The existing Arli lock and saved cloud settings stay unchanged by default. Do not use private content until the endpoint, tool calling and streaming are tested with synthetic data.

On the desktop, run Strata bound to localhost (port 8080). First check Tailscale Serve status, then expose that local port with Tailscale Serve HTTPS only; never Funnel. Restrict access to the Beholder node in tailnet policy. Verify the exact URL from inside the Mikan container using an ordinary TLS-verifying request to /v1/models. If the endpoint requires a key use a dedicated Strata credential, not an existing cloud key. Tailscale authentication and ACLs are necessary when Strata has no API key.

After the smoke test, configure the existing private NAS service environment:
```dotenv
MIKAN_INFERENCE_PROVIDER_LOCK=custom
MIKAN_LOCAL_INFERENCE_BASE_URL=https://<desktop>.<tailnet>.ts.net/v1
MIKAN_LOCAL_INFERENCE_MODEL=qwen4-35b-a3b-ud-q4_k_xl
MIKAN_LOCAL_INFERENCE_API_KEY=
```
Recreate only Mikan using the existing deployment's Compose configuration, preserving mounts and database. Do not commit real values or credentials. The host-configured exact model and endpoint cannot be edited through browser settings. Local requests do not use Arli's single-generation guard, but the NAS still serializes foreground chat and prioritizes it over its own background workers. Strata controls GPU concurrency; two slots are experimental. Existing private Foundation and web approval boundaries remain; an offline desktop produces an error, not an automatic cloud fallback. TLS errors are never bypassed.

Hindsight's independent LLM and embedding/retrieval services are NOT switched by this change. Pause its background processing before a local-only trial if avoiding all cloud requests is required. Inspect its live image/configuration without dumping secrets; migrate only its LLM URL/model after a synthetic retain/recall test, preserving the database, banks, embeddings and reranker. Do not claim fully offline memory processing until this is validated. Existing Hindsight operations can be in flight.

Rollback: stop local inference or restore MIKAN_INFERENCE_PROVIDER_LOCK=arli and recreate the existing Mikan service. The latter explicitly permits routing private context to the previously approved Arli model; use only with owner approval. Saved custom cloud settings are not overwritten. No automatic model startup/unloading or vision is introduced here.
