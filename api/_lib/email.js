const { createHash } = require('node:crypto');
const { supabaseRest } = require('./supabase');

const FROM_NO_REPLY = 'GPAway <no-reply@gpaway.cn>';
const FROM_SUPPORT = 'GPAway 支持 <support@gpaway.cn>';
const FROM_PRIVACY = 'GPAway 隐私事务 <privacy@gpaway.cn>';

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function wrapEmailLayout(title, bodyHtml, footerNote = '此邮件由 no-reply@gpaway.cn 自动发送，请勿直接回复。') {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;background:#f9f6ef;color:#2d251e;font-family:'Times New Roman',SimSun,'Songti SC',serif">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f9f6ef">
    <tr><td align="center">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:680px">
        <tr><td style="padding:38px 28px 24px;font-size:16px;line-height:1.75">
          <img src="https://gpaway.cn/assets/gpaway-email-wordmark.png" alt="GPAway" width="180" style="display:block;width:180px;max-width:100%;height:auto;margin:0 0 32px">
          ${bodyHtml}
          <p style="margin:24px 0 0">GPAway 团队</p>
        </td></tr>
        <tr><td style="padding:20px 28px;background:#f2ecdf;color:#675546;font-size:13px;line-height:1.7">
          GPAway 是面向温州肯恩大学学生的独立学业规划平台，非学校官方系统，与温州肯恩大学及美国肯恩大学无隶属关系。<br>
          ${footerNote}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

const DEFAULT_TEMPLATES = {
  account_suspended: {
    display_name: '账号暂停通知',
    from_address: FROM_NO_REPLY,
    subject: '您的 GPAway 账号已暂停',
    variables: ['email', 'suspended_at', 'reason', 'suspended_url', 'appeal_url', 'terms_url'],
    html_body: wrapEmailLayout(
      '您的 GPAway 账号已暂停',
      `<h1 style="margin:0 0 20px;font-size:28px;font-weight:400;line-height:1.3">您的账号已暂停</h1>
      <p style="margin:0 0 14px">您好（<strong>{{email}}</strong>）：</p>
      <p style="margin:0 0 18px">我们的自动化系统检测到您在 1 个月内频繁更换了专业三次，这违反了我们的<a href="{{terms_url}}" style="color:#2d251e">服务条款</a>，所以我们已于 <strong>{{suspended_at}}</strong> 暂停了您的账号。您的原有学业数据仍安全保存。</p>
      <p style="margin:0 0 20px">您可以随时提交申诉，一位 GPAway 团队成员将审核您的申诉请求与账户活动，审核大约需要 3 天。暂停期间您仍可导出数据或删除账号。</p>
      <p style="margin:0 0 20px"><a href="{{appeal_url}}" style="display:inline-block;background:#1d1f24;color:#ffffff;padding:12px 24px;text-decoration:none;border-radius:8px">提交申诉</a></p>
      <p style="margin:0;color:#675546;font-size:14px">查看账号状态：<a href="{{suspended_url}}" style="color:#675546">{{suspended_url}}</a></p>`
    )
  },
  appeal_submitted: {
    display_name: '申诉提交通知',
    from_address: FROM_NO_REPLY,
    subject: '我们已收到您的 GPAway 账号申诉',
    variables: ['email', 'appeal_id', 'submitted_at', 'suspended_at', 'appeal_url'],
    html_body: wrapEmailLayout(
      '我们已收到您的 GPAway 账号申诉',
      `<h1 style="margin:0 0 20px;font-size:28px;font-weight:400;line-height:1.3">已收到您的申诉请求</h1>
      <p style="margin:0 0 14px">您好（<strong>{{email}}</strong>）：</p>
      <p style="margin:0 0 16px">我们已于 <strong>{{submitted_at}}</strong> 收到您的账号暂停申诉（编号：<code>{{appeal_id}}</code>）。</p>
      <p style="margin:0 0 16px">一位 GPAway 团队成员将一并审核您的申诉说明与账户活动记录，审核大约需要 3 天。审核完成后，我们会第一时间通过电子邮件通知您结果。</p>
      <p style="margin:0;color:#675546;font-size:14px">如有补充说明，请联系 support@gpaway.cn。</p>`
    )
  },
  appeal_approved: {
    display_name: '申诉通过通知',
    from_address: FROM_NO_REPLY,
    subject: '您的 GPAway 账号申诉已通过',
    variables: ['email', 'appeal_id', 'reviewed_at', 'decision_note', 'login_url'],
    html_body: wrapEmailLayout(
      '您的 GPAway 账号申诉已通过',
      `<h1 style="margin:0 0 20px;font-size:28px;font-weight:400;line-height:1.3">您的申诉已通过审核</h1>
      <p style="margin:0 0 14px">您好（<strong>{{email}}</strong>）：</p>
      <p style="margin:0 0 16px">经 GPAway 团队人工复核，您的申诉（编号：<code>{{appeal_id}}</code>）已于 <strong>{{reviewed_at}}</strong> 审核通过。</p>
      <p style="margin:0 0 18px">审核备注：{{decision_note}}</p>
      <p style="margin:0 0 20px"><a href="{{login_url}}" style="display:inline-block;background:#1d1f24;color:#ffffff;padding:12px 24px;text-decoration:none;border-radius:8px">返回 GPAway</a></p>`
    )
  },
  appeal_rejected: {
    display_name: '申诉拒绝通知',
    from_address: FROM_NO_REPLY,
    subject: '关于您的 GPAway 账号申诉审核结果',
    variables: ['email', 'appeal_id', 'reviewed_at', 'decision_reason', 'export_url', 'delete_url'],
    html_body: wrapEmailLayout(
      '关于您的 GPAway 账号申诉审核结果',
      `<h1 style="margin:0 0 20px;font-size:28px;font-weight:400;line-height:1.3">申诉审核结果通知</h1>
      <p style="margin:0 0 14px">您好（<strong>{{email}}</strong>）：</p>
      <p style="margin:0 0 16px">经 GPAway 团队人工复核，您的申诉（编号：<code>{{appeal_id}}</code>）于 <strong>{{reviewed_at}}</strong> 未获通过，账号目前维持暂停状态。</p>
      <p style="margin:0 0 18px">审核说明：{{decision_reason}}</p>
      <p style="margin:0 0 16px">在账号暂停期间，您仍可随时<a href="{{export_url}}" style="color:#2d251e">导出您的学业数据</a>或<a href="{{delete_url}}" style="color:#2d251e">永久删除您的账号</a>。如有疑问请联系 support@gpaway.cn。</p>`
    )
  },
  account_restored: {
    display_name: '账号恢复通知',
    from_address: FROM_NO_REPLY,
    subject: '您的 GPAway 账号已恢复正常使用',
    variables: ['email', 'restored_at', 'login_url'],
    html_body: wrapEmailLayout(
      '您的 GPAway 账号已恢复正常使用',
      `<h1 style="margin:0 0 20px;font-size:28px;font-weight:400;line-height:1.3">您的账号已恢复</h1>
      <p style="margin:0 0 14px">您好（<strong>{{email}}</strong>）：</p>
      <p style="margin:0 0 16px">您的 GPAway 账号已于 <strong>{{restored_at}}</strong> 解除暂停状态，您原有保存的学业数据保持完整。请合理使用专业更换功能并遵守服务条款。</p>
      <p style="margin:0 0 20px"><a href="{{login_url}}" style="display:inline-block;background:#1d1f24;color:#ffffff;padding:12px 24px;text-decoration:none;border-radius:8px">立即登录 GPAway</a></p>`
    )
  },
  export_completed: {
    display_name: '数据导出完成通知',
    from_address: FROM_NO_REPLY,
    subject: '您的 GPAway 学业数据已导出完成',
    variables: ['email', 'export_id', 'completed_at', 'expires_at', 'export_url'],
    html_body: wrapEmailLayout(
      '您的 GPAway 学业数据已导出完成',
      `<h1 style="margin:0 0 20px;font-size:28px;font-weight:400;line-height:1.3">您的数据导出已完成</h1>
      <p style="margin:0 0 14px">您好（<strong>{{email}}</strong>）：</p>
      <p style="margin:0 0 16px">您申请的学业数据导出任务（编号：<code>{{export_id}}</code>）已于 <strong>{{completed_at}}</strong> 打包完成。</p>
      <p style="margin:0 0 18px">出于安全考虑，导出文件存放在私有存储空间，请登录数据导出中心获取有时效的安全下载链接。该导出包将保留至 <strong>{{expires_at}}</strong>。</p>
      <p style="margin:0 0 20px"><a href="{{export_url}}" style="display:inline-block;background:#1d1f24;color:#ffffff;padding:12px 24px;text-decoration:none;border-radius:8px">前往下载数据</a></p>`
    )
  },
  export_failed: {
    display_name: '数据导出失败通知',
    from_address: FROM_NO_REPLY,
    subject: '您的 GPAway 学业数据导出未能完成',
    variables: ['email', 'export_id', 'failed_at', 'error_message', 'export_url'],
    html_body: wrapEmailLayout(
      '您的 GPAway 学业数据导出未能完成',
      `<h1 style="margin:0 0 20px;font-size:28px;font-weight:400;line-height:1.3">数据导出处理失败</h1>
      <p style="margin:0 0 14px">您好（<strong>{{email}}</strong>）：</p>
      <p style="margin:0 0 16px">很抱歉，您的数据导出请求（编号：<code>{{export_id}}</code>）在 <strong>{{failed_at}}</strong> 处理时出现异常：{{error_message}}</p>
      <p style="margin:0 0 20px">您可以重新提交导出请求，或联系 privacy@gpaway.cn 获取协助。</p>
      <p style="margin:0 0 20px"><a href="{{export_url}}" style="display:inline-block;background:#1d1f24;color:#ffffff;padding:12px 24px;text-decoration:none;border-radius:8px">重新发起导出</a></p>`
    )
  },
  account_deleted: {
    display_name: '账号删除完成通知',
    from_address: FROM_NO_REPLY,
    subject: '您的 GPAway 账号已永久删除',
    variables: ['email', 'deleted_at', 'google_revoke_note'],
    html_body: wrapEmailLayout(
      '您的 GPAway 账号已永久删除',
      `<h1 style="margin:0 0 20px;font-size:28px;font-weight:400;line-height:1.3">您的账号已永久删除</h1>
      <p style="margin:0 0 14px">您好（<strong>{{email}}</strong>）：</p>
      <p style="margin:0 0 16px">您的 GPAway 账号及相关云端学业数据、导出文件和个人设置已于 <strong>{{deleted_at}}</strong> 永久删除，此操作不可撤销。</p>
      <p style="margin:0 0 18px">{{google_revoke_note}}</p>
      <p style="margin:0;color:#675546;font-size:14px">如有隐私相关疑问，请联系 privacy@gpaway.cn。</p>`
    )
  },
  terms_updated: {
    display_name: '重要协议更新通知',
    from_address: FROM_NO_REPLY,
    subject: 'GPAway 服务条款与隐私权政策重要更新通知',
    variables: ['email', 'terms_version', 'effective_date', 'summary', 'terms_url', 'privacy_url'],
    html_body: wrapEmailLayout(
      'GPAway 服务条款与隐私权政策重要更新通知',
      `<h1 style="margin:0 0 20px;font-size:28px;font-weight:400;line-height:1.3">协议重要更新通知</h1>
      <p style="margin:0 0 14px">您好（<strong>{{email}}</strong>）：</p>
      <p style="margin:0 0 16px">GPAway 已更新《服务条款》及《隐私权政策》（版本：<strong>{{terms_version}}</strong>，生效日期：<strong>{{effective_date}}</strong>）。</p>
      <p style="margin:0 0 18px">更新要点：{{summary}}</p>
      <p style="margin:0 0 20px"><a href="{{terms_url}}" style="display:inline-block;background:#1d1f24;color:#ffffff;padding:12px 24px;text-decoration:none;border-radius:8px;margin-right:10px">查看服务条款</a> <a href="{{privacy_url}}" style="display:inline-block;border:1px solid #1d1f24;color:#1d1f24;padding:11px 22px;text-decoration:none;border-radius:8px">查看隐私权政策</a></p>`
    )
  }
};

function renderTemplateString(template, variables = {}) {
  return String(template || '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) => {
    if (!Object.hasOwn(variables, key)) return '';
    return escapeHtml(variables[key]);
  });
}

async function resolveTemplate(env, eventType) {
  const fallback = DEFAULT_TEMPLATES[eventType];
  if (!fallback) throw new Error('Unknown email event type: ' + eventType);
  if (!env) return fallback;
  try {
    const res = await supabaseRest(
      env,
      `/rest/v1/gpaway_email_templates?event_type=eq.${encodeURIComponent(eventType)}&limit=1`
    );
    if (res.ok) {
      const rows = await res.json();
      if (Array.isArray(rows) && rows[0]) {
        return {
          ...fallback,
          from_address: rows[0].from_address || fallback.from_address,
          subject: rows[0].subject || fallback.subject,
          html_body: rows[0].html_body || fallback.html_body
        };
      }
    }
  } catch {
    // Fall back to built-in template
  }
  return fallback;
}

async function sendAutomatedEmail(env, { eventKey, eventType, to, variables = {}, replyTo }) {
  const mailKey = process.env.GPAWAY_RESEND_API_KEY;
  if (!mailKey || !to) return { sent: false, skipped: false, error: 'Missing email configuration' };

  const recipientHash = createHash('sha256').update(String(to).trim().toLowerCase()).digest('hex');

  if (env && eventKey) {
    try {
      const claim = await supabaseRest(env, '/rest/v1/gpaway_email_events', {
        method: 'POST',
        headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
        body: {
          event_key: eventKey,
          event_type: eventType,
          recipient_hash: recipientHash,
          status: 'sending'
        }
      });
      if (claim.ok) {
        const inserted = await claim.json();
        if (!Array.isArray(inserted) || inserted.length === 0) {
          return { sent: false, skipped: true };
        }
      }
    } catch {
      // Proceed with Resend Idempotency-Key
    }
  }

  const tpl = await resolveTemplate(env, eventType);
  const subject = renderTemplateString(tpl.subject, variables);
  const html = renderTemplateString(tpl.html_body, variables);

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + mailKey,
      'Content-Type': 'application/json',
      ...(eventKey ? { 'Idempotency-Key': eventKey.slice(0, 250) } : {})
    },
    body: JSON.stringify({
      from: tpl.from_address || FROM_NO_REPLY,
      to: [to],
      ...(replyTo ? { reply_to: replyTo } : {}),
      subject,
      html
    }),
    signal: AbortSignal.timeout(10000)
  });

  if (!res.ok) {
    if (env && eventKey) {
      await supabaseRest(env, `/rest/v1/gpaway_email_events?event_key=eq.${encodeURIComponent(eventKey)}`, {
        method: 'DELETE'
      }).catch(() => {});
    }
    return { sent: false, skipped: false, status: res.status };
  }

  const data = await res.json().catch(() => ({}));
  if (env && eventKey) {
    await supabaseRest(env, `/rest/v1/gpaway_email_events?event_key=eq.${encodeURIComponent(eventKey)}`, {
      method: 'PATCH',
      body: { status: 'sent', resend_id: data.id || null }
    }).catch(() => {});
  }
  return { sent: true, skipped: false, id: data.id || null };
}

async function sendRawTransactionalEmail({ to, from = FROM_NO_REPLY, replyTo, subject, html, text }) {
  const mailKey = process.env.GPAWAY_RESEND_API_KEY;
  if (!mailKey) throw new Error('Missing GPAWAY_RESEND_API_KEY');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + mailKey,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from,
      to: [to],
      ...(replyTo ? { reply_to: replyTo } : {}),
      subject,
      ...(html ? { html } : {}),
      ...(text ? { text } : {})
    }),
    signal: AbortSignal.timeout(10000)
  });
  if (!res.ok) throw new Error('Email rejected by Resend');
  return res.json().catch(() => ({}));
}

module.exports = {
  FROM_NO_REPLY,
  FROM_SUPPORT,
  FROM_PRIVACY,
  DEFAULT_TEMPLATES,
  wrapEmailLayout,
  renderTemplateString,
  sendAutomatedEmail,
  sendRawTransactionalEmail
};
