module.exports = function cloudConfig(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  const url = process.env.GPAWAY_SUPABASE_URL;
  const key = process.env.GPAWAY_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key?.startsWith('sb_publishable_')) return response.status(404).end();
  const googleClientId = process.env.GPAWAY_GOOGLE_WEB_CLIENT_ID;
  return response.json({ url, key, ...(googleClientId && { googleClientId }) });
};
