// SECTION: IMPORTS
import { createHash, timingSafeEqual } from 'node:crypto';
import { runCleanupStaleRooms } from '../server/functions.js';

// SECTION: AUTH STATE
let expectedAuthValue = null;
let expectedAuthDigest = null;

function sha256(value) {
  return createHash('sha256').update(value).digest();
}

// SECTION: AUTH HELPER
function isAuthorizedCron(req) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const expected = `Bearer ${secret}`;
  if (expectedAuthDigest === null || expectedAuthValue !== expected) {
    expectedAuthValue = expected;
    expectedAuthDigest = sha256(expected);
  }
  const provided = typeof req.headers?.authorization === 'string' ? req.headers.authorization : '';
  return timingSafeEqual(expectedAuthDigest, sha256(provided));
}

// SECTION: HANDLER
export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!isAuthorizedCron(req)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    const summary = await runCleanupStaleRooms();
    return res.status(200).json({ ok: true, ...summary });
  } catch (err) {
    console.error('cleanupStaleRooms failed:', {
      name: err?.name || 'Error',
      message: err?.message || 'Unknown error'
    });
    return res.status(500).json({ error: 'Cleanup failed' });
  }
}
