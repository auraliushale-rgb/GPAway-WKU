/* GPAway Compliance & Auth UX Patch (loads right after liquid-glass-auth.js) */
(function () {
  const authPage = document.getElementById('auth-page');
  const authBootOverlay = document.getElementById('auth-boot-overlay');
  const authBootLabel = document.getElementById('auth-boot-label');
  const authError = document.getElementById('auth-error');
  const authForm = document.getElementById('auth-form');
  const submitBtn = document.getElementById('auth-submit');

  // 1. Suspension redirect (path-based under gpaway.cn)
  window.__gpawayShowSuspension = () => {
    location.assign('/account/suspended');
  };

  // 2. Auth boot overlay & error helpers
  window.__gpawaySetAuthBootLoading = (visible, label = '正在核验登录状态…') => {
    if (authBootLabel && label) authBootLabel.textContent = label;
    if (authBootOverlay) authBootOverlay.hidden = !visible;
  };
  window.__gpawayRevealAuthPage = () => {
    if (authBootOverlay) authBootOverlay.hidden = true;
    if (authPage && !window.__gpawayActiveAccount) authPage.hidden = false;
  };
  window.__gpawayShowAuthError = (msg) => {
    if (!msg) return;
    if (authError) {
      authError.textContent = msg;
      authError.classList.add('is-visible');
    }
    window.__gpawayAnnounce?.(msg);
  };

  // 3. Hide "修改邮箱" in Settings for third-party OAuth users (Google, etc.)
  window.__gpawaySyncThirdPartyEmailUI = (isThirdParty) => {
    window.__gpawayIsThirdPartyUser = Boolean(isThirdParty);
    const editBtn = document.getElementById('profile-edit-email-btn');
    const editForm = document.getElementById('profile-email-form');
    if (editBtn) editBtn.hidden = Boolean(isThirdParty);
    if (editForm && isThirdParty) {
      editForm.hidden = true;
      editForm.classList.remove('is-open');
    }
  };

  // 4. Resume login page animation when returning from background tab
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && authPage && !authPage.hidden && !window.__gpawayActiveAccount) {
      const sketchScene = document.getElementById('auth-scene-sketch');
      const previewScene = document.getElementById('auth-scene-preview');
      if (sketchScene && !sketchScene.classList.contains('is-active') && (!previewScene || !previewScene.classList.contains('is-active'))) {
        sketchScene.classList.add('is-active');
      }
      window.dispatchEvent(new Event('resize'));
    }
  });

  // 4b. Always keep the bottom terms/privacy footnote visible and interactive on both login & register tabs
  const footnoteReveal = document.querySelector('.auth-footnote-reveal');
  if (footnoteReveal) {
    const keepFootnoteInteractive = () => {
      if (footnoteReveal.classList.contains('is-collapsed')) footnoteReveal.classList.remove('is-collapsed');
      if (footnoteReveal.hasAttribute('inert')) footnoteReveal.removeAttribute('inert');
    };
    keepFootnoteInteractive();
    new MutationObserver(keepFootnoteInteractive).observe(footnoteReveal, {
      attributes: true,
      attributeFilter: ['class', 'inert']
    });
  }

  // 4c. Clean URL path routing for main GPAway app views (/courses/*, /settings/*)
  const appShell = document.getElementById('app-shell');
  if (appShell) {
    let syncingFromPath = false;
    const isOAuthUrl = () => /[?&](code|state|error)=|access_token=/.test(location.search + location.hash);

    function setAppPath(path, push = true) {
      if (syncingFromPath || isOAuthUrl()) return;
      if (location.pathname === path && !location.search) return;
      try {
        if (push) history.pushState(null, '', path);
        else history.replaceState(null, '', path);
      } catch {}
    }

    function applyPathToApp() {
      if (appShell.hidden || isOAuthUrl()) return;
      const p = (location.pathname || '/').replace(/\/+$/, '') || '/';
      syncingFromPath = true;
      try {
        if (p === '/courses' || p === '/courses/us' || p === '/courses/us/registered') {
          document.querySelector('[data-usview="registered"]')?.click();
        } else if (p === '/courses/us/planned') {
          document.querySelector('[data-usview="planned"]')?.click();
        } else if (p === '/courses/us/minor') {
          document.querySelector('[data-usview="minor"]')?.click();
        } else if (p === '/courses/china') {
          document.querySelector('[data-system="China"]')?.click();
        } else if (p === '/settings') {
          document.querySelector('[data-page="settings"]')?.click();
          document.querySelector('[data-settings-back]')?.click();
        } else if (p.startsWith('/settings/')) {
          const sub = p.slice('/settings/'.length);
          document.querySelector('[data-page="settings"]')?.click();
          document.querySelector(`[data-settings-open="${sub}"]`)?.click();
        } else if (p === '/') {
          document.querySelector('[data-page="home"]')?.click();
        }
      } finally {
        syncingFromPath = false;
      }
    }

    document.addEventListener('click', (e) => {
      if (syncingFromPath || appShell.hidden) return;
      const t = e.target.closest('button, a');
      if (!t) return;
      if (t.matches('[data-page="home"]')) setAppPath('/');
      else if (t.matches('[data-page="settings"]')) setAppPath('/settings');
      else if (t.matches('[data-usview="registered"], [data-m-view="registered"]')) setAppPath('/courses/us/registered');
      else if (t.matches('[data-usview="planned"], [data-m-view="planned"]')) setAppPath('/courses/us/planned');
      else if (t.matches('[data-usview="minor"], [data-m-view="minor"]')) setAppPath('/courses/us/minor');
      else if (t.matches('[data-system="China"], [data-m-sys="China"]')) setAppPath('/courses/china');
      else if (t.matches('[data-m-sys="US"]')) setAppPath('/courses/us/registered');
      else if (t.matches('[data-start="US"]')) setAppPath('/courses/us/registered');
      else if (t.matches('[data-settings-open]')) {
        const sub = t.getAttribute('data-settings-open');
        if (sub) setAppPath('/settings/' + sub);
      } else if (t.matches('[data-settings-back]')) {
        setAppPath('/settings');
      }
    });

    window.addEventListener('popstate', () => {
      if (!appShell.hidden) applyPathToApp();
    });

    let initialApplied = false;
    const shellObserver = new MutationObserver(() => {
      if (!appShell.hidden && !initialApplied) {
        initialApplied = true;
        setTimeout(applyPathToApp, 0);
      } else if (appShell.hidden) {
        initialApplied = false;
      }
    });
    shellObserver.observe(appShell, { attributes: true, attributeFilter: ['hidden'] });
    if (!appShell.hidden) {
      initialApplied = true;
      setTimeout(applyPathToApp, 0);
    }
  }

  // 5. Ensure login button shows spinner while busy
  if (submitBtn && authForm) {
    const observer = new MutationObserver(() => {
      const busy = submitBtn.disabled && (submitBtn.textContent.trim() === '登录' || submitBtn.textContent.trim() === '继续');
      submitBtn.toggleAttribute('data-login-spinner', busy);
      if (busy) submitBtn.setAttribute('aria-busy', 'true');
      else submitBtn.removeAttribute('aria-busy');
    });
    observer.observe(submitBtn, { attributes: true, attributeFilter: ['disabled'] });
  }

  // 6. Detect browser Back from Google OAuth without authorizing -> show 登录失败
  let oauthPending = false;
  document.querySelectorAll('[data-auth-provider="google"]').forEach(btn => {
    btn.addEventListener('click', () => { oauthPending = true; });
  });
  window.addEventListener('pageshow', () => {
    if (oauthPending && !window.__gpawayActiveAccount) {
      oauthPending = false;
      document.querySelectorAll('[data-auth-provider="google"]').forEach(btn => { btn.disabled = false; });
      window.__gpawayShowAuthError('登录失败');
    }
  });

  // 7. Enforce explicit active checkbox after 15-second countdown in agreement modal
  //    AND show 登录失败 if user clicks 暂不同意
  const agreeDialog = document.getElementById('agreement-dialog');
  const agreeConfirmBtn = document.getElementById('agreement-confirm-btn');
  const agreeModalCheck = document.getElementById('agreement-modal-check');
  const agreeConsentRow = document.getElementById('agreement-modal-consent-row');
  const agreeRegisterActions = document.getElementById('agreement-register-actions');

  if (agreeDialog && agreeConfirmBtn && agreeModalCheck) {
    let countdownDone = false;
    let userConfirmed = false;

    const syncConfirmGate = () => {
      const isRegisterMode = agreeRegisterActions && !agreeRegisterActions.hidden;
      if (agreeConsentRow) agreeConsentRow.hidden = !isRegisterMode;
      if (!isRegisterMode) return;
      if (!countdownDone) {
        agreeModalCheck.checked = false;
        agreeModalCheck.disabled = true;
        agreeConfirmBtn.disabled = true;
      } else {
        agreeModalCheck.disabled = false;
        agreeConfirmBtn.disabled = !agreeModalCheck.checked;
        agreeConfirmBtn.textContent = agreeModalCheck.checked ? '确认同意并继续' : '请勾选上方同意框';
      }
    };

    agreeModalCheck.addEventListener('change', syncConfirmGate);
    agreeConfirmBtn.addEventListener('click', () => {
      if (!agreeConfirmBtn.disabled && agreeModalCheck.checked) {
        userConfirmed = true;
      }
    });

    const btnObserver = new MutationObserver(() => {
      const text = agreeConfirmBtn.textContent || '';
      if (text.includes('剩余')) {
        countdownDone = false;
        userConfirmed = false;
        agreeModalCheck.checked = false;
        agreeModalCheck.disabled = true;
      } else if (!agreeConfirmBtn.disabled && !countdownDone) {
        countdownDone = true;
        agreeModalCheck.disabled = false;
        agreeModalCheck.checked = false;
        agreeConfirmBtn.disabled = true;
        agreeConfirmBtn.textContent = '请勾选上方同意框';
      }
    });
    btnObserver.observe(agreeConfirmBtn, { attributes: true, childList: true, characterData: true, subtree: true });

    agreeDialog.addEventListener('close', () => {
      const wasRegisterMode = agreeRegisterActions && !agreeRegisterActions.hidden;
      if (wasRegisterMode && !userConfirmed) {
        window.__gpawayShowAuthError('登录失败');
      }
      countdownDone = false;
      userConfirmed = false;
      agreeModalCheck.checked = false;
      agreeModalCheck.disabled = true;
    });
  }
})();
