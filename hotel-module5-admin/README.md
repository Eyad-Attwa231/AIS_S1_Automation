# Hotel Management System — local n8n

This repository contains the Module 5 React application and a local n8n Community Edition service for future workflow development. The Compose setup is deliberately local-only and does not define any workflows, Supabase credentials, or Groq credentials.

## Requirements

- Docker Desktop with Docker Compose v2.
- A local `.env.n8n` file with a unique n8n encryption key.

## One-time setup

From the repository root, create the local environment file:

```sh
cp .env.example .env.n8n
```

Edit `.env.n8n` and replace `N8N_ENCRYPTION_KEY` with a randomly generated 64-character hexadecimal value (32 random bytes). Generate it with a password manager or another secure local method that writes directly into the file rather than printing the key to the terminal. Restrict the file to its owner where supported:

```sh
chmod 600 .env.n8n
```

`.env.n8n` is git-ignored. Compose maps only `N8N_ENCRYPTION_KEY` into the n8n container; the example Vite settings in the shared template are not passed through. Keep a secure backup of `.env.n8n`: n8n needs the same key to decrypt saved credentials after restart or restore.

## Start and stop

Start n8n:

```sh
docker compose --env-file .env.n8n up -d
```

Check status or follow logs:

```sh
docker compose --env-file .env.n8n ps
docker compose --env-file .env.n8n logs -f n8n
```

Open [http://localhost:5678](http://localhost:5678). On first launch, complete n8n's owner-account setup in the browser.

Stop the service while preserving the container and data:

```sh
docker compose --env-file .env.n8n stop
```

To remove the container and network while keeping the named data volume:

```sh
docker compose --env-file .env.n8n down
```

Do not add `-v` to `down` unless you intend to permanently remove the n8n data volume. The `n8n_data` volume stores n8n's SQLite database, workflows, credentials, and local instance data. The Compose file uses `restart: unless-stopped` and binds port 5678 to loopback only.

## Import and export workflows

- **Export:** open a workflow in n8n and use its workflow menu's Download/Export option to save the workflow JSON.
- **Import:** use the editor's Import from File option and choose a workflow JSON file.
- Keep local exports under `n8n/exports/`; that directory is git-ignored. Review exports before sharing: workflow JSON can disclose internal URLs, workflow logic, and credential references. Never export credential secrets or commit credential-bearing files.

Credentials entered into n8n are encrypted in the local instance database using `N8N_ENCRYPTION_KEY`. Back up the n8n data volume and the key together using a secure method.

## How this fits the planned AI Insights flow

The intended boundary remains:

1. React calls the Supabase Edge Function `workflow-gateway` with the documented action `generate_insights` and payload `{ from, to }`.
2. The Edge Function authenticates the caller as Admin and invokes an n8n webhook server-to-server.
3. The workflow retrieves only the required hotel records, performs deterministic aggregation, and sends prepared data to a verified Groq model through n8n-managed credentials.
4. n8n returns structured insights through the Edge Function to React. React never calls n8n or Groq directly.

This Compose setup supplies only the local n8n runtime. It does not implement the workflow or Edge Function and it does not configure Supabase or Groq credentials. No database schema, RLS, or React files are changed for this setup.

`WEBHOOK_URL` is set to `http://localhost:5678/` for local n8n development. The running Docker container is published on `127.0.0.1:5678`; a hosted Supabase Edge Function cannot reach that loopback address directly.

### Existing Supabase Cloud to local n8n tunnel

The existing ngrok agent currently exposes the local n8n port over HTTPS at:

`https://rover-cage-untrimmed.ngrok-free.dev`

The current tunnel forwards to the n8n service on port `5678`. ngrok documents its assigned `ngrok-free.dev` development domain as stable across agent restarts, although requests still fail whenever the local agent or n8n container is offline. See [ngrok Domains](https://ngrok.com/docs/gateway/domains).

For the supplied Edge Function implementations, configure the Supabase Cloud secret `N8N_BASE_URL` to that HTTPS origin only. Do not append `/webhook` or a trailing slash; each function appends its own webhook route. In the Supabase Dashboard, open **Edge Functions → Secrets**, enter the key and value, and save. Supabase makes production secrets available to functions without redeploying them. See [Supabase Edge Function secrets](https://supabase.com/docs/guides/functions/secrets).

The supplied function routes are:

| Function/action | n8n webhook path |
|---|---|
| `swift-action` function, action `chat` | `/webhook/721cd4d6-5bf3-4ede-91c7-8e479e293644` |
| `workflow-gateway` action `concierge_chat` | `/webhook/hotel-m1-ai-concierge` |
| `workflow-gateway` action `booking_action` | `/webhook/hotel-m1-booking-lifecycle` |
| `workflow-gateway` action `generate_insights` | `/webhook/721cd4d6-5bf3-4ede-91c7-8e479e293644` |

The browser must continue calling Supabase functions only; it must never call this tunnel directly. Set `N8N_GATEWAY_SECRET` as a Supabase Edge Function secret and configure the same value in the existing n8n webhook gateway to validate the `x-webhook-secret` header. The n8n workflow exports are not in this repository, so the gateway's validation node and the exact n8n-side credential location still need verification. Do not rotate an existing secret until both sides can be updated together. Never put either value in a frontend environment file.

The tunnel routes to the full n8n HTTP port, which serves webhook endpoints and the editor. n8n authentication and any route restriction for the editor were not verified. Keep the editor protected and restrict public access to the webhook routes before relying on this endpoint beyond development.

## Local configuration notes

- The image is pinned to n8n `2.46.6`, the current stable release when this setup was prepared. Review n8n release notes before changing the tag.
- Docker selects the image architecture for the host; the Compose file intentionally has no `platform` override, so Apple Silicon can use the native ARM64 image when available.
- n8n uses its local SQLite database for this single-instance development setup. The named volume preserves it across container replacement.
- `N8N_ENFORCE_SETTINGS_FILE_PERMISSIONS` is enabled, and workflow nodes are blocked from reading process environment variables. Store future provider credentials in n8n credentials, not React or workflow code.
- The `qwen/qwen3.8-27b` candidate has not been verified and is not configured here. Confirm the supported Groq model ID before building the workflow.

## Decisions needed before implementing AI Insights

- The dedicated chat frontend now invokes `swift-action`, which routes action `chat` through the existing generic webhook UUID. Deploy this function separately; do not replace `workflow-gateway` or alter its `generate_insights` action.
- Decide how n8n reads Supabase data with the required least privilege and what records/fields are in scope. The gateway and workflow contracts do not define those credentials or query boundaries yet.
- Confirm the final AI response schema. The Shared Contract currently mentions summary, frequent problems, and suggestions; the five planned categories need to be reconciled with that documented response.
- Verify the Groq model ID and response format before configuring the provider credential or workflow.
- Verify the n8n webhook validates `x-webhook-secret` using the same server-side value as `N8N_GATEWAY_SECRET`.

## References

- [n8n Docker installation](https://docs.n8n.io/hosting/installation/docker/)
- [n8n Docker Compose installation](https://docs.n8n.io/deploy/host-n8n/install-options/install-using-docker-compose/)
- [n8n environment variables: deployment](https://docs.n8n.io/hosting/configuration/environment-variables/deployment/)
- [n8n environment variables: security](https://docs.n8n.io/hosting/configuration/environment-variables/security/)
- [n8n official Docker image](https://github.com/n8n-io/n8n/tree/master/docker/images/n8n)
