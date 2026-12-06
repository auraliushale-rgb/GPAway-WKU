/* GPAway 子域名独立登录组件（严格沿用主站 Liquid Glass 登录卡片，仅允许登录、不允许注册） */
(function () {
  function isGpawayDomain() {
    return location.hostname === 'gpaway.cn' || location.hostname.endsWith('.gpaway.cn');
  }

  function setSharedAccessCookie(token, expiresIn = 3600) {
    const domainAttr = isGpawayDomain() ? '; Domain=.gpaway.cn' : '';
    const secureAttr = location.protocol === 'https:' ? '; Secure' : '';
    const ttl = Math.max(60, Math.min(60 * 60 * 24 * 7, Number(expiresIn) || 3600));
    document.cookie = `gpaway_at=${encodeURIComponent(token)}; Path=/${domainAttr}${secureAttr}; SameSite=Lax; Max-Age=${ttl}`;
  }

  window.GPAwaySubpageLogin = {
    mount(containerId, { subtitle, onSuccess }) {
      const host = document.getElementById(containerId);
      if (!host) return;
      host.innerHTML = `
        <section class="auth-page" style="min-height:100vh;" aria-labelledby="sub-login-heading">
          <header class="auth-topbar">
            <div class="auth-topbar-brand">
              <a href="https://gpaway.cn/" aria-label="返回 GPAway 首页">
                <img src="/assets/gpaway-logo.svg" alt="GPAway" class="auth-topbar-logo">
              </a>
            </div>
          </header>
          <div class="auth-stage">
            <div class="auth-editorial">
              <div class="auth-intro">
                <h1 id="sub-login-heading">GPAway</h1>
                <p class="auth-subheadline">${subtitle}</p>
              </div>
            </div>
            <form id="sub-login-form" class="auth-card" novalidate autocomplete="off" style="max-width:430px;width:100%;">
              <div class="auth-card-head">
                <img class="mobile-auth-logo" src="/assets/gpaway-logo.svg" alt="GPAway">
                <h2>账号登录</h2>
                <p>请登录您的已有 GPAway 账号以继续（本页面不支持新用户注册）。</p>
              </div>
              <div class="auth-fields">
                <label class="auth-field">
                  <span>电子邮件地址</span>
                  <input id="sub-login-email" type="email" inputmode="email" autocapitalize="none" autocorrect="off" placeholder="请输入电子邮件地址" autocomplete="username" required>
                </label>
                <label class="auth-field" style="margin-top:12px;">
                  <span>密码</span>
                  <input id="sub-login-password" type="password" autocomplete="current-password" placeholder="请输入密码" required>
                </label>
              </div>
              <p id="sub-login-error" class="auth-error" role="alert" aria-live="polite"></p>
              <button type="submit" id="sub-login-submit" class="button primary auth-submit" style="margin-top:16px;">登录</button>
              <section class="auth-provider-section" aria-label="其他登录方式">
                <p class="auth-provider-heading">其他登录方式</p>
                <div class="auth-provider-options">
                  <a class="auth-provider-button" href="https://gpaway.cn/" style="text-decoration:none;justify-content:center;">
                    <img src="/assets/google-sign-in.png" width="20" height="20" alt="">
                    <span class="auth-provider-label"><span>前往主站使用</span> <span lang="en">Google</span> <span>登录</span></span>
                  </a>
                </div>
              </section>
              <div class="auth-footnote-reveal">
                <p class="auth-footnote">继续即表示您同意 GPAway 的<a class="auth-terms-link" href="https://terms.gpaway.cn/#terms">《服务条款》</a>和<a class="auth-terms-link" href="https://terms.gpaway.cn/#privacy">《隐私权政策》</a>。</p>
              </div>
            </form>
          </div>
        </section>`;

      const form = document.getElementById('sub-login-form');
      const emailEl = document.getElementById('sub-login-email');
      const passEl = document.getElementById('sub-login-password');
      const errEl = document.getElementById('sub-login-error');
      const btn = document.getElementById('sub-login-submit');

      function showErr(msg) {
        errEl.textContent = msg;
        errEl.classList.toggle('is-visible', Boolean(msg));
      }

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (btn.disabled) return;
        const email = emailEl.value.trim();
        const password = passEl.value;
        if (!email || !password) {
          showErr('请输入有效的电子邮件地址和密码。');
          return;
        }
        showErr('');
        btn.disabled = true;
        btn.innerHTML = '<span class="gp-spinner" aria-hidden="true"></span><span>正在登录…</span>';
        try {
          const cfgRes = await fetch('/api/cloud-config');
          if (!cfgRes.ok) throw new Error('登录配置暂不可用，请稍后重试。');
          const cfg = await cfgRes.json();
          const authRes = await fetch(new URL('/auth/v1/token?grant_type=password', cfg.url), {
            method: 'POST',
            headers: { apikey: cfg.key, 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
          });
          const data = await authRes.json().catch(() => ({}));
          if (!authRes.ok || !data?.access_token) {
            throw new Error('电子邮件或密码不正确，请检查后重试。');
          }
          setSharedAccessCookie(data.access_token, data.expires_in);
          host.hidden = true;
          if (typeof onSuccess === 'function') await onSuccess();
          else location.reload();
        } catch (err) {
          showErr(err.message || '登录失败，请重试。');
          btn.disabled = false;
          btn.textContent = '登录';
        }
      });
    }
  };
})();
