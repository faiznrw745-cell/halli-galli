import { avatars, fruits, rules } from './config.js';
import { Stage } from './stage.js';
import { LobbyWalk } from './lobby-walk.js';
import { rankPlayers } from './table-layout.js';
import { TurnCue, slapContact } from './match-camera.js';
import { GAME_VERSION, isVersion } from './version.js';
import { updateGate } from './update-gate.js';
import { CARD_CONTACT_MS, BELL_CONTACT_MS } from './action-timing.js';

const $ = id => document.getElementById(id);
const app = $('app');
const android = globalThis.belBuahAndroid;
const glyph = { solo: '▸', online: '◎', avatar: '✦', exit: '⨯' };
const stored = (storage, key, fallback) => {
  try { return JSON.parse(storage.getItem(key)) ?? fallback; } catch { return fallback; }
};
const store = (storage, key, value) => { try { storage.setItem(key, JSON.stringify(value)); } catch {} };
const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[ch]);
const onlineCode = new URLSearchParams(location.search).get('room')?.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || '';
const avatarById = id => avatars.find(a => a.id === id) || avatars[0];
const saved = stored(localStorage, 'bel-buah-profile', {});
let profile = { name: typeof saved.name === 'string' ? saved.name : '', avatar: avatarById(saved.avatar).id };
let selected = profile.avatar;
let screen = onlineCode ? 'online' : 'menu';
let room = null, session = null, stream = null, stage = null, roomPhase = null, lobbyWalk = null;
let connected = false, busy = false, eventSeen = 0, pingTimer, audio;
let clockOffset = 0;
let soundOn = stored(localStorage, 'bel-buah-sound', true);
let arenaFullscreen = false;
let turnCue = null, turnCueTimer, slapNoise, bellFeedbackTimer, matchVisualTimer = null;
const windowsVersion = new URLSearchParams(location.search).get('belWindows');
const desktopVersion = isVersion(windowsVersion) ? windowsVersion : stored(sessionStorage,'bel-buah-windows',null);
if (isVersion(windowsVersion)) store(sessionStorage,'bel-buah-windows',windowsVersion);
const androidVersion = /\bBelBuahAndroid\/([\d.]+)/.exec(navigator.userAgent)?.[1];
const native = android || isVersion(androidVersion) ? { platform:'android', version:isVersion(androidVersion) ? androidVersion : GAME_VERSION }
  : isVersion(desktopVersion) ? { platform:'windows', version:desktopVersion } : null;
const updateDialog = $('update-dialog');
const updates = updateGate({
  screen:updateDialog, native, storage:localStorage,
  onBlock() {
    if (session && android) {
      try { android.solo.action({ ...session, action:'leave' }); } catch {}
    }
    clearSession();
    if ($('dialog').open) $('dialog').close();
    render(onlineCode ? 'online' : 'menu');
  },
});

const logo = '<span class="brand-mark" aria-hidden="true">✿</span>';
const bell = '<span class="bell-object" aria-hidden="true"><i class="bell-knob"></i><i class="bell-dome"></i><i class="bell-foot"></i></span>';
const scene = (classes, label, canvas = true) => `<div class="scene ${classes}">
  <div class="scene-arch" aria-hidden="true"></div>
  <span class="spark spark-a" aria-hidden="true">✦</span><span class="spark spark-b" aria-hidden="true">✧</span>
  ${canvas ? '<canvas id="stage" aria-hidden="true"></canvas>' : ''}
  <span class="scene-label">${label}</span>
</div>`;
const back = '<button class="quiet back" type="button" data-act="home">Menu utama</button>';
const avatarIcon = (id, small = '') => {
  const a = avatarById(id);
  return `<span aria-hidden="true" class="avatar-icon ${small}" style="--avatar:${a.color}">${a.icon}</span>`;
};

function setSound() {
  for (const button of [$('sound'),$('match-sound')].filter(Boolean)) {
    button.textContent = soundOn ? 'Suara on' : 'Suara off';
    button.setAttribute('aria-pressed', String(Boolean(soundOn)));
  }
}

function unlockSound() {
  if (!soundOn) return;
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume().catch(() => {});
  } catch {}
}

function tone(type) {
  if (!soundOn || audio?.state !== 'running') return;
  const time = audio.currentTime;
  if (type === 'slap') {
    if (!slapNoise) {
      slapNoise=audio.createBuffer(1,Math.round(audio.sampleRate*.12),audio.sampleRate);
      const samples=slapNoise.getChannelData(0);
      for(let i=0;i<samples.length;i++) samples[i]=(Math.random()*2-1)*(1-i/samples.length);
    }
    const start=time+slapContact;
    const thump=audio.createBufferSource(), filter=audio.createBiquadFilter(), gain=audio.createGain();
    thump.buffer=slapNoise;
    filter.type='bandpass';
    filter.frequency.setValueAtTime(1400,start);
    filter.frequency.exponentialRampToValueAtTime(440,start+.095);
    filter.Q.value=.9;
    gain.gain.setValueAtTime(.45,start);
    gain.gain.exponentialRampToValueAtTime(.001,start+.11);
    thump.connect(filter).connect(gain).connect(audio.destination);
    thump.start(start);
    return;
  }
  const notes = type === 'hit' ? [880, 1320] : type === 'miss' ? [155, 117] : type === 'turn' ? [587,784,1047] : [980];
  notes.forEach((note, i) => {
    const oscillator = audio.createOscillator(), gain = audio.createGain();
    const start = time + i*(type==='turn' ? .079 : .055);
    oscillator.type = type === 'miss' ? 'triangle' : 'sine';
    oscillator.frequency.value = note;
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.exponentialRampToValueAtTime(i ? .065 : .09, start + .012);
    gain.gain.exponentialRampToValueAtTime(.0001, start + .30);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(start + .32);
  });
}

function toast(message) {
  clearTimeout(pingTimer);
  $('toast').textContent = message;
  $('toast').classList.add('show');
  pingTimer = setTimeout(() => $('toast').classList.remove('show'), 3200);
}

function dialog(type) {
  const help = type === 'rules';
  $('dialog-title').textContent = help ? 'Cara main' : 'Kredit aset 3D';
  $('dialog-body').innerHTML = help ? `
    <ol class="rules-list">
      <li>Buka kartu saat giliranmu. Setiap pemain hanya menampilkan kartu terbarunya.</li>
      <li>Hitung buah sejenis di semua kartu terbuka. Tekan bel atau <kbd>Spasi</kbd> begitu jumlah salah satu buah <strong>tepat sama dengan target</strong>. Misalnya, 2 stroberi + 3 stroberi cocok saat targetnya 5.</li>
      <li>Bel tepat memberi 1 poin, mengosongkan kartu terbuka, dan mengganti target menjadi 4, 5, atau 6. Bel salah mengunci tombol bel selama 2,4 detik. Poin tetap utuh.</li>
      <li>Pemain pertama dengan ${rules.win} poin menang. Jika ${rules.flips} kartu sudah dibuka, skor tertinggi menang dan hasil bisa seri.</li>
    </ol>` : `
    <p><a href="https://poly.pizza/bundle/CUTES-Part-One-WD91WrT0gx" target="_blank" rel="noopener">CUTES Part One</a> oleh J-Toastie melalui Poly Pizza, <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener">CC BY 3.0</a>. Bel Buah menambahkan animasi ulur tangan. Paket ini memakai versi modifikasi tekstur gradient atlas oleh <a href="https://www.kaylousberg.com/" target="_blank" rel="noopener">Kay Lousberg</a>.</p>
    <p><a href="https://poly.pizza/bundle/Ultimate-Interior-Props-Pack-9KfkK2H0ve" target="_blank" rel="noopener">Ultimate Interior Props Pack</a> oleh Zsky melalui Poly Pizza, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>.</p>`;
  if (!$('dialog').open) $('dialog').showModal();
}

function titleView() {
  return `<section class="title-card">
    <div class="title-flower" aria-hidden="true">✿</div>
    <h1>Bel<span> Buah.</span></h1>
    <p>Hitung buah. Tekan bel.</p>
    <button type="button" class="primary" data-act="home">Play</button>
  </section>`;
}

function menuView() {
  const items = [
    ['solo', 'Single Player', 'Main melawan bot'],
    ['online', 'Play Together', 'Buat atau gabung ruang online'],
    ['avatar', 'Choose Character', 'Pilih salah satu dari enam avatar'],
    ['exit', 'Exit', 'Kembali ke layar judul'],
  ];
  return `<div class="menu-grid">
    <section class="menu-copy">
      <h1>Bel<span> Buah.</span></h1>
      <p class="lede">Hitung buah. Tekan bel.</p>
      <div class="menu-list" aria-label="Main menu">
        ${items.map(([key, label, description], i) => `<button type="button" class="menu-button ${i === 0 ? 'featured' : ''}" data-act="${key}">
          <span class="menu-icon" aria-hidden="true">${glyph[key]}</span><span><strong>${label}</strong><small>${description}</small></span>
        </button>`).join('')}
      </div>
    </section>
    <section class="menu-visual" aria-label="Pratinjau arena">
      ${scene('lounge', 'Ruang bermain', true)}
      <div class="visual-info"><div class="avatar-summary">${avatarIcon(profile.avatar, 'small')}<span>Avatar kamu <strong>${avatarById(profile.avatar).name}</strong></span></div>
       <span class="players-tag">1–6 pemain</span></div>
    </section>
  </div>`;
}

function nameField(required = true) {
  return `<label>Nama pemain<input name="name" maxlength="18" value="${escape(profile.name)}" placeholder="Nama panggilan" autocomplete="nickname" ${required ? 'required' : ''}></label>`;
}

function soloView() {
  return `<div class="split setup">
    <section class="form-card">
      ${back}<h1>Single Player</h1><p>Latihan refleks melawan bot.</p>
      <form id="solo-form" data-form="solo">
        ${nameField(false)}
        <div class="field-grid"><label>Jumlah bot<select name="bots"><option value="1">1 bot</option><option value="2" selected>2 bot</option><option value="3">3 bot</option></select></label>
        <label>Kesulitan<select name="difficulty"><option value="easy">Mudah</option><option value="medium" selected>Sedang</option><option value="hard">Sulit</option></select></label></div>
        <button class="primary" type="submit">Mulai bermain</button>
      </form>
    </section>
    ${scene('portrait', 'Avatar kamu')}
  </div>`;
}

function onlineView() {
  if (android) return `<div class="split setup">
    <section class="form-card">
      ${back}<h1>Play Together</h1><p>Buka server Bel Buah yang sama dengan temanmu.</p>
      <form data-form="android-server">
        <label>Alamat server HTTPS<input type="url" name="server" value="${escape(stored(localStorage, 'bel-buah-server', ''))}" placeholder="https://bel-buah.example" required autocapitalize="off" spellcheck="false"></label>
        <button type="submit" class="primary">Buka server</button>
      </form>
    </section>
    ${scene('lounge', 'Ruang bermain')}
  </div>`;
  return `<div class="split setup">
    <section class="form-card">
      ${back}<h1>Play Together</h1><p>Bermain online untuk 2–6 pemain satu ruang.</p>
      <form id="online-form" data-form="online">
        ${nameField()}
        <button class="primary" name="intent" value="create" type="submit">Buat ruang</button>
        <div class="separator"><span>atau gabung</span></div>
        <label>Kode ruang<input id="join-code" name="code" value="${escape(onlineCode)}" placeholder="ABC234" maxlength="6" autocapitalize="characters" autocomplete="off" spellcheck="false"></label>
        <button class="secondary" name="intent" value="join" type="submit">Gabung ruang</button>
      </form>
    </section>
    ${scene('lounge', 'Ruang bermain')}
  </div>`;
}

function avatarView() {
  const current = avatarById(selected);
  return `<div class="split choose">
    <section class="form-card">
      ${back}<h1>Choose Character</h1><p>Avatar pilihanmu dipakai di semua mode.</p>
      <div class="avatar-list" aria-label="Daftar avatar">
        ${avatars.map(a => `<button type="button" data-act="select-avatar" data-avatar="${a.id}" aria-pressed="${a.id === selected}" class="avatar-option">${avatarIcon(a.id)}<strong>${a.name}</strong></button>`).join('')}
      </div>
      <button type="button" class="primary" data-act="save-avatar">Pilih ${current.name}</button>
    </section>
    <section class="choose-visual">
      ${scene('portrait', current.name)}
      <div class="rotate-tools"><button type="button" class="secondary" data-act="rotate-left">Putar kiri</button>
      <button type="button" class="secondary" data-act="rotate-right">Putar kanan</button></div>
    </section>
  </div>`;
}

function render(page) {
  leaveFullscreen();
  clearTurnCue();
  lobbyWalk?.dispose();
  lobbyWalk = null;
  stage?.dispose();
  stage = null;
  screen = page;
  const views = { title: titleView, menu: menuView, solo: soloView, online: onlineView, avatar: avatarView };
  if (page === 'avatar') selected = profile.avatar;
  app.innerHTML = views[page]();
  const mode = page === 'solo' || page === 'avatar' ? 'portrait' : 'room';
  const current = page === 'avatar' ? selected : profile.avatar;
  if ($('stage')) {
    stage = new Stage($('stage'));
    const props = mode === 'portrait' ? [{ id: 'preview', avatar: current }]
      : [{ id: 'preview', avatar: current }, { id: 'guest', avatar: current === 'chicken-guy' ? 'citizen-3' : 'chicken-guy' }];
    stage.set(mode, props);
  }
  setSound();
}

function lobbyView() {
  return `<section class="lobby" aria-label="Lobi multiplayer">
      <section class="scene house-stage" aria-label="Rumah lobi 3D">
        <canvas id="stage" aria-hidden="true"></canvas>
        <canvas id="house-map" aria-hidden="true" hidden></canvas>
        <div class="house-labels" aria-hidden="true"></div>
        <div id="lobby-look" aria-hidden="true"></div>
        <div class="lobby-controls">
          <div id="lobby-joystick" role="group" tabindex="0" aria-label="Kontrol gerak. Seret atau gunakan WASD dan tombol panah.">
            <span class="joystick-n" aria-hidden="true">▲</span><span class="joystick-e" aria-hidden="true">▶</span>
            <span class="joystick-s" aria-hidden="true">▼</span><span class="joystick-w" aria-hidden="true">◀</span>
            <span class="joystick-indicator" aria-hidden="true"><i class="joystick-knob"></i></span>
          </div>
          <span class="joystick-touch">Seret untuk berjalan</span>
          <span class="joystick-keys">WASD / tombol panah</span>
        </div>
        <div class="lobby-camera-tools">
          <button type="button" class="secondary" id="lobby-camera-reset">Reset kamera</button>
          <span class="camera-touch">Geser di sisi kanan · Cubit untuk zoom</span>
          <span class="camera-mouse">Seret untuk putar · Gulir untuk zoom</span>
        </div>
      </section>
    <div class="lobby-hud">
      <div class="hud-top">
        <div class="hud-identity">
          <button type="button" class="secondary hud-button" data-act="home" aria-label="Keluar ruang">Keluar</button>
          <h1>Lobi</h1>
          <span class="house-zone" id="lobby-zone">Ruang santai</span>
        </div>
        <div class="hud-tools">${slapMenu()}${fullscreenButton()}</div>
      </div>
      <div class="lobby-room-bar">
        <div class="lobby-code"><span>Kode ruang</span><strong id="room-code"></strong></div>
        <button type="button" class="secondary hud-button" data-act="invite">Salin tautan</button>
        <details class="lobby-roster">
          <summary class="secondary hud-button">Pemain <span id="lobby-total"></span></summary>
          <div id="lobby-list" class="lobby-list"></div>
        </details>
      </div>
      <label class="invite-fallback lobby-invite" id="invite-fallback" hidden>Tautan undangan<input id="invite-link" readonly></label>
      <div class="lobby-ready">
        <p id="lobby-note" class="hint" role="status"></p>
        <button type="button" class="primary" id="lobby-action"></button>
      </div>
    </div>
  </section>`;
}

function fullscreenButton() {
  if (!document.fullscreenEnabled) return '';
  const label = document.fullscreenElement ? 'Keluar layar penuh' : 'Layar penuh';
  return `<button type="button" class="secondary hud-button" id="arena-screen" data-act="fullscreen" aria-label="${label}" title="${label}">&#x26F6;</button>`;
}

function slapMenu() {
  return '<details class="slap-menu"><summary class="secondary">Tampar</summary><div class="slap-menu-list" id="slap-targets"></div></details>';
}

function updateSlapMenu() {
  const list = $('slap-targets');
  if (!list) return;
  const targets = room.players.filter(p=>p.id!==session.playerId && p.online);
  const key = JSON.stringify(targets.map(({id,name})=>[id,name]));
  if (list.dataset.targets === key) return;
  list.dataset.targets = key;
  list.innerHTML = targets.map(p => `<button class="quiet" type="button" data-act="slap" data-player="${p.id}">${escape(p.name)}</button>`).join('') ||
    '<span class="hint">Belum ada pemain lain.</span>';
}

function matchView() {
  return `<section class="match" aria-label="Arena permainan">
    <div class="scene match-stage">
      <div class="table-backdrop" aria-hidden="true"></div>
      <canvas id="stage" aria-hidden="true"></canvas>
      <div class="table-labels"></div>
    </div>
    <div class="match-hud">
      <div class="hud-top">
        <div class="hud-identity">
          <button type="button" class="secondary hud-button" data-act="home" aria-label="Keluar dari meja">Keluar</button>
          <span class="match-mode">${room.mode === 'solo' ? 'Solo' : 'Ruang ' + room.code}</span>
          <span id="connection" class="connection" role="status"></span>
        </div>
        <div class="hud-tools">${slapMenu()}
          <button type="button" class="secondary hud-button" id="match-sound" data-act="sound" aria-pressed="${Boolean(soundOn)}">${soundOn ? 'Suara on' : 'Suara off'}</button>
          ${fullscreenButton()}
        </div>
      </div>
      <div class="hud-round">
          <div class="target"><span>Target buah</span><strong id="target"></strong></div>
          <div class="progress-wrap"><span id="turn-label" aria-live="polite"></span><div class="progress"><i id="turn-progress"></i></div></div>
          <span class="flip-counter" id="flip-counter"></span>
      </div>
      <div id="cards" class="hud-cards" aria-label="Kartu dan poin pemain lain"></div>
      <div id="events" class="hud-events" aria-live="polite"></div>
    </div>
    <div id="turn-cue" class="turn-cue" role="status" hidden>
      <strong>Giliranmu!</strong><span>Buka kartu sekarang</span>
    </div>
    <div class="match-actions">
      <button id="flip" type="button" data-act="flip" class="hand-card" aria-keyshortcuts="F" aria-label="Buka kartu (F)">
        <span id="my-card" class="hand-card-face"></span><span class="action-caption">Buka kartu <kbd>F</kbd></span>
      </button>
      <button id="bell" type="button" class="bell-button round-bell" data-act="bell" aria-keyshortcuts="Space" aria-label="Tekan bel (spasi)">${bell}<span class="action-caption"><span class="bell-caption">Bel</span> <kbd>Spasi</kbd></span></button>
    </div>
  </section>`;
}

function resultView() {
  const results = room.leaderboard || room.players;
  const me = room.winners.includes(session.playerId);
  const winners = results.filter(p => room.winners.includes(p.id));
  const title = winners.length > 1 ? 'Seri!' : me ? 'Kamu menang!' : 'Ronde selesai';
  const lead = winners.length > 1 ? 'Skor tertinggi diraih bersama.' : winners.length === 1 ? winners[0].name + ' meraih ' + winners[0].score + ' poin.' : 'Ruang ditutup.';
  return `<section class="result form-card">
    <div class="result-mark" aria-hidden="true">✦</div><h1>${title}</h1><p>${escape(lead)}</p>
    <div class="leaderboard">
      <h2>Leaderboard poin</h2>
      <ol class="leaderboard-list">${rankPlayers(results).map(({player:p,rank}) => `
        <li class="leader-row ${p.id===session.playerId ? 'self' : ''}">
          <span class="leader-place" aria-label="Peringkat ${rank}">${rank}</span>
          ${avatarIcon(p.avatar,'small')}<span class="leader-name">${escape(p.name)}${p.id===session.playerId ? '<small>Kamu</small>' : p.bot ? '<small>Bot</small>' : ''}</span>
          <strong>${p.score} <small>poin</small></strong>
        </li>`).join('')}</ol>
    </div>
    ${room.host === session.playerId
      ? ' <button type="button" class="primary" data-act="again">' + (room.mode === 'solo' ? 'Main lagi' : 'Kembali ke lobi') + '</button>'
      : '<p class="hint">Tunggu host membuka lobi kembali.</p>'}
    <button type="button" class="secondary" data-act="home">Menu utama</button>
  </section>`;
}

function updateLobby() {
  $('room-code').textContent = room.code;
  $('lobby-total').textContent = room.players.length + '/6';
  $('lobby-list').innerHTML = room.players.map(p => `<div class="lobby-player">
    ${avatarIcon(p.avatar, 'small')}<span>${escape(p.name)} ${p.id === session.playerId ? '(kamu)' : ''}</span>
    <small class="${p.online && (p.ready || p.id === room.host) ? 'ready' : ''}">${!p.online ? 'Terputus' : p.id === room.host ? 'Host' : p.ready ? 'Siap' : 'Menunggu'}</small>
  </div>`).join('');
  const host = room.host === session.playerId, me = room.players.find(p => p.id === session.playerId);
  const eligible = room.players.length >= 2 && room.players.every(p => p.online && (p.id === room.host || p.ready));
  const b = $('lobby-action');
  b.dataset.act = host ? 'start' : 'ready';
  b.disabled = !connected || (host && !eligible);
  b.textContent = host ? 'Mulai pertandingan' : me?.ready ? 'Batalkan siap' : 'Saya siap';
  $('lobby-note').textContent = !connected ? 'Menyambungkan…' : host
    ? eligible ? 'Semua pemain siap.' : 'Butuh minimal 2 pemain yang terhubung dan siap.'
    : 'Host akan memulai setelah semua pemain siap.';
  lobbyWalk?.sync(room.players,room.walkers);
  if (lobbyWalk) stage?.set('house',room.players,{player:session.playerId,poses:lobbyWalk.poses,camera:lobbyWalk.camera});
  updateSlapMenu();
}

function cardFace(p) {
  const fruit = p.card && fruits[p.card.fruit];
  const icons = fruit ? Array.from({ length: p.card.count }, () => `<span>${fruit.icon}</span>`).join('') : '<i aria-hidden="true">✿</i>';
  const label = fruit ? `${p.card.count} ${fruit.name}` : 'Belum ada kartu';
  return `<span class="fruit-card ${fruit ? 'face' : 'empty'} ${p.card ? 'count-' + p.card.count : ''}" ${fruit ? 'style="--fruit:' + fruit.color + '"' : ''} role="img" aria-label="${label}">${icons}</span>`;
}

function rivalCard(p) {
  return `<article class="rival-card ${p.id===room.turn ? 'current' : ''}">
    ${cardFace(p)}<div class="rival-info"><span title="${escape(p.name)}">${escape(p.name)}</span><strong>${p.score} <small>poin</small></strong></div>
  </article>`;
}

function logMessage(event) {
  if (event.type === 'start') return 'Pertandingan dimulai.';
  if (event.type === 'hit') return `${event.name} tepat! ${event.target} ${fruits[event.fruit].name.toLowerCase()}.`;
  if (event.type === 'miss') return event.name + ' salah menekan bel.';
  if (event.type === 'leave') return event.name + ' keluar.';
  return '';
}

function updateMatch() {
  const me = room.players.find(p=>p.id===session.playerId);
  if (!me) return;
  $('target').textContent = room.target;
  $('flip-counter').textContent = room.flips + '/' + rules.flips + ' kartu';
  $('cards').innerHTML = room.players.filter(p=>p!==me).map(rivalCard).join('');
  $('my-card').innerHTML = cardFace(me) + `<span class="my-card-score">${me.score} poin</span>`;
  const face = me.card ? me.card.count+' '+fruits[me.card.fruit].name : 'belum ada kartu';
  $('flip').setAttribute('aria-label','Buka kartu (F). Kartumu: '+face+'. Skor: '+me.score+' poin.');
  const latest = room.events.filter(e=>e.type!=='flip').at(-1);
  $('events').textContent = latest ? logMessage(latest) : '';
  updateSlapMenu();
  stage?.set('match', room.players, { player: session.playerId, turn: room.turn });
  clock();
}

function ringFeedback(type) {
  tone(type);
  const bellButton = $('bell');
  if (!bellButton) return;
  bellButton.classList.remove('hit','miss');
  void bellButton.offsetWidth;
  bellButton.classList.add(type);
}

function syncMatchVisuals() {
  const action = room.events.findLast(event => event.id > eventSeen &&
    (event.type === 'flip' || event.type === 'hit' || event.type === 'miss'));
  eventSeen = room.events.at(-1)?.id ?? eventSeen;
  if (!action) return false;
  const flip = action.type === 'flip';
  if (!stage?.gl) {
    if (!flip) ringFeedback(action.type);
    return false;
  }
  if (action.type === 'miss') {
    stage.gesture(action.player);
    clearTimeout(bellFeedbackTimer);
    bellFeedbackTimer = setTimeout(() => ringFeedback('miss'),BELL_CONTACT_MS);
    return false;
  }
  clearTimeout(bellFeedbackTimer);
  clearTimeout(matchVisualTimer);
  stage.gesture(action.player,flip ? 'flip' : 'press');
  matchVisualTimer = setTimeout(() => {
    matchVisualTimer = null;
    if (!flip) ringFeedback(action.type);
    if (flip && room.phase === 'ended') {
      updateMatch();
      matchVisualTimer = setTimeout(() => {
        matchVisualTimer = null;
        updateRoom();
      },180);
    } else updateRoom();
  },flip ? CARD_CONTACT_MS : BELL_CONTACT_MS);
  $('flip').disabled = $('bell').disabled = true;
  $('turn-cue').hidden = true;
  return true;
}

function clock() {
  if (matchVisualTimer !== null || screen !== 'room' || room?.phase !== 'playing' || !$('bell')) return;
  const now = Date.now() + clockOffset, me = room.players.find(p => p.id === session?.playerId);
  if (!me) return;
  const turn = room.players.find(p => p.id === room.turn);
  const final = room.flips >= rules.flips;
  const {active,notify} = turnCue.update(room,me.id,connected,now,final);
  $('flip').disabled = !active;
  const prompt = $('turn-cue');
  if (notify) {
    clearTimeout(turnCueTimer);
    prompt.hidden = false;
    turnCueTimer = setTimeout(() => { prompt.hidden = true; }, 1000);
    tone('turn');
  } else if (!active) prompt.hidden=true;
  $('bell').disabled = !connected || me.lockUntil > now || !room.players.some(p => p.card);
  $('connection').textContent = connected ? 'Terhubung' : 'Menyambungkan…';
  $('connection').hidden = connected;
  $('connection').classList.toggle('down', !connected);
  const seconds = Math.max(0, Math.ceil((me.lockUntil - now) / 1000));
  $('bell').setAttribute('aria-label', seconds ? 'Bel terkunci ' + seconds + ' detik' : 'Tekan bel (spasi)');
  const caption = $('bell').querySelector('.bell-caption');
  const nextCaption = seconds ? seconds+' dtk' : 'Bel';
  if (caption.textContent !== nextCaption) caption.textContent = nextCaption;
  const label = final ? 'Kesempatan bel terakhir' : turn?.id === me.id ? 'Giliranmu' : `Giliran ${turn?.name || 'pemain'}`;
  if ($('turn-label').textContent !== label) $('turn-label').textContent = label;
  const duration = Math.max(1,room.deadline - room.revealAt);
  $('turn-progress').style.width = (100 * Math.max(0, Math.min(1, (room.deadline - now) / duration))) + '%';
}

function clearTurnCue() {
  turnCue=null;
  clearTimeout(turnCueTimer);
  clearTimeout(bellFeedbackTimer);
  clearTimeout(matchVisualTimer);
  matchVisualTimer = null;
}

function updateRoom() {
  if (!room || !session) return;
  if (roomPhase === 'playing' && (syncMatchVisuals() || matchVisualTimer !== null)) return;
  const needsLayout = screen !== 'room' || roomPhase !== room.phase;
  if (needsLayout) {
    clearTurnCue();
    if (room.phase === 'ended') leaveFullscreen();
    lobbyWalk?.dispose();
    lobbyWalk = null;
    stage?.dispose();
    stage = null;
    screen = 'room';
    roomPhase = room.phase;
    app.innerHTML = room.phase === 'lobby' ? lobbyView() : room.phase === 'playing' ? matchView() : resultView();
    if ($('stage')) stage = new Stage($('stage'));
    if (room.phase === 'lobby') {
      const fallback = !stage?.gl;
      if (fallback) app.querySelector('.house-stage').classList.add('house-fallback');
      lobbyWalk = new LobbyWalk(app,session.playerId,
        () => connected && room?.phase === 'lobby' && !$('dialog').open, sendDirection,fallback);
    }
    if (room.phase === 'playing') {
      turnCue=new TurnCue();
      if (!stage?.gl) app.querySelector('.match-stage').classList.add('pov-fallback');
    }
  }
  if (room.phase === 'lobby') updateLobby();
  if (room.phase === 'playing') {
    eventSeen = room.events.at(-1)?.id ?? eventSeen;
    updateMatch();
  }
  if (room.phase === 'ended') {
    eventSeen = room.events.at(-1)?.id || eventSeen;
    if (!needsLayout) app.innerHTML = resultView();
  }
}

async function request(route, data) {
  if (updates.blocked) throw new Error('Periksa pembaruan game terlebih dahulu.');
  if (android && route === 'create' && data.mode === 'solo') return android.solo.create(data);
  if (android && route === 'action') return android.solo.action(data);
  const response = await fetch('./api/' + route, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Bel-Buah-Version': GAME_VERSION },
    body: JSON.stringify(data),
  });
  const result = await response.json();
  if (response.status === 426) updates.requireWeb(result.requiredVersion);
  if (!response.ok) throw Object.assign(new Error(result.error || 'Permintaan gagal.'), { status: response.status });
  return result;
}

async function sendDirection(axes,signal) {
  if (updates.blocked || !session || room?.phase !== 'lobby') return;
  const result = await fetch('./api/move', {
    method:'POST',headers:{'Content-Type':'application/json','X-Bel-Buah-Version':GAME_VERSION},
    body:JSON.stringify({...session,...axes}),signal,
  });
  if (result.status === 426) updates.requireWeb((await result.json()).requiredVersion);
  if (!result.ok) throw new Error('Gerak lobi belum tersambung.');
}

function connect(info) {
  if (updates.blocked) return;
  stream?.close();
  session = { code: info.code, key: info.key, playerId: info.playerId };
  connected = false;
  eventSeen = info.state?.events.at(-1)?.id || 0;
  store(sessionStorage, 'bel-buah-session', session);
  // The fragment identifies the public room and seat. The recovery cookie holds the secret.
  history.replaceState(null, '', location.pathname + location.search + '#r=' + session.code + '&p=' + session.playerId);
  if (info.state) {
    room = info.state;
    clockOffset = (room.serverTime || Date.now()) - Date.now();
    updateRoom();
  }
  const params = new URLSearchParams({ code: info.code, id: info.playerId, clientVersion:GAME_VERSION });
  if (info.key) params.set('key', info.key);
  const url = './api/events?' + params;
  const Events = android?.solo.Events ?? EventSource;
  const source = new Events(url);
  stream = source;
  source.addEventListener('state', event => {
    if (stream !== source) return;
    connected = true;
    room = JSON.parse(event.data);
    clockOffset = (room.serverTime || Date.now()) - Date.now();
    updateRoom();
  });
  source.addEventListener('walk',event => {
    if (stream === source && room?.phase === 'lobby') lobbyWalk?.receive(JSON.parse(event.data));
  });
  source.addEventListener('slap',event => {
    if (stream !== source || !room || room.phase === 'ended') return;
    const {player,target,name,targetName} = JSON.parse(event.data);
    stage?.slap(player,target);
    if (player===session.playerId || target===session.playerId) {
      tone('slap');
      toast(name+' menampar '+targetName+'!');
    }
  });
  source.onerror = () => {
    if (stream !== source) return;
    connected = false;
    if (source.readyState === Events.CLOSED) {
      clearSession();
      render(onlineCode ? 'online' : 'menu');
      toast('Sesi sudah berakhir. Silakan buat atau gabung ruang lagi.');
      checkForUpdate(true);
    } else if (room) updateRoom();
  };
}

function clearSession() {
  clearTurnCue();
  stream?.close();
  stream = room = session = roomPhase = null;
  connected = false;
  store(sessionStorage, 'bel-buah-session', null);
  if (location.hash.startsWith('#r=')) history.replaceState(null, '', location.pathname + location.search);
}

async function act(action,extra = {}) {
  if (!session) return;
  if (matchVisualTimer !== null && (action === 'flip' || action === 'bell')) return;
  try {
    await request('action', { ...session, ...extra, action, version: room?.version });
  } catch (error) { toast(error.message); }
}

async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen();
      arenaFullscreen = true;
    }
  } catch { toast('Layar penuh tidak tersedia di browser ini.'); }
}

function leaveFullscreen() {
  if (arenaFullscreen && document.fullscreenElement) document.exitFullscreen?.().catch(()=>{});
  arenaFullscreen = false;
}

document.addEventListener('fullscreenchange',() => {
  const button = $('arena-screen');
  if (button) {
    const label = document.fullscreenElement ? 'Keluar layar penuh' : 'Layar penuh';
    button.title = label;
    button.setAttribute('aria-label',label);
  }
  if (!document.fullscreenElement) arenaFullscreen = false;
});

async function home() {
  if (session) {
    if (room?.phase === 'playing' && !window.confirm('Keluar dari pertandingan ini?')) return;
    const old = session;
    clearSession();
    request('action', { ...old, action: 'leave' }).catch(() => {});
  }
  if (location.search) history.replaceState(null, '', location.pathname);
  render('menu');
}

async function invite() {
  const link = new URL(location.pathname, location.origin);
  link.searchParams.set('room', room.code);
  try {
    await navigator.clipboard.writeText(link.href);
    toast('Tautan undangan disalin.');
  } catch {
    $('invite-fallback').hidden = false;
    $('invite-link').value = link.href;
    $('invite-link').focus();
    $('invite-link').select();
    toast('Salin tautan yang dipilih.');
  }
}

function selectAvatar(id) {
  selected = avatarById(id).id;
  app.querySelectorAll('[data-avatar]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.avatar === selected)));
  app.querySelector('[data-act="save-avatar"]').textContent = 'Pilih ' + avatarById(selected).name;
  app.querySelector('.scene-label').textContent = avatarById(selected).name;
  stage?.set('portrait', [{ id: 'preview', avatar: selected }]);
}

document.addEventListener('click', event => {
  if (updates.blocked) return;
  const roster = app.querySelector('.lobby-roster[open]');
  if (roster && !roster.contains(event.target)) roster.open = false;
  const button = event.target.closest('[data-act]');
  if (!button || button.disabled) return;
  const action = button.dataset.act;
  unlockSound();
  switch (action) {
    case 'home': home(); break;
    case 'exit': render('title'); break;
    case 'solo': case 'online': case 'avatar': render(action); break;
    case 'rules': case 'credits': dialog(action); break;
    case 'close-dialog': $('dialog').close(); break;
    case 'sound':
      soundOn = !soundOn;
      store(localStorage, 'bel-buah-sound', soundOn);
      setSound();
      unlockSound();
      break;
    case 'select-avatar': selectAvatar(button.dataset.avatar); break;
    case 'save-avatar':
      profile.avatar = selected;
      store(localStorage, 'bel-buah-profile', profile);
      render('menu');
      toast(avatarById(selected).name + ' dipilih.');
      break;
    case 'rotate-left': stage?.setAngle(-Math.PI/6); break;
    case 'rotate-right': stage?.setAngle(Math.PI/6); break;
    case 'invite': invite(); break;
    case 'fullscreen': toggleFullscreen(); break;
    case 'slap':
      button.closest('details').open = false;
      act('slap',{target:button.dataset.player});
      break;
    case 'bell':
      act('bell');
      break;
    default: act(action);
  }
});

document.addEventListener('submit', async event => {
  const form = event.target.closest('[data-form]');
  if (!form) return;
  event.preventDefault();
  if (busy || updates.blocked) return;
  unlockSound();
  const data = Object.fromEntries(new FormData(form));
  if (android && form.dataset.form === 'android-server') {
    try {
      const url = android.serverAddress(data.server);
      store(localStorage, 'bel-buah-server', url);
      location.assign(url);
    } catch (error) { toast(error.message); }
    return;
  }
  const buttons = [...form.querySelectorAll('button')];
  busy = true;
  buttons.forEach(b => { b.disabled = true; });
  try {
    if (!await updates.check()) return;
    if (form.dataset.form === 'solo') {
      connect(await request('create', { ...data, mode: 'solo', bots: Number(data.bots), avatar: profile.avatar }));
    } else {
      const route = event.submitter?.value === 'join' || (!event.submitter && data.code) ? 'join' : 'create';
      if (route === 'join' && !/^[a-zA-Z0-9]{6}$/.test(data.code.trim())) throw new Error('Masukkan kode ruang 6 karakter.');
      connect(await request(route, { ...data, code: data.code.trim(), mode: 'online', avatar: profile.avatar }));
    }
    profile.name = data.name.trim();
    store(localStorage, 'bel-buah-profile', profile);
  } catch (error) {
    toast(error instanceof TypeError ? 'Server tidak dapat dijangkau.' : error.message);
  } finally {
    busy = false;
    buttons.forEach(b => { b.disabled = false; });
  }
});

document.addEventListener('keydown', event => {
  if (updates.blocked || event.repeat || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey ||
      $('dialog').open || screen !== 'room' || room?.phase !== 'playing' ||
      event.target.closest?.('input, select, textarea, [contenteditable]')) return;
  if (event.code === 'Space' && !event.target.closest?.('.slap-menu, .hud-tools')) {
    event.preventDefault();
    $('bell')?.click();
  } else if (event.code === 'KeyF') {
    event.preventDefault();
    $('flip')?.click();
  }
});

render(screen);
const fragment = /^#r=([A-Z0-9]{6})&p=([a-f0-9]{12})$/.exec(location.hash);
const cached = stored(sessionStorage, 'bel-buah-session', null);
const previous = fragment
  ? { code: fragment[1], playerId: fragment[2], key: cached?.playerId === fragment[2] ? cached.key : undefined }
  : cached;
let checkedAtStart = false;
async function checkForUpdate(force) {
  if (await updates.check(force) && !checkedAtStart) {
    checkedAtStart = true;
    if (previous?.code && previous?.playerId && (!onlineCode || onlineCode === previous.code)) connect(previous);
  }
}
updateDialog.querySelector('button').addEventListener('click', () => checkForUpdate(true));
window.addEventListener('online', () => checkForUpdate(true));
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) checkForUpdate(false);
});
checkForUpdate(true);
setInterval(() => checkForUpdate(true), 60_000);
setInterval(clock, 120);
