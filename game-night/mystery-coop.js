// "מי עשה את זה?" – online CO-OP ("ביחד") [COOP]
// 2–4 players in a room (4-letter code) get the same co-op puzzle. Everyone solves alone; a player who once had a full,
// row/column-clean board unlocks 👁️ "שיתוף" (for the rest of the puzzle) and can then see the others' pieces as ghosts.
// Server: Cloudflare Worker /mws/ABCD (arena-server/src/index.js, class Mystery). It only relays small JSON:
//   → hello {cid,name,create} | level {lv} (host) | st {round,p,ready,unl,solved,stars} | name {name} | ping
//   ← welcome {id,color} | room {code,host,lv,round,players:[{id,name,color,on,p,ready,unl,solved,stars,n}]} | pst {round,…one player} | err {code,m} | pong
// The UI (mystery-ui.js) calls initCoop(hooks) once and forwards: route(hash), onBoard(), onWin(info), backFromGame().
import { LIST, loadLevel as loadCoopLevel } from './mystery/coop/index.js?v=66';

const POOL = LIST.slice(0, 100);                 // the first 100 co-op levels (7×7–9×9), never the solo levels
const params = new URLSearchParams(location.search);
const SERVER = params.get('server') || 'https://arena.hathatul.workers.dev';
const WS_URL = SERVER.replace(/^http/, 'ws');
const SAVE_KEY = 'mystery-coop-save';            // {v:1, levels:{c17:{solved,stars,best}}} – separate from the solo 'mystery-save'
const CUR_KEY = 'mystery-coop-cur';              // {code, round, lv, marks, hints, time} – my local-only notes for the running puzzle
const CID_KEY = 'mystery-coop-cid';
const NAME_KEY = 'hathatul-name';
const lsGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

function loadSave() { try { const s = JSON.parse(lsGet(SAVE_KEY)); if (s && s.v === 1) return s; } catch {} return { v: 1, levels: {} }; }
const SAVE = loadSave();
const saveIt = () => lsSet(SAVE_KEY, JSON.stringify(SAVE));
function myCid() {
  let c = lsGet(CID_KEY);
  if (!c || !/^[\w-]{6,40}$/.test(c)) { c = 'm' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36); lsSet(CID_KEY, c); }
  return c;
}
const nextLevelId = after => {
  const from = after ? POOL.findIndex(x => x[0] === after) + 1 : 0;
  for (let k = 0; k < POOL.length; k++) { const id = POOL[(from + k) % POOL.length][0]; if (!(SAVE.levels[id] || {}).solved) return id; }
  return POOL[from % POOL.length][0];
};
const poolInfo = id => LIST.find(x => x[0] === id);
const levelNum = id => +String(id).slice(1);

export function initCoop(H) {
  // H: { G, sc(), openLevel(level) → Promise, show(name), go(hash), toast(t,kind,ms), sfx(name,vol), refresh(), check(level,p), thiefOf,
  //      itemName(level,id), areaName(area), portraitHTML(level,id), wirePortraits(el), playWin(thief), playMenu() }
  const C = {
    ws: null, code: null, room: null, me: myCid(), want: false, retry: 0, retryTimer: 0, pingTimer: 0,
    err: '', busy: false, showPick: false, eye: false, unl: false, loadedRound: 0, loading: false, sendTimer: 0, lastSent: '',
    pickSel: null, winShown: false, celebrated: 0, joinCode: '',
  };
  if (params.get('debug') === '1') window.__coop = C;

  // ------------------------------------------------------------ DOM: lobby screen, in-game bar, win sheet
  const sec = document.createElement('section');
  sec.id = 'coop'; sec.className = 'screen'; sec.hidden = true; sec.setAttribute('aria-label', 'משחק ביחד');
  sec.innerHTML = `<header class="topbar"><button class="ibtn" id="coop-back" type="button" aria-label="חזרה">→</button>
    <h2 class="tb-title">🤝 ביחד</h2><span class="ibtn-space"></span></header><div class="coop-scroll" id="coop-body"></div>`;
  $('#game').before(sec);
  const bar = document.createElement('div');
  bar.id = 'coop-bar'; bar.className = 'coop-bar'; bar.hidden = true;
  $('#stage-wrap').appendChild(bar);
  const win = document.createElement('div');
  win.id = 'coop-win'; win.className = 'modal'; win.hidden = true; win.setAttribute('role', 'dialog');
  document.body.appendChild(win);

  // ------------------------------------------------------------ networking
  function setUrl() {
    const q = new URLSearchParams();
    if (C.code) q.set('room', C.code);
    if (params.get('debug')) q.set('debug', params.get('debug'));
    if (params.get('server')) q.set('server', SERVER);
    const s = q.toString();
    history.replaceState(null, '', `${location.pathname}${s ? '?' + s : ''}${location.hash}`);
  }
  function connect(code, create) {
    disconnect();
    C.code = code; C.want = true; C.err = ''; C.create = !!create; C.room = null;
    setUrl();
    open();
  }
  function open() {
    if (!C.want) return;
    let ws;
    try { ws = new WebSocket(`${WS_URL}/mws/${C.code}`); } catch { schedule(); return; }
    C.ws = ws;
    ws.onopen = () => {
      C.retry = 0;
      ws.send(JSON.stringify({ t: 'hello', cid: C.me, name: lsGet(NAME_KEY) || 'בלש/ית', create: C.create }));
      clearInterval(C.pingTimer); C.pingTimer = setInterval(() => send({ t: 'ping', c: Date.now() }), 20000);
      renderBar();
    };
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } onMsg(m); };
    ws.onclose = e => {
      if (C.ws !== ws) return;
      C.ws = null; clearInterval(C.pingTimer);
      if (e.code === 4000) { C.want = false; C.err = 'החדר נפתח בחלון אחר'; render(); return; }
      renderBar(); schedule();
    };
  }
  function schedule() {
    if (!C.want) return;
    clearTimeout(C.retryTimer);
    C.retryTimer = setTimeout(open, Math.min(8000, 600 * 2 ** C.retry++));
  }
  function disconnect() {
    C.want = false; clearTimeout(C.retryTimer); clearInterval(C.pingTimer);
    if (C.ws) { const w = C.ws; C.ws = null; try { w.close(); } catch {} }
  }
  function leave() {
    disconnect();
    Object.assign(C, { code: null, room: null, loadedRound: 0, unl: false, eye: false, showPick: false, busy: false });
    setUrl();
    clearGhosts();
  }
  // a reloaded / woken phone: reconnect right away
  document.addEventListener('visibilitychange', () => { if (!document.hidden && C.want && !C.ws) { C.retry = 0; open(); } });
  const send = m => { if (C.ws && C.ws.readyState === 1) C.ws.send(JSON.stringify(m)); };
  const meP = () => C.room && C.room.players.find(p => p.id === C.me);
  const isHost = () => !!C.room && C.room.host === C.me;
  const others = () => (C.room ? C.room.players.filter(p => p.id !== C.me) : []);
  const hostName = () => ((C.room && C.room.players.find(p => p.id === C.room.host)) || {}).name || 'המארח/ת';

  function onMsg(m) {
    if (m.t === 'err') {
      const msg = m.m || 'שגיאה';
      if (m.code === 'nf' || m.code === 'full') leave();
      C.err = msg; C.busy = false;
      H.sfx('error', 0.6); render();
      if (curScreen() !== 'coop') H.go('#coop');
      return;
    }
    if (m.t === 'room') {
      const prev = C.room;
      C.room = m; C.busy = false; C.err = '';
      if (prev && prev.players.length < m.players.length) H.sfx('select', 0.7);
      const mine = meP();
      if (mine && mine.unl) C.unl = true;
      if (mine && m.lv && m.round !== C.loadedRound) startRound();
      else { render(); renderBar(); updateGhosts(); checkAll(); }
      return;
    }
    if (m.t === 'pst') {
      if (!C.room || m.round !== C.room.round) return;
      const i = C.room.players.findIndex(p => p.id === m.id);
      const { t, round, ...p } = m;
      if (i >= 0) {
        const was = C.room.players[i];
        if (p.id !== C.me && p.solved && !was.solved) H.toast(`🏆 ${p.name} פתר/ה את התעלומה!`, 'good', 2600);
        if (p.id === C.me) { C.room.players[i] = { ...was, unl: p.unl || was.unl, solved: p.solved || was.solved, stars: p.stars || was.stars }; }
        else C.room.players[i] = { ...was, ...p };
      }
      renderBar(); updateGhosts(); checkAll();
      if (curScreen() === 'coop') render();
    }
  }
  const curScreen = () => document.body.dataset.screen;

  // ------------------------------------------------------------ rounds
  async function startRound() {
    const r = C.room, lvId = r.lv, round = r.round;
    C.loadedRound = round; C.winShown = false; win.hidden = true; C.lastSent = '';
    const mine = meP() || {};
    C.unl = !!mine.unl; C.eye = false;
    render();
    if (!(curScreen() === 'game' || curScreen() === 'coop')) return;
    let level = null;
    try { level = await loadCoopLevel(lvId); } catch {}
    if (!level) { H.toast('לא הצלחנו לטעון את התעלומה 🙏', 'bad', 3000); return; }
    if (!C.room || C.room.round !== round) return;
    if (location.hash !== '#coop-play') history.replaceState(null, '', '#coop-play');
    C.loading = true;
    await H.openLevel(level);
    C.loading = false;
    if (!C.room || C.room.round !== round || H.G.level !== level) return;
    // restore: my pieces from the server, my ✕ marks / hints / time from this phone
    const G = H.G, me2 = meP() || {};
    let cur = null; try { cur = JSON.parse(lsGet(CUR_KEY)); } catch {}
    if (cur && cur.code === C.code && cur.round === round && cur.lv === lvId) {
      G.marks = new Set(cur.marks || []); G.hints = cur.hints || 0; G.time = cur.time || 0;
    }
    G.placement = { ...(me2.p || {}) };
    if (me2.solved) G.done = true;
    H.refresh();
    onBoard();
    if (me2.solved) setTimeout(() => showWin(), 300);
  }
  function startLevel(lv) { if (isHost()) send({ t: 'level', lv }); }

  // ------------------------------------------------------------ my board → server
  function boardState() {
    const G = H.G, L = G.level;
    const ids = [...L.suspects.map(s => s.id), 'T'];
    const all = ids.every(id => G.placement[id]);
    let clean = true;
    if (all) for (const cf of H.check(L, G.placement).conflicts) if (cf.type === 'row' || cf.type === 'col') { clean = false; break; }
    return { ready: all && clean, n: ids.filter(id => G.placement[id]).length, total: ids.length };
  }
  function onBoard() {
    if (!active() || C.loading) return;
    const G = H.G;
    const st = boardState();
    if (st.ready && !C.unl) {
      C.unl = true;
      H.sfx('star', 0.8);
      H.toast('🔓 השיתוף נפתח! לחצו על 👁️ כדי לראות את הלוחות של כולם', 'good', 4200);
      bar.classList.add('flash'); setTimeout(() => bar.classList.remove('flash'), 2400);
    }
    lsSet(CUR_KEY, JSON.stringify({ code: C.code, round: C.room.round, lv: C.room.lv, marks: [...G.marks], hints: G.hints, time: Math.round(G.time) }));
    queueSend();
    renderBar(); updateGhosts();
  }
  function queueSend(extra) {
    clearTimeout(C.sendTimer);
    const doIt = () => {
      if (!C.room) return;
      const G = H.G, st = boardState(), me = meP() || {};
      const solved = !!(me.solved || (extra && extra.solved));
      const m = { t: 'st', round: C.room.round, p: G.placement, ready: st.ready, unl: C.unl, solved, stars: (extra && extra.stars) || me.stars || 0 };
      const s = JSON.stringify(m);
      if (me.id) Object.assign(me, { p: { ...G.placement }, ready: st.ready, unl: C.unl, n: st.n, solved, stars: m.stars });
      if (s === C.lastSent) return;
      C.lastSent = s; send(m);
    };
    if (extra) doIt(); else C.sendTimer = setTimeout(doIt, 120);
  }
  const active = () => !!(C.room && H.G.coop && H.G.level && H.G.level.id === C.room.lv && C.loadedRound === C.room.round);

  // ------------------------------------------------------------ ghosts (other players' pieces on my board)
  function clearGhosts() { const sc = H.sc(); if (sc && sc.setGhosts) sc.setGhosts([], []); }
  function updateGhosts() {
    const sc = H.sc();
    if (!sc || !sc.setGhosts) return;
    if (!active() || !C.unl || !C.eye) { sc.setGhosts([], []); return; }
    const mine = H.G.placement, ghosts = [], marks = [];
    const agree = {};   // my piece id -> {same:[colors], diff:bool}
    for (const o of others()) {
      for (const [id, cell] of Object.entries(o.p || {})) {
        const my = mine[id];
        if (my) {
          const a = agree[id] || (agree[id] = { same: [], diff: false });
          if (my[0] === cell[0] && my[1] === cell[1]) { a.same.push(o.color); continue; }
          a.diff = true;
        }
        ghosts.push({ id, r: cell[0], c: cell[1], color: o.color, owner: o.id });
      }
    }
    for (const [id, a] of Object.entries(agree)) marks.push({ id, r: mine[id][0], c: mine[id][1], ok: !a.diff, colors: a.same });
    sc.setGhosts(ghosts, marks);
  }

  // ------------------------------------------------------------ in-game bar: player chips + 👁️
  function statusOf(p) {
    if (p.solved) return { e: '🏆', t: 'פתר/ה' };
    if (p.ready) return { e: '✅', t: 'מוכן/ה' };
    return { e: '🤔', t: 'חושב/ת' };
  }
  function renderBar() {
    const on = active() && curScreen() === 'game';
    bar.hidden = !on;
    if (document.body.classList.contains('coop-on') !== on) {   // the board refits under the bar (CSS --fit-inset-t)
      document.body.classList.toggle('coop-on', on);
      const sc = H.sc(); if (sc && sc.resize) requestAnimationFrame(() => sc.resize());
    }
    if (!on) return;
    const total = H.G.level.suspects.length + 1;
    const chips = C.room.players.map(p => {
      const me = p.id === C.me;
      const s = statusOf(me ? { ...p, ready: boardState().ready } : p);
      const n = me ? boardState().n : (p.n || 0);
      return `<span class="cchip${me ? ' me' : ''}${p.on ? '' : ' off'}" style="--pc:${p.color}" title="${esc(p.name)} – ${s.t}" data-pid="${esc(p.id)}">
        <i class="dot"></i><b>${esc(me ? 'אני' : p.name)}</b><span class="st">${s.e}</span><small>${n}/${total}</small></span>`;
    }).join('');
    const net = C.ws && C.ws.readyState === 1 ? '' : '<span class="cnet" title="מתחבר…">📡</span>';
    bar.innerHTML = `<div class="cchips">${chips}${net}</div>
      <button type="button" class="ceye${C.unl ? ' unl' : ''}${C.eye ? ' on' : ''}" id="coop-eye" aria-pressed="${C.eye}"
        aria-label="${C.unl ? (C.eye ? 'הסתרת הלוחות של כולם' : 'הצגת הלוחות של כולם') : 'השיתוף נעול – קודם מציבים את כולם בלי התנגשויות'}">
        <span>${C.unl ? '👁️' : '🔒'}</span><small>${C.eye ? 'מוצג' : 'שיתוף'}</small></button>
      ${C.legend ? '<div class="clegend" role="note">✓ = אתם מסכימים • ❓ = שמתם במקומות שונים</div>' : ''}`;
  }
  bar.addEventListener('click', e => {
    const b = e.target.closest('#coop-eye'); if (!b) return;
    if (!C.unl) { H.sfx('error', 0.6); H.toast('🔒 השיתוף ייפתח אחרי שתציבו את כולם (גם את האוצר) בלי שניים באותה שורה או עמודה', '', 3800); return; }
    C.eye = !C.eye; H.sfx('toggle', 0.8);
    renderBar(); updateGhosts();
    if (C.eye && !lsGet('mystery-coop-legend')) {   // first time: a small legend under the 👁️ button
      lsSet('mystery-coop-legend', '1'); C.legend = true; renderBar();
      H.toast('👻 דמות שקופה בצבע של שחקן = איפה הוא/היא שם/ה אותה', '', 3500);
      clearTimeout(C.legendTimer); C.legendTimer = setTimeout(() => { C.legend = false; renderBar(); }, 7000);
    }
  });

  // ------------------------------------------------------------ win
  function onWin(info) {
    if (!active()) return false;
    const L = H.G.level, prev = SAVE.levels[L.id] || {};
    SAVE.levels[L.id] = { solved: true, stars: Math.max(prev.stars || 0, info.stars), best: prev.best ? Math.min(prev.best, Math.round(info.time)) : Math.round(info.time) };
    saveIt();
    queueSend({ solved: true, stars: info.stars });
    renderBar();
    (async () => {
      H.sfx('win');
      try { await H.playWin(info.thief); } catch {}
      if (H.G.level === L) showWin();
    })();
    return true;
  }
  function showWin() { C.winShown = true; renderWin(); win.hidden = false; }
  function allSolved() { const on = C.room ? C.room.players.filter(p => p.on || p.id === C.me) : []; return on.length > 0 && on.every(p => p.solved); }
  function renderWin() {
    if (!C.room || !H.G.level) return;
    const L = H.G.level, all = allSolved(), me = meP() || {};
    const thief = H.G.done ? H.thiefOf(L, H.G.placement) : null;
    const list = C.room.players.map(p => `<li style="--pc:${p.color}"><i class="dot"></i><b>${esc(p.name)}</b>${p.id === C.me ? ' <small>(אני)</small>' : ''}
      <span class="ps">${p.solved ? `🏆 ${'⭐'.repeat(Math.max(1, p.stars || 1))}` : p.on ? 'עוד חושב/ת 🤔' : 'לא מחובר/ת'}</span></li>`).join('');
    const next = nextLevelId(C.room.lv);
    win.innerHTML = `<div class="modal-card coop-win-card${all ? ' all' : ''}">
      ${all ? '<div class="coop-confetti" aria-hidden="true"><i>🎉</i><i>🎊</i><i>✨</i><i>🎉</i><i>🎊</i></div>' : ''}
      <h2>${all ? 'כולם פתרו! 🎉' : 'פתרתם! 🏆'}</h2>
      ${thief ? `<div class="win-portrait">${H.portraitHTML(L, thief)}</div><p class="cw-thief"><b>${esc(H.itemName(L, thief))}</b> – זה הגנב/ת!</p>` : ''}
      <p class="cw-stars">${'⭐'.repeat(Math.max(1, me.stars || 1))}</p>
      <ul class="coop-plist">${list}</ul>
      ${all ? (isHost() ? `<button class="big-btn" id="cw-next" type="button">לתעלומה הבאה ביחד ←</button><p class="coop-small">שיתופי ${levelNum(next)}</p>`
        : `<p class="cw-wait">מחכים ש${esc(hostName())} יתחיל/תתחיל את התעלומה הבאה… ⏳</p>`)
        : '<p class="cw-wait">מחכים לשאר הבלשים… ⏳</p>'}
      <div class="win-row"><button class="pill" id="cw-board" type="button">🔍 ללוח</button><button class="pill" id="cw-room" type="button">🤝 לחדר</button></div>
    </div>`;
    H.wirePortraits(win);
    if (all && C.celebrated !== C.room.round) { C.celebrated = C.room.round; H.sfx('caught', 0.9); }
  }
  win.addEventListener('click', e => {
    if (e.target.closest('#cw-next')) { H.sfx('select'); startLevel(nextLevelId(C.room.lv)); return; }
    if (e.target.closest('#cw-board')) { win.hidden = true; return; }
    if (e.target.closest('#cw-room')) { win.hidden = true; H.go('#coop'); }
  });
  function checkAll() {
    if (!win.hidden) renderWin();
    else if (active() && (meP() || {}).solved && H.G.done && allSolved() && C.celebrated !== C.room.round && curScreen() === 'game') showWin();
  }

  // ------------------------------------------------------------ lobby screen
  function render() {
    if (curScreen() !== 'coop') return;
    const body = $('#coop-body');
    const name = lsGet(NAME_KEY) || '';
    if (!C.code) {
      body.innerHTML = `<div class="coop-card">
        <div class="coop-hero" aria-hidden="true">🕵️🤝🕵️</div>
        <p class="coop-intro">כל אחד פותר את <b>אותה תעלומה</b> בטלפון שלו. מי שהציב את כולם בלי התנגשויות פותח את <b>👁️ השיתוף</b> ויכול להציץ בלוחות של האחרים.</p>
        <label class="coop-lbl">השם שלי<input id="coop-name" maxlength="16" value="${esc(name)}" placeholder="איך קוראים לך?" autocomplete="nickname"></label>
        <button class="big-btn" id="coop-create" type="button" ${C.busy ? 'disabled' : ''}>🏠 פתחו חדר חדש</button>
        <div class="coop-or"><span>או</span></div>
        <label class="coop-lbl">קוד חדר<input id="coop-code" maxlength="4" autocapitalize="characters" autocomplete="off" dir="ltr" placeholder="ABCD" value="${esc(C.joinCode || '')}"></label>
        <button class="big-btn alt" id="coop-join" type="button" ${C.busy ? 'disabled' : ''}>🚪 הצטרפו לחדר</button>
        ${C.err ? `<p class="coop-err">${esc(C.err)}</p>` : ''}
        <p class="coop-small">2–4 שחקנים · תעלומות מיוחדות וקשות (7×7 עד 9×9)</p>
      </div>`;
      return;
    }
    if (!C.room) {
      body.innerHTML = `<div class="coop-card"><p class="coop-wait"><span class="spinner"></span> מתחברים לחדר <b dir="ltr">${esc(C.code)}</b>…</p>
        ${C.err ? `<p class="coop-err">${esc(C.err)}</p>` : ''}<button class="pill" id="coop-leave" type="button">ביטול</button></div>`;
      return;
    }
    const r = C.room, host = isHost();
    const players = r.players.map(p => {
      const s = statusOf(p);
      return `<li style="--pc:${p.color}" class="${p.on ? '' : 'off'}"><i class="dot"></i><b>${esc(p.name)}</b>${p.id === r.host ? ' <span title="מארח/ת">👑</span>' : ''}${p.id === C.me ? ' <small>(אני)</small>' : ''}
        <span class="ps">${!p.on ? 'לא מחובר/ת' : r.lv ? `${s.e} ${s.t}` : 'בחדר'}</span></li>`;
    }).join('');
    const sel = C.pickSel || nextLevelId(r.lv);
    const info = poolInfo(sel);
    const pick = host ? `<div class="coop-pick">
        <p>${r.lv ? 'תעלומה חדשה לכולם:' : 'התעלומה:'} <b>שיתופי ${levelNum(sel)}</b> <small>${info ? `${info[2]}×${info[2]} · ${esc(H.areaName(info[1]))}` : ''}</small></p>
        <button class="pill" id="coop-pick-toggle" type="button">${C.showPick ? 'סגירת הרשימה' : '📋 בחירת תעלומה אחרת'}</button>
        ${C.showPick ? `<div class="coop-grid">${POOL.map(([id, , n]) => { const rec = SAVE.levels[id] || {};
          return `<button type="button" class="clvl${rec.solved ? ' solved' : ''}${id === sel ? ' sel' : ''}" data-lv="${id}">${levelNum(id)}<small>${n}×${n}</small>${rec.solved ? `<i>${'★'.repeat(rec.stars || 1)}</i>` : ''}</button>`; }).join('')}</div>` : ''}
        <button class="big-btn${r.lv ? ' alt' : ''}" id="coop-start" type="button">▶ ${r.lv ? 'התחילו את התעלומה הזו' : 'התחילו!'}</button>
      </div>` : (r.lv ? '' : `<p class="coop-wait">מחכים ש${esc(hostName())} יבחר/תבחר תעלומה… ⏳</p>`);
    body.innerHTML = `<div class="coop-card">
      <p class="coop-code-lbl">קוד החדר</p>
      <div class="coop-code" dir="ltr" id="coop-code-big">${esc(r.code)}</div>
      <div class="win-row"><button class="pill gold" id="coop-share" type="button">📤 שיתוף קישור</button><button class="pill" id="coop-copy" type="button">📋 העתקה</button></div>
      <ul class="coop-plist">${players}</ul>
      ${r.players.length < 2 ? '<p class="coop-small">שלחו את הקוד למשפחה – עד 4 שחקנים 👨‍👩‍👧‍👦</p>' : ''}
      ${r.lv ? `<button class="big-btn" id="coop-resume" type="button">🔍 ללוח: שיתופי ${levelNum(r.lv)}</button>` : ''}
      ${pick}
      ${C.err ? `<p class="coop-err">${esc(C.err)}</p>` : ''}
      <button class="link-btn" id="coop-leave" type="button">יציאה מהחדר</button>
    </div>`;
  }
  const link = () => `${location.origin}${location.pathname}?room=${C.code}`;
  sec.addEventListener('click', async e => {
    const t = e.target.closest('button'); if (!t) return;
    const nameOk = () => {
      const n = (($('#coop-name') && $('#coop-name').value) || '').trim();
      if (!n) { C.err = 'צריך שם 🙂'; render(); return false; }
      lsSet(NAME_KEY, n.slice(0, 16)); return true;
    };
    if (t.id === 'coop-create') {
      if (!nameOk()) return;
      C.busy = true; C.err = ''; render();
      try {
        const r = await fetch(`${SERVER}/api/new`, { cache: 'no-store' }); const j = await r.json();
        connect(j.code, true); render();
      } catch { C.busy = false; C.err = 'אין חיבור לשרת – נסו שוב 📡'; render(); }
      return;
    }
    if (t.id === 'coop-join') {
      if (!nameOk()) return;
      const c = (($('#coop-code') && $('#coop-code').value) || '').toUpperCase().replace(/[^A-Z]/g, '');
      C.joinCode = c;
      if (c.length !== 4) { C.err = 'קוד חדר = 4 אותיות באנגלית'; render(); return; }
      C.busy = true; connect(c, false); render(); return;
    }
    if (t.id === 'coop-leave') { leave(); H.sfx('toggle'); render(); return; }
    if (t.id === 'coop-share') {
      const url = link();
      if (navigator.share) { try { await navigator.share({ title: 'מי עשה את זה? – ביחד', text: `בואו לפתור איתי תעלומה! קוד החדר: ${C.code}`, url }); return; } catch (err) { if (err && err.name === 'AbortError') return; } }
      copy(url); return;
    }
    if (t.id === 'coop-copy') { copy(link()); return; }
    if (t.id === 'coop-pick-toggle') { C.showPick = !C.showPick; render(); return; }
    if (t.dataset.lv) { C.pickSel = t.dataset.lv; H.sfx('select', 0.7); render(); return; }
    if (t.id === 'coop-start') { H.sfx('select'); startLevel(C.pickSel || nextLevelId(C.room.lv)); C.pickSel = null; C.showPick = false; return; }
    if (t.id === 'coop-resume') H.go('#coop-play');
  });
  sec.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    if (e.target.id === 'coop-code') $('#coop-join').click();
    if (e.target.id === 'coop-name' && !C.code) $('#coop-create').click();
  });
  sec.addEventListener('input', e => { if (e.target.id === 'coop-code') { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4); C.joinCode = e.target.value; } });
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); H.toast('📋 הקישור הועתק – שלחו אותו למשפחה', 'good'); }
    catch { H.toast(`קוד החדר: ${C.code}`, '', 4000); }
  }
  $('#coop-back').onclick = () => { leave(); H.go(''); };

  // ------------------------------------------------------------ routing (called by mystery-ui.js route())
  function route(h) {
    if (h === '#coop') { win.hidden = true; H.show('coop'); bar.hidden = true; document.body.classList.remove('coop-on'); clearGhosts(); render(); H.playMenu(); return true; }
    if (h === '#coop-play') {
      if (!C.room || !C.room.lv) { location.replace('#coop'); return true; }
      if (active()) { H.show('game'); renderBar(); updateGhosts(); const sc = H.sc(); if (sc && sc.resize) sc.resize(); return true; }
      H.show('coop'); C.loadedRound = 0; startRound();
      return true;
    }
    return false;
  }
  // a link like mystery.html?room=ABCD jumps straight into the room
  const linkCode = (params.get('room') || '').toUpperCase();
  if (/^[A-Z]{4}$/.test(linkCode)) {
    C.joinCode = linkCode;
    if (lsGet(NAME_KEY)) connect(linkCode, false);
    if (location.hash !== '#coop' && location.hash !== '#coop-play') history.replaceState(null, '', `${location.pathname}${location.search}#coop`);
  }

  return {
    route, onBoard, onWin,
    backFromGame() { win.hidden = true; H.go('#coop'); },
    isRoomLevel(L) { return !!(C.room && L && C.room.lv === L.id); },
    areaLabel(L) { return `🤝 ביחד · שיתופי ${levelNum(L.id)} · ${H.areaName(L.area)}`; },
    get active() { return active(); },
  };
}
