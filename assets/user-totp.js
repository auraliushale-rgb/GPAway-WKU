/**
 * GPAway 用户端动态验证器（TOTP 2FA）前端交互模块
 * 1. 主站「设置」页：支持添加多个动态验证器（Okta Verify / Microsoft Authenticator / Google Authenticator 等，需先邮箱验证），
 *    支持开关登录动态验证（打开无需验证，关闭必须通过邮箱验证）以及移除验证器。
 * 2. 主站「登录」页：用户输完密码点击登录后，若已开启 2FA，则原位将登录框平滑切换为 6 位动态验证码输入框，
 *    并提供「验证器无法使用？改用邮箱验证码登录」兜底选项。
 */
(function () {
  const PROVIDERS = [
    { key: 'okta', label: 'Okta Verify' },
    { key: 'microsoft', label: 'Microsoft Authenticator' },
    { key: 'google', label: 'Google Authenticator' },
    { key: 'other', label: '其他验证器' }
  ];

  /** 发起带身份令牌的 /api/user-totp 请求。 */
  async function totpApi(method, payload, explicitToken) {
    const token = explicitToken || (await window.__gpawayGetAccessToken?.());
    if (!token) throw new Error('登录状态已失效，请重新登录。');
    const url = method === 'GET' ? '/api/user-totp?action=status' : '/api/user-totp';
    const res = await fetch(url, {
      method,
      credentials: 'include',
      headers: {
        Authorization: 'Bearer ' + token,
        ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {})
      },
      ...(method === 'POST' ? { body: JSON.stringify(payload || {}) } : {})
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || '操作失败，请稍后重试。');
    return data;
  }

  /** 将按钮切换为纯圆形转圈加载态或恢复原文。 */
  function setBtnBusy(btn, busy, label) {
    if (!btn) return;
    btn.disabled = busy;
    if (busy) {
      btn.innerHTML = '<span class="gp-totp-spinner" aria-hidden="true"></span>';
    } else if (label !== undefined) {
      btn.textContent = label;
    }
  }

  /** 启动 60 秒发送验证码按钮倒计时。 */
  function startCooldown(btn, defaultText) {
    let sec = 60;
    btn.disabled = true;
    btn.textContent = `${sec} 秒后重发`;
    const timer = setInterval(() => {
      sec -= 1;
      if (sec <= 0) {
        clearInterval(timer);
        btn.disabled = false;
        btn.textContent = defaultText;
      } else {
        btn.textContent = `${sec} 秒后重发`;
      }
    }, 1000);
    return () => clearInterval(timer);
  }

  /** 对文本执行 HTML 转义，防止 XSS。 */
  function esc(str) {
    return String(str ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');
  }

  /* ============================================================================
     一、主站登录页：原位切换为动态验证码验证框 + 邮箱验证码兜底
     ============================================================================ */

  /**
   * 在主站登录卡片内原位展示动态验证码核验界面（密码验证通过后由 cloud-account-entry.js 调用）。
   * @param {string} email 当前登录邮箱
   * @param {string} accessToken 临时会话访问令牌
   * @returns {Promise<boolean>} 验证通过返回 true，用户取消返回 false
   */
  window.__gpawayPromptTotpChallenge = function promptTotpChallenge(email, accessToken) {
    return new Promise((resolve) => {
      const authForm = document.getElementById('auth-form');
      if (!authForm) { resolve(false); return; }

      const titleEl = document.getElementById('auth-card-title');
      const subtitleEl = document.getElementById('auth-card-subtitle');
      const authTabs = document.getElementById('auth-tabs');
      const authFields = authForm.querySelector('.auth-fields');
      const authError = document.getElementById('auth-error');
      const authSubmit = document.getElementById('auth-submit');
      const providerSection = authForm.querySelector('.auth-provider-section');

      const savedTitle = titleEl ? titleEl.textContent : '账号登录';
      const savedSubtitle = subtitleEl ? subtitleEl.textContent : '';

      // 隐藏原邮箱密码表单区域
      [authTabs, authFields, authError, authSubmit, providerSection].forEach(el => {
        if (el) el.hidden = true;
      });

      // 移除可能残留的旧验证面板
      document.getElementById('gp-login-totp-panel')?.remove();

      const panel = document.createElement('div');
      panel.id = 'gp-login-totp-panel';
      panel.className = 'gp-login-totp-panel';
      panel.innerHTML = `
        <div id="gp-login-totp-mode">
          <label class="auth-field gp-totp-field">
            <span>动态验证码</span>
            <input id="gp-login-totp-input" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="请输入 6 位数字">
          </label>
          <p id="gp-login-totp-err" class="auth-error" role="alert" aria-live="polite"></p>
          <button type="button" id="gp-login-totp-submit" class="button primary auth-submit">验证并登录</button>
          <div class="gp-login-totp-links">
            <button type="button" id="gp-login-use-email" class="auth-forgot-link">验证器无法使用？改用邮箱验证码登录</button>
            <button type="button" id="gp-login-totp-cancel" class="auth-forgot-link">返回账号密码登录</button>
          </div>
        </div>

        <div id="gp-login-email-mode" hidden>
          <p class="gp-totp-hint">我们将向 <strong>${esc(email)}</strong> 发送 6 位登录验证码。</p>
          <div class="gp-totp-code-row">
            <input id="gp-login-email-input" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="请输入 6 位邮箱验证码">
            <button type="button" id="gp-login-send-email" class="button secondary gp-totp-send-btn">发送验证码</button>
          </div>
          <p id="gp-login-email-err" class="auth-error" role="alert" aria-live="polite"></p>
          <button type="button" id="gp-login-email-submit" class="button primary auth-submit">验证并登录</button>
          <div class="gp-login-totp-links">
            <button type="button" id="gp-login-back-totp" class="auth-forgot-link">返回动态验证码验证</button>
            <button type="button" id="gp-login-email-cancel" class="auth-forgot-link">返回账号密码登录</button>
          </div>
        </div>
      `;

      // 插入到 .auth-footnote-reveal 之前，保持卡片底部条款提示一致
      const footnote = authForm.querySelector('.auth-footnote-reveal');
      if (footnote) authForm.insertBefore(panel, footnote);
      else authForm.appendChild(panel);

      if (titleEl) titleEl.textContent = '动态验证';
      if (subtitleEl) subtitleEl.textContent = '请输入验证器中的 6 位动态验证码以完成登录。';

      const totpMode = panel.querySelector('#gp-login-totp-mode');
      const emailMode = panel.querySelector('#gp-login-email-mode');
      const totpInput = panel.querySelector('#gp-login-totp-input');
      const totpErr = panel.querySelector('#gp-login-totp-err');
      const totpBtn = panel.querySelector('#gp-login-totp-submit');
      const useEmailBtn = panel.querySelector('#gp-login-use-email');
      const emailInput = panel.querySelector('#gp-login-email-input');
      const sendEmailBtn = panel.querySelector('#gp-login-send-email');
      const emailErr = panel.querySelector('#gp-login-email-err');
      const emailBtn = panel.querySelector('#gp-login-email-submit');
      const backTotpBtn = panel.querySelector('#gp-login-back-totp');

      let stopTimer = null;
      let emailSentOnce = false;

      /** 清理动态验证面板并恢复原始登录卡片状态。 */
      function cleanup(result) {
        if (stopTimer) { stopTimer(); stopTimer = null; }
        panel.remove();
        [authTabs, authFields, authError, authSubmit, providerSection].forEach(el => {
          if (el) el.hidden = false;
        });
        if (titleEl) titleEl.textContent = savedTitle;
        if (subtitleEl) subtitleEl.textContent = savedSubtitle;
        if (authSubmit) {
          authSubmit.disabled = false;
          authSubmit.removeAttribute('data-login-spinner');
          authSubmit.removeAttribute('aria-busy');
        }
        resolve(result);
      }

      /** 显示动态验证模式或邮箱兜底模式的错误提示。 */
      function showModeError(el, msg) {
        el.textContent = msg || '';
        el.classList.toggle('is-visible', Boolean(msg));
      }

      /** 提交 6 位动态验证码至后端核验。 */
      async function submitTotp() {
        const code = totpInput.value.replace(/\s+/g, '');
        if (!/^\d{6}$/.test(code)) {
          showModeError(totpErr, '请输入 6 位数字动态验证码。');
          totpInput.focus();
          return;
        }
        showModeError(totpErr, '');
        setBtnBusy(totpBtn, true);
        try {
          await totpApi('POST', { action: 'verify-login', code }, accessToken);
          cleanup(true);
        } catch (err) {
          setBtnBusy(totpBtn, false, '验证并登录');
          showModeError(totpErr, err.message || '动态验证码不正确。');
          totpInput.select();
        }
      }

      /** 发送备用邮箱验证码。 */
      async function sendFallbackEmail() {
        showModeError(emailErr, '');
        setBtnBusy(sendEmailBtn, true);
        try {
          await totpApi('POST', { action: 'send-code', purpose: 'login_fallback' }, accessToken);
          emailSentOnce = true;
          stopTimer = startCooldown(sendEmailBtn, '重新发送');
          emailInput.focus();
        } catch (err) {
          setBtnBusy(sendEmailBtn, false, '发送验证码');
          showModeError(emailErr, err.message || '发送失败，请稍后重试。');
        }
      }

      /** 提交备用邮箱验证码至后端核验。 */
      async function submitEmailFallback() {
        const emailCode = emailInput.value.replace(/\s+/g, '');
        if (!/^\d{6}$/.test(emailCode)) {
          showModeError(emailErr, '请输入 6 位数字邮箱验证码。');
          emailInput.focus();
          return;
        }
        showModeError(emailErr, '');
        setBtnBusy(emailBtn, true);
        try {
          await totpApi('POST', { action: 'verify-login-email', emailCode }, accessToken);
          cleanup(true);
        } catch (err) {
          setBtnBusy(emailBtn, false, '验证并登录');
          showModeError(emailErr, err.message || '邮箱验证码不正确。');
          emailInput.select();
        }
      }

      totpBtn.addEventListener('click', submitTotp);
      totpInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); submitTotp(); }
      });

      useEmailBtn.addEventListener('click', () => {
        totpMode.hidden = true;
        emailMode.hidden = false;
        if (titleEl) titleEl.textContent = '邮箱验证码登录';
        if (subtitleEl) subtitleEl.textContent = '验证器无法使用时，可通过注册邮箱验证码完成登录。';
        if (!emailSentOnce) {
          void sendFallbackEmail();
        } else {
          emailInput.focus();
        }
      });

      backTotpBtn.addEventListener('click', () => {
        emailMode.hidden = true;
        totpMode.hidden = false;
        if (titleEl) titleEl.textContent = '动态验证';
        if (subtitleEl) subtitleEl.textContent = '请输入验证器中的 6 位动态验证码以完成登录。';
        totpInput.focus();
      });

      sendEmailBtn.addEventListener('click', sendFallbackEmail);
      emailBtn.addEventListener('click', submitEmailFallback);
      emailInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); submitEmailFallback(); }
      });

      panel.querySelector('#gp-login-totp-cancel').addEventListener('click', () => cleanup(false));
      panel.querySelector('#gp-login-email-cancel').addEventListener('click', () => cleanup(false));

      setTimeout(() => totpInput.focus(), 60);
    });
  };

  /* ============================================================================
     二、主站「设置」页：动态验证器管理卡片与绑定/关闭弹窗
     ============================================================================ */

  let totpState = { enabled: false, count: 0, authenticators: [] };

  /** 确保设置页中的「动态验证器」管理卡片与弹窗 DOM 已挂载。 */
  function ensureSettingsTotpUi() {
    const rootView = document.getElementById('settings-root-view');
    const logoutBtn = document.getElementById('lock-system');
    if (!rootView || document.getElementById('settings-totp-card')) return;

    const card = document.createElement('section');
    card.id = 'settings-totp-card';
    card.className = 'card settings-totp-card';
    card.setAttribute('aria-label', '动态验证器设置');
    card.innerHTML = `
      <div class="gp-totp-head">
        <div>
          <strong class="gp-totp-title">动态验证器（两步验证）</strong>
          <p class="gp-totp-sub">支持 Okta Verify、Microsoft Authenticator、Google Authenticator 等标准动态验证器</p>
        </div>
        <label class="gp-totp-switch" title="开启或关闭登录动态验证">
          <input type="checkbox" id="gp-totp-toggle">
          <span class="gp-totp-slider" aria-hidden="true"></span>
        </label>
      </div>
      <div class="gp-totp-status-row">
        <span id="gp-totp-status-badge" class="gp-totp-badge">正在读取状态…</span>
        <button type="button" id="gp-totp-add-btn" class="button secondary profile-mini-btn">+ 添加动态验证器</button>
      </div>
      <div id="gp-totp-list" class="gp-totp-list"></div>
    `;

    if (logoutBtn && logoutBtn.parentNode === rootView) {
      rootView.insertBefore(card, logoutBtn);
    } else {
      rootView.appendChild(card);
    }

    // 绑定与关闭弹窗
    if (!document.getElementById('gp-totp-dialog')) {
      const dlg = document.createElement('dialog');
      dlg.id = 'gp-totp-dialog';
      dlg.className = 'gp-totp-dialog';
      dlg.innerHTML = `
        <div class="gp-totp-dlg-inner">
          <header class="dialog-head">
            <div>
              <p class="kicker" id="gp-totp-dlg-kicker">账号安全</p>
              <h2 id="gp-totp-dlg-title">添加动态验证器</h2>
            </div>
            <button type="button" id="gp-totp-dlg-close" class="button secondary profile-mini-btn">关闭</button>
          </header>

          <!-- 模式 A：添加动态验证器（步骤 1 邮箱验证 -> 步骤 2 扫码确认） -->
          <div id="gp-totp-bind-view">
            <div id="gp-totp-bind-step1">
              <p class="gp-totp-hint">选择您使用的验证器应用，并先完成邮箱验证码认证。</p>
              <div class="gp-totp-providers" id="gp-totp-providers">
                ${PROVIDERS.map((p, idx) => `<button type="button" class="gp-totp-pill${idx === 0 ? ' is-active' : ''}" data-provider="${p.key}">${p.label}</button>`).join('')}
              </div>
              <label class="auth-field gp-totp-field">
                <span>验证器备注名称（选填）</span>
                <input id="gp-bind-label" type="text" maxlength="40" placeholder="例如：我的 iPhone · Okta Verify">
              </label>
              <label class="auth-field gp-totp-field">
                <span>邮箱验证码（添加前需通过邮箱验证）</span>
                <div class="gp-totp-code-row">
                  <input id="gp-bind-email-code" type="text" inputmode="numeric" maxlength="6" placeholder="请输入 6 位邮箱验证码">
                  <button type="button" id="gp-bind-send-code" class="button secondary gp-totp-send-btn">发送验证码</button>
                </div>
              </label>
              <p id="gp-bind-err1" class="auth-error" role="alert"></p>
              <button type="button" id="gp-bind-next" class="button primary auth-submit">验证邮箱并生成二维码</button>
            </div>

            <div id="gp-totp-bind-step2" hidden>
              <p class="gp-totp-hint">请使用 <strong id="gp-bind-chosen-name"></strong> 扫描下方二维码，或手动输入密钥，然后输入 6 位动态验证码完成绑定。</p>
              <div id="gp-bind-qr" class="gp-totp-qr"></div>
              <div class="gp-totp-secret-box">
                <small>手动输入密钥（Base32）</small>
                <code id="gp-bind-secret"></code>
              </div>
              <label class="auth-field gp-totp-field">
                <span>验证器 6 位动态验证码</span>
                <input id="gp-bind-totp-code" type="text" inputmode="numeric" maxlength="6" placeholder="请输入 6 位动态验证码">
              </label>
              <p id="gp-bind-err2" class="auth-error" role="alert"></p>
              <button type="button" id="gp-bind-confirm" class="button primary auth-submit">确认并完成绑定</button>
            </div>
          </div>

          <!-- 模式 B：关闭登录动态验证（必须通过邮箱验证） -->
          <div id="gp-totp-disable-view" hidden>
            <p class="gp-totp-hint">为保障账号安全，关闭登录动态验证前必须通过注册邮箱验证码认证。</p>
            <label class="auth-field gp-totp-field">
              <span>邮箱验证码</span>
              <div class="gp-totp-code-row">
                <input id="gp-disable-email-code" type="text" inputmode="numeric" maxlength="6" placeholder="请输入 6 位邮箱验证码">
                <button type="button" id="gp-disable-send-code" class="button secondary gp-totp-send-btn">发送验证码</button>
              </div>
            </label>
            <p id="gp-disable-err" class="auth-error" role="alert"></p>
            <button type="button" id="gp-disable-confirm" class="button danger-soft auth-submit">验证并关闭动态验证</button>
          </div>
        </div>
      `;
      document.body.appendChild(dlg);
      wireDialogEvents(dlg);
    }

    wireSettingsCardEvents();
  }

  /** 根据服务端状态刷新设置页「动态验证器」卡片展示。 */
  function renderTotpCard() {
    const toggle = document.getElementById('gp-totp-toggle');
    const badge = document.getElementById('gp-totp-status-badge');
    const listEl = document.getElementById('gp-totp-list');
    if (!toggle || !badge || !listEl) return;

    toggle.checked = Boolean(totpState.enabled);
    if (totpState.enabled) {
      badge.textContent = `已开启 · 已绑定 ${totpState.count} 个验证器`;
      badge.className = 'gp-totp-badge is-on';
    } else if (totpState.count > 0) {
      badge.textContent = `未开启 · 已绑定 ${totpState.count} 个验证器（打开无需验证）`;
      badge.className = 'gp-totp-badge';
    } else {
      badge.textContent = '未绑定验证器';
      badge.className = 'gp-totp-badge';
    }

    if (!totpState.authenticators.length) {
      listEl.innerHTML = '<p class="gp-totp-empty">尚未添加任何动态验证器。添加后可随时开启登录动态验证。</p>';
      return;
    }

    listEl.innerHTML = totpState.authenticators.map(item => `
      <div class="gp-totp-item">
        <div>
          <strong>${esc(item.label)}</strong>
          <span>绑定时间：${esc(item.createdAtFormatted || '')}</span>
        </div>
        <button type="button" class="button secondary profile-mini-btn" data-totp-remove="${esc(item.id)}">移除</button>
      </div>
    `).join('');
  }

  /** 从后端拉取当前用户的动态验证器配置并刷新卡片。 */
  async function refreshTotpStatus() {
    try {
      const data = await totpApi('GET');
      totpState = {
        enabled: Boolean(data.enabled),
        count: Number(data.count || 0),
        authenticators: Array.isArray(data.authenticators) ? data.authenticators : []
      };
      renderTotpCard();
    } catch {
      const badge = document.getElementById('gp-totp-status-badge');
      if (badge) badge.textContent = '无法读取状态';
    }
  }

  /** 绑定设置页卡片上的开关、添加与移除按钮事件。 */
  function wireSettingsCardEvents() {
    const toggle = document.getElementById('gp-totp-toggle');
    const addBtn = document.getElementById('gp-totp-add-btn');
    const listEl = document.getElementById('gp-totp-list');

    addBtn.addEventListener('click', () => openTotpDialog('bind'));

    toggle.addEventListener('change', async () => {
      const wantEnable = toggle.checked;
      if (wantEnable) {
        if (!totpState.count) {
          toggle.checked = false;
          window.__gpawayAnnounce?.('请先添加至少一个动态验证器后再开启此功能。');
          openTotpDialog('bind');
          return;
        }
        // 打开无需邮箱验证，直接开启
        toggle.disabled = true;
        try {
          const data = await totpApi('POST', { action: 'enable' });
          totpState = { enabled: data.enabled, count: data.count, authenticators: data.authenticators };
          renderTotpCard();
          window.__gpawayAnnounce?.('已开启登录动态验证。');
        } catch (err) {
          toggle.checked = false;
          window.__gpawayAnnounce?.(err.message || '开启失败，请稍后重试。');
        } finally {
          toggle.disabled = false;
        }
      } else {
        // 关闭必须通过邮箱认证，先保持勾选状态，弹窗认证通过后再关闭
        toggle.checked = true;
        openTotpDialog('disable');
      }
    });

    listEl.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-totp-remove]');
      if (!btn) return;
      const id = btn.getAttribute('data-totp-remove');
      if (totpState.count === 1 && totpState.enabled) {
        window.__gpawayAnnounce?.('当前已开启登录动态验证，请先通过邮箱验证关闭该功能后再移除最后一个验证器。');
        openTotpDialog('disable');
        return;
      }
      setBtnBusy(btn, true);
      try {
        const data = await totpApi('POST', { action: 'remove', id });
        totpState = { enabled: data.enabled, count: data.count, authenticators: data.authenticators };
        renderTotpCard();
        window.__gpawayAnnounce?.('已移除该动态验证器。');
      } catch (err) {
        setBtnBusy(btn, false, '移除');
        window.__gpawayAnnounce?.(err.message || '移除失败。');
      }
    });
  }

  let selectedProvider = 'okta';
  let activeStopTimer = null;

  /** 打开「添加动态验证器」或「关闭登录动态验证」弹窗。 */
  function openTotpDialog(mode) {
    const dlg = document.getElementById('gp-totp-dialog');
    if (!dlg) return;
    if (activeStopTimer) { activeStopTimer(); activeStopTimer = null; }

    const titleEl = dlg.querySelector('#gp-totp-dlg-title');
    const bindView = dlg.querySelector('#gp-totp-bind-view');
    const disableView = dlg.querySelector('#gp-totp-disable-view');

    if (mode === 'bind') {
      titleEl.textContent = '添加动态验证器';
      bindView.hidden = false;
      disableView.hidden = true;
      dlg.querySelector('#gp-totp-bind-step1').hidden = false;
      dlg.querySelector('#gp-totp-bind-step2').hidden = true;
      dlg.querySelector('#gp-bind-label').value = '';
      dlg.querySelector('#gp-bind-email-code').value = '';
      dlg.querySelector('#gp-bind-totp-code').value = '';
      dlg.querySelector('#gp-bind-err1').textContent = '';
      dlg.querySelector('#gp-bind-err1').classList.remove('is-visible');
      dlg.querySelector('#gp-bind-err2').textContent = '';
      dlg.querySelector('#gp-bind-err2').classList.remove('is-visible');
      const sendBtn = dlg.querySelector('#gp-bind-send-code');
      sendBtn.disabled = false;
      sendBtn.textContent = '发送验证码';
    } else {
      titleEl.textContent = '关闭登录动态验证';
      bindView.hidden = true;
      disableView.hidden = false;
      dlg.querySelector('#gp-disable-email-code').value = '';
      dlg.querySelector('#gp-disable-err').textContent = '';
      dlg.querySelector('#gp-disable-err').classList.remove('is-visible');
      const sendBtn = dlg.querySelector('#gp-disable-send-code');
      sendBtn.disabled = false;
      sendBtn.textContent = '发送验证码';
    }

    if (!dlg.open) dlg.showModal();
  }

  /** 绑定弹窗内的验证器选择、邮箱验证码发送、扫码确认与关闭校验事件。 */
  function wireDialogEvents(dlg) {
    dlg.querySelector('#gp-totp-dlg-close').addEventListener('click', () => dlg.close());

    dlg.querySelector('#gp-totp-providers').addEventListener('click', (e) => {
      const pill = e.target.closest('[data-provider]');
      if (!pill) return;
      selectedProvider = pill.getAttribute('data-provider');
      dlg.querySelectorAll('.gp-totp-pill').forEach(p => p.classList.toggle('is-active', p === pill));
    });

    const bindSendBtn = dlg.querySelector('#gp-bind-send-code');
    const bindNextBtn = dlg.querySelector('#gp-bind-next');
    const bindConfirmBtn = dlg.querySelector('#gp-bind-confirm');
    const bindErr1 = dlg.querySelector('#gp-bind-err1');
    const bindErr2 = dlg.querySelector('#gp-bind-err2');

    bindSendBtn.addEventListener('click', async () => {
      bindErr1.textContent = '';
      bindErr1.classList.remove('is-visible');
      setBtnBusy(bindSendBtn, true);
      try {
        await totpApi('POST', { action: 'send-code', purpose: 'bind' });
        activeStopTimer = startCooldown(bindSendBtn, '重新发送');
        window.__gpawayAnnounce?.('验证码已发送至您的注册邮箱。');
      } catch (err) {
        setBtnBusy(bindSendBtn, false, '发送验证码');
        bindErr1.textContent = err.message || '发送失败。';
        bindErr1.classList.add('is-visible');
      }
    });

    bindNextBtn.addEventListener('click', async () => {
      const emailCode = dlg.querySelector('#gp-bind-email-code').value.replace(/\s+/g, '');
      const customLabel = dlg.querySelector('#gp-bind-label').value.trim();
      if (!/^\d{6}$/.test(emailCode)) {
        bindErr1.textContent = '请输入 6 位数字邮箱验证码。';
        bindErr1.classList.add('is-visible');
        return;
      }
      bindErr1.textContent = '';
      bindErr1.classList.remove('is-visible');
      setBtnBusy(bindNextBtn, true);
      try {
        const data = await totpApi('POST', {
          action: 'init-bind',
          emailCode,
          provider: selectedProvider,
          label: customLabel
        });
        dlg.querySelector('#gp-bind-chosen-name').textContent = data.label;
        dlg.querySelector('#gp-bind-qr').innerHTML = data.qrSvg;
        dlg.querySelector('#gp-bind-secret').textContent = data.secret;
        dlg.querySelector('#gp-totp-bind-step1').hidden = true;
        dlg.querySelector('#gp-totp-bind-step2').hidden = false;
        dlg.querySelector('#gp-bind-totp-code').focus();
      } catch (err) {
        bindErr1.textContent = err.message || '邮箱验证失败。';
        bindErr1.classList.add('is-visible');
      } finally {
        setBtnBusy(bindNextBtn, false, '验证邮箱并生成二维码');
      }
    });

    bindConfirmBtn.addEventListener('click', async () => {
      const totpCode = dlg.querySelector('#gp-bind-totp-code').value.replace(/\s+/g, '');
      if (!/^\d{6}$/.test(totpCode)) {
        bindErr2.textContent = '请输入验证器显示的 6 位动态验证码。';
        bindErr2.classList.add('is-visible');
        return;
      }
      bindErr2.textContent = '';
      bindErr2.classList.remove('is-visible');
      setBtnBusy(bindConfirmBtn, true);
      try {
        const data = await totpApi('POST', { action: 'confirm-bind', totpCode });
        totpState = { enabled: data.enabled, count: data.count, authenticators: data.authenticators };
        renderTotpCard();
        dlg.close();
        window.__gpawayAnnounce?.('已成功添加动态验证器！您现在可以在设置中一键开启登录动态验证。');
      } catch (err) {
        bindErr2.textContent = err.message || '动态验证码不正确。';
        bindErr2.classList.add('is-visible');
      } finally {
        setBtnBusy(bindConfirmBtn, false, '确认并完成绑定');
      }
    });

    const disableSendBtn = dlg.querySelector('#gp-disable-send-code');
    const disableConfirmBtn = dlg.querySelector('#gp-disable-confirm');
    const disableErr = dlg.querySelector('#gp-disable-err');

    disableSendBtn.addEventListener('click', async () => {
      disableErr.textContent = '';
      disableErr.classList.remove('is-visible');
      setBtnBusy(disableSendBtn, true);
      try {
        await totpApi('POST', { action: 'send-code', purpose: 'disable' });
        activeStopTimer = startCooldown(disableSendBtn, '重新发送');
        window.__gpawayAnnounce?.('关闭验证码已发送至您的注册邮箱。');
      } catch (err) {
        setBtnBusy(disableSendBtn, false, '发送验证码');
        disableErr.textContent = err.message || '发送失败。';
        disableErr.classList.add('is-visible');
      }
    });

    disableConfirmBtn.addEventListener('click', async () => {
      const emailCode = dlg.querySelector('#gp-disable-email-code').value.replace(/\s+/g, '');
      if (!/^\d{6}$/.test(emailCode)) {
        disableErr.textContent = '请输入 6 位数字邮箱验证码。';
        disableErr.classList.add('is-visible');
        return;
      }
      disableErr.textContent = '';
      disableErr.classList.remove('is-visible');
      setBtnBusy(disableConfirmBtn, true);
      try {
        const data = await totpApi('POST', { action: 'disable', emailCode });
        totpState = { enabled: data.enabled, count: data.count, authenticators: data.authenticators };
        renderTotpCard();
        dlg.close();
        window.__gpawayAnnounce?.('已通过邮箱认证并关闭登录动态验证。');
      } catch (err) {
        disableErr.textContent = err.message || '邮箱验证码不正确。';
        disableErr.classList.add('is-visible');
      } finally {
        setBtnBusy(disableConfirmBtn, false, '验证并关闭动态验证');
      }
    });
  }

  /** 监听主站进入设置页面或登录状态变化，自动挂载并刷新动态验证器卡片。 */
  function initSettingsObserver() {
    ensureSettingsTotpUi();
    const settingsPage = document.getElementById('settings-page');
    if (settingsPage) {
      new MutationObserver(() => {
        if (!settingsPage.hidden) {
          ensureSettingsTotpUi();
          void refreshTotpStatus();
        }
      }).observe(settingsPage, { attributes: true, attributeFilter: ['hidden'] });
    }
    window.__gpawayRefreshUserTotp = refreshTotpStatus;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initSettingsObserver);
  } else {
    initSettingsObserver();
  }
})();
