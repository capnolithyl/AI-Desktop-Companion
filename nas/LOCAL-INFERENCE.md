# Local inference (preview)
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


## Experimental Radiance profile (Qwen4)

Radiance uses the same private host-pinned OpenAI-compatible adapter and normal chat/Brain Lab pipeline as Strata. It is not a second server running inside Beholder. Only one inference engine should hold the GPU at a time. Strata remains the default when the engine variable is omitted.

1. Start Radiance locally with a validated configuration, loopback-only listener, one sequence and a 32K context. Verify health, chat, streaming/tool calls with synthetic input. Preserve unlocked memory and GPU headroom; no changes to SELinux or kernel tuning are required by this adapter.
2. Use an approved private Tailscale Serve HTTPS route to the Radiance listener; verify existing routes first. Restrict tailnet access to Beholder and use a dedicated API key if configured. Do not use Funnel. From inside the NAS container check the exact `/v1/models` endpoint before switching.
3. Save the previous Strata environment privately. In the existing NAS service environment set:
   ```dotenv
   MIKAN_INFERENCE_PROVIDER_LOCK=custom
   MIKAN_LOCAL_INFERENCE_ENGINE=radiance
   MIKAN_LOCAL_INFERENCE_BASE_URL=https://<desktop>.<tailnet>.ts.net/v1
   MIKAN_LOCAL_INFERENCE_MODEL=qwen4-35b-a3b-iq4r
   MIKAN_LOCAL_INFERENCE_CONTEXT_TOKENS=32768
   MIKAN_LOCAL_INFERENCE_API_KEY=
   ```
   Use the actual approved route and key. Recreate only the chat service after owner approval. Do not change Hindsight routing, the saved cloud connection, databases or mounts.
4. Models & providers shows the active local engine. The composer supports Off, Low, High, Extra high (Qwen4 template). Off is the default; strict structured calls use Off. Reasoning prose is not retained or shown; reported reasoning token counts are preserved. The existing SSE parser handles visible deltas and structured tool calls. Engine-reported timing and cached-token counts are included in turn traces when available; missing fields stay missing. Radiance alone gets a 300-second per-request deadline for longer uncached contexts.
5. To enable manual switching, keep `MIKAN_LOCAL_INFERENCE_MODEL` as the host default and set `MIKAN_LOCAL_INFERENCE_MODELS=gemma-4-12b-it,qwen4-35b-a3b-iq4r` after confirming both IDs on the same endpoint. Recreate the chat service once. The composer model picker and Models & providers then select among the host-approved IDs; the selection persists across restarts, and removing an ID reverts to the host default if necessary. All listed models must share the configured context limit and adapter capabilities. The endpoint, key, private provider lock, and saved cloud configuration stay pinned. Radiance controls on-demand loading/eviction; use an exclusive model group where GPU resources cannot hold both. No model is loaded merely by selecting it. A load failure is reported normally rather than silently falling back.
6. Run normal Brain Lab packs; compare exported traces privately. Live streaming, cancellation, complex tool chains and sustained stability require verification before relying on Radiance with private content. No automatic fallback or runtime engine switch is added.

Rollback: restore the previous private Strata endpoint/model/key and engine setting (`strata` or unset), restart only the chat service after approval and start Strata instead of Radiance. Existing cloud credentials and independent Hindsight settings remain unchanged.
