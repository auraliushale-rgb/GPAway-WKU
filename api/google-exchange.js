const { applyCors } = require('./_lib/supabase');

const redirectUri = 'https://gpaway.cn/';

module.exports = async function googleExchange(request, response) {
  applyCors(request, response, 'POST, OPTIONS');
  if (request.method === 'OPTIONS') return response.status(204).end();
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST, OPTIONS');
    return response.status(405).end();
  }
  if (request.headers.origin !== new URL(redirectUri).origin) return response.status(403).end();

  const clientId = process.env.GPAWAY_GOOGLE_WEB_CLIENT_ID;
  const clientSecret = process.env.GPAWAY_GOOGLE_WEB_CLIENT_SECRET;
  if (!clientId || !clientSecret) return response.status(503).end();

  const { code, verifier } = request.body || {};
  if (typeof code !== 'string' || !code || code.length > 2048 ||
      typeof verifier !== 'string' || !/^[\w~-]{43,128}$/.test(verifier)) {
    return response.status(400).end();
  }

  try {
    const result = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        code_verifier: verifier,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code'
      }),
      signal: AbortSignal.timeout(12000)
    });
    if (!result.ok) return response.status(400).end();
    const payload = await result.json();
    const idToken = payload?.id_token;
    const accessToken = payload?.access_token;
    const expiresIn = Number(payload?.expires_in) || 3500;
    if (typeof idToken !== 'string' || !idToken) return response.status(502).end();

    if (typeof accessToken === 'string' && accessToken.length > 10 && accessToken.length < 4096) {
      const maxAge = Math.max(60, Math.min(3500, Math.floor(expiresIn)));
      response.setHeader(
        'Set-Cookie',
        `gpaway_google_at=${encodeURIComponent(accessToken)}; Path=/; Domain=.gpaway.cn; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`
      );
    }

    return response.json({ idToken });
  } catch {
    return response.status(502).end();
  }
};
