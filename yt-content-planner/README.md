# CreatorDesk — YouTube Planner for Indian Creators

Single Spring Boot 4.2 (Java 21) project serving plain JavaScript ES modules (no frontend build step) backed by a local H2 database with Flyway migrations. Tauri-ready (`window.__API_BASE__` in `config.js` / `js/api.js` and configurable `APP_DATA_DIR`).

## Features Included
- **Sign-in & User Isolation**: Both **local account (email/username + password, BCrypt + server session)** and **Google Sign-In (OAuth 2.0)** with CSRF protection (`XSRF-TOKEN` / `X-XSRF-TOKEN`). Every channel, video, script, slot, rule, and check is isolated per user.
- **Channels & Channel Rules**: Create, rename, archive, switch channels, timezone default `Asia/Kolkata`, 13 Indian languages, usual upload time, standard description footer, default privacy `Private`, auto-upload off by default, and dedicated **Connect YouTube** OAuth flow (encrypted AES-256-GCM tokens + 7-day Testing expiry warnings).
- **Plan (3-Tier Tree, Board, Table)**:
  - Courses/Shows (`M1`, `M2`… / `S1`, `S2`…) → indented Modules/Seasons with vertical rail → precision grid-aligned video rows (`01`, `02`…, `Stage`, `3/7 checklist`, inline `+ Slot` IST picker, `⋯` overflow menu).
  - Collapse/expand (persisted per channel), course rollup strip (`6 videos · 0 scheduled · 0 published`), auto-collapsed empty buckets, inline rename for both **Courses/Shows** and **Modules/Seasons**, drag-and-drop reordering across courses/modules/standalone buckets, inheritance, and move/copy unscheduled ideas across channels.
- **Video Page & Script Versions**: Title options, description, tags, links, notes, Course/Show & Module/Season assignment, free script notes OR script blocks (`start`, `end`, `beat`, `visual`, `words`), auto-generated YouTube chapters with validation, script version history & restore.
- **Upload Checklist & Upload Kit**:
  - Explicit Privacy value (YouTube 2 Nov 2026 rule) & Paid Promotion answer (16 Nov 2026 rule)
  - Explicit Synthetic/AI Content answer (India IT Rules 20 Feb 2026)
  - ASCI paid promotion label duration calculator (3s ≤15s, 1/3 under 2m, whole brand section ≥2m) + SEBI/Health reminders
  - Shorts duration (≤3 min) and aspect ratio (`9:16` / `1:1`) check
  - Chapters validation (`00:00` start, 3+ chapters, 10s+ each)
  - Always-available manual Upload Kit with one-click copy
- **Calendar & 2027 Indian Festivals**: Day, Week, Month, and Year busy-day heatmap. Drag slots to reschedule. 2027 gazetted festivals loaded via Flyway with `date may change` flag on Eid, Muharram, and Milad-un-Nabi.
- **YouTube Studio–Style Performance Analytics**:
  - **`Fetch channel analytics`** (`7D / 28D / 90D`): subscribers, lifetime views, period views, watch hours, net subs (`+gained / -lost`), avg view duration & %, `%` vs previous period, SVG daily views chart, likes/comments/shares, and Top 5 videos table.
  - Per-video checks store **title, thumbnail, duration, publish date, channel name, deltas, and 3-part feedback**, enforce **strict connected-channel verification**, support **`↻ Refresh`**, and flag checks crossing the 27 Aug 2026 view-count change.
- **Live Gemini AI Help**: Server-side `GeminiClient` respects channel language (natural Roman-script Hinglish when language is Hinglish), audience, tone, and channel rules — with Accept/Edit/Reject, Pin to video, and Save as channel rule (falls back to offline starter drafts when `AI_API_KEY` isn't set).

## Running Locally

```powershell
cd yt-content-planner
mvn spring-boot:run
```

For Google Sign-In, YouTube OAuth, and Gemini AI, create the gitignored file `src/main/resources/application-local.yml` (or set env vars `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AI_API_KEY`):

```powershell
mvn spring-boot:run "-Dspring-boot.run.profiles=local"
```

### Google Cloud Console Redirect URIs
Add these exact URIs to your OAuth 2.0 Web Client:
- `http://localhost:8080/login/oauth2/code/google` (Google Sign-In)
- `http://localhost:8080/api/youtube/callback` (Connect YouTube)
- (and `127.0.0.1:8080` equivalents if used)

Enable both **YouTube Data API v3** and **YouTube Analytics API**, and add your Google account under **Test users** while in Testing mode.

## Hosting (Vercel + Docker Backend)
- Root `vercel.json` serves the static JS UI (`yt-content-planner/src/main/resources/static`).
- Deploy `yt-content-planner/` via its `Dockerfile` (Render / Railway / Fly.io) with a persistent `/data` volume, `APP_CORS_ORIGINS=<your-vercel-url>`, and `SESSION_COOKIE_SECURE=true`.
- Point `window.__API_BASE__` in `config.js` at your backend URL and redeploy Vercel.
