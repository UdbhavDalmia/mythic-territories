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
    const [{ getAuth }, { handleRoomCommand }] = await Promise.all([
      import('firebase-admin/auth'),
      import('../server/functions.js')
    ]);
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      return res.status(401).json({ error: { message: 'Authentication required.' } });
    }
    const decoded = await getAuth().verifyIdToken(match[1]);
    const result = await handleRoomCommand(decoded.uid, req.body);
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
