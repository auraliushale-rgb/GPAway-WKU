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
  window.__gpawaySetAuthBootLoading = (visible, label = '正在恢复登录状态…') => {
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

  // 3. Ensure email/password login button shows spinner while disabled during submit
  if (submitBtn && authForm) {
    const observer = new MutationObserver(() => {
      const busy = submitBtn.disabled && submitBtn.textContent.trim() === '登录';
      submitBtn.toggleAttribute('data-login-spinner', busy);
      if (busy) submitBtn.setAttribute('aria-busy', 'true');
      else submitBtn.removeAttribute('aria-busy');
    });
    observer.observe(submitBtn, { attributes: true, attributeFilter: ['disabled'] });
  }

  // 4. Enforce explicit active checkbox after 15-second countdown in agreement modal
  const agreeDialog = document.getElementById('agreement-dialog');
  const agreeConfirmBtn = document.getElementById('agreement-confirm-btn');
  const agreeModalCheck = document.getElementById('agreement-modal-check');
  const agreeConsentRow = document.getElementById('agreement-modal-consent-row');
  const agreeRegisterActions = document.getElementById('agreement-register-actions');

  if (agreeDialog && agreeConfirmBtn && agreeModalCheck) {
    let countdownDone = false;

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
        if (!agreeModalCheck.checked) {
          agreeConfirmBtn.textContent = '请勾选上方同意框';
        } else {
          agreeConfirmBtn.textContent = '确认同意并继续';
        }
      }
    };

    agreeModalCheck.addEventListener('change', syncConfirmGate);

    const btnObserver = new MutationObserver(() => {
      const text = agreeConfirmBtn.textContent || '';
      if (text.includes('剩余')) {
        countdownDone = false;
        agreeModalCheck.checked = false;
        agreeModalCheck.disabled = true;
      } else if (!agreeConfirmBtn.disabled && !countdownDone) {
        // Countdown just reached 0 in base script: unlock checkbox but require active check!
        countdownDone = true;
        agreeModalCheck.disabled = false;
        agreeModalCheck.checked = false;
        agreeConfirmBtn.disabled = true;
        agreeConfirmBtn.textContent = '请勾选上方同意框';
      }
    });
    btnObserver.observe(agreeConfirmBtn, { attributes: true, childList: true, characterData: true, subtree: true });

    agreeDialog.addEventListener('close', () => {
      countdownDone = false;
      agreeModalCheck.checked = false;
      agreeModalCheck.disabled = true;
    });
  }
})();
