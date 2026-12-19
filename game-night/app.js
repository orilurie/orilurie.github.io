import * as Hathatul from './game.js?v=63';
import * as Quartets from './quartets.js?v=63';
import { renderQuartets, quartetsRulesHtml, quartetsDragTargets, quartetsWhy, playQuartetEvents } from './quartets-ui.js?v=63';
import * as Battleship from './battleship.js?v=63';
import * as Imposter from './imposter.js?v=63';
import { renderImposter, imposterAct, playImposterEvents, imposterRulesHtml } from './imposter-ui.js?v=63';
import { initBattleship, renderBattleshipHud, syncBattleship, battleshipAct, prepareBattleshipEvents, playBattleshipEvents, battleshipRulesHtml } from './battleship-ui.js?v=63';
import { hostTransport, clientTransport, setNetLog } from './net.js?v=63';
import { snapshot, playEvents, turnFx, confetti, emojiFx, STRIP } from './anim.js?v=63';
import { play, haptic, settings as sfxSettings, toggle as toggleSfx } from './sfx.js?v=63';
import { gfxMode, setGfxMode } from './gfx-mode.js?v=63';

const { POWERS, MIN_PLAYERS, MAX_PLAYERS } = Hathatul;
// The games this app can host. A room is created for one game; joiners just follow the room.
const GAMES = {
  hathatul: { rules: Hathatul, name: 'חתחתול', icon: '🐱', art: 'cat', blurb: 'שמרו את החתולים, היפטרו מהעכברים!' },
  quartets: { rules: Quartets, name: 'רביעיות', icon: '🃏', art: 'spade', blurb: 'אספו רביעיות: שאלו את החברים על קלפים וזכרו מי ביקש מה!' },
  battleship: { rules: Battleship, name: 'צוללות', icon: '🚢', art: 'ship', blurb: 'קרב ימי בתלת־ממד, אחד על אחד. הטביעו את הצי של היריב!' },
  imposter: { rules: Imposter, name: 'המתחזה', icon: '🕵️', art: 'detective', blurb: 'כולם יודעים את המילה הסודית – חוץ מהמתחזה. מי משקר?' },
};
const EMOJIS = ['😂', '😱', '👏', '🐭', '😡', '🙏'];
export const VERSION = 63; // bump on every deploy, together with version.json, the ?v= in index.html and the imports below

// Browsers (especially in-app ones) may serve a cached old page. version.json is fetched
// fresh; if it's newer, reload once with a changed URL so the new page is fetched.
fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' })
  .then(r => r.json())
  .then(({ version }) => {
    if (version <= VERSION) return;
    const key = `hathatul-reloaded-${version}`;
    try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch {}
    const q = new URLSearchParams(location.search);
    q.set('v', version);
    location.replace(`${location.pathname}?${q}`);
  })
  .catch(() => {});
const $app = document.getElementById('app');

// ---------- Install as an app ----------
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOSDevice = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let installPrompt = null; // Android/desktop Chrome: the browser's own install dialog
addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  installPrompt = e;
  if (ui.screen === 'home') render();
});
addEventListener('appinstalled', () => { installPrompt = null; if (ui.screen === 'home') render(); });
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};

// Per-tab player id: survives a refresh (to rejoin), but each tab is its own player.
let pid = null;
try { pid = sessionStorage.getItem('hathatul-pid'); } catch {}
if (!pid) {
  pid = 'p' + Math.random().toString(36).slice(2, 10);
  try { sessionStorage.setItem('hathatul-pid', pid); } catch {}
}

const ui = {
  screen: 'home', // home | connecting | lobby | game
  name: store.get('hathatul-name') || '',
  gameType: GAMES[store.get('hathatul-game')] ? store.get('hathatul-game') : 'hathatul', // picked on the home screen
  joinCode: new URLSearchParams(location.search).get('room') || '',
  error: '',
  room: null, // { code, players, started, isHost }
  view: null,
  reveal: null, // { slot, card }
  swapSlot: null,
  showLog: false,
  dropFrom: null, // snapshot overrides so the next animation starts where a card was dropped
  nextSwapSlot: null,
  lastEventId: undefined, // last game event already animated
  resultsReady: true, // false while the end-of-round reveal is playing
};
let send = () => {}; // sends a message to the host (or handles it locally when hosting)

// ---------- Host ----------
function startHosting(code) {
  const room = { code, type: ui.gameType, players: [], game: null };
  const rules = GAMES[room.type].rules;
  const cidToPid = new Map();
  let transport;

  const sendTo = (p, msg) => {
    if (!p.connected) return;
    if (p.cid === 'self') receive(msg);
    else transport.send(p.cid, msg);
  };
  const roomSummary = () => ({
    code,
    type: room.type,
    started: !!room.game,
    players: room.players.map((p, i) => ({ name: p.name, connected: p.connected, isHost: i === 0 })),
  });
  const sendState = p => sendTo(p, {
    t: 'room', room: { ...roomSummary(), isHost: p.pid === pid }, view: room.game ? rules.viewFor(room.game, p.pid) : null,
  });
  const broadcast = () => {
    for (const p of room.players) sendState(p);
  };
  const handle = (cid, msg) => {
    if (msg.t === 'join') {
      let p = room.players.find(x => x.pid === msg.pid);
      if (!p) {
        if (room.game) return reply(cid, 'המשחק כבר התחיל');
        if (room.players.length >= rules.MAX_PLAYERS) return reply(cid, 'החדר מלא');
        p = { pid: msg.pid, name: String(msg.name || 'שחקן').slice(0, 16) };
        room.players.push(p);
      }
      cidToPid.set(cid, p.pid);
      // A player joins on several relays at once, then settles on one ("locked"). Late joins
      // from the other paths must not steal the route right after it was chosen.
      if (msg.locked && p.lockedCid !== cid) { p.lockedCid = cid; p.lockedAt = Date.now(); }
      else if (p.lockedCid && cid !== p.lockedCid && Date.now() - p.lockedAt < 8000) return;
      const changed = p.cid !== cid || !p.connected;
      p.cid = cid;
      p.connected = true;
      if (changed) return broadcast();
      return sendState(p); // heartbeat / resync: only this player needs the current state
    }
    const fromPid = cidToPid.get(cid);
    const p = room.players.find(x => x.pid === fromPid);
    if (!p) return;
    const isHost = room.players[0] === p;
    if (msg.t === 'start') {
      if (!isHost || room.game) return;
      if (room.players.length < rules.MIN_PLAYERS) return reply(cid, `צריך לפחות ${rules.MIN_PLAYERS} שחקנים`);
      room.game = rules.createGame(room.players.map(x => ({ id: x.pid, name: x.name })), Math.random, { used: loadUsedWords() });
      return broadcast();
    }
    if (msg.t === 'emoji' && room.game) {
      // Reactions are relayed to everyone; not part of the game state. Rate-limited per player.
      if (!EMOJIS.includes(msg.e) || Date.now() - (p.lastEmoji || 0) < 600) return;
      p.lastEmoji = Date.now();
      const from = room.players.indexOf(p);
      for (const x of room.players) sendTo(x, { t: 'emoji', e: msg.e, from, name: p.name });
      return;
    }
    if (msg.t === 'action' && room.game) {
      if ((rules.HOST_ACTIONS || ['nextRound']).includes(msg.action.type) && !isHost) return reply(cid, 'רק המארח/ת יכול/ה לעשות את זה');
      const res = rules.applyAction(room.game, p.pid, msg.action);
      if (res.error) return reply(cid, res.error);
      if (room.type === 'imposter') saveUsedWords(room.game.used);
      for (const pr of res.privates) sendTo(room.players.find(x => x.pid === pr.to), pr.msg);
      broadcast();
    }
  };
  const reply = (cid, text) => {
    const msg = { t: 'error', text };
    if (cid === 'self') receive(msg);
    else transport.send(cid, msg);
  };

  transport = hostTransport(code, {
    onReconnect: broadcast, // players may have missed updates while the host was offline
    onReady() {
      cidToPid.set('self', pid);
      handle('self', { t: 'join', pid, name: ui.name });
    },
    onConnect() {},
    onData: handle,
    onClose(cid) {
      const p = room.players.find(x => x.cid === cid);
      if (!p) return;
      if (room.game) p.connected = false;
      else room.players.splice(room.players.indexOf(p), 1);
      broadcast();
    },
    onError(err) {
      if (err.type === 'unavailable-id') {
        startHosting(randomCode()); // code collision, try another
      } else {
        fail('שגיאת חיבור: ' + (err.type || err.message));
      }
    },
  });
  send = msg => handle('self', msg);
}

// המתחזה: the words already played are remembered on the host's device, so the same word
// doesn't come back next evening either.
const USED_KEY = 'hathatul-im-used';
function loadUsedWords() { try { return JSON.parse(localStorage.getItem(USED_KEY) || '[]'); } catch { return []; } }
function saveUsedWords(used) { try { localStorage.setItem(USED_KEY, JSON.stringify(used.slice(-1500))); } catch {} }

// ---------- Test room ----------
// One person plays every seat, all cards face up. No network: the screen always shows the
// seat whose turn it is, so the normal controls act for that player.
function startTestRoom(n) {
  const names = [ui.name || 'שחקן 1', ...Array.from({ length: n - 1 }, (_, i) => `שחקן ${i + 2}`)];
  const ids = [pid, ...names.slice(1).map((_, i) => `test${i + 2}`)];
  const type = ui.gameType;
  const { createGame, applyAction, viewFor } = GAMES[type].rules;
  const game = createGame(ids.map((id, i) => ({ id, name: names[i] })), Math.random, { used: type === 'imposter' ? loadUsedWords() : [] });
  const room = {
    code: 'TEST', type, started: true, isHost: true, test: true,
    players: names.map((name, i) => ({ name, connected: true, isHost: i === 0 })),
  };
  const push = () => {
    const seat = game.players[game.turn].id;
    receive({ t: 'room', room, view: viewFor(game, seat, { revealAll: true }) });
  };
  // Every card is visible here, so the start-of-round peek step is skipped.
  const readyAll = () => {
    if (game.ready) for (const p of game.players) if (!game.ready.has(p.id)) applyAction(game, p.id, { type: 'ready' });
  };
  send = msg => {
    if (msg.t === 'emoji') return receive({ t: 'emoji', e: msg.e, from: game.turn, name: game.players[game.turn].name });
    if (msg.t !== 'action') return;
    const { action } = msg;
    const res = applyAction(game, game.players[game.turn].id, action);
    if (res.error) return receive({ t: 'error', text: res.error });
    if (type === 'battleship' && action.type === 'place') {
      for (const p of game.players) if (!p.ready) applyAction(game, p.id, { type: 'place', ships: Battleship.randomFleet() });
    }
    if (game.phase === 'peek') readyAll();
    push();
  };
  readyAll();
  ui.lastEventId = 0;
  push();
}

// ---------- Client ----------
function joinRoom(code) {
  const join = () => transport.send({ t: 'join', pid, name: ui.name });
  let answered = false;
  const transport = clientTransport(code, pid, {
    onOpen: join, // also after every reconnect, so the host re-sends the current state
    onData(msg) {
      if (msg.t === 'room') answered = true;
      lastMsgAt = Date.now();
      setNetIssue(false);
      receive(msg);
    },
    onClose() { setNetIssue(true); }, // the transport reconnects by itself
    onError(err) {
      fail(err.type === 'peer-unavailable' ? 'לא נמצא חדר עם הקוד הזה' : 'שגיאת חיבור: ' + (err.type || err.message));
    },
  });
  send = msg => transport.send(msg);
  // Heartbeat: re-join every 10s; the host answers with the current state, which repairs any
  // update lost on the way. If nothing arrives for a while, show that we're reconnecting.
  let lastMsgAt = Date.now();
  setInterval(() => {
    if (!answered) return;
    join();
    if (Date.now() - lastMsgAt > 16000) setNetIssue(true);
  }, 10000);
  // Keep asking until the host answers: the host's phone may be briefly away (e.g. sharing
  // the link), and messages sent meanwhile are not kept by the relay.
  const t0 = Date.now();
  const timer = setInterval(() => {
    if (answered || ui.screen !== 'connecting') return clearInterval(timer);
    const secs = (Date.now() - t0) / 1000;
    join();
    if (secs > 45) {
      clearInterval(timer);
      transport.close();
      fail(`המארח של חדר ${code} לא עונה. ודאו שהקוד נכון ושהמשחק פתוח אצל המארח על המסך, ונסו שוב.`);
    } else if (secs > 6) {
      ui.connectMsg = `מחכים למארח של חדר ${code}…<br><small>ודאו שהמשחק פתוח אצלו על המסך</small>`;
      render();
    }
  }, 2500);
}

function setNetIssue(on) {
  if (ui.netIssue === on) return;
  ui.netIssue = on;
  document.getElementById('net-issue')?.remove();
  if (on && (ui.screen === 'game' || ui.screen === 'lobby')) {
    const el = document.createElement('div');
    el.id = 'net-issue';
    el.textContent = '🔄 מתחבר מחדש למארח…';
    document.body.append(el);
  }
}

// Keep the screen on during a game: a sleeping phone drops its connection (fatal for the host).
let wakeLock = null;
async function keepAwake() {
  if (ui.screen !== 'game' || wakeLock || document.hidden || !navigator.wakeLock) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => { wakeLock = null; });
  } catch {}
}
document.addEventListener('visibilitychange', keepAwake);

function receive(msg) {
  if (msg.t === 'room') {
    if (drag?.started) cancelDrag();
    const before = snapshot();
    if (ui.dropFrom) Object.assign(before, ui.dropFrom); // animate from where the card was dropped
    ui.dropFrom = null;
    const prev = ui.view;
    let fresh = [];
    if (msg.view) {
      const evs = msg.view.events;
      if (ui.lastEventId !== undefined) fresh = evs.filter(e => e.id > ui.lastEventId);
      if (evs.length) ui.lastEventId = evs[evs.length - 1].id;
    } else {
      ui.lastEventId = 0; // in the lobby: animate everything from the first deal
    }
    if (fresh.some(e => e.type === 'roundEnd' || e.type === 'end')) ui.resultsReady = false;
    if (msg.room.type === 'battleship' && msg.view) prepareBattleshipEvents(fresh, msg.view);
    ui.room = msg.room;
    const prevTurnKey = ui.view && `${ui.view.round}-${ui.view.turn}-${ui.view.pending?.type}`;
    ui.view = msg.view;
    const key = ui.view && `${ui.view.round}-${ui.view.turn}-${ui.view.pending?.type}`;
    if (key !== prevTurnKey) ui.swapSlot = null;
    if (ui.nextSwapSlot !== null && ui.view?.pending?.type === 'swap') ui.swapSlot = ui.nextSwapSlot;
    ui.nextSwapSlot = null;
    ui.screen = msg.room.started ? 'game' : 'lobby';
    ui.error = '';
    if (!msg.room.test) history.replaceState(null, '', `?${new URLSearchParams({ ...ownParams(), room: msg.room.code })}`);
    render();
    if (ui.view) animate(fresh, before, prev);
    if (dropped) { clearTimeout(dropped.timer); dropped.clone.remove(); dropped = null; }
    return;
  } else if (msg.t === 'emoji') {
    if (ui.screen !== 'game') return;
    const mine = ui.view && msg.from === ui.view.me && !ui.room?.test;
    emojiFx(document.querySelector(`[data-seat="${msg.from}"]`), msg.e, mine ? '' : msg.name);
    play('pop');
    if (!mine) haptic('emoji');
    return;
  } else if (msg.t === 'reveal') {
    ui.reveal = { slot: msg.slot, card: msg.card };
    setTimeout(() => { ui.reveal = null; render(); }, 4000);
  } else if (msg.t === 'error') {
    if (ui.screen === 'connecting') return fail(msg.text); // e.g. the game already started
    if (dropped) { clearTimeout(dropped.timer); returnHome(dropped); dropped = null; }
    toast(msg.text);
    return;
  }
  render();
}

function animate(fresh, before, prev) {
  const v = ui.view;
  const myTurn = x => x && x.phase === 'play' && x.turn === x.me;
  const play_ = { quartets: playQuartetEvents, battleship: playBattleshipEvents, imposter: playImposterEvents }[v.type] || playEvents;
  play_(fresh, before, v).catch(() => {}).then(() => {
    if (fresh.some(e => e.type === 'roundEnd' || e.type === 'end')) {
      ui.resultsReady = true;
      render();
      const meId = v.players[v.me].id;
      const won = v.results?.some(r => r.winner && r.id === meId);
      if (won) { confetti(); haptic('win'); }
      play(won ? 'win' : 'lose');
    }
    if (myTurn(ui.view) && !myTurn(prev)) {
      turnFx();
      if (!ui.room?.test) { play('turn'); haptic('turn'); }
      if (document.hidden) flashTitle();
    }
  });
}

// While the page is in the background, flash the tab title when it becomes my turn.
const baseTitle = document.title;
let titleTimer = null;
function flashTitle() {
  clearInterval(titleTimer);
  let on = false;
  titleTimer = setInterval(() => {
    on = !on;
    document.title = on ? '🔔 התור שלך!' : baseTitle;
  }, 900);
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { clearInterval(titleTimer); document.title = baseTitle; }
});

function fail(text) {
  if (ui.screen === 'game' || ui.screen === 'lobby') {
    toast(text);
  } else {
    ui.screen = 'home';
    ui.error = text;
    render();
  }
}

const localParam = () => (new URLSearchParams(location.search).has('local') ? { local: '1' } : {});
// local + debug: kept when moving between screens (debug is not put in links shared with friends)
const ownParams = () => ({ ...localParam(), ...(new URLSearchParams(location.search).has('debug') ? { debug: '1' } : {}) });
const homeUrl = () => location.pathname + (Object.keys(ownParams()).length ? `?${new URLSearchParams(ownParams())}` : '');
// The phone's back button: from a game's page back to the list; inside a room it asks first.
let roomGuard = false;
addEventListener('popstate', () => {
  if (ui.screen === 'home') { ui.homeView = history.state?.home === 'game' ? 'game' : 'list'; ui.error = ''; return render(); }
  if (ui.screen === 'lobby' || ui.screen === 'game' || ui.screen === 'connecting') {
    if (ui.room?.test || confirm('לצאת מהחדר?')) { location.href = homeUrl(); return; }
    history.pushState({ room: 1 }, ''); // stay
  }
});
function guardRoom() { if (!roomGuard) { roomGuard = true; history.pushState({ room: 1 }, ''); } }
const randomCode = () => Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join('');

let toastTimer;
function toast(text) {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

// ---------- Rendering ----------
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function cardHtml(c, { size = '', act = '', data = '', cls = '', k = '' } = {}) {
  const attrs = `${act ? `data-act="${act}" role="button" tabindex="0"` : ''} ${data} ${k ? `data-k="${k}"` : ''}`;
  if (!c) return `<div class="card back ${size} ${cls} ${act ? 'clickable' : ''}" ${attrs}><span>🐾</span><img class="art" src="art/hc/back.webp" alt="" draggable="false"></div>`;
  if (c.kind === 'power') {
    const p = POWERS[c.power];
    return `<div class="card power ${size} ${cls} ${act ? 'clickable' : ''}" ${attrs}><b>${p.icon}</b><img class="art" src="art/${{ peek: 'eyes', swap: 'swap', draw2: 'victory' }[c.power]}.png" alt="" draggable="false"><small>${p.label}</small></div>`;
  }
  const cat = c.value <= 6;
  return `<div class="card num ${cat ? 'cat' : 'mouse'} ${size} ${cls} ${act ? 'clickable' : ''}" ${attrs}>
    <i class="corner">${c.value}</i><b>${c.value}</b><span>${cat ? '🐱' : '🐭'}</span><img class="art" src="art/hc/${c.value}.webp" alt="" draggable="false"><i class="corner2">${c.value}</i></div>`;
}

function render() {
  if (drag?.started) { ui.renderQueued = true; return; }
  $app.classList.toggle('game', ui.screen === 'game');
  $app.classList.remove('bs');
  document.body.classList.remove('bs-on');
  keepAwake();
  if (ui.screen === 'home') return renderHome();
  guardRoom();
  if (ui.screen === 'connecting') {
    $app.innerHTML = `<div class="panel center"><div class="spinner"></div><p>${ui.connectMsg || 'מתחבר…'}</p>
      <button class="ghost" data-act="cancelJoin">ביטול</button></div>`;
    return;
  }
  if (ui.screen === 'lobby') return renderLobby();
  if (ui.room.type === 'battleship') {
    ui.headerButtons = headerButtons();
    ui.emojiBar = emojiBar();
    $app.innerHTML = renderBattleshipHud(ui.view, ui);
    $app.classList.add('bs');
    document.body.classList.add('bs-on');
    syncBattleship(ui.view, ui);
    return;
  } else if (ui.room.type === 'imposter') {
    ui.headerButtons = headerButtons();
    ui.emojiBar = emojiBar();
    // keep a half-typed clue (and focus) across re-renders caused by other players' updates
    const input = document.getElementById('imClue');
    const typed = input?.value, focused = input && document.activeElement === input;
    $app.innerHTML = renderImposter(ui.view, ui);
    const again = document.getElementById('imClue');
    if (again && typed) again.value = typed;
    if (again && focused) again.focus();
  } else if (ui.room.type === 'quartets') {
    ui.headerButtons = headerButtons();
    ui.emojiBar = emojiBar();
    $app.innerHTML = renderQuartets(ui.view, ui);
  } else {
    renderGame();
  }
  for (const el of $app.querySelectorAll('[data-k]')) if (dragTargets(el.dataset.k)) el.classList.add('draggable');
}

// Shared by both games' screens.
const headerButtons = () => `
  <button class="ghost" data-act="${ui.room.test ? 'exitTest' : 'exitGame'}">יציאה</button>
  <button class="ghost icon-btn" data-act="toggleSound" aria-label="צלילים" title="צלילים">${sfxSettings.sound ? '🔊' : '🔇'}</button>
  <button class="ghost icon-btn" data-act="toggleHaptics" aria-label="רטט" title="רטט">${sfxSettings.haptics ? '📳' : '📴'}</button>
  ${ui.room.test && ui.room.type === 'hathatul' ? `<button class="ghost" data-act="toggleLog">${ui.showLog ? 'הסתר יומן' : 'יומן'}</button>` : ''}`;
const emojiBar = () => `<div class="emoji-bar" role="group" aria-label="תגובות">${EMOJIS.map(e => `<button class="emoji-btn" data-act="emoji" data-e="${e}">${e}</button>`).join('')}</div>`;

function renderHome() {
  const tiles = `
      <div class="game-pick" role="list" aria-label="המשחקים">
        ${Object.entries(GAMES).map(([id, g]) => `<button class="game-card" data-act="pickGame" data-g="${id}">
          <span class="gc-icon">${g.icon}</span><img class="gc-art" src="art/${g.art}.png" alt=""><b>${g.name}</b></button>`).join('')}
        <a class="game-card gc-dungeon" href="dungeon.html${debugOn ? '?debug=1' : ''}"><span class="gc-icon">🐉</span><img class="gc-art" src="art/dragon.png" alt=""><b>המבוך</b><small>הרפתקה – לבד או עם חברים</small></a>
        <a class="game-card gc-arena" href="arena.html${debugOn ? '?debug=1' : ''}"><span class="gc-icon">🔫</span><img class="gc-art" src="art/pistol.png" alt=""><b>זירה</b><small>יריות בזמן אמת</small></a>
        <a class="game-card gc-flip" href="flip.html${debugOn ? '?debug=1' : ''}"><span class="gc-icon">🙃</span><img class="gc-art" src="flip/ui/char_green_front.png" alt=""><b>עולם הפוך</b><small>מטים את הטלפון – הכבידה מתהפכת</small></a>
        <a class="game-card gc-unicorn" href="unicorn.html${debugOn ? '?debug=1' : ''}"><span class="gc-icon">🦄</span><img class="gc-art" src="unicorn/sprites/unicorn.webp" alt="" onerror="this.parentNode.classList.add('noart');this.remove()"><b>ניצנוץ</b><small>חד־קרן מדבר – חוזר אחריכם בקול מצחיק</small></a>
        <a class="game-card gc-space" href="space.html${debugOn ? '?debug=1' : ''}"><span class="gc-icon">🚀</span><span class="gc-art" aria-hidden="true"></span><b>תחנת החלל</b><small>כורים גבישים, בונים צי ופותחים את השער הבין־גלקטי</small></a>
        <a class="game-card gc-mystery" href="mystery.html${debugOn ? '?debug=1' : ''}"><span class="gc-icon">🕵️</span><img class="gc-art" src="mystery/portraits/dana.webp" alt="" onerror="this.parentNode.classList.add('noart');this.remove()"><b>מי עשה את זה?</b><small>תעלומות בלש – מי גנב את האוצר?</small></a>
      </div>`;
  const joinBox = `
      <div class="or">יש לכם קוד חדר? (המשחק נקבע לפי החדר)</div>
      <div class="row">
        <input id="code" maxlength="4" value="${esc(ui.joinCode)}" placeholder="קוד חדר" dir="ltr">
        <button data-act="join">הצטרף</button>
      </div>`;
  const nameBox = `<label>השם שלך<input id="name" maxlength="16" value="${esc(ui.name)}" placeholder="למשל: אורי"></label>`;
  const footer = `
      ${installHtml()}
      <button class="ghost gfx-toggle" data-act="gfx">🎨 גרפיקה: ${gfxMode() === 'rich' ? 'מלאה' : 'פשוטה'} <small>(לחצו להחלפה)</small></button>
      <p class="version">גרסה ${VERSION}</p>`;
  // 1) all the games
  if (ui.homeView !== 'game') {
    $app.innerHTML = `
    <div class="panel home">
      <h1 class="home-title"><img class="brand-art big" src="art/die.png" alt=""><span class="brand-emoji">🎲</span> ערב משחקים</h1>
      <p class="sub">בחרו משחק:</p>
      ${tiles}
      ${ui.error ? `<p class="err">${esc(ui.error)}</p>` : ''}
      ${nameBox}
      ${joinBox}
      ${footer}
    </div>`;
    return;
  }
  // 2) one game: create a room, join, rules – with a way back to the list
  const g = GAMES[ui.gameType];
  $app.innerHTML = `
    <div class="panel home">
      <button class="back-btn" data-act="homeList">→ כל המשחקים</button>
      <h1 class="game-title"><img class="gc-art-title" src="art/${g.art}.png" alt=""><span class="brand-emoji">${g.icon}</span> ${g.name}</h1>
      <p class="sub">${{ battleship: 'משחק אונליין לשני שחקנים.', imposter: 'משחק מילים אונליין ל-3 עד 6 שחקנים.' }[ui.gameType] || 'משחק קלפים אונליין ל-2 עד 6 שחקנים.'} ${g.blurb}</p>
      ${ui.error ? `<p class="err">${esc(ui.error)}</p>` : ''}
      ${nameBox}
      <button class="primary" data-act="create">צור חדר ${g.name}</button>
      ${joinBox}
      ${debugOn ? `<div class="or">או</div>
      <div class="row test-row">
        <button data-act="test">🧪 חדר בדיקה</button>
        <select id="testN" aria-label="מספר שחקנים">${({ battleship: [2], imposter: [3, 4, 5, 6] }[ui.gameType] || [2, 3, 4, 5, 6]).map(n => `<option value="${n}">${n} שחקנים</option>`).join('')}</select>
      </div>
      <p class="hint">בחדר בדיקה משחקים לבד את כל השחקנים, וכל הקלפים גלויים.</p>` : ''}
      <details class="rules"><summary>איך משחקים ${g.name}?</summary>${{ quartets: quartetsRulesHtml, battleship: battleshipRulesHtml, imposter: imposterRulesHtml }[ui.gameType]?.() || rulesHtml()}</details>
      ${footer}
    </div>`;
}

function installHtml() {
  if (standalone) return '';
  if (installPrompt) return `<button class="install-btn" data-act="install">📲 התקינו את ערב משחקים כאפליקציה</button>`;
  if (isIOSDevice) {
    return `<details class="install-ios"><summary>📲 התקנה כאפליקציה במסך הבית</summary>
      <ol>
        <li>פתחו את הדף ב-<b>Safari</b> (מתוך אפליקציות אחרות, כמו וואטסאפ או Claude, ההתקנה לא זמינה)</li>
        <li>לחצו על כפתור השיתוף <b>⬆️</b></li>
        <li>בחרו <b>"הוסף למסך הבית"</b> ואז <b>"הוסף"</b></li>
      </ol></details>`;
  }
  return '';
}

function rulesHtml() {
  return `<ul>
    <li>לכל שחקן 4 קלפים הפוכים. בתחילת כל סיבוב מציצים רק בשני הקלפים החיצוניים, וצריך לזכור אותם!</li>
    <li>בתורך: שולפים קלף מהקופה, או לוקחים את הקלף העליון מערימת הזריקה.</li>
    <li>אפשר להחליף קלף מהיד בקלף ששלפת (הקלף הישן נזרק), או לזרוק את הקלף ששלפת מהקופה.</li>
    <li>החתולים (0–6) שווים מעט נקודות, והעכברים (7–9) שווים הרבה.</li>
    <li>קלפי כוח: 👁️ <b>הצצה</b> בקלף שלך · 🔄 <b>החלפה</b> של קלף שלך בקלף של יריב (בלי להסתכל) · ✌️ <b>שלוף 2</b>: עד שתי שליפות נוספות.</li>
    <li>אחרי סבב שלם אפשר לקרוא <b>"חתחתול!"</b> בתחילת התור. לכל השאר נשאר עוד תור אחד, ואז כל הקלפים נחשפים.</li>
    <li>אפשר ללחוץ על קלפים או לגרור אותם. בזמן גרירה מסומנים כל המקומות שאפשר להניח בהם את הקלף.</li>
    <li>מי שסכום הקלפים שלו הכי נמוך מנצח בסיבוב. הנקודות מצטברות, והכי מעט נקודות בסוף הוא המנצח.</li>
  </ul>`;
}

function renderLobby() {
  const r = ui.room;
  const link = `${location.origin}${location.pathname}?${new URLSearchParams({ ...localParam(), room: r.code })}`;
  $app.innerHTML = `
    <div class="panel lobby">
      <div class="lobby-game">${GAMES[r.type]?.icon || ''} ${GAMES[r.type]?.name || ''}</div>
      <h2>חדר <span class="code" dir="ltr">${r.code}</span></h2>
      <p class="sub">שלחו לחברים את הקישור או את הקוד:</p>
      <div class="row"><input readonly value="${esc(link)}" dir="ltr" id="link"><button data-act="copy">העתק</button></div>
      <h3>שחקנים (${r.players.length}/${GAMES[r.type]?.rules.MAX_PLAYERS || MAX_PLAYERS})</h3>
      <ul class="plist">${r.players.map(p => `<li>${p.isHost ? '👑 ' : '🐱 '}${esc(p.name)}</li>`).join('')}</ul>
      ${r.isHost
        ? `<button class="primary" data-act="start" ${r.players.length < (GAMES[r.type]?.rules.MIN_PLAYERS || MIN_PLAYERS) ? 'disabled' : ''}>התחל ${GAMES[r.type]?.name || 'משחק'}</button>
           ${r.players.length < (GAMES[r.type]?.rules.MIN_PLAYERS || MIN_PLAYERS) ? `<p class="sub">מחכים לשחקנים נוספים… (צריך לפחות ${GAMES[r.type]?.rules.MIN_PLAYERS || MIN_PLAYERS})</p>` : ''}`
        : `<p class="sub">מחכים שהמארח/ת יתחיל/ה את המשחק…</p>`}
      <p class="hint">המארח/ת צריך/ה להשאיר את הדף פתוח לאורך כל המשחק.</p>
      <button class="ghost" data-act="exitGame">→ יציאה מהחדר</button>
    </div>`;
}

function statusText(v) {
  const meP = v.players[v.me];
  const cur = v.players[v.turn];
  if (v.phase === 'peek') {
    const order = `<div class="order-line">🔀 סדר התורות בסיבוב: ${v.order.map(i => esc(v.players[i].name)).join(' ← ')}</div>`;
    return (meP.ready ? 'מחכים שכולם יסיימו להציץ…' : 'זכרו את שני הקלפים החיצוניים שלכם!') + order;
  }
  if (v.phase === 'roundEnd') return 'הסיבוב נגמר!';
  const pend = v.pending;
  if (v.turn !== v.me) {
    if (pend?.type === 'drawn') return `${esc(cur.name)} שלף/ה קלף…`;
    if (pend?.type === 'swap') return `${esc(cur.name)} בוחר/ת קלפים להחלפה…`;
    if (pend?.type === 'peek') return `${esc(cur.name)} מציץ/ה…`;
    return `התור של ${esc(cur.name)}`;
  }
  if (!pend) return 'התור שלך! שלפו מהקופה או קחו מערימת הזריקה.';
  if (pend.type === 'draw2') return `שלוף 2: שלפו קלף מהקופה (${pend.remaining === 2 ? 'שליפה ראשונה' : 'שליפה אחרונה'}).`;
  if (pend.type === 'peek') return 'בחרו קלף שלכם להציץ בו.';
  if (pend.type === 'swap') return ui.swapSlot === null ? 'בחרו קלף שלכם להחלפה.' : 'עכשיו בחרו קלף של יריב.';
  if (pend.card.kind === 'power') return 'שלפתם קלף כוח! להשתמש בו או לזרוק?';
  return pend.source === 'discard' ? 'בחרו איזה קלף ביד להחליף.' : 'בחרו קלף ביד להחלפה, או זרקו את הקלף.';
}

function renderGame() {
  const v = ui.view;
  const myTurn = v.phase === 'play' && v.turn === v.me;
  const pend = v.pending;
  const hl = (pi, slot) => v.highlight?.players.some(h => h.pi === pi && h.slot === slot) ? 'hl' : '';

  // Opponents in this round's turn order, starting with whoever plays after me.
  const myPos = v.order.indexOf(v.me);
  const seatNo = i => v.order.indexOf(i) + 1;
  const badge = i => `<span class="seat" title="מקום בסדר התורות">${seatNo(i)}</span>`;
  const opps = v.order
    .map((_, k) => v.order[(myPos + 1 + k) % v.order.length])
    .filter(i => i !== v.me)
    .map(i => ({ p: v.players[i], i }))
    .map(({ p, i }) => {
      const swapTarget = myTurn && pend?.type === 'swap' && ui.swapSlot !== null;
      const conn = ui.room.players[i]?.connected === false ? ' <small class="off">(מנותק/ת)</small>' : '';
      return `<div class="opp ${v.turn === i && v.phase === 'play' ? 'active' : ''}" data-seat="${i}">
        <div class="oname">${badge(i)}${v.calledBy === i ? '📣 ' : ''}${esc(p.name)}${conn} <span class="pts">${p.total} נק׳</span></div>
        <div class="ohand">${p.hand.map((c, s) => cardHtml(c, {
          size: 'sm', cls: hl(i, s), k: `h${i}-${s}`,
          act: swapTarget ? 'swapTarget' : '', data: `data-p="${i}" data-s="${s}"`,
        })).join('')}</div>
        ${v.phase === 'peek' ? `<div class="tag">${p.ready ? '✓ מוכן/ה' : 'מציץ/ה…'}</div>` : ''}
      </div>`;
    }).join('');

  const meP = v.players[v.me];
  const slotAct = myTurn && ((pend?.type === 'drawn' && pend.card?.kind === 'num') || pend?.type === 'peek' || pend?.type === 'swap')
    ? (pend.type === 'drawn' ? 'replace' : pend.type === 'peek' ? 'peek' : 'swapMine') : '';
  const myHand = meP.hand.map((c, s) => {
    let card = c;
    if (ui.reveal && ui.reveal.slot === s && v.phase === 'play') card = ui.reveal.card;
    const sel = pend?.type === 'swap' && ui.swapSlot === s ? 'sel' : '';
    return `<div class="slot">${cardHtml(card, { act: slotAct, k: `h${v.me}-${s}`, data: `data-s="${s}"`, cls: `${hl(v.me, s)} ${sel} ${card && !c ? 'revealed' : ''}` })}<span>${s + 1}</span></div>`;
  }).join('');

  const canDraw = myTurn && (!pend || pend.type === 'draw2');
  const canTake = myTurn && !pend && v.discardTop?.kind === 'num';
  let drawn = '';
  if (pend?.type === 'drawn' && v.phase === 'play') {
    const btns = [];
    if (myTurn && pend.card.kind === 'power') btns.push(`<button class="primary" data-act="usePower">השתמש</button>`);
    if (myTurn && pend.source === 'deck') btns.push(`<button data-act="discardDrawn">זרוק</button>`);
    drawn = `<div class="pile drawn"><div class="plabel">${myTurn ? 'הקלף שלך' : 'נשלף'}</div>${cardHtml(pend.card, { k: 'drawn' })}<div class="btns">${btns.join('')}</div></div>`;
  } else {
    // Empty spot that becomes the drop target when dragging a card off the deck.
    drawn = `<div class="pile drawslot-pile"><div class="plabel">שלוף לכאן</div><div class="card dropslot" ${canDraw ? 'data-k="drawslot"' : ''}></div></div>`;
  }

  const controls = [];
  if (v.phase === 'peek' && !meP.ready) controls.push(`<button class="primary pulse" data-act="ready">זכרתי! הסתר את הקלפים</button>`);
  if (myTurn && !pend && v.canCall) controls.push(`<button class="call" data-act="askCall">📣 חתחתול!</button>`);
  // Calling ends the round for everyone, so it is confirmed first (easy to tap by mistake).
  if (!(myTurn && !pend && v.canCall)) ui.confirmCall = false;
  if (myTurn && (pend?.type === 'peek' || pend?.type === 'swap')) controls.push(`<button data-act="skipPower">דלג</button>`);

  $app.innerHTML = `
    <header class="top">
      <div><b>חתחתול</b> · ${ui.room.test ? '🧪 חדר בדיקה' : `חדר <span dir="ltr">${ui.room.code}</span>`} · סיבוב ${v.round}</div>
      ${headerButtons()}
    </header>
    ${v.calledBy !== null && v.phase === 'play' ? `<div class="lastcall">📣 ${esc(v.players[v.calledBy].name)} קרא/ה חתחתול! ${v.calledBy === v.me ? 'מחכים שכולם ישחקו תור אחרון…' : 'זה הסבב האחרון!'}</div>` : ''}
    <section class="opps">${opps}</section>
    <section class="table">
      <div class="pile"><div class="plabel">קופה (${v.deckCount})</div>${cardHtml(null, { act: canDraw ? 'drawDeck' : '', cls: canDraw ? 'glow' : '', k: 'deck' })}</div>
      <div class="pile"><div class="plabel">ערימת זריקה</div>${v.discardTop ? cardHtml(v.discardTop, { act: canTake ? 'takeDiscard' : '', cls: canTake ? 'glow' : '', k: 'discard' }) : '<div class="card empty" data-k="discard"></div>'}</div>
      ${drawn}
    </section>
    <div class="status ${myTurn ? 'mine' : ''}">${statusText(v)}</div>
    <div class="controls">${controls.join('')}</div>
    <section class="me ${myTurn ? 'active' : ''}" data-seat="${v.me}">
      <div class="oname">${badge(v.me)}${v.calledBy === v.me ? '📣 ' : ''}${esc(meP.name)} ${ui.room.test ? "(בתור)" : "(את/ה)"} <span class="pts">${meP.total} נק׳</span></div>
      <div class="hand">${myHand}</div>
    </section>
    ${emojiBar()}
    ${ui.showLog && ui.room.test ? `<section class="log">${v.log.slice().reverse().map(l => `<div>${esc(l)}</div>`).join('')}</section>` : ''}
    ${v.phase === 'roundEnd' && ui.resultsReady ? resultsHtml(v) : ''}
    ${ui.confirmCall ? `<div class="overlay"><div class="panel confirm-call" role="dialog" aria-modal="true">
      <div class="cc-icon">📣</div>
      <h2>לקרוא חתחתול?</h2>
      <p>לכל שאר השחקנים יישאר תור אחד אחרון, ואז כל הקלפים נחשפים והסיבוב נגמר.</p>
      <button class="call" data-act="call">כן, חתחתול!</button>
      <button data-act="cancelCall">ביטול, להמשיך לשחק</button>
    </div></div>` : ''}`;
}

function resultsHtml(v) {
  const rows = v.results.slice().sort((a, b) => a.total - b.total)
    .map((r, i) => `<tr class="${r.winner ? 'win' : ''}" style="--i:${i}"><td>${r.winner ? '<span class="trophy">🏆</span> ' : ''}${esc(r.name)}</td><td>${r.score}</td><td>${r.total}</td></tr>`).join('');
  const hands = v.players.map(p => `<div class="rhand"><span>${esc(p.name)}</span><div>${p.hand.map(c => cardHtml(c, { size: 'xs' })).join('')}</div></div>`).join('');
  return `<div class="overlay"><div class="panel results">
    <h2>סוף סיבוב ${v.round}</h2>
    <div class="rhands">${hands}</div>
    <table><thead><tr><th>שחקן</th><th>סיבוב</th><th>סה״כ</th></tr></thead><tbody>${rows}</tbody></table>
    ${ui.room.isHost ? `<button class="primary" data-act="nextRound">סיבוב הבא</button>` : `<p class="sub">מחכים למארח/ת…</p>`}
    <button class="ghost" data-act="closeResults">הצג את השולחן</button>
  </div></div>`;
}

// ---------- Debug (?debug=1) ----------
// Enables the test room; diagnostics go to the browser console only.
const debugOn = new URLSearchParams(location.search).has('debug');
function dbg(text) {
  if (debugOn) console.debug('[hathatul]', text);
}
setNetLog(text => dbg('net ' + text));

// ---------- Drag & drop ----------
// Every drag maps to the same actions as clicking. Dropping outside a target returns the card.
let drag = null; // in-progress drag
let dropped = null; // card dropped on a target, waiting for the host's answer

function dragTargets(key) {
  if (ui.room?.type === 'quartets') {
    return ui.screen === 'game' ? quartetsDragTargets(key, ui.view, (type, extra) => send({ t: 'action', action: { type, ...extra } })) : null;
  }
  const v = ui.view;
  if (ui.screen !== 'game' || !v || v.phase !== 'play' || v.turn !== v.me) return null;
  const pend = v.pending, me = v.me;
  const act = (type, extra = {}) => send({ t: 'action', action: { type, ...extra } });
  const mySlots = (hint, go) => [0, 1, 2, 3].map(s => ({ key: `h${me}-${s}`, hint, go: () => go(s) }));
  const T = [];
  if (key === 'deck' && (!pend || pend.type === 'draw2')) {
    T.push({ key: 'drawslot', hint: 'שלוף', as: 'deck', go: () => act('drawDeck') });
  } else if (key === 'discard' && !pend && v.discardTop?.kind === 'num') {
    T.push(...mySlots('החלף', s => act('takeDiscard', { slot: s })).map(t => ({ ...t, as: 'drawn' })));
  } else if (key === 'drawn' && pend?.type === 'drawn') {
    const c = pend.card;
    if (pend.source === 'deck') T.push({ key: 'discard', hint: 'זרוק', go: () => act('discardDrawn') });
    if (c.kind === 'num') T.push(...mySlots('החלף', s => act('replace', { slot: s })));
    else if (c.power === 'peek') T.push(...mySlots('הצץ', s => { act('usePower'); act('peek', { slot: s }); }));
    else if (c.power === 'swap') T.push(...mySlots('להחלפה', s => { ui.nextSwapSlot = s; act('usePower'); }));
    else if (c.power === 'draw2') T.push({ key: 'deck', hint: 'השתמש', go: () => act('usePower') });
    T.forEach(t => { t.as = 'drawn'; });
  } else if (pend?.type === 'swap' && /^h\d+-\d$/.test(key)) {
    const [pi, slot] = key.slice(1).split('-').map(Number);
    if (pi === me) {
      v.players.forEach((p, i) => {
        if (i !== me) for (let s = 0; s < 4; s++) T.push({ key: `h${i}-${s}`, hint: 'החלף', as: key, go: () => act('swap', { slot, target: i, targetSlot: s }) });
      });
    } else {
      T.push(...mySlots('החלף', s => act('swap', { slot: s, target: pi, targetSlot: slot })).map(t => ({ ...t, as: key })));
    }
  }
  return T.length ? T : null;
}

function startDrag() {
  drag.started = true;
  dbg('drag started');
  drag.targets = drag.targets
    .map(t => ({ ...t, el: $app.querySelector(`[data-k="${t.key}"]`) }))
    .filter(t => t.el);
  for (const t of drag.targets) {
    t.el.classList.add('drop-ok');
    t.el.dataset.hint = t.hint;
    t.el.closest('.drawslot-pile')?.classList.add('show');
  }
  document.body.classList.add('dragging');
  drag.el.classList.add('drag-src');
  const r = drag.rect;
  const clone = document.createElement('div');
  clone.className = 'drag-clone';
  clone.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
  clone.innerHTML = drag.el.outerHTML;
  const c = clone.firstElementChild;
  c.classList.remove(...STRIP);
  c.removeAttribute('data-k');
  c.style.setProperty('--w', r.width + 'px');
  document.getElementById('fx').append(clone);
  drag.clone = clone;
  haptic('tap');
}

function hitTarget(x, y) {
  let best = null, bestD = Infinity;
  for (const t of drag.targets) {
    const r = t.el.getBoundingClientRect();
    const pad = 14;
    if (x < r.left - pad || x > r.right + pad || y < r.top - pad || y > r.bottom + pad) continue;
    const d = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2));
    if (d < bestD) { bestD = d; best = t; }
  }
  return best;
}

function clearDragUi() {
  document.body.classList.remove('dragging');
  for (const el of $app.querySelectorAll('.drop-ok, .drop-hover, .show')) {
    el.classList.remove('drop-ok', 'drop-hover', 'show');
    delete el.dataset.hint;
  }
}

// Slides a dragged card back to where it came from.
function returnHome({ clone, el, key, tilt = 0 }) {
  const home = (el.isConnected ? el : $app.querySelector(`[data-k="${key}"]`)) || el;
  const done = () => { clone.remove(); home.classList?.remove('drag-src'); };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !home.isConnected) return done();
  const from = clone.getBoundingClientRect(), to = home.getBoundingClientRect();
  clone.style.transform = '';
  clone.style.left = to.left + 'px';
  clone.style.top = to.top + 'px';
  clone.animate([
    { transform: `translate(${from.left - to.left}px,${from.top - to.top}px) rotate(${tilt}deg) scale(1.08)` },
    { transform: 'translate(0,0) rotate(0) scale(1)' },
  ], { duration: 380, easing: 'cubic-bezier(.3,1.35,.5,1)' }).finished.then(done);
}

function cancelDrag() {
  const d = drag;
  drag = null;
  releaseLock();
  clearDragUi();
  returnHome(d);
  if (ui.renderQueued) { ui.renderQueued = false; render(); }
}

// While a finger holds a card the page is locked (overflow hidden, touch-action none), so
// the browser has nothing to scroll. iOS Safari ignores preventDefault on touchmove since
// iOS 15; locking the page is what reliably works there.
let lockedY = null;
function lockScroll() {
  if (lockedY !== null) return;
  lockedY = scrollY;
  document.documentElement.classList.add('drag-lock');
}
function unlockScroll() {
  if (lockedY === null) return;
  document.documentElement.classList.remove('drag-lock');
  if (scrollY !== lockedY) scrollTo(0, lockedY);
  lockedY = null;
}

// Why a card can't be dragged right now (shown when someone tries).
function whyNotDraggable(key) {
  if (ui.room?.type === 'quartets') return quartetsWhy(key, ui.view);
  const v = ui.view;
  if (!v) return null;
  const meP = v.players[v.me];
  if (v.phase === 'peek') return meP.ready ? 'מחכים שכל השחקנים יסיימו להציץ…' : 'קודם לחצו על "זכרתי!" כדי להתחיל לשחק';
  if (v.phase !== 'play') return null;
  if (v.turn !== v.me) return `זה התור של ${v.players[v.turn].name}`;
  const pend = v.pending;
  const mine = key.startsWith(`h${v.me}-`);
  if (!pend) {
    if (key === 'discard') return 'אי אפשר לקחת קלף כוח מערימת הזריקה';
    if (mine) return 'קודם שלפו קלף מהקופה או מערימת הזריקה';
    return 'אי אפשר להזיז את הקלף הזה';
  }
  if (pend.type === 'drawn') return mine ? 'גררו את הקלף שנשלף אל הקלף שרוצים להחליף' : 'כבר שלפתם קלף. גררו אותו ליד או לערימת הזריקה';
  if (pend.type === 'draw2') return 'גררו קלף מהקופה';
  if (pend.type === 'peek') return 'לחצו על קלף שלכם כדי להציץ בו';
  if (pend.type === 'swap') return 'גררו קלף שלכם אל קלף של יריב';
  return null;
}
let nudge = null;

$app.addEventListener('pointerdown', e => {
  const el = e.target.closest('[data-k]');
  nudge = el && !el.classList.contains('draggable') && $app.classList.contains('game') ? { el, x0: e.clientX, y0: e.clientY } : null;
  dbg(`down ${e.pointerType} ${el ? el.dataset.k : '-'} ${el?.classList.contains('draggable') ? 'draggable' : 'not-draggable'}${drag ? ' BUSY-drag' : ''}${dropped ? ' BUSY-drop' : ''}`);
  if (e.button !== 0 || drag || dropped) return;
  const targets = el?.classList.contains('draggable') && dragTargets(el.dataset.k);
  if (!targets) return;
  drag = { el, key: el.dataset.k, targets, x0: e.clientX, y0: e.clientY, lastX: e.clientX, tilt: 0, rect: el.getBoundingClientRect(), started: false, pid: e.pointerId };
  if (e.pointerType !== 'mouse') lockScroll();
});
// Runs after the drag handlers below (registered later on the same target).
const releaseLock = () => setTimeout(() => { if (!drag) unlockScroll(); }, 0);

addEventListener('pointermove', e => {
  if (nudge && Math.hypot(e.clientX - nudge.x0, e.clientY - nudge.y0) > 10) {
    const why = whyNotDraggable(nudge.el.dataset.k);
    if (why) {
      toast(why);
      play('nope');
      haptic('nope');
      nudge.el.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px) rotate(-3deg)' }, { transform: 'translateX(6px) rotate(3deg)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(0)' }], { duration: 360 });
      document.querySelector('[data-act="ready"]')?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.15)' }, { transform: 'scale(1)' }], { duration: 500 });
    }
    nudge = null;
  }
  if (!drag || e.pointerId !== drag.pid) return;
  const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
  if (!drag.started) {
    if (Math.hypot(dx, dy) < 6) return;
    startDrag();
  }
  e.preventDefault();
  drag.tilt = Math.max(-14, Math.min(14, drag.tilt * 0.8 + (e.clientX - drag.lastX) * 0.6));
  drag.lastX = e.clientX;
  drag.clone.style.transform = `translate(${dx}px,${dy}px) rotate(${drag.tilt}deg) scale(1.08)`;
  // Near the top/bottom edge, scroll so targets off-screen can be reached.
  const edge = 60;
  if (e.clientY > innerHeight - edge) scrollBy(0, 14);
  else if (e.clientY < edge) scrollBy(0, -14);
  const hit = hitTarget(e.clientX, e.clientY);
  if (hit !== drag.hover) {
    drag.hover?.el.classList.remove('drop-hover');
    hit?.el.classList.add('drop-hover');
    drag.hover = hit;
  }
}, { passive: false });

addEventListener('pointerup', e => {
  if (!drag || e.pointerId !== drag.pid) return;
  if (!drag.started) {
    // Touch on a draggable card: its touchstart was cancelled (to stop scrolling), so the
    // browser sends no click. Treat the tap as the click here.
    const el = drag.el;
    drag = null;
    if (e.pointerType !== 'mouse' && el.dataset.act) {
      ui.justDragged = true; // swallow a click if the browser sends one anyway
      setTimeout(() => { ui.justDragged = false; }, 400);
      onAct(el);
    }
    return;
  }
  ui.justDragged = true;
  setTimeout(() => { ui.justDragged = false; }, 0);
  const hit = hitTarget(e.clientX, e.clientY);
  if (!hit) return cancelDrag();
  const d = drag;
  drag = null;
  clearDragUi();
  const r = d.clone.getBoundingClientRect();
  ui.dropFrom = { [hit.as || d.key]: { rect: r, html: d.el.outerHTML } };
  dropped = { clone: d.clone, el: d.el, key: d.key, timer: setTimeout(() => { if (dropped) { returnHome(dropped); dropped = null; } }, 4000) };
  ui.renderQueued = false;
  hit.go();
});

// Stop the page from scrolling as soon as a finger lands on a draggable card. WebKit
// (every iPhone browser, and in-app browsers) decides to scroll on touchstart.
$app.addEventListener('touchstart', e => {
  if (e.target.closest('.draggable')) e.preventDefault();
  dbg(`touchstart prevented=${e.defaultPrevented}`);
}, { passive: false });

// iOS Safari ignores touch-action on its own and scrolls the page instead of dragging;
// cancelling the touch move while a card is held keeps the finger on the card.
addEventListener('touchmove', e => {
  if (drag) e.preventDefault();
}, { passive: false });

addEventListener('pointerup', () => { nudge = null; releaseLock(); });
addEventListener('pointercancel', e => {
  dbg('POINTERCANCEL (browser took over the gesture)');
  releaseLock();
  if (drag && e.pointerId === drag.pid) {
    if (drag.started) cancelDrag();
    else drag = null;
  }
});

// A drag must not also count as a click on the card it started from.
$app.addEventListener('click', e => {
  if (ui.justDragged) { e.stopPropagation(); e.preventDefault(); }
}, true);

// ---------- Events ----------
function onAct(el) {
  const act = el.dataset.act;
  const s = el.dataset.s !== undefined ? Number(el.dataset.s) : undefined;
  const action = type => send({ t: 'action', action: { type, ...extra } });
  let extra = {};
  switch (act) {
    case 'create':
    case 'join': {
      const name = document.getElementById('name').value.trim();
      if (!name) { ui.error = 'נא להזין שם'; return render(); }
      ui.name = name;
      store.set('hathatul-name', name);
      ui.connectMsg = '';
      if (act === 'join') {
        const code = document.getElementById('code').value.trim().toUpperCase();
        if (code.length !== 4) { ui.error = 'קוד חדר צריך להיות 4 אותיות'; return render(); }
        ui.screen = 'connecting';
        render();
        joinRoom(code);
      } else {
        ui.screen = 'connecting';
        render();
        startHosting(randomCode());
      }
      return;
    }
    case 'copy': {
      const link = document.getElementById('link');
      navigator.clipboard?.writeText(link.value).then(() => toast('הקישור הועתק!'), () => { link.select(); });
      return;
    }
    case 'start': return send({ t: 'start' });
    case 'cancelJoin': location.href = homeUrl(); return;
    case 'test': {
      ui.name = document.getElementById('name').value.trim();
      if (ui.name) store.set('hathatul-name', ui.name);
      return startTestRoom(Number(document.getElementById('testN').value));
    }
    case 'exitTest': location.href = homeUrl(); return;
    case 'toggleLog': ui.showLog = !ui.showLog; return render();
    case 'bsRandom': case 'bsRotate': case 'bsReady': case 'bsFire': case 'bsView':
    case 'bsTopDown': case 'bsSettings': case 'bsOpt':
      if (battleshipAct(act, ui, el)) render();
      return;
    case 'imPeek': case 'imSet': case 'imStart': case 'imNext': case 'imSettings': case 'imSeen': case 'imClue':
    case 'imSpoken': case 'imSkip': case 'imPick': case 'imVote': case 'imClose': case 'imGuess': case 'imSkipGuess':
      if (imposterAct(act, el, ui, send)) render();
      return;
    case 'gfx': setGfxMode(gfxMode() === 'rich' ? 'simple' : 'rich'); return render();
    case 'pickGame':
      ui.gameType = el.dataset.g;
      store.set('hathatul-game', ui.gameType);
      ui.name = document.getElementById('name')?.value.trim() || ui.name;
      ui.homeView = 'game'; ui.error = '';
      history.pushState({ home: 'game' }, '');
      scrollTo(0, 0);
      return render();
    case 'homeList':
      ui.name = document.getElementById('name')?.value.trim() || ui.name;
      if (history.state?.home === 'game') history.back(); else { ui.homeView = 'list'; ui.error = ''; render(); }
      return;
    case 'exitGame':
      if (ui.screen === 'game' && !ui.room?.test && !confirm(ui.room?.isHost ? 'לצאת מהמשחק? (אתם המארחים – המשחק ייסגר לכולם)' : 'לצאת מהמשחק?')) return;
      if (ui.screen === 'lobby' && ui.room?.isHost && ui.room.players.length > 1 && !confirm('לצאת ולסגור את החדר לכולם?')) return;
      location.href = homeUrl();
      return;
    case 'qSelect': ui.qRank = ui.qRank === el.dataset.r ? null : el.dataset.r; return render();
    case 'qAsk':
      if (!ui.qRank) { toast('קודם בחרו ערך מהיד שלכם'); play('nope'); return; }
      extra = { target: Number(el.dataset.p), rank: ui.qRank };
      ui.qRank = null;
      return action('ask');
    case 'install':
      installPrompt?.prompt();
      installPrompt?.userChoice.finally(() => { installPrompt = null; render(); });
      return;
    case 'emoji': {
      const now = Date.now();
      if (now - (ui.lastEmoji || 0) < 600) return;
      ui.lastEmoji = now;
      return send({ t: 'emoji', e: el.dataset.e });
    }
    case 'toggleSound': toggleSfx('sound'); return render();
    case 'toggleHaptics': toggleSfx('haptics'); return render();
    case 'closeResults': document.querySelector('.overlay')?.remove(); return;
    case 'replace': extra = { slot: s }; return action('replace');
    case 'peek': extra = { slot: s }; return action('peek');
    case 'swapMine': ui.swapSlot = s; return render();
    case 'swapTarget':
      extra = { slot: ui.swapSlot, target: Number(el.dataset.p), targetSlot: s };
      ui.swapSlot = null;
      return action('swap');
    case 'askCall': ui.confirmCall = true; return render();
    case 'cancelCall': ui.confirmCall = false; return render();
    case 'call': ui.confirmCall = false; return action('call');
    case 'ready': case 'drawDeck': case 'takeDiscard':
    case 'discardDrawn': case 'usePower': case 'skipPower': case 'nextRound':
      return action(act);
  }
}

$app.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (el && !el.disabled) onAct(el);
});
$app.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.id === 'imClue') {
    onAct({ dataset: { act: 'imClue' } });
  } else if (e.key === 'Enter' && e.target.matches('#code, #name')) {
    onAct({ dataset: { act: e.target.id === 'code' || ui.joinCode ? 'join' : 'create' } });
  } else if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.card[data-act], .qgroup[data-act], .qopp[data-act]')) {
    e.preventDefault();
    onAct(e.target);
  }
});

initBattleship({ render: () => render(), send: m => send(m), toast: t => toast(t), ui });
render();
