/* Компас — личный пульт: что делать прямо сейчас.
   Данные: зашифрованный state.bin в ветке data (AES-256-GCM, ключ только в ссылке #k=... и на устройстве).
   Каждая правка = запись с полем u (мс); при записи свежая запись побеждает, чужие правки не теряются.
   Логика квадрантов и «сейчас» повторяет engine/logic.py — меняешь одно, меняй и другое. */
'use strict';
const VER = 'c2177bfae8';
const REPO = 'chagagagaga/kompas', BR = 'data', FP = 'data/state.bin';
/* Подмена адреса API только для локального теста (на localhost): чужая ссылка не уведёт токен на свой сервер. */
const LOCALDEV = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const API_BASE = (LOCALDEV && new URLSearchParams(location.search).get('api')) || 'https://api.github.com';
const API = `${API_BASE}/repos/${REPO}/contents/${FP}`;
const RAW = LOCALDEV && API_BASE !== 'https://api.github.com' ? `${API}?ref=${BR}&raw=1` : `https://raw.githubusercontent.com/${REPO}/${BR}/${FP}`;
const TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new?name=Kompas&description=%D0%9A%D0%BE%D0%BC%D0%BF%D0%B0%D1%81%3A%20%D0%B7%D0%B0%D0%BF%D0%B8%D1%81%D1%8C%20%D0%B7%D0%B0%D0%B4%D0%B0%D1%87&target_name=chagagagaga&expires_in=none&contents=write';

/* ================= утилиты ================= */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* приватный режим */ } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* */ } },
};
const rid = (n = 10) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => 'abcdefghijklmnopqrstuvwxyz0123456789'[x % 36]).join('');
function b64ToBytes(s) {
  s = String(s).replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/');
  s += '==='.slice((s.length + 3) % 4);
  const bin = atob(s), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}
function bytesToB64(u) {
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}
const clone = (o) => (typeof structuredClone === 'function' ? structuredClone(o) : JSON.parse(JSON.stringify(o)));
function fetchT(url, opt = {}, ms = 15000) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  return fetch(url, Object.assign({}, opt, { signal: c.signal })).finally(() => clearTimeout(t));
}
const ICON = {
  now: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z"/></svg>',
  matrix: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/></svg>',
  blocks: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="m12 3 9 5-9 5-9-5 9-5z"/><path d="m3 13 9 5 9-5"/></svg>',
  day: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  notes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/></svg>',
  inbox: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 13h5l1 3h6l1-3h5"/><path d="M5 5h14l2 8v6H3v-6z"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
};

/* ================= время (Алматы по умолчанию) ================= */
let S = null;
const tz = () => (S && S.settings && S.settings.tz) || 'Asia/Almaty';
function nowP() {
  const p = {};
  new Intl.DateTimeFormat('en-GB', { timeZone: tz(), year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date()).forEach((x) => { p[x.type] = x.value; });
  return { date: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}` };
}
const m2 = (hm) => { if (!hm) return null; const [h, m] = String(hm).split(':').map(Number); return Number.isNaN(h) ? null : h * 60 + (m || 0); };
function addD(d, n) { const x = new Date(d.slice(0, 10) + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
function dBetween(a, b) { return Math.round((Date.parse(b.slice(0, 10) + 'T12:00:00Z') - Date.parse(a.slice(0, 10) + 'T12:00:00Z')) / 864e5); }
const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const MON = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
function dLabel(d) { const x = new Date(d.slice(0, 10) + 'T12:00:00Z'); return `${WD[x.getUTCDay()]} ${x.getUTCDate()} ${MON[x.getUTCMonth()]}`; }
function dueLabel(due) {
  if (!due) return null;
  const t = nowP().date, n = dBetween(t, due), tm = due.length > 10 ? ' ' + due.slice(11, 16) : '';
  if (n < 0) return { cls: 'over', txt: `просрочено ${-n} дн.` };
  if (n === 0) return { cls: 'today', txt: 'сегодня' + tm };
  if (n === 1) return { cls: 'soon', txt: 'завтра' + tm };
  if (n < 7) return { cls: 'soon', txt: dLabel(due) + tm };
  return { cls: '', txt: dLabel(due) + tm };
}
function ago(ms) {
  if (!ms) return 'никогда';
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'только что'; if (m < 60) return `${m} мин назад`;
  const h = Math.round(m / 60); if (h < 24) return `${h} ч назад`;
  return `${Math.round(h / 24)} дн. назад`;
}
function fmtTs(ms) {
  if (!ms) return '—';
  return new Intl.DateTimeFormat('ru-RU', { timeZone: tz(), day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(ms));
}

/* ================= ключ, устройство ================= */
function readKey() {
  const h = new URLSearchParams(location.hash.slice(1)), k = h.get('k');
  if (k && /^[A-Za-z0-9_-]{40,}$/.test(k)) { LS.set('kompas_k', k); return k; }
  return LS.get('kompas_k');
}
let KEY = readKey();
const DEV = LS.get('kompas_dev') || (() => { const d = rid(8); LS.set('kompas_dev', d); return d; })();
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
function devName() {
  const ua = navigator.userAgent;
  const kind = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : 'Компьютер';
  const br = /CriOS|Chrome/.test(ua) ? 'Chrome' : /Firefox/.test(ua) ? 'Firefox' : 'Safari';
  return `${kind} · ${standalone ? 'приложение' : br}`;
}

/* ================= шифрование ================= */
let CK = null;
async function ck() { if (!CK) CK = await crypto.subtle.importKey('raw', b64ToBytes(KEY), 'AES-GCM', false, ['encrypt', 'decrypt']); return CK; }
async function unseal(u8) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u8.slice(0, 12) }, await ck(), u8.subarray(12));
  const txt = await new Response(new Blob([pt]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  return JSON.parse(txt);
}
async function seal(obj) {
  const gz = await new Response(new Blob([JSON.stringify(obj)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await ck(), gz);
  const out = new Uint8Array(12 + ct.byteLength); out.set(iv); out.set(new Uint8Array(ct), 12);
  return out;
}

/* ================= состояние и синхронизация ================= */
let BASE = null, SHA = LS.get('kompas_sha'), ETAG = null, PEND = {};
let syncing = false, again = false, syncTimer = null, lastErr = '', lastSync = 0, keyBad = false;
try { PEND = JSON.parse(LS.get('kompas_pend', '{}')) || {}; } catch (e) { PEND = {}; }
const savePend = () => LS.set('kompas_pend', JSON.stringify(PEND));
const pkey = (path) => path.join('␟');
function setPath(st, path, rec, patch) {
  let o = st;
  for (let i = 0; i < path.length - 1; i++) {
    if (typeof o[path[i]] !== 'object' || o[path[i]] === null) o[path[i]] = {};
    o = o[path[i]];
  }
  const last = path[path.length - 1], cur = o[last];
  // заплатка (только изменённые поля) ложится на самую свежую запись: чужие поля не затираются, своя правка не теряется
  if (patch && cur && typeof cur === 'object') { o[last] = Object.assign({}, cur, patch, { u: Math.max(rec.u, cur.u || 0), dev: rec.dev }); return; }
  if (!cur || (cur.u || 0) <= rec.u) o[last] = rec;
}
function applyPend(st) { for (const k in PEND) setPath(st, PEND[k].path, PEND[k].rec, PEND[k].patch); return st; }
function rebuild() { S = applyPend(clone(BASE || {})); }
function put(path, rec, patch, quiet) {
  rec = Object.assign({}, rec, { u: Date.now(), dev: DEV });
  const k = pkey(path), prev = PEND[k];
  const p = patch ? Object.assign({}, (prev && prev.patch) || {}, patch) : null;
  PEND[k] = p ? { path, rec, patch: p } : { path, rec };
  savePend();
  setPath(S, path, rec, p);
  if (quiet) paintSync(); else render();
  kick();
  return rec;
}
const token = () => (S && S.secrets && S.secrets.gh && S.secrets.gh.token) || LS.get('kompas_t');
function kick(ms = 1200) { clearTimeout(syncTimer); syncTimer = setTimeout(() => sync(), ms); }
function cacheBin(u8, sha) { LS.set('kompas_bin', bytesToB64(u8)); if (sha) LS.set('kompas_sha', sha); }

async function getRemote(force) {
  const tok = token();
  const h = { Accept: 'application/vnd.github+json' };
  if (tok) h.Authorization = 'Bearer ' + tok;
  if (ETAG && !force) h['If-None-Match'] = ETAG;
  let r;
  try { r = await fetchT(`${API}?ref=${BR}`, { headers: h, cache: 'no-store' }); } catch (e) { return getRaw('net'); }
  if (r.status === 304) return { same: true };
  if (r.status === 401 && tok) {  // токен отозван или истёк: читаем без него (репо публичный), запись покажет баннер
    try { r = await fetchT(`${API}?ref=${BR}`, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' }); } catch (e) { return Object.assign(await getRaw('net'), { tokenBad: true }); }
    if (!r.ok) return Object.assign(await getRaw('token'), { tokenBad: true });
    const j0 = await r.json(); ETAG = null;
    if (!j0.content) return Object.assign(await getRaw('token'), { tokenBad: true });
    return { bin: b64ToBytes(j0.content), sha: j0.sha, tokenBad: true };
  }
  if (!r.ok) return getRaw('http ' + r.status);
  const j = await r.json();
  ETAG = r.headers.get('ETag');
  let bin;
  if (j.content) bin = b64ToBytes(j.content);
  else {
    const rr = await fetchT(`${API}?ref=${BR}`, { headers: Object.assign({}, h, { Accept: 'application/vnd.github.raw' }), cache: 'no-store' }, 30000);
    bin = new Uint8Array(await rr.arrayBuffer());
  }
  return { bin, sha: j.sha };
}
async function getRaw(why) {
  try {
    const r = await fetchT(RAW + (RAW.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return { err: why };
    ETAG = null;  // следующий запрос к API — полный, без 304 к старой версии
    return { bin: new Uint8Array(await r.arrayBuffer()), sha: null, raw: true };
  } catch (e) { return { err: why === 'net' ? 'net' : why }; }
}

async function sync(force) {
  if (!KEY) return;
  if (syncing) { again = true; return; }
  syncing = true; paintSync();
  try {
    for (let attempt = 0; attempt < 5; attempt++) {
      const r = await getRemote(force || attempt > 0);
      if (r.err) { lastErr = r.err; break; }
      if (r.raw && BASE) { lastErr = r.tokenBad ? 'token' : 'net'; break; }  // запасная копия может быть старше: не подменяем
      if (!r.same) {
        try { BASE = await unseal(r.bin); } catch (e) { keyBad = true; lastErr = 'key'; break; }
        keyBad = false;
        if (r.sha) SHA = r.sha;
        cacheBin(r.bin, r.sha);
      }
      const snap = Object.keys(PEND).map((k) => [k, PEND[k].rec.u]);
      if (!snap.length || !token()) { rebuild(); lastErr = snap.length ? 'ro' : ''; break; }
      if (r.tokenBad) { rebuild(); lastErr = 'token'; break; }
      if (r.raw || !SHA) { rebuild(); lastErr = 'net'; break; }
      const merged = applyPend(clone(BASE));
      const bin = await seal(merged);
      let res;
      try {
        res = await fetchT(API, {
          method: 'PUT',
          headers: { Authorization: 'Bearer ' + token(), Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: 'app ' + devName(), content: bytesToB64(bin), sha: SHA, branch: BR }),
        }, 30000);
      } catch (e) { lastErr = 'net'; break; }
      if (res.status === 409 || res.status === 422) { await new Promise((ok) => setTimeout(ok, 400 + attempt * 600)); continue; }
      if (res.status === 401 || res.status === 403 || res.status === 404) { lastErr = 'token'; break; }
      if (!res.ok) { lastErr = 'http ' + res.status; break; }
      const j = await res.json();
      SHA = j.content.sha; BASE = merged; ETAG = null;
      cacheBin(bin, SHA);
      for (const [k, u] of snap) if (PEND[k] && PEND[k].rec.u === u) delete PEND[k];
      savePend();
      rebuild(); lastErr = '';
      break;
    }
  } catch (e) { lastErr = String((e && e.message) || e); }
  syncing = false; lastSync = Date.now();
  if (!lastErr || lastErr === 'ro') renderSoft(); else paintSync();
  if (again) { again = false; kick(300); }
}

/* ================= модель (как engine/logic.py) ================= */
const QN = { 1: 'Сделать сейчас', 2: 'Запланировать', 3: 'Быстро или отдать', 4: 'Не делать сейчас' };
const QD = { 1: 'Важно и срочно. Делаешь сам и сегодня.', 2: 'Важно, не срочно. Здесь растёт жизнь: выбери в свои 3 на день.', 3: 'Срочно, но не важно. 5 минут или отдать.', 4: 'Не важно и не срочно. Не трать время: удали или «Потом».' };
const blocks = () => Object.values((S && S.blocks) || {}).filter((b) => !b.del).sort((a, b) => (a.order || 99) - (b.order || 99));
const blk = (id) => ((S && S.blocks) || {})[id];
const bname = (id) => { const b = blk(id); return b ? b.name.split(' (')[0].split(':')[0] : ''; };
const items = () => Object.values((S && S.items) || {}).filter((x) => x && !x.del);
const UD = () => ((S && S.settings && S.settings.urgent_days !== undefined) ? +S.settings.urgent_days : 2);
function itemImp(it) { if (it.imp !== undefined && it.imp !== null) return it.imp ? 1 : 0; const b = blk(it.b); return b && b.imp ? 1 : 0; }
function effUrg(it, today) {
  if (it.urg) return true;
  if (it.due && dBetween(today, it.due) <= UD()) return true;
  return it.today === today;
}
function quad(it, today) { const i = itemImp(it), u = effUrg(it, today || nowP().date); return i ? (u ? 1 : 2) : (u ? 3 : 4); }
function isPaused(it) { const b = blk(it.b); if (!b) return false; if (b.paused) return true; const p = blk(b.parent); return !!(p && p.paused); }
const isSat = (d) => new Date(d + 'T12:00:00Z').getUTCDay() === 6;
/* Скрыто сейчас: «Потом», «Жду» (до даты), системы в будни (его правило: системы только по субботам). */
function hiddenNow(it, today) {
  today = today || nowP().date;
  if (it.later) return 'later';
  if (it.wait && (!it.due || it.due.slice(0, 10) > today)) return 'wait';
  if (it.sys && !isSat(today)) return 'sys';
  return '';
}
const isOpen = (it, today) => it && !it.del && it.st !== 'done' && it.st !== 'drop' && !it.rec && !isPaused(it) && !hiddenNow(it, today);
const isTodo = (it) => it && !it.del && it.st !== 'done' && it.st !== 'drop' && !it.rec;
const rows = () => (((S && S.schedule) || {}).rows || []).slice().sort((a, b) => m2(a.from) - m2(b.from));
function curRow(hm) {
  const rs = rows(), m = m2(hm);
  for (let i = 0; i < rs.length; i++) {
    const r = rs[i], a = m2(r.from);
    if (a === null) continue;
    const b = r.to ? m2(r.to) : (rs.length > 1 ? m2(rs[(i + 1) % rs.length].from) : 1440);
    const inside = b <= a ? (m >= a || m < b) : (m >= a && m < b);
    if (inside) return { row: r, next: rs[(i + 1) % rs.length], a, b };
  }
  return { row: null, next: rs.find((r) => m2(r.from) > m) || rs[0] };
}
const rowBlocks = (r) => new Set(r ? (r.bs && r.bs.length ? r.bs : (r.b ? [r.b] : [])) : []);
function dayRec(day) { return ((S.day || {})[day || nowP().date]) || {}; }
function cnt(id, day) { const c = dayRec(day).cnt || {}; let v = 0; for (const k in c) if (k === id || k.startsWith(id + '@')) v += +((c[k] || {}).v || 0); return Math.max(0, v); }
function chk(key, day) { const r = (dayRec(day).chk || {})[key]; return r ? r.v : 0; }
const LETTERS = 2300, EVENT = 4000;
const isEventToday = (it, today, hm) => it.due && it.due.length > 10 && it.due.slice(0, 10) === today && m2(it.due.slice(11, 16)) + 60 >= m2(hm);
/* Порядок «Сделай сейчас» (как logic.score): событие сегодня > срок сегодня > письма > горит > мои 3 > важное. */
function score(it, today, rb, hm) {
  const q = quad(it, today);
  let s = { 1: 1000, 2: 500, 3: 200, 4: 0 }[q];
  if (it.due) {
    const d = dBetween(today, it.due);
    if (d === 0 && it.due.length > 10 && hm) { if (isEventToday(it, today, hm)) return EVENT; s += 300; }
    else s += d < 0 ? 300 : d === 0 ? 1400 : d === 1 ? 100 : 0;
  }
  if (it.today === today) s += 600;
  if (it.b && rb.has(it.b)) s += 250;
  const b = blk(it.b); if (b) { const p = blk(b.parent) || b; s += Math.max(0, 10 - (+p.order || 10)) * 5; }
  return s;
}
function untilTxt(hhmm, hm) { const d = m2(hhmm) - m2(hm); if (d < -60) return `было в ${hhmm}`; if (d <= 0) return 'идёт сейчас'; if (d < 60) return `через ${d} мин`; return `через ${Math.floor(d / 60)} ч ${d % 60 ? (d % 60) + ' мин' : ''}`.trim(); }
function whyOf(it, today, rb, cr, hm) {
  const w = [];
  if (it.wait) w.push('ты ждал ответа: проверь, пришло ли');
  if (it.due) {
    const d = dBetween(today, it.due);
    if (d === 0 && it.due.length > 10) w.push(`сегодня в ${it.due.slice(11, 16)}, ${untilTxt(it.due.slice(11, 16), hm)}`);
    else if (d < 0) w.push(`просрочено на ${-d} дн.`); else if (d === 0) w.push('срок сегодня'); else if (d === 1) w.push('срок завтра');
  }
  if (it.today === today) w.push('в твоих 3 на сегодня');
  const q = quad(it, today);
  if (q === 1 && !w.length) w.push('важно и срочно');
  if (q === 2 && !w.length) w.push('важно для цели');
  if (it.b && rb.has(it.b) && cr.row) w.push('твой блок по расписанию');
  return w.join(' · ');
}
function lettersOpen(hm) {
  const c = (S.counters || {}).letters; if (!c || !c.pri || c.del) return false;
  const v = cnt('letters'), tg = +c.target || 5, m = m2(hm), snz = +(chk('snz:letters') || 0);
  return v < tg && m >= 420 && m < 1380 && snz <= Date.now();
}
function tops(n = 5) {
  const { date: today, hm } = nowP(), cr = curRow(hm), rb = rowBlocks(cr.row), now = Date.now();
  const out = [];
  const ud = UD(), farPay = (it) => it.b === 'fin' && it.due && dBetween(today, it.due) > ud && it.today !== today;
  for (const it of items()) if (isOpen(it, today) && (+it.snz || 0) <= now && !farPay(it)) out.push({ s: score(it, today, rb, hm), it, why: whyOf(it, today, rb, cr, hm) });
  const c = (S.counters || {}).letters;
  if (lettersOpen(hm)) out.push({ s: LETTERS, virt: 'letters', t: `${c.t}: ${cnt('letters')} из ${+c.target || 5}`, why: c.why || 'правило дня' });
  out.sort((a, b) => b.s - a.s);
  return out.slice(0, n);
}
const pinned = (today) => items().filter((it) => isTodo(it) && it.today === (today || nowP().date));

/* ================= разбор быстрого ввода (как logic.parse_quick) ================= */
/* Правила разбора по блокам лежат в зашифрованных данных (texts.classify): в открытом коде личных слов нет. */
let RC = { u: -1, list: [] };
function rulesList() {
  const c = ((S && S.texts) || {}).classify;
  if (!c || !c.rules) return [];
  if (RC.u !== c.u) RC = { u: c.u, list: c.rules.map(([bid, p]) => { try { return [bid, new RegExp(p)]; } catch (e) { return null; } }).filter(Boolean) };
  return RC.list;
}
function classify(t) { t = (t || '').toLowerCase(); for (const [bid, rx] of rulesList()) if (rx.test(t)) return bid; return ''; }
function aliasBlock(s) {
  s = (s || '').toLowerCase();
  const AL = ((((S && S.texts) || {}).classify) || {}).alias || {};
  if (AL[s]) return AL[s];
  for (const k in AL) if (s.length >= 3 && k.startsWith(s)) return AL[k];
  const bb = blocks().find((x) => x.id === s || x.name.toLowerCase().startsWith(s));
  return bb ? bb.id : '';
}
function inferDate(d, m, today, y) {
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return '';
  const mk = (yy) => { const x = new Date(Date.UTC(yy, m - 1, d, 12)); return x.getUTCMonth() === m - 1 ? x.toISOString().slice(0, 10) : ''; };
  if (y) return mk(+y + (String(y).length === 2 ? 2000 : 0));
  const by = +today.slice(0, 4);
  for (const yy of [by, by + 1, by - 1]) { const c = mk(yy); if (c) { const dd = dBetween(today, c); if (dd >= -45 && dd <= 320) return c; } }
  return '';
}
function parseQuick(text) {
  const today = nowP().date;
  let t = ' ' + (text || '') + ' ';
  const r = { imp: null, urg: null, due: '', b: '' };
  if (/\s!!\s/.test(t)) { r.imp = 1; r.urg = 1; t = t.replace(/\s!!\s/, ' '); } else if (/\s!\s/.test(t)) { r.imp = 1; t = t.replace(/\s!\s/, ' '); }
  if (/(^|[^а-яё])срочно/i.test(t) && !/не\s+срочно/i.test(t)) r.urg = 1;
  let day = '', m;
  if ((m = t.match(/\s(сегодня|завтра|послезавтра)\s/i))) { day = addD(today, { 'сегодня': 0, 'завтра': 1, 'послезавтра': 2 }[m[1].toLowerCase()]); t = t.replace(m[0], ' '); }
  if (!day && (m = t.match(/\s(?:в\s|во\s)?(пн|вт|ср|чт|пт|сб|вс)\s/i))) {
    const want = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].indexOf(m[1].toLowerCase());
    const wd = (new Date(today + 'T12:00:00Z').getUTCDay() + 6) % 7;
    day = addD(today, ((want - wd + 7) % 7) || 7); t = t.replace(m[0], ' ');
  }
  if (!day && (m = t.match(/\s(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?\s(?!\s*(?:млн|млрд|тыс|т\.|к(?![а-яё])|k\b|час|ч(?![а-яё])|мин|%|₸|₽|\$|долл|руб|тг|тенге))/i))) { const d = inferDate(+m[1], +m[2], today, m[3]); if (d) { day = d; t = t.replace(m[0], ' '); } }
  let tm = '';
  if ((m = t.match(/\s(?:в\s)?(\d{1,2}):(\d{2})\s/)) && +m[1] < 24 && +m[2] < 60) { tm = `${String(+m[1]).padStart(2, '0')}:${m[2]}`; t = t.replace(m[0], ' '); if (!day) day = today; }
  if ((m = t.match(/\s#(\S+)\s/))) { r.b = aliasBlock(m[1]); t = t.replace(m[0], ' '); }
  r.due = day ? day + (tm ? 'T' + tm : '') : '';
  r.t = t.replace(/\s+/g, ' ').trim();
  if (!r.b) r.b = classify(r.t);
  return r;
}

/* ================= правки ================= */
function setItem(id, patch) {
  const cur = S.items[id]; if (!cur) return;
  patch = Object.assign({}, patch);
  if (cur.src === 'notion' || cur.src === 'apple') {
    const ov = Object.assign({}, cur.ov || {});
    ['t', 'due'].forEach((k) => { if (k in patch && patch[k] !== cur[k]) ov[k] = 1; });
    patch.ov = ov;
  }
  put(['items', id], Object.assign({}, cur, patch), patch);
}
function newItem(f) {
  const id = 'a' + rid(9);
  const rec = Object.assign({ id, st: 'todo', c: Date.now(), src: 'app' }, f);
  if (!rec.b && !rec.tri) rec.tri = 'pending';
  put(['items', id], rec);
  return id;
}
function aiList() { try { return JSON.parse(LS.get('kompas_aiw', '[]')) || []; } catch (e) { return []; } }
let aiPollT = null;
function aiWatchAdd(id) {
  const l = aiList().filter((x) => Date.now() - x.c < 6 * 3600e3); l.push({ id, c: Date.now() }); LS.set('kompas_aiw', JSON.stringify(l));
  aiPoll(0);
}
function aiPoll(n) { clearTimeout(aiPollT); if (n > 30 || !aiList().length) return; aiPollT = setTimeout(() => { sync(); aiPoll(n + 1); }, 8000); }
function aiWatch() {
  if (!S || !S.items) return;
  const l = aiList(); if (!l.length) return;
  const keep = [];
  for (const x of l) {
    const it = S.items[x.id];
    if (!it || it.del) continue;
    if (it.tri === 'ai') { if (Date.now() - x.c < 6 * 3600e3) keep.push(x); continue; }
    const b = blk(it.b), q = quad(it, nowP().date);
    toast(`✨ «${it.t.slice(0, 50)}» → ${b ? b.emoji + ' ' + bname(b.id) : 'Входящие'} · ${QN[q]}${((it.ai || '').match(/Разделил на \d+ задачи/) || [''])[0].replace(/^Р/, ' · р')}`);
  }
  LS.set('kompas_aiw', JSON.stringify(keep));
}
function doneItem(id) {
  const it = S.items[id]; if (!it) return;
  if (it.rec) { toggleChk('it:' + id); return; }
  const was = it.st === 'done';
  setItem(id, { st: was ? 'todo' : 'done', done_at: was ? 0 : Date.now(), snz: 0 });
  if (!was) toast('Сделано ✓', () => setItem(id, { st: 'todo', done_at: 0 }));
}
function toggleChk(key, day) { day = day || nowP().date; put(['day', day, 'chk', key], { v: chk(key, day) ? 0 : 1 }); }
function bump(id, d) {
  const day = nowP().date, k = id + '@' + DEV, own = +((((dayRec(day).cnt || {})[k]) || {}).v || 0);
  if (cnt(id, day) + d < 0) return;
  put(['day', day, 'cnt', k], { v: own + d });
}
function setSettings(p) { put(['settings'], Object.assign({}, S.settings || {}, p)); }

/* ================= рендер: каркас ================= */
let VIEW = LS.get('kompas_view', 'now'), ARG = LS.get('kompas_arg', ''), FILTER = '', DAYV = '', SEARCH = '';
function go(v, arg = '') { flushDeb(); if (v === 'day' && VIEW !== 'day') DAYV = ''; if (v === 'triage' && VIEW !== 'triage') TRI = null; VIEW = v; ARG = arg; LS.set('kompas_view', v); LS.set('kompas_arg', arg); render(); window.scrollTo(0, 0); }
const TABS = [['now', 'Сейчас'], ['matrix', 'Матрица'], ['blocks', 'Блоки'], ['day', 'День'], ['notes', 'Заметки']];
function inboxItems() { return items().filter((it) => isOpen(it) && (!it.b || it.tri === 'pending')); }
function q1Count() { const t = nowP().date; return items().filter((it) => isOpen(it) && it.due && dBetween(t, it.due) < 0).length; }

function paintSync() {
  const el = $('#sdot'); if (!el) return;
  const pend = Object.keys(PEND).length;
  let cls = 'syncdot', tip = 'Синхронизировано ' + ago(lastSync);
  if (keyBad) { cls += ' err'; tip = 'Ключ не подходит к данным'; }
  else if (lastErr === 'token') { cls += ' err'; tip = 'Токен записи не принят GitHub'; }
  else if (!token()) { cls += ' ro'; tip = pend ? `Только чтение: ${pend} правок ждут подключения записи` : 'Только чтение: запись не подключена'; }
  else if (lastErr && lastErr !== 'ro') { cls += ' pend'; tip = `Нет связи: ${pend} правок сохранены здесь и уйдут сами`; }
  else if (pend) { cls += ' pend'; tip = `Отправляю ${pend}…`; }
  if (syncing) cls += ' busy';
  el.className = cls; el.parentElement.title = tip;
}
function renderTop() {
  const { date, hm } = nowP();
  $('#top').innerHTML = `
    <div class="brand"><img src="icons/icon-192.png" alt="">Компас</div>
    <div class="clock">${esc(dLabel(date))} · ${hm}</div>
    <div class="sp"></div>
    <button class="btn sm pri desk-only" data-act="quick">🎙 Задача</button>
    <button class="icbtn" data-act="sync" aria-label="Синхронизация"><span id="sdot" class="syncdot"></span></button>
    <button class="icbtn" data-act="search" aria-label="Поиск">${ICON.search}</button>
    <button class="icbtn" data-act="go" data-v="settings" aria-label="Настройки">${ICON.gear}</button>`;
  paintSync();
}
function renderNav() {
  const inb = inboxItems().length, q1 = q1Count();
  $('#tabs').innerHTML = TABS.map(([v, n]) => `<button class="${VIEW === v || (v === 'blocks' && VIEW === 'block') || (v === 'notes' && VIEW === 'note') ? 'on' : ''}" data-act="go" data-v="${v}">${ICON[v]}<span>${n}</span>${v === 'now' && q1 ? `<span class="badge">${q1}</span>` : ''}${v === 'blocks' && inb ? `<span class="badge">${inb}</span>` : ''}</button>`).join('');
  const t = nowP().date;
  const bl = blocks().map((b) => {
    const n = items().filter((it) => it.b === b.id && isOpen(it)).length, h = items().filter((it) => it.b === b.id && isOpen(it) && quad(it, t) === 1).length;
    return `<button class="navl ${VIEW === 'block' && ARG === b.id ? 'on' : ''}" data-act="go" data-v="block" data-a="${b.id}" ${b.parent ? 'style="padding-left:24px"' : ''}><span class="em">${esc(b.emoji || '•')}</span><span>${esc(b.name)}</span>${h ? `<span class="badge">${h}</span>` : `<span class="cnt">${n || ''}</span>`}</button>`;
  }).join('');
  $('#side').innerHTML = TABS.map(([v, n]) => `<button class="navl ${VIEW === v ? 'on' : ''}" data-act="go" data-v="${v}">${ICON[v]}<span>${n}</span>${v === 'now' && q1 ? `<span class="badge">${q1}</span>` : ''}</button>`).join('') +
    `<button class="navl ${VIEW === 'inbox' ? 'on' : ''}" data-act="go" data-v="inbox">${ICON.inbox}<span>Входящие</span>${inb ? `<span class="badge">${inb}</span>` : ''}</button>` +
    `<div class="navsec">Блоки жизни</div>${bl}<div class="navsec">Клавиши</div><div class="small faint" style="padding:0 10px"><kbd>N</kbd> задача · <kbd>/</kbd> поиск · <kbd>1</kbd>–<kbd>5</kbd> экраны</div>`;
}
function typing() { const a = document.activeElement; return a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && a.type !== 'checkbox')) && $('#main').contains(a); }
function renderSoft() { if (typing()) { paintSync(); return; } render(); }
function render() {
  if (!KEY) { renderSetup(); return; }
  if (!S) return;
  applyTheme();
  renderTop(); renderNav();
  const V = { now: vNow, matrix: vMatrix, blocks: vBlocks, block: vBlock, day: vDay, notes: vNotes, note: vNote, inbox: vInbox, settings: vSettings, opora: vOpora, triage: vTriage }[VIEW] || vNow;
  document.body.dataset.view = VIEW;
  $('#main').innerHTML = banners() + V();
  $('#rail').innerHTML = railNow();
  $('#fab').classList.toggle('hidden', ['note', 'settings', 'triage', 'opora'].includes(VIEW));
  if (FOCUS && !$('#focus')) paintFocus();
  aiWatch();
  afterRender();
}
function applyTheme() { const th = LS.get('kompas_theme', 'auto'); if (th === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', th); }
function banners() {
  let h = '';
  if (keyBad) h += `<div class="banner err">Ключ в ссылке не подходит к данным. Открой свежую ссылку с мини (команда <kbd>kompas link</kbd>).</div>`;
  if (!token()) h += `<div class="banner warn slim"><div style="flex:1"><b>Только чтение</b>${Object.keys(PEND).length ? ` · ждут отправки: ${Object.keys(PEND).length}` : ''}</div><button data-act="go" data-v="settings" data-a="token">Подключить запись</button></div>`;
  else if (lastErr === 'token') h += `<div class="banner err"><div style="flex:1">GitHub не принял токен записи (истёк или без доступа к kompas). Правки сохранены здесь.</div><button data-act="go" data-v="settings" data-a="token">Заменить</button></div>`;
  const eng = S.engine || {};
  if (eng.u && Date.now() - eng.u > 50 * 60000) h += `<div class="banner warn">Движок на мини молчит ${ago(eng.u)}: Notion, Заметки и уведомления не обновляются. Проверь, включён ли мини.</div>`;
  return h;
}

/* ================= элементы ================= */
function bchip(id) { const b = blk(id); return b ? `<span>${esc(b.emoji || '')} ${esc(b.name.split(' (')[0].split(':')[0])}</span>` : '<span class="warnc">Входящие</span>'; }
function itemRow(it, opt = {}) {
  const t = nowP().date, q = quad(it, t), done = it.rec ? !!chk('it:' + it.id) : it.st === 'done';
  const dl = dueLabel(it.due);
  const meta = [];
  if (!opt.noq) meta.push(`<span class="qdot q${q}" title="${QN[q]}"></span>`);
  if (!opt.nob) meta.push(bchip(it.b));
  if (dl && !done) meta.push(`<span class="due ${dl.cls}">${esc(dl.txt)}</span>`);
  if (it.today === t && !done) meta.push('<span>📌 сегодня</span>');
  if ((+it.snz || 0) > Date.now()) meta.push(`<span>⏰ до ${fmtTs(+it.snz).slice(-5)}</span>`);
  if (it.tri === 'pending') meta.push('<span class="warnc">разбираю…</span>');
  if (it.tri === 'ai') meta.push('<span class="warnc">✨ раскладываю…</span>');
  if (it.wait && !done) meta.push('<span>⏳ жду</span>');
  if (it.later && !done) meta.push('<span>💤 потом</span>');
  if (it.sys && !done) meta.push('<span>🛠 по субботам</span>');
  if (it.st === 'drop') meta.push('<span>🚫 не делаю</span>');
  if (it.n) meta.push('<span>✎</span>');
  return `<div class="it q${q}${done ? ' done' : ''}" data-id="${it.id}" draggable="${opt.drag ? 'true' : 'false'}"><button class="ck" data-act="done" data-id="${it.id}" aria-label="Готово"></button><div class="it-main" data-act="open" data-id="${it.id}"><div class="it-t">${esc(it.t)}</div><div class="it-m">${meta.join('')}</div></div></div>`;
}
function list(arr, empty = 'Пусто', opt = {}, limit = 0) {
  if (!arr.length) return `<div class="empty">${empty}</div>`;
  const shown = limit ? arr.slice(0, limit) : arr;
  return shown.map((it) => itemRow(it, opt)).join('') + (limit && arr.length > limit ? `<div class="faint small" style="padding-top:6px">и ещё ${arr.length - limit}</div>` : '');
}
function sortScore(arr) { const { date: t, hm } = nowP(), rb = rowBlocks(curRow(hm).row); return arr.sort((a, b) => score(b, t, rb, hm) - score(a, t, rb, hm)); }

/* ================= экран «Сейчас»: один экран, одно действие ================= */
function fmtDate(ms) { const p = {}; new Intl.DateTimeFormat('en-GB', { timeZone: tz(), year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(ms)).forEach((x) => { p[x.type] = x.value; }); return `${p.year}-${p.month}-${p.day}`; }
const OPEN = {};
const det = (k, def) => ((k in OPEN ? OPEN[k] : def) ? 'open' : '');
function schedCaption() {
  const { hm } = nowP(), cr = curRow(hm);
  if (!rows().length) return '';
  const nx = cr.next ? ` · дальше ${esc(cr.next.from)} ${esc(cr.next.t.slice(0, 28))}` : '';
  if (!cr.row) return `<div class="cap">Окно без расписания${nx}</div>`;
  const m = m2(hm); let len = cr.b - cr.a, pos = m - cr.a; if (len <= 0) len += 1440; if (pos < 0) pos += 1440;
  const pct = Math.max(0, Math.min(100, Math.round(pos / len * 100)));
  return `<div class="cap" data-act="go" data-v="day"><span class="capbar"><i style="width:${pct}%"></i></span>${esc(cr.row.from)}–${esc(cr.row.to || (cr.next ? cr.next.from : ''))} · ${esc(cr.row.t.split(/[.(]/)[0].trim().slice(0, 40))}${nx}</div>`;
}
function lettersLine(isHero) {
  const c = (S.counters || {}).letters; if (!c || c.del) return '';
  const v = cnt('letters'), tg = +c.target || 5, r = cnt('replies');
  return `<div class="lline${v >= tg ? ' ok' : ''}"><span>✉️ ${esc(c.t)}: <b>${v}</b> из ${tg}${r ? ` · ответили ${r}` : ''}</span>${isHero ? '' : `<button class="btn sm ok" data-act="bump" data-id="letters" data-d="1">+1</button>`}<button class="btn sm" data-act="bump" data-id="replies" data-d="1" title="Ответили">+ответ</button></div>`;
}
function heroCard() {
  const tp = tops(4);
  if (!tp.length) return `<div class="hero q2">${schedCaption()}<div class="lbl">Сделай сейчас</div><div class="ttl">Горящего нет. Возьми одно из «Мои 3» или отдохни.</div>${lettersLine(false)}</div>`;
  const a = tp[0], t = nowP().date;
  const q = a.virt ? 1 : quad(a.it, t);
  const ttl = a.virt ? a.t : a.it.t;
  const r = cnt('replies');
  const acts = a.virt
    ? `<button class="btn ok" data-act="bump" data-id="letters" data-d="1">+1 отправил</button><button class="btn" data-act="bump" data-id="replies" data-d="1">+ ответили${r ? ' · ' + r : ''}</button><button class="btn" data-act="later" data-id="letters">Позже</button>`
    : `<button class="btn ok" data-act="done" data-id="${a.it.id}">✓ Сделал</button><button class="btn" data-act="focus" data-id="${a.it.id}">▶ Фокус</button><button class="btn" data-act="later" data-id="${a.it.id}">Позже</button>`;
  const rest = tp.slice(1).filter((x) => !x.virt && x.it.today !== t).slice(0, 2).map((x, i) => `<div data-act="open" data-id="${x.it.id}"><span class="faint">${i + 2})</span> ${esc(x.it.t)}</div>`).join('');
  const b = a.virt ? blk(((S.counters || {}).letters || {}).b) : blk(a.it.b);
  return `<div class="hero q${q}">${schedCaption()}<div class="lbl">Сделай сейчас${b ? ' · ' + esc(b.emoji + ' ' + bname(b.id)) : ''}</div><div class="ttl" ${a.virt ? '' : `data-act="open" data-id="${a.it.id}"`}>${esc(ttl)}</div><div class="why">${esc(a.why || QN[q])}</div><div class="acts">${acts}</div>${a.virt ? '' : lettersLine(false)}${rest ? `<div class="next3">${rest}</div>` : ''}</div>`;
}
function myDayCard(day) {
  const t = nowP().date; day = day || t;
  const pins = pinned(day).sort((x, y) => (x.c || 0) - (y.c || 0));
  const done = items().filter((it) => it.today === day && it.st === 'done');
  const all = pins.concat(done);
  const head = day === t ? 'Мои 3 на сегодня' : 'Мои 3 на завтра';
  if (!all.length) return `<div class="card my3 empty3"><h3>${head}</h3><div class="muted small">Выбери до 3 главных. Остальное подождёт: так меньше шума.</div><button class="btn pri" data-act="pick3" data-day="${day}" style="margin-top:10px">Выбрать 3</button></div>`;
  return `<div class="card my3"><h3>${head}<span class="r small">${done.length} из ${all.length}${all.length < 3 ? ` · <span class="lnk" data-act="pick3" data-day="${day}">+ выбрать</span>` : ` · <span class="lnk" data-act="pick3" data-day="${day}">изменить</span>`}</span></h3>${all.map((it) => itemRow(it, { noq: true })).join('')}</div>`;
}
function linkRow(icon, html, act) { return `<div class="lrow" ${act}><span class="li-i">${icon}</span><span class="li-t">${html}</span><span class="faint">›</span></div>`; }
function payments(days) { const t = nowP().date; return items().filter((it) => isOpen(it) && it.b === 'fin' && it.due && dBetween(t, it.due) <= days).sort((a, b) => (a.due < b.due ? -1 : 1)); }
function eventsAhead(days) { const { date: t, hm } = nowP(); return items().filter((it) => isTodo(it) && it.due && it.due.length > 10 && dBetween(t, it.due) >= 0 && dBetween(t, it.due) <= days && !(it.due.slice(0, 10) === t && !isEventToday(it, t, hm))).sort((a, b) => (a.due < b.due ? -1 : 1)); }
function linksCard() {
  const { date: t, hm } = nowP(), h = [];
  const evs = eventsAhead(14).filter((it) => it.due.slice(0, 10) !== t), ev = evs[0];
  if (ev) { const d = dBetween(t, ev.due); h.push(linkRow('📅', `<b>${esc(ev.t.split(' (')[0])}</b> · ${esc(dLabel(ev.due))} ${esc(ev.due.slice(11, 16))} · <span class="warnc">${d === 1 ? 'завтра' : `через ${d} дн.`}</span>${evs.length > 1 ? ` · ещё ${evs.length - 1}` : ''}`, evs.length > 1 ? 'data-act="list" data-k="events"' : `data-act="open" data-id="${ev.id}"`)); }
  const hot = items().filter((it) => isOpen(it) && quad(it, t) === 1 && (+it.snz || 0) <= Date.now());
  if (hot.length) h.push(linkRow('🔥', `Горит: <b>${hot.length}</b>${hot.filter((it) => it.due && dBetween(t, it.due) < 0).length ? ` · <span class="errc">просрочено ${hot.filter((it) => it.due && dBetween(t, it.due) < 0).length}</span>` : ''}`, 'data-act="go" data-v="matrix"'));
  const pay = payments(7);
  if (pay.length) h.push(linkRow('💳', `Платёж: ${esc(dueLabel(pay[0].due).txt)} · ${esc(pay[0].t.slice(0, 34))}${pay.length > 1 ? ` · ещё ${pay.length - 1} за неделю` : ''}`, 'data-act="list" data-k="pay"'));
  const wt = items().filter((it) => isTodo(it) && it.wait && hiddenNow(it, t) === 'wait');
  if (wt.length) h.push(linkRow('⏳', `Жду ответа: <b>${wt.length}</b>`, 'data-act="list" data-k="wait"'));
  const c = (S.systems || {}).content, lt = (S.counters || {}).letters;
  const lettersDone = !lt || cnt('letters') >= (+lt.target || 5);
  if (c && c.waiting && lettersDone) h.push(linkRow('🎬', `Ждут проверки: <b>${c.waiting}</b> роликов${c.scripts ? `, ${c.scripts} сценариев` : ''}`, 'data-act="list" data-k="content"'));
  const inb = inboxItems().length;
  if (inb) h.push(linkRow('📥', `Входящие без блока: <b>${inb}</b>`, 'data-act="go" data-v="inbox"'));
  return h.length ? `<div class="card links">${h.join('')}</div>` : '';
}
function notNow() {
  const t = nowP().date, ts = items().filter(isTodo);
  return {
    sys: isSat(t) ? [] : ts.filter((it) => it.sys && !isPaused(it)),
    later: ts.filter((it) => it.later && !isPaused(it)),
    q4: ts.filter((it) => isOpen(it) && quad(it, t) === 4),
    paused: blocks().filter((b) => b.paused),
    rules: (((S.texts || {}).rules || {}).list || []).filter((r) => /только по субботам|не переписываю|^не /i.test(r)),
  };
}
function notNowLine() {
  const n = notNow(), p = [];
  if (n.sys.length) p.push(`системы — по субботам (${n.sys.length})`);
  n.paused.forEach((b) => p.push(`${b.name.split(' (')[0]} — пауза`));
  if (n.later.length) p.push(`потом (${n.later.length})`);
  if (n.q4.length) p.push(`не важно (${n.q4.length})`);
  return p.join(' · ');
}
function oporaLine() {
  const cp = ((S.texts || {}).compass || {}).sections || [], mantra = ((S.texts || {}).mantra || {}).list || [];
  const head = cp[0] && cp[0].lines[0] ? cp[0].lines[0] : (mantra[0] || '');
  const nn = notNowLine();
  return `<div class="card opora1" data-act="go" data-v="opora"><div class="o-h">🧭 Опора<span class="faint" style="margin-left:auto">›</span></div>${head ? `<div class="o-t">${esc(head)}</div>` : ''}${nn ? `<div class="o-n">🚫 Не делаю сейчас: ${esc(nn)}</div>` : ''}</div>`;
}
function vNow() {
  const t = nowP().date;
  const doneToday = items().filter((it) => it.st === 'done' && it.done_at && fmtDate(it.done_at) === t);
  return heroCard() + myDayCard() + linksCard() + `<div class="rail-hide">${oporaLine()}</div>` +
    (doneToday.length ? `<details class="card" data-k="doneToday" ${det('doneToday', false)}><summary>Сделано сегодня · ${doneToday.length}</summary>${list(doneToday, '', { noq: true })}</details>` : '');
}
function deadlinesCard(days = 7) {
  const t = nowP().date;
  const arr = items().filter((it) => isOpen(it) && it.due && dBetween(t, it.due) <= days).sort((a, b) => (a.due < b.due ? -1 : 1));
  if (!arr.length) return '';
  return `<div class="card"><h3>Сроки на неделю<span class="r">${arr.length}</span></h3>${arr.map((it) => { const d = dBetween(t, it.due); const cls = d < 0 ? 'over' : d === 0 ? 'today' : ''; return `<div class="tl-day" data-act="open" data-id="${it.id}"><div class="tl-d ${cls}">${d < 0 ? 'просрочено' : d === 0 ? 'сегодня' : esc(dLabel(it.due))}${it.due.length > 10 ? '<br>' + esc(it.due.slice(11, 16)) : ''}</div><div class="tl-t">${esc(it.t)}<div class="small faint">${bchip(it.b)}</div></div></div>`; }).join('')}</div>`;
}
/* Опора: разделы заметки «Я опять нафиг в путанице» дословно + «Не делаю сейчас» + мантра и правила из Notion. */
function oporaBody() {
  const tx = S.texts || {}, mantra = (tx.mantra || {}).list || [], rules = (tx.rules || {}).list || [], relief = (tx.relief || {}).list || [];
  const cp = tx.compass || {}, secs = cp.sections || [];
  const goals = Object.values(S.goals || {}).filter((g) => !g.del).sort((a, b) => (a.ord || 9) - (b.ord || 9));
  const known = /^(базовая логика|цели|действия|деньги)/i;
  const head = secs[0] && !known.test(secs[0].h) ? secs[0] : null;
  const titles = items().filter((it) => !it.del).map((it) => (it.t || '').toLowerCase().slice(0, 15));
  const body = secs.filter((x) => x !== head && x.lines.length && !/^действия/i.test(x.h))
    .map((x) => Object.assign({}, x, { lines: /^деньги/i.test(x.h) ? x.lines.filter((l) => !titles.includes(l.toLowerCase().slice(0, 15))) : x.lines }))
    .filter((x) => x.lines.length);
  const noteGoals = secs.some((x) => /^цели/i.test(x.h));
  const ul = (arr) => `<ul class="rules">${arr.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`;
  const n = notNow();
  const nn = [];
  n.rules.forEach((r) => nn.push(`<li>${esc(r)}</li>`));
  n.paused.forEach((b) => nn.push(`<li>${esc(b.emoji + ' ' + b.name)} — на паузе</li>`));
  const grp = (title, arr) => arr.length ? `<details data-k="nn-${title}" ${det('nn-' + title, false)}><summary class="small">${esc(title)} · ${arr.length}</summary>${list(arr, '', { noq: true })}</details>` : '';
  return `${head ? `<div class="whyhead">${esc(head.h)}${head.lines.length ? '<br><b>' + esc(head.lines.join(' ')) + '</b>' : ''}</div>` : ''}
    ${body.map((x) => `<div class="sec-t">${esc(x.h)}</div>${ul(x.lines)}`).join('')}
    ${!noteGoals && goals.length ? `<div class="sec-t">Цели</div><ol class="goals">${goals.map((g) => `<li>${esc(g.t)}</li>`).join('')}</ol>` : ''}
    <div class="sec-t">🚫 Не делаю сейчас</div>${nn.length ? `<ul class="rules">${nn.join('')}</ul>` : ''}
    ${grp('Системы — только по субботам', n.sys)}${grp('Потом', n.later)}${grp('Не важно и не срочно', n.q4)}
    ${relief.length ? `<div class="sec-t">Что сделает жизнь легче</div>${ul(relief)}` : ''}
    ${mantra.length ? `<div class="sec-t">Мантра</div><div class="mantra">${mantra.map((p) => `<p>${esc(p)}</p>`).join('')}</div>` : ''}
    ${rules.length ? `<div class="sec-t">Правила</div>${ul(rules)}` : ''}
    ${cp.note ? `<div class="small faint" style="margin-top:10px"><span class="lnk" data-act="go" data-v="note" data-a="${esc(cp.note)}">Заметка целиком</span> · изменена ${fmtTs(cp.mod)} · правь в Заметках, сюда подтянется само</div>` : ''}`;
}
function vOpora() { return `<button class="back" data-act="go" data-v="now">‹ Сейчас</button><div class="h1">🧭 Опора</div><div class="sub">Когда туман: перечитай и сделай одно действие из «Сейчас».</div><div class="card why">${oporaBody()}</div>`; }
function railNow() {
  if (VIEW === 'matrix' || VIEW === 'triage') return '';
  const c = (S.systems || {}).content;
  const cont = c && c.waiting ? `<div class="card"><h3>Ждут твоих рук</h3><div class="small"><b>${c.waiting}</b> роликов${c.scripts ? `, <b>${c.scripts}</b> сценариев` : ''} ждут проверки<div class="faint">${esc((c.list || []).slice(0, 8).join(', '))}${(c.list || []).length > 8 ? '…' : ''}</div></div></div>` : '';
  return deadlinesCard(7) + `<details class="card why" data-k="why" ${det('why', true)}><summary>🧭 Опора и «не делаю сейчас»</summary>${oporaBody()}</details>` + cont;
}

/* ================= фокус: одна задача, таймер ================= */
let FOCUS = null, focusTick = null, wakeLock = null;
try { FOCUS = JSON.parse(LS.get('kompas_focus', 'null')); } catch (e) { FOCUS = null; }
function startFocus(id, mins) { FOCUS = { id, start: Date.now(), dur: (mins || 25) * 60000 }; LS.set('kompas_focus', JSON.stringify(FOCUS)); paintFocus(); }
function stopFocus() { FOCUS = null; LS.del('kompas_focus'); clearInterval(focusTick); const el = $('#focus'); if (el) el.remove(); if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; } }
function paintFocus() {
  if (!FOCUS || !S) return;
  const it = (S.items || {})[FOCUS.id]; if (!it || it.st === 'done') { stopFocus(); return; }
  let el = $('#focus'); if (!el) { el = document.createElement('div'); el.id = 'focus'; document.body.appendChild(el); }
  const b = blk(it.b);
  el.innerHTML = `<div class="f-in"><div class="f-b">${b ? esc(b.emoji + ' ' + bname(b.id)) : 'Фокус'}</div><div class="f-t">${esc(it.t)}</div>${it.n ? `<div class="f-n">${md(it.n)}</div>` : ''}<div class="f-time" id="ftime"></div><div class="f-d">${[25, 50, 90].map((m) => `<button class="chip ${FOCUS.dur === m * 60000 ? 'on' : ''}" data-act="fdur" data-m="${m}">${m} мин</button>`).join('')}</div><div class="f-a"><button class="btn ok" data-act="fdone">✓ Сделал</button><button class="btn" data-act="fstop">Выйти</button></div><div class="small faint">Телефон не гаснет, пока открыт фокус. Остальное подождёт.</div></div>`;
  const tick = () => { const left = FOCUS.start + FOCUS.dur - Date.now(), e = $('#ftime'); if (!e) return; if (left <= 0) { e.textContent = 'Время вышло'; e.classList.add('over'); if (!FOCUS.buzz) { FOCUS.buzz = 1; try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch (x) { /* */ } } return; } const m = Math.floor(left / 60000), sec = Math.floor(left % 60000 / 1000); e.textContent = `${m}:${String(sec).padStart(2, '0')}`; };
  tick(); clearInterval(focusTick); focusTick = setInterval(tick, 1000);
  if ('wakeLock' in navigator && !wakeLock && document.visibilityState === 'visible') navigator.wakeLock.request('screen').then((w) => { wakeLock = w; w.addEventListener('release', () => { if (wakeLock === w) wakeLock = null; }); }).catch(() => {});
}

/* ================= матрица ================= */
function filterChips() {
  return `<div class="chips scroll" style="margin-bottom:12px"><button class="chip ${!FILTER ? 'on' : ''}" data-act="filter" data-b="">Все</button>${blocks().filter((b) => !b.paused).map((b) => `<button class="chip ${FILTER === b.id ? 'on' : ''}" data-act="filter" data-b="${b.id}">${esc(b.emoji)} ${esc(b.name.split(' (')[0].split(':')[0])}</button>`).join('')}</div>`;
}
function triageQueue() {
  const t = nowP().date, wk = Date.now() - 7 * 864e5;
  const q = items().filter((it) => isOpen(it, t) && it.today !== t && (+it.rv || 0) < wk && quad(it, t) !== 1 && !(it.b === 'fin' && it.due));
  const ord = { 4: 0, 3: 1, 2: 2 };
  return q.sort((x, y) => ord[quad(x, t)] - ord[quad(y, t)] || (x.c || 0) - (y.c || 0));
}
function vMatrix() {
  const t = nowP().date, ud = UD();
  const all = items().filter((it) => isOpen(it) && (!FILTER || it.b === FILTER || (blk(it.b) || {}).parent === FILTER));
  const by = { 1: [], 2: [], 3: [], 4: [] };
  all.forEach((it) => by[quad(it, t)].push(it));
  Object.values(by).forEach(sortScore);
  const later = (it) => it.due && dBetween(t, it.due) > ud;
  const tq = triageQueue().length;
  const panel = (q) => {
    const now = q === 2 ? by[q].filter((it) => !later(it)) : by[q], dated = q === 2 ? by[q].filter(later) : [];
    return `<div class="qp q${q}" id="qp${q}" data-q="${q}"><h4><span class="qdot q${q}"></span>${QN[q]}<span class="faint small" style="margin-left:auto">${by[q].length}</span></h4><div class="qd">${QD[q]}</div>${list(now, q === 4 ? 'Пусто, и это хорошо' : dated.length ? 'Без срока — пусто' : 'Пусто', { drag: true, noq: true })}${dated.length ? `<details data-k="mx-dated" ${det('mx-dated', false)}><summary class="small">📅 Со сроком позже · ${dated.length}</summary>${list(dated, '', { drag: true, noq: true })}</details>` : ''}<input class="qadd" data-q="${q}" placeholder="+ задача сюда (Enter)"></div>`;
  };
  return `<div class="h1">Матрица</div><div class="sub">Важно = двигает к целям. Срочно = срок ближе ${ud} дн. или «в мои 3». Скрыто: «Потом», «Жду», системы в будни.</div>` +
    (tq ? `<button class="tribtn" data-act="go" data-v="triage">🧹 Разобрать по одной · ${tq}<span class="faint small">оставить, потом или не делаю</span></button>` : '') + filterChips() +
    `<div class="qtiles">${[1, 2, 3, 4].map((q) => `<button class="qt q${q}" data-act="scrollq" data-q="${q}"><b>${by[q].length}</b><span>${QN[q]}</span></button>`).join('')}</div>` +
    `<div class="qgrid">${[1, 2, 3, 4].map(panel).join('')}</div>`;
}

/* ================= разбор по одной ================= */
let TRI = null;
function vTriage() {
  if (!TRI) TRI = { ids: triageQueue().map((it) => it.id), i: 0, n: { keep: 0, later: 0, drop: 0, pin: 0, done: 0 } };
  while (TRI.i < TRI.ids.length) { const it = S.items[TRI.ids[TRI.i]]; if (it && isTodo(it)) break; TRI.i++; }
  const total = TRI.ids.length;
  if (TRI.i >= total) {
    const n = TRI.n;
    return `<button class="back" data-act="trexit">‹ Матрица</button><div class="h1">🧹 Готово</div><div class="card"><div style="font-size:17px;font-weight:650">В голове стало чище.</div><div class="muted" style="margin-top:6px">Оставил ${n.keep} · в мои 3: ${n.pin} · потом: ${n.later} · не делаю: ${n.drop} · уже сделано: ${n.done}</div><button class="btn pri" data-act="trexit" style="margin-top:12px">К матрице</button></div>`;
  }
  const it = S.items[TRI.ids[TRI.i]], t = nowP().date, q = quad(it, t), dl = dueLabel(it.due), b = blk(it.b);
  return `<button class="back" data-act="trexit">‹ Матрица</button><div class="h1">🧹 Разбор · ${TRI.i + 1} из ${total}</div><div class="sub">Одна задача — одно решение. Не думай долго: первое честное.</div>
    <div class="bar" style="margin-bottom:14px"><i style="width:${Math.round(TRI.i / total * 100)}%"></i></div>
    <div class="card tri q${q}"><div class="small muted">${b ? esc(b.emoji + ' ' + bname(b.id)) : 'Входящие'} · ${QN[q]}${dl ? ' · ' + esc(dl.txt) : ''}</div><div class="tri-t">${esc(it.t)}</div>${it.n ? `<div class="small muted">${esc(it.n.slice(0, 200))}</div>` : ''}</div>
    <div class="trigrid"><button class="btn ok" data-act="tri" data-r="keep">✓ Оставить<small>важно, сделаю</small></button><button class="btn" data-act="tri" data-r="pin">📌 В мои 3<small>сегодня</small></button><button class="btn" data-act="tri" data-r="later">💤 Потом<small>убрать с глаз</small></button><button class="btn red" data-act="tri" data-r="drop">🚫 Не делаю<small>честно отпустить</small></button></div>
    <div class="rowf" style="justify-content:center;margin-top:10px"><button class="btn sm" data-act="tri" data-r="done">Уже сделано</button><button class="btn sm" data-act="tri" data-r="skip">Пропустить</button><button class="btn sm" data-act="open" data-id="${it.id}">Изменить</button></div>`;
}
function triAct(r) {
  const it = S.items[TRI.ids[TRI.i]]; if (!it) return;
  const t = nowP().date;
  if (r === 'keep') setItem(it.id, { rv: Date.now() });
  if (r === 'pin') { if (pinned(t).length >= 3) { toast('В твоих 3 уже 3 задачи'); return; } setItem(it.id, { today: t, rv: Date.now() }); }
  if (r === 'later') setItem(it.id, { later: 1, rv: Date.now() });
  if (r === 'drop') setItem(it.id, { st: 'drop', rv: Date.now(), done_at: Date.now() });
  if (r === 'done') setItem(it.id, { st: 'done', done_at: Date.now() });
  if (TRI.n[r] !== undefined) TRI.n[r]++;
  TRI.i++; render();
}

/* ================= блоки ================= */
function vBlocks() {
  const t = nowP().date, wk = Date.now() - 7 * 864e5;
  const goals = Object.values(S.goals || {}).filter((g) => !g.del).sort((a, b) => (a.ord || 9) - (b.ord || 9));
  const inb = inboxItems();
  return `<div class="h1">Блоки жизни</div>` +
    (inb.length ? `<div class="banner info"><div style="flex:1">Во «Входящих» ${inb.length}: задачи без блока.</div><button data-act="go" data-v="inbox">Разобрать</button></div>` : '') +
    (goals.length ? `<div class="card"><h3>Цели<span class="r"><button class="btn sm" data-act="goals">Изменить</button></span></h3><ol class="goals">${goals.map((g) => `<li>${esc(g.t)}</li>`).join('')}</ol></div>` : '') +
    `<div class="bgrid">${blocks().map((b) => {
      const its = items().filter((it) => it.b === b.id);
      const open = its.filter(isOpen), hot = open.filter((it) => quad(it, t) === 1).length, imp = open.filter((it) => quad(it, t) === 2).length;
      const done7 = its.filter((it) => it.st === 'done' && (+it.done_at || 0) > wk).length;
      return `<button class="bcard${b.parent ? ' sub' : ''}" style="--bc:${esc(b.color || '#555')}" data-act="go" data-v="block" data-a="${b.id}"><div class="bn">${esc(b.emoji)} ${esc(b.name)}${b.paused ? ' <span class="tag">пауза</span>' : ''}</div><div class="bg">${esc(b.goal || '')}</div><div class="bs">${hot ? `<span class="errc">горит <b>${hot}</b></span>` : ''}<span>важное <b>${imp}</b></span><span>открыто <b>${open.length}</b></span><span>сделано за 7 дн. <b>${done7}</b></span></div></button>`;
    }).join('')}</div>`;
}
function vBlock() {
  const b = blk(ARG); if (!b) { VIEW = 'blocks'; return vBlocks(); }
  const t = nowP().date, its = items().filter((it) => it.b === b.id);
  const open = sortScore(its.filter((it) => !it.del && it.st !== 'done' && it.st !== 'drop' && !it.rec));
  const byq = { 1: [], 2: [], 3: [], 4: [] }; open.forEach((it) => byq[quad(it, t)].push(it));
  const rec = its.filter((it) => it.rec && !it.del);
  const done = its.filter((it) => it.st === 'done').sort((a, b2) => (b2.done_at || 0) - (a.done_at || 0));
  const notes = Object.values(S.notes || {}).filter((n) => !n.del && n.b === b.id);
  return `<button class="back" data-act="go" data-v="blocks">‹ Блоки</button><div class="h1">${esc(b.emoji)} ${esc(b.name)}</div>
    <div class="card"><h3>Цель блока</h3><textarea class="goal-ta" data-act="bgoal" data-id="${b.id}" placeholder="Зачем этот блок и какая цифра = успех">${esc(b.goal || '')}</textarea>
    <div class="sw"><div>Задачи блока важны по умолчанию</div><button class="tog ${b.imp ? 'on' : ''}" data-act="btog" data-id="${b.id}" data-f="imp"></button></div>
    <div class="sw"><div>Пауза (скрыть из «Сейчас» и матрицы)</div><button class="tog ${b.paused ? 'on' : ''}" data-act="btog" data-id="${b.id}" data-f="paused"></button></div></div>
    <div class="card"><h3>Задачи<span class="r">${open.length}</span></h3><input class="qadd" data-b="${b.id}" placeholder="+ задача в этот блок (Enter)" style="margin:0 0 6px">
    ${[1, 2, 3, 4].filter((q) => byq[q].length).map((q) => `<div class="sec-t"><span class="qdot q${q}"></span>${QN[q]} · ${byq[q].length}</div>${list(byq[q], '', { nob: true, noq: true })}`).join('') || '<div class="empty">Открытых задач нет</div>'}</div>
    ${rec.length ? `<div class="card"><h3>Каждый день</h3>${list(rec, '', { nob: true, noq: true })}</div>` : ''}
    ${notes.length ? `<div class="card"><h3>Заметки блока</h3>${notes.map(noteRow).join('')}</div>` : ''}
    ${done.length ? `<details class="card"><summary>Сделано · ${done.length}</summary>${list(done.slice(0, 40), '', { nob: true, noq: true })}</details>` : ''}`;
}

/* ================= день ================= */
function pausedText(t) { const b = blk(classify(t)); return !!(b && (b.paused || (blk(b.parent) || {}).paused)); }
function vDay() {
  const today = nowP().date, day = DAYV || today, isToday = day === today, { hm } = nowP(), cr = isToday ? curRow(hm) : { row: null };
  const rs = rows();
  const tl = rs.map((r, i) => {
    const on = chk('row:' + r.id, day);
    const end = r.to || (rs[(i + 1) % rs.length] || {}).from || '';
    const past = isToday && !(cr.row && cr.row.id === r.id) && m2(end) !== null && m2(end) > m2(r.from) && m2(end) <= m2(hm);
    const lst = (r.list || []).filter((x) => !pausedText(x.t)).map((x) => { const o = chk('sch:' + x.id, day); return `<div class="subi${o ? ' on' : ''}" data-act="chk" data-k="sch:${x.id}" data-day="${day}"><span class="ck${o ? ' on' : ''}"></span>${esc(x.t)}</div>`; }).join('');
    return `<div class="trow${cr.row && cr.row.id === r.id ? ' now' : ''}${past ? ' past' : ''}"><div class="tm">${esc(r.from)}${end ? '–' + esc(end) : ''}</div><div class="tt"><div class="t"><span class="ck${on ? ' on' : ''}" data-act="chk" data-k="row:${r.id}" data-day="${day}" style="cursor:pointer"></span><span>${esc(r.t)}</span></div>${lst ? `<div class="sublist">${lst}</div>` : ''}</div></div>`;
  }).join('');
  const recs = items().filter((it) => it.rec && !it.del && !isPaused(it) && !pausedText(it.t));
  const doneDay = items().filter((it) => it.st === 'done' && it.done_at && fmtDate(it.done_at) === day);
  const rv = (dayRec(day).review || {}).t || '';
  const week = [];
  for (let i = 6; i >= 0; i--) { const d = addD(today, -i), v = cnt('letters', d), tg = +((S.counters || {}).letters || {}).target || 5; week.push(`<div class="${v >= tg ? 'goal' : ''}"><span>${v}</span><i style="height:${Math.min(100, v / tg * 100)}%"></i><span>${WD[new Date(d + 'T12:00:00Z').getUTCDay()]}</span></div>`); }
  const evening = isToday && m2(hm) >= 18 * 60;
  const review = `<div class="card"><h3>Итог дня</h3><textarea class="ta" data-act="review" data-day="${day}" placeholder="Одна-две строки: что сделал, что понял">${esc(rv)}</textarea>
    <div class="small faint" style="margin-top:6px">Письма: ${cnt('letters', day)} · ответили: ${cnt('replies', day)} · задач закрыто: ${doneDay.length}</div></div>`;
  return `<div class="dnav"><button class="btn sm" data-act="dnav" data-d="-1">‹</button><div class="d">${isToday ? 'Сегодня, ' : ''}${esc(dLabel(day))}</div><button class="btn sm" data-act="dnav" data-d="1" ${isToday ? 'disabled' : ''}>›</button></div>
    ${evening ? review + myDayCard(addD(today, 1)) : ''}
    <div class="card"><h3>Расписание${(S.schedule || {}).src === 'notion' ? ' · из Notion' : ''}<span class="r"><button class="btn sm" data-act="sched">Изменить</button></span></h3>${tl || '<div class="empty">Расписания нет</div>'}</div>
    ${evening ? '' : review}
    ${recs.length ? `<details class="card" data-k="recs" ${det('recs', false)}><summary>Каждый день по блокам · ${recs.filter((it) => chk('it:' + it.id, day)).length} из ${recs.length}</summary>${recs.map((it) => { const o = chk('it:' + it.id, day); return `<div class="subi${o ? ' on' : ''}" data-act="chk" data-k="it:${it.id}" data-day="${day}" style="padding:4px 0"><span class="ck${o ? ' on' : ''}"></span>${esc(it.t)}</div>`; }).join('')}</details>` : ''}
    ${doneDay.length ? `<details class="card" data-k="doneDay" ${det('doneDay', false)}><summary>Закрыто за день · ${doneDay.length}</summary>${list(doneDay, '', { noq: true })}</details>` : ''}
    <div class="card"><h3>Письма за неделю</h3><div class="week">${week.join('')}</div></div>`;
}

/* ================= заметки ================= */
function noteRow(n, mirror) {
  const body = (n.body || '').replace(/^#.*\n?/, '').replace(/[#*\-\[\]]/g, '').trim();
  return `<div class="nl" data-act="go" data-v="note" data-a="${esc(n.id)}"><div style="font-size:18px">${mirror ? (n.src === 'notion' ? '📓' : '🗒') : (n.pin ? '📌' : '📝')}</div><div style="flex:1;min-width:0"><div class="nt">${esc(n.title || 'Без названия')}</div><div class="np">${esc(body.slice(0, 160))}</div><div class="small faint">${mirror ? `только чтение · изменено ${fmtTs(n.mod)}` : (blk(n.b) ? esc(blk(n.b).emoji + ' ' + blk(n.b).name) + ' · ' : '') + fmtTs(n.u)}</div></div></div>`;
}
function vNotes() {
  const own = Object.values(S.notes || {}).filter((n) => !n.del).sort((a, b) => (b.pin ? 1 : 0) - (a.pin ? 1 : 0) || (b.u || 0) - (a.u || 0));
  const mir = Object.values(S.mirror || {}).filter((n) => !n.del).sort((a, b) => (b.mod || 0) - (a.mod || 0));
  return `<div class="h1">Заметки</div><div class="card"><h3>Мои заметки<span class="r"><button class="btn sm" data-act="newnote">+ Заметка</button></span></h3>${own.length ? own.map((n) => noteRow(n)).join('') : '<div class="empty">Пока пусто. Пиши сюда мысли, планы, списки: «- [ ]» становится галочкой.</div>'}</div>
    <div class="card"><h3>Из Notion и Заметок Apple<span class="r small faint">обновляются сами</span></h3>${mir.length ? mir.map((n) => noteRow(n, true)).join('') : '<div class="empty">Ещё не подтянулись</div>'}</div>`;
}
function inline(s) { return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'); }
function md(text, editable) {
  return String(text || '').split('\n').map((ln, i) => {
    let m;
    if (/^\s*(—{3,}|-{3,}|_{3,})\s*$/.test(ln)) return '<hr>';
    if ((m = ln.match(/^(#{1,4})\s+(.*)/))) { const l = m[1].length + 1; return `<h${l} class="mh">${inline(m[2])}</h${l}>`; }
    if ((m = ln.match(/^(\s*)- \[( |x)\]\s?(.*)/i))) { const on = m[2].toLowerCase() === 'x'; return `<div class="li cb${on ? ' on' : ''}" style="padding-left:${m[1].length * 8}px" ${editable ? `data-act="mdchk" data-line="${i}"` : ''}><span class="ck${on ? ' on' : ''}"></span><span class="tx">${inline(m[3])}</span></div>`; }
    if ((m = ln.match(/^(\s*)[-•]\s+(.*)/))) return `<div class="li" style="padding-left:${m[1].length * 8}px"><span class="bu">•</span><span>${inline(m[2])}</span></div>`;
    if ((m = ln.match(/^(\s*)(\d+)[.)]\s+(.*)/))) return `<div class="li" style="padding-left:${m[1].length * 8}px"><span class="bu">${m[2]}.</span><span>${inline(m[3])}</span></div>`;
    if (!ln.trim()) return '<div class="gap"></div>';
    return `<p>${inline(ln)}</p>`;
  }).join('');
}
let NOTE_PREVIEW = false;
function vNote() {
  const own = (S.notes || {})[ARG], mir = (S.mirror || {})[ARG];
  if (mir) return `<button class="back" data-act="go" data-v="notes">‹ Заметки</button><div class="h1">${esc(mir.title)}</div><div class="sub">Только чтение. Правь в ${mir.src === 'notion' ? 'Notion' : 'Заметках Apple'}, сюда подтянется само (изменено ${fmtTs(mir.mod)}).</div><div class="card md">${md(mir.body)}</div>`;
  if (!own || own.del) { VIEW = 'notes'; return vNotes(); }
  return `<button class="back" data-act="go" data-v="notes">‹ Заметки</button>
    <div class="rowf" style="margin-bottom:6px"><select class="in" data-act="nblock" style="max-width:240px"><option value="">Без блока</option>${blocks().map((b) => `<option value="${b.id}" ${own.b === b.id ? 'selected' : ''}>${esc(b.emoji + ' ' + b.name)}</option>`).join('')}</select>
    <button class="btn sm" data-act="npin">${own.pin ? '📌 Откреплено' : '📌 Закрепить'}</button><button class="btn sm" data-act="nprev">${NOTE_PREVIEW ? '✎ Править' : '👁 Просмотр'}</button><button class="btn sm red" data-act="ndel">Удалить</button></div>
    <input class="ntitle" data-act="ntitle" value="${esc(own.title || '')}" placeholder="Название">
    ${NOTE_PREVIEW ? `<div class="md">${md(own.body, true)}</div>` : `<textarea class="nbody" data-act="nbody" placeholder="Пиши. # заголовок, - пункт, - [ ] галочка, **жирный**">${esc(own.body || '')}</textarea>`}`;
}

/* ================= входящие ================= */
function vInbox() {
  const arr = inboxItems().sort((a, b) => (b.c || 0) - (a.c || 0));
  return `<div class="h1">Входящие</div><div class="sub">Всё, что без блока. Разбор: одно нажатие на блок. Новое движок разбирает сам за минуту, неясное оставляет тебе.</div>
    <div class="card">${arr.length ? arr.map((it) => `${itemRow(it)}<div class="chips" style="margin:0 0 10px 32px">${blocks().filter((b) => !b.paused).map((b) => `<button class="chip" data-act="setb" data-id="${it.id}" data-b="${b.id}">${esc(b.emoji)} ${esc(b.name.split(' (')[0].split(':')[0])}</button>`).join('')}</div>`).join('') : '<div class="empty">Пусто. Всё разложено по блокам.</div>'}</div>`;
}

/* ================= настройки ================= */
function vSettings() {
  const s = S.settings || {}, eng = S.engine || {}, h = eng.health || {}, cl = (S.systems || {}).claude, my = (S.push || {})[DEV];
  const hl = (k, name) => { const x = h[k]; if (!x) return `<div class="k">${name}</div><div class="faint">нет данных</div>`; return `<div class="k">${name}</div><div class="${x.ok ? 'okc' : 'errc'}">${x.ok ? '✓' : '✕'} ${esc(x.err || (x.mod ? 'изменено ' + fmtTs(x.mod) : 'работает'))}</div>`; };
  const pushes = (((S.texts || {}).lastpush || {}).list || []).slice(0, 6);
  const devs = Object.entries(S.push || {}).filter(([, v]) => !v.del);
  const tokOk = !!token();
  const link = location.origin + location.pathname + '#k=' + KEY;
  return `<div class="h1">Настройки</div>
  <div class="card" id="token"><h3>Запись с устройств ${tokOk ? '<span class="okc r">подключена</span>' : '<span class="warnc r">не подключена</span>'}</h3>
    ${tokOk ? `<div class="small muted">Токен записи хранится внутри зашифрованных данных и сам приходит на все твои устройства.${lastErr === 'token' ? ' <b class="errc">GitHub сейчас его не принимает: создай новый и вставь ниже.</b>' : ''}</div>` : `<div class="small">Один раз на все устройства:<br>1) Открой <a href="${TOKEN_URL}" target="_blank" rel="noopener">страницу нового токена GitHub</a> (войди как chagagagaga).<br>2) Repository access: <b>Only select repositories</b> → <b>kompas</b>.<br>3) Permissions → Repository → <b>Contents: Read and write</b>. Срок: <b>No expiration</b> или год.<br>4) Generate token → скопируй → вставь сюда.</div>`}
    <div class="rowf" style="margin-top:10px"><input class="in" id="tokin" type="password" autocomplete="off" placeholder="github_pat_…"><button class="btn pri" data-act="savetok">Сохранить</button></div></div>
  <div class="card"><h3>Уведомления</h3>
    <div class="sw"><div>На этом устройстве<div class="small faint">${esc(devName())}${my && my.on ? ' · включены' : ''}</div></div>${my && my.on ? `<button class="btn sm" data-act="testpush">Проверить</button>` : `<button class="btn sm pri" data-act="pushon">Включить</button>`}</div>
    ${isIOS && !standalone ? '<div class="small warnc" style="padding:6px 0">На iPhone уведомления работают только из приложения на экране «Домой»: Поделиться → «На экран Домой», открой Компас оттуда и нажми «Включить».</div>' : ''}
    <div class="sw"><div>Утром: план дня</div><input class="in" style="width:132px" type="time" data-act="set" data-f="morning" value="${esc(s.morning || '07:00')}"></div>
    <div class="sw"><div>Начало каждого блока расписания</div><button class="tog ${s.notify_rows !== 0 ? 'on' : ''}" data-act="stog" data-f="notify_rows"></button></div>
    <div class="sw"><div>Сроки: накануне, в день и за час</div><button class="tog ${s.notify_due !== 0 ? 'on' : ''}" data-act="stog" data-f="notify_due"></button></div>
    <div class="sw"><div>Вечером: итог дня</div><input class="in" style="width:132px" type="time" data-act="set" data-f="evening" value="${esc(s.evening || '22:30')}"></div>
    <div class="sw"><div>Тишина</div><div class="rowf" style="flex-wrap:nowrap;align-items:center;gap:6px"><input class="in" style="width:112px" type="time" data-act="set" data-f="quiet_from" value="${esc(s.quiet_from || '23:00')}"><span class="faint">–</span><input class="in" style="width:112px" type="time" data-act="set" data-f="quiet_to" value="${esc(s.quiet_to || '07:00')}"></div></div>
    ${devs.length ? `<div class="small faint" style="margin-top:8px">Устройства: ${devs.map(([k, v]) => `${esc(v.name || k)}${v.on ? '' : ' (выкл)'}`).join(', ')}</div>` : ''}
    ${pushes.length ? `<div class="sec-t">Последние уведомления</div>${pushes.map((p) => `<div class="small" style="padding:3px 0"><span class="faint">${fmtTs(p.at)}</span> ${esc(p.t)}</div>`).join('')}` : ''}</div>
  <div class="card"><h3>Подключить другое устройство</h3><div class="small muted">Открой эту ссылку на телефоне или ноутбуке. В ней ключ: никому не пересылай.</div>
    <div class="rowf" style="margin-top:8px"><button class="btn" data-act="copylink">Скопировать ссылку</button><button class="btn" data-act="qr">Показать QR</button></div><div id="qrbox" style="margin-top:8px"></div>
    <div class="small faint" style="margin-top:6px">${esc(link.slice(0, 48))}…</div></div>
  <div class="card"><h3>Состояние системы</h3><div class="kv">
    <div class="k">Движок на мини</div><div class="${eng.u && Date.now() - eng.u < 50 * 60000 ? 'okc' : 'errc'}">${eng.u ? 'был ' + ago(eng.u) : 'не запускался'}</div>
    ${hl('notion', 'Notion «Жизнь»')}${hl('apple', 'Заметки Apple')}${hl('content', 'Контент-завод')}
    <div class="k">Подписки Claude</div><div>${cl ? `активна №${esc(cl.active)}; ${Object.entries(cl.states || {}).map(([k, v]) => `№${esc(k)} ${v === 'ok' ? '<span class="okc">ok</span>' : `<span class="warnc">${esc(v)}</span>`}`).join(', ')}` : '—'}<div class="small faint">Смена подписки при лимите автоматическая. Разбор входящих ждёт, если лимит у всех: ничего не теряется.</div></div>
    ${eng.claude_err ? `<div class="k">Claude</div><div class="warnc small">${esc(eng.claude_err.slice(0, 160))}</div>` : ''}
    <div class="k">Синхронизация</div><div>${ago(lastSync)}${Object.keys(PEND).length ? ` · ждут отправки: ${Object.keys(PEND).length}` : ''}${lastErr && lastErr !== 'ro' ? ` · <span class="warnc">${esc(lastErr)}</span>` : ''}</div>
    <div class="k">Версия</div><div>${esc(VER)}</div></div></div>
  <div class="card"><h3>Вид и данные</h3>
    <div class="sw"><div>Тема</div><div class="chips">${[['auto', 'Как в системе'], ['dark', 'Тёмная'], ['light', 'Светлая']].map(([k, n]) => `<button class="chip ${LS.get('kompas_theme', 'auto') === k ? 'on' : ''}" data-act="theme" data-t="${k}">${n}</button>`).join('')}</div></div>
    <div class="sw"><div>Срочно, если до срока осталось дней</div><input class="in" style="width:80px" type="number" min="0" max="14" data-act="set" data-f="urgent_days" value="${esc(s.urgent_days ?? 2)}"></div>
    <div class="sw"><div>Скачать всё (расшифрованный JSON, без токена)</div><button class="btn sm" data-act="export">Скачать</button></div>
    <div class="sw"><div>Обновить данные с нуля<div class="small faint">неотправленные правки сохранятся</div></div><button class="btn sm" data-act="hardsync">Обновить</button></div></div>`;
}

/* ================= лист: задача ================= */
let SHEET = null;
function openSheet(html) { const el = $('#sheet'); el.innerHTML = `<div class="bd" data-act="close"></div><div class="pn"><div class="grab"></div>${html}</div>`; el.classList.remove('hidden'); document.body.style.overflow = 'hidden'; }
function closeSheet() { micStop(); const el = $('#sheet'); el.classList.add('hidden'); el.innerHTML = ''; SHEET = null; document.body.style.overflow = ''; render(); }
function qpick(sel) { return `<div class="qpick">${[1, 2, 3, 4].map((q) => `<button class="q${q}${sel === q ? ' on' : ''}" data-act="qset" data-q="${q}"><b>${QN[q]}</b><span>${['важно + срочно', 'важно, не срочно', 'срочно, не важно', 'ни то, ни другое'][q - 1]}</span></button>`).join('')}</div>`; }
function bpick(sel) { return `<div class="chips">${blocks().map((b) => `<button class="chip ${sel === b.id ? 'on' : ''}" data-act="bset" data-b="${b.id}">${esc(b.emoji)} ${esc(b.name.split(' (')[0].split(':')[0])}</button>`).join('')}<button class="chip ${!sel ? 'on' : ''}" data-act="bset" data-b="">📥 Входящие</button></div>`; }
function duePick(due) {
  const t = nowP().date, d = (due || '').slice(0, 10), tm = (due || '').slice(11, 16);
  const quick = [['Сегодня', t], ['Завтра', addD(t, 1)], ['Через неделю', addD(t, 7)], ['Без срока', '']];
  return `<div class="chips" style="margin-bottom:8px">${quick.map(([n, v]) => `<button class="chip ${d === v && (v || !d) ? 'on' : ''}" data-act="dset" data-d="${v}">${n}</button>`).join('')}</div><div class="rowf"><input class="in" type="date" id="fdue" value="${esc(d)}"><input class="in" type="time" id="ftm" value="${esc(tm)}"></div>`;
}
function openItem(id) {
  const it = S.items[id]; if (!it) return;
  SHEET = { kind: 'item', id, d: { t: it.t, b: it.b || '', imp: itemImp(it), urg: it.urg ? 1 : 0, due: it.due || '', today: it.today || '', n: it.n || '', wait: it.wait ? 1 : 0, later: it.later ? 1 : 0, sys: it.sys ? 1 : 0, drop: it.st === 'drop' ? 1 : 0 } };
  SHEET.o = Object.assign({}, SHEET.d);
  paintItemSheet();
}
function stChip(f, label, on) { return `<button class="chip ${on ? 'on' : ''}" data-act="iflag" data-f="${f}">${label}</button>`; }
function paintItemSheet() {
  const s = SHEET, it = S.items[s.id], t = nowP().date, d = s.d;
  const eff = quad(Object.assign({}, it, d, { imp: d.imp, urg: d.urg }), t);
  const auto = !d.urg && eff % 2 === 1 ? (d.due && dBetween(t, d.due) <= UD() ? ` · срочно само: ${esc(dueLabel(d.due).txt)}` : d.today === t ? ' · срочно: в твоих 3' : '') : '';
  const src = it.src === 'notion' ? `Из Notion (${esc(it.grp || 'Жизнь')}). Текст оттуда подтягивается сам, пока ты не поменял его здесь.` : it.src === 'apple' ? `Из Заметок: ${esc(it.grp || '«СРЕДСТВА»')}. Строка пропадёт из заметки = задача уйдёт сама.` :
    [it.raw ? `🎙 Ты сказал: «${esc(it.raw.slice(0, 400))}»` : '', it.tri === 'ai' ? '✨ Claude раскладывает…' : it.ai ? `✨ ${esc(it.ai)}` : it.tri === 'claude' ? 'Блок выбрал Claude.' : ''].filter(Boolean).join('<br>');
  openSheet(`<textarea class="in tin" id="ft" rows="2">${esc(d.t)}</textarea>
    <div class="chips" style="margin-top:10px">${stChip('today', '📌 В мои 3 сегодня', d.today === t)}${stChip('wait', '⏳ Жду ответа', d.wait)}${stChip('later', '💤 Потом', d.later)}${stChip('sys', '🛠 По субботам', d.sys)}${stChip('drop', '🚫 Не делаю', d.drop)}</div>
    ${d.wait ? '<div class="small faint" style="margin-top:4px">Скрыто, пока ждёшь. Поставь срок ниже: в этот день вернётся с напоминанием.</div>' : ''}
    <div class="iq"><div class="sw"><div>Важно<div class="small faint">двигает к цели</div></div><button class="tog ${d.imp ? 'on' : ''}" data-act="iflag" data-f="imp"></button></div>
    <div class="sw"><div>Срочно<div class="small faint">надо сегодня-завтра</div></div><button class="tog ${d.urg ? 'on' : ''}" data-act="iflag" data-f="urg"></button></div>
    <div class="qres q${eff}"><span class="qdot q${eff}"></span>${QN[eff]}<span class="faint small">${auto}</span></div></div>
    <div class="fl">Блок</div>${bpick(d.b)}
    <div class="fl">Срок</div>${duePick(d.due)}
    <div class="fl">Заметка</div><textarea class="ta" id="fn" rows="3" placeholder="Детали, ссылки, - [ ] шаги">${esc(d.n)}</textarea>
    ${src ? `<div class="srcnote">${src}</div>` : ''}${it.why ? `<div class="srcnote">${esc(it.why)}</div>` : ''}
    <div class="sbtns"><button class="btn pri" data-act="isave">Сохранить</button><button class="btn ${it.st === 'done' ? '' : 'ok'}" data-act="idone">${it.st === 'done' ? 'Вернуть в работу' : '✓ Сделано'}</button>${it.st !== 'done' ? `<button class="btn" data-act="focus" data-id="${it.id}">▶ Фокус</button>` : ''}<div class="sp"></div><button class="btn red" data-act="idel">Удалить</button></div>`);
}
function readItemForm() {
  const s = SHEET; if (!s) return;
  const ft = $('#ft'), fn = $('#fn'), fd = $('#fdue'), fm = $('#ftm');
  if (ft) s.d.t = ft.value; if (fn) s.d.n = fn.value;
  if (fd) s.d.due = fd.value ? fd.value + (fm && fm.value ? 'T' + fm.value : '') : '';
}
function saveItem() {
  readItemForm();
  const s = SHEET, it = S.items[s.id], d = s.d;
  const t = d.t.trim(); if (!t) { toast('Пустая задача'); return; }
  d.t = t;
  const o = s.o || {}, patch = {};
  ['t', 'b', 'imp', 'urg', 'due', 'today', 'n', 'wait', 'later', 'sys'].forEach((k) => { if (d[k] !== o[k]) patch[k] = d[k]; });
  if (d.drop !== o.drop) Object.assign(patch, d.drop ? { st: 'drop', done_at: Date.now() } : { st: 'todo', done_at: 0 });
  if (it.tri === 'pending' && 'b' in patch && d.b) patch.tri = 'manual';
  if (Object.keys(patch).length) setItem(s.id, patch);
  closeSheet();
}

/* ================= лист: быстрое добавление ================= */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let REC = null;
const aiOn = () => LS.get('kompas_ai', '1') !== '0';
function openQuick(preset = {}) {
  SHEET = { kind: 'quick', d: Object.assign({ b: '', imp: null, urg: null, due: '' }, preset), touched: {}, more: false };
  openSheet(`<div class="vhead"><b>Скажи или напиши задачу</b><span class="small faint">как говоришь, можно несколько сразу</span></div>
    <div class="vbox"><textarea class="in tin" id="qt" rows="3" placeholder="Например: срочно оплатить интернет, а в пятницу позвонить бухгалтеру"></textarea><button class="mic" data-act="mic" aria-label="Диктовать"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button></div>
    <div class="sw aisw"><div>✨ Разложит Claude<div class="small faint">блок, срочность, срок; несколько дел — разделит</div></div><button class="tog ${aiOn() ? 'on' : ''}" data-act="aitog"></button></div>
    <div class="sbtns" style="margin-top:8px"><button class="btn pri" data-act="qadd">Добавить</button><button class="btn" data-act="qadd" data-more="1">+ ещё</button><div class="sp"></div><button class="btn" data-act="close">Отмена</button></div>
    <div id="qprev"></div>`);
  paintQuickPrev(); setTimeout(() => { const el = $('#qt'); if (el) el.focus(); }, 60);
}
function micPaint() { const b = $('#sheet .mic'); if (b) b.classList.toggle('on', !!REC); }
function micStop() { if (REC) { try { REC.stop(); } catch (e) { /* */ } } REC = null; }
function micToggle() {
  const ta = $('#qt'); if (!ta) return;
  if (REC) { micStop(); micPaint(); return; }
  if (!SR) { ta.focus(); toast('Нажми 🎤 на клавиатуре и говори'); return; }
  let r;
  try { r = new SR(); } catch (e) { ta.focus(); toast('Нажми 🎤 на клавиатуре и говори'); return; }
  r.lang = 'ru-RU'; r.continuous = true; r.interimResults = true;
  const base = ta.value.trim() ? ta.value.trim() + ' ' : '';
  r.onresult = (e) => { let tx = ''; for (let i = 0; i < e.results.length; i++) tx += e.results[i][0].transcript; ta.value = base + tx.trim(); if (SHEET && SHEET.kind === 'quick') paintQuickPrev(); };
  r.onerror = (e) => { if (/not-allowed|service-not-allowed|audio-capture/.test(e.error || '')) { toast('Микрофон недоступен: нажми 🎤 на клавиатуре'); ta.focus(); } };
  r.onend = () => { if (REC === r) REC = null; micPaint(); };
  REC = r;
  try { r.start(); } catch (e) { REC = null; ta.focus(); toast('Нажми 🎤 на клавиатуре и говори'); }
  micPaint();
}
function quickData() {
  const s = SHEET, txt = ($('#qt') || {}).value || '', p = parseQuick(txt);
  const d = Object.assign({}, p);
  ['b', 'imp', 'urg', 'due'].forEach((k) => { if (s.touched[k]) d[k] = s.d[k]; else if (s.d[k] !== null && s.d[k] !== '' && (p[k] === null || p[k] === '')) d[k] = s.d[k]; });
  return d;
}
function paintQuickPrev() {
  const d = quickData(), t = nowP().date;
  const imp = d.imp !== null && d.imp !== undefined ? d.imp : (blk(d.b) || {}).imp ? 1 : 0;
  const q = quad({ imp, urg: d.urg, due: d.due, b: d.b }, t), b = blk(d.b), dl = dueLabel(d.due);
  const ai = aiOn() && !Object.keys(SHEET.touched).length;
  const line = `<div class="qline" data-act="qmore">${ai ? '<span class="faint">Сразу:</span> ' : '→ '}${b ? esc(b.emoji + ' ' + bname(b.id)) : '📥 Входящие'} · <span class="qdot q${q}"></span>${QN[q]}${dl ? ' · ' + esc(dl.txt) : ''} <span class="lnk">${SHEET.more ? 'скрыть' : 'изменить'}</span></div>`;
  const hint = ai ? '<div class="small faint" style="margin-top:6px">✨ За минуту Claude уточнит блок, срочность и срок. Поменяешь сам — оставлю твоё.</div>' : '<div class="small faint" style="margin-top:6px">«!» важно · «!!» срочно и важно · завтра, пт, 05.12, 15:00 · #блок</div>';
  $('#qprev').innerHTML = line + (SHEET.more ? `<div class="fl">Блок</div>${bpick(d.b)}<div class="fl">Квадрант</div>${qpick(q)}<div class="fl">Срок</div>${duePick(d.due)}` : hint);
}
function addQuick(more) {
  micStop();
  const raw = (($('#qt') || {}).value || '').trim();
  const d = quickData(); if (!d.t) { toast('Напиши, что сделать'); return; }
  const f = { t: d.t, b: d.b || '', due: d.due || '' };
  if (d.imp !== null && d.imp !== undefined) f.imp = d.imp ? 1 : 0;
  if (d.urg) f.urg = 1;
  const ai = aiOn() && !Object.keys(SHEET.touched).length;
  if (ai) { f.tri = 'ai'; f.raw = raw.slice(0, 2000); }
  const id = newItem(f);
  if (ai) { aiWatchAdd(id); toast('✨ Записал. Claude разложит за минуту'); }
  else toast(d.b ? `Добавлено в «${bname(d.b)}»` : 'Во «Входящих»: разберу за минуту');
  if (more) { $('#qt').value = ''; SHEET.touched = {}; SHEET.d = { b: '', imp: null, urg: null, due: '' }; paintQuickPrev(); $('#qt').focus(); } else closeSheet();
}

/* ================= листы: 3 главных, отложить, списки ================= */
function openPick3(day) {
  SHEET = { kind: 'pick3', day };
  paintPick3();
}
function paintPick3() {
  const day = SHEET.day, t = nowP().date, hm = day === t ? nowP().hm : '09:00', rb = new Set();
  const cand = items().filter((it) => isOpen(it, day) && !(it.b === 'fin' && it.due && dBetween(day, it.due) > 2))
    .map((it) => ({ it, s: score(it, day, rb, hm) })).sort((a, b) => b.s - a.s).slice(0, 14).map((x) => x.it);
  const sel = pinned(day);
  sel.forEach((it) => { if (!cand.includes(it)) cand.unshift(it); });
  openSheet(`<div class="h1" style="font-size:20px">Мои 3 на ${day === t ? 'сегодня' : 'завтра'}</div><div class="small muted">Не больше трёх. Выбери то, что двигает цели, а не то, что легко. Выбрано: <b>${sel.length}</b> из 3</div>
    <div style="margin-top:8px">${cand.map((it) => { const on = it.today === day, q = quad(it, day), dl = dueLabel(it.due); return `<div class="pk${on ? ' on' : ''}" data-act="pk" data-id="${it.id}"><span class="ck${on ? ' on' : ''}"></span><div style="flex:1;min-width:0"><div>${esc(it.t)}</div><div class="it-m"><span class="qdot q${q}"></span>${bchip(it.b)}${dl ? `<span class="due ${dl.cls}">${esc(dl.txt)}</span>` : ''}</div></div></div>`; }).join('')}</div>
    <div class="sbtns"><div class="sp"></div><button class="btn pri" data-act="close">Готово</button></div>`);
}
function openLater(id) {
  SHEET = { kind: 'later', id };
  const isL = id === 'letters';
  const opts = isL ? [['2h', 'На 2 часа'], ['eve', 'До вечера (19:00)'], ['day', 'Сегодня больше не предлагать']] : [['2h', 'На 2 часа'], ['eve', 'Вечером (19:00)'], ['tmr', 'Завтра утром'], ['week', 'Через неделю'], ['later', '💤 В «Потом»']];
  openSheet(`<div class="h1" style="font-size:20px">Отложить</div><div class="small muted" style="margin-bottom:8px">${esc(isL ? ((S.counters || {}).letters || {}).t || '' : (S.items[id] || {}).t || '')}</div>${opts.map(([k, n]) => `<button class="btn wide" data-act="lt" data-k="${k}">${n}</button>`).join('')}`);
}
function laterUntil(k) {
  const { hm } = nowP(), now = Date.now(), m = m2(hm);
  if (k === '2h') return now + 2 * 3600e3;
  if (k === 'eve') return now + Math.max(30, 19 * 60 - m) * 60000;
  if (k === 'day') return now + Math.max(30, 23 * 60 + 59 - m) * 60000;
  if (k === 'tmr') return now + (24 * 60 - m + 7 * 60) * 60000;
  if (k === 'week') return now + (7 * 24 * 60 - m + 7 * 60) * 60000;
  return now;
}
function openList(k) {
  let title = '', arr = [], extra = '';
  if (k === 'pay') { title = '💳 Платежи на 3 недели'; arr = payments(21); }
  if (k === 'events') { title = '📅 Встречи и события на 2 недели'; arr = eventsAhead(14); }
  if (k === 'wait') { title = '⏳ Жду ответа'; arr = items().filter((it) => isTodo(it) && it.wait); extra = '<div class="small muted">Вернутся в «Сейчас» в дату срока.</div>'; }
  if (k === 'content') { const c = (S.systems || {}).content || {}; title = '🎬 Ждут проверки'; extra = `<div class="small">${c.waiting || 0} роликов${c.scripts ? `, ${c.scripts} сценариев` : ''}: ${esc((c.list || []).join(', '))}</div><div class="small faint" style="margin-top:6px">Проверяй в приложении контент-завода. Данные ${ago(c.mod)}.</div>`; }
  SHEET = { kind: 'list', k };
  openSheet(`<div class="h1" style="font-size:20px">${title}</div>${extra}<div style="margin-top:8px">${arr.length ? arr.map((it) => itemRow(it)).join('') : (k === 'content' ? '' : '<div class="empty">Пусто</div>')}</div>`);
}

/* ================= лист: расписание и цели ================= */
function openSched() {
  SHEET = { kind: 'sched', rows: clone(rows()) };
  paintSched();
}
function paintSched() {
  const r = SHEET.rows;
  openSheet(`<div class="h1" style="font-size:20px">Расписание</div><div class="small muted">После сохранения Notion перестанет перезаписывать расписание. Вернуть можно кнопкой ниже.</div>
    ${r.map((x, i) => `<div class="rowf" style="margin-top:8px"><input class="in" style="max-width:96px;min-width:0" type="time" data-si="${i}" data-sf="from" value="${esc(x.from)}"><input class="in" style="max-width:96px;min-width:0" type="time" data-si="${i}" data-sf="to" value="${esc(x.to || '')}"><input class="in" data-si="${i}" data-sf="t" value="${esc(x.t)}"><button class="btn sm red" data-act="srdel" data-i="${i}">✕</button></div>`).join('')}
    <div class="sbtns"><button class="btn" data-act="sradd">+ Строка</button><div class="sp"></div><button class="btn" data-act="srnotion">Вернуть из Notion</button><button class="btn pri" data-act="srsave">Сохранить</button></div>`);
}
function readSched() { document.querySelectorAll('[data-si]').forEach((el) => { SHEET.rows[+el.dataset.si][el.dataset.sf] = el.value; }); }
function openGoals() {
  const g = Object.values(S.goals || {}).filter((x) => !x.del).sort((a, b) => (a.ord || 9) - (b.ord || 9));
  SHEET = { kind: 'goals' };
  openSheet(`<div class="h1" style="font-size:20px">Цели</div><div class="small muted">Каждая строка = цель, по порядку важности.</div><textarea class="ta" id="gta" rows="7">${esc(g.map((x) => x.t).join('\n'))}</textarea><div class="sbtns"><div class="sp"></div><button class="btn pri" data-act="gsave">Сохранить</button></div>`);
}

/* ================= поиск ================= */
function openSearch() {
  SHEET = { kind: 'search' };
  openSheet(`<input class="search" id="sq" placeholder="Найти задачу или заметку" value="${esc(SEARCH)}"><div id="sres" style="margin-top:10px"></div>`);
  paintSearch(); setTimeout(() => { const el = $('#sq'); if (el) el.focus(); }, 60);
}
function paintSearch() {
  const q = (($('#sq') || {}).value || '').trim().toLowerCase(); SEARCH = q;
  if (!q) { $('#sres').innerHTML = '<div class="empty">Начни печатать</div>'; return; }
  const its = items().filter((it) => (it.t + ' ' + (it.n || '')).toLowerCase().includes(q)).slice(0, 30);
  const ns = Object.values(S.notes || {}).concat(Object.values(S.mirror || {})).filter((n) => !n.del && ((n.title || '') + ' ' + (n.body || '')).toLowerCase().includes(q)).slice(0, 15);
  $('#sres').innerHTML = (its.length ? `<div class="sec-t">Задачи · ${its.length}</div>${its.map((it) => itemRow(it)).join('')}` : '') + (ns.length ? `<div class="sec-t">Заметки · ${ns.length}</div>${ns.map((n) => noteRow(n, !!(S.mirror || {})[n.id])).join('')}` : '') || '<div class="empty">Ничего</div>';
}

/* ================= уведомления на устройстве ================= */
async function pushOn() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    toast(isIOS && !standalone ? 'Сначала: Поделиться → «На экран Домой», открой оттуда' : 'Этот браузер не умеет уведомления'); return;
  }
  const vk = (S.settings || {}).vapid_pub; if (!vk) { toast('Нет ключа уведомлений: движок ещё не настроен'); return; }
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { toast('Уведомления запрещены: включи в настройках браузера'); return; }
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    const my = (S.push || {})[DEV];
    if (sub && my && my.gone) { try { await sub.unsubscribe(); } catch (e) { /* */ } sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(vk) });
    put(['push', DEV], { sub: sub.toJSON(), on: 1, name: devName(), test: Date.now() });
    toast('Включено. Проверочное придёт в течение минуты');
  } catch (e) { toast('Не вышло: ' + (e.message || e)); }
}

/* ================= события ================= */
let toastT = null, toastUndo = null;
function toast(msg, undo) {
  const el = $('#toast'); toastUndo = undo || null;
  el.innerHTML = esc(msg) + (undo ? '<button data-act="undo">Отменить</button>' : '');
  el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), undo ? 5000 : 2600);
}
const debounced = {};
function deb(key, fn, ms = 700) { if (debounced[key]) clearTimeout(debounced[key].t); debounced[key] = { fn, t: setTimeout(() => { delete debounced[key]; fn(); }, ms) }; }
function flushDeb() { for (const k of Object.keys(debounced)) { const x = debounced[k]; clearTimeout(x.t); delete debounced[k]; try { x.fn(); } catch (e) { /* */ } } }
window.addEventListener('pagehide', flushDeb);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushDeb(); });

document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-act]'); if (!a) return;
  const act = a.dataset.act, id = a.dataset.id;
  switch (act) {
    case 'go': if (SHEET) closeSheet(); if (a.dataset.v === 'triage') TRI = null; go(a.dataset.v, a.dataset.a || ''); if (a.dataset.a === 'token') setTimeout(() => { const el = $('#token'); if (el) el.scrollIntoView({ behavior: 'smooth' }); }, 50); break;
    case 'quick': openQuick(VIEW === 'block' ? { b: ARG } : {}); break;
    case 'search': openSearch(); break;
    case 'sync': sync(true); toast(lastErr === 'token' ? 'Токен не принят' : !token() ? 'Только чтение: подключи запись в настройках' : Object.keys(PEND).length ? 'Отправляю…' : 'Синхронизирую…'); break;
    case 'close': closeSheet(); break;
    case 'undo': if (toastUndo) toastUndo(); $('#toast').classList.remove('on'); break;
    case 'done': e.stopPropagation(); doneItem(id); break;
    case 'open': if (SHEET && SHEET.kind === 'search') closeSheet(); openItem(id); break;
    case 'snz': setItem(id, { snz: Date.now() + 2 * 3600e3 }); toast('Отложено на 2 часа', () => setItem(id, { snz: 0 })); break;
    case 'snzl': put(['day', nowP().date, 'chk', 'snz:letters'], { v: Date.now() + 2 * 3600e3 }); toast('Письма отложены на 2 часа'); break;
    case 'bump': bump(id, +a.dataset.d); break;
    case 'chk': toggleChk(a.dataset.k, a.dataset.day); break;
    case 'filter': FILTER = a.dataset.b; render(); break;
    case 'scrollq': { const el = $('#qp' + a.dataset.q); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); break; }
    case 'btog': { const b = blk(id); put(['blocks', id], Object.assign({}, b, { [a.dataset.f]: b[a.dataset.f] ? 0 : 1 })); break; }
    case 'dnav': { const t = nowP().date; DAYV = addD(DAYV || t, +a.dataset.d); if (DAYV > t) DAYV = t; render(); break; }
    case 'sched': openSched(); break;
    case 'goals': openGoals(); break;
    case 'newnote': { const nid = 'n' + rid(9); put(['notes', nid], { id: nid, title: '', body: '', c: Date.now(), b: VIEW === 'block' ? ARG : '' }); NOTE_PREVIEW = false; go('note', nid); setTimeout(() => { const el = $('.ntitle'); if (el) el.focus(); }, 60); break; }
    case 'npin': { const n = S.notes[ARG]; put(['notes', ARG], Object.assign({}, n, { pin: n.pin ? 0 : 1 })); break; }
    case 'nprev': NOTE_PREVIEW = !NOTE_PREVIEW; render(); break;
    case 'ndel': { const n = S.notes[ARG]; if (confirm('Удалить заметку?')) { put(['notes', ARG], Object.assign({}, n, { del: 1 })); go('notes'); } break; }
    case 'mdchk': { const n = S.notes[ARG], lines = (n.body || '').split('\n'), i = +a.dataset.line; lines[i] = lines[i].replace(/- \[( |x)\]/i, (m0, x) => (x.trim() ? '- [ ]' : '- [x]')); put(['notes', ARG], Object.assign({}, n, { body: lines.join('\n') })); break; }
    case 'setb': setItem(id, { b: a.dataset.b, tri: 'manual' }); break;
    case 'savetok': { const v = ($('#tokin') || {}).value.trim(); if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(v)) { toast('Не похоже на токен GitHub'); return; } LS.set('kompas_t', v); put(['secrets', 'gh'], { token: v, at: Date.now() }); lastErr = ''; toast('Сохранено. Проверяю запись…'); sync(true); break; }
    case 'pushon': pushOn(); break;
    case 'testpush': { const r = (S.push || {})[DEV]; put(['push', DEV], Object.assign({}, r, { test: Date.now() })); toast('Проверочное придёт в течение минуты'); break; }
    case 'stog': { const f = a.dataset.f; setSettings({ [f]: (S.settings || {})[f] === 0 ? 1 : 0 }); break; }
    case 'theme': LS.set('kompas_theme', a.dataset.t); render(); break;
    case 'copylink': { const l = location.origin + location.pathname + '#k=' + KEY; (navigator.clipboard ? navigator.clipboard.writeText(l) : Promise.reject()).then(() => toast('Ссылка скопирована')).catch(() => prompt('Скопируй ссылку:', l)); break; }
    case 'qr': showQR(); break;
    case 'export': exportData(); break;
    case 'hardsync': ETAG = null; sync(true); toast('Обновляю…'); break;
    /* листы */
    case 'qset': { const q = +a.dataset.q; const imp = q <= 2 ? 1 : 0, urg = q === 1 || q === 3 ? 1 : 0; if (SHEET.kind === 'item') { readItemForm(); SHEET.d.imp = imp; SHEET.d.urg = urg; paintItemSheet(); } else { SHEET.d.imp = imp; SHEET.d.urg = urg; SHEET.touched.imp = SHEET.touched.urg = 1; paintQuickPrev(); } break; }
    case 'bset': if (SHEET.kind === 'item') { readItemForm(); SHEET.d.b = a.dataset.b; paintItemSheet(); } else { SHEET.d.b = a.dataset.b; SHEET.touched.b = 1; paintQuickPrev(); } break;
    case 'dset': if (SHEET.kind === 'item') { readItemForm(); SHEET.d.due = a.dataset.d; paintItemSheet(); } else { SHEET.d.due = a.dataset.d; SHEET.touched.due = 1; paintQuickPrev(); } break;
    case 'todaytog': readItemForm(); SHEET.d.today = SHEET.d.today === nowP().date ? '' : nowP().date; paintItemSheet(); break;
    case 'isave': saveItem(); break;
    case 'idone': { const iid = SHEET.id; closeSheet(); doneItem(iid); break; }
    case 'idel': { const iid = SHEET.id, it = S.items[iid]; closeSheet(); put(['items', iid], Object.assign({}, it, { del: 1 })); toast('Удалено', () => put(['items', iid], Object.assign({}, it, { del: 0 }))); break; }
    case 'qadd': addQuick(!!a.dataset.more); break;
    case 'sradd': readSched(); SHEET.rows.push({ id: 'r' + rid(6), from: '', to: '', t: '', list: [] }); paintSched(); break;
    case 'srdel': readSched(); SHEET.rows.splice(+a.dataset.i, 1); paintSched(); break;
    case 'srsave': { readSched(); const rs = SHEET.rows.filter((x) => x.from && x.t).map((x) => { const c = classify(x.t); return Object.assign({}, x, { bs: c ? [c] : [], b: c }); }); put(['schedule'], { src: 'app', rows: rs }); closeSheet(); toast('Расписание сохранено'); break; }
    case 'srnotion': put(['schedule'], { src: 'notion', rows: rows() }); closeSheet(); toast('Notion снова главный для расписания'); break;
    case 'gsave': { const lines = $('#gta').value.split('\n').map((x) => x.trim()).filter(Boolean); Object.values(S.goals || {}).forEach((g) => { if (!g.del) put(['goals', g.id], Object.assign({}, g, { del: 1 })); }); lines.forEach((t, i) => { const gid = 'g' + rid(6); put(['goals', gid], { id: gid, t, ord: i + 1 }); }); closeSheet(); break; }
    case 'later': openLater(id); break;
    case 'lt': {
      const k = a.dataset.k, lid = SHEET.id, until = laterUntil(k); closeSheet();
      if (lid === 'letters') { put(['day', nowP().date, 'chk', 'snz:letters'], { v: until }); toast('Письма отложены'); }
      else if (k === 'later') { setItem(lid, { later: 1 }); toast('В «Потом»', () => setItem(lid, { later: 0 })); }
      else { setItem(lid, { snz: until }); toast(`Отложено до ${fmtTs(until)}`, () => setItem(lid, { snz: 0 })); }
      break;
    }
    case 'focus': if (SHEET) closeSheet(); startFocus(id); break;
    case 'fdur': FOCUS.dur = +a.dataset.m * 60000; FOCUS.start = Date.now(); FOCUS.buzz = 0; LS.set('kompas_focus', JSON.stringify(FOCUS)); paintFocus(); break;
    case 'fdone': { const fid = FOCUS && FOCUS.id; stopFocus(); if (fid && S.items[fid] && S.items[fid].st !== 'done') doneItem(fid); break; }
    case 'fstop': stopFocus(); break;
    case 'pick3': openPick3(a.dataset.day || nowP().date); break;
    case 'pk': {
      const it = S.items[id], day = SHEET.day;
      if (it.today === day) setItem(id, { today: '' });
      else if (pinned(day).length >= 3) { toast('Уже 3. Сними одно, чтобы добавить'); break; }
      else setItem(id, { today: day });
      paintPick3(); break;
    }
    case 'list': openList(a.dataset.k); break;
    case 'tri': triAct(a.dataset.r); break;
    case 'trexit': TRI = null; go('matrix'); break;
    case 'iflag': {
      readItemForm(); const f = a.dataset.f, d = SHEET.d, t = nowP().date;
      if (f === 'today') { if (d.today === t) d.today = ''; else if (pinned(t).filter((x) => x.id !== SHEET.id).length >= 3) { toast('В твоих 3 уже 3 задачи'); break; } else d.today = t; }
      else d[f] = d[f] ? 0 : 1;
      if (f === 'drop' && d.drop) { d.later = 0; d.wait = 0; }
      paintItemSheet(); break;
    }
    case 'qmore': SHEET.more = !SHEET.more; paintQuickPrev(); break;
    case 'mic': micToggle(); break;
    case 'aitog': LS.set('kompas_ai', aiOn() ? '0' : '1'); a.classList.toggle('on', aiOn()); paintQuickPrev(); break;
    default: break;
  }
});
document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.id === 'qt') { paintQuickPrevSoft(); return; }
  if (el.id === 'sq') { paintSearch(); return; }
  const act = el.dataset.act;
  if (act === 'ntitle' || act === 'nbody') { const f = act === 'ntitle' ? 'title' : 'body', nid = ARG, val = el.value; deb('note' + f + nid, () => { const n = S.notes[nid]; if (n) put(['notes', nid], Object.assign({}, n, { [f]: val }), { [f]: val }, true); }); }
  if (act === 'review') { const day = el.dataset.day, val = el.value; deb('review' + day, () => put(['day', day, 'review'], { t: val }, null, true)); }
  if (act === 'bgoal') { const bid = el.dataset.id, val = el.value; deb('bgoal' + bid, () => { const b = blk(bid); if (b) put(['blocks', bid], Object.assign({}, b, { goal: val }), { goal: val }, true); }); }
});
let qprevT = null;
function paintQuickPrevSoft() { clearTimeout(qprevT); qprevT = setTimeout(() => { if (SHEET && SHEET.kind === 'quick') paintQuickPrev(); }, 250); }
document.addEventListener('change', (e) => {
  const el = e.target, act = el.dataset.act;
  if (act === 'set') { const f = el.dataset.f; setSettings({ [f]: el.type === 'number' ? +el.value : el.value }); }
  if (act === 'nblock') { const n = S.notes[ARG]; put(['notes', ARG], Object.assign({}, n, { b: el.value })); }
  if ((el.id === 'fdue' || el.id === 'ftm') && SHEET && SHEET.kind === 'quick') { SHEET.d.due = $('#fdue').value ? $('#fdue').value + ($('#ftm').value ? 'T' + $('#ftm').value : '') : ''; SHEET.touched.due = 1; }
});
document.addEventListener('keydown', (e) => {
  const el = e.target;
  if (el.classList && el.classList.contains('qadd') && e.key === 'Enter' && el.value.trim()) {
    const p = parseQuick(el.value), q = el.dataset.q ? +el.dataset.q : 0;
    const f = { t: p.t, b: el.dataset.b || p.b || (FILTER || ''), due: p.due };
    if (q) { f.imp = q <= 2 ? 1 : 0; if (q === 1 || q === 3) f.urg = 1; } else { if (p.imp !== null) f.imp = p.imp; if (p.urg) f.urg = 1; }
    newItem(f); el.value = ''; setTimeout(() => { const n = document.querySelector(`.qadd[data-q="${el.dataset.q || ''}"]${el.dataset.b ? `[data-b="${el.dataset.b}"]` : ''}`); if (n) n.focus(); }, 30);
    return;
  }
  if (el.id === 'qt' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); addQuick(false); return; }
  if (e.key === 'Escape' && SHEET) { closeSheet(); return; }
  if (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || e.metaKey || e.ctrlKey || e.altKey || SHEET) return;
  if (e.key === 'n' || e.key === 'т') { e.preventDefault(); openQuick(VIEW === 'block' ? { b: ARG } : {}); }
  else if (e.key === '/') { e.preventDefault(); openSearch(); }
  else if (/^[1-5]$/.test(e.key)) go(TABS[+e.key - 1][0]);
});
document.addEventListener('toggle', (e) => { const k = e.target && e.target.dataset && e.target.dataset.k; if (k) OPEN[k] = e.target.open; }, true);
/* перетаскивание в матрице (компьютер) */
document.addEventListener('dragstart', (e) => { const it = e.target.closest && e.target.closest('.it[draggable="true"]'); if (it) e.dataTransfer.setData('text/plain', it.dataset.id); });
document.addEventListener('dragover', (e) => { const p = e.target.closest && e.target.closest('.qp'); if (p) { e.preventDefault(); p.classList.add('drag'); } });
document.addEventListener('dragleave', (e) => { const p = e.target.closest && e.target.closest('.qp'); if (p) p.classList.remove('drag'); });
document.addEventListener('drop', (e) => {
  const p = e.target.closest && e.target.closest('.qp'); if (!p) return; e.preventDefault(); p.classList.remove('drag');
  const id = e.dataTransfer.getData('text/plain'), q = +p.dataset.q; if (!id || !S.items[id]) return;
  setItem(id, { imp: q <= 2 ? 1 : 0, urg: q === 1 || q === 3 ? 1 : 0, ...(q === 2 || q === 4 ? { today: '' } : {}) });
});

function afterRender() { /* место под будущие хуки после отрисовки */ }

/* ================= QR и экспорт ================= */
function showQR() {
  const box = $('#qrbox'), l = location.origin + location.pathname + '#k=' + KEY;
  const draw = () => { box.innerHTML = '<div class="qr" id="qrc"></div><div class="small faint">Наведи камеру iPhone, открой ссылку в Safari.</div>'; new window.QRCode($('#qrc'), { text: l, width: 220, height: 220, correctLevel: window.QRCode.CorrectLevel.M }); };
  if (window.QRCode) { draw(); return; }
  const s = document.createElement('script'); s.src = 'vendor/qrcode.min.js'; s.onload = draw; s.onerror = () => { box.innerHTML = '<div class="small warnc">Не загрузился генератор QR: скопируй ссылку кнопкой выше.</div>'; }; document.head.appendChild(s);
}
function exportData() {
  const d = clone(S); delete d.secrets; delete d.push;
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 1)], { type: 'application/json' }));
  a.download = `kompas-${nowP().date}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* ================= первый вход без ключа ================= */
function renderSetup() {
  $('#top').innerHTML = ''; $('#tabs').innerHTML = ''; $('#side').innerHTML = ''; $('#rail').innerHTML = ''; $('#fab').classList.add('hidden');
  $('#main').innerHTML = `<div class="setup"><img src="icons/icon-192.png" alt=""><h1>Компас</h1><p class="muted">Личное приложение. Чтобы открыть, вставь ссылку-ключ (она есть на мини: «Настройки → Подключить устройство»).</p><input class="in" id="keyin" placeholder="https://…#k=…" autocomplete="off"><div style="margin-top:10px"><button class="btn pri" id="keygo">Открыть</button></div></div>`;
  $('#keygo').onclick = () => { const v = $('#keyin').value.trim(); const m = v.match(/[#&?]k=([A-Za-z0-9_-]{40,})/) || v.match(/^([A-Za-z0-9_-]{40,})$/); if (!m) { toast('Не вижу ключа в ссылке'); return; } LS.set('kompas_k', m[1]); location.hash = 'k=' + m[1]; location.reload(); };
}

/* ================= запуск ================= */
async function boot() {
  if (!KEY) { renderSetup(); return; }
  const qv = new URLSearchParams(location.search).get('v');
  if (qv && /^(now|matrix|blocks|day|notes|inbox|triage|opora)$/.test(qv)) { VIEW = qv; ARG = ''; }
  const wantVoice = qv === 'voice';
  const cached = LS.get('kompas_bin');
  if (cached) { try { BASE = await unseal(b64ToBytes(cached)); rebuild(); render(); } catch (e) { BASE = null; } }
  await sync(true);
  if (!S) { if (!BASE) { $('#main').innerHTML = `<div class="banner err">Не удалось загрузить данные${lastErr === 'key' ? ': ключ не подходит' : ' (нет связи)'}. Попробую ещё раз через 20 секунд.</div>`; setTimeout(boot, 20000); return; } }
  render();
  if (wantVoice) { history.replaceState(null, '', location.pathname + location.hash); openQuick(); }
  if (aiList().length) aiPoll(0);
  setInterval(() => { if (document.visibilityState === 'visible') sync(); }, token() ? 30000 : 90000);
  setInterval(() => { if (document.visibilityState === 'visible' && !SHEET) renderSoft(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { sync(); if (FOCUS) paintFocus(); } });
  window.addEventListener('online', () => sync());
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
    navigator.serviceWorker.addEventListener('message', (e) => { const v = e.data && e.data.go; if (v && /^[a-z]+$/.test(v)) { if (SHEET) closeSheet(); DAYV = ''; TRI = null; if (v === 'voice') openQuick(); else go(v); } });
  }
}
boot();
