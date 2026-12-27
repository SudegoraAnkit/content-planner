# CreatorDesk — YouTube Planner for Indian Creators

Single Spring Boot 4.2 (Java 21) project serving plain JavaScript ES modules (no frontend build step) backed by a local H2 database with Flyway migrations. Tauri-ready (`window.__API_BASE__` in `js/api.js` and configurable `APP_DATA_DIR`).

## Features Included
- **Sign-in & User Isolation**: Both **local account (email/username + password, BCrypt + server session)** and **Google Sign-In (OAuth 2.0)** with CSRF protection (`XSRF-TOKEN` / `X-XSRF-TOKEN`). Every channel, video, script, slot, rule, and check is isolated per user.
- **Channels & Channel Rules**: Create, rename, archive, switch channels, timezone default `Asia/Kolkata`, 13 Indian languages, usual upload time, standard description footer, default privacy `Private`, auto-upload off by default.
- **Plan (Tree, Board, Table)**: Courses (with Modules), Shows (with Seasons), One-off videos, and Shorts. Saving an idea needs only title + format. Drag-and-drop stage board across `Idea → Scripting → Shooting → Editing → Ready to upload → Scheduled → Published`. Field inheritance from Course/Show → Channel. Move or copy unscheduled ideas across channels.
- **Video Page & Script Versions**: Title options, description, tags, links, notes, free script notes OR script blocks (`start`, `end`, `beat`, `visual`, `words`), auto-generated YouTube chapters with validation, script version history & restore.
- **Upload Checklist & Compliance Rules**:
  - Explicit Privacy value required (YouTube 2 Nov 2026 rule)
  - Explicit Paid Promotion answer required every time (YouTube 16 Nov 2026 rule)
  - Explicit Synthetic/AI Content answer required (India IT Rules 20 Feb 2026)
  - ASCI paid promotion label duration calculator (3s ≤15s, 1/3 under 2m, whole brand section ≥2m) + SEBI/Health reminders
  - Shorts duration (≤3 min) and aspect ratio (9:16 or 1:1) check
  - Chapters validation (`00:00` start, 3+ chapters, 10s+ each)
- **Upload Kit**: Always-available manual route with one-click copy for YouTube Studio.
- **Calendar & 2027 Indian Festivals**: Day, Week, Month, and Year busy-day heatmap. Drag slots to reschedule. 2027 gazetted festivals loaded via Flyway with `date may change` flag on Eid, Muharram, and Milad-un-Nabi.
- **Email Preferences, Performance Checks, AI Help & Quota Counters**: Quiet hours, 24–48h slot reminder window, lakh/crore number & ₹ formatting, Aug 27 2026 view-count era comparison flag, 3-part feedback, language-aware AI help with Accept/Edit/Reject/Pin/Save-as-Rule, and separate upload/unit quota counters.

## Running Locally

```powershell
cd yt-content-planner
mvn spring-boot:run
```

Then open `http://127.0.0.1:8080`.

## Enabling Google Sign-In (Optional)

Create OAuth 2.0 Web credentials in Google Cloud Console with authorized redirect URI:

```
http://127.0.0.1:8080/login/oauth2/code/google
```

Set the environment variables before starting:

```powershell
$env:GOOGLE_CLIENT_ID="your-client-id.apps.googleusercontent.com"
$env:GOOGLE_CLIENT_SECRET="your-client-secret"
mvn spring-boot:run
```

## Optional Settings
- `APP_DATA_DIR` — folder for the H2 database file and encrypted token key (default: `./data`). Useful for Tauri desktop packaging.
- `APP_ENCRYPTION_KEY` — Base64-encoded 32-byte AES-256 key (auto-generated into `${APP_DATA_DIR}/.secret.key` if unset).
- `APP_ALLOW_REGISTRATION` — `true` (default) or `false` to lock sign-ups after creating your account.
- `SERVER_ADDRESS` / `SERVER_PORT` — defaults to `127.0.0.1:8080`.
- `AI_API_KEY` — server-side AI key (never exposed to browser).
