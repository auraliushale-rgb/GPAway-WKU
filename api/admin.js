const { applyCors, getSupabaseEnv, supabaseRest, formatBeijingTime, getClientIp } = require('./_lib/supabase');
const { DEFAULT_TEMPLATES, sendAutomatedEmail, sendRawTransactionalEmail } = require('./_lib/email');
const {
  ADMIN_APPROVER_EMAIL,
  hashPassword,
  verifyPassword,
  hmacSetupCode,
  generateNumericCode,
  setAdminSessionCookie,
  clearAdminSessionCookie,
  createAdminSession,
  getAdminSession,
  checkBruteForce,
  recordFailedLogin,
  clearFailedLogin
} = require('./_lib/admin-auth');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const USERNAME_RE = /^[a-zA-Z0-9_.-]{3,40}$/;

module.exports = async function adminHandler(request, response) {
  applyCors(request, response, 'GET, POST, OPTIONS');
  if (request.method === 'OPTIONS') return response.status(204).end();
  if (!['GET', 'POST'].includes(request.method)) {
    response.setHeader('Allow', 'GET, POST, OPTIONS');
    return response.status(405).end();
  }

  const env = getSupabaseEnv();
  if (!env) return response.status(503).json({ error: '管理员服务配置未就绪。' });

  const action = request.query?.action || request.body?.action || '';
  const clientIp = getClientIp(request);

  try {
    if (request.method === 'POST' && action === 'request-setup-code') {
      const bfKey = `setup:${clientIp}`;
      const bf = await checkBruteForce(env, bfKey);
      if (bf.blocked) {
        return response.status(429).json({ error: `请求过于频繁，请 ${bf.minutes} 分钟后再试。` });
      }
      const latestRes = await supabaseRest(
        env,
        `/rest/v1/gpaway_admin_setup_codes?approver_email=eq.${encodeURIComponent(ADMIN_APPROVER_EMAIL)}&order=issued_at.desc&limit=1`
      );
      const latest = latestRes.ok ? (await latestRes.json())?.[0] : null;
      if (latest && Date.now() - new Date(latest.issued_at).getTime() < 60_000) {
        return response.status(429).json({ error: '验证码已发送，请 60 秒后再重新获取。' });
      }

      const code = generateNumericCode();
      const digest = hmacSetupCode(code);
      const insRes = await supabaseRest(env, '/rest/v1/gpaway_admin_setup_codes', {
        method: 'POST',
        body: {
          approver_email: ADMIN_APPROVER_EMAIL,
          digest,
          issued_at: new Date().toISOString(),
          attempts: 0,
          consumed: false
        }
      });
      if (!insRes.ok) throw new Error('Setup code insert failed');

      await sendRawTransactionalEmail({
        to: ADMIN_APPROVER_EMAIL,
        subject: 'GPAway 管理员账号创建验证码',
        text: `正在请求创建 GPAway 管理员后台账号（admin.gpaway.cn）。\n\n一次性验证码：${code}\n验证码 10 分钟内有效。如非您本人操作，请勿泄露此验证码。\n\nGPAway 安全通知`
      });
      return response.json({ ok: true, message: `验证码已发送至 ${ADMIN_APPROVER_EMAIL}` });
    }

    if (request.method === 'POST' && action === 'register') {
      const bfKey = `register:${clientIp}`;
      const bf = await checkBruteForce(env, bfKey);
      if (bf.blocked) {
        return response.status(429).json({ error: `尝试次数过多，请 ${bf.minutes} 分钟后再试。` });
      }
      const { username, password, setupCode } = request.body || {};
      const cleanUser = typeof username === 'string' ? username.trim() : '';
      if (!USERNAME_RE.test(cleanUser)) {
        return response.status(400).json({ error: '用户名须为 3–40 位字母、数字、点、下划线或连字符（不得使用邮箱格式）。' });
      }
      if (cleanUser.includes('@')) {
        return response.status(400).json({ error: '管理员账号使用独立用户名，请勿使用邮箱地址。' });
      }
      if (typeof password !== 'string' || password.length < 10 || password.length > 128) {
        return response.status(400).json({ error: '管理员密码长度须为 10 至 128 位。' });
      }
      if (typeof setupCode !== 'string' || !/^\d{6}$/.test(setupCode.trim())) {
        return response.status(400).json({ error: '请输入发送至 ximeditor@outlook.com 的 6 位验证码。' });
      }

      const codeRes = await supabaseRest(
        env,
        `/rest/v1/gpaway_admin_setup_codes?approver_email=eq.${encodeURIComponent(ADMIN_APPROVER_EMAIL)}&consumed=eq.false&order=issued_at.desc&limit=1`
      );
      const latest = codeRes.ok ? (await codeRes.json())?.[0] : null;
      if (!latest || latest.attempts >= 5 || Date.now() - new Date(latest.issued_at).getTime() > 10 * 60_000) {
        await recordFailedLogin(env, bfKey, bf.row);
        return response.status(400).json({ error: '验证码无效或已过期，请重新向 ximeditor@outlook.com 获取。' });
      }

      const expectedDigest = hmacSetupCode(setupCode.trim());
      if (expectedDigest !== latest.digest) {
        await supabaseRest(env, `/rest/v1/gpaway_admin_setup_codes?id=eq.${encodeURIComponent(latest.id)}`, {
          method: 'PATCH',
          body: { attempts: (latest.attempts || 0) + 1 }
        }).catch(() => {});
        await recordFailedLogin(env, bfKey, bf.row);
        return response.status(400).json({ error: '验证码不正确。' });
      }

      await supabaseRest(env, `/rest/v1/gpaway_admin_setup_codes?id=eq.${encodeURIComponent(latest.id)}`, {
        method: 'PATCH',
        body: { consumed: true }
      }).catch(() => {});

      const passwordHash = hashPassword(password);
      const createRes = await supabaseRest(env, '/rest/v1/gpaway_admins', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: {
          username: cleanUser,
          password_hash: passwordHash,
          verified_approver_email: ADMIN_APPROVER_EMAIL
        }
      });
      if (createRes.status === 409) {
        return response.status(409).json({ error: '该管理员用户名已被占用，请更换其他用户名。' });
      }
      if (!createRes.ok) throw new Error('Admin creation failed');
      const admin = (await createRes.json())?.[0];

      await clearFailedLogin(env, bfKey);
      const sessionToken = await createAdminSession(env, admin);
      setAdminSessionCookie(response, sessionToken);
      return response.status(201).json({ ok: true, admin: { username: admin.username } });
    }

    if (request.method === 'POST' && action === 'login') {
      const { username, password } = request.body || {};
      const cleanUser = typeof username === 'string' ? username.trim() : '';
      if (!cleanUser || typeof password !== 'string' || !password) {
        return response.status(400).json({ error: '请输入管理员用户名和密码。' });
      }

      const ipKey = `login-ip:${clientIp}`;
      const userKey = `login-user:${cleanUser.toLowerCase()}`;
      const [ipBf, userBf] = await Promise.all([checkBruteForce(env, ipKey), checkBruteForce(env, userKey)]);
      if (ipBf.blocked || userBf.blocked) {
        const wait = Math.max(ipBf.minutes || 0, userBf.minutes || 0);
        return response.status(429).json({ error: `登录失败次数过多，已触发安全锁定，请 ${wait} 分钟后再试。` });
      }

      const res = await supabaseRest(
        env,
        `/rest/v1/gpaway_admins?username=eq.${encodeURIComponent(cleanUser)}&limit=1`
      );
      const admin = res.ok ? (await res.json())?.[0] : null;
      if (!admin || !verifyPassword(password, admin.password_hash)) {
        await Promise.all([
          recordFailedLogin(env, ipKey, ipBf.row),
          recordFailedLogin(env, userKey, userBf.row)
        ]);
        return response.status(401).json({ error: '用户名或密码不正确。' });
      }

      await Promise.all([clearFailedLogin(env, ipKey), clearFailedLogin(env, userKey)]);
      await supabaseRest(env, `/rest/v1/gpaway_admins?id=eq.${encodeURIComponent(admin.id)}`, {
        method: 'PATCH',
        body: { last_login_at: new Date().toISOString() }
      }).catch(() => {});

      const sessionToken = await createAdminSession(env, admin);
      setAdminSessionCookie(response, sessionToken);
      return response.json({ ok: true, admin: { username: admin.username } });
    }

    if (request.method === 'POST' && action === 'logout') {
      const session = await getAdminSession(env, request);
      if (session) {
        await supabaseRest(env, `/rest/v1/gpaway_admin_sessions?token_hash=eq.${encodeURIComponent(session.tokenHash)}`, {
          method: 'DELETE'
        }).catch(() => {});
      }
      clearAdminSessionCookie(response);
      return response.json({ ok: true });
    }

    const session = await getAdminSession(env, request);
    if (!session) {
      return response.status(401).json({ error: '请先登录管理员账号。' });
    }

    if (request.method === 'GET' && action === 'me') {
      return response.json({ ok: true, admin: { username: session.username } });
    }

    if (request.method === 'GET' && action === 'dashboard') {
      const [appealsRes, exportsRes, activityRes] = await Promise.all([
        supabaseRest(env, '/rest/v1/gpaway_appeals?order=created_at.desc&limit=100'),
        supabaseRest(env, '/rest/v1/gpaway_export_requests?select=id,user_id,email,status,error_message,handled_status,handled_by,handled_at,handled_note,created_at,completed_at,expires_at&order=created_at.desc&limit=100'),
        supabaseRest(env, '/rest/v1/gpaway_major_change_activity?limit=200')
      ]);

      const appeals = appealsRes.ok ? await appealsRes.json() : [];
      const exportsList = exportsRes.ok ? await exportsRes.json() : [];
      const activities = activityRes.ok ? await activityRes.json() : [];
      const activityByUser = new Map(activities.map(a => [a.user_id, a]));

      return response.json({
        ok: true,
        admin: { username: session.username },
        appeals: appeals.map(a => {
          const act = activityByUser.get(a.user_id);
          return {
            id: a.id,
            suspensionId: a.suspension_id,
            userId: a.user_id,
            email: a.email,
            requestType: '申诉请求',
            suspensionReason: a.suspension_reason,
            suspendedAt: a.suspended_at,
            suspendedAtFormatted: formatBeijingTime(a.suspended_at),
            appealReason: a.appeal_reason,
            status: a.status,
            handledStatus: a.handled_status,
            handledBy: a.handled_by,
            handledAt: a.handled_at ? formatBeijingTime(a.handled_at) : null,
            decisionReason: a.decision_reason,
            createdAt: a.created_at,
            createdAtFormatted: formatBeijingTime(a.created_at),
            activitySummary: act
              ? {
                  previousChangeAt: act.previous_change_at ? formatBeijingTime(act.previous_change_at) : null,
                  lastChangeAt: act.last_change_at ? formatBeijingTime(act.last_change_at) : null
                }
              : null
          };
        }),
        exports: exportsList.map(e => ({
          id: e.id,
          userId: e.user_id,
          email: e.email,
          requestType: '数据导出请求',
          taskStatus: e.status,
          errorMessage: e.error_message || null,
          handledStatus: e.handled_status,
          handledBy: e.handled_by,
          handledAt: e.handled_at ? formatBeijingTime(e.handled_at) : null,
          handledNote: e.handled_note || null,
          createdAt: e.created_at,
          createdAtFormatted: formatBeijingTime(e.created_at),
          completedAtFormatted: e.completed_at ? formatBeijingTime(e.completed_at) : null,
          expiresAtFormatted: e.expires_at ? formatBeijingTime(e.expires_at) : null
        }))
      });
    }

    if (request.method === 'POST' && action === 'review-appeal') {
      const { appealId, decision, note = '' } = request.body || {};
      if (typeof appealId !== 'string' || !UUID_RE.test(appealId)) {
        return response.status(400).json({ error: '无效的申诉编号。' });
      }
      if (!['approve', 'reject'].includes(decision)) {
        return response.status(400).json({ error: '无效的审核操作。' });
      }
      const cleanNote = typeof note === 'string' ? note.trim().slice(0, 2000) : '';
      if (decision === 'reject' && !cleanNote) {
        return response.status(400).json({ error: '拒绝申诉时必须填写拒绝原因。' });
      }

      const lookup = await supabaseRest(env, `/rest/v1/gpaway_appeals?id=eq.${encodeURIComponent(appealId)}&limit=1`);
      const appeal = lookup.ok ? (await lookup.json())?.[0] : null;
      if (!appeal) return response.status(404).json({ error: '申诉记录不存在。' });

      const nowIso = new Date().toISOString();
      if (decision === 'approve') {
        const relRes = await supabaseRest(env, '/rest/v1/rpc/gpaway_release_suspension', {
          method: 'POST',
          body: { suspension_id: appeal.suspension_id, reviewed_appeal: `admin:${session.username}:${appeal.id}` }
        });
        if (!relRes.ok) throw new Error('Release suspension RPC failed');

        await supabaseRest(env, `/rest/v1/gpaway_appeals?id=eq.${encodeURIComponent(appeal.id)}`, {
          method: 'PATCH',
          body: {
            status: 'approved',
            handled_status: 'processed',
            handled_by: session.username,
            handled_at: nowIso,
            decision_reason: cleanNote || '经人工核实，申诉通过，账号已恢复。'
          }
        });

        await sendAutomatedEmail(env, {
          eventKey: `appeal_approved:${appeal.id}`,
          eventType: 'appeal_approved',
          to: appeal.email,
          variables: {
            email: appeal.email,
            appeal_id: appeal.id,
            reviewed_at: formatBeijingTime(nowIso),
            decision_note: cleanNote || '经人工核实，申诉通过，账号已恢复正常使用。',
            login_url: 'https://gpaway.cn/'
          }
        }).catch(() => {});

        await sendAutomatedEmail(env, {
          eventKey: `account_restored:${appeal.suspension_id}`,
          eventType: 'account_restored',
          to: appeal.email,
          variables: {
            email: appeal.email,
            restored_at: formatBeijingTime(nowIso),
            login_url: 'https://gpaway.cn/'
          }
        }).catch(() => {});

        return response.json({ ok: true, status: 'approved' });
      }

      await supabaseRest(env, `/rest/v1/gpaway_appeals?id=eq.${encodeURIComponent(appeal.id)}`, {
        method: 'PATCH',
        body: {
          status: 'rejected',
          handled_status: 'processed',
          handled_by: session.username,
          handled_at: nowIso,
          decision_reason: cleanNote
        }
      });

      await sendAutomatedEmail(env, {
        eventKey: `appeal_rejected:${appeal.id}`,
        eventType: 'appeal_rejected',
        to: appeal.email,
        variables: {
          email: appeal.email,
          appeal_id: appeal.id,
          reviewed_at: formatBeijingTime(nowIso),
          decision_reason: cleanNote,
          export_url: 'https://export.gpaway.cn/',
          delete_url: 'https://delete.gpaway.cn/'
        }
      }).catch(() => {});

      return response.json({ ok: true, status: 'rejected' });
    }

    if (request.method === 'POST' && action === 'handle-export') {
      const { exportId, handledStatus = 'processed', note = '' } = request.body || {};
      if (typeof exportId !== 'string' || !UUID_RE.test(exportId)) {
        return response.status(400).json({ error: '无效的导出请求编号。' });
      }
      if (!['processed', 'unprocessed'].includes(handledStatus)) {
        return response.status(400).json({ error: '无效的处理状态。' });
      }
      const cleanNote = typeof note === 'string' ? note.trim().slice(0, 1000) : '';
      const nowIso = new Date().toISOString();

      const patchRes = await supabaseRest(env, `/rest/v1/gpaway_export_requests?id=eq.${encodeURIComponent(exportId)}`, {
        method: 'PATCH',
        body: {
          handled_status: handledStatus,
          handled_by: session.username,
          handled_at: nowIso,
          handled_note: cleanNote || null
        }
      });
      if (!patchRes.ok) throw new Error('Export update failed');
      return response.json({ ok: true });
    }

    if (request.method === 'GET' && action === 'templates') {
      const dbRes = await supabaseRest(env, '/rest/v1/gpaway_email_templates?order=event_type.asc');
      const dbRows = dbRes.ok ? await dbRes.json() : [];
      const dbMap = new Map(dbRows.map(r => [r.event_type, r]));

      const templates = Object.entries(DEFAULT_TEMPLATES).map(([eventType, def]) => {
        const saved = dbMap.get(eventType);
        return {
          eventType,
          displayName: def.display_name,
          fromAddress: saved?.from_address || def.from_address,
          subject: saved?.subject || def.subject,
          htmlBody: saved?.html_body || def.html_body,
          variables: def.variables,
          customized: Boolean(saved),
          updatedBy: saved?.updated_by || null,
          updatedAt: saved?.updated_at ? formatBeijingTime(saved.updated_at) : null
        };
      });
      return response.json({ ok: true, templates });
    }

    if (request.method === 'POST' && action === 'save-template') {
      const { eventType, subject, htmlBody, fromAddress } = request.body || {};
      const def = DEFAULT_TEMPLATES[eventType];
      if (!def) return response.status(400).json({ error: '未知的邮件事件类型。' });
      if (typeof subject !== 'string' || !subject.trim() || subject.length > 300) {
        return response.status(400).json({ error: '请填写有效的邮件主题（1–300 字）。' });
      }
      if (typeof htmlBody !== 'string' || !htmlBody.trim() || htmlBody.length > 60000) {
        return response.status(400).json({ error: '请填写有效的 HTML 邮件模板内容。' });
      }
      const allowedFrom = [
        'GPAway <no-reply@gpaway.cn>',
        'GPAway 支持 <support@gpaway.cn>',
        'GPAway 隐私事务 <privacy@gpaway.cn>'
      ];
      const safeFrom = allowedFrom.includes(fromAddress) ? fromAddress : def.from_address;

      const saveRes = await supabaseRest(env, '/rest/v1/gpaway_email_templates', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates' },
        body: {
          event_type: eventType,
          display_name: def.display_name,
          from_address: safeFrom,
          subject: subject.trim(),
          html_body: htmlBody.trim(),
          variables: def.variables,
          updated_by: session.username,
          updated_at: new Date().toISOString()
        }
      });
      if (!saveRes.ok) throw new Error('Template save failed');
      return response.json({ ok: true });
    }

    return response.status(400).json({ error: '不支持的操作类型。' });
  } catch {
    return response.status(503).json({ error: '管理员服务暂不可用，请稍后重试。' });
  }
};
