import { createClient } from '@supabase/supabase-js';

const table = 'gpaway_account_state';
let client;
let active;
let pushTimer;
let saveInFlight;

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
  const keyId = 'cloud-' + user.id;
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

async function initialize() {
  if (!window.__gpawayEnterCloud) return;
  const configResponse = await fetch('/api/cloud-config');
  if (!configResponse.ok) return;
  const config = await configResponse.json();
  client = createClient(config.url, config.key, { auth: { flowType: 'pkce' } });
  const redirect = location.origin + location.pathname;
  window.__gpawayCloud = {
    async sendEmailCode(email) {
      const { error } = await client.auth.signInWithOtp({
        email, options: { emailRedirectTo: redirect }
      });
      if (error) throw error;
    },
    async verifyEmailCode(email, token) {
      const { data, error } = await client.auth.verifyOtp({ email, token, type: 'email' });
      if (error || !data?.user) throw error || new Error('Missing verified user');
      await attach(data.user);
    },
    async googleLoginUrl() {
      const { data, error } = await client.auth.signInWithOAuth({
        provider: 'google', options: { redirectTo: redirect, skipBrowserRedirect: true }
      });
      if (error || !data?.url) throw error || new Error('Missing Google login URL');
      return data.url;
    },
    save: queueSave,
    async verifyActiveAccount() {
      const { data, error } = await client.auth.getUser();
      if (error || !active || data.user?.id !== active.id) throw new Error('请重新登录云端账号。');
    },
    async deleteAccount() {
      const account = active;
      if (!account) throw new Error('No cloud account');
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
      await flushSave();
      const { error } = await client.auth.signOut({ scope: 'local' });
      if (error) throw error;
      active = undefined;
    }
  };
  const { data, error } = await client.auth.getUser();
  if (!error && data.user) await attach(data.user);
  window.addEventListener('online', queueSave);
}

initialize().catch(() => notify('云端账号暂不可用。请稍后重试。'));
