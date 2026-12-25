# Cadence

> A minimal, local-first day planner, tick tracker, and long-term consistency heatmap built for daily use across college semesters — on both desktop and iPhone.

![Zero Dependencies](https://img.shields.io/badge/dependencies-zero-10b981?style=flat-square)
![PWA Ready](https://img.shields.io/badge/iPhone-PWA%20ready-18181b?style=flat-square)
![Sync](https://img.shields.io/badge/sync-Firebase%20Firestore%20(Spark%20Free)-f59e0b?style=flat-square)
![Offline First](https://img.shields.io/badge/offline-localStorage%20%2B%20SW-0ea5e9?style=flat-square)

Cadence combines the three things students actually use every day — **hour-by-hour time blocking**, **end-of-day completion ticks**, and **LeetCode-style yearly progress tracking** — inside a calm, clutter-free interface with zero bloat and zero build steps.

---

## Screenshots

| Day Planner | Week Planner |
| :---: | :---: |
| ![Cadence Day View](screenshots/day.png) | ![Cadence Week View](screenshots/week.png) |

### Yearly Progress & Consistency Heatmap
![Cadence Progress View](screenshots/progress.png)

---

## Core Features

### 1. Hour-by-Hour Time Blocking (`Day` & `Week`)
- **Calm, line-free timeline:** Whisper-soft alternating hour bands in both light and dark modes with crisp floating rounded blocks.
- **Effortless scheduling:**
  - *Desktop:* Click or drag empty space to create blocks (15-min snap), drag blocks vertically (or across days in `Week` view) to move, and drag the bottom edge to resize.
  - *iPhone / Touch:* Smooth vertical scrolling with zero drag conflict — tap cleanly to create or edit.
- **Google Calendar–style 1-tap time picker:**
  - No typing, no `AM/PM` toggles, and no native iOS Clock/Timer popup.
  - Picking a start time automatically shifts the end time to preserve duration; the end-time list shows only valid chronological times with live durations and `+1 day` badges.
- **Overnight block support:** Blocks starting late at night and ending the next morning (e.g., `11:00 PM → 1:00 AM (+1)` or `3:30 PM → 2:30 AM (+1)`) split visually across midnight with dashed edges while counting once in stats and streaks.
- **Automatic overlap layout**, live current-time indicator line, 6 calm categories (`Study`, `Classes`, `Coding`, `Projects`, `Health`, `Personal`), and quick `Copy yesterday` / `Copy to next day` actions.

### 2. Instant Tick Completion
- Circular **tick checkboxes** sit directly on every block across **Day**, **Week**, the **End-of-Day Checklist** sidebar, and the **Day Report** audit.
- Ticking updates completion styling, daily progress ring, header counter, week strip bars, and streaks immediately.
- Includes a per-day **auto-saving reflection note** and a compact **last 10 weeks** consistency glimpse in the Day sidebar.

### 3. Enhanced Progress Tracking & Reports (`Progress`)
- **Four report scopes:** `Day`, `Week`, `Month`, and `Year` with live KPI cards (**Completion Rate**, **Tasks Ticked**, **Focused Hours**, **Active Streak**).
- **Yearly Consistency Map (beyond standard LeetCode heatmaps):**
  - Edge-to-edge 53-week rounded grid aligned to `Jan–Dec` with clickable squares that jump straight into that day's planner.
  - Switch intensity metrics on the fly: **`Rate %`**, **`Hours`**, or **`Blocks`**.
  - **Amber-outlined `0% planned` cells** distinguish planned days where nothing was ticked from unscheduled rest days.
  - Interactive floating hover tooltips with exact completion fractions, focused hours, and a mini progress bar.
- **Additional visuals:** 12-month consistency mini-cards, monthly/daily/weekly focused-hour bar charts, full clickable `Month` calendar matrix, weekly tick-pip cards, and category time breakdown.

---

## Design & Mobile UX

- **Typography:** **`Manrope`** (`500–800`) for clean, bold UI text paired with **`Outfit`** (`500–800`, `tabular-nums`) for crisp geometric times, dates, percentages, and KPI figures.
- **Themes:** Warm editorial **Light mode** and obsidian **Dark mode**, dynamically synced with the mobile browser status bar (`<meta name="theme-color">`).
- **Native-feeling iPhone PWA:**
  - Installable via Safari → **Share → Add to Home Screen** with custom crisp icons and standalone full-screen launch.
  - Locked `100dvh` mobile viewport with `overscroll-behavior: none` and Dynamic Island / Home-bar safe-area insets to prevent header drift or rubber-band wobble.
  - `16px` mobile inputs to prevent iOS Safari auto-zoom on focus.
  - Offline app-shell caching via Service Worker (`sw.js`).

---

## Long-Term Persistence & Free Cloud Sync

Cadence is **local-first** and works indefinitely on a single device with zero setup (`localStorage` + one-click **Export / Import JSON** backups).

For automatic **iPhone ↔ laptop** sync across years at **$0/month**, it includes built-in **Firebase Firestore (Spark free tier)** support:

- **Scales for years:** Stores **one document per day** (`users/{uid}/days/{YYYY-MM-DD}`) rather than a single giant document, keeping reads/writes well under 1% of the free daily quota and avoiding Firestore's 1 MB document limit.
- **Persistent sessions:** Explicitly enables `browserLocalPersistence` so your iPhone Home Screen app stays signed in across restarts.
- **Logout & offline safety:**
  - Any edits made while offline or signed out are tracked in a local dirty-day queue (`cadence_dirty_days`) and **automatically flushed to Firebase first** the moment you sign back in — preventing overwrites or lost ticks.
  - Subtle **amber cloud dot** + calm recovery banner appear if a previously signed-in device is ever logged out.
  - Remembers your last email address, provides **Forgot password?** recovery, and includes a quick **Backup JSON** button inside the Sync modal.
- **Private by design:** Email/Password auth works reliably inside iOS standalone PWAs and is protected by per-user Firestore Security Rules.

> See [SETUP_IPHONE.md](SETUP_IPHONE.md) for the 5-minute step-by-step guide to Firebase setup, free Netlify / GitHub Pages hosting, and iPhone installation.

---

## Quick Start

### Run locally (no install required)
- **Zero setup:** Open `index.html` directly in any modern browser and bookmark it.
- **Local HTTP server** (optional, required to test Service Worker caching):
  ```bash
  python -m http.server 8765 --bind 127.0.0.1
  ```
  Then visit `http://127.0.0.1:8765`.

> **Note:** Browsers isolate `localStorage` between `file://` and `http://` URLs. Stick to one URL permanently (or enable Firebase sync) so your history always stays in one place.

### Sample Data
On first load, Cadence displays sample 4th-semester data so you can explore the heatmap and reports immediately. Click **Start fresh** on the top banner (or in the `⋯` menu) whenever you're ready for a clean slate.

---

## Keyboard Shortcuts

| Key | Action |
| :--- | :--- |
| `N` | Create a new time block |
| `T` | Jump to Today |
| `←` / `→` | Step previous / next day or week |
| `1` / `2` / `3` | Switch to `Day` / `Week` / `Progress` |
| `Esc` | Close active modal or menu |

---

## Project Structure

```text
cadence/
├── index.html          # Semantic app shell, PWA tags, modals & top bar
├── styles.css          # Light/dark tokens, responsive layout & line-free grid
├── app.js              # Planner engine, 1-tap picker, ticks, charts & reports
├── sync.js             # Firebase Firestore per-day sync & dirty-day queue
├── firebase-config.js  # Firebase Web App configuration object
├── manifest.json       # PWA install metadata & app icons
├── sw.js               # Network-first offline app-shell Service Worker
├── SETUP_IPHONE.md     # Step-by-step Firebase, hosting & iOS install guide
├── screenshots/        # Preview images referenced in this README
│   ├── day.png
│   ├── week.png
│   └── progress.png
└── icons/
    ├── apple-touch-icon.png  # 180×180 iOS Home Screen icon
    ├── icon-192.png          # 192×192 PWA icon
    └── icon-512.png          # 512×512 maskable PWA icon
```

---

## Privacy & Security

- Configure the following **Firestore Security Rule** so only your authenticated account can read or write your data (even when hosting static files on a public GitHub Pages repository):
  ```javascript
  rules_version = '2';
  service cloud.firestore {
    match /databases/{database}/documents {
      match /users/{userId}/{document=**} {
        allow read, write: if request.auth != null && request.auth.uid == userId;
      }
    }
  }
  ```
- Export a periodic JSON backup via `⋯ → Export backup (JSON)` for an extra offline archive.

---

## Tech Stack

- **Frontend:** Vanilla HTML5, CSS3 (Custom Properties, Grid, `dvh`, Safe-Area Insets), ES6+ JavaScript — **zero npm packages, zero build pipeline**.
- **Charts & Heatmaps:** Custom inline SVG & CSS Grid.
- **Auth & Cloud Database:** Firebase Authentication & Cloud Firestore (optional, Spark free tier).
- **Fonts:** [Manrope](https://fonts.google.com/specimen/Manrope) & [Outfit](https://fonts.google.com/specimen/Outfit) (with graceful system fallbacks).
- **Hosting:** Any static host (GitHub Pages, Netlify, Vercel, Cloudflare Pages).

---

*Built for calm, consistent, long-term daily execution.*
