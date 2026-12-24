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

  const pendingTimers = new Map();
  let suppressNextSnapshot = false;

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
        if (currentUser) setStatus('synced');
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
        startListening(currentUser.uid);
      });
    } catch (err) {
      console.warn('Firebase sync init failed:', err);
      setStatus(navigator.onLine ? 'error' : 'offline', 'Could not load cloud sync');
    }
  }

  function startListening(uid) {
    setStatus('syncing');
    const daysRef = fs.collection(db, 'users', uid, 'days');
    let firstSnapshot = true;

    unsubSnapshot = fs.onSnapshot(
      daysRef,
      async (snapshot) => {
        if (firstSnapshot) {
          firstSnapshot = false;
          // If cloud is completely empty and device has real local data, upload it once!
          if (snapshot.empty) {
            const st = callbacks.getState();
            if (!st.hasSample && (st.blocks.length > 0 || Object.values(st.notes || {}).some(Boolean))) {
              await uploadAllDays(st.blocks, st.notes);
              setStatus(navigator.onLine ? 'synced' : 'offline');
              return;
            }
          }
        }

        if (suppressNextSnapshot) {
          suppressNextSnapshot = false;
          setStatus(navigator.onLine ? 'synced' : 'offline');
          return;
        }

        // Ignore empty snapshot if user is still previewing local sample data
        if (snapshot.empty && callbacks.getState().hasSample) {
          setStatus(navigator.onLine ? 'synced' : 'offline');
          return;
        }

        const blocks = [];
        const notes = {};
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          const dk = docSnap.id;
          if (Array.isArray(data.blocks)) {
            for (const b of data.blocks) {
              blocks.push({ ...b, date: dk });
            }
          }
          if (data.note) {
            notes[dk] = data.note;
          }
        });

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
    if (!currentUser || !db || !fs || !dateKey) return;
    if (pendingTimers.has(dateKey)) clearTimeout(pendingTimers.get(dateKey));

    setStatus(navigator.onLine ? 'syncing' : 'offline');
    const timer = setTimeout(async () => {
      pendingTimers.delete(dateKey);
      try {
        const ref = fs.doc(db, 'users', currentUser.uid, 'days', dateKey);
        const cleanBlocks = (blocksForDay || []).map((b) => ({
          id: b.id,
          date: dateKey,
          title: b.title,
          startMin: b.startMin,
          endMin: b.endMin,
          category: b.category || 'study',
          completed: Boolean(b.completed),
          note: b.note || '',
        }));
        const cleanNote = (noteText || '').trim();

        suppressNextSnapshot = true;
        if (cleanBlocks.length === 0 && !cleanNote) {
          await fs.deleteDoc(ref);
        } else {
          await fs.setDoc(ref, {
            blocks: cleanBlocks,
            note: cleanNote,
            updatedAt: Date.now(),
          });
        }
        setStatus(navigator.onLine ? 'synced' : 'offline');
      } catch (err) {
        suppressNextSnapshot = false;
        console.warn('Failed to save day:', err);
        setStatus(navigator.onLine ? 'error' : 'offline', err.message || 'Save failed');
      }
    }, 260);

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
