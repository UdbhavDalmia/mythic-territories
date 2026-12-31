// SECTION: IMPORTS
import { initializeApp, getApps, getApp, cert } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { HttpsError, configureFirebaseAdmin } from './db.js';
import {
  createRoom,
  joinRoom,
  quickMatch,
  selectFaction,
  leaveRoom,
  heartbeat,
  disbandRoom,
  checkStatus
} from './rooms.js';
import { dispatchAction } from './dispatchAction.js';
import { runCleanupStaleRooms } from './cleanup.js';

// SECTION: FIREBASE ADMIN WIRING
configureFirebaseAdmin({ initializeApp, getApps, getApp, cert, getFirestore, Timestamp });

// SECTION: AUTH
export function requireAuth(request) {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }
  return request.auth.uid;
}

// SECTION: HANDLER
export async function handleRoomCommand(uid, input) {
  const data = input && typeof input === 'object' ? input : {};
  switch (data.command) {
    case 'CREATE': return createRoom(uid, data);
    case 'JOIN': return joinRoom(uid, data);
    case 'QUICK_MATCH': return quickMatch(uid, data);
    case 'SELECT_FACTION': return selectFaction(uid, data);
    case 'ACTION': return dispatchAction(uid, data);
    case 'LEAVE': return leaveRoom(uid, data);
    case 'HEARTBEAT': return heartbeat(uid, data);
    case 'DISBAND': return disbandRoom(uid, data);
    case 'CHECK_STATUS': return checkStatus(uid, data);
    default: throw new HttpsError('invalid-argument', 'Unknown room command.');
  }
}

export { runCleanupStaleRooms };
