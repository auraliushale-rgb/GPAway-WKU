const fs = require('node:fs');
const path = require('node:path');

const indexPath = path.join(__dirname, '..', 'index.html');
let html = fs.readFileSync(indexPath, 'utf8');

if (!html.includes('compliance-overrides.css')) {
  html = html.replace(
    '<link rel="stylesheet" href="./assets/account-support.css">',
    '<link rel="stylesheet" href="./assets/account-support.css">\n  <link rel="stylesheet" href="./assets/compliance-overrides.css?v=20261206-compliance">'
  );
}

if (!html.includes('id="auth-boot-overlay"')) {
  html = html.replace(
    '<section id="auth-page" class="auth-page" aria-labelledby="auth-heading" hidden>',
    `<div id="auth-boot-overlay" class="auth-boot-overlay" role="status" aria-live="polite" hidden>
    <div class="auth-boot-card">
      <img src="./assets/gpaway-logo.svg" alt="GPAway" class="auth-boot-logo">
      <span class="auth-boot-spinner" aria-hidden="true"></span>
      <p id="auth-boot-label" class="auth-boot-label">正在恢复登录状态…</p>
    </div>
  </div>

  <section id="auth-page" class="auth-page" aria-labelledby="auth-heading" hidden>`
  );
}

if (!html.includes('auth-independent-notice')) {
  html = html.replace(
    '<p class="auth-subheadline">个人四年学业管理系统</p>',
    '<p class="auth-subheadline">个人四年学业管理系统</p>\n          <p class="auth-independent-notice">GPAway 是面向温州肯恩大学学生的独立学业规划平台，非学校官方系统。</p>'
  );
}

html = html.replaceAll(
  '<a id="m-open-terms" class="auth-terms-link" href="https://terms.gpaway.cn/terms.html">《用户服务协议与免责声明》</a>',
  '<a id="m-open-terms" class="auth-terms-link" href="https://terms.gpaway.cn/#terms">《服务条款》</a>和<a class="auth-terms-link" href="https://terms.gpaway.cn/#privacy">《隐私权政策》</a>'
);
html = html.replaceAll(
  '<a class="auth-terms-link" href="https://terms.gpaway.cn/terms.html">《用户服务协议与免责声明》</a>',
  '<a class="auth-terms-link" href="https://terms.gpaway.cn/#terms">《服务条款》</a>和<a class="auth-terms-link" href="https://terms.gpaway.cn/#privacy">《隐私权政策》</a>'
);

if (!html.includes('id="agreement-modal-check"')) {
  const startMarker = '<dialog id="agreement-dialog" aria-labelledby="agreement-title">';
  const endMarker = '</dialog>';
  const startIdx = html.indexOf(startMarker);
  const endIdx = startIdx >= 0 ? html.indexOf(endMarker, startIdx) : -1;
  if (startIdx >= 0 && endIdx > startIdx) {
    const newDialog = `<dialog id="agreement-dialog" aria-labelledby="agreement-title">
    <form id="agreement-form" novalidate>
      <header class="dialog-head">
        <div><p class="kicker">协议版本 v2.0 · 生效日期 2026年12月6日</p><h2 id="agreement-title">服务条款与隐私权政策</h2></div>
      </header>
      <div class="dialog-body agreement-body">
        <p class="agreement-meta"><strong>请完整阅读以下《服务条款》与《隐私权政策》</strong> · <a href="https://terms.gpaway.cn/#terms" target="_blank" rel="noopener noreferrer">独立协议中心查看</a></p>
        <p>GPAway 是面向温州肯恩大学学生的独立学业规划平台，非学校官方系统，与温州肯恩大学及美国肯恩大学无隶属或官方授权关系。注册或首次登录前须完成 15 秒阅读并主动勾选同意。</p>
        <h3 class="agreement-doc-heading">第一部分：GPAway 服务条款（v2.0）</h3>
        <ol class="agreement-list">
          <li><strong>服务范围与非官方声明。</strong>GPAway 为温州肯恩大学学生提供美方/中方课程管理、GPA 与学分测算、培养计划对照、云端同步与数据导出辅助。平台结果仅供个人参考，不构成官方成绩单、选课批准或毕业认定，也不会写入学校教务系统。GPAway 当前尚未推出 AI 对话、AI 训练或付费订阅功能。</li>
          <li><strong>账号使用规范。</strong>请使用本人合法控制的电子邮箱或 Google 账号登录，妥善保管登录凭证与验证码。账号仅限个人非商业学业规划用途，禁止出售、共享账号、批量抓取、绕过安全限制或干扰平台正常秩序。</li>
          <li><strong>专业更换限制与自动化检测。</strong>每次更换专业均需通过邮箱验证码确认并由服务端原子校验。同一账号在滚动 30 天（1 个月）内第 3 次提交经验证的更换专业请求时，自动化风控系统将立即暂停该账号，本次更换不生效，原有注册课程与成绩保持保留。</li>
          <li><strong>账号暂停与数据安全。</strong>账号暂停期间将跳转至 <code>suspended.gpaway.cn</code>，原有云端学业数据安全保存，系统将立即发送邮件通知。暂停期间仍可查看协议、提交申诉、导出数据或删除账号。</li>
          <li><strong>申诉、数据导出与账号删除。</strong>您可通过 <code>appeal.gpaway.cn</code> 提交申诉（约 3 天人工审核并邮件通知），通过 <code>export.gpaway.cn</code> 导出私有存储数据包，或通过 <code>delete.gpaway.cn</code> 经邮箱验证及二次确认后永久删除账号。</li>
          <li><strong>责任限制与联系。</strong>平台按现有状态提供并尽合理努力维护，本条款不限制您依法享有的法定权利。支持：support@gpaway.cn；隐私：privacy@gpaway.cn。</li>
        </ol>
        <hr class="agreement-divider">
        <h3 class="agreement-doc-heading">第二部分：GPAway 隐私权政策（v2.0）</h3>
        <ol class="agreement-list">
          <li><strong>个人信息收集。</strong>我们仅收集电子邮箱、系统用户 ID、协议确认版本及时间、登录会话与风控记录以及您主动填写的可选设置，不索取学校教务密码或 Cookie。</li>
          <li><strong>Google 登录数据。</strong>使用 Google 登录时仅申请 <code>openid</code> 与 <code>email</code> 权限，仅获取身份标识与邮箱地址，不请求姓名和头像，绝不用于广告、出售或未披露用途。不长期存储 Google 令牌；删除账号时优先调用 Google 官方撤销接口，无法自动撤销时提供 Google 第三方应用管理入口供手动移除。</li>
          <li><strong>课程及成绩数据。</strong>仅用于个人 GPA 测算、云端同步与本人导出。管理员后台权限隔离，默认无权查看用户完整学业数据。当前未启用 AI 对话或 AI 训练功能。</li>
          <li><strong>存储位置与第三方服务商。</strong>数据库、认证与私有导出存储位于 Supabase（<code>ap-northeast-1</code>）；网站托管于 Vercel；事务邮件由 Resend 投递；Google 仅用于您主动选择的 Google 登录。</li>
          <li><strong>保存期限、安全措施与用户权利。</strong>导出文件私有保留 7 天（下载链接 15 分钟有效）；删除账号后立即永久清除账号及数据。全站 HTTPS、数据库 RLS、敏感操作邮箱验证、管理员独立 scrypt 认证。隐私联系：privacy@gpaway.cn。</li>
        </ol>
      </div>
      <div class="agreement-modal-consent-row" id="agreement-modal-consent-row">
        <label class="agreement-modal-check-label">
          <input type="checkbox" id="agreement-modal-check" disabled>
          <span>我已完整阅读并主动同意《GPAway 服务条款（v2.0）》和《GPAway 隐私权政策（v2.0）》</span>
        </label>
      </div>
      <div class="dialog-actions" id="agreement-register-actions">
        <button type="button" class="button secondary" data-close>暂不同意</button>
        <button type="submit" id="agreement-confirm-btn" class="button primary" disabled>请先阅读协议（剩余 15 秒）</button>
      </div>
      <div class="dialog-actions" id="agreement-review-actions" hidden>
        <button type="button" id="agreement-object-delete" class="button danger-soft">对此协议有异议并删除账号</button>
        <button type="button" class="button primary" data-close>关闭</button>
      </div>
    </form>
  </dialog>`;
    html = html.slice(0, startIdx) + newDialog + html.slice(endIdx + endMarker.length);
  }
}

html = html.replace(
  `<script>
  if (!window.__gpawayActiveAccount) {
    document.getElementById('auth-page').hidden = false;
  }
  </script>`,
  `<script>
  (function () {
    var hasOAuth = /[?&]state=gpaway-google-|access_token=/.test(location.search + location.hash);
    var hasSbSession = false;
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && /^sb-.*-auth-token$/.test(k) && localStorage.getItem(k)) { hasSbSession = true; break; }
      }
    } catch (e) {}
    if (hasOAuth || hasSbSession) {
      var overlay = document.getElementById('auth-boot-overlay');
      if (overlay) overlay.hidden = false;
      var label = document.getElementById('auth-boot-label');
      if (label && hasOAuth) label.textContent = '正在完成第三方登录验证…';
    } else if (!window.__gpawayActiveAccount) {
      document.getElementById('auth-page').hidden = false;
    }
  })();
  </script>`
);

if (!html.includes('compliance-auth-patch.js')) {
  html = html.replace(
    '<script src="./assets/cloud-account.js?v=20261205-major-code" defer></script>',
    '<script src="./assets/compliance-auth-patch.js?v=20261206-compliance" defer></script>\n  <script src="./assets/cloud-account.js?v=20261206-compliance" defer></script>'
  );
}

fs.writeFileSync(indexPath, html, 'utf8');
console.log('Patched index.html successfully.');
