# HANDOVER.md - where this repository stands

Last updated: 2026-12-13. Read this first, then `AGENTS.md` and `docs/BANSIFY_ECOSYSTEM.md` before cross-repository work.

## Current snapshot - 2026-12-13

- Outbound mail now goes through **Brevo**, not Resend. `worker/src/send/resend.ts` was replaced
  by `brevo.ts` (Brevo v3 SMTP API, `api-key` header, `{sender,to,cc,bcc}` contact objects,
  `messageId` response). `MAIL_SEND_PROVIDER = "brevo" | "cloudflare"`, unset auto-detects the
  Brevo key first. The secret is `BREVO_API_KEY`; `RESEND_API_KEY` no longer exists on this Worker.
- Owner decision behind the split: **Accounts keeps Resend** (security/recovery emails),
  **Mail moves to Brevo**, one vendor per product. Docs: `docs/SENDING.md`, `docs/SETUP.md`.
- Before this ships: create a Brevo API key, authenticate `bansify.com` in Brevo (SPF/DKIM in
  Cloudflare DNS), `npx wrangler secret put BREVO_API_KEY`, deploy, verify `/api/health` shows
  `send.provider: "brevo"`, then send one real test mail and delete the old `RESEND_API_KEY` secret.

## Previous: outbound mail was provider-neutral with Resend as the default

`worker/src/send/` holds one adapter per outbound provider (`brevo.ts`, `cloudflare.ts`) and
`index.ts` chooses between them with `MAIL_SEND_PROVIDER` (`brevo` | `cloudflare`; unset =
auto-detect). The send route, the daily cap, the Sent copy and the error codes are unchanged.
`/api/health` reports `send.provider`. Full guide: `docs/SENDING.md`.

- This checkout is `Bansify/mail` at `15a0800ac789195ca0b15dcb5fcb050d0c07565`; it is the Mail repository, not the separate Accounts, Drive, Browser or Mail Android repositories.
- The latest recorded task is the expressive Bansify UI redesign across the shell, list, reader, compose and Settings (`TASK.md`). Its intent is visual-only: preserve Worker, D1, account isolation, email-reader sandbox and browser embed contracts.
- Read `docs/BANSIFY_ECOSYSTEM.md` for reviewed sibling-repository boundaries, source revisions and known documentation conflicts. That file is a dated source snapshot, not production verification.
- On 2026-12-07, `npm run check:sizes`, `npm run lint`, `npm run build`, and the full `npm test` suite passed. UI tests were run with `npm run preview:api` active. This verifies the local checkout only, not production deployment.
- Production deployment, Accounts live SSO, inbound Email Routing, and current Cloudflare Pages/Worker configuration were not inspected in this session. Do not infer them from GitHub source or local tests.

## 2026-10-23 - phone chrome, Archive, and the switching contract

**Phones have no bottom tab bar.** `MobileBottomNav.tsx` (5 folder tabs) was deleted outright, along
with its import/render in `App.tsx` - folders on a phone live in the drawer behind the hamburger.
`tests/ui-mobile.test.tsx` fails if any bottom `nav` comes back.

**The phone header is `[hamburger] [search] [avatar]`.** In `MailShell`, the `md:hidden` header row
holds, in order: the 3-line menu button, the search pill, and `AccountAvatarButton variant="desktop"
compact` - the exact component the desktop dock renders. The `hidden md:flex` row is the previous
markup, unchanged (search pill with its compact avatar at the right edge, plus the social card), so
desktop output is identical.

**Archive works because of one Worker whitelist.** The client sends
`PATCH /api/mail/messages/:id { moveToArchive: true }`; `worker/src/mail-write.ts` now lists
`moveToArchive` in `PATCH_FIELDS` (validated as `true`-only) and maps it to `folder='archive'`.
`folder: 'archive'` is accepted too, and naming two targets at once is a 400. Archiving also drops
the cached Archive list (`src/context/useMailbox.ts`), so opening Archive right after shows the
message. Do **not** "fix" a future archive bug by changing the client to `{folder}` only - the
shipped app and native clients send `moveToArchive`, so the Worker must keep accepting it.

**Account switching was re-proved against the real Accounts widget**, not only the local stub: a
throwaway probe imported `Bansify/accounts`' `web/widget/account-menu.js` into jsdom, clicked the bob
row (then alice again) and the mailbox + URL moved `/u/0/` → `/u/1/` → `/u/0/` with the overlay gone.
The real widget never calls `/auth/switch` itself when `opts.onSwitchAccount` exists - it closes the
sheet and delegates. So a switching bug is always on Mail's handler/opt wiring; the Worker endpoint
(`POST /api/mail/accounts/switch`, requires an `Origin` header like every write) answers 200.

**Checks:** `lint`, `check:sizes` (112 files), `npm test` (237 pass / 0 fail; `ui-switcher` 12/12,
`ui-mobile` 3/3), `build`, `wrangler deploy --dry-run`.

## Previous: the account switcher lives in the shell

The card-based `MailShell` had replaced the old `Header` without moving the account sheet with it,
so the avatar was a plain link to Accounts and switching did nothing (`Shift+A` too). The sheet is
mounted in `MailShell` again and every avatar (sidebar row, right dock, phone search bar) opens it
with its own element as the anchor. `Header.tsx` is gone; its panel became `NavPanel.tsx` and the
shared tile bits `RailBits.tsx`, so no file is near the 500-line limit. If you add a new avatar,
call `openAccountSheet(event.currentTarget)` - never link straight to Accounts.

## Previous: wire compatibility - accept both names, prefer the live one

`worker/src/session.ts` now forwards rotated cookies matching `^(?:gothwad|bansify)_[a-z0-9_]+=`
(and nothing else), accepts either `X-Gothwad-Authuser` / `X-Bansify-Authuser` on incoming
requests and sends **both** upstream on `/auth/me` and `/auth/switch`, and accepts a Bearer token
minted for either `gothwad-mail` or `bansify-mail` (`ACCEPTED_MAIL_OAUTH_CLIENT_IDS`; any other
client is still 403 `insufficient_scope`). `assetlinks.json` lists both `com.gothwad.mail`
(shipped APK id, first) and `com.bansify.mail`; the OAuth bridge offers the second id as a
labelled alternative button. The local widget stub, dev server, jsdom cookie jar and test
helpers all understand both prefixes.

Rule of thumb: **display text is Bansify, wire identifiers are whatever Accounts issues today,
and Mail accepts both spellings so neither side needs a synchronised release.**

## Previous: the app is called Bansify Mail, the wire format is unchanged

Display text, `<title>`, the manifest, the OAuth bridge page and the docs now say **Bansify**, and
the domain config points at `bansify.com` (`api.` / `accounts.` / `mail.`). The identifiers that
Accounts actually issues were deliberately **not** renamed: OAuth `client_id` `gothwad-mail`,
`X-Gothwad-Authuser`, the `^gothwad_[a-z_]+=` cookie filter, `com.gothwad.mail` and its
`:/oauth/callback` scheme. Renaming them in Mail alone breaks auth - which is what the merged
`rename-app-to-bansify` PR (#17, `9e92a89`) did, and what this branch restores.
The account-widget global is read under both names
(`BansifyAccountMenu` first, `GothwadAccountMenu` fallback), and no browser code hardcodes an
Accounts host any more (`mailApi.reauthUrl()` takes the session's `accountsWebOrigin`).

## Previous: native app backend (OAuth, search, batch, App Links)

Bearer tokens are now checked properly: the token must belong to `gothwad-mail` **and** carry the
`mail` scope, otherwise `403 insufficient_scope` (a token for another Bansify app can no longer
open a mailbox). Bearer sessions carry one account so unread metadata works. The list endpoint
gained `q`/`unread`/`starred`/`hasAttachment`/`folder=all`, messages can be restored from Trash,
and there are batch actions plus Empty Trash. `/oauth/callback` is a static bridge to
`com.gothwad.mail:/oauth/callback`, with `.well-known/assetlinks.json` for App Links.
Full contract: `docs/NATIVE_API.md`.

## Previous: sending is provider-neutral

`worker/src/send/` holds one adapter per outbound provider (`brevo.ts`, `cloudflare.ts`) and
`index.ts` chooses between them with `MAIL_SEND_PROVIDER` (`brevo` | `cloudflare`; unset =
auto-detect). The send route, the daily cap, the Sent copy and the error codes are unchanged.
`/api/health` reports `send.provider`. Full guide: `docs/SENDING.md`.

Brevo stays the default because its free tier covers this mailbox; Cloudflare Email Sending is
implemented but disabled (it needs the Workers Paid plan). Bounces/complaints are still not
processed.

## Previous change (already merged): startup waits for identity only

The app used to block on one big `/api/session` call that also did database work (schema
bootstrap, send count, unread counts). It now waits for **identity only**:

* `GET /api/session?meta=0` - one Accounts verification, **zero D1 work**. This is the only thing
  that gates the shell. Implemented in `worker/src/sessionPayload.ts` (`identityPayload`).
* `GET /api/session/meta` - unread badges + send quota, loaded after the shell, never blocking.
  Failures stay `null` (never `0`), and the sidebar offers a strip-local retry.
* `GET /api/session` - unchanged combined response, kept for other consumers.
* `src/services/sessionClient.ts` - one in-flight request per endpoint + `authuser` selector,
  aborted when the last consumer leaves, nothing cached after it settles.
* `src/hooks/useSession.ts` (identity gate, attempt generations) +
  `src/hooks/useSessionMeta.ts` (deferred strip, `meta.authuser` check).

Full reasoning, contract and local measurements: `docs/STARTUP.md`.

## Local verification - 2026-12-07

The current checkout passed `npm run check:sizes` (118 files, none over 500 lines), `npm run lint`, `npm run build`, and `npm test`. The UI tests require the local API: start `npm run preview:api` (port 8787) before `npm test` / `npm run test:ui`.

`npm audit fix` updated compatible dependencies. The remaining Workbox findings were cleared by a scoped `workbox-build` override to patched `glob` 14; `npm audit` now reports zero findings. The production dependency audit is also clean. The override is build-tool-only and the PWA production build passed with it.

## Deployment and verification boundary

The October 2026 deployment note below is historical, not a statement about the current live site. Production status has not been checked as part of the 2026-12-07 documentation work. Pages and the Worker deploy independently; a source merge, green local tests, or GitHub commit does not prove either one is live. Use `docs/SETUP.md` for owner-run deployment and verification steps, and obtain explicit authorization before any live operation.

The older local startup timings were measured with `node:sqlite`, not Cloudflare D1. Do not quote them as production latency. `Bansify/accounts` is a separate repository and was not modified from this Mail checkout.

## Rules that must not be broken

See `AGENTS.md`. In short: Worker `mail`, D1 `mail`, binding `DB` (never rename); no manual SQL
(schema self-bootstraps); no secrets in the repo; every source file ≤ 500 lines; pure English in
repository files; account isolation (`/u/0..5`, `X-Gothwad-Authuser`, per-slot caches); private
responses `no-store`; never store session/OAuth tokens in Web or Cache Storage.
