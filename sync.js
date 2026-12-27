/* ============================================================
   Cadence — Optional Free Firebase Firestore Cloud Sync
   Uses per-day documents: users/{uid}/days/{YYYY-MM-DD}
   Scales infinitely for years within Firebase's free Spark tier.
   ============================================================ */

(() => {
  'use strict';

  const FB_VER = '10.14.1';
  const cfg = window.CADENCE_FIREBASE_CONFIG || {};
  const isConfigured = Boolean(cfg.apiKey && cfg.projectId && cfg.appId);

  let auth = null;
  let db = null;
  let fs = null;
  let authMod = null;
  let currentUser = null;
  let unsubSnapshot = null;
  let status = isConfigured ? 'connecting' : 'unconfigured';
  let callbacks = {
    getState: () => ({ blocks: [], notes: {}, hasSample: false }),
    onRemoteData: () => {},
    onStatusChange: () => {},
  };

  // Track pending debounced writes so stale snapshots never revert a just-ticked task
  const pendingTimers = new Map();
  const pendingPayloads = new Map();

  const DIRTY_DAYS_KEY = 'cadence_dirty_days';
  const LAST_EMAIL_KEY = 'cadence_last_email';
  const WAS_SIGNED_IN_KEY = 'cadence_was_signed_in';

  function getDirtyDays() {
    try {
      const arr = JSON.parse(localStorage.getItem(DIRTY_DAYS_KEY) || '[]');
      return new Set(Array.isArray(arr) ? arr : []);
    } catch { return new Set(); }
  }
  function saveDirtyDays(set) {
    try { localStorage.setItem(DIRTY_DAYS_KEY, JSON.stringify(Array.from(set))); } catch {}
  }
  function markDayDirty(dateKey) {
    if (!dateKey) return;
    const set = getDirtyDays();
    set.add(dateKey);
    saveDirtyDays(set);
  }
  function clearDayDirty(dateKey) {
    const set = getDirtyDays();
    if (set.delete(dateKey)) saveDirtyDays(set);
  }
  function clearAllDirty() {
    try { localStorage.removeItem(DIRTY_DAYS_KEY); } catch {}
  }

  function setStatus(next, detail = '') {
    status = next;
    if (typeof callbacks.onStatusChange === 'function') {
      callbacks.onStatusChange(next, currentUser, detail);
    }
  }

  function chunkArray(arr, size) {
    const out = [];
    for (let i = 0; i < arr.length; i += size) {
      out.push(arr.slice(i, i + size));
    }
    return out;
  }

  function groupByDay(blocks, notes) {
    const map = new Map();
    for (const b of blocks || []) {
      if (!b.date) continue;
      if (!map.has(b.date)) map.set(b.date, { blocks: [], note: '' });
      map.get(b.date).blocks.push(b);
    }
    for (const [dk, note] of Object.entries(notes || {})) {
      if (!note) continue;
      if (!map.has(dk)) map.set(dk, { blocks: [], note: '' });
      map.get(dk).note = note;
    }
    return map;
  }

  async function init(cbs) {
    callbacks = { ...callbacks, ...cbs };
    if (!isConfigured) {
      setStatus('unconfigured');
      return;
    }

    try {
      const [appMod, aMod, fMod] = await Promise.all([
        import(`https://www.gstatic.com/firebasejs/${FB_VER}/firebase-app.js`),
        import(`https://www.gstatic.com/firebasejs/${FB_VER}/firebase-auth.js`),
        import(`https://www.gstatic.com/firebasejs/${FB_VER}/firebase-firestore.js`),
      ]);
      authMod = aMod;
      fs = fMod;

      const app = appMod.initializeApp(cfg);
      auth = authMod.getAuth(app);
      try {
        await authMod.setPersistence(auth, authMod.browserLocalPersistence);
      } catch {}
      try {
        db = fs.initializeFirestore(app, {
          localCache: fs.persistentLocalCache({
            tabManager: fs.persistentMultipleTabManager(),
          }),
        });
      } catch {
        // Safari private mode / fallback
        db = fs.getFirestore(app);
      }

      window.addEventListener('online', () => {
        if (currentUser) {
          flushDirtyDays();
          setStatus('synced');
        }
      });
      window.addEventListener('offline', () => {
        if (currentUser) setStatus('offline');
      });

      authMod.onAuthStateChanged(auth, (user) => {
        if (unsubSnapshot) {
          unsubSnapshot();
          unsubSnapshot = null;
        }
        currentUser = user || null;
        if (!currentUser) {
          setStatus('signed-out');
          return;
        }
        try {
          localStorage.setItem(WAS_SIGNED_IN_KEY, '1');
          if (currentUser.email) localStorage.setItem(LAST_EMAIL_KEY, currentUser.email);
        } catch {}
        startListening(currentUser.uid);
      });
    } catch (err) {
      console.warn('Firebase sync init failed:', err);
      setStatus(navigator.onLine ? 'error' : 'offline', 'Could not load cloud sync');
    }
  }

  async function flushDirtyDays() {
    if (!currentUser || !db || !fs) return;
    const dirty = getDirtyDays();
    if (!dirty.size) return;
    const st = callbacks.getState();
    const grouped = groupByDay(st.blocks, st.notes);
    const keys = Array.from(dirty);
    try {
      for (const batchKeys of chunkArray(keys, 400)) {
        const batch = fs.writeBatch(db);
        for (const dk of batchKeys) {
          const ref = fs.doc(db, 'users', currentUser.uid, 'days', dk);
          const payload = grouped.get(dk);
          if (!payload || (payload.blocks.length === 0 && !payload.note)) {
            batch.delete(ref);
          } else {
            batch.set(ref, {
              blocks: payload.blocks.map(b => ({
                id: b.id,
                date: dk,
                title: b.title,
                startMin: b.startMin,
                endMin: b.endMin,
                category: b.category || 'study',
                completed: Boolean(b.completed),
                note: b.note || '',
              })),
              note: payload.note || '',
              updatedAt: Date.now(),
            });
          }
        }
        await batch.commit();
      }
      clearAllDirty();
    } catch (err) {
      console.warn('Could not flush local edits:', err);
    }
  }

  function startListening(uid) {
    setStatus('syncing');
    const daysRef = fs.collection(db, 'users', uid, 'days');
    let firstSnapshot = true;

    unsubSnapshot = fs.onSnapshot(
      daysRef,
      async (snapshot) => {
        // Ignore our own echoing local writes OR snapshots arriving while we have unsent local ticks!
        // This guarantees a just-ticked block never reverts before it finishes syncing.
        if (!firstSnapshot && ((snapshot.metadata && snapshot.metadata.hasPendingWrites) || pendingPayloads.size > 0)) {
          return;
        }

        if (firstSnapshot) {
          firstSnapshot = false;
          const st = callbacks.getState();
          // 1. If cloud is empty and device has real local data, upload everything once.
          if (snapshot.empty) {
            if (!st.hasSample && (st.blocks.length > 0 || Object.values(st.notes || {}).some(Boolean))) {
              await uploadAllDays(st.blocks, st.notes);
              clearAllDirty();
              setStatus(navigator.onLine ? 'synced' : 'offline');
              return;
            }
          } else if (getDirtyDays().size > 0 && !st.hasSample) {
            // 2. If user made edits while logged out / offline, push those days FIRST
            // so nothing is ever lost or overwritten when signing back in!
            await flushDirtyDays();
            return;
          }
        }

        // Ignore empty snapshot if user is still previewing local sample data
        if (snapshot.empty && callbacks.getState().hasSample) {
          setStatus(navigator.onLine ? 'synced' : 'offline');
          return;
        }

        const blocks = [];
        const notes = {};
        const dirtyNow = getDirtyDays();
        const localSt = callbacks.getState();
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          const dk = docSnap.id;
          // Preserve any day that still has unsynced local ticks/edits
          if (dirtyNow.has(dk)) {
            for (const b of (localSt.blocks || [])) {
              if (b.date === dk) blocks.push(b);
            }
            if (localSt.notes && localSt.notes[dk]) notes[dk] = localSt.notes[dk];
            return;
          }
          if (Array.isArray(data.blocks)) {
            for (const b of data.blocks) {
              blocks.push({ ...b, date: dk });
            }
          }
          if (data.note) {
            notes[dk] = data.note;
          }
        });
        // Also preserve any brand-new dirty local day not yet in Firestore
        for (const dk of dirtyNow) {
          if (!snapshot.docs.some((d) => d.id === dk)) {
            for (const b of (localSt.blocks || [])) {
              if (b.date === dk) blocks.push(b);
            }
            if (localSt.notes && localSt.notes[dk]) notes[dk] = localSt.notes[dk];
          }
        }

        callbacks.onRemoteData({ blocks, notes });
        setStatus(navigator.onLine ? 'synced' : 'offline');
      },
      (err) => {
        console.warn('Firestore snapshot error:', err);
        setStatus('error', err.message || 'Sync error');
      }
    );
  }

  function saveDay(dateKey, blocksForDay, noteText) {
    if (!dateKey) return;
    // Always record dirty day first so edits made while signed out or offline
    // are automatically uploaded the moment you sign back in!
    if (!callbacks.getState().hasSample) {
      markDayDirty(dateKey);
    }
    if (!currentUser || !db || !fs) return;
    if (pendingTimers.has(dateKey)) clearTimeout(pendingTimers.get(dateKey));
    pendingPayloads.set(dateKey, { blocksForDay, noteText });

    setStatus(navigator.onLine ? 'syncing' : 'offline');
    const timer = setTimeout(async () => {
      pendingTimers.delete(dateKey);
      const pending = pendingPayloads.get(dateKey);
      pendingPayloads.delete(dateKey);
      if (!pending) return;
      try {
        const ref = fs.doc(db, 'users', currentUser.uid, 'days', dateKey);
        const cleanBlocks = (pending.blocksForDay || []).map((b) => ({
          id: b.id,
          date: dateKey,
          title: b.title,
          startMin: b.startMin,
          endMin: b.endMin,
          category: b.category || 'study',
          completed: Boolean(b.completed),
          note: b.note || '',
        }));
        const cleanNote = (pending.noteText || '').trim();

        if (cleanBlocks.length === 0 && !cleanNote) {
          await fs.deleteDoc(ref);
        } else {
          await fs.setDoc(ref, {
            blocks: cleanBlocks,
            note: cleanNote,
            updatedAt: Date.now(),
          });
        }
        clearDayDirty(dateKey);
        if (pendingPayloads.size === 0) setStatus(navigator.onLine ? 'synced' : 'offline');
      } catch (err) {
        console.warn('Failed to save day:', err);
        setStatus(navigator.onLine ? 'error' : 'offline', err.message || 'Save failed');
      }
    }, 220);

    pendingTimers.set(dateKey, timer);
  }

  async function uploadAllDays(blocks, notes) {
    if (!currentUser || !db || !fs) return;
    setStatus('syncing');
    try {
      const grouped = groupByDay(blocks, notes);
      const entries = Array.from(grouped.entries());
      for (const batchEntries of chunkArray(entries, 400)) {
        const batch = fs.writeBatch(db);
        for (const [dk, payload] of batchEntries) {
          const ref = fs.doc(db, 'users', currentUser.uid, 'days', dk);
          batch.set(ref, {
            blocks: payload.blocks,
            note: payload.note || '',
            updatedAt: Date.now(),
          });
        }
        await batch.commit();
      }
      setStatus(navigator.onLine ? 'synced' : 'offline');
    } catch (err) {
      console.warn('Bulk upload failed:', err);
      setStatus('error', err.message || 'Upload failed');
      throw err;
    }
  }

  async function replaceAllDays(blocks, notes) {
    if (!currentUser || !db || !fs) return;
    await deleteAllDays();
    await uploadAllDays(blocks, notes);
  }

  async function deleteAllDays() {
    if (!currentUser || !db || !fs) return;
    setStatus('syncing');
    try {
      const daysRef = fs.collection(db, 'users', currentUser.uid, 'days');
      const snap = await fs.getDocs(daysRef);
      const docs = snap.docs;
      for (const chunk of chunkArray(docs, 400)) {
        const batch = fs.writeBatch(db);
        for (const d of chunk) batch.delete(d.ref);
        await batch.commit();
      }
      setStatus(navigator.onLine ? 'synced' : 'offline');
    } catch (err) {
      console.warn('Cloud clear failed:', err);
      setStatus('error', err.message || 'Clear failed');
    }
  }

  async function signIn(email, password) {
    if (!auth || !authMod) throw new Error('Cloud sync is not configured.');
    return authMod.signInWithEmailAndPassword(auth, email.trim(), password);
  }

  async function signUp(email, password) {
    if (!auth || !authMod) throw new Error('Cloud sync is not configured.');
    return authMod.createUserWithEmailAndPassword(auth, email.trim(), password);
  }

  async function resetPassword(email) {
    if (!auth || !authMod) throw new Error('Cloud sync is not configured.');
    return authMod.sendPasswordResetEmail(auth, email.trim());
  }

  async function signOut() {
    if (!auth || !authMod) return;
    return authMod.signOut(auth);
  }

  window.CadenceSync = {
    init,
    isConfigured: () => isConfigured,
    getUser: () => currentUser,
    getStatus: () => status,
    getLastEmail: () => { try { return localStorage.getItem(LAST_EMAIL_KEY) || ''; } catch { return ''; } },
    wasSignedIn: () => { try { return localStorage.getItem(WAS_SIGNED_IN_KEY) === '1'; } catch { return false; } },
    getPendingCount: () => getDirtyDays().size,
    saveDay,
    uploadAllDays,
    replaceAllDays,
    deleteAllDays,
    signIn,
    signUp,
    resetPassword,
    signOut,
  };
})();
