<p align="center">
  <img src="public/favicon.svg" width="80" alt="TechPlanner AI Logo" />
</p>

<h1 align="center">TechPlanner AI</h1>

<p align="center">
  <strong>A local-first, privacy-focused Kanban planner with AI-powered content generation.</strong>
</p>

<p align="center">
  <a href="https://content-planner-eta.vercel.app/">🔗 Live Demo</a> &nbsp;·&nbsp;
  <a href="#-features">Features</a> &nbsp;·&nbsp;
  <a href="#-tech-stack">Tech Stack</a> &nbsp;·&nbsp;
  <a href="#-getting-started">Get Started</a>
</p>

---

## 🎯 What is TechPlanner AI?

TechPlanner AI is a **multi-purpose Kanban planning tool** designed for content creators, developers, and learners. It ships with domain-specific templates for **YouTube content pipelines**, **DSA revision tracking** (with spaced repetition stages), and **course/syllabus planning** — all running **100% locally in your browser** with zero backend servers.

Every board, card, user account, and API key is stored in the browser's **IndexedDB** via Dexie.js. Your data never leaves your machine.

### 🔗 Live Demo

**[https://content-planner-eta.vercel.app/](https://content-planner-eta.vercel.app/)**

---

## ✨ Features

| Feature | Description |
|---------|-------------|
| **🗂️ Kanban Boards** | Drag-and-drop cards between stages to update status instantly |
| **📋 Roadmap View** | Table-style overview of all topics across boards |
| **📅 Calendar View** | Visualize due dates on a monthly calendar grid |
| **🤖 Gemini AI Assistant** | Built-in Google Gemini integration for auto-planning topics, breaking tasks, and custom prompts |
| **👥 Multi-User Auth** | Local signup/signin — each user sees only their own boards and data |
| **🎨 Domain Templates** | Pre-configured boards for YouTube (6-stage pipeline), DSA (spaced repetition), and Learning (mastery tracking) |
| **➕ Dynamic Stages** | Add, rename, or delete Kanban columns on any board |
| **💾 Explicit Save** | "Save Changes" button with visual confirmation on every card |
| **📁 File Sync** | Export AI-generated scripts directly to your local filesystem via the File System Access API |
| **🔒 100% Local-First** | All data stored in IndexedDB. No servers, no tracking, no cloud sync |

---

## 🛠️ Tech Stack

| Layer | Technology |
|-------|-----------|
| **Framework** | [React 19](https://react.dev/) |
| **Build Tool** | [Vite 5](https://vite.dev/) |
| **Database** | [Dexie.js 4](https://dexie.org/) (IndexedDB wrapper) |
| **Reactive Queries** | [dexie-react-hooks](https://dexie.org/docs/Tutorial/React) (`useLiveQuery`) |
| **Icons** | [Lucide React](https://lucide.dev/) |
| **AI Integration** | [Google Gemini API](https://ai.google.dev/) (REST, configurable model) |
| **Linting** | [OxLint](https://oxc.rs/) |
| **Hosting** | [Vercel](https://vercel.com/) (static SPA deployment) |
| **Styling** | Vanilla CSS with CSS custom properties (dark theme) |

---

## 📁 Project Structure

```
content-planner/
├── public/
│   ├── favicon.svg              # App favicon
│   └── icons.svg                # SVG icon sprite
├── src/
│   ├── assets/                  # Static images (hero, logos)
│   ├── components/
│   │   ├── AuthView.jsx         # Glassmorphic signup/signin page
│   │   ├── BoardView.jsx        # Kanban board with drag-and-drop
│   │   ├── CalendarView.jsx     # Monthly calendar grid view
│   │   ├── CardModal.jsx        # Topic detail modal + Gemini AI panel
│   │   ├── ListView.jsx         # Roadmap/table view of all topics
│   │   ├── SettingsView.jsx     # API key & model configuration
│   │   └── Sidebar.jsx          # Navigation sidebar with board list
│   ├── App.jsx                  # Root component (state, routing, handlers)
│   ├── db.js                    # Dexie IndexedDB schema + seed templates
│   ├── index.css                # Global styles, design tokens, dark theme
│   └── main.jsx                 # React DOM entry point
├── index.html                   # HTML shell
├── vite.config.js               # Vite configuration
├── vercel.json                  # Vercel SPA rewrite rules
├── netlify.toml                 # Netlify SPA redirect rules
├── package.json                 # Dependencies & scripts
└── .gitignore
```

---

## 🚀 Getting Started

### Prerequisites

- **Node.js** `>=18.0.0` (tested on `20.12.2`)
- **npm** `>=9.0.0`

### 1. Clone the Repository

```bash
git clone https://github.com/SudegoraAnkit/content-planner.git
cd content-planner
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Start the Development Server

```bash
npm run dev
```

The app will be available at `http://localhost:5173`.

### 4. Build for Production

```bash
npm run build
```

The optimized static output will be generated in the `dist/` directory.

### 5. Preview the Production Build

```bash
npm run preview
```

---

## 🌐 Deployment

### Deploy to Vercel

1. Push your code to GitHub.
2. Import the repository on [vercel.com](https://vercel.com/).
3. Vercel auto-detects Vite — no configuration needed.
4. Every push to `main` triggers an automatic deployment.

**Or use the CLI:**

```bash
npm run build
npx vercel --prod
```

### Deploy to Netlify

1. Push your code to GitHub.
2. Import the repository on [netlify.com](https://netlify.com/).
3. Set the build command to `npm run build` and publish directory to `dist`.
4. The included `netlify.toml` handles SPA routing automatically.

---

## 🤖 Setting Up the AI Assistant

The app integrates with **Google Gemini** for AI-powered content planning.

1. Visit [Google AI Studio](https://aistudio.google.com/) and generate a free API key.
2. Open the app and navigate to the **AI Settings** tab in the sidebar.
3. Paste your API key and select your preferred model:
   - `Gemini 3.5 Flash` — Fastest reasoning (recommended)
   - `Gemini 3.1 Flash-Lite` — High-speed lightweight
   - `Gemini 3 Pro` — Deep reasoning preview
   - `Gemini 2.0 Flash` / `Gemini 1.5 Flash` — Stable legacy models
4. Click **Save Configuration**.
5. Open any topic card and use **Autoplan Topic** or **Break Down Tasks** to generate AI content.

> **Note:** Your API key is stored locally in your browser's IndexedDB. It never touches any server.

---

## 📦 Default Board Templates

When a new user signs up, three pre-configured boards are automatically created:

### 🎥 YouTube Content Planner
| Stage | Purpose |
|-------|---------|
| Ideas | Raw video concepts |
| Outlining | Structure & research |
| Script Completed | Written and reviewed |
| Ready to Record | Final pre-production |
| Scheduled | Queued for upload |
| Published | Live on YouTube |

### 🧠 DSA Tracker (Spaced Repetition)
| Stage | Purpose |
|-------|---------|
| To Study | Not yet attempted |
| In Progress | Currently solving |
| Revise 1 | First revision pass |
| Revise 2 | Second revision pass |
| Revise 3 | Final reinforcement |
| Optimized | Mastered & optimized |

### 🎓 Course & Syllabus Architect
| Stage | Purpose |
|-------|---------|
| To Learn | Identified topics |
| Understanding | Reading & research |
| Practicing | Hands-on exercises |
| Mastered | Fully internalized |

---

## 🔒 Privacy & Security

- **Zero server-side storage** — All data lives in your browser's IndexedDB.
- **No telemetry or analytics** — The app makes no tracking calls.
- **API keys are sandboxed** — Stored per-user in IndexedDB, never transmitted to any server other than Google's Gemini API endpoint.
- **Static deployment** — The app is a pure SPA with no backend. Vercel/Netlify serve only static files.

---

## 📜 License

This project is licensed under the [MIT License](LICENSE).

---

<p align="center">
  Built with ❤️ by <a href="https://github.com/SudegoraAnkit">Ankit Rai</a> for the <a href="https://youtube.com/@TechMoodly">TechMoodly</a> community.
</p>
