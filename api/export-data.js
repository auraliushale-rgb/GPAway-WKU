const { applyCors, getAuthenticatedUser, supabaseRest, formatBeijingTime } = require('./_lib/supabase');
const { sendAutomatedEmail } = require('./_lib/email');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BUCKET = 'gpaway-exports';
const EXPORT_TTL_DAYS = 7;

async function generateExportArchive(env, exportRow, user) {
  const [stateRes, consentsRes, suspensionsRes, appealsRes] = await Promise.all([
    supabaseRest(env, `/rest/v1/gpaway_account_state?user_id=eq.${encodeURIComponent(user.id)}&limit=1`),
    supabaseRest(env, `/rest/v1/gpaway_agreement_consents?user_id=eq.${encodeURIComponent(user.id)}&order=accepted_at.desc`),
    supabaseRest(env, `/rest/v1/gpaway_account_suspensions?user_id=eq.${encodeURIComponent(user.id)}&order=suspended_at.desc`),
    supabaseRest(env, `/rest/v1/gpaway_appeals?user_id=eq.${encodeURIComponent(user.id)}&order=created_at.desc`)
  ]);

  const stateRows = stateRes.ok ? await stateRes.json() : [];
  const consentRows = consentsRes.ok ? await consentsRes.json() : [];
  const suspensionRows = suspensionsRes.ok ? await suspensionsRes.json() : [];
  const appealRows = appealsRes.ok ? await appealsRes.json() : [];

  const bundle = {
    schema: 'gpaway.export.v2',
    exportedAt: new Date().toISOString(),
    account: {
      userId: user.id,
      email: user.email,
      createdAt: user.created_at || null
    },
    academicState: stateRows?.[0]?.state || null,
    academicStateRevision: stateRows?.[0]?.revision || null,
    academicStateUpdatedAt: stateRows?.[0]?.updated_at || null,
    agreementConsents: consentRows,
    suspensions: suspensionRows.map(s => ({
      id: s.id,
      reason: s.reason,
      suspendedAt: s.suspended_at,
      releasedAt: s.released_at
    })),
    appeals: appealRows.map(a => ({
      id: a.id,
      status: a.status,
      reason: a.appeal_reason,
      createdAt: a.created_at,
      decisionReason: a.decision_reason || null
    }))
  };

  const storagePath = `${user.id}/${exportRow.id}.json`;
  const uploadRes = await fetch(new URL(`/storage/v1/object/${BUCKET}/${storagePath}`, env.url), {
    method: 'POST',
    headers: {
      apikey: env.serviceKey,
      Authorization: 'Bearer ' + env.serviceKey,
      'Content-Type': 'application/json',
      'x-upsert': 'true'
    },
    body: JSON.stringify(bundle, null, 2),
    signal: AbortSignal.timeout(15000)
  });

  if (!uploadRes.ok) {
    const errText = await uploadRes.text().catch(() => 'Storage upload failed');
    throw new Error('私有存储写入失败: ' + errText.slice(0, 120));
  }

  const completedAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + EXPORT_TTL_DAYS * 86400 * 1000).toISOString();

  await supabaseRest(env, `/rest/v1/gpaway_export_requests?id=eq.${encodeURIComponent(exportRow.id)}`, {
    method: 'PATCH',
    body: {
      status: 'completed',
      storage_path: storagePath,
      completed_at: completedAt,
      expires_at: expiresAt,
      error_message: null
    }
  });

  await sendAutomatedEmail(env, {
    eventKey: `export_completed:${exportRow.id}`,
    eventType: 'export_completed',
    to: user.email,
    variables: {
      email: user.email,
      export_id: exportRow.id,
      completed_at: formatBeijingTime(completedAt),
      expires_at: formatBeijingTime(expiresAt),
      export_url: 'https://gpaway.cn/account/export'
    }
  }).catch(() => {});

  return { storagePath, completedAt, expiresAt };
}

module.exports = async function exportDataHandler(request, response) {
  applyCors(request, response, 'GET, POST, OPTIONS');
  if (request.method === 'OPTIONS') return response.status(204).end();
  if (!['GET', 'POST'].includes(request.method)) {
    response.setHeader('Allow', 'GET, POST, OPTIONS');
    return response.status(405).end();
  }

  const authResult = await getAuthenticatedUser(request);
  if (authResult.error) return response.status(authResult.status).json({ error: authResult.error });
  const { user, env } = authResult;

  try {
    if (request.method === 'GET') {
      const action = request.query?.action;
      if (action === 'download') {
        const exportId = request.query?.id;
        if (typeof exportId !== 'string' || !UUID_RE.test(exportId)) {
          return response.status(400).json({ error: '无效的导出记录编号。' });
        }
        const lookup = await supabaseRest(
          env,
          `/rest/v1/gpaway_export_requests?id=eq.${encodeURIComponent(exportId)}&user_id=eq.${encodeURIComponent(user.id)}&limit=1`
        );
        if (!lookup.ok) throw new Error('Lookup failed');
        const rows = await lookup.json();
        const item = rows?.[0];
        if (!item || item.status !== 'completed' || !item.storage_path) {
          return response.status(404).json({ error: '导出文件不存在或尚未生成完成。' });
        }
        if (item.expires_at && new Date(item.expires_at).getTime() <= Date.now()) {
          return response.status(410).json({ error: '该导出文件已过期，请重新发起导出请求。' });
        }

        const signRes = await fetch(
          new URL(`/storage/v1/object/sign/${BUCKET}/${item.storage_path}`, env.url),
          {
            method: 'POST',
            headers: {
              apikey: env.serviceKey,
              Authorization: 'Bearer ' + env.serviceKey,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({ expiresIn: 900, download: `gpaway-export-${item.id.slice(0, 8)}.json` }),
            signal: AbortSignal.timeout(10000)
          }
        );
        if (!signRes.ok) throw new Error('Signed URL failed');
        const signed = await signRes.json();
        const signedUrl = signed?.signedURL
          ? new URL('/storage/v1' + signed.signedURL, env.url).href
          : null;
        if (!signedUrl) throw new Error('Missing signedURL');
        return response.json({ ok: true, downloadUrl: signedUrl, expiresInSeconds: 900 });
      }

      const listRes = await supabaseRest(
        env,
        `/rest/v1/gpaway_export_requests?user_id=eq.${encodeURIComponent(user.id)}&order=created_at.desc&limit=20`
      );
      if (!listRes.ok) throw new Error('List failed');
      const items = await listRes.json();
      return response.json({
        user: { id: user.id, email: user.email },
        exports: items.map(item => ({
          id: item.id,
          status: item.status,
          createdAt: item.created_at,
          createdAtFormatted: formatBeijingTime(item.created_at),
          completedAt: item.completed_at,
          completedAtFormatted: item.completed_at ? formatBeijingTime(item.completed_at) : null,
          expiresAt: item.expires_at,
          expiresAtFormatted: item.expires_at ? formatBeijingTime(item.expires_at) : null,
          expired: Boolean(item.expires_at && new Date(item.expires_at).getTime() <= Date.now()),
          errorMessage: item.error_message || null
        }))
      });
    }

    const recentRes = await supabaseRest(
      env,
      `/rest/v1/gpaway_export_requests?user_id=eq.${encodeURIComponent(user.id)}&order=created_at.desc&limit=1`
    );
    if (recentRes.ok) {
      const recent = await recentRes.json();
      const latest = recent?.[0];
      if (latest && (latest.status === 'pending' || latest.status === 'processing')) {
        return response.status(409).json({ error: '已有正在处理中的导出任务，请稍候。' });
      }
      if (latest && Date.now() - new Date(latest.created_at).getTime() < 60_000) {
        return response.status(429).json({ error: '导出请求过于频繁，请 1 分钟后再试。' });
      }
    }

    const createRes = await supabaseRest(env, '/rest/v1/gpaway_export_requests', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: {
        user_id: user.id,
        email: user.email,
        status: 'processing',
        handled_status: 'unprocessed'
      }
    });
    if (!createRes.ok) throw new Error('Export request insert failed');
    const createdRows = await createRes.json();
    const exportRow = createdRows?.[0];

    try {
      const result = await generateExportArchive(env, exportRow, user);
      return response.status(201).json({
        ok: true,
        export: {
          id: exportRow.id,
          status: 'completed',
          completedAt: result.completedAt,
          completedAtFormatted: formatBeijingTime(result.completedAt),
          expiresAt: result.expiresAt,
          expiresAtFormatted: formatBeijingTime(result.expiresAt)
        }
      });
    } catch (err) {
      const failedAt = new Date().toISOString();
      const msg = err?.message || '导出文件打包失败';
      await supabaseRest(env, `/rest/v1/gpaway_export_requests?id=eq.${encodeURIComponent(exportRow.id)}`, {
        method: 'PATCH',
        body: { status: 'failed', error_message: msg.slice(0, 500) }
      }).catch(() => {});

      await sendAutomatedEmail(env, {
        eventKey: `export_failed:${exportRow.id}`,
        eventType: 'export_failed',
        to: user.email,
        variables: {
          email: user.email,
          export_id: exportRow.id,
          failed_at: formatBeijingTime(failedAt),
          error_message: msg,
          export_url: 'https://gpaway.cn/account/export'
        }
      }).catch(() => {});

      return response.status(500).json({ error: '数据导出处理失败，已发送邮件通知，请稍后重试。' });
    }
  } catch {
    return response.status(503).json({ error: '数据导出服务暂不可用，请稍后重试。' });
  }
};
