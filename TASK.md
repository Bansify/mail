# TASK.md - session log

Updated every session. Newest first.

## 2026-12-13 — Outbound compose attachments and B2 cleanup (PR 2 and PR 3 of 3)

**Owner request:** finish the attachment work end to end — send files from the compose window, and never leave orphaned objects in the bucket.

**What changed**

- **`worker/src/compose-attachments.ts` (new):** `POST /api/mail/attachments` stages one file under `mail/staging/<username>/` and writes a `mail_attachment_uploads` row; `DELETE /api/mail/attachments/:id` removes both. Caps: 10 MB per file, 18 MB per draft, 10 files. Also holds `loadOwnedUploads`, `readUploads`, `promoteUploads` and `toBase64`.
- **`worker/src/send-route.ts` (new):** `handleSend` moved out of `index.ts` unchanged (same validation order, reservation and errors) to keep the router under the 500-line rule. `attachmentIds` are ownership-checked before dispatch, base64'd into the provider payload, then promoted to `mail/attachments/<username>/<messageId>/` with the staging object and row removed.
- **`worker/src/send/`:** `OutboundMail.attachments`; Resend gets `{ filename, content, content_type }`, the Cloudflare binding gets `{ content, filename, type, disposition }`.
- **`worker/src/http.ts`:** `assertSafeUpload` (multipart or raw bytes) and `assertSafeDelete` (bodyless) keep the origin check without demanding JSON. `assertSafeWrite` is unchanged.
- **`worker/src/attachment-cleanup.ts` (new):** deletes stored objects for messages leaving D1 — batch permanent delete, empty Trash, and all three retention paths (30-day purge, count cap, quota trim). Keys are read before the rows are deleted.
- **`worker/src/db.ts`, `sql/01_mail_schema.sql`:** `mail_attachment_uploads` table plus an index.
- **Compose UI (`ComposeModal.tsx`, `mailApi.ts`, `types/email.ts`):** paperclip picker, chips with name/size/remove, uploading state, ids sent with the mail, multipart support in `request()`.
- **`docs/ATTACHMENTS_B2.md` (new):** layout, caps, D1 shape, routes, cleanup, configuration, bucket settings, tests. It replaces `docs/ATTACHMENTS_R2.md`.

**Verification (2026-12-13, sandbox with Node 20)**

- `npm run check:sizes` pass (139 files; `index.ts` split twice, 549 then 531 lines).
- `npm run lint` pass (root and worker `tsc`).
- `npm run test:config` pass (10), `npm run test:language` pass (3).
- Worker suite: **165 tests pass**, including 5 in `compose-attachments.test.ts` and 3 in `attachment-cleanup.test.ts`, run with a temporary `sql.js` shim (Node 20 lacks `node:sqlite`; the shim is not committed).
- **Not run here:** `npm run build` (Vite dies with a WebAssembly out-of-memory error in the 1.6 GB sandbox), `npm run test:d1`, `npm run test:ui`.

**Drafts and abandoned files (same session):** a draft now stores its staged attachment ids, so reopening it shows the chips again; discarding or sending the draft deletes the staged objects. Retention also purges staged uploads older than 24 hours, so an abandoned compose window cannot pin bytes in the bucket. `deleteDraft` takes `env` as its first argument, and the draft DELETE route uses the bodyless origin guard (`assertSafeDelete`) because that request carries no body.

## 2026-12-13 — Backblaze B2 attachments: inbound storage and authenticated download (PR 1 of 3)

**Owner request:** replace the "no storage" placeholder with real Backblaze B2 attachments (the shared `bansify` bucket), keeping D1 free of bytes and keeping every download behind Cloudflare.

**What changed**

- **`worker/src/b2.ts` (new):** zero-dependency AWS SigV4 client over WebCrypto with path-style URLs (the bucket name is mixed case), `b2Configured`, `b2PutObject`, `b2GetObject`, `b2DeleteObject`, plus the caps (15 MB per file, 25 MB per message, 10 files) and the `mail/attachments/` prefix.
- **`worker/src/inbound.ts`:** the message id is now generated before the row is written, so attachment keys can be built first. Bytes upload to `mail/attachments/<username>/<messageId>/<attId>_<name>`; a part over a cap, a failed upload, or a deployment without B2 keeps its metadata with a `skippedReason` instead of dropping the message. Inline parts keep a cleaned `contentId`.
- **`worker/src/attachments.ts` (new):** the authenticated download handler, split out of `index.ts` to stay under the 500-line rule. It checks the mailbox, the key prefix, returns `attachment` by default, allows `inline` only for raster images (never SVG), and sets `nosniff`, `private, max-age=3600` and `default-src 'none'`.
- **`worker/src/index.ts`:** one route line for `GET /api/mail/messages/:id/attachments/:attId`, with the rest moved into `attachments.ts`.
- **`worker/src/config.ts`, `worker/src/mail-types.ts`, `worker/wrangler.toml`:** B2 env values and secrets, and the optional `id`/`key`/`contentId`/`skippedReason` fields on `AttachmentMeta` (old rows still parse).
- **`src/lib/attachments.ts` (new), `src/components/EmailDetail.tsx`, `src/types/email.ts`:** real attachment cards with a Download link, honest notes for skipped files, and `cid:` placeholders rewritten to the proxied inline URL.
- **`AGENTS.md`:** rule 8 now describes B2 storage and its caps; rule 3 lists the two new secrets.

**Verification (2026-12-13, sandbox with Node 20)**

- `npm run check:sizes` pass (134 files, none over 500; `worker/src/index.ts` was split at 544 lines).
- `npm run lint` pass (root and worker `tsc`).
- `npm run test:config` pass, `npm run test:language` pass.
- Worker suite: 157 tests pass, including the new `worker/test/attachments-b2.test.ts` (5 tests: inbound upload, PDF download headers, inline allowlist, cross-mailbox 404, no-B2 fallback). Run with a temporary `sql.js` shim because this sandbox has Node 20 and the suite needs `node:sqlite`.
- **Not run here:** `npm run build` (Vite fails in this 1.6 GB sandbox with a WebAssembly out-of-memory error, not a code error), `npm run test:d1`, `npm run test:ui` (needs the API preview server). Deployment was not performed; `B2_KEY_ID` and `B2_APPLICATION_KEY` must be added to the `mail` Worker first.

## 2026-12-10 — Reliability, security, threading, Spam, preferences & UI polish (R2 skipped)

## 2026-12-10 - Reliability, security, threading, Spam, preferences & UI polish (R2 skipped)

**Owner request:** fix all major backend and frontend gaps across Bansify Mail to bring it to production quality, while strictly omitting Cloudflare R2 attachment upload/download UI (keeping metadata honest and documenting future R2 integration).

**What changed**

- **Security & headers (`public/_headers`, `worker/src/http.ts`, `src/lib/sanitizeHtml.ts`, `index.html`):** added `Content-Security-Policy` (`frame-ancestors` + Bansify origin allowlist), `Strict-Transport-Security`, and `Permissions-Policy`; tightened `assertSafeWrite` so non-Bearer `Authorization` headers cannot bypass CSRF checks; added isolate rate-limiting on sends and bulk actions; sanitized inbound HTML in `EmailDetail` with remote tracking pixel blocking + user "Show images" consent; restored pinch-zoom accessibility in `index.html`.
- **D1 schema & metadata (`worker/src/db.ts`, `worker/src/mail-meta.ts`, `sql/*`):** removed `PRAGMA` from migration `02_archive_folder.sql` and added companion tables (`mail_meta`, `mail_daily_sends`, `mail_user_prefs`) plus covering indexes so threading (`Message-ID` / `Thread-ID` / `In-Reply-To` / `References`), `trashed_at`, `auth_status`, `is_spam`, tamper-proof UTC daily send counters, and persistent preferences stay compatible with existing `mail_messages` `CHECK` constraints.
- **Worker features & correctness (`worker/src/retention.ts`, `worker/src/inbound.ts`, `worker/src/mail-*.ts`, `worker/src/index.ts`, `worker/src/accounts.ts`):** enforced 30-day Trash retention using `trashed_at`, spared Archive from Trash cleanup, ran fair-use quota checks on Store All / drafts, added `+tag` subaddressing and blocked-sender Spam routing with `try/catch` MIME resilience, validated bulk batch payloads (`POST /api/mail/messages/batch`), added structured search (`folder=all`, `from`, `to`, `subject`, `unread`, `starred`), `/api/mail/threads/:id`, and `/api/mail/preferences`.
- **Frontend state & UI (`src/context/*`, `src/services/*`, `src/components/*`, `src/App.tsx`):** switched multi-select actions to `/api/mail/messages/batch`, bounded detail LRU cache to 150 entries, kept Search & Avatar visible in vertical/horizontal Split View, added `Spam` folder, advanced search filter popover, inline/pop-out Reply-All with quoted text, thread switcher, raw headers modal, print helper, configurable Undo Send, email signature, recipient multi-address parsing/autocomplete, Trash/Spam permanent-delete confirmation modal, keyboard shortcuts (`j`/`k`, `?`, `/`, `Ctrl+Enter`), and `ErrorBoundary`.
- **R2 attachments explicitly omitted (`docs/ATTACHMENTS_R2.md`):** no R2 bucket binding or fake upload/download UI was added; documented the R2 schema and security plan for a future release.

## 2026-12-07 - Bansify ecosystem documentation and Mail status corrections

**Owner request:** document where Accounts, Mail, Drive, Browser, Notes and related products live, how they integrate, and preserve enough durable context to avoid guessing across repositories.

**What changed**

- Added `docs/BANSIFY_ECOSYSTEM.md`: dated source snapshot, repository revisions reviewed, architecture map, product/data ownership, Accounts SSO/OAuth boundaries, Mail/Drive/Browser/Notes links, related repository directory, deployment caveats, and known upstream documentation conflicts.
- Reviewed sibling public GitHub sources read-only; no sibling repository was modified. The only working checkout remains `Bansify/mail`.
- Updated `AGENTS.md` and `README.md` to point contributors at the ecosystem map before cross-repository work.
- Corrected stale Mail docs: Archive is listed as a folder; the message PATCH contract includes archive/restore; restore-to-Inbox exists in the API while the web UI still lacks a restore control; multi-account source status is separated from live deployment status.
- Refreshed `HANDOVER.md` so its date, latest task, source scope and deployment-verification boundary are explicit. Updated `PLAN.md` statuses that contradicted the current Mail source or the reviewed Accounts/Mail Android source.
- `npm test` first exposed `SettingsModal.tsx` at 547 lines, above the hard 500-line rule. Split Keyboard Shortcuts and Privacy/About into `SettingsShortcutsSection.tsx` and `SettingsAboutSection.tsx` without changing their UI or behavior.
- Updated compatible lockfile dependencies, added a scoped `workbox-build` override to patched `glob` 14 to clear the remaining audit findings, and replaced Vite config `__dirname` with `import.meta.dirname` to remove the Vite 8 config-loader warning.

**Verification:** `npm run check:sizes` (118 files), `npm run lint`, `npm run build`, and `npm test` pass on 2026-12-07. The full UI suite ran with `npm run preview:api` active. Production deployment was not checked. `npm audit fix` plus a scoped `workbox-build` → patched `glob` 14 override cleared the dependency findings; `npm audit` reports zero vulnerabilities.

## 2026-12-07 - Expressive Bansify UI redesign, ETag/304 cache synchronization, and Reader improvements

**Owner request:** adopt the expressive Bansify Mail UI, make the profile button fill 100% of the circle with zero inner padding, remove embed mode so the header is never hidden when embedded, delete the app dock UI and its embedded app iframes, make the mobile sidebar drawer take 75% of the screen width (`75vw`) with straight uncurved ends (`rounded-none`), remove all background flower watermarks for a clean design, and adopt a Gmail Android-style email reader layout in Bansify colors with dark/light theme matching and zero extra padding below the email.

**What changed**

- `src/components/AccountAvatarButton.tsx`: removed the outer padding/border ring so the profile avatar fills 100% (`h-full w-full p-0`) of the circle edge-to-edge.
- `src/lib/embedMode.ts`, `src/main.tsx`, `src/index.css`, `src/components/MailShell.tsx`, `src/data/dock.ts`, `src/components/RailBits.tsx`: removed embed-mode header hiding (`data-embed` / `data-browser-chrome`), deleted `src/data/dock.ts`, `DockTile`, the right-hand app dock, and embedded app iframe panes from `MailShell.tsx`, and removed all `ScallopWatermark` background flower decorations across the app.
- `src/components/NavPanel.tsx`: updated the mobile navigation drawer (`variant === 'drawer'`) to take `75%` of the viewport width (`w-[75vw] max-w-[75vw]`) with straight uncurved ends (`rounded-none`).
- `src/components/EmailDetail.tsx`: redesigned in Gmail Android's reader layout with Bansify colors - top action bar (`Back`, `Move to Inbox` / `Archive`, `Delete`, `Mark unread`, `Print`), Subject + folder badge row with the `Star` button on the right, and a rounded message card wrapping the Sender row (`Avatar`, `Sender + Date`, `to me ▾` expandable metadata box, inline quick `Reply` / `Forward` icon buttons) and an inner bordered content card with theme-aware `buildSrcDoc` (`#201E28` in dark mode, `#FFFFFF` in light mode), tight visual-line height estimation, and bottom `Reply` / `Reply all` / `Forward` pills.
- `src/App.tsx`, `index.html`: removed the visual startup splash screen so the app opens directly onto the theme surface without a logo or loading gate.
- `src/services/mailboxCache.ts`, `src/services/mailApi.ts`, `src/context/useMailbox.ts`, `src/context/useCompose.ts`: added client-side `ETag` / `If-None-Match` (`304 Not Modified`) revalidation on `GET /api/mail/messages/:id`, synchronized `folderCacheRef` on every local mutation, invalidated destination folder caches, and added `restoreEmails`, `emptyTrash`, and cached `openDraft`.
- `src/components/EmailList.tsx`, `src/components/EmailListToolbar.tsx`, `src/components/ComposeModal.tsx`, `src/App.tsx`: split `EmailListToolbar` to keep every file well under 500 lines, added `Move to Inbox` and `Empty Trash now`, quick `Unread`/`Files` filter pills, outside-click dropdown closure, auto-expanding `Cc`/`Bcc` on draft reopen, and `e`/`u` shortcuts.

## 2026-10-23 - Phone chrome, Archive, and the switching contract re-proved

**Owner report:** "the bottom tab bar with 5 tabs should not exist - delete it at code level; check
what is wrong with archiving chats and fix it; account switching still does not work; keep desktop
exactly as it is, but on a phone the 3-line menu must sit outside/left of the search bar, the search
bar in the middle, and the dock-style profile avatar to its right."

**1. Bottom tab bar - deleted, not hidden.**
`MobileBottomNav.tsx` (5 folder tabs) was still rendered by `App.tsx`. Component deleted, import and
render site removed. Folder navigation on a phone is the drawer behind the hamburger, which already
existed. `tests/ui-mobile.test.tsx` asserts that no bottom `nav` exists any more.

**2. Archive chats - a Worker field whitelist bug.**
The client sends `PATCH /api/mail/messages/:id { moveToArchive: true }`, but
`worker/src/mail-write.ts` did not list `moveToArchive` in `PATCH_FIELDS`, so `parsePatch()` threw
`400 bad_field: Field "moveToArchive" cannot be changed.` Reproduced with curl before the fix.

- `moveToArchive` added to `PATCH_FIELDS`, validated as `true`-only, and mapped to `folder='archive'`
  in `patchMessage()` (the branch was already there, only the whitelist was missing).
- `folder: 'archive'` is now accepted as the same intent in one field, and a patch that names two
  targets at once is rejected instead of silently picking one.
- `src/context/useMailbox.ts`: archiving drops the cached Archive list, so opening Archive right after
  archiving shows the message instead of a stale cached page.
- Tests: worker `mutations.test.ts` (PATCH 200 → listed in Archive → gone from Inbox → restore → re-archive)
  and UI `ui-mobile.test.tsx` (select a row, press the toolbar Archive, the row leaves the list and is
  listed under Archive, then the local mailbox is restored).

**3. Account switching - re-verified against the real widget, not the stub.**
`POST /api/mail/accounts/switch {id}` answers 200 with the rewritten list, and the real
`Bansify/accounts` `web/widget/account-menu.js` closes the sheet and delegates to `opts.onSwitchAccount`
(no `/auth/switch` call of its own). A throwaway probe that imported the real widget sources into jsdom
and clicked the bob row (and then back to alice) switched the mailbox and the URL: `/u/0/` → `/u/1/` →
`/u/0/` with no overlay left behind. So the wiring shipped in the previous session is correct; a
regression test now also switches back to the first account (and checks the reopened sheet shows the
new active account).

**4. Phone header + unchanged desktop.**
`MailShell` now has two header rows: `md:hidden` = `[hamburger] [search pill] [dock avatar]`, and
`hidden md:flex` = the previous pill (with the compact avatar at its right edge, as before) + the
social card. Desktop and tablet output is byte-for-byte the old markup; the phone avatar is the same
`AccountAvatarButton variant="desktop" compact` the right dock renders.

**Verification:** `lint` ✓, `check:sizes` 112 files ✓, `npm test` (**237 pass / 0 fail**, `ui-switcher`
12/12, new `ui-mobile` 3/3), `build` ✓, `wrangler deploy --dry-run` ✓.

## 2026-10-22 - Account switching was dead: the switcher is back in the shell

**Owner report:** "UI glitch - account switching is not working."

**Root cause.** The `MailShell` layout (the card-based redesign) replaced the old `Header`, but the
account sheet only ever lived inside `Header`, and `MailShell` never mounted `AccountSheet` at all.
The profile avatar in the sidebar was a plain `<a href=".../account">` link, so tapping it left
Mail for Accounts instead of opening the switcher. `Header.tsx` was still in the tree but nothing
imported it, so its working switcher was dead code (`Shift+A` and the sheet were gone too). The
UI tests had been red for the same reason: `account trigger exists`.

**Fix**

- `MailShell` now owns the sheet again: `AccountSheet` is mounted there, with the avatar that was
  tapped passed as the anchor (the widget draws its card under it).
- Every avatar is a real button that opens the sheet: the sidebar account row (`Accounts (n)`),
  the right-hand app-dock avatar (`AccountAvatarButton`, new `compact` size) and the phone
  search-bar avatar. `Shift+A` is restored.
- The sidebar row became a container again: the avatar+name is the switch button and the theme
  toggle is its own button, so neither swallows the other's click.
- The send-quota strip (skeleton → number → retry) moved from the dead `Sidebar` into the panel, so
  the "metadata must never block the shell" behaviour is visible again.
- `Header.tsx` deleted (dead code, and it was the reason the switcher looked "there but broken").
- Split for the 500-line rule, behaviour unchanged: `NavPanel.tsx` (the rail + drawer panel) and
  `RailBits.tsx` (`RailItem`, `DockTile`). `MailShell` went from a would-be 525 lines to 259.

**Verification:** `check:sizes` (111 files), `lint`, `npm test` **232 pass / 0 fail** - the 11
`ui-switcher` tests that were failing now pass (sheet opens from the avatar, a click on bob really
switches the mailbox with no stale row, Esc closes, sign-out hops, fallback sheet works). A throwaway
end-to-end probe (real avatar click → sheet → bob) was run and then deleted. `build` ✓.

## 2026-10-21 - Accounts wire compatibility (the `MAIL_BACKEND_AGENT_PROMPT.md` fixes)

**Owner request:** read `docs/MAIL_BACKEND_AGENT_PROMPT.md` in `Bansify/accounts` and apply every
code fix in `Bansify/mail`.

**Audit vs. the brief.** §1 (domains), the `intent://` host, the two-tone header lockup and the
widget-global dual lookup were already shipped in PR #18. §1.2 asks for
`DEFAULT_AUTH_HUB_URL = 'https://accounts.bansify.com'`, but §1.5 of the same brief asserts that
the Pages host can never be `AUTH_HUB_URL` (it answers HTML to a server-to-server call → 503
`accounts_unexpected_response`), and the live Accounts Worker serves the API on
`api.bansify.com`. The code keeps `api.` for `AUTH_HUB_URL` and the configured
`accounts.bansify.com` for `AUTH_SIGNIN_URL`; the rest of §1 was already true.

**What changed (wire compatibility, both directions)**

| Surface | Before | Now |
| --- | --- | --- |
| Forwarded cookies (`keepAccountsCookies`) | `^gothwad_[a-z_]+=` only | `^(?:gothwad\|bansify)_[a-z0-9_]+=`, nothing else forwarded |
| Incoming selector header | `X-Gothwad-Authuser` only | either spelling, Gothwad tried first |
| Upstream selector header | `x-gothwad-authuser` only | both headers on `/auth/me` and `/auth/switch` |
| OAuth client | `gothwad-mail` only | `ACCEPTED_MAIL_OAUTH_CLIENT_IDS = {gothwad-mail, bansify-mail}`; anything else still 403 |
| App Links | `com.gothwad.mail` only | both ids in `assetlinks.json` (shipped id first), and the callback bridge offers the second id as a labelled alternative button |
| Widget stub | exported/registered `GothwadAccountMenu` only | publishes both names (legacy alias kept, still the one the harness installs) |
| Dev server | `gothwad_*` only, Hinglish header comment | both prefixes read and set, both header spellings read, comment and seed mail in English |
| Test harness cookie jar | `gothwad_` only | both prefixes |

**Why both, and why the legacy name comes first:** the live `Bansify/accounts` deployment issues
`gothwad_*` cookies, compares `X-Gothwad-Authuser`, and registers the `gothwad-mail` client, while
the APK's `applicationId` is `com.gothwad.mail` (verified in `Bansify/mailapp/app/build.gradle.kts`
- it also targets `android:host="mail.bansify.com"`). A rename on either side must not need a
synchronised release, so Mail accepts both everywhere and prefers the one that exists today.

**Verification:** `check:sizes` (106 files), `lint`, `test:language`, `npm test`
**232 pass / 0 fail** (worker 145, +8 in `worker/test/wire-compat.test.ts`), `build`,
`wrangler deploy --dry-run`.

## 2026-10-20 - Rebrand to Bansify, wire identifiers unchanged

Brand text says **Bansify**, domains come from config as `bansify.com`, and every identifier
Accounts issues stayed put (#17 renamed them, PR #18 restored them). See the entry above.

## 2026-11-12 - Native app backend: OAuth enforcement, search, batch actions, App Links

**Owner request:** read `docs/MAIL_BACKEND_AGENT_PROMPT.md` from `Bansify/accounts` and
implement every requirement in `Bansify/mail` end-to-end, then run all verification.

**Audit before coding (the brief was checked, not trusted)**

| Claim in the brief | What the live code says |
| --- | --- |
| `/api/oauth/userinfo` returns `client_id`, `aud`, `scopes`/`scope`, `given_name`, `family_name` | Confirmed in `Bansify/accounts` `cloudflare-worker/src/routes/oauth.ts` |
| `gothwad-mail` / `com.gothwad.mail` / those four scopes are registered | Confirmed in `migrations/0014_first_party_native.sql` |
| Mail must enforce audience + `mail` scope | Correct: `resolveBearer` previously accepted **any** valid Accounts token, including one minted for Store or Tube - a real cross-app hole |
| `Bansify/mailapp` already calls these routes | Not yet: the app is still local-only (seed data, no HTTP client). The routes are therefore built to the documented contract and covered by Worker tests, and that is stated honestly rather than claimed as an end-to-end device test |
| `/oauth/callback` works as a static file | Only with help: the SPA rewrite and the service worker's navigation fallback would both swallow it, so both were changed |

**What changed**

- `worker/src/session.ts`: bearer tokens must be minted for `gothwad-mail` (`client_id` or
  `aud`) **and** carry the `mail` scope, otherwise **403 `insufficient_scope`** (never a 401, so
  a native client does not discard a valid token). 401/403 from Accounts, 503s, HTML, redirects
  and timeouts keep their existing meanings. `given_name`/`family_name` are used when present
  and fall back to splitting `name`. A bearer session now carries one `PublicAccount`
  (`id: "bearer"`), which is what gives `/api/session` and `/api/session/meta` their
  `unread: { username: n }` for token callers.
- `worker/src/mail-read.ts`: `q` search over subject/from name+address/to/snippet with escaped
  `%`/`_`, `unread`, `starred`, `hasAttachment`, `folder=all` (inbox + sent + drafts, never
  trash), folder optional when a search is present, and the unchanged `limit`/`before`.
- `worker/src/mail-write.ts`: `moveToInbox: true` (or `folder: "inbox"`) restores a trashed
  message; `folder: "trash"` trashes; any other folder and any Trash+Inbox conflict is a 400.
- `worker/src/mail-actions.ts` (new): `parseBatch` + `batchMessages` (1..100 ids, one scoped
  statement, `deleteFromTrash` limited to Trash rows) and `emptyTrash`.
- `worker/src/index.ts`: `POST /api/mail/messages/batch` (registered **before** the `/:id`
  matcher) and `DELETE /api/mail/trash`, both behind `requireSession` + `assertSafeWrite`.
- `public/oauth/callback/index.html` (new): static bridge that forwards the untouched query to
  `com.gothwad.mail:/oauth/callback`, with an `intent://` hop on Android and a visible fallback.
  It never exchanges the code or stores anything.
- `public/.well-known/assetlinks.json` (new): App Links verification for `com.gothwad.mail`.
- `public/_redirects`: both paths pinned ahead of the SPA catch-all. `vite.config.ts`: `/oauth/`
  added to `navigateFallbackDenylist` so an installed PWA cannot serve the app shell instead.

**Tests added** (all against real SQLite): `worker/test/oauth-scope.test.ts` (13),
`worker/test/mail-actions.test.ts` (11), `worker/test/search.test.ts` (10), plus one new
`tests/assets.test.ts` case for the bridge + assetlinks. Existing bearer fixtures were updated
to the live Accounts response shape (they previously had no `client_id`/`scopes`, so they now
prove the new check instead of bypassing it), and the two legacy bearer assertions now expect the
single-account list.

**Verification**

| Command | Result |
| --- | --- |
| `npm test` | **223 pass, 0 fail** (worker 137, ui 19, d1 15, config 10, widget 9, startup 7, routing 10, assets 8, auth 5, language 3) |
| `npm run check:sizes` | 104 files, none over 500 lines |
| `npm run lint` | clean (web + worker) |
| `npm run build` | built; 25 precache entries, 505.92 KiB |
| `npx wrangler deploy --dry-run --config worker/wrangler.toml` | clean |

**Not done / limits:** nothing is deployed. The Android app has no HTTP client yet, so the
end-to-end device round trip is unverified; the contract is covered by Worker tests and by the
live Accounts response shape. The assetlinks fingerprint is the one supplied in the brief - a
release build signed with a different key needs its own fingerprint added.

## 2026-11-05 - Sending becomes provider-neutral (Resend is a choice, not a dependency)

**Owner request:** we use Resend to send mail - can we be independent of it? What is needed, and
is code + Cloudflare enough or does something else have to be arranged?

**Audit (facts, checked 2026-11):** a Worker cannot deliver mail itself - the runtime blocks
outbound port 25 - so some relay is always required. Cloudflare's own answer, Email Sending
(public beta since 2026-04), needs the **Workers Paid** plan for arbitrary recipients, includes
3,000 emails/month, and is not free. A self-hosted server needs a static IP, PTR, open port 25,
DKIM/SPF/DMARC and IP warm-up. So "no vendor at all" is infrastructure, not code; "not locked to
Resend" is code - and that is what was built (owner picked this option).

**What changed**

- `worker/src/send/` (new): `types.ts` (one `OutboundMail`), `resend.ts` (moved from
  `worker/src/resend.ts`), `cloudflare.ts` (the optional `send_email` binding) and `index.ts`,
  which picks the provider and throws Mail's own 503 when none is ready.
- `MAIL_SEND_PROVIDER` (`resend` | `cloudflare`, unset = auto-detect: Resend key, then binding).
  A named-but-unconfigured provider is a hard 503 plus a logged `send_provider_unknown` - never a
  silent fallback to another vendor.
- Nothing else in the send path moved: same validation, same `DAILY_SEND_LIMIT` check **before**
  the provider call, same gzip Sent copy (now with the provider id), same draft cleanup, same
  retention, same 429/502 codes and messages.
- `GET /api/health` now reports `send: { provider }` and `configured.emailBinding` (booleans and
  a name only). The send response adds `provider` next to `id`.
- `worker/wrangler.toml`: documented `MAIL_SEND_PROVIDER` plus a commented `[[send_email]]`
  block, so switching later is uncomment + one var.
- `docs/SENDING.md` (new): what sending actually requires, the three options with real 2026
  terms, DNS checklist, switch steps, and the known bounce-handling gap.

**Tests:** `worker/test/send-provider.test.ts` (7) - default Resend path unchanged, binding path
pays the same `From`/to/cc/subject and stores its message id, explicit-but-missing provider →
503 with nothing sent, auto-detect, 429/502 mapping (provider code never echoed), daily cap still
checked first, health names the provider without leaking a key.

**Verification:** `npm test` **188 pass** (worker 103, ui 19, d1 15, config 10, widget 9,
startup 7, routing 10, assets 7, auth 5, language 3); `npm run lint` clean; `npm run build`
clean; `npx wrangler deploy --dry-run` clean; every file under 500 lines.

**Not done:** nothing is deployed; Cloudflare Email Sending stays disabled (it needs $5/month,
which the owner's $0 rule forbids today). Bounces/complaints are still unhandled - the natural
next step for deliverability, and provider-specific.

## 2026-10-24 - Startup: identity first, metadata never blocks the shell

**Owner request:** the app sat on a full-screen "Loading your Bansify Account" gate for too
long. Fix the real cause (audit for it, do not trust the prompt), keep authentication exactly as
strong, and do not break mail, the switcher or the drafts.

**What the audit found (measured, not assumed).** One `GET /api/session` request did everything
in series: Accounts `/auth/me` (with cookie rotation), then `Db.from()` **including the schema
bootstrap**, then `countSentToday`, then `unreadCounts` for every account, and only then the JSON
that unlocked the whole app. The last two steps only feed a badge and one line of text. A failing
unread query was even turned into `{}` - a fake "0 unread" - while a failing quota became `null`.

**What changed**

- `worker/src/sessionPayload.ts` (new): `identityPayload()` (no D1), `loadSessionMeta()`
  (unread + quota in parallel, each failing soft) and `fullPayload()` for the old shape.
- `GET /api/session?meta=0` → identity only, zero database work; `GET /api/session` unchanged;
  new `GET /api/session/meta` → `{ authuser, unread | null, limits }`. `authuser` tags the
  answer so a late response can be dropped. One Accounts verification per Worker request still.
- `worker/src/accountList.ts`: `unreadCounts()` returns `null` on failure instead of `{}`, so
  "unknown" and "empty" stay different.
- `src/services/sessionClient.ts` (new): one in-flight request per endpoint **and** account
  selector, shared by every consumer; the last release aborts the fetch; nothing is cached after
  it settles; no payload in Web/Cache Storage.
- `src/hooks/useSession.ts`: identity gate with attempt generations (late answers from an older
  attempt, an older account or an unmounted app are dropped). `applyAccount` resets `limits` to
  `null` so one account's quota is never shown on another.
- `src/hooks/useSessionMeta.ts` (new): the deferred strip - `loading` / `ready` / `error`,
  a retry that re-fetches only the strip, and a hard check that `meta.authuser` matches the
  account on screen.
- `src/App.tsx`: renders the shell from identity alone; metadata arrives later. `src/components/
  Sidebar.tsx`: quota skeleton, then the number or "Send limit unavailable - retry".
  `MailContext`/`useAccountsSwitcher` accept a late badge map instead of pretending it is empty.
- `tests/ui-harness.tsx`: `setApiInterceptor()` so a test can hold or fail one API path while
  everything else runs for real.

**Verification (exact commands)**

| Command | Result |
| --- | --- |
| `npm test` | **181 pass, 0 fail** (worker 96, ui 19, d1 15, config 10, widget 9, startup 7, routing 10, assets 7, auth 5, language 3) |
| `npm run lint` | clean (web + worker `tsc --noEmit`) |
| `npm run build` | built; 24 precache entries, 500.30 KiB |
| `node tools/check-file-sizes.mjs` | 93 files, none over 500 lines |
| `npx wrangler deploy --dry-run --config worker/wrangler.toml` | clean |
| `curl` 5x: full vs identity | full 1.2-2.5 ms, identity 0.9-1.1 ms (local SQLite) |
| Shell paint with meta held 2 s | shell 138 ms, strip 2152 ms |

**Not done / limits:** this is a local, tested change - **nothing is deployed** by this session.
The local numbers use `node:sqlite`, so they say nothing about production D1 latency; the honest
claim is that the shell no longer waits for unread/quota at all. Accounts' own startup was not
touched (that repository is read-only from here).


## 2026-10-22 - The account menu becomes the shared Accounts widget (audited, not copied)

**Owner request:** read `docs/MAIL_UNIVERSAL_ACCOUNT_MENU_PROMPT.md` from `Bansify/accounts`,
**audit both live repos first instead of trusting the brief**, build what is genuinely best,
keep every file at or below 500 lines, keep tests and the build green, and keep the docs honest.

**Audit - what the brief asked for vs. what the live code allows**

| Brief says | Live code | Decision |
| --- | --- | --- |
| Load `${accountsWebOrigin}/widget/account-menu.js`, call `window.GothwadAccountMenu.open(state, opts)` | Exists in `accounts@main`, exports exactly that (`open/update/close/isOpen`), served with `Access-Control-Allow-Origin: *` | Implemented as described |
| Replace Mail's `AccountSheet.tsx` | Mail's sheet was 329 lines of duplicated Google UI | Replaced with a thin host; the rows now live in Accounts |
| `accountHref`, `badges`, `theme`, `nextUrl`, `manageAccountHref`, `onSwitchAccount/SignOutAccount/SignOutAll` | All read by the live template | Passed, with Mail's own handlers doing the work |
| "`onSignOutAll`" | Mail had no such route | Added `POST /api/mail/accounts/signout-all` → Accounts `/auth/signout` |
| `user.avatarUrl` | Mail's session flattened the user to `{username,email,name}` | `/api/session` now returns `firstName`, `lastName`, `avatarUrl` (from Accounts' `presentUser`) |
| `accountsWebOrigin` derived in the browser | Mail's config already knows `AUTH_SIGNIN_URL` | Worker sends it in `/api/session`, so no domain is hardcoded in the bundle |
| "`Shift+A` and `↑/↓`/`Enter` inside the sheet" | The live widget only handles `Esc` | `Shift+A`/`Esc` work; arrow-key roving focus is requested from Accounts (documented gap, not faked in Mail) |
| "100% pure English everywhere, enforced by a test" | Repo had Hinglish in `TASK.md`, `docs/*`, `tools/*` | Docs + comments rewritten to English, `tests/language.test.ts` added, `tools/` and test fixtures exempt (they hold non-Latin mail bodies on purpose) |

**What was built**

- `src/services/accountWidget.ts` - one cached dynamic import (CORS module load, 5 s timeout),
  `requestIdleCallback` preload after session boot, and results instead of throws.
- `src/services/accountMenu.ts` - pure `buildAccountMenu()` mapping Mail state → widget
  `(state, opts)`: user with photo, accounts with real avatars, `activeId`, `authuser`, `theme`,
  unread `badges`, `accountHref → /u/<n>/`, `nextUrl`, `manageAccountHref`, extras + handlers.
- `src/components/AccountSheet.tsx` - the host: opens on the tapped avatar, pushes `update()`
  while open, mirrors the widget's own close, and falls back to
  `AccountSheetFallback.tsx` (compact in-app sheet, full keyboard support) if the script cannot
  load. The avatar is therefore never dead.
- `src/components/AccountAvatarButton.tsx` - one avatar button (photo or monogram, `+n` bubble)
  used by both the mobile and the desktop header; the tapped element is the widget's anchor.
- `tools/account-menu-widget.stub.js` - the dev server serves it at `/widget/account-menu.js`
  with the real API, so `npm run dev` and the jsdom tests exercise the same path as production.
- `docs/ACCOUNTS_AGENT_PROMPT.md` - addendum listing the exact contract Mail depends on plus the
  two changes requested from Accounts (arrow-key model in the sheet, stable widget URL).

**Tests:** 162 pass (`npm test`), including the new `tests/account-widget.test.ts` (mapping, URL
building, loader single-import and failure paths), 11 rewritten UI tests that install the widget
stand-in and drive the real callbacks, worker tests for `signout-all` and the new session identity
fields, and `tests/language.test.ts`. `npm run lint`, `npm run build` (309 kB, 92.4 kB gzip) and
`npx wrangler deploy --dry-run` are clean; every file is under 500 lines.

## 2026-10-21 - Gmail-level multi-account: `/u/<n>/` URLs, per-tab isolation, hard 500-line rule

**Owner request:** make the switcher behave exactly like Google's - every tab its own account,
the account visible in the URL, and never a row from one account inside another account's frame.
Also make the file-size rule actually enforced.

**What changed**

- **URL is the state.** Canonical `/u/<n>/#<folder>`. Aliases (`/mail/u/n/`, `/?authuser=n`,
  `/?u=n`, `/?login=1&authuser=n`, `/?folder=`) are rewritten once with `replaceState`
  (`src/services/authuser.ts`). One-shot params (`compose=1`, `__mail_auth_return=1`) survive the
  rewrite; the folder lives only in the hash, so folder nav never touches the account.
- **One account per tab.** Every API call sends `X-Gothwad-Authuser: <n>`; the Worker validates
  it and forwards it to Accounts as the tab selector (`worker/src/authuser.ts`). Two tabs, one
  cookie jar, two mailboxes - verified by `worker/test/multitab.test.ts` (parallel reads, send
  From, cross-account 404).
- **Paint order.** `MailProvider` keyed by slot id + per-slot caches
  (`src/services/mailboxCache.ts`), and switching is optimistic: flush draft → URL + session →
  background `POST /switch`. The UI test records **every** painted frame and asserts no frame
  shows bob's list with an alice row.
- **Accounts numbering is respected.** `parseAccounts` sorts by Accounts' `authuser` before
  numbering 0..n, and an upstream `accountUrl` is used verbatim; a promoted account therefore
  really is the index the UI navigates to (regression found by the sign-out UI test).
- **Sign-out per account**, active or not: the shown account's hop goes to the promoted slot and
  drops that mailbox cache; the inactive one leaves the open mailbox untouched.
- **Keyboard + layout:** `Shift+A` opens the sheet, `↑/↓` move, `Enter` switches, `Esc` closes;
  `role="dialog"`, focus starts on the active row; safe-area bottom padding on phones.
- **Deep links:** `public/_redirects` (`/u/*`, `/mail/u/*` → `/index.html` 200), `public/_headers`
  (`max-age=0, must-revalidate`), `appType: 'spa'`, and one manifest only (`manifest: false` in
  the PWA plugin - it used to emit a second, differently-iconed copy).
- **Hard 500-line rule:** `tools/check-file-sizes.mjs` now fails over 500 (no 800 escape hatch)
  and covers `.js/.css/.html/.sql/.md`. `TASK.md` was 663 lines, so its older sessions moved to
  `docs/TASK_ARCHIVE.md` (nothing deleted).

**Tests:** 141 pass (`npm test`) - worker 82, UI 12, D1 15, config 10, auth 5, routing 10,
assets 7, plus the size gate. `npm run lint`, `npm run build` (308 kB / 91.7 kB gzip) and
`wrangler deploy --dry-run` clean. Fixed on the way: the SPA rewrite dropped
`__mail_auth_return`, and the dev Accounts stub had a stale `authuser` after sign-out.

## 2026-10-20 - File size rule (500 target / 800 max) + the splits it required

**Owner request:** write the rule down permanently - keep every code file within 500-800 lines,
aiming for 500; split any file that is already bigger into parts **without changing behaviour or
logic**. Do not just document it: follow it now.

**Rule (AGENTS.md #12, now enforced, not a note):**

- target **≤ 500 lines**, hard max **800**, per `.ts` / `.tsx` / `.mjs`
- over 500 → split in the same session; behaviour identical (same exports, same logic, same
  user-visible text, same tests)
- docs/lock/CSS/JSON/generated output exempt
- `npm run check:sizes` (`tools/check-file-sizes.mjs`) fails > 800, warns > 500, and runs as
  the **first** step of `npm test`, so it does not depend on anyone remembering the rule

**Splits done in this session (all behaviour-preserving):**

| Before | After |
| --- | --- |
| `worker/test/worker.test.ts` **1291** | `helpers.ts` 262 + `health` 68, `session` 260, `messages` 142, `mutations` 121, `drafts` 64, `send` 118, `settings` 96, `inbound` 173, `misc` 60, `accounts` 255 |
| `src/context/MailContext.tsx` **944** | `MailContext.tsx` 252 (composition) + `mailContextTypes.ts` 141, `mailHelpers.ts` 69, `useMailbox.ts` 312, `useCompose.ts` 180, `useMailboxSettings.ts` 80, `useAccountsSwitcher.ts` 119 |
| `worker/src/mail.ts` **527** | `mail.ts` 19 (barrel) + `mail-types.ts` 187, `mail-read.ts` 86, `mail-write.ts` 271 |

Test harness: one `helpers.ts` with real in-memory SQLite + a replaceable upstream stub, and a
live `h` object (`h.env`, `h.stub`, `h.seen`) so every test file shares the same beforeEach
wiring. `test:worker` now runs `worker/test/*.test.ts`.

`toEmailMessage` / `toComposeData` are still re-exported from `MailContext`, so components did
not change. `useMail()` contract is untouched.

**Verified:** `npm run lint` clean, `npm run check:sizes` clean (57 files), `npm test` →
**108 pass** (config 10, auth 5, worker 72, d1 15, ui 6), `npm run build` OK
(304.41 kB / 90.21 kB gzip), preview + `/api/mail/accounts` still fine. `dev-dist/` added to
`.gitignore`.

