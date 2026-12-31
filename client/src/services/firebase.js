// SECTION: FIREBASE CONFIG
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyBH4ou269wl4qEWsKqdl9a01ewNnuAbHdk",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "mythic-territories-game.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "mythic-territories-game",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "mythic-territories-game.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "756860123760",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:756860123760:web:f3220ee8a61744a87cd2b5"
};

// SECTION: MODULE STATE
let appInstance = null;
let dbInstance = null;
let authInstance = null;
let functionsInstance = null;
let appCheckInstance = null;
let appPromise = null;
let dbPromise = null;
let authPromiseInit = null;

// SECTION: APP & AUTH
const ROOM_COMMAND_TIMEOUT_MS = 15_000;

async function getFirebaseApp() {
  if (appInstance) return appInstance;
  if (!appPromise) {
    appPromise = (async () => {
      const { initializeApp, getApps, getApp } = await import('firebase/app');
      appInstance = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
      const siteKey = import.meta.env.VITE_FIREBASE_APPCHECK_SITE_KEY;
      if (siteKey && !appCheckInstance) {
        const { initializeAppCheck, ReCaptchaEnterpriseProvider } = await import('firebase/app-check');
        appCheckInstance = initializeAppCheck(appInstance, {
          provider: new ReCaptchaEnterpriseProvider(siteKey),
          isTokenAutoRefreshEnabled: true
        });
      }
      return appInstance;
    })().catch((err) => {
      appPromise = null;
      throw err;
    });
  }
  return appPromise;
}

// SECTION: CLOUD FUNCTIONS
export async function getCloudFunctions() {
  if (functionsInstance) return functionsInstance;
  const [app, { getFunctions }] = await Promise.all([
    getFirebaseApp(),
    import('firebase/functions')
  ]);
  functionsInstance = getFunctions(app, 'us-central1');
  return functionsInstance;
}

// SECTION: ROOM COMMAND
export async function callRoomCommand(payload) {
  const user = await getAuthUser();
  const functionsUrl = import.meta.env.VITE_FUNCTIONS_URL;
  if (functionsUrl) {
    if (!user) {
      const err = new Error('Authentication unavailable. Enable Firebase Anonymous Auth or check connection.');
      err.code = 'unauthenticated';
      throw err;
    }
    const token = await user.getIdToken();
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), ROOM_COMMAND_TIMEOUT_MS) : null;
    let res;
    try {
      res = await fetch(`${functionsUrl.replace(/\/$/, '')}/api/roomCommand`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload),
        signal: controller?.signal
      });
    } catch (fetchErr) {
      if (fetchErr?.name === 'AbortError') {
        const err = new Error('Room command timed out.');
        err.code = 'deadline-exceeded';
        throw err;
      }
      throw fetchErr;
    } finally {
      if (timeoutId !== null) clearTimeout(timeoutId);
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data?.error?.message || 'Room command failed.');
      err.code = data?.error?.code || 'internal';
      throw err;
    }
    return data.result;
  }

  const [functions, { httpsCallable }] = await Promise.all([
    getCloudFunctions(),
    import('firebase/functions')
  ]);
  const callable = httpsCallable(functions, 'roomCommand');
  const result = await callable(payload);
  return result.data;
}

// SECTION: DATABASE & AUTH
export async function getDb() {
  if (dbInstance) return dbInstance;
  if (!dbPromise) {
    dbPromise = (async () => {
      const [app, { initializeFirestore }] = await Promise.all([
        getFirebaseApp(),
        import('firebase/firestore')
      ]);
      dbInstance = initializeFirestore(app, { ignoreUndefinedProperties: true });
      return dbInstance;
    })().catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

export async function getAuth() {
  if (authInstance) return authInstance;
  if (!authPromiseInit) {
    authPromiseInit = (async () => {
      const [app, { getAuth: getFirebaseAuth }] = await Promise.all([
        getFirebaseApp(),
        import('firebase/auth')
      ]);
      authInstance = getFirebaseAuth(app);
      return authInstance;
    })().catch((err) => {
      authPromiseInit = null;
      throw err;
    });
  }
  return authPromiseInit;
}

export async function getFirebaseServices() {
  if (dbInstance && authInstance) {
    return { app: appInstance, db: dbInstance, auth: authInstance };
  }
  const [app, db, auth] = await Promise.all([
    getFirebaseApp(),
    getDb(),
    getAuth()
  ]);
  return { app, db, auth };
}

// SECTION: AUTH USER
let authPromise = null;

export async function getAuthUser() {
  const auth = await getAuth();
  if (auth.currentUser) {
    return auth.currentUser;
  }
  if (authPromise) return authPromise;

  authPromise = (async () => {
    try {
      const { signInAnonymously } = await import('firebase/auth');
      const cred = await signInAnonymously(auth);
      return cred.user;
    } catch (err) {
      console.info('[Mythic Auth] Anonymous Auth initializing or disabled in console:', err.code || err.message);
      return null;
    } finally {
      authPromise = null;
    }
  })();

  return authPromise;
}

// SECTION: DEFAULT EXPORT
export default getFirebaseServices;
