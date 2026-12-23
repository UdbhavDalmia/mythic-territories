// SECTION: IMPORTS
import { timingSafeEqual } from 'node:crypto';
import { runCleanupStaleRooms } from '../server/functions.js';

// SECTION: AUTH STATE
let expectedAuthBuffer = null;
let expectedAuthLength = 0;

// SECTION: AUTH HELPER
function isAuthorizedCron(req) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const expected = `Bearer ${secret}`;
  if (expectedAuthBuffer === null || expectedAuthLength !== expected.length) {
    expectedAuthBuffer = Buffer.from(expected);
    expectedAuthLength = expected.length;
  }
  const provided = typeof req.headers?.authorization === 'string' ? req.headers.authorization : '';
  const b = Buffer.from(provided);
  return expectedAuthBuffer.length === b.length && timingSafeEqual(expectedAuthBuffer, b);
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
    await runCleanupStaleRooms();
    return res.status(200).json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Cleanup failed' });
  }
}
