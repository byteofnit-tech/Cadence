<div align="center">

# Cadence

**A minimal, local-first day planner, tick tracker, and consistency heatmap built for long-term daily execution across desktop and iPhone.**

![Zero Dependencies](https://img.shields.io/badge/dependencies-zero-10b981?style=flat-square)
![iPhone PWA Ready](https://img.shields.io/badge/iPhone-PWA%20ready-18181b?style=flat-square)
![Cloud Sync](https://img.shields.io/badge/sync-Firebase%20Firestore%20(Free%20Tier)-f59e0b?style=flat-square)
![Offline First](https://img.shields.io/badge/offline-localStorage%20%2B%20SW-0ea5e9?style=flat-square)

[Screenshots](#screenshots) · [Features](#core-features) · [Cloud Sync](#long-term-persistence--free-cloud-sync) · [Quick Start](#quick-start) · [Shortcuts](#keyboard-shortcuts) · [Privacy](#privacy--security)

</div>

---

Cadence brings together the three workflows students rely on every day — **hour-by-hour time blocking**, **end-of-day completion ticks**, and **yearly consistency heatmaps** — in a calm, distraction-free interface with zero build steps and zero external dependencies.

---

## Screenshots

| Day Planner | Week Planner |
| :---: | :---: |
| ![Cadence Day View](https://github.com/user-attachments/assets/1ed9446d-3d2d-4c34-bf28-9dc97bdfceac) | ![Cadence Week View](https://github.com/user-attachments/assets/34c9d72d-d3cd-445a-b8d8-75a6f155144f) |

### Yearly Progress & Consistency Heatmap

![Cadence Progress View](https://github.com/user-attachments/assets/4c275ff5-ebbe-4fa6-93a3-23afadbd7c51)

---

## Core Features

### Hour-by-Hour Time Blocking (`Day` & `Week`)
- **Line-free timeline:** Soft alternating hour bands in both light and dark modes with crisp, floating rounded blocks.
- **Native-feeling scheduling:**
  - **Desktop:** Click or drag empty space to create blocks (15-minute snap), drag vertically or across days in `Week` view to move, and drag the bottom edge to resize.
  - **iPhone / Touch:** Smooth vertical scrolling with zero drag conflict — tap cleanly to create or edit.
- **1-tap Google Calendar–style time picker:** No typing, no `AM/PM` toggles, and no native iOS wheel popup. Changing the start time automatically shifts the end time to preserve duration; the end-time picker displays only valid chronological slots with live durations and `+1 day` badges.
- **Overnight block support:** Late-night sessions crossing midnight (e.g., `11:00 PM → 1:00 AM (+1)` or `3:30 PM → 2:30 AM (+1)`) split visually across midnight with dashed edges while counting once toward stats and streaks.
- **Smart daily workflow:** Automatic overlap layout, live current-time indicator line, 6 calm categories (`Study`, `Classes`, `Coding`, `Projects`, `Health`, `Personal`), and one-click `Copy yesterday` / `Copy to next day` actions.

### Instant Tick Completion
- **Everywhere you look:** Circular tick checkboxes sit directly on every block across **Day**, **Week**, the **End-of-Day Checklist** sidebar, and the **Day Report** audit.
- **Real-time feedback:** Checking off a block immediately updates completion styling, the daily progress ring, header counter, week strip bars, and active streaks.
- **Daily reflection:** Includes an auto-saving per-day reflection note and a compact **last 10 weeks** consistency glimpse in the Day sidebar.

### Progress Tracking & Reports (`Progress`)
- **Four report scopes:** `Day`, `Week`, `Month`, and `Year` views with live KPI cards (**Completion Rate**, **Tasks Ticked**, **Focused Hours**, **Active Streak**).
- **Enhanced Yearly Consistency Map:**
  - Edge-to-edge 53-week rounded grid aligned to `Jan–Dec`, where clicking any square jumps directly to that day's planner.
  - Switch intensity metrics on the fly between **`Rate %`**, **`Hours`**, and **`Blocks`**.
  - **Amber-outlined `0% planned` cells** distinguish scheduled days with zero ticks from unscheduled rest days.
  - Interactive floating hover tooltips showing exact completion fractions, focused hours, and a mini progress bar.
- **Deep breakdowns:** 12-month consistency mini-cards, daily/weekly/monthly focused-hour bar charts, full clickable `Month` calendar matrix, weekly tick-pip cards, and category time breakdown.

---

## Design & Mobile UX

- **Typography:** **`Manrope`** (`500–800`) for clean UI hierarchy paired with **`Outfit`** (`500–800`, `tabular-nums`) for crisp geometric times, dates, percentages, and KPI figures.
- **Adaptive themes:** Warm editorial **Light mode** and obsidian **Dark mode**, dynamically synced with the mobile browser status bar (`<meta name="theme-color">`).
- **iPhone PWA experience:**
  - Installable via Safari → **Share → Add to Home Screen** with custom icons and full-screen standalone launch.
  - Locked `100dvh` mobile viewport with `overscroll-behavior: none` and Dynamic Island / Home-bar safe-area insets to prevent header drift or rubber-band bounce.
  - `16px` mobile form inputs to eliminate iOS Safari auto-zoom on focus.
  - Offline app-shell caching powered by a network-first Service Worker (`sw.js`).

---

## Long-Term Persistence & Free Cloud Sync

Cadence is **local-first** and runs indefinitely on a single device with zero setup (`localStorage` + one-click **Export / Import JSON** backups).

For automatic **iPhone ↔ desktop** sync across years at **$0/month**, it includes optional **Firebase Firestore (Spark free tier)** integration:

- **Built to scale for years:** Stores **one document per day** (`users/{uid}/days/{YYYY-MM-DD}`) rather than a single monolithic file — staying well under 1% of the free daily quota and avoiding Firestore's 1 MB document cap.
- **Persistent mobile sessions:** Explicitly configures `browserLocalPersistence` so the iPhone Home Screen app stays signed in across restarts.
- **Offline & logout protection:**
  - Edits made offline or while signed out are recorded in a local dirty-day queue (`cadence_dirty_days`) and **automatically flushed to Firebase first** upon signing back in — preventing overwrites or lost ticks.
  - Displays a subtle **amber cloud indicator** and a calm recovery banner if a previously synced device is signed out.
  - Remembers your last email, supports **Forgot password?** recovery, and includes a quick **Backup JSON** action inside the Sync modal.
- **Private by design:** Email/Password auth works reliably inside iOS standalone PWAs and is locked down via per-user Firestore Security Rules.

> **Setup Guide:** Follow [SETUP_IPHONE.md](SETUP_IPHONE.md) for a 5-minute walkthrough covering Firebase configuration, free GitHub Pages / Netlify hosting, and iPhone installation.

---

## Quick Start

### Option 1: Open directly (zero setup)
Open `index.html` in any modern browser and bookmark it.

### Option 2: Run a local server (recommended for PWA & Service Worker testing)
```bash
python -m http.server 8765 --bind 127.0.0.1
