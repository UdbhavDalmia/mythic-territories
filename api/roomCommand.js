// SECTION: CORS CONFIG
const ALLOWED_ORIGINS = new Set([
  'https://mythicterritories.web.app',
  'https://mythic-territories-game.firebaseapp.com',
  'https://mythic-territories-game.web.app',
  'https://mythic-territories.vercel.app',
  'https://www.mythic-territories.xyz',
  'https://mythic-territories.xyz',
  ...(process.env.VERCEL_ENV === 'production' ? [] : [
    'http://localhost:5173',
    'http://127.0.0.1:5173'
  ])
]);

// SECTION: AUTH CONFIG
const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'mythic-territories-game';
const FIREBASE_JWKS_URL = new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
let jwksCache = null;

// SECTION: STATUS CODE MAP
const STATUS_MAP = {
  unauthenticated: 401,
  'permission-denied': 403,
  'not-found': 404,
  'invalid-argument': 400,
  'failed-precondition': 412,
  'already-exists': 409,
  aborted: 409,
  'resource-exhausted': 429,
  'data-loss': 500
};

// SECTION: CORS HELPER
function setCors(req, res) {
  const origin = req.headers?.origin;
  res.setHeader('Vary', 'Origin');
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Max-Age', '86400');
    return true;
  }
  return !origin;
}

// SECTION: HANDLER
export default async function handler(req, res) {
  if (!setCors(req, res)) {
    return res.status(403).json({ error: { message: 'Origin not allowed.' } });
  }
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: { message: 'Method not allowed' } });
  }

  try {
    const [{ createRemoteJWKSet, jwtVerify }, { handleRoomCommand }] = await Promise.all([
      import('jose'),
      import('../server/functions.js')
    ]);
    if (!jwksCache) {
      jwksCache = createRemoteJWKSet(FIREBASE_JWKS_URL);
    }
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      return res.status(401).json({ error: { message: 'Authentication required.' } });
    }
    let payload;
    try {
      ({ payload } = await jwtVerify(match[1], jwksCache, {
        issuer: `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`,
        audience: FIREBASE_PROJECT_ID
      }));
    } catch {
      return res.status(401).json({ error: { code: 'unauthenticated', message: 'Invalid or expired auth token.' } });
    }
    const uid = payload.user_id || payload.sub;
    if (!uid) {
      return res.status(401).json({ error: { message: 'Invalid auth token.' } });
    }
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        return res.status(400).json({ error: { code: 'invalid-argument', message: 'Invalid JSON body.' } });
      }
    }
    const result = await handleRoomCommand(uid, body);
    return res.status(200).json({ result });
  } catch (err) {
    const status = STATUS_MAP[err?.code] || 500;
    const isClientError = status < 500;
    if (!isClientError) {
      console.error('roomCommand failed:', {
        code: err?.code || 'internal',
        name: err?.name || 'Error',
        message: err?.message || 'Unknown error'
      });
    }
    return res.status(status).json({
      error: {
        code: isClientError ? err.code : 'internal',
        message: isClientError ? (err?.message || 'Request failed') : 'Internal server error'
      }
    });
  }
}
