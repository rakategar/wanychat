# Wanychat

Auto-DM and auto-reply for Instagram comments, plus TikTok comment automation (keyword reply, AI reply, spam hiding) and Facebook Page comment → Messenger automation with moderation, ManyChat-style. Users sign up with email + password or Google, connect Instagram and/or TikTok through the official permission pages, write a keyword, and every commenter automatically gets a DM with a button, then the link, a follow-up, and AI replies.

```
Browser/PWA ─▶ Vercel (web/, Vite+React)          https://wanychat.remot.in
              │  /api                ─rewrite─▶ n8n VPS (n8n.remot.in) /webhook/wany-api     (Wanychat · Admin API)
              │  /auth               ─rewrite─▶ n8n VPS (n8n.remot.in) /webhook/wany-auth    (Wanychat · Akun: register/login/OTP/reset)
              │  /sa-api             ─rewrite─▶ n8n VPS (n8n.remot.in) /webhook/wany-sa      (Wanychat · Superadmin)
              │  /plans.json         ─rewrite─▶ n8n VPS (n8n.remot.in) /webhook/wany-plans   (Wanychat · Billing, CDN-cached)
              │  /webhook/wany-*     ─rewrite─▶ n8n VPS (n8n.remot.in) /webhook/wany-login|oauth (link IG), wany-google|google-cb,
              │                                   wany-tiktok-start|tiktok-login (Wanychat · TikTok),
              │                                   wany-fb-start|fb-cb (Wanychat · Facebook), wany-unsub, wany-doku
Meta webhook ─────────────────────────────────▶ n8n VPS (n8n.remot.in) /webhook/wany-ig      (Wanychat · Engine, HMAC-verified; object instagram + page)
WhatsApp Cloud API webhook ───────────────────▶ n8n VPS (n8n.remot.in) /webhook/wany-wa      (Wanychat · WhatsApp, HMAC-verified; object whatsapp_business_account)
DOKU ─────────▶ /webhook/wany-doku                                              (Wanychat · Billing)
                                                n8n Scheduler: follow-ups every 30 min, token refresh + Facebook Page token check at 03.00
                                                Billing: pending DOKU order check + downgrade at 04.00
Data: n8n Data Tables wany_settings, wany_rules, wany_contacts, wany_events, wany_followups, wany_accounts, wany_sessions,
      wany_billing, wany_payments, wany_usage, wany_admin_sessions, wany_audit,
      wany_users (Wanychat accounts), wany_otp (email codes, hash only), wany_tt_accounts (TikTok),
      wany_fb_pages (Facebook Pages), wany_wa_accounts (WhatsApp Business numbers),
      wany_products, wany_pay_methods (catalog + payment methods, per group),
      wany_posts, wany_post_targets, wany_media (multi-platform posting)
Media: Cloudflare R2 bucket (S3 API). The browser uploads straight to the bucket with a signed PUT URL; IG/TikTok fetch from media_public_base
Email: n8n "Send Email" nodes with SMTP credential "Wanychat SMTP" (Hostinger contact@remot.in): OTP, invoice, promo
AI:   DeepSeek (deepseek-flash) via n8n credential
```

Vercel only serves static files plus a proxy (`web/vercel.json`), so the `wany_session` session cookie is first-party on the Vercel domain.
The landing page makes no API calls. Every call is one n8n execution, so only panel pages (`#/dashboard` and the others) call `/api`.

## Accounts & sign-in
- **1 Wanychat account (email or Google) → many social accounts.** `wany_users.group_id` is the subscription group key (billing, quota, AI credits); every linked IG account has `wany_accounts.owner_id = group_id` and every TikTok account `wany_tt_accounts.owner_id = group_id`. Engine/Scheduler/Billing still resolve groups with `groupOf()` (`owner_id || ig_user_id`).
- Sessions (`wany_session` cookie, 30 days, SHA-256 in `wany_sessions`) always carry `user_id`; sessions from the old Instagram login (no `user_id`) are rejected, so old users must register once.
- **Old Instagram users**: when a signed-in user links an IG account that already exists from the old login, the old group is claimed (rules, logs, plan and credits come along without row migration). If the user's group already has accounts or a paid plan, the old group's accounts are moved in (refused if the old group still has a paid plan/credits: superadmin merges manually). Linking an IG/TikTok account owned by another Wanychat user is refused. Unlinked accounts get `owner_id = "unlinked"` and an empty token.
- Plan `accounts` counts Instagram + TikTok together. Instagram accounts take the slots first, then TikTok oldest first (`ttActiveInGroup`). AI quota and AI credits are shared across both channels (`groupUsage` includes TikTok `open_id` usage rows).
- **TikTok automation** (`Wanychat · TikTok Automasi`, `code/tt_auto.js`): a Schedule trigger polls every minute, and every account is checked each minute (`tt_poll_free_min` / `tt_poll_paid_min` settings slow this down). Comments are read only for videos whose comment count changed (the latest 10, plus videos a rule names). Only comments newer than the first poll get processed. Rules are `wany_rules` rows with `channel = 'tiktok'`, `account_id = open_id`:
  - hide rules run first;
  - then a keyword match gets a public reply (max 150 chars);
  - then an AI reply (DeepSeek, at most 10 per round).
  - Duplicates are prevented twice: by workflow static data and by `tt_reply`/`tt_hide`/`tt_ai_reply` log rows.
  - Read errors: DNS/connection failures are retried inside `ttCall` (writes only when nothing was sent). Other temporary failures are logged as `tt_error` only after 10 rounds in a row. A deleted video (`video_id is invalid`) is skipped on its own after 6 rounds, logged once per rule as `tt_video_gone`, and checked again every 6 hours; other videos of the account keep running.
  - TikTok may filter spam-like replies so that only the account owner sees them. So the same comment from the same person on a video is answered once per 10 min, variants rotate, and someone already pointed to the bio gets a variant without it when there is one. Replies are re-read once after 5 min; `tt_reply_hidden` is logged when TikTok reports them as missing or not public. The API reads as the owner, so a silent filter may go unnoticed.
  - Unlinking a TikTok account deletes its rules and logs, so a later owner inherits nothing.
- **Facebook Pages** (`Wanychat · Facebook` WanyFacebook0001 for OAuth, automation inside `Wanychat · Engine`):
  - Connect: `wany-fb-start` (`code/fb_start.js`) → Facebook Login dialog (`fb_config_id` when set, else the scope list in `lib_fb.js`) → `wany-fb-cb` (`code/fb_callback.js`): long-lived user token → `/me/accounts` (Page tokens never expire) → every Page the user ticked is linked up to the plan's slots and subscribed (`feed,messages,messaging_postbacks`). Pages owned by another Wanychat group are skipped (the message names the owner's masked email), unless that connection is dead (owner account deleted, no token, `token_error`, or the old token fails a live `/me` check): then the Page admin who just granted access takes it over and the old owner's rules, logs and follow-ups for that Page are deleted, as on unlink. `?warn=` says why a Page was skipped.
  - Facebook Login always signs in a person (the personal profile that manages the Page), never the Page itself; the dashboard shows a guide (`FbGuide` in `web/src/components/Connect.tsx`) before the dialog. While the app's Page permissions only have Standard Access, only people with a role on the Meta app (admin/developer/tester) can log in; everyone else sees Facebook's "Feature unavailable" screen.
  - Rows: `wany_fb_pages` (one per Page, `owner_id = group_id`), session column `fb_page_id`. Rules/logs/contacts/follow-ups reuse the IG tables with `account_id = page_id` (`ig_user_id` holds the PSID).
  - Plan `accounts` gives N Pages on top of N IG + N TikTok (`fbActiveInGroup`), quota shared via `groupUsage`.
  - Engine (`engine_process.js`, `body.object === 'page'`): per comment → `hide_comment` rules first (`fb_hide`) → like (`like_comment`, `fb_like`) → public reply (`/{comment}/comments`) → private reply (`recipient.comment_id`, one per comment, 7 days) → follow-up → AI fallback. Button taps (`RULE:` quick replies) and contacts open the 24 h window. The Page's own comments and edits are ignored.
  - Signature: accepted with `app_secret` or `fb_app_secret`. The scheduler checks each Page token daily (`sched_fb_check.js`) and fills `token_error` (panel shows "Hubungkan ulang").
  - Unlinking a Page removes the webhook subscription and deletes its rules, logs, and follow-ups.
  - Bot detection (`lib_loop.js`, Instagram, Messenger and WhatsApp DMs): the other side can be a bot or AI too (another Wanychat account, another shop's auto reply). From the contact's `wany_events` history, automations stop for 1 hour when three long replies in a row arrive faster than a person can type (6 characters per second), when the same text was sent or received 3 times in 10 minutes, or after 15 automatic replies in 5 minutes. Senders that are themselves connected to Wanychat need only 2 signs. Logged as "Automasi dijeda"; button taps are always answered. The scheduler sends one follow-up per contact and automation (the newest) and marks the others expired. Contacts recognised as a bot in the last 24 hours get no follow-up, because it would start the conversation again.
  - Tests: `node n8n/dev/test_fb.mjs` (fake Graph API: engine, callback, follow-up, token check).
- **Catalog & payment methods** (`#/catalog`, `#/payments`, one per Wanychat account):
  - Tables `wany_products` (sku, name, aliases, price, stock, unit, image, low_stock) and `wany_pay_methods` (`bank` / `ewallet` / `qris`). Admin API actions `products.list|save|stock|delete`, `pay.list|save|delete` (`code/lib_catalog.js` validates: integer stock ≥ 0, bank account 6–20 digits, e-wallet `08…`/`628…`, QRIS needs an uploaded image). Plan `products` caps the catalog (10 / 50 / 300 / 2000).
  - Images reuse the posting upload (`media.start/finish` on `/post-api`); the posting worker keeps catalog/QRIS images out of expiry cleanup.
  - Every AI reply (IG/FB comments, IG/Messenger DM, TikTok comments, WhatsApp) gets `withCatalog()`: up to 15 matching products with price and stock (or HABIS), plus payment methods only when the message asks how to pay. The prompt forbids inventing stock, prices, or payment confirmations.
  - AI DM (IG + Messenger): a `channel = 'dm'` rule with `ai_fallback` (keywords optional) answers DMs that match nothing else, with the last 10 messages as history (`ai_dm` route → `engine_ai_dm_send.js`).
- **Orders from chat** (`#/orders`, table `wany_orders`, `code/lib_orders.js`). Switched on per DM AI rule with `ai_orders` ("AI boleh mencatat pesanan"):
  - The AI context shows each product's code (`sku`, or `P<id>`) and the **available** stock. Available stock = catalog stock minus the qty in open orders. Open orders are `menunggu_bayar` that has not expired, plus `menunggu_verifikasi`.
  - When the customer clearly agrees to buy, the AI ends its reply with `[[ORDER KODE=QTY, …]]`. The send node (`engine_ai_dm_send.js` / `wa_ai_send.js`) then:
    - strips the marker;
    - checks the order: ≤3 open orders per customer, ≤10 lines, qty 1–99 and not above available stock; a repeat of the same order within 30 min is ignored;
    - sends the system-written summary (unique code 1–999 added to the total, payment methods, pay-by time from `order_expiry_hours`, default 24) and then the QRIS images;
    - stores the order only after the summary was delivered.
  - The AI never writes totals or account numbers. It never says a payment is received.
  - **Payment proof.** An image from a customer with an open order (WhatsApp Media API, or the IG/Messenger attachment URL) is handled like this:
    - checked: JPEG/PNG/WebP magic bytes, ≤5 MB;
    - hashed with SHA-256;
    - uploaded with a signed PUT to the private key `proofs/<group>/<order>-<hash12>-<rand>.<ext>` (`s3PutObject`);
    - the order becomes `menunggu_verifikasi` and the customer gets an "accepted, admin will check" reply.
    - Late proofs are still matched up to 3 days after the pay-by time.
  - **Panel actions** `orders.list/confirm/reject/cancel`:
    - The list shows proof images through 1-hour presigned GET URLs, never public URLs, and flags the same image used on two orders.
    - **Confirm** sets `lunas` and lowers catalog stock, never below 0; if stock is short, it returns a warning.
    - **Reject** sets the order back to `menunggu_bayar` with a new deadline.
    - **Cancel** releases the held stock.
    - The customer is told in the original channel: Messenger falls back to the `POST_PURCHASE_UPDATE` tag. Instagram and WhatsApp outside 24 h return `notify_error`, so the seller messages them manually.
  - `auth.me.orders_pending` drives the sidebar badge. The Scheduler (daily at 03.00) marks `menunggu_bayar` orders as `kedaluwarsa` 3 days after the deadline. Before then, expiry is computed when the order is read.
  - Tests: `node n8n/dev/test_orders.mjs`.
- **WhatsApp Business** (official Cloud API; `Wanychat · WhatsApp` WanyWhatsApp0001 for the webhook, connect/rules inside the Admin API):
  - Connect manually (`#/whatsapp`, action `wa.connect`), two modes:
    - **Own Meta app** (default for sellers): the seller makes their own Meta app with the WhatsApp use case, points its webhook to `/webhook/wany-wa` with the verify token from `wa.setup` (`wany-wa-` + HMAC of `verify_token`, so the admin token is never shown), and pastes their App Secret. It is stored per number (`app_secret`, never sent to the browser); webhooks signed with it are trusted **only for numbers that store that secret**.
    - **Wanychat app**: the token was made for app 4227152544202744 (only possible for the app owner's business or its partners); webhooks are signed with `fb_app_secret`.
    - Every Graph call sends `appsecret_proof`, so a token from another app is rejected with a clear message (pick the other mode / wrong App Secret).
  - The user pastes Phone number ID + WABA ID + a permanent System User token. The server reads `/{phone_number_id}`, checks the number is in `/{waba}/phone_numbers`, refuses numbers owned by another group and numbers over the plan's slots, then subscribes the WABA (`POST /{waba}/subscribed_apps`). The token never goes back to the browser.
  - Connect with the Facebook popup (Embedded Signup, action `wa.signup`): the browser sends the OAuth code plus the IDs from the `WA_EMBEDDED_SIGNUP` event; missing IDs (coexistence only returns the WABA, or the event got lost) are looked up from the token. Popup failures never reach the server on their own, so the page posts them to `wa.report` (payload visible in the n8n execution history). Meta refuses the popup for everyone until the app has **business verification** and **Advanced Access** (App Review) for both WhatsApp permissions; until then setting `wa_signup_mode` stays `review` (Superadmin → Teknis → WhatsApp) and the page puts the manual form first. Set it to `open` afterwards.
  - Both ways register a number that is not `CONNECTED` yet (`POST /{phone_number_id}/register`, 6-digit PIN stored per number; the seller can type an existing PIN) and skip coexistence numbers. If Meta refuses, the number is still saved and the dashboard shows "Daftarkan nomor" (`wa.register`) and the reasons from `health_status`. A new WABA must be approved by Meta before its number can be registered.
  - A number owned by another group is refused with the owner's masked email, but only after the new token proved access. If the old connection is dead (token revoked) it is taken over: route `wa_takeover` deletes the old owner's rules and logs first.
  - **Business profile** (`#/profile`, `web/src/pages/WaProfile.tsx`; actions `wa.profile`, `wa.profile.save`, `wa.name.save`): about, description, category, address, email, two websites and the photo are read from and written to Meta directly (`whatsapp_business_profile`), nothing is stored in a table. Only changed fields are sent. The photo is cropped to 640 x 640 in the browser; `api_route.js` opens a Resumable Upload session, the HTTP Request node "Unggah Foto WA" sends the bytes (a Buffer body in a Code node's `helpers.httpRequest` turns into JSON when n8n uses task runners; payment proofs and Inbox attachments are uploaded by HTTP Request nodes for the same reason: "Unggah Bukti", "Unggah Lampiran"), and `wa_profile_save.js` stores the handle. A new display name is reviewed by Meta; once approved, "Pasang nama baru" re-registers the number (`wa.register`), except for coexistence numbers.
  - Customers with a WhatsApp username can arrive without a phone number: `uid` is then the BSUID (`ID.…`, `from_user_id`) and replies use `recipient` instead of `to` (`waTo()` in `lib_wa.js`).
  - Rows: `wany_wa_accounts` (one per number, `owner_id = group_id`), session column `wa_phone_id`. Rules (`channel = 'dm'`, `account_id = phone_number_id`), logs and contacts reuse the shared tables; `ig_user_id` holds the customer's `wa_id`. Usage is counted on the `<group>:wa` usage row.
  - Webhook (`wa_process.js`): signature check (`fb_app_secret`/`app_secret`), dedupe by `wamid`, mark read, `RULE:` button tap → keyword rule (text or reply button) → AI (`wa_ai_send.js`, plus QRIS images when the customer asks how to pay). Images are logged for the seller and never answered; the bot never says a payment is received. Replies only go out inside the 24 h customer-service window (no templates or follow-ups yet). Failed deliveries are logged as `wa_status`.
  - Unlinking a number deletes its rules and logs and unsubscribes the WABA when the group has no other number on it.
  - Tests: `node n8n/dev/test_wa.mjs` (fake Graph API that checks `appsecret_proof`: webhook, per-number secret trust, verify token, AI send, connect in both modes, rules/switch/unlink/status).
- New users go through onboarding (`#/onboarding`: first channel or explore → for whom → heard from → plan, free allowed) before the panel.
- Auth security: scrypt passwords, generic login errors, per-email (8) / per-IP (40) / global (600) attempts per 15 min, 6-digit OTP (10 min, 5 tries, 60 s resend throttle), password reset revokes all sessions, Origin check on every POST.

## Inbox

One page (`#/inbox`) to read and answer the DMs of every connected Instagram account and Facebook Page. Off by default: superadmin → Teknis → Inbox, `inbox_mode` = `off` / `test` (only the emails in `inbox_test`) / `on`. Recording starts when it is opened for an account; older DMs are not imported.
- **Tables** `wany_conversations` (one row per contact and account: last message, `read_at`, `done_at`) and `wany_messages` (one row per message). `wany_inbox` is something else: the webhook queue.
- **Recording** (`code/lib_chat.js`): the Engine, AI replies, follow-ups and order notices all write the messages they receive or send. Customer attachments are copied to the private R2 folder `inbox/` and opened with 6-hour signed URLs; story media is only linked.
- **Human takes over**: a reply from the Inbox pauses the bot for that contact for 60 minutes, and so does a reply typed in the Instagram or Messenger app. Instagram echoes do not name the sending app, so the Engine waits 20 seconds and drops echoes of messages Wanychat sent itself. An echo within 5 seconds of the customer's message is treated as Instagram's own auto reply and does not pause. Payment proofs are still accepted while paused.
- **API** `/inbox-api` → `/webhook/wany-inbox-api`, workflow `Wanychat · Inbox` (WanyInbox0000001, `code/inbox_*.js`): `inbox.sync` (the page polls it every 5 s with a cursor), `inbox.count`, `inbox.thread`, `inbox.send`, `inbox.mark`, `inbox.pause`. `inbox.send` takes a `ref` from the browser, so a retry is never sent twice. Meta allows replies for 24 hours after the customer's last message. Manual replies do not use DM quota and carry no watermark.
- **Retention** (daily scheduler): text 12 months, attachments 90 days, conversations of unlinked accounts removed, at most 150,000 message rows. n8n Data Tables share one size limit (`N8N_DATA_TABLES_MAX_SIZE_BYTES`, default 200 MiB) and **every** insert fails once it is reached, so check that limit before switching to `on`.
- **Attachments out**: `inbox.upload` returns a signed PUT URL (type and size locked), the browser uploads straight to `inbox/<group>/out-*` in the private bucket, then `inbox.send` / `inbox.schedule` passes the key and the server checks the object with HEAD. Limits follow Meta: image JPG/PNG 8 MB, video, audio and PDF 25 MB. Meta takes text or one attachment per message, so the browser sends them as separate messages.
- **Scheduled replies**: table `wany_outbox` (`pending` → `sending` → `sent` / `failed` / `cancelled`). A trigger in the Inbox workflow runs every minute, claims due rows and sends them (`inbox_worker.js`); a time after the 24-hour window is refused when scheduling and checked again when sending. A row stuck in `sending` for 5 minutes is reported in the chat as uncertain and never re-sent automatically. Scheduled replies do not pause the bot. The Scheduler deletes finished rows after a day.
- **Team tools**: internal notes (`wany_messages` with `source` = `note`, never sent), labels and quick replies (`wany_inbox_kit`), favorites and reminders (columns `labels`, `starred`, `remind_at` on `wany_conversations`; a due reminder counts in the menu badge).
- **Backup**: the VPS backup (daily 02:15 WIB) contains the whole n8n database, so both Inbox tables too, and is uploaded encrypted to Google Drive (kept 7 days). The privacy page states these periods; change both together.
- **Deploy**: `python3 tables.py cloud` → `TARGET=cloud python3 build.py` → `python3 deploy_cloud.py IgarEngine000001 IgarSchedule0001 IgarAdminApi0001 WanyInbox0000001 WanySuperAdmin01` (Inbox features only: `IgarSchedule0001 WanyInbox0000001`) → merge the web part → set `inbox_mode`.
- Tests: `node n8n/dev/test_inbox.mjs`.
- After every `build.py`, run `node n8n/dev/test_expr.mjs`: it parses every `{{ }}` expression in all built workflows and renders the four DeepSeek requests, and tests how the answer is read (`lib_ai.js`). n8n only reports a broken expression ("invalid syntax") when the node runs. In `build.py`, write `\\n` for a newline inside a JS string in `{{ }}`.

## Post (`#/posting`): multi-platform posting, live posts, comments
The menu is called **Post** and has three tabs: **Buat post** (composer), **Post terbit** (`?tab=terbit&acc=<type>:<id>&p=<post>`), **Riwayat** (`?tab=riwayat`, scheduled + made with Wanychat). The old `#/comments` opens Post terbit.

One photo, video, or carousel goes to several Instagram accounts, Facebook Pages, and TikTok accounts of the same Wanychat account. Workflow `Wanychat · Posting` (WanyPosting00001):
- **API** `/post-api` → `/webhook/wany-post` (`code/post_route.js`, same session/group checks as the Admin API):
  - `post.config`: destinations + publish permission (IG checked live via `content_publishing_limit`; Facebook live via `/debug_token`, with the stored `scope` as fallback; TikTok via the stored `scope`) + per-account TikTok limits (`/business/video/settings/`).
  - `media.start`: media row + signed PUT URL (content-type and size are signed). Then the browser uploads.
  - `media.finish`: n8n reads the first bytes from the bucket and checks magic bytes, JPEG size, and MP4 duration/resolution/codec/fps. Server values override what the browser claimed; non-media files are deleted.
  - `post.create`: per-platform format rules (`code/lib_post.js`), plan `posts`/month quota, TikTok 15 posts/24 h, Facebook 30 Reels/24 h per Page, IG quota from the API. One `wany_post_targets` row per destination account; `client_ref` makes double submits idempotent.
  - `post.list` / `post.get` / `post.cancel` (queued only) / `post.retry` (failed + retryable only, while media still exists).
- **Live posts & comments** (`code/lib_live.js`, same `/post-api`): `live.list` / `live.edit` / `live.comments` (IG comment switch) / `live.delete`, `comments.list` / `.replies` / `.reply` / `.hide` / `.delete`, always read live from the platform (nothing stored). Deleting a post made with Wanychat sets its target to `deleted`. What each official API allows (checked Dec 29, 2026):

  | | Edit caption | Delete post | Comments |
  |---|---|---|---|
  | Facebook Page | only posts made with this Meta app | yes (`pages_manage_posts`) | read, reply, hide, delete |
  | Instagram (Instagram Login) | no | no (Meta offers it only with Facebook Login) | read, reply, hide, delete, switch on/off per post |
  | TikTok | no | no | read, reply, hide; delete only your own |

  The panel shows this next to the post instead of offering a button that fails.
- **Browser** (`web/src/posting.ts`): images → JPEG (center-cropped to 4:5–1.91:1 when an IG account is selected, max 1080×1920). MP4/MOV "faststart" (moov moved in front, chunk offsets rewritten, no re-encode). The same format rules run live before upload.
- **Worker** (schedule every minute, timeout 58 s, so runs never overlap; max 12 targets per run):
  - Instagram: container (carousel children first) → `FINISHED` → `media_publish` → permalink. A container already `PUBLISHED` (interrupted run) is recovered, never published twice.
  - Facebook Page: 1 photo → `/photos`; 2–10 photos → unpublished `/photos` + `/feed` with `attached_media` (photos only); video → a Reel through `/video_reels` when it is vertical 9:16, 3–90 s, at least 540 px wide and 24–60 fps, otherwise `/videos`. The post ID saved is `<page>_<post>`, the same ID the comment webhook sends, so automations match it. A lost response is looked up on the Page before anything is sent again.
  - TikTok: `/business/video/publish/` or `/business/photo/publish/` → `/business/publish/status/` until `PUBLISH_COMPLETE` + `post_ids`.
  - No automatic publish retries (avoids duplicate posts). Results are logged as `post_published` / `post_failed` events in the account's activity. Expired media (unused 6 h, or 3 days after the schedule) is deleted from the bucket.
- **After publishing**, the status page (`#/posting?post=…`) opens the automation step: one form creates a rule per published account with `post_ids` = the new post ID (existing `rules.save`; the session is switched per account and restored afterwards).
- **Permissions are opt-in**: `/webhook/wany-login?publish=1` adds `instagram_business_content_publish`; `/webhook/wany-tiktok-start?publish=1` adds `video.publish`; `/webhook/wany-fb-start?publish=1` returns to `#/posting` and requires `pages_manage_posts`. With Facebook Login for Business (`fb_config_id`) the permissions come from the configuration at Meta, so `pages_manage_posts` must be ticked there. Pages connected before that need one more "Izinkan posting". The Page admin also needs the task to create content on that Page. Normal connects are unchanged, so an unapproved scope never blocks regular sign-ins.
- **Settings** (superadmin → Teknis → Media posting): `s3_endpoint`, `s3_region` (`auto`), `s3_bucket`, `s3_access_key`, `s3_secret_key`, `media_public_base` (e.g. `https://media.remot.in`, also whitelisted in the CSP in `web/vercel.json`), `post_max_video_mb`. `extra_origins` = extra origins allowed to call the API (e.g. a Vercel preview).
- **Deploy**: `TARGET=cloud python3 build.py` → `python3 deploy_cloud.py WanyPosting00001 WanyFacebook0001` → merge the web part.
- **Tests**:
  - `node n8n/dev/test_posting.mjs`: 84 unit tests with fake IG/TikTok/S3 + real ffmpeg files.
  - `node n8n/dev/test_posting_fb.mjs`: 49 unit tests for the Facebook Page part (fast, no ffmpeg).
  - `node n8n/dev/test_live.mjs`: 47 unit tests for live posts & comments with a fake Graph/TikTok API.
  - `python3 n8n/dev/test_post_api.py`: 32 end-to-end tests against local n8n + `n8n/dev/s3mock.mjs`, a bucket mock that verifies SigV4.

## Folders
| Folder | Contents |
|---|---|
| `web/` | Landing + pricing page (`#/`), panel (`#/dashboard`, `#/automations`, `#/activity`, `#/billing`, `#/settings`), superadmin (`#/admin`), PWA (`public/manifest.webmanifest`, `public/sw.js`) |
| `n8n/code/*.js` | Code-node logic (engine, scheduler, admin API, OAuth) |
| `n8n/build.py` | Assembles the 5 workflows into `n8n/dist/<target>/` from `targets.json` (`//#include lib_*.js` is inlined) |
| `n8n/tables.py` | Creates missing `wany_*` Data Tables / columns for a target (`python3 tables.py cloud`), schema in `cloud_setup.COLUMNS` |
| `n8n/settings_seed.py` | Writes TikTok app keys (from `~/.config/wanychat/tiktok.json`), `mail_secret`, sender settings into `wany_settings` |
| `n8n/link_smtp.py` | Records the SMTP credential ("Wanychat SMTP") so `build.py` attaches it to every email node |
| `n8n/dev/` | Local dev tools: `mailcatcher.mjs` (fake SMTP → `.eml`), `test_auth.py` (account/session audit against local n8n), `test_claim.mjs` (IG claim + TikTok link unit tests), `test_tt_auto.mjs` (TikTok automation unit tests with a fake TikTok API), `test_tt_api.py` (TikTok rules/logs/isolation against local n8n) |
| `n8n/sa_setup.py` | Sets the superadmin username + password (scrypt hash only) and default billing settings |
| `n8n/targets.json` | Data Table IDs, credentials, and workflows per target (`local`, `cloud`). No secrets. |
| `n8n/mcp.py` | Small MCP client. Tokens are read from `~/.config/wanychat/*.json` / `~/.claude.json`, never from the repo |
| `tunnel/` | Old mode: local n8n + Cloudflare tunnel |

## Dashboard language and emoji
- **Language**: `web/src/i18n.ts`. Indonesian is the default; the ID/EN switch (`components/LangToggle.tsx`) sits in the sidebar, the phone top bar and Settings, and is stored in `localStorage` (`wany-lang`). Write both texts in place: `L('Teks', 'Text')`, module constants inside `byLang(() => ({ ... }))`, plurals with `pl()`, plan names with `planLabel()`. Server messages stay Indonesian; `S()` translates them with `server-en.ts`, loaded only in English, so add new server messages there. User content (automations, products, chats) is never translated.
- **Emoji**: `components/Emoji.tsx`. One `EmojiDock` shows a button in whichever text field is focused, so new fields need nothing. Fields that are not sentences (email, password, number, link, search) are skipped by type; add `data-no-emoji` for others.

## Development
```bash
npm --prefix web install
N8N_URL=https://kinasih.app.n8n.cloud npm --prefix web run dev   # panel :5180, proxied to n8n cloud
```
Full local stack (no production data touched):
```bash
node n8n/dev/mailcatcher.mjs &                       # SMTP on 172.17.0.1:1025, mails in n8n/dev/mail/
cd n8n && python3 tables.py local && python3 settings_seed.py local http://localhost:5180
./deploy.sh                                          # then publish the 7 workflows (MCP publish_workflow)
python3 dev/test_auth.py && node dev/test_claim.mjs
npm --prefix ../web run dev                          # panel on :5180, proxied to local n8n
```
The local n8n container needs `NODE_FUNCTION_ALLOW_BUILTIN=crypto` (scrypt/HMAC in Code nodes). Instagram/TikTok/Google OAuth only work on the registered production URLs.

## Changing workflows (n8n cloud)
```bash
cd n8n
TARGET=cloud python3 build.py && python3 deploy_cloud.py   # changes node parameters/code, then publishes
```
`deploy_cloud.py` replaces the whole draft graph (nodes + connections) and then publishes, so the workflow ID stays the same. To deploy just one: `python3 deploy_cloud.py IgarEngine000001`.
Backup before deploying: `python3 backup_cloud.py` saves the live workflows to `n8n/backup/<date>/` (gitignored, local only).
MCP token for n8n cloud: `~/.config/wanychat/n8n-cloud.json` → `{"url": ".../mcp-server/http", "token": "..."}` (chmod 600).

Initial setup, already done: `python3 cloud_setup.py https://wanychat.remot.in` creates the tables and copies settings, rules, and accounts from local.
DeepSeek credential: create it in the n8n cloud UI (Credentials → DeepSeek), then run `python3 link_deepseek.py`.

## Email (SMTP), Google, TikTok setup
1. **SMTP**: n8n → Credentials → SMTP, name `Wanychat SMTP`: host `smtp.hostinger.com`, port 465, SSL on, user `contact@remot.in`, mailbox password. Then `python3 link_smtp.py && TARGET=cloud python3 build.py && python3 deploy_cloud.py`. Test from superadmin → Teknis → Email. DNS for remot.in already has SPF, Hostinger DKIM and DMARC. Hostinger Starter has a low daily send limit: move promo mail to a bulk provider (Brevo etc.) by swapping the credential.
2. **Google login**: Google Cloud Console → OAuth consent screen (External) → Credentials → OAuth client ID (Web). Redirect URIs `https://wanychat.remot.in/webhook/wany-google-cb` (+ `http://localhost:5180/webhook/wany-google-cb` for dev). Fill Client ID/secret in superadmin → Teknis → Login Google.
3. **TikTok** (TikTok API for Business app 7711213753433325620, Accounts API): account-holder redirect URL `https://wanychat.remot.in/webhook/wany-tiktok-login`. App ID/secret (and the Google client from `~/.config/wanychat/google.json`) live in `wany_settings` (`settings_seed.py`), never in the repo. Comment automation runs by polling (see above). If TikTok ever offers a comment webhook for the Accounts API, it can replace the poll in `tt_auto.js`.

## Meta setup (app 4227152544202744 → Instagram → API setup with Instagram login)
1. **Business login settings → OAuth redirect URI**: `https://wanychat.remot.in/webhook/wany-oauth`
2. **Configure webhooks**: Callback URL `https://wanychat.remot.in/webhook/wany-ig`, with Verify token = the `verify_token` row in `wany_settings`.
   Fields: `comments`, `messages`, `messaging_postbacks`.
3. For Instagram accounts outside the app's roles to be able to log in, run App Review (Advanced Access) for
   `instagram_business_basic`, `instagram_business_manage_comments`, `instagram_business_manage_messages`.

## Meta setup (Facebook Page / Messenger, same app 4227152544202744)
1. Add the **Messenger** and **Facebook Login for Business** use cases. Valid OAuth redirect URI: `https://wanychat.remot.in/webhook/wany-fb-cb`.
   Optional: create a Facebook Login for Business configuration (Pages + the permissions below) and put its ID in superadmin → Teknis → `fb_config_id`.
2. Fill superadmin → Teknis → Facebook Page: `fb_app_id` (4227152544202744), `fb_app_secret` (App settings → Basic; the Instagram-login secret is different), `fb_graph_version` (optional).
3. **Webhooks → object Page**: Callback URL `https://wanychat.remot.in/webhook/wany-ig` and the same verify token as Instagram. Fields: `feed`, `messages`, `messaging_postbacks`.
4. App settings: Privacy policy `https://wanychat.remot.in/privacy.html`, data deletion instructions `https://wanychat.remot.in/privacy.html#hapus-data`.
5. App Review (Advanced Access) + Business Verification for `pages_show_list`, `pages_manage_metadata`, `pages_read_engagement`, `pages_read_user_content`, `pages_manage_engagement`, `pages_messaging`, `business_management` (one screencast each). Until then only Pages of people with a role on the app can connect.
6. Deploy: `python3 tables.py cloud` (adds `wany_fb_pages`, `sessions.fb_page_id`, `rules.like_comment`), then `TARGET=cloud python3 build.py && python3 deploy_cloud.py`.

## Meta setup (WhatsApp Business Platform, same app 4227152544202744)
1. Add the **WhatsApp** use case to the app and connect the business portfolio that owns the WhatsApp Business Account.
2. **WhatsApp → Configuration → Webhook**: Callback URL `https://wanychat.remot.in/webhook/wany-wa`, verify token = `verify_token` in `wany_settings`. Subscribe the `messages` field. The webhook is signed with the app secret (`fb_app_secret`).
3. Numbers of the app owner's business connect in "App Wanychat" mode with a System User token (`whatsapp_business_messaging`, `whatsapp_business_management`, never expires).
4. Other sellers use "App Meta sendiri" mode: their own app (WhatsApp use case, **Live** mode), webhook to the same URL with the verify token shown in the panel, System User token for their app, and their App Secret. This does not depend on Wanychat's own verification.
5. Embedded Signup popup: Facebook Login for Business configuration (WhatsApp Embedded Signup variation) in `wa_config_id`. To open it for all sellers: finish business verification, get Advanced Access for `whatsapp_business_messaging` and `whatsapp_business_management` through App Review, then set `wa_signup_mode` to `open`.
6. Optional setting `wa_graph_version` (falls back to `fb_graph_version`, then `v23.0`).
6. Deploy: `python3 tables.py cloud` (adds `wany_orders`, `rules.ai_orders`, `wany_wa_accounts` incl. `app_id`/`app_secret`, `wany_products`, `wany_pay_methods`, `sessions.wa_phone_id`), then `TARGET=cloud python3 build.py && python3 deploy_cloud.py`.

## Superadmin (`https://wanychat.remot.in/#/admin`)
- Users (plan, active period, suspend, force logout), subscription analytics, revenue/profit, AI token usage (estimate), plans & prices, technical settings (Meta, DOKU, AI, maintenance mode, announcement), password + 2FA (TOTP), audit log.
- Initial login: `SA_USER=... SA_PASSWORD=... python3 n8n/sa_setup.py`. **Change the password and turn on 2FA** from the Keamanan tab after your first login.
- Security: scrypt password, 12-hour HttpOnly + SameSite=Strict cookie (Path=/sa-api) tied to the User-Agent, session stored as SHA-256 only, 30-minute idle logout, login limits (5/IP, 20/edge IP, 30 global per 15 minutes), CSRF header + Origin check, every action logged to `wany_audit`.

## Early access (beta mode)
Superadmin → **Early access** tab turns beta mode on/off. While it is on, a new Wanychat account must be approved before it can use the panel.
- **Who is held**: accounts created after `beta_since` (set automatically to "now" when beta mode is first switched on, and again if it is cleared while beta mode is on; set an older date to hold older accounts too). Never held: `appreview@remot.in` (Meta App Review), `midtransreview@remot.in` (Midtrans review) and any email in `beta_allow`. Logic: `n8n/code/lib_beta.js` (`betaState`).
- **User flow**: link in DM `https://wanychat.remot.in/beta` (rewrite to `public/beta.html`, link preview + redirect to `#/beta`) → benefits, duties and one form (name, email, password, main platform, social username, business) → email OTP or Google → the panel only shows the early access screen. The form is kept in `localStorage` (`wany_beta_draft`, 7 days) and sent automatically after sign-in (`beta.apply`). Existing users who sign in while held fill the same form there.
- **Gate**: Admin API and Posting API answer every action except `auth.me`, `auth.logout`, `beta.apply` with `403 {beta_hold: true}`; the panel then reloads `auth.me` and shows the waiting screen. OAuth callbacks and the engine are not gated.
- **Notifications**: the first form submission emails `contact_to` (default `contact@remot.in`, Reply-To = applicant). Editing a pending form does not email again.
- **Decisions** (`sa.beta.decide`): approve gives a free plan for N days (`beta_plan` default `pro`, `beta_days` default 30, billing `source = 'beta'`, never touches a running paid plan, replaces a running free trial) and emails the WhatsApp group link (`beta_wa_link`). Reject or hold again ends a beta gift plan. "Kirim ulang email" resends the approval email. The beta gift counts as "paid before", so no free trial is offered afterwards, and it is not counted as a trial conversion.
- Table `wany_beta` (one row per `uid`). Deploy order: `python3 tables.py cloud` → `TARGET=cloud python3 build.py` → `python3 deploy_cloud.py` (refuses to deploy while a table is still `MISSING`). Then turn beta mode on and fill the WhatsApp group link in the Early access tab.
- Tests: `node n8n/dev/test_beta.mjs`. Demo: `localStorage.wany_demo_beta = form | pending | rejected | approved` with `VITE_DEMO=1`.

## DOKU payments (prepaid, 1 month per payment)
1. DOKU dashboard (production) → Integration → API Keys: Client ID (`BRN-…`) + active Secret Key (`SK-…`) → superadmin → Teknis → DOKU. The DOKU public key and `doku_key_…` API key are not used (they are for SNAP / other DOKU products).
2. DOKU dashboard → Integration → Notification: set the notification URL of **DOKU Checkout and every payment method you enable** to `https://wanychat.remot.in/webhook/wany-doku` (checkout also sends `override_notification_url`).
3. Every method listed in `doku_methods` must be active in the DOKU dashboard, otherwise DOKU answers `PAYMENT CHANNEL IS INACTIVE`.
4. Flow: the user picks a plan + payment method in `#/billing` → `billing.checkout` computes the total (plan price + DOKU fee + 11% VAT on the fee, grossed up and rounded up to Rp 100, so the net received ≥ plan price) → DOKU Checkout (`/checkout/v1/payment`, only that method) → HTTP notification → signature (HMAC-SHA256 over the raw body, Request-Target `/webhook/wany-doku`) is checked and logged, then the status is re-fetched from `GET /orders/v1/status/{invoice}` + amount check → plan active for 1 month (paying again extends from the current end date). The daily 04.00 sync re-checks pending orders from the last 3 days; 3 days after the period ends without payment, the plan drops to Gratis.
5. Fee table (DOKU list prices, before VAT) lives in `n8n/code/lib_doku.js`; override per method with the `doku_fees` setting (JSON `{"METHOD": [percent, rupiah]}`) if DOKU gives you different rates. `doku_fee_to_customer=false` stops charging fees to customers.
6. There is no automatic recurring charge (DOKU Checkout has none); customers pay again each month.

## Plans, accounts, AI credits, analytics
| Plan | Price | DM / month | AI replies / month | IG accounts | WhatsApp numbers | Extras |
|---|---|---|---|---|---|---|
| Gratis | Rp 0 | 100 | 0 (top-up only) | 1 | 0 | DMs end with the "via Wanychat" watermark |
| Kreator | Rp 49rb | 1,000 | 50 | 1 | 0 | follow-up; 14-day free trial |
| Pro | Rp 99rb | 5,000 | 1,000 | 2 | 0 | + AI persona, analytics dashboard; 14-day free trial |
| Bisnis | Rp 249rb | 20,000 | 5,000 | 5 | 5 | + WhatsApp Business, store catalog & payment methods |

- **WhatsApp only on Bisnis** (`plan.wa`, `waLimit()` in `lib_plans.js`): `wa.connect` / `wa.signup` refuse numbers beyond `plan.wa` (0 = "WhatsApp tersedia di paket Bisnis"), and `waActiveInGroup()` makes `wa_process.js` log but not answer messages to numbers of a plan without WhatsApp. Superadmin → Paket edits the number per plan; old `plans` settings without `wa` take the default of the plan with the same ID.
- **Free trial** (`trial` setting, default `{"plans":["kreator","pro"],"days":14}`, the user picks one; trial caps DM at 1,000 and AI at 100): one trial per social account. Every IG/TikTok/FB Page/WhatsApp ID (and the WhatsApp phone number itself, `wn:628…`) in a trial group is written to `wany_trials.social_ids`; a later `trial.start` with any of them is refused, whatever the email. Accounts linked during a trial are added to the ledger on `auth.me`, and the daily billing sync ends a trial whose ledger shares a social ID with an earlier trial of another group (`trial_revoked` audit).

- **Watermark** (`plan.watermark`): `withWatermark()` in `lib_plans.js` appends `watermark_text` (Teknis → Promosi) to every automatic DM, capped at 1,000 characters. Public comment replies are never watermarked.
- **Multiple accounts** (`plan.accounts`): extra accounts get `wany_accounts.owner_id` = the subscription owner. "Akun → Tambah akun Instagram" goes through `/webhook/wany-login?link=1` (the state ends in `-link`, and the callback requires a valid session). Billing, quota (pooled across the group), and credits belong to the owner. `accounts.switch` points the current session at another account in the group. When a plan is downgraded, accounts beyond the limit stop (owner first, then by `connected_at`).
- **AI credit top-up** (`ai_topups` setting, default 100/500/2,000 credits = Rp 10/39/129rb): `billing.checkout {topup}` creates a payment with `kind=topup`, `credits=N`. Once paid, `wany_credits.granted` += N (written only by Billing/superadmin), and the Engine increments `used` once the monthly AI quota is used up. Credits never expire and work on the Gratis plan too. Superadmin can add or remove credits in Pengguna → Kelola.
- **Analytics** (`plan.analytics`): `analytics.get {days}` → `n8n/code/analytics.js` computes from `wany_events` (up to 20,000 most recent rows): funnel, daily trend, leads per post (button taps are attributed to the post of that user's last private reply), per automation, comment heatmap (WIB), top words, and hot leads (CSV export in the browser). Clearing logs also clears analytics.

## Costs and pricing
For comparison, ManyChat Pro is about $29–39/month (~Rp 520–700rb at Rp 18,000/USD), with AI as a separate add-on.

| Cost item | n8n cloud (now) | Self-hosted VPS (target) |
|---|---|---|
| Server | Starter €24 (2,500 executions) / Pro €60 (10,000 executions) | ~Rp 100–150rb/month, unlimited executions |
| AI DeepSeek flash | ~Rp 1–2 per reply | same |
| Executions per DM conversation | ~4–5 (comment, echo, button tap, echo, follow-up) | not limited |

- On a VPS, the costs are covered by 2 Pro customers, and the margin stays above 90% even if they use their full AI quota.
- On n8n cloud, execution quota is the real cost. 10,000 executions ≈ 2,000–2,500 DM conversations per month **for all users combined**. Cloud is only suitable for the beta and the first few customers; move to a VPS once paying users start growing.
- The scheduler runs every 30 minutes on cloud (1,440 executions/month) to save quota. Locally it runs every 5 minutes.
- Plan quotas are enforced by the Engine/Scheduler (`wany_usage` per month): DMs, AI replies, number of automations, follow-ups, AI persona. Plans and prices can be changed from the superadmin dashboard (`plans` setting).
- AI token cost is an **estimate** (characters / 4) × the rate in the Teknis tab; the actual cost is in the DeepSeek dashboard.
