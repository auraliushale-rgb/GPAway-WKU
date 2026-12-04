const redirectUri = 'https://gpaway.cn/';

module.exports = async function googleExchange(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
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
        code, code_verifier: verifier,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code'
      }),
      signal: AbortSignal.timeout(12000)
    });
    if (!result.ok) return response.status(400).end();
    const { id_token: idToken } = await result.json();
    if (typeof idToken !== 'string' || !idToken) return response.status(502).end();
    return response.json({ idToken });
  } catch {
    return response.status(502).end();
  }
};
