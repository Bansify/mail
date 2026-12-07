# Bansify ecosystem map

**Purpose:** durable cross-repository context for work in `Bansify/mail`. Read this before changing an integration that mentions Accounts, Drive, Browser, Notes, or another Bansify product.

**Snapshot date:** 2026-12-07 (UTC). This document describes repository source and documented architecture, not proof that a production deployment is current. Product code and deployment state can change independently.

## Evidence and scope

This Arena checkout contains only `Bansify/mail`, at `15a0800ac789195ca0b15dcb5fcb050d0c07565`. The sibling repositories below were reviewed read-only through their public GitHub `main` source; they are not checked out here and were not modified. Re-check the cited files and current branch before relying on a contract. Live Cloudflare configuration, secrets, DNS, email routing, and runtime behavior were not inspected.

| Repository | Source revision reviewed | What was checked |
|---|---|---|
| [Bansify/accounts](https://github.com/Bansify/accounts) | `0be3e4b275bc` | README, architecture, Mail contract, OAuth and shared account-menu source |
| [Bansify/mail](https://github.com/Bansify/mail) | `15a0800ac789` | Current checkout, `README.md`, `AGENTS.md`, `PLAN.md`, `HANDOVER.md`, `docs/MAIL.md`, `docs/SETUP.md`, native API and embed contract |
| [Bansify/drive](https://github.com/Bansify/drive) | `88843851155c` | README, Worker auth/bootstrap/vault/share routes, embed and deployment docs |
| [Bansify/browser](https://github.com/Bansify/browser) | `4afad743d518` | README, architecture, roadmap, OAuth/account provider, sync client and ViewModel wiring |
| [Bansify/browserweb](https://github.com/Bansify/browserweb) | `a08c2affd7d5` | Official website README and Worker source/deployment docs; this repo also contains Browser sync/backup API code |
| [Bansify/notes](https://github.com/Bansify/notes) | `81eacc8bfa13` | README, API/auth/sync descriptions and Worker source |
| [Bansify/docs](https://github.com/Bansify/docs) | `424b6f719288` | Developer portal README and its stated coverage boundaries |
| [Bansify/mailapp](https://github.com/Bansify/mailapp) | Read-only README snapshot | Android Mail client integration overview |

The revision identifiers are provenance, not promises that these are still the latest commits. The source documentation itself contains stale or conflicting status statements; see [Known documentation drift](#known-documentation-drift).

## One-screen architecture

```text
                         ┌─────────────────────────────┐
                         │ Bansify Accounts            │
                         │ accounts.bansify.com        │
                         │ api.bansify.com + D1         │
                         │ identity, sessions, OAuth,   │
                         │ shared account-menu widget  │
                         └──────────────┬──────────────┘
                                        │ cookie SSO / OAuth 2.0 + PKCE
              ┌─────────────────────────┼───────────────────────────┐
              │                         │                           │
      ┌───────▼────────┐       ┌────────▼────────┐         ┌────────▼────────┐
      │ Mail            │       │ Drive           │         │ Notes           │
      │ Pages + Worker  │       │ Pages + Worker  │         │ Pages + Worker  │
      │ own D1: mail    │       │ own D1: drive   │         │ own D1: notes   │
      └───────┬────────┘       └────────┬────────┘         └────────┬────────┘
              │                         │                           │
       mailapp (Android)        Telegram MTProto             local-first web app
                                        │
                                        │
                         ┌──────────────▼──────────────┐
                         │ Bansify Browser (Android)   │
                         │ OAuth + local browser data  │
                         │ browserweb owns site +     │
                         │ sync/backup Worker code    │
                         └─────────────────────────────┘
```

**Boundary:** Accounts is the identity authority; it is not a shared application database. Mail, Drive, Notes, and Browser each have their own data paths and storage. A sibling app must use its documented HTTP/OAuth contract, not query another app's D1 database.

## Product and repository map

### Accounts — identity and shared SSO

- Repository: [Bansify/accounts](https://github.com/Bansify/accounts); browser UI is static Pages content and the API is a Cloudflare Worker backed by its own D1 database.
- Public surfaces documented in source: `accounts.bansify.com` for sign-in/UI and `api.bansify.com` for server-side API calls.
- Owns user identity, sessions, account recovery/profile, Google identity linking, optional MFA/passkeys, OAuth 2.0 + S256 PKCE, first-party client policy, and the multi-account browser session slots.
- The multi-account session design supports up to six account slots (`a`–`f`), `/u/0`…`/u/5` tab selection and HttpOnly parent-domain cookies. Do not copy credentials into client storage.
- Hosts the shared account menu at `web/widget/account-menu.js`. Consumers pass account data and callbacks; account switching/sign-out remain Accounts API operations mediated by each host app.
- Mail contract to preserve: [Accounts `docs/MAIL_INTERNAL.md`](https://github.com/Bansify/accounts/blob/main/docs/MAIL_INTERNAL.md). The contract specifies the internal username lookup, cookie forwarding, multi-account routes and same-zone Worker routing constraint.
- Current Mail server-to-server base is `https://api.bansify.com`; browser-facing sign-in links use `https://accounts.bansify.com`. A server Worker calling the Pages host can hit HTML instead of the Accounts Worker. Do not swap these origins casually.

### Mail — webmail and email API

- Repository: this checkout, [Bansify/mail](https://github.com/Bansify/mail); product URL: `https://mail.bansify.com`.
- Web app: React/Vite PWA in `src/`. Same-origin `/api/*` calls go to the Mail Cloudflare Worker in `worker/`.
- Data: Mail-owned Cloudflare D1 database `mail`, accessed only by the Worker. It does not read Accounts D1. Message ownership is scoped by username.
- Identity: cookie SSO for the web app via Accounts `/api/auth/me`; OAuth bearer verification for native clients via Accounts `/api/oauth/userinfo`. Inbound recipient existence is verified with Accounts `/api/internal/usernames/:username` using the shared internal secret. Never infer a valid user when that lookup fails.
- Email body data and retention belong to Mail. Outbound provider is pluggable (Resend default; Cloudflare Email Sending optional); inbound uses Cloudflare Email Routing. Attachments currently retain metadata, not bytes.
- Android client is a separate repository, [Bansify/mailapp](https://github.com/Bansify/mailapp), package `com.bansify.mail`. It uses Accounts OAuth/PKCE and the Mail Worker REST API; it is not built from this repository's `android/` directory, which contains the web app's wrapper/TWA configuration.
- Mail's integration docs: [`MAIL.md`](MAIL.md), [`NATIVE_API.md`](NATIVE_API.md), [`SENDING.md`](SENDING.md), [`SETUP.md`](SETUP.md), [`EMBED_MODE.md`](EMBED_MODE.md).

### Drive — web storage backed by Telegram

- Repository: [Bansify/drive](https://github.com/Bansify/drive); product URL: `https://drive.bansify.com`.
- Web client uses `@mtcute/web` and streams file bytes between the browser and Telegram MTProto data centers. Do not describe the D1 database as the file-bytes store.
- Drive Worker and its own D1 database hold identity-linked metadata, encrypted Telegram/MTProto session vault state and share-link metadata. The Worker verifies Accounts identity over HTTP and forwards rotated cookies.
- Vault encryption in source uses versioned HKDF-SHA-256 + AES-256-GCM. The production master key must be stored as a Cloudflare Worker secret (`DRIVE_ENCRYPTION_KEY`); the D1 fallback key is not equivalent protection against a database dump.
- Documented routes include `/api/drive/bootstrap`, `/api/drive/vault` (GET/PUT/DELETE), and `/api/drive/shares` (POST) plus public share retrieval. See Drive `README.md` and `worker/src/index.ts` before relying on exact details.
- Drive has its own embed-mode contract for Bansify Browser: `https://drive.bansify.com/?embed=1` hides Drive-owned chrome. Mail has its own, independent implementation described below.

### Browser — Android browser and web/API companion

- Android app repository: [Bansify/browser](https://github.com/Bansify/browser), Kotlin + Jetpack Compose. It is a local browser; browsing does not require an account.
- The reviewed source contains `RealBansifyAccountProvider`, an Accounts OAuth/PKCE flow, encrypted token storage, a `SyncEngine`, and an API client. Do not rely on older README/roadmap language that calls the account feature a placeholder without checking the current source.
- Browser sync client points at `https://api.browser.bansify.com`. The client documents only bookmarks, open tabs and already-encrypted credentials leaving the device; browsing history is intentionally not synced. Verify the current sync contract and privacy behavior before changing it.
- The Android app's web-based service surface can open product sites in a chrome-less container. Product web apps cooperate through `?embed=1`; their headers/sidebar/search rows must be marked and hidden as specified by each product's embed docs.
- Separate repository: [Bansify/browserweb](https://github.com/Bansify/browserweb) is the Browser website/download surface and also contains the Worker source for Browser sync/backup APIs. Do not assume all Browser backend code lives in `Bansify/browser`.
- Browser source docs: [architecture](https://github.com/Bansify/browser/blob/main/docs/ARCHITECTURE.md), [build](https://github.com/Bansify/browser/blob/main/docs/BUILD.md), [roadmap](https://github.com/Bansify/browser/blob/main/docs/ROADMAP.md), and [browserweb Worker README](https://github.com/Bansify/browserweb/blob/main/worker/README.md).

### Notes — adjacent account-backed product

- Repository: [Bansify/notes](https://github.com/Bansify/notes); product URL: `https://notes.bansify.com`.
- README describes a local-first web notes app, a separate Worker/D1 database, OAuth/PKCE with Accounts, per-tab account selection, and push/pull sync with cursors/tombstones.
- Treat its API, schema, and retention as Notes-owned. Its stated domain-specific scopes and API paths are not interchangeable with Mail's.
- Notes repo says its Worker can be reached through `api.notes.bansify.com` and optionally same-origin `/api/*`; confirm current config before changing a consumer.

### Other repositories in the public Bansify inventory

This is a directory, not a full code review. The product roles below come from GitHub repository descriptions; inspect each repo before editing or treating a description as an API contract.

| Area | Repository | Role indicated by repository description |
|---|---|---|
| Product directory / public site | [bansify](https://github.com/Bansify/bansify) | Official Bansify product directory and website |
| Developer docs | [docs](https://github.com/Bansify/docs) | Curated source-based documentation portal; it explicitly does not claim exhaustive coverage |
| Billing / entitlements | [pay](https://github.com/Bansify/pay) | Shared payments, subscriptions and entitlement service |
| Store | [store](https://github.com/Bansify/store), [storeapp](https://github.com/Bansify/storeapp), [storefiles](https://github.com/Bansify/storefiles) | Store API/web surfaces, Android client and release/static files |
| Files | [files](https://github.com/Bansify/files), [filesweb](https://github.com/Bansify/filesweb) | Android file manager and web surface |
| AI | [ai](https://github.com/Bansify/ai), [aiapp](https://github.com/Bansify/aiapp) | AI Studio web/API and Android client |
| Communications | [meet](https://github.com/Bansify/meet), [tubeapp](https://github.com/Bansify/tubeapp), [indogram](https://github.com/Bansify/indogram), [indogramapp](https://github.com/Bansify/indogramapp) | Meet, Tube and IndoGram clients |
| Android platform | [computer](https://github.com/Bansify/computer), [launcher](https://github.com/Bansify/launcher), [bansifywrap](https://github.com/Bansify/bansifywrap), [icons](https://github.com/Bansify/icons), [design](https://github.com/Bansify/design) | TV/desktop shell, launcher, TWA library, icon assets and design system |
| Other | [remotedesk](https://github.com/Bansify/remotedesk), [photosapp](https://github.com/Bansify/photosapp), [gitplus](https://github.com/Bansify/gitplus), [iconmaker](https://github.com/Bansify/iconmaker), [keystore](https://github.com/Bansify/keystore) | Separate products/tools; inspect their repositories for current behavior |

## Cross-product contracts and safety rules

| Concern | Rule for Mail work |
|---|---|
| Identity source | Accounts only. Never invent a local account, password flow, or profile authority in Mail. |
| Database boundary | Use the owning product API. Mail must never connect to Accounts, Drive, Notes or Browser D1 directly. |
| Web SSO | Keep session cookies HttpOnly and parent-domain scoped; forward only the documented Accounts cookie names. Never log or paste cookie/token values. |
| Accounts origins | Server-side calls use `AUTH_HUB_URL` (`api.bansify.com`); browser links use `AUTH_SIGNIN_URL` (`accounts.bansify.com`). Preserve this separation. |
| OAuth | Native access tokens must be audience/client-bound and carry the required product scope. A valid token for another app is not authorization for Mail. |
| Account selector | Each tab can target one of up to six accounts. Keep `/u/<n>/`, `authuser` headers and per-account caches aligned; clear private caches before showing a switched account. |
| Shared widget | Load the Accounts-owned widget using the origin returned by the session. Keep Mail callbacks as the authority for Mail state; fallback UI is only for widget load failure. |
| Private caching | Do not cache `/api/*` in the service worker, browser storage or shared caches. Account-specific rows must never cross users. |
| Email content | Treat incoming HTML as untrusted; preserve the sandboxed reader and CSP. Do not relax iframe flags casually. |
| Browser embed | Preserve `?embed=1` behavior. New Mail chrome must be marked `data-browser-chrome` or it can double-stack inside Bansify Browser. |
| Deployment | A source merge/build is not proof of a Cloudflare Pages/Worker deployment. Verify Pages and Worker independently with owner-approved checks. |
| Secrets | Never put secrets in this doc, the repository, prompts, URLs, screenshots or chat. Use the owning service's secret manager. |

## Mail ↔ Accounts / Browser integration quick reference

- Web sign-in: Mail Worker calls Accounts `/api/auth/me`; when truly signed out Mail returns a 401 with a sign-in URL. Misroutes, HTML, redirects and upstream failures must remain service errors (normally 503), not false sign-outs.
- Inbound address validation: Mail Worker calls Accounts `/api/internal/usernames/:username` with its private internal token. Unknown username is rejected; lookup failure is retryable. Keep Email Routing disabled until the live endpoint and mail domain are verified by the owner.
- Shared account menu: loaded from the Accounts web origin in the session payload. Mail supplies the account state, unread badges, `/u/<n>/` links and Mail-specific action handlers.
- Native Mail: `Bansify/mailapp` uses a public PKCE OAuth client and the Mail API; the browser web app uses cookie SSO, not bearer tokens.
- Browser embed: Browser opens Mail with `?embed=1`; Mail hides its own top chrome/sidebar before first render. Do not remove or build-gate this contract.
- No direct Mail↔Drive data sharing is documented. They share identity, not mailboxes, files, databases or access tokens.

## Known documentation drift

1. Mail `PLAN.md` previously said the Accounts multi-account service was blocked, while the reviewed Accounts `main` source includes six-slot cookies, account routes and the shared widget. The source implementation exists; a live production check is a separate question.
2. Mail `README.md`/`PLAN.md` previously said there was no restore-from-Trash support, while the Worker API accepts restore-to-Inbox and the Android Mail contract uses it. The web Mail UI still has no visible restore action in the reviewed source. This distinction is now recorded in Mail docs.
3. Mail `HANDOVER.md` had an October 23 date despite a December 7 UI change in `TASK.md`; refresh its summary and do not treat old test counts or deployment notes as current proof.
4. Browser README/architecture/roadmap disagree with the reviewed Android source: the source has a real OAuth provider and sync client, while older docs call the account flow a placeholder or future work. Confirm runtime and deployment before claiming the feature is live.
5. Drive and Browser product naming varies between legacy “Gothwad” and “Bansify” in source/docs. Preserve identifiers, URLs and contracts unless the owning repository has coordinated a rename.

## How to keep this map useful

- Before a cross-repo task, read this file plus the owning repo's current README, `AGENTS.md`, architecture/API contract, and newest handover/plan.
- Record the exact source revision when reviewing a sibling repo. Update the revision table and the specific relationship described here; do not copy secrets, credentials, production user data or private deployment details.
- If source, docs and production disagree, record the discrepancy and ask for an authorized live verification. Do not guess which is deployed.
- This is a Mail-side orientation, not a replacement for each product's own engineering rules or API documentation.
