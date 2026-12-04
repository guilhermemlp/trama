/* Trama Sync 0.14.1 — sync criptografada, isolada por conta e com controle de concorrência. */
(() => {
  'use strict';

  const SUPABASE_URL = 'https://jnqflfgmkvdgevofqebv.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_7BetKRRHhutJ0hDAChvajg_6_ikoARm';
  const AUTH_KEY = 'trama-auth-session-v1';
  const SYNC_KEY = 'trama-sync-state-v1';
  const OWNER_KEY = 'trama-local-owner-v1';
  const LOCAL_ACCOUNT_PREFIX = 'trama-local-records-v1:';
  const RECORDS_KEY = 'diario-humor-contexto-v1';
  const TABLE = 'trama_sync_v1';
  const KEY_DB = 'trama-crypto-keys';
  const KEY_STORE = 'keys';
  const $ = id => document.getElementById(id);

  let session = readJson(AUTH_KEY, null);
  let activeUserId = localStorage.getItem(OWNER_KEY) || null;
  let accountReady = false;
  let busy = false;
  let syncEnabled = false;
  let autoSyncTimer = null;
  let handlingStorageAuth = false;

  function readJson(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; }
    catch { return fallback; }
  }

  function writeJson(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function accountSyncKey(userId) { return `${SYNC_KEY}:${userId}`; }

  function syncState(userId = activeUserId) {
    if (!userId) return { enabled: false, tombstones: [], salt: null, lastSync: null };
    return readJson(accountSyncKey(userId), { enabled: false, tombstones: [], salt: null, lastSync: null });
  }

  function setSyncState(value, userId = activeUserId) {
    if (!userId) throw new Error('Não foi possível identificar a conta da sincronização.');
    writeJson(accountSyncKey(userId), value);
  }

  function localPayload() {
    return readJson(RECORDS_KEY, { version: 3, records: [] });
  }

  function status(message, kind = '') {
    const el = $('sync-status');
    if (el) {
      el.textContent = message;
      el.className = `sync-status ${kind}`.trim();
    }
  }

  function setBusy(value) {
    busy = value;
    ['sync-login', 'sync-signup', 'sync-enable', 'sync-now', 'sync-logout'].forEach(id => {
      if ($(id)) $(id).disabled = value;
    });
  }

  function b64(bytes) {
    let binary = '';
    new Uint8Array(bytes).forEach(byte => { binary += String.fromCharCode(byte); });
    return btoa(binary);
  }

  function unb64(value) {
    return Uint8Array.from(atob(value), character => character.charCodeAt(0));
  }

  function openKeyDb() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(KEY_DB, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(KEY_STORE)) request.result.createObjectStore(KEY_STORE);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function keyDb(operation, value, userId) {
    if (!userId) throw new Error('Conta não identificada para a chave de criptografia.');
    const db = await openKeyDb();
    const scopedKey = `sync-key:${userId}`;
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(KEY_STORE, 'readwrite');
      const store = transaction.objectStore(KEY_STORE);
      let request;
      if (operation === 'get') request = store.get(scopedKey);
      else if (operation === 'put') request = store.put(value, scopedKey);
      else request = store.delete(scopedKey);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      transaction.oncomplete = () => db.close();
      transaction.onerror = () => { db.close(); reject(transaction.error); };
      transaction.onabort = () => { db.close(); reject(transaction.error || new Error('Falha ao acessar a chave local.')); };
    });
  }

  function scheduleAutoSync(delay = 1200) {
    if (!syncEnabled || !accountReady || !session?.access_token || !activeUserId) return;
    clearTimeout(autoSyncTimer);
    autoSyncTimer = setTimeout(() => syncNow().catch(() => {}), delay);
  }

  async function request(path, options = {}, useAuth = true) {
    const headers = {
      apikey: SUPABASE_KEY,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    };
    if (useAuth && session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;
    const response = await fetch(`${SUPABASE_URL}${path}`, { ...options, headers });
    const body = await response.text();
    let data = null;
    try { data = body ? JSON.parse(body) : null; } catch { data = body; }
    if (!response.ok) {
      const error = new Error(data?.msg || data?.message || data?.error_description || data?.error || `Erro HTTP ${response.status}`);
      error.status = response.status;
      error.code = data?.code || null;
      throw error;
    }
    return data;
  }

  async function refreshSession() {
    const performRefresh = async () => {
      const latest = readJson(AUTH_KEY, null);
      if (latest?.refresh_token && latest.refresh_token !== session?.refresh_token) session = latest;
      if (session?.expires_at && session.expires_at > Math.floor(Date.now() / 1000) + 90) return true;
      if (!session?.refresh_token) return false;
      const data = await request('/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        body: JSON.stringify({ refresh_token: session.refresh_token })
      }, false);
      session = {
        ...data,
        expires_at: Math.floor(Date.now() / 1000) + (data.expires_in || 3600)
      };
      writeJson(AUTH_KEY, session);
      return true;
    };

    if (navigator.locks?.request) {
      return navigator.locks.request('trama-auth-refresh-v1', performRefresh);
    }
    return performRefresh();
  }

  async function ensureSession() {
    const latest = readJson(AUTH_KEY, null);
    if (latest?.access_token && latest.access_token !== session?.access_token) session = latest;
    if (!session?.access_token) throw new Error('Entre na sua conta para sincronizar.');
    if (!session.expires_at || session.expires_at < Math.floor(Date.now() / 1000) + 90) {
      const refreshed = await refreshSession();
      if (!refreshed) throw new Error('Sua sessão expirou. Entre novamente.');
    }

    try {
      const user = await request('/auth/v1/user');
      if (!user?.id) throw new Error('Não foi possível validar a conta.');
      session = { ...session, user };
      if (readJson(AUTH_KEY, null)?.user?.id !== user.id) writeJson(AUTH_KEY, session);
      return user;
    } catch (error) {
      if (error.status === 401 && await refreshSession()) {
        const user = await request('/auth/v1/user');
        if (!user?.id) throw new Error('Não foi possível validar a conta.');
        session = { ...session, user };
        writeJson(AUTH_KEY, session);
        return user;
      }
      throw error;
    }
  }

  function activateAccount(userId) {
    if (!userId) throw new Error('A conta autenticada não retornou um identificador válido.');
    const owner = localStorage.getItem(OWNER_KEY);

    if (owner && owner !== userId) {
      // Preserve the previous account's local diary before changing the active dataset.
      writeJson(`${LOCAL_ACCOUNT_PREFIX}${owner}`, localPayload());
      const target = readJson(`${LOCAL_ACCOUNT_PREFIX}${userId}`, null);
      writeJson(RECORDS_KEY, target || { version: 3, appVersion: '0.14.1', updatedAt: new Date().toISOString(), records: [] });
    } else if (!owner) {
      // First authenticated account claims any pre-existing local-only diary on this device.
      localStorage.setItem(OWNER_KEY, userId);
    }

    localStorage.setItem(OWNER_KEY, userId);
    activeUserId = userId;
    accountReady = true;
    syncEnabled = Boolean(syncState(userId).enabled && syncState(userId).salt);
    window.dispatchEvent(new CustomEvent('trama:records-updated'));
  }

  function renderAuth() {
    const logged = Boolean(session?.access_token);
    if ($('sync-auth-form')) $('sync-auth-form').hidden = logged;
    if ($('sync-account-panel')) $('sync-account-panel').hidden = !logged;
    if ($('sync-account-label')) {
      $('sync-account-label').textContent = session?.user?.email
        ? `Conectado como ${session.user.email}`
        : 'Conta conectada';
    }

    if (!logged) {
      status('Sincronização ainda não configurada neste dispositivo.');
    } else if (!accountReady) {
      status('Validando a sessão e preparando os dados desta conta…');
    } else if (syncEnabled) {
      status('Conta conectada. Sincronização criptografada ativada neste dispositivo.', 'ok');
    } else {
      status('Conta conectada. Informe a frase de recuperação para ativar a sincronização.');
    }
  }

  function parseAuthRedirect() {
    if (!location.hash.includes('access_token=')) return;
    const params = new URLSearchParams(location.hash.slice(1));
    const access = params.get('access_token');
    const refresh = params.get('refresh_token');
    if (!access || !refresh) return;
    const expires = Number(params.get('expires_in') || 3600);
    session = {
      access_token: access,
      refresh_token: refresh,
      token_type: params.get('token_type') || 'bearer',
      expires_in: expires,
      expires_at: Math.floor(Date.now() / 1000) + expires,
      user: { email: params.get('email') || '' }
    };
    writeJson(AUTH_KEY, session);
    history.replaceState(null, '', location.pathname + location.search);
  }

  async function auth(mode) {
    const email = $('sync-email').value.trim().toLowerCase();
    const password = $('sync-password').value;
    if (!email || password.length < 8) {
      throw new Error('Informe um e-mail válido e uma senha com pelo menos 8 caracteres.');
    }

    if (mode === 'signup') {
      const data = await request('/auth/v1/signup', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      }, false);
      if (data.access_token) {
        session = { ...data, expires_at: Math.floor(Date.now() / 1000) + (data.expires_in || 3600) };
        writeJson(AUTH_KEY, session);
      } else {
        status('Solicitação de cadastro recebida. Se for uma conta nova, verifique seu e-mail; se já tiver conta, use Entrar com sua senha.', 'ok');
        return;
      }
    } else {
      const data = await request('/auth/v1/token?grant_type=password', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      }, false);
      session = { ...data, expires_at: Math.floor(Date.now() / 1000) + (data.expires_in || 3600) };
      writeJson(AUTH_KEY, session);
    }

    await ensureSession();
    activateAccount(session.user.id);
    $('sync-password').value = '';
    renderAuth();
  }

  async function deriveKey(passphrase, salt) {
    const material = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(passphrase),
      'PBKDF2',
      false,
      ['deriveKey']
    );
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function encryptPayload(payload, key) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const plain = new TextEncoder().encode(JSON.stringify(payload));
    const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain);
    return { iv: b64(iv), ciphertext: b64(cipher) };
  }

  async function decryptPayload(row, key) {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(row.iv) }, key, unb64(row.ciphertext));
    const data = JSON.parse(new TextDecoder().decode(plain));
    if (!data || !Array.isArray(data.records) || !Array.isArray(data.tombstones)) {
      throw new Error('Conteúdo sincronizado inválido.');
    }
    return data;
  }

  async function getRemote() {
    const rows = await request(
      `/rest/v1/${TABLE}?select=user_id,salt,iv,ciphertext,revision,updated_at&limit=1`
    );
    return rows?.[0] || null;
  }

  async function saveRemote(row, expectedRevision) {
    return request('/rest/v1/rpc/trama_sync_save_v1', {
      method: 'POST',
      body: JSON.stringify({
        p_salt: row.salt,
        p_iv: row.iv,
        p_ciphertext: row.ciphertext,
        p_expected_revision: expectedRevision
      })
    });
  }

  function mergeTombstones(...groups) {
    const merged = new Map();
    for (const group of groups) {
      for (const item of group || []) {
        if (!item || typeof item.date !== 'string' || typeof item.deletedAt !== 'string') continue;
        const previous = merged.get(item.date);
        if (!previous || item.deletedAt > previous) merged.set(item.date, item.deletedAt);
      }
    }
    return [...merged].map(([date, deletedAt]) => ({ date, deletedAt }));
  }

  function mergeRecords(local, remote, tombstones) {
    const deleted = new Map((tombstones || []).map(item => [item.date, item.deletedAt]));
    const map = new Map();
    for (const record of [...(remote || []), ...(local || [])]) {
      const tombstone = deleted.get(record.date);
      if (tombstone && (!record.updatedAt || tombstone >= record.updatedAt)) continue;
      const current = map.get(record.date);
      if (!current || (record.updatedAt || '') >= (current.updatedAt || '')) map.set(record.date, record);
    }
    return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
  }

  function saveLocal(records) {
    writeJson(RECORDS_KEY, {
      version: 3,
      appVersion: '0.14.1',
      updatedAt: new Date().toISOString(),
      records
    });
    window.dispatchEvent(new CustomEvent('trama:records-updated'));
  }

  function localChanged(records, previousRecords = []) {
    const userId = activeUserId || localStorage.getItem(OWNER_KEY);
    if (!userId) return;
    const state = syncState(userId);
    if (!state.enabled) return;

    const nextDates = new Set((records || []).map(record => record.date));
    const tombstones = new Map((state.tombstones || []).map(item => [item.date, item.deletedAt]));
    (previousRecords || []).forEach(record => {
      if (!nextDates.has(record.date)) tombstones.set(record.date, new Date().toISOString());
    });

    setSyncState({
      ...state,
      tombstones: [...tombstones].map(([date, deletedAt]) => ({ date, deletedAt }))
    }, userId);

    if (session?.user?.id === userId && accountReady && syncEnabled) scheduleAutoSync();
  }

  async function syncNow() {
    if (busy) return;
    if (!navigator.onLine) {
      status('Sem conexão. Seus registros continuam salvos neste dispositivo.', 'warn');
      return;
    }

    setBusy(true);
    status('Validando conta e preparando a sincronização…');

    try {
      const user = await ensureSession();
      activateAccount(user.id);
      const userId = user.id;
      const passphrase = $('sync-passphrase').value;
      let keyInfo = await keyDb('get', null, userId);
      let key = null;
      let completed = false;
      let mergedCount = 0;

      for (let attempt = 0; attempt < 3; attempt += 1) {
        const remote = await getRemote();
        const salt = remote
          ? unb64(remote.salt)
          : (keyInfo?.salt ? unb64(keyInfo.salt) : crypto.getRandomValues(new Uint8Array(16)));
        const encodedSalt = b64(salt);

        if (keyInfo?.salt === encodedSalt && keyInfo?.key) key = keyInfo.key;
        else key = null;

        if (!key) {
          if (passphrase.length < 12) {
            throw new Error('Informe a frase de recuperação com pelo menos 12 caracteres. Use a mesma frase em todos os dispositivos.');
          }
          key = await deriveKey(passphrase, salt);
        }

        let remotePayload = { records: [], tombstones: [] };
        if (remote) {
          try {
            remotePayload = await decryptPayload(remote, key);
          } catch {
            throw new Error('Não foi possível abrir os dados remotos. Confira a frase de recuperação usada nesta conta.');
          }
        }

        const state = syncState(userId);
        const tombstones = mergeTombstones(remotePayload.tombstones, state.tombstones);
        const local = localPayload().records || [];
        const merged = mergeRecords(local, remotePayload.records, tombstones);
        saveLocal(merged);

        const payload = { records: merged, tombstones };
        const encrypted = await encryptPayload(payload, key);

        try {
          await saveRemote(
            { salt: encodedSalt, ...encrypted },
            remote ? Number(remote.revision) : 0
          );

          await keyDb('put', { key, salt: encodedSalt }, userId);
          const lastSync = new Date().toISOString();
          setSyncState({ enabled: true, salt: encodedSalt, tombstones, lastSync }, userId);
          syncEnabled = true;
          accountReady = true;
          completed = true;
          mergedCount = merged.length;
          break;
        } catch (error) {
          const isConflict = error.code === '40001' || /sync_conflict/i.test(error.message || '');
          if (!isConflict || attempt === 2) throw error;
          // Another device saved first. Re-read and merge against its newer revision.
          keyInfo = await keyDb('get', null, userId);
        }
      }

      if (!completed) throw new Error('Não foi possível concluir a sincronização por causa de alterações simultâneas. Tente novamente.');
      status(`Sincronizado agora. ${mergedCount} ${mergedCount === 1 ? 'registro disponível' : 'registros disponíveis'} nos dispositivos conectados.`, 'ok');
      $('sync-passphrase').value = '';
      window.dispatchEvent(new CustomEvent('trama:records-updated'));
    } catch (error) {
      status(error.message || 'Não foi possível sincronizar.', 'error');
      throw error;
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    if (busy) return;
    setBusy(true);
    try {
      if (session?.access_token) await request('/auth/v1/logout', { method: 'POST', body: '{}' });
    } catch {
      // A sessão local será encerrada mesmo se a rede estiver indisponível.
    }
    session = null;
    accountReady = false;
    localStorage.removeItem(AUTH_KEY);
    if ($('sync-passphrase')) $('sync-passphrase').value = '';
    renderAuth();
    setBusy(false);
    status('Você saiu da conta. Os registros locais foram mantidos neste perfil do dispositivo.');
  }

  async function handleStoredSession(nextSession) {
    if (handlingStorageAuth) return;
    handlingStorageAuth = true;
    try {
      if (!nextSession?.access_token) {
        session = null;
        accountReady = false;
        renderAuth();
        return;
      }
      session = nextSession;
      const user = await ensureSession();
      if (activeUserId !== user.id || !accountReady) activateAccount(user.id);
      renderAuth();
      scheduleAutoSync(500);
    } catch {
      session = null;
      accountReady = false;
      renderAuth();
    } finally {
      handlingStorageAuth = false;
    }
  }

  window.TramaSync = {
    localChanged,
    canWriteLocal() {
      const storedSession = readJson(AUTH_KEY, null);
      const owner = localStorage.getItem(OWNER_KEY);
      if (!owner) return !storedSession?.access_token;
      if (!storedSession?.access_token) return true;
      return activeUserId === owner && storedSession.user?.id === owner && accountReady;
    }
  };

  function install() {
    parseAuthRedirect();
    activeUserId = localStorage.getItem(OWNER_KEY) || null;
    syncEnabled = Boolean(syncState().enabled && syncState().salt);
    renderAuth();

    $('sync-auth-form').addEventListener('submit', async event => {
      event.preventDefault();
      if (busy) return;
      setBusy(true);
      try { await auth('login'); }
      catch (error) { status(error.message, 'error'); }
      finally { setBusy(false); }
    });

    $('sync-signup').addEventListener('click', async () => {
      if (busy) return;
      setBusy(true);
      try { await auth('signup'); }
      catch (error) { status(error.message, 'error'); }
      finally { setBusy(false); }
    });

    $('sync-enable').addEventListener('click', async () => { try { await syncNow(); } catch {} });
    $('sync-now').addEventListener('click', async () => { try { await syncNow(); } catch {} });
    $('sync-logout').addEventListener('click', logout);

    window.addEventListener('online', () => {
      if (syncEnabled && session?.access_token) {
        status('Conexão restaurada. Sincronizando…', 'ok');
        scheduleAutoSync(300);
      }
    });
    window.addEventListener('focus', () => scheduleAutoSync(500));
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) scheduleAutoSync(500);
    });
    window.addEventListener('storage', event => {
      if (event.key === AUTH_KEY) handleStoredSession(readJson(AUTH_KEY, null));
    });

    if (session?.access_token) {
      ensureSession()
        .then(user => {
          activateAccount(user.id);
          renderAuth();
          scheduleAutoSync(600);
        })
        .catch(() => {
          session = null;
          accountReady = false;
          localStorage.removeItem(AUTH_KEY);
          renderAuth();
          status('Sua sessão precisa ser renovada. Entre novamente.', 'warn');
        });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', install);
  } else {
    install();
  }
})();
