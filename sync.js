/* Trama Sync 0.13.0 — autenticação persistente e sincronização criptografada local-first. */
(() => {
  'use strict';
  const SUPABASE_URL = 'https://jnqflfgmkvdgevofqebv.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_7BetKRRHhutJ0hDAChvajg_6_ikoARm';
  const AUTH_KEY = 'trama-auth-session-v1';
  const SYNC_KEY = 'trama-sync-state-v1';
  const RECORDS_KEY = 'diario-humor-contexto-v1';
  const TABLE = 'trama_sync_v1';
  const $ = id => document.getElementById(id);
  let session = readJson(AUTH_KEY, null);
  let busy = false;
  let syncEnabled = false;
  let autoSyncTimer = null;
  function scheduleAutoSync(delay = 1200) { if (!syncEnabled || !session?.access_token) return; clearTimeout(autoSyncTimer); autoSyncTimer=setTimeout(()=>syncNow().catch(()=>{}),delay); }
  const KEY_DB = 'trama-crypto-keys';
  function openKeyDb() { return new Promise((resolve,reject)=>{ const req=indexedDB.open(KEY_DB,1); req.onupgradeneeded=()=>req.result.createObjectStore('keys'); req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error); }); }
  async function keyDb(op,value) { const db=await openKeyDb(); return new Promise((resolve,reject)=>{ const tx=db.transaction('keys','readwrite'); const store=tx.objectStore('keys'); const req=op==='get'?store.get('sync-key'):op==='put'?store.put(value,'sync-key'):store.delete('sync-key'); req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error); tx.oncomplete=()=>db.close(); }); }

  function readJson(key, fallback) { try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch { return fallback; } }
  function writeJson(key, value) { localStorage.setItem(key, JSON.stringify(value)); }
  function b64(bytes) { let binary = ''; new Uint8Array(bytes).forEach(byte => binary += String.fromCharCode(byte)); return btoa(binary); }
  function unb64(value) { return Uint8Array.from(atob(value), c => c.charCodeAt(0)); }
  function status(message, kind = '') { const el = $('sync-status'); if (el) { el.textContent = message; el.className = `sync-status ${kind}`.trim(); } }
  function localPayload() { return readJson(RECORDS_KEY, {version:3,records:[]}); }
  function saveLocal(records) { const old = localPayload(); const nextDates=new Set(records.map(r=>r.date)); const state=syncState(); const tomb=new Map((state.tombstones||[]).map(x=>[x.date,x.deletedAt])); (old.records||[]).forEach(r=>{if(!nextDates.has(r.date)) tomb.set(r.date,new Date().toISOString());}); setSyncState({...state,tombstones:[...tomb].map(([date,deletedAt])=>({date,deletedAt}))}); writeJson(RECORDS_KEY, {version:3,appVersion:'0.13.0',updatedAt:new Date().toISOString(),records}); window.dispatchEvent(new CustomEvent('trama:records-updated')); return old; }
  function syncState() { return readJson(SYNC_KEY, {enabled:false,tombstones:[],salt:null,lastSync:null}); }
  function setSyncState(value) { writeJson(SYNC_KEY, value); }
  function setBusy(value) { busy = value; ['sync-login','sync-signup','sync-enable','sync-now','sync-logout'].forEach(id => { if ($(id)) $(id).disabled = value; }); }
  async function request(path, options = {}, useAuth = true) {
    const headers = {'apikey':SUPABASE_KEY,'Content-Type':'application/json',...(options.headers||{})};
    if (useAuth && session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;
    const response = await fetch(`${SUPABASE_URL}${path}`, {...options,headers});
    const body = await response.text(); let data = null; try { data = body ? JSON.parse(body) : null; } catch { data = body; }
    if (!response.ok) { const message = data?.msg || data?.message || data?.error_description || data?.error || `Erro HTTP ${response.status}`; const error = new Error(message); error.status = response.status; throw error; }
    return data;
  }
  async function refreshSession() {
    if (!session?.refresh_token) return false;
    const data = await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:JSON.stringify({refresh_token:session.refresh_token})},false);
    session = {...data,expires_at:Math.floor(Date.now()/1000)+(data.expires_in||3600)}; writeJson(AUTH_KEY,session); return true;
  }
  async function ensureSession() {
    if (!session?.access_token) throw new Error('Entre na sua conta para sincronizar.');
    if (session.expires_at && session.expires_at < Math.floor(Date.now()/1000)+90) await refreshSession();
    try { await request('/auth/v1/user'); }
    catch (error) { if (error.status === 401 && await refreshSession()) await request('/auth/v1/user'); else throw error; }
  }
  function renderAuth() {
    const logged = Boolean(session?.access_token);
    $('sync-auth-form').hidden = logged;
    $('sync-account-panel').hidden = !logged;
    $('sync-account-label').textContent = session?.user?.email ? `Conectado como ${session.user.email}` : 'Conta conectada';
    if (logged) status(syncEnabled ? 'Conta conectada. Sincronização criptografada ativada neste dispositivo.' : 'Conta conectada. Informe a frase de recuperação para ativar a sincronização.','ok');
    else status('Sincronização ainda não configurada neste dispositivo.');
  }
  function parseAuthRedirect() {
    if (!location.hash.includes('access_token=')) return;
    const params = new URLSearchParams(location.hash.slice(1));
    const access = params.get('access_token'), refresh = params.get('refresh_token');
    if (access && refresh) {
      const expires = Number(params.get('expires_in') || 3600);
      session = {access_token:access,refresh_token:refresh,token_type:params.get('token_type')||'bearer',expires_in:expires,expires_at:Math.floor(Date.now()/1000)+expires,user:{email:params.get('email')||''}};
      writeJson(AUTH_KEY,session); history.replaceState(null,'',location.pathname+location.search);
    }
  }
  async function auth(mode) {
    const email = $('sync-email').value.trim().toLowerCase(); const password = $('sync-password').value;
    if (!email || password.length < 8) throw new Error('Informe um e-mail válido e uma senha com pelo menos 8 caracteres.');
    if (mode === 'signup') {
      const data = await request('/auth/v1/signup',{method:'POST',body:JSON.stringify({email,password})},false);
      if (data.access_token) { session = {...data,expires_at:Math.floor(Date.now()/1000)+(data.expires_in||3600)}; writeJson(AUTH_KEY,session); }
      else status('Cadastro iniciado. Verifique seu e-mail para confirmar a conta; depois entre por aqui.','ok');
    } else {
      const data = await request('/auth/v1/token?grant_type=password',{method:'POST',body:JSON.stringify({email,password})},false);
      session = {...data,expires_at:Math.floor(Date.now()/1000)+(data.expires_in||3600)}; writeJson(AUTH_KEY,session); status('Login concluído. Sua sessão ficará salva neste dispositivo.','ok');
    }
    $('sync-password').value=''; renderAuth();
    if (mode === 'signup' && !session?.access_token) status('Cadastro iniciado. Verifique seu e-mail para confirmar a conta; depois entre por aqui.','ok');
  }
  async function deriveKey(passphrase, salt) {
    const material = await crypto.subtle.importKey('raw',new TextEncoder().encode(passphrase),'PBKDF2',false,['deriveKey']);
    return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:310000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  }
  async function encryptPayload(payload, key) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const plain = new TextEncoder().encode(JSON.stringify(payload));
    const cipher = await crypto.subtle.encrypt({name:'AES-GCM',iv},key,plain);
    return {iv:b64(iv),ciphertext:b64(cipher)};
  }
  async function decryptPayload(row, key) {
    const plain = await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(row.iv)},key,unb64(row.ciphertext));
    const data = JSON.parse(new TextDecoder().decode(plain));
    if (!data || !Array.isArray(data.records) || !Array.isArray(data.tombstones)) throw new Error('Conteúdo sincronizado inválido.');
    return data;
  }
  async function getRemote() {
    const rows = await request(`/rest/v1/${TABLE}?select=user_id,salt,iv,ciphertext,updated_at&limit=1`);
    return rows?.[0] || null;
  }
  async function putRemote(row) {
    await request(`/rest/v1/${TABLE}?on_conflict=user_id`,{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify(row)});
  }
  function mergeRecords(local, remote, tombstones) {
    const deleted = new Map(tombstones.map(item=>[item.date,item.deletedAt]));
    const map = new Map();
    for (const record of [...(remote||[]),...(local||[])]) {
      const tomb = deleted.get(record.date); if (tomb && (!record.updatedAt || tomb >= record.updatedAt)) continue;
      const current = map.get(record.date);
      if (!current || (record.updatedAt||'') >= (current.updatedAt||'')) map.set(record.date,record);
    }
    return [...map.values()].sort((a,b)=>a.date.localeCompare(b.date));
  }
  async function syncNow() {
    if (busy) return;
    if (!navigator.onLine) { status('Sem conexão. Seus registros continuam salvos neste dispositivo.','warn'); return; }
    const passphrase = $('sync-passphrase').value;
    setBusy(true); status('Sincronizando com segurança…');
    try {
      await ensureSession();
      const remote = await getRemote();
      let salt;
      if (remote) salt = unb64(remote.salt);
      else {
        const stored = syncState(); salt = stored.salt ? unb64(stored.salt) : crypto.getRandomValues(new Uint8Array(16));
      }
      let key = await keyDb('get');
      if (!key) {
        if (passphrase.length < 12) throw new Error('Neste dispositivo, informe a frase de recuperação (mínimo de 12 caracteres). No primeiro dispositivo, crie uma frase longa e exclusiva.');
        key = await deriveKey(passphrase,salt);
      }
      let remotePayload = {records:[],tombstones:[]};
      if (remote) {
        try { remotePayload = await decryptPayload(remote,key); }
        catch { throw new Error('Não foi possível abrir os dados remotos. Confira a frase de recuperação. Ela precisa ser a mesma em todos os dispositivos.'); }
      } else if (passphrase.length < 12 && !await keyDb('get')) { throw new Error('Crie uma frase de recuperação com pelo menos 12 caracteres.'); }
      const state = syncState();
      const tombstones = new Map();
      [...(remotePayload.tombstones||[]),...(state.tombstones||[])].forEach(item=>{
        const old=tombstones.get(item.date); if (!old || item.deletedAt>old) tombstones.set(item.date,item.deletedAt);
      });
      const merged = mergeRecords(localPayload().records||[],remotePayload.records||[],[...tombstones].map(([date,deletedAt])=>({date,deletedAt})));
      saveLocal(merged);
      const payload = {records:merged,tombstones:[...tombstones].map(([date,deletedAt])=>({date,deletedAt}))};
      const encrypted = await encryptPayload(payload,key);
      await keyDb('put',key);
      await putRemote({user_id:session.user.id,salt:b64(salt),...encrypted,updated_at:new Date().toISOString()});
      setSyncState({enabled:true,salt:b64(salt),tombstones:payload.tombstones,lastSync:new Date().toISOString()}); syncEnabled=true;
      status(`Sincronizado agora. ${merged.length} ${merged.length===1?'registro':'registros'} disponíveis nos dispositivos conectados.`,'ok');
      $('sync-passphrase').value='';
      window.dispatchEvent(new CustomEvent('trama:records-updated'));
    } catch(error) { status(error.message || 'Não foi possível sincronizar.','error'); throw error; }
    finally { setBusy(false); }
  }
  async function logout() {
    setBusy(true);
    try { if (session?.access_token) await request('/auth/v1/logout',{method:'POST',body:'{}'}); } catch { /* encerra localmente mesmo sem rede */ }
    session=null; syncEnabled=false; localStorage.removeItem(AUTH_KEY); $('sync-passphrase').value=''; renderAuth(); setBusy(false); status('Você saiu da conta. Os registros locais foram mantidos.');
  }
  window.TramaSync = { localChanged(records, previousRecords=[]) { if (!syncEnabled) return; const nextDates=new Set((records||[]).map(r=>r.date)); const state=syncState(); const tomb=new Map((state.tombstones||[]).map(x=>[x.date,x.deletedAt])); (previousRecords||[]).forEach(r=>{if(!nextDates.has(r.date)) tomb.set(r.date,new Date().toISOString());}); setSyncState({...state,tombstones:[...tomb].map(([date,deletedAt])=>({date,deletedAt}))}); scheduleAutoSync(); } };
  function install() {
    parseAuthRedirect();
    const state=syncState(); syncEnabled=Boolean(state.enabled && state.salt);
    renderAuth();
    $('sync-auth-form').addEventListener('submit',async e=>{e.preventDefault();if(busy)return;setBusy(true);try{await auth('login');}catch(err){status(err.message,'error');}finally{setBusy(false);}});
    $('sync-signup').addEventListener('click',async()=>{if(busy)return;setBusy(true);try{await auth('signup');}catch(err){status(err.message,'error');}finally{setBusy(false);}});
    $('sync-enable').addEventListener('click',async()=>{try{await syncNow();}catch{} });
    $('sync-now').addEventListener('click',async()=>{try{await syncNow();}catch{} });
    $('sync-logout').addEventListener('click',logout);
    window.addEventListener('online',()=>{if(syncEnabled && session?.access_token){status('Conexão restaurada. Sincronizando…','ok');scheduleAutoSync(300);}});
    window.addEventListener('focus',()=>scheduleAutoSync(250));
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)scheduleAutoSync(250);});
    if (session?.access_token) {
      ensureSession().then(()=>{renderAuth();scheduleAutoSync(400);}).catch(()=>{session=null;localStorage.removeItem(AUTH_KEY);renderAuth();status('Sua sessão precisa ser renovada. Entre novamente.','warn');});
    }
  }
  if (document.readyState==='loading') document.addEventListener('DOMContentLoaded',install); else install();
})();
