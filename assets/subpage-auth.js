/* GPAway 独立子域名统一登录组件（100% 复刻主站 gpaway.cn 的 Liquid Glass 双栏登录、手绘花枝动效与两步展开交互；仅允许登录、禁止注册） */
(function () {
  let cachedConfig = null;
  let stopSketch = null;

  async function getCloudConfig() {
    if (cachedConfig) return cachedConfig;
    const res = await fetch('/api/cloud-config', { credentials: 'include' });
    if (!res.ok) throw new Error('无法读取登录服务配置');
    const data = await res.json();
    if (!data?.url || !data?.key) throw new Error('登录服务暂未配置完成');
    cachedConfig = data;
    return data;
  }

  function setSessionCookie(accessToken) {
    const secure = location.protocol === 'https:' ? '; Secure' : '';
    const domain = (location.hostname === 'gpaway.cn' || location.hostname.endsWith('.gpaway.cn'))
      ? '; Domain=.gpaway.cn'
      : '';
    document.cookie = `gpaway_at=${encodeURIComponent(accessToken)}; Path=/${domain}${secure}; SameSite=Lax; Max-Age=2592000`;
  }

  function mount(containerId, { title, subtitle = '温州肯恩大学个人学业系统', onSuccess }) {
    const host = document.getElementById(containerId);
    if (!host) return;
    if (stopSketch) { stopSketch(); stopSketch = null; }

    const headingText = title || subtitle;
    const subText = title ? subtitle : '温州肯恩大学个人学业系统';

    host.hidden = false;
    host.innerHTML = `
      <section class="auth-page" aria-labelledby="sub-auth-heading">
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
              <h1 id="sub-auth-heading">${headingText}</h1>
              <p class="auth-subheadline">${subText}</p>
            </div>
            <div class="auth-scenes" aria-hidden="true">
              <figure class="auth-scene auth-scene-sketch is-active" id="auth-scene-sketch">
                <div class="sketch-canvas-wrap">
                  <canvas id="auth-sketch-canvas" class="sketch-canvas" width="936" height="420"></canvas>
                </div>
              </figure>
            </div>
          </div>

          <form id="sub-login-form" class="auth-card" novalidate autocomplete="off">
            <div class="auth-card-head">
              <img class="mobile-auth-logo" src="/assets/gpaway-logo.svg" alt="GPAway">
              <h2 id="sub-auth-title">账号登录</h2>
              <p id="sub-auth-subtitle">请输入电子邮件地址以继续。</p>
            </div>

            <div class="auth-fields">
              <div class="auth-reveal" style="margin-top:0">
                <div class="auth-reveal-inner">
                  <label class="auth-field">
                    <span>电子邮件地址</span>
                    <div class="auth-input-wrap">
                      <input id="sub-login-email" type="email" inputmode="email" autocapitalize="none" autocorrect="off" placeholder="请输入电子邮件地址" autocomplete="username" required>
                      <button type="button" id="sub-step-next" class="auth-step-next" aria-label="继续" title="继续">→</button>
                    </div>
                  </label>
                </div>
              </div>

              <div id="sub-pass-reveal" class="auth-reveal is-collapsed" inert>
                <div class="auth-reveal-inner">
                  <label class="auth-field">
                    <span>密码</span>
                    <div class="auth-pass-wrap">
                      <input id="sub-login-password" type="password" lang="en" inputmode="latin" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="请输入密码" autocomplete="current-password" maxlength="64">
                      <button type="button" id="sub-toggle-pass" class="auth-eye" aria-label="显示或隐藏密码">显示</button>
                    </div>
                  </label>
                </div>
              </div>
            </div>

            <p id="sub-login-error" class="auth-error" role="alert" aria-live="polite"></p>
            <button type="submit" id="sub-login-submit" class="button primary auth-submit">继续</button>

            <section class="auth-provider-section" aria-labelledby="sub-provider-heading">
              <p id="sub-provider-heading" class="auth-provider-heading">其他登录方式</p>
              <div class="auth-provider-options">
                <button class="auth-provider-button" type="button" id="sub-google-login">
                  <img src="/assets/google-sign-in.png" width="20" height="20" alt="">
                  <span class="auth-provider-label"><span>使用</span> <span lang="en">Google</span> <span>继续</span></span>
                </button>
                <button class="auth-provider-button" type="button" id="sub-ms-login">
                  <span class="auth-microsoft-mark" aria-hidden="true"></span>
                  <span class="auth-provider-label"><span>使用</span> <span lang="en">Microsoft</span> <span>继续</span></span>
                </button>
                <button class="auth-provider-button" type="button" id="sub-apple-login">
                  <img src="/assets/apple-sign-in.png" width="20" height="20" alt="">
                  <span class="auth-provider-label"><span>使用</span> <span lang="en">Apple</span> <span>继续</span></span>
                </button>
              </div>
            </section>

            <div class="auth-footnote-reveal">
              <p class="auth-footnote">继续即表示您同意 GPAway 的<a class="auth-terms-link" href="https://terms.gpaway.cn/#terms" target="_blank" rel="noopener noreferrer">《服务条款》</a>和<a class="auth-terms-link" href="https://terms.gpaway.cn/#privacy" target="_blank" rel="noopener noreferrer">《隐私权政策》</a>。</p>
            </div>
          </form>
        </div>

        <p class="auth-bottom-disclaimer">GPAway 是面向温州肯恩大学学生的独立学业规划平台，非学校官方系统。</p>
      </section>
    `;

    const authPageEl = host.querySelector('.auth-page');
    if (window.GPAwayAuthSketch) {
      stopSketch = window.GPAwayAuthSketch.start(authPageEl);
    }

    const form = host.querySelector('#sub-login-form');
    const emailInput = host.querySelector('#sub-login-email');
    const stepNextBtn = host.querySelector('#sub-step-next');
    const passReveal = host.querySelector('#sub-pass-reveal');
    const passInput = host.querySelector('#sub-login-password');
    const togglePassBtn = host.querySelector('#sub-toggle-pass');
    const submitBtn = host.querySelector('#sub-login-submit');
    const errEl = host.querySelector('#sub-login-error');
    const subtitleEl = host.querySelector('#sub-auth-subtitle');
    let passwordStepOpen = false;

    function showErr(msg) {
      errEl.textContent = msg || '';
      errEl.classList.toggle('is-visible', Boolean(msg));
    }

    function setBtnLoading(btn, loading, text) {
      btn.disabled = loading;
      btn.innerHTML = loading
        ? `<span class="gp-spinner" aria-hidden="true"></span><span>${text}</span>`
        : text;
    }

    function revealPasswordStep() {
      const email = emailInput.value.trim();
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showErr('请输入有效的电子邮件地址。');
        emailInput.focus();
        return false;
      }
      showErr('');
      if (!passwordStepOpen) {
        passwordStepOpen = true;
        passReveal.classList.remove('is-collapsed');
        passReveal.removeAttribute('inert');
        subtitleEl.textContent = '请输入账号密码以完成登录。';
        submitBtn.textContent = '登录';
        stepNextBtn.hidden = true;
        setTimeout(() => passInput.focus(), 140);
      }
      return true;
    }

    stepNextBtn.addEventListener('click', revealPasswordStep);

    togglePassBtn.addEventListener('click', () => {
      const showing = passInput.type === 'text';
      passInput.type = showing ? 'password' : 'text';
      togglePassBtn.textContent = showing ? '显示' : '隐藏';
    });

    host.querySelector('#sub-ms-login').addEventListener('click', () => {
      showErr('Microsoft 登录暂不可用，请使用邮箱密码或 Google 账号登录。');
    });

    host.querySelector('#sub-apple-login').addEventListener('click', () => {
      showErr('Apple 登录暂不可用，请使用邮箱密码或 Google 账号登录。');
    });

    host.querySelector('#sub-google-login').addEventListener('click', async () => {
      const btn = host.querySelector('#sub-google-login');
      showErr('');
      setBtnLoading(btn, true, '正在跳转 Google…');
      try {
        const cfg = await getCloudConfig();
        const redirectTo = encodeURIComponent(location.origin + location.pathname);
        location.href = `${cfg.url.replace(/\/$/, '')}/auth/v1/authorize?provider=google&redirect_to=${redirectTo}`;
      } catch {
        location.href = 'https://gpaway.cn/';
      }
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!passwordStepOpen) {
        revealPasswordStep();
        return;
      }
      const email = emailInput.value.trim();
      const password = passInput.value;
      if (!email || !password) {
        showErr('请输入邮箱和密码。');
        return;
      }
      showErr('');
      setBtnLoading(submitBtn, true, '正在登录…');
      try {
        const cfg = await getCloudConfig();
        const res = await fetch(`${cfg.url.replace(/\/$/, '')}/auth/v1/token?grant_type=password`, {
          method: 'POST',
          headers: {
            apikey: cfg.key,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ email, password })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.access_token) {
          throw new Error(data?.error_description || data?.msg || '邮箱或密码不正确，请重试。');
        }
        setSessionCookie(data.access_token);
        if (stopSketch) { stopSketch(); stopSketch = null; }
        host.hidden = true;
        host.innerHTML = '';
        if (typeof onSuccess === 'function') onSuccess();
      } catch (err) {
        showErr(err?.message || '登录失败，请稍后重试。');
        setBtnLoading(submitBtn, false, '登录');
      }
    });
  }

  window.GPAwaySubpageLogin = { mount };
})();
