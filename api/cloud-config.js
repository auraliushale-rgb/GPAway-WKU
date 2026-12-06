const { applyCors } = require('./_lib/supabase');

module.exports = function cloudConfig(request, response) {
  applyCors(request, response, 'GET, OPTIONS');
  if (request.method === 'OPTIONS') return response.status(204).end();
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET, OPTIONS');
    return response.status(405).end();
  }
  const url = process.env.GPAWAY_SUPABASE_URL;
  const key = process.env.GPAWAY_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key?.startsWith('sb_publishable_')) return response.status(404).end();
  const googleClientId = process.env.GPAWAY_GOOGLE_WEB_CLIENT_ID;
  const googleRedirectUri = googleClientId && process.env.GPAWAY_GOOGLE_WEB_CLIENT_SECRET
    ? 'https://gpaway.cn/' : undefined;
  return response.json({
    url,
    key,
    googleClientId,
    googleRedirectUri,
    agreementVersion: 'v2.0',
    privacyVersion: 'v2.0'
  });
};
