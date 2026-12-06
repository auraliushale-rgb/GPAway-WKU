/* GPAway Compliance & Auth UX Patch (loads right after liquid-glass-auth.js) */
(function () {
  const authPage = document.getElementById('auth-page');
  const authBootOverlay = document.getElementById('auth-boot-overlay');
  const authBootLabel = document.getElementById('auth-boot-label');
  const authError = document.getElementById('auth-error');
  const authForm = document.getElementById('auth-form');
  const submitBtn = document.getElementById('auth-submit');

  // 1. Suspension redirect (never popup modal)
  window.__gpawayShowSuspension = () => {
    const isGpaway = location.hostname === 'gpaway.cn' || location.hostname.endsWith('.gpaway.cn');
    location.assign(isGpaway ? 'https://suspended.gpaway.cn/' : '/suspended.html');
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

  // 3. Ensure login button shows spinner while busy
  if (submitBtn && authForm) {
    const observer = new MutationObserver(() => {
      const busy = submitBtn.disabled && (submitBtn.textContent.trim() === '登录' || submitBtn.textContent.trim() === '继续');
      submitBtn.toggleAttribute('data-login-spinner', busy);
      if (busy) submitBtn.setAttribute('aria-busy', 'true');
      else submitBtn.removeAttribute('aria-busy');
    });
    observer.observe(submitBtn, { attributes: true, attributeFilter: ['disabled'] });
  }

  // 4. Detect browser Back from Google OAuth without authorizing -> show 登录失败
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

  // 5. Enforce explicit active checkbox after 15-second countdown in agreement modal
  //    AND show 登录失败 if user clicks 暂不同意
  const agreeDialog = document.getElementById('agreement-dialog');
  const agreeConfirmBtn = document.getElementById('agreement-confirm-btn');
  const agreeCancelBtn = document.getElementById('agreement-cancel-btn');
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
    if (agreeCancelBtn) {
      agreeCancelBtn.addEventListener('click', () => {
        userConfirmed = false;
      });
    }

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
