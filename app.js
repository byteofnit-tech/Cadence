/* ============================================================
   Cadence — Minimal Day Planner, Tick Tracker & Progress App
   Zero dependencies • Local-first persistence • Offline-ready
   ============================================================ */

(() => {
  'use strict';

  const STORAGE_KEY = 'cadence_v1_state';
  const HOUR_PX = 64;
  const WEEK_HOUR_PX = 52;
  const DAY_MINUTES = 1440;
  const SNAP_MIN = 15;

  const CATEGORIES = [
    { id: 'study',    label: 'Study',    color: 'var(--cat-study)',    bg: 'var(--cat-study-bg)',    hex: '#6366f1' },
    { id: 'classes',  label: 'Classes',  color: 'var(--cat-classes)',  bg: 'var(--cat-classes-bg)',  hex: '#0ea5e9' },
    { id: 'coding',   label: 'Coding',   color: 'var(--cat-coding)',   bg: 'var(--cat-coding-bg)',   hex: '#10b981' },
    { id: 'projects', label: 'Projects', color: 'var(--cat-projects)', bg: 'var(--cat-projects-bg)', hex: '#d97706' },
    { id: 'health',   label: 'Health',   color: 'var(--cat-health)',   bg: 'var(--cat-health-bg)',   hex: '#e11d48' },
    { id: 'personal', label: 'Personal', color: 'var(--cat-personal)', bg: 'var(--cat-personal-bg)', hex: '#64748b' },
  ];
  const CAT_MAP = Object.fromEntries(CATEGORIES.map(c => [c.id, c]));

  const DOW_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTH_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const DOW_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  const CHECK_SVG = `<svg viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 8.5 6.5 12 13 4.5"/></svg>`;
  const PREV_SVG = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>`;
  const NEXT_SVG = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>`;
  const PLUS_SVG = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`;
  const FLAME_SVG = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>`;

  /* ==================== DATE & FORMAT HELPERS ==================== */
  function toDateKey(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function parseDateKey(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d, 12, 0, 0);
  }

  function todayKey() {
    return toDateKey(new Date());
  }

  function addDays(key, delta) {
    const d = parseDateKey(key);
    d.setDate(d.getDate() + delta);
    return toDateKey(d);
  }

  function startOfWeekKey(key) {
    const d = parseDateKey(key);
    const day = d.getDay(); // 0=Sun..6=Sat
    const diff = day === 0 ? -6 : 1 - day; // Monday start
    d.setDate(d.getDate() + diff);
    return toDateKey(d);
  }

  function getWeekKeys(key) {
    const start = startOfWeekKey(key);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }

  function mondayIndex(date) {
    const d = date.getDay();
    return d === 0 ? 6 : d - 1;
  }

  function minutesToTimeInput(mins) {
    const clamped = Math.max(0, Math.min(DAY_MINUTES - 1, Math.round(mins)));
    const h = Math.floor(clamped / 60);
    const m = clamped % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  function timeInputToMinutes(str) {
    const [h, m] = str.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  }

  function formatTimeShort(mins, compact = false) {
    const mTotal = ((mins % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
    let h = Math.floor(mTotal / 60);
    const m = mTotal % 60;
    const suffix = h >= 12 ? (compact ? 'pm' : 'PM') : (compact ? 'am' : 'AM');
    h = h % 12 || 12;
    if (compact && m === 0) return `${h}${suffix}`;
    if (m === 0) return `${h} ${suffix}`;
    return compact ? `${h}:${String(m).padStart(2, '0')}${suffix}` : `${h}:${String(m).padStart(2, '0')} ${suffix}`;
  }

  function formatRange(startMin, endMin) {
    const isOvernight = endMin > DAY_MINUTES || endMin < startMin;
    const normEnd = ((endMin % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
    const sH = Math.floor(startMin / 60) % 24;
    const sM = startMin % 60;
    const eH = Math.floor(normEnd / 60) % 24;
    const eM = normEnd % 60;
    const sSuf = sH >= 12 ? 'PM' : 'AM';
    const eSuf = eH >= 12 ? 'PM' : 'AM';
    const s12 = sH % 12 || 12;
    const e12 = eH % 12 || 12;
    const sStr = sM ? `${s12}:${String(sM).padStart(2, '0')}` : `${s12}:00`;
    const eStr = eM ? `${e12}:${String(eM).padStart(2, '0')}` : `${e12}:00`;
    const nextTag = isOvernight ? ' (+1)' : '';
    return sSuf === eSuf && !isOvernight
      ? `${sStr} – ${eStr} ${eSuf}`
      : `${sStr} ${sSuf} – ${eStr} ${eSuf}${nextTag}`;
  }

  function formatDuration(mins) {
    if (mins <= 0) return '0m';
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h === 0) return `${m}m`;
    if (m === 0) return `${h}h`;
    return `${h}h ${m}m`;
  }

  function formatHours(mins) {
    const h = mins / 60;
    if (h === 0) return '0h';
    if (h >= 10) return `${h.toFixed(1).replace(/\.0$/, '')}h`;
    return `${h.toFixed(1).replace(/\.0$/, '')}h`;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function uid() {
    return 'b_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function snap(mins) {
    return Math.round(mins / SNAP_MIN) * SNAP_MIN;
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  /* ==================== SAMPLE DATA GENERATOR ==================== */
  function createSeededRandom(seed) {
    let s = seed % 2147483647;
    if (s <= 0) s += 2147483646;
    return () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
  }

  function generateSampleData() {
    const rand = createSeededRandom(202604);
    const today = todayKey();
    const blocks = [];
    const notes = {};

    const weekdayTemplates = [
      { title: 'Morning Run & Mobility', start: 420, end: 465, cat: 'health' },
      { title: 'DSA Practice (LeetCode)', start: 480, end: 570, cat: 'coding' },
      { title: 'OS / DBMS Lecture', start: 600, end: 690, cat: 'classes' },
      { title: 'Computer Networks Lab', start: 720, end: 810, cat: 'classes' },
      { title: 'Semester Project Work', start: 900, end: 1020, cat: 'projects' },
      { title: 'Evening Walk / Gym', start: 1065, end: 1125, cat: 'health' },
      { title: 'Core Subjects Revision', start: 1200, end: 1290, cat: 'study' },
    ];
    const altTitles = {
      study: ['Algorithms Notes & Proofs', 'Digital Electronics Revision', 'System Design Reading', 'DBMS Normalization Practice', 'Microprocessors Study'],
      coding: ['Graphs & DP Practice', 'Codeforces Problem Set', 'SQL Queries Practice', 'Full-Stack Practice', 'Binary Search & Trees'],
      classes: ['Operating Systems Lecture', 'DBMS Theory Class', 'Software Engg Seminar', 'Signals & Systems Class'],
      projects: ['Cadence Planner Feature', 'Minor Project Backend', 'GitHub Open Source Fix', 'API Integration & Testing'],
      health: ['Morning Run (5 km)', 'Strength Training', 'Evening Walk', 'Stretching & Mobility'],
      personal: ['Weekly Room Reset', 'Call Family', 'Read 20 Pages', 'Plan Next Week'],
    };

    // Populate ~240 past days up to yesterday with natural college rhythms
    for (let offset = 240; offset >= 1; offset--) {
      const dateKey = addDays(today, -offset);
      const d = parseDateKey(dateKey);
      const dow = d.getDay(); // 0=Sun, 6=Sat
      const isWeekend = dow === 0 || dow === 6;

      // Natural rest/unplanned days
      if (offset > 12 && ((isWeekend && rand() < 0.28) || (!isWeekend && rand() < 0.08))) {
        continue;
      }

      // A few intentionally missed planned days (0% done) so amber indicator is visible
      const isMissedDay = offset === 19 || offset === 47 || offset === 89;

      // Stronger recent streak (last 11 days active!)
      const highConsistency = offset <= 11;

      const count = isWeekend ? (3 + Math.floor(rand() * 2)) : (4 + Math.floor(rand() * 3));
      const pool = isWeekend
        ? [
            { title: 'Morning Workout', start: 510, end: 570, cat: 'health' },
            { title: 'Deep DSA Session', start: 600, end: 720, cat: 'coding' },
            { title: 'Build Side Project', start: 870, end: 1020, cat: 'projects' },
            { title: 'Weekly Revision & Reading', start: 1080, end: 1170, cat: 'study' },
            { title: 'Plan Upcoming Week', start: 1230, end: 1290, cat: 'personal' },
          ]
        : weekdayTemplates;

      // Slight random subset
      const picked = pool.slice(0, count);
      const completionBias = isMissedDay ? 0 : highConsistency ? 0.84 : (0.45 + rand() * 0.55);

      picked.forEach((tpl, idx) => {
        const altList = altTitles[tpl.cat];
        const title = rand() < 0.55 && altList ? altList[Math.floor(rand() * altList.length)] : tpl.title;
        const done = !isMissedDay && (highConsistency && idx < count - 1 ? true : rand() < completionBias);
        blocks.push({
          id: `s_${dateKey}_${idx}`,
          date: dateKey,
          title,
          startMin: tpl.start,
          endMin: tpl.end,
          category: tpl.cat,
          completed: done,
          note: '',
        });
      });

      if (offset === 1) {
        notes[dateKey] = 'Solid focus on DSA graphs. Finish DBMS joins early tomorrow.';
      }
    }

    // Today's crisp, relatable 4th-semester schedule (partially ticked)
    const todayBlocks = [
      { title: 'Morning Run & Mobility', start: 420, end: 465, cat: 'health', completed: true, note: '4.5 km easy pace' },
      { title: 'DSA Practice — Dynamic Programming', start: 495, end: 600, cat: 'coding', completed: true, note: '3 medium problems: LIS, Coin Change, Knapsack' },
      { title: 'Operating Systems Lecture', start: 630, end: 720, cat: 'classes', completed: true, note: 'CPU Scheduling & Deadlocks' },
      { title: 'DBMS Lab Assignment', start: 840, end: 945, cat: 'classes', completed: true, note: 'Complex joins & indexing queries' },
      { title: 'Semester Project — API Cleanup', start: 990, end: 1095, cat: 'projects', completed: false, note: 'Refactor auth middleware and test endpoints' },
      { title: 'Evening Walk & Reset', start: 1125, end: 1170, cat: 'health', completed: false, note: '' },
      { title: 'Computer Networks Revision', start: 1215, end: 1290, cat: 'study', completed: false, note: 'TCP congestion control & sliding window' },
    ];
    todayBlocks.forEach((b, i) => {
      blocks.push({
        id: `s_${today}_${i}`,
        date: today,
        title: b.title,
        startMin: b.start,
        endMin: b.end,
        category: b.cat,
        completed: b.completed,
        note: b.note,
      });
    });
    notes[today] = 'Start 4th sem strong — tick off the final 3 blocks tonight.';

    // Tomorrow light seed so Week view looks balanced
    const tomorrow = addDays(today, 1);
    [
      { title: 'DSA Morning Warmup', start: 480, end: 570, cat: 'coding' },
      { title: 'DBMS Theory Lecture', start: 630, end: 720, cat: 'classes' },
      { title: 'Project Documentation', start: 930, end: 1020, cat: 'projects' },
      { title: 'Evening Workout', start: 1080, end: 1140, cat: 'health' },
    ].forEach((b, i) => {
      blocks.push({
        id: `s_${tomorrow}_${i}`,
        date: tomorrow,
        title: b.title,
        startMin: b.start,
        endMin: b.end,
        category: b.cat,
        completed: false,
        note: '',
      });
    });

    return {
      blocks,
      notes,
      hasSample: true,
      bannerDismissed: false,
      theme: 'light',
    };
  }

  /* ==================== STATE & PERSISTENCE ==================== */
  let state = loadState();
  let ui = {
    view: 'day',                // 'day' | 'week' | 'progress'
    selectedDate: todayKey(),
    reportRange: 'year',        // 'day' | 'week' | 'month' | 'year'
    heatMetric: 'rate',         // 'rate' | 'hours' | 'blocks'
    editingBlockId: null,
    modalCategory: 'study',
    modalCompleted: false,
    needsScrollToFocus: true,
    confirmCallback: null,
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.blocks)) {
          return {
            blocks: parsed.blocks,
            notes: parsed.notes && typeof parsed.notes === 'object' ? parsed.notes : {},
            hasSample: !!parsed.hasSample,
            bannerDismissed: !!parsed.bannerDismissed,
            theme: parsed.theme === 'dark' ? 'dark' : 'light',
          };
        }
      }
    } catch (e) {
      console.warn('Could not read localStorage:', e);
    }
    const seed = generateSampleData();
    saveStateObj(seed);
    return seed;
  }

  function saveStateObj(obj) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(obj));
    } catch (e) {
      console.warn('Could not save localStorage:', e);
    }
  }

  function saveState() {
    saveStateObj(state);
  }

  function syncDay(dateKey) {
    if (window.CadenceSync && typeof window.CadenceSync.saveDay === 'function' && dateKey) {
      window.CadenceSync.saveDay(dateKey, blocksForDate(dateKey), state.notes[dateKey] || '');
    }
  }

  /* ==================== DATA ANALYTICS HELPERS ==================== */
  function blocksForDate(dateKey) {
    return state.blocks
      .filter(b => b.date === dateKey)
      .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
  }

  // Visual slices for calendar grid: supports overnight blocks spanning into next morning
  // without duplicating them in state or analytics.
  function visualSlicesForDate(dateKey) {
    const slices = [];
    const prevKey = addDays(dateKey, -1);
    for (const b of state.blocks) {
      if (b.date === prevKey && b.endMin > DAY_MINUTES) {
        slices.push({
          ...b,
          visStart: 0,
          visEnd: Math.min(DAY_MINUTES, b.endMin - DAY_MINUTES),
          isOvernightStart: false,
          isOvernightCont: true,
        });
      } else if (b.date === dateKey) {
        slices.push({
          ...b,
          visStart: b.startMin,
          visEnd: Math.min(DAY_MINUTES, b.endMin),
          isOvernightStart: b.endMin > DAY_MINUTES,
          isOvernightCont: false,
        });
      }
    }
    return slices.sort((a, b) => a.visStart - b.visStart || a.visEnd - b.visEnd);
  }

  function dayStats(dateKey) {
    const list = blocksForDate(dateKey);
    const total = list.length;
    let completed = 0;
    let plannedMin = 0;
    let completedMin = 0;
    for (const b of list) {
      const dur = Math.max(0, b.endMin - b.startMin);
      plannedMin += dur;
      if (b.completed) {
        completed++;
        completedMin += dur;
      }
    }
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { dateKey, blocks: list, total, completed, plannedMin, completedMin, pct };
  }

  function aggregateStats(dateKeys) {
    let total = 0;
    let completed = 0;
    let plannedMin = 0;
    let completedMin = 0;
    let activeDays = 0;
    let plannedDays = 0;
    const catTotals = {};
    CATEGORIES.forEach(c => { catTotals[c.id] = { plannedMin: 0, completedMin: 0, total: 0, completed: 0 }; });

    for (const dk of dateKeys) {
      const st = dayStats(dk);
      total += st.total;
      completed += st.completed;
      plannedMin += st.plannedMin;
      completedMin += st.completedMin;
      if (st.total > 0) plannedDays++;
      if (st.completed > 0) activeDays++;
      for (const b of st.blocks) {
        const c = catTotals[b.category] || catTotals.personal;
        const dur = Math.max(0, b.endMin - b.startMin);
        c.plannedMin += dur;
        c.total++;
        if (b.completed) {
          c.completedMin += dur;
          c.completed++;
        }
      }
    }

    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, plannedMin, completedMin, pct, activeDays, plannedDays, catTotals };
  }

  function computeStreaks(upToKey = todayKey()) {
    // Map of dates with >= 1 completed block
    const activeSet = new Set();
    for (const b of state.blocks) {
      if (b.completed) activeSet.add(b.date);
    }

    // Current streak (allowing today to still be in progress if yesterday was active)
    let current = 0;
    let cursor = activeSet.has(upToKey) ? upToKey : addDays(upToKey, -1);
    while (activeSet.has(cursor)) {
      current++;
      cursor = addDays(cursor, -1);
    }

    // Best streak across all recorded history
    const sorted = Array.from(activeSet).sort();
    let best = 0;
    let run = 0;
    let prev = null;
    for (const dk of sorted) {
      if (prev && addDays(prev, 1) === dk) {
        run++;
      } else {
        run = 1;
      }
      if (run > best) best = run;
      prev = dk;
    }

    return { current, best, totalActiveDays: activeSet.size };
  }

  function heatLevelForDay(st, metric) {
    if (st.total === 0) return 'lvl-0';
    if (st.completed === 0) return 'lvl-missed';
    if (metric === 'hours') {
      const h = st.completedMin / 60;
      if (h < 1.5) return 'lvl-1';
      if (h < 3.5) return 'lvl-2';
      if (h < 5.5) return 'lvl-3';
      return 'lvl-4';
    }
    if (metric === 'blocks') {
      if (st.completed <= 1) return 'lvl-1';
      if (st.completed <= 2) return 'lvl-2';
      if (st.completed <= 4) return 'lvl-3';
      return 'lvl-4';
    }
    // default: rate %
    if (st.pct < 35) return 'lvl-1';
    if (st.pct < 65) return 'lvl-2';
    if (st.pct < 90) return 'lvl-3';
    return 'lvl-4';
  }

  /* ==================== OVERLAP COLUMN LAYOUT ==================== */
  function layoutDayBlocks(blocks) {
    if (!blocks.length) return [];
    const startOf = b => (typeof b.visStart === 'number' ? b.visStart : b.startMin);
    const endOf = b => (typeof b.visEnd === 'number' ? b.visEnd : b.endMin);
    const sorted = [...blocks].sort((a, b) => startOf(a) - startOf(b) || (endOf(b) - startOf(b)) - (endOf(a) - startOf(a)));
    const positioned = [];
    let cluster = [];
    let clusterEnd = -1;

    const flushCluster = () => {
      if (!cluster.length) return;
      const colEnds = [];
      const items = cluster.map(b => {
        let col = colEnds.findIndex(end => end <= startOf(b));
        if (col === -1) {
          col = colEnds.length;
          colEnds.push(endOf(b));
        } else {
          colEnds[col] = endOf(b);
        }
        return { block: b, col };
      });
      const totalCols = colEnds.length;
      for (const it of items) {
        positioned.push({ ...it, totalCols });
      }
      cluster = [];
    };

    for (const b of sorted) {
      if (cluster.length && startOf(b) >= clusterEnd) {
        flushCluster();
      }
      cluster.push(b);
      clusterEnd = Math.max(clusterEnd, endOf(b));
    }
    flushCluster();
    return positioned;
  }

  /* ==================== CORE RENDER DISPATCH ==================== */
  function render(preserveScroll = false) {
    document.documentElement.setAttribute('data-theme', state.theme);
    const metaTheme = document.getElementById('themeColorMeta');
    if (metaTheme) metaTheme.setAttribute('content', state.theme === 'dark' ? '#0c0c0e' : '#fafaf8');

    // Header active tab
    document.querySelectorAll('.view-tab').forEach(btn => {
      const active = btn.dataset.view === ui.view;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    // Header today ring
    const tStats = dayStats(todayKey());
    const circ = 2 * Math.PI * 9;
    const fill = document.getElementById('headerRingFill');
    const lbl = document.getElementById('headerRingLabel');
    if (fill && lbl) {
      const offset = tStats.total > 0 ? circ * (1 - tStats.completed / tStats.total) : circ;
      fill.setAttribute('stroke-dasharray', circ.toFixed(2));
      fill.setAttribute('stroke-dashoffset', offset.toFixed(2));
      lbl.textContent = `${tStats.completed}/${tStats.total}`;
    }

    // Demo banner
    const banner = document.getElementById('demoBanner');
    banner.hidden = !(state.hasSample && !state.bannerDismissed);

    // Toggle sections
    const vDay = document.getElementById('viewDay');
    const vWeek = document.getElementById('viewWeek');
    const vProgress = document.getElementById('viewProgress');
    vDay.hidden = ui.view !== 'day';
    vWeek.hidden = ui.view !== 'week';
    vProgress.hidden = ui.view !== 'progress';

    if (ui.view === 'day') {
      const prevScroll = vDay.querySelector('.calendar-scroll')?.scrollTop;
      renderDayView(vDay);
      const scroller = vDay.querySelector('.calendar-scroll');
      if (scroller) {
        if (preserveScroll && typeof prevScroll === 'number') {
          scroller.scrollTop = prevScroll;
        } else if (ui.needsScrollToFocus) {
          scrollToComfortableHour(scroller, HOUR_PX);
          ui.needsScrollToFocus = false;
        } else if (typeof prevScroll === 'number') {
          scroller.scrollTop = prevScroll;
        }
      }
    } else if (ui.view === 'week') {
      const prevScroll = vWeek.querySelector('.week-body-scroll')?.scrollTop;
      renderWeekView(vWeek);
      const scroller = vWeek.querySelector('.week-body-scroll');
      if (scroller) {
        if (preserveScroll && typeof prevScroll === 'number') {
          scroller.scrollTop = prevScroll;
        } else if (ui.needsScrollToFocus) {
          scrollToComfortableHour(scroller, WEEK_HOUR_PX);
          ui.needsScrollToFocus = false;
        } else if (typeof prevScroll === 'number') {
          scroller.scrollTop = prevScroll;
        }
      }
    } else {
      renderProgressView(vProgress);
    }
  }

  function scrollToComfortableHour(scroller, hourPx) {
    const now = new Date();
    const firstBlock = ui.view === 'day' ? blocksForDate(ui.selectedDate)[0] : null;
    let targetHour = 7;
    if (ui.selectedDate === todayKey()) {
      targetHour = clamp(now.getHours() - 2, 5, 16);
    } else if (firstBlock) {
      targetHour = clamp(Math.floor(firstBlock.startMin / 60) - 1, 0, 16);
    }
    scroller.scrollTop = targetHour * hourPx;
  }

  /* ==================== DAY VIEW ==================== */
  function renderDayView(container) {
    const dk = ui.selectedDate;
    const d = parseDateKey(dk);
    const isToday = dk === todayKey();
    const st = dayStats(dk);
    const weekKeys = getWeekKeys(dk);
    const streaks = computeStreaks();
    const noteText = state.notes[dk] || '';

    const titleText = isToday
      ? `Today, ${MONTH_SHORT[d.getMonth()]} ${d.getDate()}`
      : `${DOW_LONG[d.getDay()]}, ${MONTH_SHORT[d.getMonth()]} ${d.getDate()}`;

    const subtitle = st.total > 0
      ? `${d.getFullYear()} · ${st.completed} of ${st.total} completed`
      : `${d.getFullYear()} · No blocks yet`;

    // Hour axis + lines
    let axisHtml = '';
    let linesHtml = '';
    for (let h = 0; h < 24; h++) {
      const y = h * HOUR_PX;
      if (h > 0) {
        axisHtml += `<div class="time-label" style="top:${y}px">${formatTimeShort(h * 60)}</div>`;
      }
      linesHtml += `<div class="hour-line" style="top:${y}px"></div>`;
      linesHtml += `<div class="half-hour-line" style="top:${y + HOUR_PX / 2}px"></div>`;
    }

    // Current time line
    let nowHtml = '';
    if (isToday) {
      const now = new Date();
      const nowMin = now.getHours() * 60 + now.getMinutes();
      nowHtml = `<div class="now-indicator" style="top:${(nowMin / 60) * HOUR_PX}px"></div>`;
    }

    // Positioned blocks (includes overnight continuations from previous night)
    const layout = layoutDayBlocks(visualSlicesForDate(dk));
    const blocksHtml = layout.map(({ block: b, col, totalCols }) => {
      const cat = CAT_MAP[b.category] || CAT_MAP.personal;
      const vStart = b.visStart;
      const vEnd = b.visEnd;
      const top = (vStart / 60) * HOUR_PX + 1;
      const height = Math.max(24, ((vEnd - vStart) / 60) * HOUR_PX - 2);
      const compact = height < 44;
      const widthPct = 100 / totalCols;
      const leftStyle = `calc(${col * widthPct}% + 6px)`;
      const widthStyle = `calc(${widthPct}% - 12px)`;
      const dur = b.endMin - b.startMin;
      const sliceCls = `${b.isOvernightStart ? 'overnight-start' : ''} ${b.isOvernightCont ? 'overnight-cont' : ''}`;
      const titlePrefix = b.isOvernightCont ? '↳ ' : '';

      return `
        <div class="time-block ${b.completed ? 'completed' : ''} ${compact ? 'compact' : ''} ${sliceCls}"
             data-block-id="${b.id}"
             style="top:${top}px; height:${height}px; left:${leftStyle}; width:${widthStyle}; --block-color:${cat.color}; --block-bg:${cat.bg};">
          <button type="button" class="tick-btn ${b.completed ? 'checked' : ''}" data-tick-id="${b.id}" aria-label="${b.completed ? 'Mark incomplete' : 'Mark completed'}" title="${b.completed ? 'Undo completion' : 'Mark completed'}">
            ${CHECK_SVG}
          </button>
          <div class="block-body">
            <div class="block-title">${titlePrefix}${escapeHtml(b.title)}</div>
            ${!compact ? `<div class="block-meta">${formatRange(b.startMin, b.endMin)} · ${formatDuration(dur)}</div>` : ''}
            ${height >= 76 && b.note ? `<div class="block-note">${escapeHtml(b.note)}</div>` : ''}
          </div>
          ${b.isOvernightStart || b.isOvernightCont ? '' : `<div class="resize-handle" data-resize-id="${b.id}" title="Drag to resize"></div>`}
        </div>
      `;
    }).join('');

    // Week strip
    const stripHtml = weekKeys.map((wk, i) => {
      const wd = parseDateKey(wk);
      const ws = dayStats(wk);
      const active = wk === dk;
      const todayMark = wk === todayKey();
      return `
        <button type="button" class="strip-day ${active ? 'active' : ''} ${todayMark ? 'is-today' : ''}" data-select-date="${wk}">
          <span class="strip-dow">${DOW_SHORT[i]}</span>
          <span class="strip-num">${wd.getDate()}</span>
          <span class="strip-dots">
            <span class="strip-bar"><span class="strip-bar-fill" style="width:${ws.total ? ws.pct : 0}%"></span></span>
          </span>
        </button>
      `;
    }).join('');

    // Sidebar ring
    const ringR = 29;
    const ringCirc = 2 * Math.PI * ringR;
    const ringOffset = st.total > 0 ? ringCirc * (1 - st.completed / st.total) : ringCirc;

    // Checklist items
    let checklistHtml = '';
    if (st.blocks.length === 0) {
      const yKey = addDays(dk, -1);
      const hasYesterday = blocksForDate(yKey).length > 0;
      checklistHtml = `
        <div class="empty-checklist">
          Click or drag on the timeline to schedule hour-by-hour blocks.
          <div class="empty-checklist-actions">
            <button type="button" class="btn btn-primary btn-sm" data-action="new-block">${PLUS_SVG} Plan day</button>
            ${hasYesterday ? `<button type="button" class="btn btn-secondary btn-sm" data-action="copy-yesterday">Copy yesterday</button>` : ''}
          </div>
        </div>
      `;
    } else {
      checklistHtml = `<div class="checklist">` + st.blocks.map(b => {
        const cat = CAT_MAP[b.category] || CAT_MAP.personal;
        return `
          <div class="check-item ${b.completed ? 'completed' : ''}">
            <button type="button" class="tick-btn ${b.completed ? 'checked' : ''}" data-tick-id="${b.id}" aria-label="${b.completed ? 'Mark incomplete' : 'Mark completed'}">
              ${CHECK_SVG}
            </button>
            <button type="button" class="check-item-content" data-edit-id="${b.id}">
              <span class="check-item-title">${escapeHtml(b.title)}</span>
              <span class="check-item-meta">
                <span class="cat-dot" style="background:${cat.color}"></span>
                <span>${formatRange(b.startMin, b.endMin)}</span>
              </span>
            </button>
          </div>
        `;
      }).join('') + `</div>`;
    }

    // Mini 10-week heatmap (70 days aligned to Monday)
    const endMon = startOfWeekKey(todayKey());
    const startMini = addDays(endMon, -9 * 7);
    const miniCells = [];
    for (let i = 0; i < 70; i++) {
      const mk = addDays(startMini, i);
      const ms = dayStats(mk);
      const lvl = heatLevelForDay(ms, ui.heatMetric);
      const future = mk > todayKey();
      miniCells.push(`<div class="mini-heat-cell ${lvl}" data-heat-date="${mk}" style="${future ? 'opacity:0.28' : ''}"></div>`);
    }

    container.innerHTML = `
      <div class="page-toolbar">
        <div class="date-nav-group">
          <div class="nav-arrows">
            <button type="button" class="nav-arrow-btn" data-nav-day="-1" aria-label="Previous day">${PREV_SVG}</button>
            <button type="button" class="nav-arrow-btn" data-nav-day="1" aria-label="Next day">${NEXT_SVG}</button>
          </div>
          <button type="button" class="today-pill-btn" data-action="go-today">Today</button>
          <div class="page-title-block">
            <h1 class="page-title">${titleText}</h1>
            <span class="page-subtitle">${subtitle}</span>
          </div>
        </div>
        <div class="toolbar-right">
          <button type="button" class="btn btn-primary btn-sm" data-action="new-block">${PLUS_SVG} <span>Add block</span></button>
        </div>
      </div>

      <div class="week-strip">${stripHtml}</div>

      <div class="day-layout">
        <div class="card calendar-card">
          <div class="calendar-scroll" id="dayCalendarScroll">
            <div class="day-grid-inner">
              <div class="time-axis">${axisHtml}</div>
              <div class="day-canvas" id="dayCanvas" data-date="${dk}">
                ${linesHtml}
                ${nowHtml}
                ${blocksHtml}
              </div>
            </div>
          </div>
          <div class="quick-hint-bar">
            <span>Click or drag empty space to create · Drag block to move · Drag bottom edge to resize</span>
            <span style="font-family:var(--font-mono)">${formatHours(st.plannedMin)} planned</span>
          </div>
        </div>

        <aside class="day-sidebar">
          <div class="card sidebar-card">
            <div class="summary-top">
              <div class="progress-ring-wrap">
                <svg class="progress-ring-svg" viewBox="0 0 68 68" width="68" height="68" aria-hidden="true">
                  <circle cx="34" cy="34" r="${ringR}" class="ring-track" />
                  <circle cx="34" cy="34" r="${ringR}" class="ring-fill" stroke-dasharray="${ringCirc.toFixed(2)}" stroke-dashoffset="${ringOffset.toFixed(2)}" />
                </svg>
                <div class="ring-center">${st.total ? st.pct + '%' : '—'}</div>
              </div>
              <div class="summary-stats">
                <div class="summary-heading">${st.total === 0 ? 'Unplanned day' : st.pct === 100 ? 'All done!' : st.pct >= 70 ? 'Great momentum' : 'Daily progress'}</div>
                <div class="summary-sub">${st.completed} of ${st.total} blocks ticked</div>
                <div class="summary-hours">${formatHours(st.completedMin)} / ${formatHours(st.plannedMin)} focused</div>
              </div>
            </div>
          </div>

          <div class="card sidebar-card">
            <div class="card-header-row">
              <h2 class="card-section-title">End-of-day checklist</h2>
              <span class="card-count-badge">${st.completed}/${st.total}</span>
            </div>
            ${checklistHtml}
          </div>

          <div class="card sidebar-card">
            <div class="card-header-row">
              <h2 class="card-section-title">Daily note</h2>
            </div>
            <textarea class="daily-note-input" id="dailyNoteInput" rows="2" placeholder="Quick reflection or tomorrow's priority...">${escapeHtml(noteText)}</textarea>
          </div>

          <div class="card sidebar-card">
            <div class="card-header-row" style="margin-bottom:4px">
              <h2 class="card-section-title">Last 10 weeks</h2>
              <button type="button" class="btn-link" style="font-size:11.5px" data-action="open-progress">Full report →</button>
            </div>
            <div class="mini-heat-grid">${miniCells.join('')}</div>
            <div class="mini-heat-footer">
              <span class="streak-inline">${FLAME_SVG} ${streaks.current} day streak</span>
              <span>Best ${streaks.best}d</span>
            </div>
          </div>
        </aside>
      </div>
    `;

    // Bind note autosave
    const noteEl = container.querySelector('#dailyNoteInput');
    if (noteEl) {
      noteEl.addEventListener('input', () => {
        state.notes[dk] = noteEl.value;
        saveState();
        syncDay(dk);
      });
    }

    // Bind day canvas interactions
    const canvas = container.querySelector('#dayCanvas');
    if (canvas) attachTimeGridInteractions(canvas, HOUR_PX, false);
  }

  /* ==================== WEEK VIEW ==================== */
  function renderWeekView(container) {
    const weekKeys = getWeekKeys(ui.selectedDate);
    const first = parseDateKey(weekKeys[0]);
    const last = parseDateKey(weekKeys[6]);
    const agg = aggregateStats(weekKeys);

    const rangeLabel = first.getMonth() === last.getMonth()
      ? `${MONTH_SHORT[first.getMonth()]} ${first.getDate()} – ${last.getDate()}, ${last.getFullYear()}`
      : `${MONTH_SHORT[first.getMonth()]} ${first.getDate()} – ${MONTH_SHORT[last.getMonth()]} ${last.getDate()}, ${last.getFullYear()}`;

    let headerColsHtml = `<div class="week-corner"></div>`;
    weekKeys.forEach((wk, i) => {
      const wd = parseDateKey(wk);
      const ws = dayStats(wk);
      const isT = wk === todayKey();
      headerColsHtml += `
        <button type="button" class="week-col-header ${isT ? 'is-today' : ''}" data-open-day="${wk}" title="Open ${wk} in Day view">
          <span class="week-col-dow">${DOW_SHORT[i]}</span>
          <span class="week-col-num">${wd.getDate()}</span>
          <span class="week-col-stat">
            <span>${ws.completed}/${ws.total}</span>
            <span class="week-col-mini-bar"><span class="week-col-mini-fill" style="width:${ws.total ? ws.pct : 0}%"></span></span>
          </span>
        </button>
      `;
    });

    let axisHtml = '';
    let linesHtml = '';
    for (let h = 0; h < 24; h++) {
      const y = h * WEEK_HOUR_PX;
      if (h > 0) axisHtml += `<div class="time-label" style="top:${y}px">${formatTimeShort(h * 60)}</div>`;
      linesHtml += `<div class="hour-line" style="top:${y}px"></div>`;
    }

    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();

    let dayColsHtml = '';
    weekKeys.forEach(wk => {
      const isT = wk === todayKey();
      const layout = layoutDayBlocks(visualSlicesForDate(wk));
      const blocksHtml = layout.map(({ block: b, col, totalCols }) => {
        const cat = CAT_MAP[b.category] || CAT_MAP.personal;
        const vStart = b.visStart;
        const vEnd = b.visEnd;
        const top = (vStart / 60) * WEEK_HOUR_PX + 1;
        const height = Math.max(22, ((vEnd - vStart) / 60) * WEEK_HOUR_PX - 2);
        const widthPct = 100 / totalCols;
        const sliceCls = `${b.isOvernightStart ? 'overnight-start' : ''} ${b.isOvernightCont ? 'overnight-cont' : ''}`;
        const titlePrefix = b.isOvernightCont ? '↳ ' : '';
        return `
          <div class="time-block ${b.completed ? 'completed' : ''} ${height < 38 ? 'compact' : ''} ${sliceCls}"
               data-block-id="${b.id}"
               style="top:${top}px; height:${height}px; left:calc(${col * widthPct}% + 3px); width:calc(${widthPct}% - 6px); --block-color:${cat.color}; --block-bg:${cat.bg};">
            <button type="button" class="tick-btn ${b.completed ? 'checked' : ''}" data-tick-id="${b.id}" aria-label="${b.completed ? 'Mark incomplete' : 'Mark completed'}">
              ${CHECK_SVG}
            </button>
            <div class="block-body">
              <div class="block-title">${titlePrefix}${escapeHtml(b.title)}</div>
              ${height >= 40 ? `<div class="block-meta">${formatTimeShort(b.startMin, true)}–${formatTimeShort(b.endMin, true)}${b.isOvernightStart ? ' +1' : ''}</div>` : ''}
            </div>
            ${b.isOvernightStart || b.isOvernightCont ? '' : `<div class="resize-handle" data-resize-id="${b.id}"></div>`}
          </div>
        `;
      }).join('');

      dayColsHtml += `
        <div class="week-day-col ${isT ? 'is-today' : ''}" data-date="${wk}">
          ${linesHtml}
          ${isT ? `<div class="now-indicator" style="top:${(nowMin / 60) * WEEK_HOUR_PX}px"></div>` : ''}
          ${blocksHtml}
        </div>
      `;
    });

    container.innerHTML = `
      <div class="page-toolbar">
        <div class="date-nav-group">
          <div class="nav-arrows">
            <button type="button" class="nav-arrow-btn" data-nav-day="-7" aria-label="Previous week">${PREV_SVG}</button>
            <button type="button" class="nav-arrow-btn" data-nav-day="7" aria-label="Next week">${NEXT_SVG}</button>
          </div>
          <button type="button" class="today-pill-btn" data-action="go-today">Today</button>
          <div class="page-title-block">
            <h1 class="page-title">${rangeLabel}</h1>
            <span class="page-subtitle">${agg.completed}/${agg.total} done · ${formatHours(agg.completedMin)} focused</span>
          </div>
        </div>
        <div class="toolbar-right">
          <button type="button" class="btn btn-primary btn-sm" data-action="new-block">${PLUS_SVG} <span>Add block</span></button>
        </div>
      </div>

      <div class="card week-card">
        <div class="week-scroll-x">
          <div class="week-header-row">${headerColsHtml}</div>
          <div class="week-body-scroll">
            <div class="week-grid-inner" id="weekGridInner">
              <div class="week-time-axis">${axisHtml}</div>
              ${dayColsHtml}
            </div>
          </div>
        </div>
        <div class="quick-hint-bar">
          <span>Click any day header to open Day view · Drag blocks across days or hours</span>
          <span style="font-family:var(--font-mono)">${agg.pct}% weekly completion</span>
        </div>
      </div>
    `;

    container.querySelectorAll('.week-day-col').forEach(col => {
      attachTimeGridInteractions(col, WEEK_HOUR_PX, true);
    });
  }

  /* ==================== INTERACTIVE DRAG / CREATE / RESIZE ==================== */
  function attachTimeGridInteractions(canvas, hourPx, isWeek) {
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (e.target.closest('.tick-btn')) return; // let click handler toggle tick cleanly

      const isTouch = e.pointerType === 'touch';
      const resizeEl = e.target.closest('.resize-handle');
      const blockEl = e.target.closest('.time-block');
      const canvasRect = canvas.getBoundingClientRect();
      const startY = e.clientY;
      const startX = e.clientX;
      const startOffsetY = e.clientY - canvasRect.top;

      // On touchscreens (iPhone/Android): never hijack vertical scrolling!
      // Open New/Edit block only on a clean tap (< 10px movement).
      if (isTouch) {
        const dateKey = canvas.dataset.date;
        const blockId = blockEl ? blockEl.dataset.blockId : null;
        const anchorMin = clamp(Math.floor(((startOffsetY / hourPx) * 60) / 30) * 30, 0, DAY_MINUTES - 30);
        let cancelled = false;

        const onMove = (ev) => {
          if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 10) {
            cancelled = true;
          }
        };
        const onCancel = () => {
          cancelled = true;
          cleanup();
        };
        const onUp = () => {
          cleanup();
          if (cancelled) return;
          if (blockId) {
            openEditModal(blockId);
          } else {
            openCreateModal({ date: dateKey, startMin: anchorMin, endMin: Math.min(DAY_MINUTES, anchorMin + 60) });
          }
        };
        const cleanup = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onCancel);
        };
        window.addEventListener('pointermove', onMove, { passive: true });
        window.addEventListener('pointerup', onUp, { passive: true });
        window.addEventListener('pointercancel', onCancel, { passive: true });
        return;
      }

      // Case 1: Resize existing block bottom edge (mouse/pen)
      if (resizeEl && blockEl) {
        e.preventDefault();
        e.stopPropagation();
        const block = state.blocks.find(b => b.id === resizeEl.dataset.resizeId);
        if (!block) return;
        const origEnd = block.endMin;
        blockEl.classList.add('is-dragging');
        const metaEl = blockEl.querySelector('.block-meta');

        const onMove = (ev) => {
          const dy = ev.clientY - startY;
          const dMin = snap((dy / hourPx) * 60);
          const nextEnd = clamp(origEnd + dMin, block.startMin + 15, DAY_MINUTES);
          block.endMin = nextEnd;
          const h = Math.max(22, ((nextEnd - block.startMin) / 60) * hourPx - 2);
          blockEl.style.height = `${h}px`;
          if (metaEl) metaEl.textContent = `${formatRange(block.startMin, block.endMin)} · ${formatDuration(nextEnd - block.startMin)}`;
        };
        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          blockEl.classList.remove('is-dragging');
          saveState();
          syncDay(block.date);
          render(true);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        return;
      }

      // Case 2: Move or Click existing block
      if (blockEl) {
        e.preventDefault();
        e.stopPropagation();
        const block = state.blocks.find(b => b.id === blockEl.dataset.blockId);
        if (!block) return;
        const origStart = block.startMin;
        const origEnd = block.endMin;
        const origDate = block.date;
        const dur = origEnd - origStart;
        let moved = false;
        let targetDate = origDate;
        const metaEl = blockEl.querySelector('.block-meta');

        const onMove = (ev) => {
          const dy = ev.clientY - startY;
          const dx = ev.clientX - startX;
          if (!moved && Math.hypot(dx, dy) < 6) return;
          moved = true;
          blockEl.classList.add('is-dragging');

          const dMin = snap((dy / hourPx) * 60);
          const nextStart = clamp(origStart + dMin, 0, DAY_MINUTES - dur);
          block.startMin = nextStart;
          block.endMin = nextStart + dur;
          blockEl.style.top = `${(nextStart / 60) * hourPx + 1}px`;

          if (isWeek) {
            const cols = Array.from(document.querySelectorAll('.week-day-col'));
            const hit = cols.find(c => {
              const r = c.getBoundingClientRect();
              return ev.clientX >= r.left && ev.clientX <= r.right;
            });
            if (hit && hit.dataset.date !== targetDate) {
              targetDate = hit.dataset.date;
              hit.appendChild(blockEl);
            }
          }
          if (metaEl) metaEl.textContent = isWeek ? `${formatTimeShort(block.startMin, true)}–${formatTimeShort(block.endMin, true)}` : `${formatRange(block.startMin, block.endMin)} · ${formatDuration(dur)}`;
        };

        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          blockEl.classList.remove('is-dragging');
          if (!moved) {
            openEditModal(block.id);
          } else {
            block.date = targetDate;
            saveState();
            syncDay(origDate);
            if (targetDate !== origDate) syncDay(targetDate);
            render(true);
            showToast(`Moved to ${formatRange(block.startMin, block.endMin)}`);
          }
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        return;
      }

      // Case 3: Click or Drag on empty space to create a new block
      e.preventDefault();
      const dateKey = canvas.dataset.date;
      const anchorMin = clamp(Math.floor(((startOffsetY / hourPx) * 60) / 30) * 30, 0, DAY_MINUTES - 30);
      let ghost = null;
      let dragged = false;
      let sMin = anchorMin;
      let eMin = Math.min(DAY_MINUTES, anchorMin + 60);

      const onMove = (ev) => {
        const dy = ev.clientY - startY;
        if (!dragged && Math.abs(dy) < 10) return;
        dragged = true;
        const currOffset = clamp(ev.clientY - canvasRect.top, 0, 24 * hourPx);
        const currMin = clamp(snap((currOffset / hourPx) * 60), 0, DAY_MINUTES);
        sMin = Math.min(anchorMin, currMin);
        eMin = Math.max(anchorMin, currMin);
        if (eMin - sMin < 15) eMin = Math.min(DAY_MINUTES, sMin + 30);

        if (!ghost) {
          ghost = document.createElement('div');
          ghost.className = 'drag-create-ghost';
          canvas.appendChild(ghost);
        }
        ghost.style.top = `${(sMin / 60) * hourPx}px`;
        ghost.style.height = `${Math.max(22, ((eMin - sMin) / 60) * hourPx)}px`;
        ghost.textContent = `${formatRange(sMin, eMin)} (${formatDuration(eMin - sMin)})`;
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        if (ghost) ghost.remove();
        openCreateModal({ date: dateKey, startMin: sMin, endMin: eMin });
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }

  /* ==================== PROGRESS & REPORTS VIEW ==================== */
  function renderProgressView(container) {
    const dk = ui.selectedDate;
    const d = parseDateKey(dk);
    const range = ui.reportRange;
    const streaks = computeStreaks();

    let periodLabel = '';
    let dateKeys = [];
    if (range === 'day') {
      periodLabel = `${DOW_LONG[d.getDay()]}, ${MONTH_SHORT[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
      dateKeys = [dk];
    } else if (range === 'week') {
      dateKeys = getWeekKeys(dk);
      const a = parseDateKey(dateKeys[0]);
      const b = parseDateKey(dateKeys[6]);
      periodLabel = a.getMonth() === b.getMonth()
        ? `${MONTH_SHORT[a.getMonth()]} ${a.getDate()} – ${b.getDate()}, ${b.getFullYear()}`
        : `${MONTH_SHORT[a.getMonth()]} ${a.getDate()} – ${MONTH_SHORT[b.getMonth()]} ${b.getDate()}, ${b.getFullYear()}`;
    } else if (range === 'month') {
      const y = d.getFullYear();
      const m = d.getMonth();
      const daysInMonth = new Date(y, m + 1, 0).getDate();
      dateKeys = Array.from({ length: daysInMonth }, (_, i) => toDateKey(new Date(y, m, i + 1)));
      periodLabel = `${MONTH_LONG[m]} ${y}`;
    } else {
      const y = d.getFullYear();
      periodLabel = String(y);
      const start = new Date(y, 0, 1);
      const end = new Date(y, 11, 31);
      for (let cur = new Date(start); cur <= end; cur.setDate(cur.getDate() + 1)) {
        dateKeys.push(toDateKey(cur));
      }
    }

    const agg = aggregateStats(dateKeys);
    const avgPerActiveDay = agg.activeDays > 0 ? (agg.completed / agg.activeDays).toFixed(1) : '0';

    const kpiHtml = `
      <div class="kpi-grid">
        <div class="card kpi-card">
          <div class="kpi-label">Completion rate</div>
          <div class="kpi-value ${agg.pct >= 75 ? 'accent' : ''}">${agg.total ? agg.pct + '%' : '—'}</div>
          <div class="kpi-sub">${agg.completed} of ${agg.total} blocks</div>
        </div>
        <div class="card kpi-card">
          <div class="kpi-label">Tasks ticked</div>
          <div class="kpi-value">${agg.completed}</div>
          <div class="kpi-sub">${range === 'day' ? `${agg.total - agg.completed} remaining` : `Avg ${avgPerActiveDay} / active day`}</div>
        </div>
        <div class="card kpi-card">
          <div class="kpi-label">Focused hours</div>
          <div class="kpi-value">${formatHours(agg.completedMin)}</div>
          <div class="kpi-sub">of ${formatHours(agg.plannedMin)} planned</div>
        </div>
        <div class="card kpi-card">
          <div class="kpi-label">Active streak</div>
          <div class="kpi-value accent">${streaks.current}d</div>
          <div class="kpi-sub">Best ${streaks.best}d · ${agg.activeDays} active ${agg.activeDays === 1 ? 'day' : 'days'}</div>
        </div>
      </div>
    `;

    let bodyHtml = '';
    if (range === 'year') bodyHtml = buildYearReportHtml(d.getFullYear(), agg);
    else if (range === 'month') bodyHtml = buildMonthReportHtml(d.getFullYear(), d.getMonth(), dateKeys, agg);
    else if (range === 'week') bodyHtml = buildWeekReportHtml(dateKeys, agg);
    else bodyHtml = buildDayReportHtml(dk, agg);

    container.innerHTML = `
      <div class="page-toolbar">
        <div class="date-nav-group">
          <div class="nav-arrows">
            <button type="button" class="nav-arrow-btn" data-nav-report="-1" aria-label="Previous period">${PREV_SVG}</button>
            <button type="button" class="nav-arrow-btn" data-nav-report="1" aria-label="Next period">${NEXT_SVG}</button>
          </div>
          <button type="button" class="today-pill-btn" data-action="go-today">Today</button>
          <div class="page-title-block">
            <h1 class="page-title">${periodLabel}</h1>
            <span class="page-subtitle">Progress report</span>
          </div>
        </div>
        <div class="toolbar-right">
          <div class="range-pills" role="tablist" aria-label="Report period">
            ${['day', 'week', 'month', 'year'].map(r => `
              <button type="button" class="range-pill ${range === r ? 'active' : ''}" data-range="${r}">${r[0].toUpperCase() + r.slice(1)}</button>
            `).join('')}
          </div>
        </div>
      </div>
      ${kpiHtml}
      ${bodyHtml}
    `;

    // On mobile/narrow viewports, automatically scroll the Yearly Consistency Map
    // so Today's square (or the selected date) is immediately visible instead of stuck on Jan!
    if (range === 'year') {
      requestAnimationFrame(() => {
        const scroller = container.querySelector('.heatmap-scroll');
        if (!scroller || scroller.scrollWidth <= scroller.clientWidth) return;
        const focusCell = scroller.querySelector(`.heat-cell[data-heat-date="${dk}"]`)
          || scroller.querySelector('.heat-cell.is-today');
        if (focusCell) {
          const sr = scroller.getBoundingClientRect();
          const cr = focusCell.getBoundingClientRect();
          const targetLeft = (cr.left - sr.left) + scroller.scrollLeft - scroller.clientWidth / 2 + cr.width / 2;
          scroller.scrollLeft = Math.max(0, targetLeft);
        }
      });
    }
  }

  /* ---- Year Report: Enhanced LeetCode-style Heatmap + 12-Month Cards ---- */
  function buildYearReportHtml(year, agg) {
    const tKey = todayKey();
    const jan1 = new Date(year, 0, 1, 12, 0, 0);
    const dec31 = new Date(year, 11, 31, 12, 0, 0);

    // Pad start back to Monday and end forward to Sunday
    const gridStart = new Date(jan1);
    gridStart.setDate(gridStart.getDate() - mondayIndex(jan1));
    const gridEnd = new Date(dec31);
    const endDow = mondayIndex(dec31);
    gridEnd.setDate(gridEnd.getDate() + (6 - endDow));

    const cells = [];
    const monthPositions = new Array(12).fill(-1);
    let weekCol = 0;
    let rowIdx = 0;

    for (let cur = new Date(gridStart); cur <= gridEnd; cur.setDate(cur.getDate() + 1)) {
      const key = toDateKey(cur);
      const inYear = cur.getFullYear() === year;
      if (inYear && cur.getDate() === 1) {
        monthPositions[cur.getMonth()] = weekCol;
      }

      if (!inYear) {
        cells.push(`<div class="heat-cell outside"></div>`);
      } else {
        const st = dayStats(key);
        const lvl = heatLevelForDay(st, ui.heatMetric);
        const isFuture = key > tKey;
        const isT = key === tKey;
        cells.push(`<div class="heat-cell ${lvl} ${isFuture ? 'is-future' : ''} ${isT ? 'is-today' : ''}" data-heat-date="${key}"></div>`);
      }

      rowIdx++;
      if (rowIdx === 7) {
        rowIdx = 0;
        weekCol++;
      }
    }

    const totalWeeks = weekCol;
    const monthLabels = new Array(totalWeeks).fill('');
    monthPositions.forEach((col, m) => {
      if (col >= 0 && col < totalWeeks) monthLabels[col] = MONTH_SHORT[m];
    });
    const monthHeaderHtml = monthLabels.map(lbl => `<span>${lbl}</span>`).join('');

    // 12-month consistency mini cards
    const monthCardsHtml = MONTH_SHORT.map((name, m) => {
      const days = new Date(year, m + 1, 0).getDate();
      const keys = Array.from({ length: days }, (_, i) => toDateKey(new Date(year, m, i + 1)));
      const ms = aggregateStats(keys);
      return `
        <button type="button" class="month-mini-card" data-jump-month="${year}-${String(m + 1).padStart(2, '0')}">
          <div class="month-mini-top">
            <span class="month-mini-name">${name}</span>
            <span class="month-mini-pct">${ms.total ? ms.pct + '%' : '—'}</span>
          </div>
          <div class="month-mini-bar"><div class="month-mini-fill" style="width:${ms.total ? ms.pct : 0}%"></div></div>
          <div class="month-mini-meta">${ms.completed}/${ms.total} · ${formatHours(ms.completedMin)}</div>
        </button>
      `;
    }).join('');

    // Monthly bar chart data
    const monthlyBars = MONTH_SHORT.map((label, m) => {
      const days = new Date(year, m + 1, 0).getDate();
      const keys = Array.from({ length: days }, (_, i) => toDateKey(new Date(year, m, i + 1)));
      const ms = aggregateStats(keys);
      return { label, planned: ms.plannedMin / 60, completed: ms.completedMin / 60 };
    });

    return `
      <div class="card heatmap-card">
        <div class="heatmap-header">
          <div class="heatmap-title-group">
            <h2>Yearly Consistency Map</h2>
            <p>${agg.activeDays} active days in ${year} · Click any square to open that day's planner</p>
          </div>
          <div class="metric-toggle" role="group" aria-label="Heatmap intensity metric">
            <button type="button" class="metric-btn ${ui.heatMetric === 'rate' ? 'active' : ''}" data-metric="rate">Rate %</button>
            <button type="button" class="metric-btn ${ui.heatMetric === 'hours' ? 'active' : ''}" data-metric="hours">Hours</button>
            <button type="button" class="metric-btn ${ui.heatMetric === 'blocks' ? 'active' : ''}" data-metric="blocks">Blocks</button>
          </div>
        </div>

        <div class="heatmap-scroll">
          <div class="heatmap-wrap">
            <div class="heatmap-months" style="grid-template-columns: repeat(${totalWeeks}, minmax(13px, 1fr));">${monthHeaderHtml}</div>
            <div class="heatmap-body">
              <div class="heatmap-dow-col">
                <span>Mon</span><span></span><span>Wed</span><span></span><span>Fri</span><span></span><span></span>
              </div>
              <div class="heatmap-grid" style="grid-template-columns: repeat(${totalWeeks}, minmax(13px, 1fr));">${cells.join('')}</div>
            </div>
          </div>
        </div>

        <div class="heatmap-footer">
          <span>Amber outline marks a planned day with 0% ticked — distinct from rest days.</span>
          <div class="heatmap-legend">
            <span class="legend-group"><span class="legend-swatch lvl-missed"></span><span>0% planned</span></span>
            <span class="legend-group">
              <span>Less</span>
              <span class="legend-swatch lvl-0"></span>
              <span class="legend-swatch lvl-1"></span>
              <span class="legend-swatch lvl-2"></span>
              <span class="legend-swatch lvl-3"></span>
              <span class="legend-swatch lvl-4"></span>
              <span>More</span>
            </span>
          </div>
        </div>
      </div>

      <div class="year-months-grid">${monthCardsHtml}</div>

      <div class="report-grid">
        <div class="card report-card">
          <h3 class="report-card-title">Monthly focused hours</h3>
          <p class="report-card-sub">Completed hours (green) vs planned hours (subtle)</p>
          ${renderBarChartSvg(monthlyBars, 210)}
        </div>
        <div class="card report-card">
          <h3 class="report-card-title">Category breakdown</h3>
          <p class="report-card-sub">Where your completed hours went in ${year}</p>
          ${renderCategoryBreakdownHtml(agg)}
        </div>
      </div>
    `;
  }

  /* ---- Month Report: Big Calendar Heatmap + Daily Trend ---- */
  function buildMonthReportHtml(year, month, dateKeys, agg) {
    const firstDow = mondayIndex(new Date(year, month, 1));
    const blanks = Array.from({ length: firstDow }, () => `<div class="month-cell empty"></div>`).join('');
    const tKey = todayKey();

    const dayCells = dateKeys.map((dk, i) => {
      const st = dayStats(dk);
      const isT = dk === tKey;
      let cls = '';
      if (st.total > 0) {
        if (st.completed === 0) cls = 'm-missed';
        else if (st.pct < 35) cls = 'm-lvl-1';
        else if (st.pct < 65) cls = 'm-lvl-2';
        else if (st.pct < 90) cls = 'm-lvl-3';
        else cls = 'm-lvl-4';
      }
      return `
        <button type="button" class="month-cell ${cls} ${isT ? 'is-today' : ''}" data-open-day="${dk}" data-heat-date="${dk}">
          <div class="month-cell-top">
            <span class="month-cell-num">${i + 1}</span>
            ${st.total ? `<span class="month-cell-pct">${st.pct}%</span>` : ''}
          </div>
          ${st.total ? `
            <div class="month-cell-bottom">
              <div class="month-cell-bar"><div class="month-cell-bar-fill" style="width:${st.pct}%"></div></div>
              <span class="month-cell-stat">${st.completed}/${st.total} · ${formatHours(st.completedMin)}</span>
            </div>
          ` : `<div class="month-cell-bottom"><span class="month-cell-stat" style="opacity:0.45">—</span></div>`}
        </button>
      `;
    }).join('');

    const dailyBars = dateKeys.map((dk, i) => {
      const st = dayStats(dk);
      return {
        label: (i === 0 || (i + 1) % 5 === 0 || i === dateKeys.length - 1) ? String(i + 1) : '',
        planned: st.plannedMin / 60,
        completed: st.completedMin / 60,
      };
    });

    return `
      <div class="card heatmap-card">
        <div class="heatmap-header">
          <div class="heatmap-title-group">
            <h2>${MONTH_LONG[month]} Calendar Matrix</h2>
            <p>Click any date to plan or tick its tasks</p>
          </div>
        </div>
        <div class="month-matrix-dow">${DOW_SHORT.map(w => `<span>${w}</span>`).join('')}</div>
        <div class="month-matrix">${blanks}${dayCells}</div>
      </div>

      <div class="report-grid">
        <div class="card report-card">
          <h3 class="report-card-title">Daily hours trend</h3>
          <p class="report-card-sub">Completed vs planned hours across the month</p>
          ${renderBarChartSvg(dailyBars, 195)}
        </div>
        <div class="card report-card">
          <h3 class="report-card-title">Category breakdown</h3>
          <p class="report-card-sub">Focus time distribution in ${MONTH_SHORT[month]}</p>
          ${renderCategoryBreakdownHtml(agg)}
        </div>
      </div>
    `;
  }

  /* ---- Week Report: Hours Bar Chart + Daily Tick Pips ---- */
  function buildWeekReportHtml(weekKeys, agg) {
    const tKey = todayKey();
    const bars = weekKeys.map((wk, i) => {
      const st = dayStats(wk);
      return { label: DOW_SHORT[i], planned: st.plannedMin / 60, completed: st.completedMin / 60 };
    });

    const tickCards = weekKeys.map((wk, i) => {
      const st = dayStats(wk);
      const wd = parseDateKey(wk);
      const pips = st.blocks.map(b => `<span class="task-pip ${b.completed ? 'done' : ''}" title="${escapeHtml(b.title)}"></span>`).join('');
      return `
        <button type="button" class="week-tick-card ${wk === tKey ? 'is-today' : ''}" data-open-day="${wk}" data-heat-date="${wk}">
          <div class="week-tick-head">
            <span class="week-tick-day">${DOW_SHORT[i]} ${wd.getDate()}</span>
            <span class="week-tick-frac">${st.completed}/${st.total}</span>
          </div>
          <div class="week-tick-dots">${pips || `<span style="font-size:11px;color:var(--text-muted)">Rest</span>`}</div>
          <div style="font-family:var(--font-mono);font-size:10.5px;color:var(--text-muted)">${formatHours(st.completedMin)} done</div>
        </button>
      `;
    }).join('');

    return `
      <div class="report-grid">
        <div class="card report-card">
          <h3 class="report-card-title">Weekly hours breakdown</h3>
          <p class="report-card-sub">Completed hours (green) inside planned hours</p>
          ${renderBarChartSvg(bars, 220, true)}
          <div class="week-ticks-grid">${tickCards}</div>
        </div>
        <div class="card report-card">
          <h3 class="report-card-title">Category breakdown</h3>
          <p class="report-card-sub">Time completed by category this week</p>
          ${renderCategoryBreakdownHtml(agg)}
        </div>
      </div>
    `;
  }

  /* ---- Day Report: Interactive Audit Checklist + Category Split ---- */
  function buildDayReportHtml(dk, agg) {
    const st = dayStats(dk);
    const note = state.notes[dk];

    const auditHtml = st.blocks.length === 0
      ? `<div class="empty-checklist">No blocks planned for this day. <div class="empty-checklist-actions"><button type="button" class="btn btn-primary btn-sm" data-open-day="${dk}">Open day planner</button></div></div>`
      : `<div class="audit-list">` + st.blocks.map(b => {
          const cat = CAT_MAP[b.category] || CAT_MAP.personal;
          return `
            <div class="audit-row ${b.completed ? 'completed' : ''}">
              <button type="button" class="tick-btn ${b.completed ? 'checked' : ''}" data-tick-id="${b.id}" aria-label="Toggle completed">
                ${CHECK_SVG}
              </button>
              <div class="audit-row-body">
                <div class="audit-row-title">${escapeHtml(b.title)}</div>
                <div class="audit-row-meta">
                  <span class="cat-dot" style="background:${cat.color}"></span>
                  <span>${cat.label}</span>
                  <span>·</span>
                  <span>${formatRange(b.startMin, b.endMin)} (${formatDuration(b.endMin - b.startMin)})</span>
                </div>
              </div>
              <span class="audit-status-pill ${b.completed ? 'done' : ''}">${b.completed ? 'Done' : 'Pending'}</span>
            </div>
          `;
        }).join('') + `</div>`;

    return `
      <div class="report-grid">
        <div class="card report-card">
          <div class="card-header-row" style="margin-bottom:4px">
            <h3 class="report-card-title">Day accomplishment audit</h3>
            <button type="button" class="btn-link" style="font-size:12px" data-open-day="${dk}">Edit timeline →</button>
          </div>
          <p class="report-card-sub">Tick off anything you wrapped up on this day</p>
          ${auditHtml}
          ${note ? `<div style="margin-top:14px;padding:10px 12px;border-radius:9px;background:var(--surface-subtle);font-size:12.5px;color:var(--text-secondary)"><strong>Note:</strong> ${escapeHtml(note)}</div>` : ''}
        </div>
        <div class="card report-card">
          <h3 class="report-card-title">Category breakdown</h3>
          <p class="report-card-sub">Completed vs planned hours</p>
          ${renderCategoryBreakdownHtml(agg)}
        </div>
      </div>
    `;
  }

  /* ---- Reusable SVG Bar Chart ---- */
  function renderBarChartSvg(items, height = 200, showValueLabels = false) {
    const width = 620;
    const padL = 32;
    const padR = 10;
    const padT = 20;
    const padB = 26;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const maxVal = Math.max(1, ...items.map(it => Math.max(it.planned, it.completed)));
    const niceMax = maxVal <= 4 ? Math.ceil(maxVal) : Math.ceil(maxVal / 2) * 2;
    const step = plotW / Math.max(1, items.length);
    const barW = Math.max(5, Math.min(34, step * 0.62));

    let grid = '';
    for (let i = 0; i <= 3; i++) {
      const val = (niceMax / 3) * i;
      const y = padT + plotH - (val / niceMax) * plotH;
      grid += `
        <line x1="${padL}" y1="${y}" x2="${width - padR}" y2="${y}" stroke="var(--border-subtle)" stroke-width="1" />
        <text x="${padL - 7}" y="${y + 3.5}" text-anchor="end" fill="var(--text-muted)" font-size="10" font-family="var(--font-mono)">${val === 0 ? '0' : val.toFixed(niceMax < 4 ? 1 : 0).replace(/\.0$/, '')}h</text>
      `;
    }

    const bars = items.map((it, i) => {
      const x = padL + i * step + (step - barW) / 2;
      const pH = (it.planned / niceMax) * plotH;
      const cH = (it.completed / niceMax) * plotH;
      const pY = padT + plotH - pH;
      const cY = padT + plotH - cH;
      const rx = Math.min(4, barW / 2);
      return `
        <g>
          ${pH > 0 ? `<rect x="${x}" y="${pY}" width="${barW}" height="${pH}" rx="${rx}" fill="var(--surface-subtle)" />` : ''}
          ${cH > 0 ? `<rect x="${x}" y="${cY}" width="${barW}" height="${cH}" rx="${rx}" fill="var(--accent)" />` : ''}
          ${showValueLabels && it.completed > 0 ? `<text x="${x + barW / 2}" y="${Math.max(12, cY - 5)}" text-anchor="middle" fill="var(--text-secondary)" font-size="10" font-family="var(--font-mono)">${it.completed.toFixed(1).replace(/\.0$/, '')}h</text>` : ''}
          ${it.label ? `<text x="${x + barW / 2}" y="${height - 8}" text-anchor="middle" fill="var(--text-muted)" font-size="10.5" font-family="var(--font-sans)">${it.label}</text>` : ''}
        </g>
      `;
    }).join('');

    return `
      <svg class="bar-chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Focused hours chart">
        ${grid}
        ${bars}
      </svg>
    `;
  }

  /* ---- Reusable Category Breakdown ---- */
  function renderCategoryBreakdownHtml(agg) {
    const activeCats = CATEGORIES
      .map(c => ({ ...c, ...agg.catTotals[c.id] }))
      .filter(c => c.plannedMin > 0)
      .sort((a, b) => b.completedMin - a.completedMin || b.plannedMin - a.plannedMin);

    if (!activeCats.length) {
      return `<div class="empty-checklist" style="padding:28px 10px">No time blocks logged in this period yet.</div>`;
    }

    const totalCompleted = Math.max(1, activeCats.reduce((s, c) => s + c.completedMin, 0));
    const maxPlanned = Math.max(1, ...activeCats.map(c => c.plannedMin));
    const hasAnyCompleted = activeCats.some(c => c.completedMin > 0);

    const stackHtml = activeCats
      .filter(c => hasAnyCompleted ? c.completedMin > 0 : c.plannedMin > 0)
      .map(c => {
        const denom = hasAnyCompleted ? totalCompleted : activeCats.reduce((s, x) => s + x.plannedMin, 0);
        const val = hasAnyCompleted ? c.completedMin : c.plannedMin;
        return `<div class="cat-stack-seg" style="width:${(val / denom) * 100}%; background:${c.color}; ${hasAnyCompleted ? '' : 'opacity:0.35'}"></div>`;
      }).join('');

    const rowsHtml = activeCats.map(c => {
      const fillPct = (c.completedMin / maxPlanned) * 100;
      const trackPct = (c.plannedMin / maxPlanned) * 100;
      return `
        <div class="cat-row">
          <div class="cat-row-top">
            <span class="cat-row-name"><span class="cat-dot" style="background:${c.color}"></span>${c.label}</span>
            <span class="cat-row-stats">${formatHours(c.completedMin)} / ${formatHours(c.plannedMin)} · ${c.completed}/${c.total}</span>
          </div>
          <div class="cat-track" style="position:relative">
            <div style="position:absolute;inset:0;width:${trackPct}%;background:${c.bg};border-radius:99px;"></div>
            <div class="cat-fill" style="position:relative;width:${fillPct}%;background:${c.color};"></div>
          </div>
        </div>
      `;
    }).join('');

    return `<div class="cat-stack-bar">${stackHtml}</div><div class="cat-list">${rowsHtml}</div>`;
  }

  /* ==================== MODAL (CREATE / EDIT) ==================== */
  const blockModal = document.getElementById('blockModal');
  const blockForm = document.getElementById('blockForm');
  const fieldTitle = document.getElementById('fieldTitle');
  const fieldDate = document.getElementById('fieldDate');
  const fieldStart = document.getElementById('fieldStart');
  const fieldEnd = document.getElementById('fieldEnd');
  const fieldNote = document.getElementById('fieldNote');
  const durationReadout = document.getElementById('durationReadout');
  const formError = document.getElementById('formError');
  const modalDeleteBtn = document.getElementById('modalDeleteBtn');
  const modalDuplicateBtn = document.getElementById('modalDuplicateBtn');
  const modalCompleteRow = document.getElementById('modalCompleteRow');
  const fieldCompleteBtn = document.getElementById('fieldCompleteBtn');
  const fieldCompleteLabel = document.getElementById('fieldCompleteLabel');

  function renderCategoryPicker() {
    const picker = document.getElementById('categoryPicker');
    picker.innerHTML = CATEGORIES.map(c => `
      <button type="button" class="cat-pill ${ui.modalCategory === c.id ? 'active' : ''}" data-cat="${c.id}" style="--pill-color:${c.color}; --pill-bg:${c.bg};">
        <span class="cat-dot" style="background:${c.color}"></span>
        <span>${c.label}</span>
      </button>
    `).join('');
  }

  let activeTimeTarget = null; // 'start' | 'end' | null
  const startTimeBtn = document.getElementById('startTimeBtn');
  const endTimeBtn = document.getElementById('endTimeBtn');
  const inlineTimePopover = document.getElementById('inlineTimePopover');
  const itpLabel = document.getElementById('itpLabel');
  const itpHint = document.getElementById('itpHint');
  const gcalTimeList = document.getElementById('gcalTimeList');
  const dateTodayBtn = document.getElementById('dateTodayBtn');
  const dateTomorrowBtn = document.getElementById('dateTomorrowBtn');

  function syncBodyModalLock() {
    const anyOpen = !blockModal.hidden || !confirmModal.hidden || !document.getElementById('syncModal').hidden;
    document.body.classList.toggle('modal-open', anyOpen);
  }

  function syncDateQuickChips() {
    const tKey = todayKey();
    const tmKey = addDays(tKey, 1);
    dateTodayBtn.classList.toggle('active', fieldDate.value === tKey);
    dateTomorrowBtn.classList.toggle('active', fieldDate.value === tmKey);
  }

  let audioCtx = null;
  let lastWheelTickAt = 0;
  let lastWheelSlotEl = null;
  let suppressWheelTickUntil = 0;
  let soundEnabled = (() => {
    try { return localStorage.getItem('cadence_sound') !== '0'; } catch { return true; }
  })();

  function unlockAudio() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      return audioCtx;
    } catch {
      return null;
    }
  }

  // Zero-dependency iPhone-style picker/timer tick sounds via Web Audio API
  function playSound(kind = 'wheel') {
    if (!soundEnabled) return;
    try {
      const nowMs = performance.now();
      if (kind === 'wheel') {
        if (nowMs < suppressWheelTickUntil || nowMs - lastWheelTickAt < 38) return;
        lastWheelTickAt = nowMs;
      }
      const ctx = unlockAudio();
      if (!ctx || ctx.state !== 'running') return;
      const t = ctx.currentTime;

      if (kind === 'wheel') {
        // Crisp short iPhone Clock/Timer drum click (woody filtered impulse)
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(1650 + Math.random() * 140, t);
        osc.frequency.exponentialRampToValueAtTime(520, t + 0.014);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(0.075, t + 0.002);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.017);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.02);
        if (navigator.vibrate) navigator.vibrate(4);
      } else if (kind === 'step') {
        // Slightly firmer tactile stepper click (− / + / duration pill)
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1320, t);
        osc.frequency.exponentialRampToValueAtTime(620, t + 0.022);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(0.09, t + 0.002);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.026);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.03);
        if (navigator.vibrate) navigator.vibrate(6);
      } else if (kind === 'select') {
        // Clean two-layer confirmation tap when picking Start or End time
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();
        osc1.type = 'sine';
        osc2.type = 'triangle';
        osc1.frequency.setValueAtTime(980, t);
        osc1.frequency.exponentialRampToValueAtTime(1380, t + 0.025);
        osc2.frequency.setValueAtTime(1960, t);
        osc2.frequency.exponentialRampToValueAtTime(1480, t + 0.022);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(0.07, t + 0.003);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.048);
        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(ctx.destination);
        osc1.start(t);
        osc2.start(t);
        osc1.stop(t + 0.052);
        osc2.stop(t + 0.052);
        if (navigator.vibrate) navigator.vibrate(8);
      } else if (kind === 'tick') {
        // Soft bright pop when checking off a task
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(660, t);
        osc.frequency.exponentialRampToValueAtTime(1040, t + 0.045);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(0.08, t + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.075);
      } else if (kind === 'save') {
        // Subtle calm double-note chime when adding/saving a block
        [740, 1080].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          const st = t + idx * 0.05;
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, st);
          gain.gain.setValueAtTime(0.0001, st);
          gain.gain.linearRampToValueAtTime(0.06, st + 0.004);
          gain.gain.exponentialRampToValueAtTime(0.0001, st + 0.09);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(st);
          osc.stop(st + 0.095);
        });
      }
    } catch {}
  }

  function animateTimePop(el, cls = 'time-bump') {
    if (!el) return;
    el.classList.remove(cls);
    // Force reflow so rapid taps replay the spring pop smoothly
    void el.offsetWidth;
    el.classList.add(cls);
  }

  function syncSoundMenuUI() {
    const lbl = document.getElementById('menuSoundLabel');
    if (lbl) lbl.textContent = `Sound effects: ${soundEnabled ? 'On' : 'Off'}`;
  }

  // Unlock Web Audio cleanly on first touch/click (required on iOS Safari)
  document.addEventListener('pointerdown', unlockAudio, { once: true, passive: true });

  // Smooth 60fps iPhone 3D cylinder wheel geometry + sound trigger
  let wheelRaf = null;
  function updateWheel3D(silent = false) {
    const listRect = gcalTimeList.getBoundingClientRect();
    if (!listRect.height) return;
    const centerY = listRect.top + listRect.height / 2;
    const halfH = listRect.height / 2;
    const opts = gcalTimeList.querySelectorAll('.gcal-time-opt');
    let closest = null;
    let minDist = Infinity;

    for (const el of opts) {
      const r = el.getBoundingClientRect();
      const elCenter = r.top + r.height / 2;
      const dist = elCenter - centerY;
      const absDist = Math.abs(dist);
      if (absDist < minDist) {
        minDist = absDist;
        closest = el;
      }
      // Only transform visible rows inside the drum window for silky 60fps performance
      if (absDist > halfH + 55) {
        el.style.opacity = '0';
        el.style.transform = '';
      } else {
        const norm = clamp(dist / halfH, -1.25, 1.25);
        const angle = -norm * 52;
        const scale = 1 - Math.abs(norm) * 0.16;
        const opacity = clamp(1 - Math.abs(norm) * 0.72, 0.18, 1);
        el.style.transform = `perspective(520px) rotateX(${angle.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
        el.style.opacity = opacity.toFixed(2);
      }
    }

    if (closest && closest !== lastWheelSlotEl) {
      if (lastWheelSlotEl) lastWheelSlotEl.classList.remove('is-wheel-focus');
      closest.classList.add('is-wheel-focus');
      lastWheelSlotEl = closest;
      if (!silent) playSound('wheel');
    }
  }

  function renderInlineTimePopover() {
    if (!activeTimeTarget) {
      inlineTimePopover.hidden = true;
      startTimeBtn.classList.remove('active');
      endTimeBtn.classList.remove('active');
      startTimeBtn.setAttribute('aria-expanded', 'false');
      endTimeBtn.setAttribute('aria-expanded', 'false');
      return;
    }

    const startMins = timeInputToMinutes(fieldStart.value);
    const rawEndMins = timeInputToMinutes(fieldEnd.value);
    const effEndMins = getEffectiveEndMin(startMins, rawEndMins);

    if (activeTimeTarget === 'start') {
      itpLabel.textContent = 'Start time';
      itpHint.textContent = 'Tap once to pick';

      const opts = [];
      const seen = new Set();
      for (let m = 0; m < DAY_MINUTES; m += 30) {
        opts.push(m);
        seen.add(m);
      }
      if (!seen.has(startMins)) {
        opts.push(startMins);
        opts.sort((a, b) => a - b);
      }

      gcalTimeList.innerHTML = opts.map(m => `
        <button type="button" class="gcal-time-opt ${m === startMins ? 'active' : ''}" role="option" aria-selected="${m === startMins}" data-pick-start="${m}">
          <span class="gcal-opt-left">${formatTimeShort(m)}</span>
          <span class="gcal-opt-dur">${m === startMins ? 'Selected' : ''}</span>
        </button>
      `).join('');
    } else {
      itpLabel.textContent = 'End time';
      itpHint.textContent = `After ${formatTimeShort(startMins)}`;

      // Google Calendar–style list: strictly after Start, first 2h in 15m steps, then 30m steps up to 24h!
      const durations = [];
      for (let d = 15; d <= 120; d += 15) durations.push(d);
      for (let d = 150; d <= DAY_MINUTES - 30; d += 30) durations.push(d);

      const curDur = effEndMins - startMins;
      if (curDur > 0 && !durations.includes(curDur)) {
        durations.push(curDur);
        durations.sort((a, b) => a - b);
      }

      gcalTimeList.innerHTML = durations.map(d => {
        const endAbs = startMins + d;
        const isNextDay = endAbs >= DAY_MINUTES;
        const clockLabel = formatTimeShort(endAbs % DAY_MINUTES);
        const isActive = d === curDur;
        return `
          <button type="button" class="gcal-time-opt ${isActive ? 'active' : ''}" role="option" aria-selected="${isActive}" data-pick-dur="${d}">
            <span class="gcal-opt-left">
              <span>${clockLabel}</span>
              ${isNextDay ? '<span class="gcal-opt-next">+1 day</span>' : ''}
            </span>
            <span class="gcal-opt-dur">${formatDuration(d)}</span>
          </button>
        `;
      }).join('');
    }

    startTimeBtn.classList.toggle('active', activeTimeTarget === 'start');
    endTimeBtn.classList.toggle('active', activeTimeTarget === 'end');
    startTimeBtn.setAttribute('aria-expanded', String(activeTimeTarget === 'start'));
    endTimeBtn.setAttribute('aria-expanded', String(activeTimeTarget === 'end'));
    inlineTimePopover.hidden = false;

    // Auto-scroll active item cleanly into the center glass lens without firing wheel ticks
    suppressWheelTickUntil = performance.now() + 260;
    lastWheelSlotEl = null;
    requestAnimationFrame(() => {
      const activeEl = gcalTimeList.querySelector('.gcal-time-opt.active');
      if (activeEl) {
        gcalTimeList.scrollTop = Math.max(0, activeEl.offsetTop - gcalTimeList.clientHeight / 2 + activeEl.offsetHeight / 2);
      } else {
        gcalTimeList.scrollTop = 0;
      }
      updateWheel3D(true);
    });
  }

  function getEffectiveEndMin(s, rawE) {
    if (rawE < s) return rawE + DAY_MINUTES;
    return rawE;
  }

  function syncDurationUI() {
    const s = timeInputToMinutes(fieldStart.value);
    const rawE = timeInputToMinutes(fieldEnd.value);
    const isOvernight = rawE < s;
    const effE = getEffectiveEndMin(s, rawE);
    const dur = effE - s;

    startTimeBtn.textContent = formatTimeShort(s);
    endTimeBtn.innerHTML = isOvernight
      ? `${formatTimeShort(rawE)}<span class="next-day-tag">+1</span>`
      : formatTimeShort(rawE);

    if (dur === 0) {
      durationReadout.textContent = 'Same time';
      durationReadout.style.color = 'var(--danger)';
    } else if (isOvernight) {
      durationReadout.textContent = `${formatDuration(dur)} · next day`;
      durationReadout.style.color = 'var(--accent-strong)';
    } else {
      durationReadout.textContent = formatDuration(dur);
      durationReadout.style.color = 'var(--accent-strong)';
    }
    document.querySelectorAll('.pill-btn[data-dur]').forEach(btn => {
      btn.classList.toggle('active', Number(btn.dataset.dur) === dur);
    });
  }

  function syncCompleteToggleUI() {
    fieldCompleteBtn.classList.toggle('checked', ui.modalCompleted);
    fieldCompleteLabel.textContent = ui.modalCompleted ? 'Completed' : 'Mark as completed';
  }

  function openCreateModal({ date = ui.selectedDate, startMin, endMin } = {}) {
    ui.editingBlockId = null;
    if (typeof startMin !== 'number') {
      const now = new Date();
      startMin = date === todayKey() ? clamp(Math.ceil((now.getHours() * 60 + now.getMinutes()) / 30) * 30, 360, 1320) : 540;
      endMin = Math.min(DAY_MINUTES, startMin + 60);
    }
    if (typeof endMin !== 'number' || endMin <= startMin) {
      endMin = Math.min(DAY_MINUTES, startMin + 60);
    }

    document.getElementById('modalTitleText').textContent = 'New time block';
    document.getElementById('modalSaveBtn').textContent = 'Add block';
    fieldTitle.value = '';
    fieldDate.value = date;
    fieldStart.value = minutesToTimeInput(startMin);
    fieldEnd.value = minutesToTimeInput(endMin);
    fieldNote.value = '';
    ui.modalCategory = 'study';
    ui.modalCompleted = false;
    activeTimeTarget = null;

    modalDeleteBtn.hidden = true;
    modalDuplicateBtn.hidden = true;
    modalCompleteRow.hidden = true;
    formError.hidden = true;

    renderCategoryPicker();
    syncDateQuickChips();
    syncDurationUI();
    renderInlineTimePopover();
    blockModal.hidden = false;
    syncBodyModalLock();
    if (window.matchMedia('(pointer: fine)').matches) {
      setTimeout(() => fieldTitle.focus(), 30);
    }
  }

  function openEditModal(id) {
    const block = state.blocks.find(b => b.id === id);
    if (!block) return;
    ui.editingBlockId = id;

    document.getElementById('modalTitleText').textContent = 'Edit time block';
    document.getElementById('modalSaveBtn').textContent = 'Save changes';
    fieldTitle.value = block.title;
    fieldDate.value = block.date;
    fieldStart.value = minutesToTimeInput(block.startMin);
    fieldEnd.value = minutesToTimeInput(block.endMin % DAY_MINUTES);
    fieldNote.value = block.note || '';
    ui.modalCategory = block.category || 'study';
    ui.modalCompleted = !!block.completed;
    activeTimeTarget = null;

    modalDeleteBtn.hidden = false;
    modalDuplicateBtn.hidden = false;
    modalCompleteRow.hidden = false;
    formError.hidden = true;

    renderCategoryPicker();
    syncDateQuickChips();
    syncDurationUI();
    renderInlineTimePopover();
    syncCompleteToggleUI();
    blockModal.hidden = false;
    syncBodyModalLock();
    if (window.matchMedia('(pointer: fine)').matches) {
      setTimeout(() => fieldTitle.focus(), 30);
    }
  }

  function closeModal() {
    blockModal.hidden = true;
    activeTimeTarget = null;
    ui.editingBlockId = null;
    renderInlineTimePopover();
    syncBodyModalLock();
  }

  blockForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = fieldTitle.value.trim();
    const date = fieldDate.value;
    const startMin = timeInputToMinutes(fieldStart.value);
    const rawEndMin = timeInputToMinutes(fieldEnd.value);
    const endMin = getEffectiveEndMin(startMin, rawEndMin);
    const note = fieldNote.value.trim();

    if (!title) {
      formError.textContent = 'Please enter a short title for this block.';
      formError.hidden = false;
      fieldTitle.focus();
      return;
    }
    if (!date || endMin === startMin) {
      formError.textContent = 'End time must be different from start time.';
      formError.hidden = false;
      return;
    }

    let prevDate = null;
    if (ui.editingBlockId) {
      const b = state.blocks.find(x => x.id === ui.editingBlockId);
      if (b) {
        prevDate = b.date;
        b.title = title;
        b.date = date;
        b.startMin = startMin;
        b.endMin = endMin;
        b.category = ui.modalCategory;
        b.note = note;
        b.completed = ui.modalCompleted;
      }
      showToast('Block updated');
    } else {
      state.blocks.push({
        id: uid(),
        title,
        date,
        startMin,
        endMin,
        category: ui.modalCategory,
        note,
        completed: false,
      });
      if (ui.view === 'day' && date !== ui.selectedDate) {
        ui.selectedDate = date;
      }
      showToast('Block added');
    }

    saveState();
    syncDay(date);
    if (prevDate && prevDate !== date) syncDay(prevDate);
    playSound('save');
    closeModal();
    render(true);
  });

  document.getElementById('categoryPicker').addEventListener('click', (e) => {
    const pill = e.target.closest('.cat-pill');
    if (!pill) return;
    ui.modalCategory = pill.dataset.cat;
    playSound('step');
    renderCategoryPicker();
  });

  document.querySelectorAll('.pill-btn[data-dur]').forEach(btn => {
    btn.addEventListener('click', () => {
      const start = timeInputToMinutes(fieldStart.value);
      const dur = Number(btn.dataset.dur);
      fieldEnd.value = minutesToTimeInput((start + dur) % DAY_MINUTES);
      playSound('step');
      syncDurationUI();
      animateTimePop(endTimeBtn, 'time-bump');
      animateTimePop(durationReadout, 'dur-pop');
      if (activeTimeTarget) renderInlineTimePopover();
    });
  });

  dateTodayBtn.addEventListener('click', () => {
    fieldDate.value = todayKey();
    playSound('step');
    syncDateQuickChips();
  });
  dateTomorrowBtn.addEventListener('click', () => {
    fieldDate.value = addDays(todayKey(), 1);
    playSound('step');
    syncDateQuickChips();
  });
  fieldDate.addEventListener('change', syncDateQuickChips);

  startTimeBtn.addEventListener('click', () => {
    activeTimeTarget = activeTimeTarget === 'start' ? null : 'start';
    playSound('step');
    animateTimePop(startTimeBtn, 'time-bump');
    renderInlineTimePopover();
  });
  endTimeBtn.addEventListener('click', () => {
    activeTimeTarget = activeTimeTarget === 'end' ? null : 'end';
    playSound('step');
    animateTimePop(endTimeBtn, 'time-bump');
    renderInlineTimePopover();
  });

  // Drive 60fps 3D drum curve + crisp iPhone wheel-tick sound on scroll
  gcalTimeList.addEventListener('scroll', () => {
    if (wheelRaf) return;
    wheelRaf = requestAnimationFrame(() => {
      wheelRaf = null;
      updateWheel3D(false);
    });
  }, { passive: true });

  document.querySelectorAll('.step-btn[data-step-target]').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.stepTarget;
      const delta = Number(btn.dataset.stepDelta);
      if (target === 'start') {
        const curStart = timeInputToMinutes(fieldStart.value);
        const curDur = Math.max(15, getEffectiveEndMin(curStart, timeInputToMinutes(fieldEnd.value)) - curStart);
        const nextStart = (curStart + delta + DAY_MINUTES) % DAY_MINUTES;
        fieldStart.value = minutesToTimeInput(nextStart);
        fieldEnd.value = minutesToTimeInput((nextStart + curDur) % DAY_MINUTES);
        animateTimePop(startTimeBtn, 'time-bump');
        animateTimePop(endTimeBtn, 'time-bump');
      } else {
        const curEnd = timeInputToMinutes(fieldEnd.value);
        fieldEnd.value = minutesToTimeInput((curEnd + delta + DAY_MINUTES) % DAY_MINUTES);
        animateTimePop(endTimeBtn, 'time-bump');
      }
      playSound('step');
      syncDurationUI();
      animateTimePop(durationReadout, 'dur-pop');
      if (activeTimeTarget) renderInlineTimePopover();
    });
  });

  gcalTimeList.addEventListener('click', (e) => {
    const startOpt = e.target.closest('[data-pick-start]');
    if (startOpt) {
      const oldStart = timeInputToMinutes(fieldStart.value);
      const oldDur = Math.max(15, getEffectiveEndMin(oldStart, timeInputToMinutes(fieldEnd.value)) - oldStart);
      const nextStart = Number(startOpt.dataset.pickStart);
      fieldStart.value = minutesToTimeInput(nextStart);
      // Keep the same duration automatically — just like Google Calendar!
      fieldEnd.value = minutesToTimeInput((nextStart + oldDur) % DAY_MINUTES);
      activeTimeTarget = null;
      playSound('select');
      syncDurationUI();
      animateTimePop(startTimeBtn, 'time-bump');
      animateTimePop(endTimeBtn, 'time-bump');
      animateTimePop(durationReadout, 'dur-pop');
      renderInlineTimePopover();
      return;
    }

    const endOpt = e.target.closest('[data-pick-dur]');
    if (endOpt) {
      const startMins = timeInputToMinutes(fieldStart.value);
      const dur = Number(endOpt.dataset.pickDur);
      fieldEnd.value = minutesToTimeInput((startMins + dur) % DAY_MINUTES);
      activeTimeTarget = null;
      playSound('select');
      syncDurationUI();
      animateTimePop(endTimeBtn, 'time-bump');
      animateTimePop(durationReadout, 'dur-pop');
      renderInlineTimePopover();
    }
  });

  fieldCompleteBtn.addEventListener('click', () => {
    ui.modalCompleted = !ui.modalCompleted;
    syncCompleteToggleUI();
  });

  modalDeleteBtn.addEventListener('click', () => {
    if (!ui.editingBlockId) return;
    const victim = state.blocks.find(b => b.id === ui.editingBlockId);
    state.blocks = state.blocks.filter(b => b.id !== ui.editingBlockId);
    saveState();
    if (victim) syncDay(victim.date);
    closeModal();
    render(true);
    showToast('Block deleted');
  });

  modalDuplicateBtn.addEventListener('click', () => {
    if (!ui.editingBlockId) return;
    const orig = state.blocks.find(b => b.id === ui.editingBlockId);
    if (!orig) return;
    const nextDay = addDays(orig.date, 1);
    state.blocks.push({
      id: uid(),
      title: orig.title,
      date: nextDay,
      startMin: orig.startMin,
      endMin: orig.endMin,
      category: orig.category,
      note: orig.note || '',
      completed: false,
    });
    saveState();
    syncDay(nextDay);
    closeModal();
    render(true);
    showToast(`Copied to ${nextDay}`);
  });

  document.getElementById('modalCloseBtn').addEventListener('click', closeModal);
  document.getElementById('modalCancelBtn').addEventListener('click', closeModal);
  blockModal.addEventListener('click', (e) => {
    if (e.target === blockModal) closeModal();
  });

  /* ==================== CONFIRM MODAL ==================== */
  const confirmModal = document.getElementById('confirmModal');
  function openConfirm(title, text, okLabel, cb) {
    document.getElementById('confirmTitle').textContent = title;
    document.getElementById('confirmText').textContent = text;
    document.getElementById('confirmOkBtn').textContent = okLabel;
    ui.confirmCallback = cb;
    confirmModal.hidden = false;
    syncBodyModalLock();
  }
  document.getElementById('confirmCancelBtn').addEventListener('click', () => {
    confirmModal.hidden = true;
    ui.confirmCallback = null;
    syncBodyModalLock();
  });
  document.getElementById('confirmOkBtn').addEventListener('click', () => {
    const fn = ui.confirmCallback;
    confirmModal.hidden = true;
    ui.confirmCallback = null;
    syncBodyModalLock();
    if (fn) fn();
  });
  confirmModal.addEventListener('click', (e) => {
    if (e.target === confirmModal) {
      confirmModal.hidden = true;
      ui.confirmCallback = null;
      syncBodyModalLock();
    }
  });

  /* ==================== TOOLTIP (HEATMAP & CHARTS) ==================== */
  const tooltip = document.getElementById('floatingTooltip');
  document.addEventListener('pointerover', (e) => {
    const cell = e.target.closest('[data-heat-date]');
    if (!cell) return;
    const dk = cell.dataset.heatDate;
    if (!dk) return;
    const st = dayStats(dk);
    const d = parseDateKey(dk);
    const dateLabel = `${DOW_SHORT[mondayIndex(d)]}, ${MONTH_SHORT[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
    const statusText = st.total === 0 ? 'Unplanned' : `${st.pct}% done`;
    tooltip.innerHTML = `
      <div class="tt-date">${dateLabel}</div>
      <div class="tt-main"><span>${statusText}</span><span>${st.completed}/${st.total} · ${formatHours(st.completedMin)}</span></div>
      ${st.total ? `<div class="tt-bar"><div class="tt-bar-fill" style="width:${st.pct}%; ${st.completed === 0 ? 'background:#eab308;width:100%' : ''}"></div></div>` : ''}
      <div class="tt-foot">Click to open day</div>
    `;
    tooltip.hidden = false;
    positionTooltip(e);
  });
  document.addEventListener('pointermove', (e) => {
    if (!tooltip.hidden) positionTooltip(e);
  });
  document.addEventListener('pointerout', (e) => {
    if (e.target.closest('[data-heat-date]')) {
      tooltip.hidden = true;
    }
  });
  function positionTooltip(e) {
    const pad = 12;
    const tw = tooltip.offsetWidth || 190;
    const th = tooltip.offsetHeight || 82;
    let x = e.clientX + 14;
    let y = e.clientY - th - 12;
    if (x + tw + pad > window.innerWidth) x = e.clientX - tw - 14;
    if (y < pad) y = e.clientY + 16;
    tooltip.style.left = `${x}px`;
    tooltip.style.top = `${y}px`;
  }

  /* ==================== TOAST ==================== */
  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2200);
  }

  /* ==================== ACTIONS: COPY / BACKUP / RESET ==================== */
  function copyYesterdayToCurrent() {
    const yKey = addDays(ui.selectedDate, -1);
    const yBlocks = blocksForDate(yKey);
    if (!yBlocks.length) {
      showToast('No blocks found on yesterday');
      return;
    }
    const existing = new Set(blocksForDate(ui.selectedDate).map(b => `${b.title}|${b.startMin}|${b.endMin}`));
    let added = 0;
    for (const b of yBlocks) {
      const sig = `${b.title}|${b.startMin}|${b.endMin}`;
      if (existing.has(sig)) continue;
      state.blocks.push({
        id: uid(),
        date: ui.selectedDate,
        title: b.title,
        startMin: b.startMin,
        endMin: b.endMin,
        category: b.category,
        note: b.note || '',
        completed: false,
      });
      added++;
    }
    saveState();
    if (added) syncDay(ui.selectedDate);
    render(true);
    showToast(added ? `Copied ${added} block${added === 1 ? '' : 's'} from yesterday` : 'All blocks already copied');
  }

  function exportJsonBackup() {
    const payload = {
      app: 'Cadence',
      version: 1,
      exportedAt: new Date().toISOString(),
      blocks: state.blocks,
      notes: state.notes,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cadence-backup-${todayKey()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup downloaded');
  }

  function importJsonBackup(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || !Array.isArray(parsed.blocks)) throw new Error('Invalid format');
        state.blocks = parsed.blocks;
        state.notes = parsed.notes && typeof parsed.notes === 'object' ? parsed.notes : {};
        state.hasSample = false;
        state.bannerDismissed = true;
        saveState();
        if (window.CadenceSync?.getUser()) window.CadenceSync.replaceAllDays(state.blocks, state.notes);
        render();
        showToast(`Imported ${state.blocks.length} blocks`);
      } catch {
        showToast('Invalid backup JSON file');
      }
    };
    reader.readAsText(file);
  }

  function clearAllData() {
    state.blocks = [];
    state.notes = {};
    state.hasSample = false;
    state.bannerDismissed = true;
    saveState();
    if (window.CadenceSync?.getUser()) window.CadenceSync.deleteAllDays();
    render();
    showToast('Cleared — ready for a fresh start');
  }

  /* ==================== GLOBAL EVENT DELEGATION ==================== */
  document.addEventListener('click', (e) => {
    // Close dropdown if clicked outside
    const dropdown = document.getElementById('dropdownMenu');
    const menuBtn = document.getElementById('menuBtn');
    if (!dropdown.hidden && !e.target.closest('.menu-wrap')) {
      dropdown.hidden = true;
      menuBtn.setAttribute('aria-expanded', 'false');
    }

    // View tabs
    const viewTab = e.target.closest('.view-tab');
    if (viewTab) {
      ui.view = viewTab.dataset.view;
      ui.needsScrollToFocus = true;
      render();
      return;
    }

    // Tick toggle (works everywhere: Day grid, Week grid, Checklist, Day report!)
    const tickBtn = e.target.closest('[data-tick-id]');
    if (tickBtn) {
      e.stopPropagation();
      const b = state.blocks.find(x => x.id === tickBtn.dataset.tickId);
      if (b) {
        b.completed = !b.completed;
        if (b.completed) playSound('tick');
        saveState();
        syncDay(b.date);
        render(true);
      }
      return;
    }

    // Edit block from checklist
    const editTrigger = e.target.closest('[data-edit-id]');
    if (editTrigger) {
      openEditModal(editTrigger.dataset.editId);
      return;
    }

    // Navigate day / week
    const navDay = e.target.closest('[data-nav-day]');
    if (navDay) {
      ui.selectedDate = addDays(ui.selectedDate, Number(navDay.dataset.navDay));
      render(true);
      return;
    }

    // Navigate report period
    const navRep = e.target.closest('[data-nav-report]');
    if (navRep) {
      const delta = Number(navRep.dataset.navReport);
      const d = parseDateKey(ui.selectedDate);
      if (ui.reportRange === 'day') d.setDate(d.getDate() + delta);
      else if (ui.reportRange === 'week') d.setDate(d.getDate() + delta * 7);
      else if (ui.reportRange === 'month') d.setMonth(d.getMonth() + delta);
      else d.setFullYear(d.getFullYear() + delta);
      ui.selectedDate = toDateKey(d);
      render();
      return;
    }

    // Select day in week strip
    const stripBtn = e.target.closest('[data-select-date]');
    if (stripBtn) {
      ui.selectedDate = stripBtn.dataset.selectDate;
      render(true);
      return;
    }

    // Open specific day in Day view
    const openDay = e.target.closest('[data-open-day]');
    if (openDay) {
      ui.selectedDate = openDay.dataset.openDay;
      ui.view = 'day';
      ui.needsScrollToFocus = true;
      tooltip.hidden = true;
      render();
      return;
    }

    // Click heatmap cell -> open that day
    const heatCell = e.target.closest('.heat-cell[data-heat-date], .mini-heat-cell[data-heat-date]');
    if (heatCell) {
      ui.selectedDate = heatCell.dataset.heatDate;
      ui.view = 'day';
      ui.needsScrollToFocus = true;
      tooltip.hidden = true;
      render();
      return;
    }

    // Jump to month from Year view card
    const jumpMonth = e.target.closest('[data-jump-month]');
    if (jumpMonth) {
      ui.selectedDate = `${jumpMonth.dataset.jumpMonth}-01`;
      ui.reportRange = 'month';
      render();
      return;
    }

    // Report range pill
    const rangeBtn = e.target.closest('[data-range]');
    if (rangeBtn) {
      ui.reportRange = rangeBtn.dataset.range;
      render();
      return;
    }

    // Heatmap metric toggle
    const metricBtn = e.target.closest('[data-metric]');
    if (metricBtn) {
      ui.heatMetric = metricBtn.dataset.metric;
      render();
      return;
    }

    // Quick data-action buttons
    const actionEl = e.target.closest('[data-action]');
    if (actionEl) {
      const act = actionEl.dataset.action;
      if (act === 'go-today') {
        ui.selectedDate = todayKey();
        ui.needsScrollToFocus = true;
        render();
      } else if (act === 'new-block') {
        openCreateModal({ date: ui.selectedDate });
      } else if (act === 'copy-yesterday') {
        copyYesterdayToCurrent();
      } else if (act === 'open-progress') {
        ui.view = 'progress';
        ui.reportRange = 'year';
        render();
      }
    }
  });

  // Topbar fixed buttons
  document.getElementById('brandBtn').addEventListener('click', () => {
    ui.selectedDate = todayKey();
    ui.view = 'day';
    ui.needsScrollToFocus = true;
    render();
  });

  document.getElementById('todayBadgeBtn').addEventListener('click', () => {
    ui.selectedDate = todayKey();
    ui.view = 'day';
    ui.needsScrollToFocus = true;
    render();
  });

  document.getElementById('themeToggleBtn').addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    saveState();
    render(true);
  });

  document.getElementById('menuBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    const dd = document.getElementById('dropdownMenu');
    const open = dd.hidden;
    dd.hidden = !open;
    e.currentTarget.setAttribute('aria-expanded', String(open));
  });

  document.getElementById('menuCopyYesterday').addEventListener('click', () => {
    document.getElementById('dropdownMenu').hidden = true;
    copyYesterdayToCurrent();
  });

  const menuSoundBtn = document.getElementById('menuSoundToggle');
  if (menuSoundBtn) {
    syncSoundMenuUI();
    menuSoundBtn.addEventListener('click', () => {
      soundEnabled = !soundEnabled;
      try { localStorage.setItem('cadence_sound', soundEnabled ? '1' : '0'); } catch {}
      syncSoundMenuUI();
      if (soundEnabled) playSound('step');
      showToast(soundEnabled ? 'Sound effects on' : 'Sound effects muted');
    });
  }

  document.getElementById('menuExport').addEventListener('click', () => {
    document.getElementById('dropdownMenu').hidden = true;
    exportJsonBackup();
  });

  document.getElementById('menuImport').addEventListener('click', () => {
    document.getElementById('dropdownMenu').hidden = true;
    document.getElementById('importFileInput').click();
  });

  document.getElementById('importFileInput').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) importJsonBackup(file);
    e.target.value = '';
  });

  document.getElementById('menuLoadSample').addEventListener('click', () => {
    document.getElementById('dropdownMenu').hidden = true;
    openConfirm(
      'Load sample semester data?',
      'This replaces current data with a realistic 4th-semester schedule & history so you can explore the charts.',
      'Load sample',
      () => {
        const theme = state.theme;
        state = generateSampleData();
        state.theme = theme;
        saveState();
        if (window.CadenceSync?.getUser()) window.CadenceSync.replaceAllDays(state.blocks, state.notes);
        ui.selectedDate = todayKey();
        ui.needsScrollToFocus = true;
        render();
        showToast('Sample semester loaded');
      }
    );
  });

  document.getElementById('menuClearAll').addEventListener('click', () => {
    document.getElementById('dropdownMenu').hidden = true;
    openConfirm(
      'Start fresh?',
      'This removes all blocks and notes stored in this browser. Tip: export a JSON backup first if you want to keep anything.',
      'Clear all data',
      clearAllData
    );
  });

  document.getElementById('demoStartFreshBtn').addEventListener('click', () => {
    openConfirm(
      'Start fresh?',
      'Clear the sample history and begin tracking your own schedule from a clean slate.',
      'Start fresh',
      clearAllData
    );
  });

  document.getElementById('demoDismissBtn').addEventListener('click', () => {
    state.bannerDismissed = true;
    saveState();
    render(true);
  });

  /* ==================== KEYBOARD SHORTCUTS ==================== */
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!blockModal.hidden) closeModal();
      if (!confirmModal.hidden) confirmModal.hidden = true;
      document.getElementById('dropdownMenu').hidden = true;
      return;
    }
    const tag = e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !blockModal.hidden || !confirmModal.hidden) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    if (e.key === 'n' || e.key === 'N') {
      e.preventDefault();
      openCreateModal({ date: ui.selectedDate });
    } else if (e.key === 't' || e.key === 'T') {
      e.preventDefault();
      ui.selectedDate = todayKey();
      ui.needsScrollToFocus = true;
      render();
    } else if (e.key === '1') {
      ui.view = 'day'; ui.needsScrollToFocus = true; render();
    } else if (e.key === '2') {
      ui.view = 'week'; ui.needsScrollToFocus = true; render();
    } else if (e.key === '3') {
      ui.view = 'progress'; render();
    } else if (e.key === 'ArrowLeft') {
      if (ui.view === 'day') { ui.selectedDate = addDays(ui.selectedDate, -1); render(true); }
      else if (ui.view === 'week') { ui.selectedDate = addDays(ui.selectedDate, -7); render(true); }
    } else if (e.key === 'ArrowRight') {
      if (ui.view === 'day') { ui.selectedDate = addDays(ui.selectedDate, 1); render(true); }
      else if (ui.view === 'week') { ui.selectedDate = addDays(ui.selectedDate, 7); render(true); }
    }
  });

  // Update live current-time line every minute
  setInterval(() => {
    if (ui.view === 'day' && ui.selectedDate === todayKey()) {
      const ind = document.querySelector('#dayCanvas .now-indicator');
      if (ind) {
        const now = new Date();
        ind.style.top = `${((now.getHours() * 60 + now.getMinutes()) / 60) * HOUR_PX}px`;
      }
    } else if (ui.view === 'week') {
      const ind = document.querySelector('.week-day-col.is-today .now-indicator');
      if (ind) {
        const now = new Date();
        ind.style.top = `${((now.getHours() * 60 + now.getMinutes()) / 60) * WEEK_HOUR_PX}px`;
      }
    }
  }, 60000);

  /* ==================== CLOUD SYNC MODAL & PWA ==================== */
  const syncModal = document.getElementById('syncModal');
  const syncDot = document.getElementById('syncDot');
  const syncUnconfiguredPane = document.getElementById('syncUnconfiguredPane');
  const syncAuthForm = document.getElementById('syncAuthForm');
  const syncSignedInPane = document.getElementById('syncSignedInPane');
  const syncEmail = document.getElementById('syncEmail');
  const syncPassword = document.getElementById('syncPassword');
  const syncError = document.getElementById('syncError');
  const syncSuccess = document.getElementById('syncSuccess');
  let syncMode = 'signin'; // 'signin' | 'signup'

  function updateSyncUI(status, user, detail) {
    if (syncDot) syncDot.dataset.status = status;
    const pending = window.CadenceSync?.getPendingCount?.() || 0;
    const statusMap = {
      unconfigured: 'Local only (click for iPhone sync setup)',
      'signed-out': 'Signed out — click to sign in & sync',
      connecting: 'Connecting to cloud sync...',
      syncing: 'Syncing...',
      synced: `Synced with ${user?.email || 'cloud'}`,
      offline: `Offline — ${pending ? `${pending} day${pending === 1 ? '' : 's'} queued` : 'changes queued safely'}`,
      error: detail || 'Sync error — click for details',
    };
    const syncBtn = document.getElementById('syncBtn');
    if (syncBtn) syncBtn.title = statusMap[status] || 'Cloud sync';

    // Show calm recovery banner ONLY if user previously signed in and got logged out
    const pausedBanner = document.getElementById('syncPausedBanner');
    const pausedText = document.getElementById('syncPausedText');
    if (pausedBanner) {
      const showPaused = status === 'signed-out' && window.CadenceSync?.wasSignedIn?.();
      pausedBanner.hidden = !showPaused;
      if (showPaused && pausedText) {
        pausedText.textContent = pending > 0
          ? `Signed out — ${pending} updated day${pending === 1 ? '' : 's'} saved locally. Sign back in to sync.`
          : 'You are signed out — sign back in anytime to restore & sync your history.';
      }
    }

    const statusBadge = document.getElementById('syncStatusText');
    if (statusBadge) {
      statusBadge.textContent = status === 'synced' ? 'Synced' : status === 'offline' ? 'Offline' : status === 'syncing' ? 'Syncing...' : status === 'error' ? 'Error' : 'Connected';
    }
    const emailEl = document.getElementById('syncUserEmail');
    if (emailEl && user?.email) emailEl.textContent = user.email;
  }

  function openSyncModal() {
    syncError.hidden = true;
    syncSuccess.hidden = true;
    const sync = window.CadenceSync;
    const configured = sync && sync.isConfigured();
    const user = sync && sync.getUser();

    syncUnconfiguredPane.hidden = configured;
    syncAuthForm.hidden = !configured || Boolean(user);
    syncSignedInPane.hidden = !configured || !user;

    if (configured && user) {
      updateSyncUI(sync.getStatus(), user);
    } else if (configured) {
      syncMode = 'signin';
      const remembered = sync.getLastEmail ? sync.getLastEmail() : '';
      if (remembered && !syncEmail.value) syncEmail.value = remembered;
      document.getElementById('syncAuthHeading').textContent = 'Sign in to sync';
      document.getElementById('syncSubmitBtn').textContent = 'Sign in';
      document.getElementById('syncModeToggleBtn').textContent = 'Need an account? Sign up';
      syncPassword.setAttribute('autocomplete', 'current-password');
      if (window.matchMedia('(pointer: fine)').matches) {
        setTimeout(() => (syncEmail.value ? syncPassword : syncEmail).focus(), 30);
      }
    }
    syncModal.hidden = false;
    syncBodyModalLock();
  }

  function closeSyncModal() {
    syncModal.hidden = true;
    syncBodyModalLock();
  }

  document.getElementById('syncBtn').addEventListener('click', openSyncModal);
  document.getElementById('syncCloseBtn').addEventListener('click', closeSyncModal);
  document.getElementById('syncUnconfOkBtn').addEventListener('click', closeSyncModal);
  document.getElementById('syncCancelBtn').addEventListener('click', closeSyncModal);
  document.getElementById('syncDoneBtn').addEventListener('click', closeSyncModal);
  syncModal.addEventListener('click', (e) => {
    if (e.target === syncModal) closeSyncModal();
  });

  document.getElementById('syncModeToggleBtn').addEventListener('click', () => {
    syncMode = syncMode === 'signin' ? 'signup' : 'signin';
    const isUp = syncMode === 'signup';
    document.getElementById('syncAuthHeading').textContent = isUp ? 'Create your account' : 'Sign in to sync';
    document.getElementById('syncSubmitBtn').textContent = isUp ? 'Create account' : 'Sign in';
    document.getElementById('syncModeToggleBtn').textContent = isUp ? 'Already have an account? Sign in' : 'Need an account? Sign up';
    syncPassword.setAttribute('autocomplete', isUp ? 'new-password' : 'current-password');
    syncError.hidden = true;
    syncSuccess.hidden = true;
  });

  syncAuthForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    syncError.hidden = true;
    syncSuccess.hidden = true;
    const btn = document.getElementById('syncSubmitBtn');
    const origText = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Please wait...';
    try {
      if (syncMode === 'signup') {
        await window.CadenceSync.signUp(syncEmail.value, syncPassword.value);
        showToast('Account created — syncing!');
      } else {
        await window.CadenceSync.signIn(syncEmail.value, syncPassword.value);
        showToast('Signed in — syncing!');
      }
      closeSyncModal();
    } catch (err) {
      const code = err?.code || '';
      const msg = code.includes('invalid-credential') || code.includes('wrong-password')
        ? 'Incorrect email or password.'
        : code.includes('email-already-in-use')
        ? 'An account with this email already exists — try signing in.'
        : code.includes('weak-password')
        ? 'Password should be at least 6 characters.'
        : err?.message || 'Could not authenticate. Check your connection.';
      syncError.textContent = msg;
      syncError.hidden = false;
    } finally {
      btn.disabled = false;
      btn.textContent = origText;
    }
  });

  document.getElementById('syncResetBtn').addEventListener('click', async () => {
    syncError.hidden = true;
    syncSuccess.hidden = true;
    if (!syncEmail.value.trim()) {
      syncError.textContent = 'Enter your email above first, then tap Forgot password.';
      syncError.hidden = false;
      syncEmail.focus();
      return;
    }
    try {
      await window.CadenceSync.resetPassword(syncEmail.value);
      syncSuccess.textContent = 'Password reset link sent to your email.';
      syncSuccess.hidden = false;
    } catch (err) {
      syncError.textContent = err?.message || 'Could not send reset email.';
      syncError.hidden = false;
    }
  });

  document.getElementById('syncPausedSignInBtn').addEventListener('click', openSyncModal);
  document.getElementById('syncExportBtn').addEventListener('click', exportJsonBackup);
  document.getElementById('syncSignOutBtn').addEventListener('click', async () => {
    await window.CadenceSync.signOut();
    closeSyncModal();
    showToast('Signed out — data stays safe in cloud & locally');
  });

  // Update Escape key to also close sync modal
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !syncModal.hidden) closeSyncModal();
  });

  // Initialize optional Firebase sync
  if (window.CadenceSync) {
    window.CadenceSync.init({
      getState: () => state,
      onRemoteData: ({ blocks, notes }) => {
        state.blocks = blocks;
        state.notes = notes;
        state.hasSample = false;
        state.bannerDismissed = true;
        saveState();
        render(true);
      },
      onStatusChange: updateSyncUI,
    });
  }

  // Register offline service worker (only on https or localhost)
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  // Initial render
  render();
})();
