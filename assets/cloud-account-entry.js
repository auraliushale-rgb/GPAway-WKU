import { createClient } from '@supabase/supabase-js';

const table = 'gpaway_account_state';
let client;
let active;
let pushTimer;
let saveInFlight;
let pendingUser;
let profileWrites = Promise.resolve();
const pendingKey = 'gpaway.pending-email-verification';
const agreementVersion = '2026-12-04-cloud';

function notify(message) {
  window.__gpawayAnnounce?.(message);
}

async function readState() {
  const { data, error } = await client.from(table).select('state,revision').maybeSingle();
  if (error) throw error;
  return data;
}

function queueSave() {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => void flushSave(), 400);
}

async function flushSave() {
  if (saveInFlight) return saveInFlight;
  const account = active;
  if (!account || account.conflict) return;
  const raw = localStorage.getItem(account.storageKey);
  if (!raw || raw === account.synced) return;
  saveInFlight = (async () => {
    try {
      const payload = { state: JSON.parse(raw) };
      const query = account.revision === null
        ? client.from(table).insert(payload)
        : client.from(table).update(payload).eq('revision', account.revision);
      const { data, error } = await query.select('revision').maybeSingle();
      if (error && error.code !== '23505') throw error;
      if (!data) {
        account.conflict = true;
        notify('云端已有更新，本机记录已保留。请先导出本机备份。');
        return;
      }
      account.revision = data.revision;
      account.synced = raw;
      localStorage.setItem(account.syncKey, raw);
    } catch {
      notify('云端同步失败，本机记录已保存。');
    }
  })();
  try { await saveInFlight; } finally { saveInFlight = undefined; }
}

async function attach(user) {
  if (!user || active?.id === user.id) return;
  if (user.user_metadata?.gpaway_agreement !== agreementVersion) {
    if (!await window.__gpawayReadCloudAgreement()) {
      await client.auth.signOut({ scope: 'local' });
      return;
    }
    const { data, error } = await client.auth.updateUser({ data: { gpaway_agreement: agreementVersion } });
    if (error) throw error;
    user = data.user;
  }
  const keyId = 'cloud-' + user.id;
  const profileKey = 'gpaway.profile.v1:' + keyId;
  const metadata = user.user_metadata || {};
  if ('gpaway_display_name' in metadata || 'gpaway_avatar' in metadata) {
    localStorage.setItem(profileKey, JSON.stringify({
      displayName: metadata.gpaway_display_name || '', avatar: metadata.gpaway_avatar || ''
    }));
  }
  const storageKey = 'gpaway.v1:' + keyId;
  const syncKey = 'gpaway.synced.v1:' + keyId;
  const local = localStorage.getItem(storageKey);
  const synced = localStorage.getItem(syncKey);
  const cloud = await readState();
  const remote = cloud ? JSON.stringify(cloud.state) : null;
  const dirty = local !== null && local !== synced;
  const equivalent = remote && synced && sameState(JSON.parse(remote), JSON.parse(synced));
  active = { id: user.id, storageKey, syncKey, synced, revision: cloud?.revision ?? null,
    conflict: Boolean(dirty && cloud && !equivalent) };
  if (!dirty && remote !== null) {
    localStorage.setItem(storageKey, remote);
    localStorage.setItem(syncKey, remote);
    active.synced = remote;
  }
  window.__gpawayEnterCloud({ keyId, username: user.email || '云端账号', cloud: true });
  if (!('gpaway_display_name' in metadata || 'gpaway_avatar' in metadata)) {
    const profile = JSON.parse(localStorage.getItem(profileKey) || '{}');
    if (profile.displayName || profile.avatar) window.__gpawayCloud.saveProfile(profile);
  }
  if (active.conflict) notify('云端与本机均有更新。已保留本机记录，请先导出备份。');
  else if (dirty) queueSave();
}

function sameState(left, right) {
  if (left === right) return true;
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length &&
    keys.every(key => Object.hasOwn(right, key) && sameState(left[key], right[key]));
}

async function mountGoogleIdentity(clientId) {
  if (!clientId || !window.crypto?.subtle) return;
  const buttons = [...document.querySelectorAll('[data-auth-provider="google"]')];
  if (!buttons.length) return;
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte =>
    byte.toString(16).padStart(2, '0')).join('');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(nonce));
  const googleNonce = Array.from(new Uint8Array(digest), byte =>
    byte.toString(16).padStart(2, '0')).join('');
  await new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
  const identity = window.google?.accounts?.id;
  if (!identity) return;
  let signingIn = false;
  const hosts = [];
  identity.initialize({
    client_id: clientId,
    nonce: googleNonce,
    ux_mode: 'popup',
    auto_select: false,
    callback: async ({ credential }) => {
      if (!credential || signingIn) return;
      signingIn = true;
      hosts.forEach(host => host.setAttribute('aria-busy', 'true'));
      try {
        const { data, error } = await client.auth.signInWithIdToken({
          provider: 'google', token: credential, nonce
        });
        if (error || !data?.user) throw error || new Error('Google user is missing');
        await attach(data.user);
      } catch {
        notify('Google 登录未完成，请重试。');
      } finally {
        signingIn = false;
        hosts.forEach(host => host.removeAttribute('aria-busy'));
      }
    }
  });

  for (const button of buttons) {
    const slot = button.parentElement;
    const host = document.createElement('div');
    host.className = 'auth-google-identity';
    host.inert = true;
    slot.append(host);
    hosts.push(host);
    let renderedWidth = 0;
    let loadedFrame;

    function showGoogleButton() {
      if (!loadedFrame || !host.contains(loadedFrame) || button.disabled || document.activeElement === button) return;
      button.hidden = true;
      host.inert = false;
      host.classList.add('is-ready');
    }

    button.addEventListener('blur', () => queueMicrotask(showGoogleButton));
    host.addEventListener('load', event => {
      if (!(event.target instanceof HTMLIFrameElement)) return;
      loadedFrame = event.target;
      showGoogleButton();
    }, true);

    const observer = new ResizeObserver(([entry]) => {
      const width = Math.min(400, Math.floor(entry.contentRect.width));
      if (width <= 0 || width === renderedWidth || signingIn || host.contains(document.activeElement)) return;
      try {
        button.hidden = false;
        host.inert = true;
        host.classList.remove('is-ready');
        loadedFrame = undefined;
        host.replaceChildren();
        identity.renderButton(host, {
          type: 'standard', theme: 'filled_black', size: 'medium', shape: 'pill',
          text: 'continue_with', logo_alignment: 'center', locale: 'zh_CN', width
        });
        renderedWidth = width;
      } catch {
        observer.disconnect();
        host.remove();
      }
    });
    observer.observe(slot);
  }
}

async function initialize() {
  if (!window.__gpawayEnterCloud) return;
  const configResponse = await fetch('/api/cloud-config');
  if (!configResponse.ok) return;
  const config = await configResponse.json();
  const authOrigin = new URL(config.url).origin;
  client = createClient(config.url, config.key, {
    auth: { flowType: 'pkce' },
    global: {
      fetch(input, options) {
        const url = new URL(input instanceof Request ? input.url : input);
        if (url.origin !== authOrigin || !url.pathname.startsWith('/auth/v1/') || !AbortSignal.any) {
          return fetch(input, options);
        }
        const timeout = AbortSignal.timeout(15000);
        const signal = options?.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
        return fetch(input, { ...options, signal });
      }
    }
  });
  const redirect = location.origin + location.pathname;
  window.__gpawayCloud = {
    async sendEmailCode(email, shouldCreateUser) {
      const { error } = await client.auth.signInWithOtp({
        email, options: { shouldCreateUser, emailRedirectTo: redirect }
      });
      if (error) throw error;
    },
    async sendRecoveryCode(email) {
      const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: redirect });
      if (error) throw error;
    },
    async verifyEmailCode(email, token, type = 'email') {
      localStorage.setItem(pendingKey, 'true');
      const { data, error } = await client.auth.verifyOtp({ email, token, type });
      if (error || !data?.user) {
        localStorage.removeItem(pendingKey);
        throw error || new Error('Missing verified user');
      }
      pendingUser = data.user;
    },
    async finishEmailLogin() {
      const user = pendingUser;
      if (!user) throw new Error('Missing verified user');
      await attach(user);
      pendingUser = undefined;
      localStorage.removeItem(pendingKey);
    },
    async discardPending() {
      pendingUser = undefined;
      const { error } = await client.auth.signOut({ scope: 'local' });
      if (error) throw error;
      localStorage.removeItem(pendingKey);
    },
    async setVerifiedPassword(password) {
      if (!pendingUser) throw new Error('Missing verified user');
      const { data, error } = await client.auth.updateUser({ password });
      if (error) throw error;
      pendingUser = data.user;
    },
    async passwordLogin(email, password) {
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw error;
      await attach(data.user);
    },
    saveProfile(profile) {
      const account = active;
      profileWrites = profileWrites.then(async () => {
        if (!account || account !== active) return;
        const { error } = await client.auth.updateUser({ data: {
          gpaway_display_name: profile.displayName || '',
          gpaway_avatar: profile.avatar || ''
        } });
        if (error) throw error;
      }).catch(() => notify('资料尚未同步到云端，请重试保存。'));
    },
    async changePassword(currentPassword, password) {
      const account = active;
      const email = await this.currentEmail();
      if (!account || !email) throw new Error('Missing active account');
      const { data, error } = await client.auth.signInWithPassword({ email, password: currentPassword });
      if (error || data.user?.id !== account.id) throw error || new Error('Account mismatch');
      const result = await client.auth.updateUser({ password });
      if (result.error) throw result.error;
    },
    async requestEmailChange(email) {
      const { error } = await client.auth.updateUser({ email }, { emailRedirectTo: redirect });
      if (error) throw error;
    },
    async verifyEmailChange(email, token) {
      const { error } = await client.auth.verifyOtp({ email, token, type: 'email_change' });
      if (error) throw error;
    },
    async currentEmail() {
      const { data, error } = await client.auth.getUser();
      if (error) throw error;
      return data.user?.email;
    },
    async googleLoginUrl() {
      const { data, error } = await client.auth.signInWithOAuth({
        provider: 'google', options: { redirectTo: redirect, skipBrowserRedirect: true }
      });
      if (error || !data?.url) throw error || new Error('Missing Google login URL');
      return data.url;
    },
    save: queueSave,
    async sendSensitiveEmail() {
      const { data, error } = await client.auth.getUser();
      if (error || !active || data.user?.id !== active.id || !data.user.email) {
        throw new Error('请重新登录云端账号。');
      }
      await this.sendEmailCode(data.user.email, false);
    },
    async verifySensitiveEmail(token) {
      const account = active;
      const { data: current, error: sessionError } = await client.auth.getUser();
      if (sessionError || !account || current.user?.id !== account.id || !current.user.email) {
        throw new Error('请重新登录云端账号。');
      }
      const { data, error } = await client.auth.verifyOtp({
        email: current.user.email, token, type: 'email'
      });
      if (error || !data.session || data.user?.id !== account.id || active !== account) {
        throw new Error('验证码不正确或已过期，请重试。');
      }
    },
    async deleteAccount(token) {
      const account = active;
      await this.verifySensitiveEmail(token);
      clearTimeout(pushTimer);
      await saveInFlight;
      const { error } = await client.rpc('gpaway_delete_own_account');
      if (error) throw error;
      active = undefined;
      try {
        localStorage.removeItem(account.storageKey);
        localStorage.removeItem(account.syncKey);
        localStorage.removeItem('gpaway.profile.v1:cloud-' + account.id);
      } finally {
        await client.auth.signOut({ scope: 'local' });
      }
    },
    async logout() {
      clearTimeout(pushTimer);
      await saveInFlight;
      await profileWrites;
      await flushSave();
      const { error } = await client.auth.signOut({ scope: 'local' });
      if (error) throw error;
      active = undefined;
    }
  };
  if (localStorage.getItem(pendingKey)) {
    await window.__gpawayCloud.discardPending();
    return;
  }
  const { data, error } = await client.auth.getUser();
  if (!error && data.user) await attach(data.user);
  void mountGoogleIdentity(config.googleClientId).catch(() => {});
  window.addEventListener('online', queueSave);
}

initialize().catch(() => notify('云端账号暂不可用。请稍后重试。'));
