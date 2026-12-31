// SECTION: IMPORTS
import { roomTtlMs } from '../shared/roomConfig.js';

// SECTION: ERRORS
export class HttpsError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

// SECTION: FIREBASE ADMIN ADAPTER
let adminDeps = null;
let dbInstance = null;

export function configureFirebaseAdmin(deps) {
  if (adminDeps !== deps) {
    adminDeps = deps;
    dbInstance = null;
  }
}

function requireAdminDeps() {
  if (!adminDeps) {
    throw new Error('Firebase Admin dependencies are not configured.');
  }
  return adminDeps;
}

export function getDb() {
  const { initializeApp, getApps, getApp, cert, getFirestore } = requireAdminDeps();
  if (!dbInstance) {
    if (!getApps().length) {
      const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT;
      if (!rawServiceAccount) {
        throw new Error('FIREBASE_SERVICE_ACCOUNT env var is not set');
      }
      let serviceAccount;
      try {
        serviceAccount = JSON.parse(rawServiceAccount);
      } catch {
        throw new Error('FIREBASE_SERVICE_ACCOUNT env var contains invalid JSON');
      }
      initializeApp({ credential: cert(serviceAccount) });
    } else {
      getApp();
    }
    dbInstance = getFirestore();
  }
  return dbInstance;
}

export function roomTtl(status) {
  const { Timestamp } = requireAdminDeps();
  return Timestamp.fromMillis(roomTtlMs(status));
}
