function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

export default async function handler(req, res) {
  setCors(res);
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
    const FIREBASE_PROJECT_ID = 'mythic-territories-game';
    const FIREBASE_JWKS = createRemoteJWKSet(
      new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
    );
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      return res.status(401).json({ error: { message: 'Authentication required.' } });
    }
    const { payload } = await jwtVerify(match[1], FIREBASE_JWKS, {
      issuer: `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`,
      audience: FIREBASE_PROJECT_ID
    });
    const uid = payload.user_id || payload.sub;
    if (!uid) {
      return res.status(401).json({ error: { message: 'Invalid auth token.' } });
    }
    const result = await handleRoomCommand(uid, req.body);
    return res.status(200).json({ result });
  } catch (err) {
    const statusMap = {
      'unauthenticated': 401,
      'permission-denied': 403,
      'not-found': 404,
      'invalid-argument': 400,
      'failed-precondition': 412,
      'resource-exhausted': 429
    };
    const status = statusMap[err?.code] || 500;
    return res.status(status).json({
      error: {
        code: err?.code || 'internal',
        message: err?.message || 'Internal server error'
      }
    });
  }
}
