# Using Cadence on iPhone (Free, Synced Forever)

This guide puts **Cadence** right on your **iPhone Home Screen** like a native app and keeps your blocks, ticks, notes, and yearly heatmap **synced automatically between your iPhone and laptop for \$0**.

---

## Step 1: Set up your FREE Firebase Database (3 minutes)

Firebase Firestore's free Spark tier **never pauses** (even during semester breaks) and handles decades of personal planning.

1. Go to [console.firebase.google.com](https://console.firebase.google.com/) and sign in with Google.
2. Click **Create a project** → name it `cadence-planner` → turn off Google Analytics → **Create project**.
3. **Turn on Email/Password Login:**
   - Left sidebar: **Build → Authentication → Get started**
   - Under **Sign-in method**, click **Email/Password** → toggle **Enable** → **Save**.
4. **Create the Database:**
   - Left sidebar: **Build → Firestore Database → Create database**
   - Pick **Start in production mode** → choose the closest region (e.g., `asia-south1` Mumbai) → **Enable**.
   - Open the **Rules** tab, replace everything with this (so **only your account** can read or write your data), and click **Publish**:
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
5. **Copy your 6 config lines:**
   - Click the **gear icon** (Project settings) → scroll down to **Your apps** → click the web icon `</>`.
   - Nickname it `Cadence Web` → click **Register app**.
   - Copy the `firebaseConfig` values and paste them into `firebase-config.js` inside your `cadence` folder:
     ```javascript
     window.CADENCE_FIREBASE_CONFIG = {
       apiKey: "PASTE_HERE",
       authDomain: "PASTE_HERE",
       projectId: "PASTE_HERE",
       storageBucket: "PASTE_HERE",
       messagingSenderId: "PASTE_HERE",
       appId: "PASTE_HERE"
     };
     ```

---

## Step 2: Put Cadence Online for Free (2 minutes)

iPhone Safari requires an `https://` link to install Home Screen apps. Pick either free option:

### Option A — Netlify Drop (Fastest, zero Git needed)
1. Go to [app.netlify.com/drop](https://app.netlify.com/drop) and sign in free.
2. Drag and drop your entire `cadence` folder onto the page.
3. Done! You'll get a permanent `https://...netlify.app` link (you can rename the site in Site settings).

### Option B — GitHub Pages (Best if you already use GitHub)
1. Create a new **public** repository on GitHub (your *data* stays completely private inside Firebase!).
2. Upload all files inside `cadence` (`index.html`, `styles.css`, `app.js`, `sync.js`, `firebase-config.js`, `manifest.json`, `sw.js`, and the `icons/` folder).
3. Go to **Settings → Pages → Source: Deploy from a branch (`main` / root)** → **Save**.
4. Your app will be live at `https://<your-username>.github.io/<repo-name>/`.

*(Important: Don't skip the Firestore Security Rule in Step 1 — that keeps your planner data strictly private to your login even though the app files are public.)*

---

## Step 3: Install Cadence on your iPhone (30 seconds)

1. Open your new `https://` link in **Safari** on your iPhone (must be Safari, not Chrome).
2. Tap the **Share** button (square with arrow pointing up).
3. Scroll down and tap **Add to Home Screen** → **Add**.
4. Open **Cadence** from your Home Screen — it launches full-screen with its own icon!
5. Tap the small **cloud icon** in the top-right bar → **Need an account? Sign up** → enter your email and password.
6. Sign in with the **exact same email and password** on your laptop.

Everything you plan on your laptop or tick off on your iPhone at night now syncs in real time — and still works offline in classrooms with no signal!
