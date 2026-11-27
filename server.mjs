import { createServer } from 'node:http';
import { randomBytes, randomInt } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve, sep, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { avatars, fruits, rules } from './public/config.js';
import { spawnWalk, walkAxes, stepWalk } from './public/house-layout.js';

const publicDir = fileURLToPath(new URL('./public', import.meta.url));
const codeAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const roomLifetime = 8 * 60 * 60_000;
const emptyLifetime = 5 * 60_000;
const difficulties = {
  easy: { min: 2100, spread: 1550, skip: .35 },
  medium: { min: 1350, spread: 850, skip: .15 },
  hard: { min: 700, spread: 620, skip: .04 },
};
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.glb': 'model/gltf-binary', '.svg': 'image/svg+xml',
};

function cookieValue(request, id) {
  if (typeof id !== 'string' || !/^[a-f0-9]{12}$/.test(id)) return undefined;
  const name = 'bb_' + id + '=';
  return request.headers.cookie?.split(';').map(cookie => cookie.trim())
    .find(cookie => cookie.startsWith(name))?.slice(name.length);
}

function setPlayerCookie(request, response, player, lifetime = 28800) {
  const secure = request.socket.encrypted || request.headers['x-forwarded-proto']?.split(',')[0].trim() === 'https';
  response.setHeader('Set-Cookie',
    'bb_' + player.id + '=' + (lifetime ? player.secret : '') + '; Path=/api; HttpOnly; SameSite=Strict; Max-Age=' + lifetime + (secure ? '; Secure' : ''));
}

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function json(response, status, data) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
  });
  response.end(JSON.stringify(data));
}

async function body(request) {
  if (!request.headers['content-type']?.startsWith('application/json')) fail(415, 'Kirim data JSON.');
  let bytes = 0;
  const chunks = [];
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > 8192) fail(413, 'Data terlalu besar.');
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks));
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch {}
  fail(400, 'Data tidak bisa dibaca.');
}

function makePlayer(profile, bot = false) {
  const name = typeof profile.name === 'string' ? profile.name.replace(/[\u0000-\u001f\u007f]/g, '').trim() : '';
  return {
    id: randomBytes(6).toString('hex'),
    secret: randomBytes(24).toString('hex'),
    name: Array.from(name || 'Pemain').slice(0, 18).join(''),
    avatar: avatars.some(({ id }) => id === profile.avatar) ? profile.avatar : avatars[0].id,
    bot, ready: bot, online: bot, score: 0, lockUntil: 0, card: null, stream: null,
  };
}

function deck() {
  const cards = fruits.flatMap((_, fruit) => [6, 5, 4, 1].flatMap((many, index) =>
    Array.from({ length: many }, () => ({ fruit, count: index + 1 }))));
  for (let i = cards.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

function hits(room) {
  const counts = fruits.map(() => 0);
  for (const { card } of room.players) if (card) counts[card.fruit] += card.count;
  return counts.flatMap((count, fruit) => count === room.target ? [fruit] : []);
}

export function createGameServer({ makeDeck = deck } = {}) {
  const rooms = new Map();
  const timers = new Set();
  const live = room => rooms.get(room.code) === room;
  const schedule = (callback, delay) => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      callback();
    }, Math.max(0, delay));
    timer.unref();
    timers.add(timer);
    return timer;
  };
  const cancel = timer => {
    clearTimeout(timer);
    timers.delete(timer);
  };

  function state(room) {
    return {
      code: room.code, mode: room.mode, difficulty: room.difficulty, phase: room.phase,
      host: room.host, turn: room.turn, deadline: room.deadline, revealAt: room.revealAt,
      target: room.target, flips: room.flips, version: room.version, events: room.events,
      winners: room.winners, serverTime: Date.now(),
      ...(room.phase === 'ended' ? { leaderboard: room.leaderboard } : {}),
      players: room.players.map(({ id, name, avatar, bot, online, ready, score, lockUntil, card, seat }) =>
        ({ id, name, avatar, bot, online, ready, score, lockUntil, card, seat })),
      ...(room.mode === 'online' && room.phase === 'lobby' ? { walkers: walkers(room) } : {}),
    };
  }

  function publish(room) {
    room.rev++;
    const frame = `id: ${room.rev}\nevent: state\ndata: ${JSON.stringify(state(room))}\n\n`;
    for (const player of room.players) player.stream?.write(frame);
  }

  function walkers(room) {
    return room.players.map(({ id, walk }) => ({ id, ...walk }));
  }

  function broadcastWalk(room) {
    const frame = 'event: walk\ndata: ' + JSON.stringify(walkers(room)) + '\n\n';
    for (const p of room.players) if (p.stream && !p.stream.writableNeedDrain) p.stream.write(frame);
  }

  function setWalk(room, player, input) {
    if (room.mode !== 'online' || room.phase !== 'lobby' || !player.online) fail(409, 'Jalan hanya tersedia di lobi.');
    const axes = walkAxes(input.x,input.z);
    if (!axes) fail(400, 'Arah gerak tidak valid.');
    const now = Date.now();
    if ((axes.x || axes.z) && player.walkInput && now - player.walkInput.time < 34) return;
    player.walkInput = { ...axes, time:now };
    room.activity = now;
  }

  function simulateWalk(now, dt) {
    for (const room of rooms.values()) {
      if (room.mode !== 'online' || room.phase !== 'lobby') continue;
      let changed = false;
      for (const p of room.players) {
        if (!p.walk) continue;
        const input = p.walkInput;
        const axes = p.online && input && now-input.time < 350 ? input : { x:0,z:0 };
        if (!axes.x && !axes.z && !p.walk.moving) continue;
        const before = p.walk;
        const after = stepWalk(before,axes,dt);
        p.walk = after;
        if (after.moving || before.moving || before.yaw !== after.yaw) changed = true;
      }
      if (changed) broadcastWalk(room);
    }
  }

  function record(room, type, player, extra = {}) {
    room.events.push({ id: ++room.eventId, type, player: player?.id, name: player?.name, ...extra });
    if (room.events.length > 5) room.events.shift();
  }

  function clearPlayTimers(room) {
    cancel(room.turnTimer);
    cancel(room.botTimer);
    room.turnTimer = room.botTimer = null;
  }

  function end(room) {
    clearPlayTimers(room);
    room.phase = 'ended';
    room.deadline = room.revealAt = 0;
    room.turn = null;
    const best = Math.max(0, ...room.players.map(p => p.score));
    room.winners = room.players.filter(p => p.score === best).map(p => p.id);
    room.leaderboard = room.players.map(({id,name,avatar,bot,score})=>({id,name,avatar,bot,score}));
    publish(room);
  }

  function begin(room) {
    clearPlayTimers(room);
    room.phase = 'playing';
    room.deck = makeDeck();
    room.flips = 0;
    room.target = 5;
    room.events = [];
    room.winners = [];
    room.version++;
    for (const [seat,p] of room.players.entries()) {
      Object.assign(p, { seat,card: null, score: 0, lockUntil: 0, walkInput: null });
      if (p.walk) p.walk.moving = false;
    }
    record(room, 'start');
    selectTurn(room, room.players[randomInt(room.players.length)], 550);
    publish(room);
  }

  function nextAfter(room, player) {
    return room.players[(room.players.indexOf(player) + 1) % room.players.length];
  }

  function selectTurn(room, player, pause = 520) {
    clearPlayTimers(room);
    room.turn = player.id;
    room.revealAt = Date.now() + pause;
    room.deadline = room.revealAt + rules.turnMs;
    const delay = player.bot ? pause + 1480 + randomInt(430) : pause + rules.turnMs;
    const expected = room.version;
    room.turnTimer = schedule(() => {
      if (live(room) && room.phase === 'playing' && room.version === expected && room.turn === player.id) {
        flip(room, player);
      }
    }, delay);
    if (room.mode === 'solo') scheduleBotBell(room);
  }

  function flip(room, player) {
    if (room.flips === rules.flips) return end(room);
    player.card = room.deck.pop();
    room.flips++;
    room.version++;
    record(room, 'flip', player);
    selectTurn(room, nextAfter(room, player), room.flips === rules.flips ? 1500 : 520);
    if (room.flips === rules.flips) {
      cancel(room.turnTimer);
      room.deadline = Date.now() + 4800;
      const expected = room.version;
      room.turnTimer = schedule(() => {
        if (live(room) && room.phase === 'playing' && room.version === expected) end(room);
      }, 4800);
    }
    publish(room);
  }

  function ring(room, player) {
    const winningFruits = hits(room);
    if (!winningFruits.length) {
      player.lockUntil = Date.now() + rules.lockMs;
      record(room, 'miss', player);
      publish(room);
      return;
    }
    player.score++;
    const oldTarget = room.target;
    const options = [4, 5, 6].filter(target => target !== oldTarget);
    room.target = options[randomInt(options.length)];
    for (const p of room.players) p.card = null;
    room.version++;
    record(room, 'hit', player, { fruit: winningFruits[0], target: oldTarget });
    if (player.score >= rules.win || room.flips === rules.flips) end(room);
    else {
      selectTurn(room, player, 1050);
      publish(room);
    }
  }

  function scheduleBotBell(room) {
    if (!hits(room).length) return;
    const difficulty = difficulties[room.difficulty];
    const bots = room.players.filter(p => p.bot && p.lockUntil <= Date.now() && Math.random() >= difficulty.skip);
    if (!bots.length) return;
    const expected = room.version;
    const player = bots[randomInt(bots.length)];
    room.botTimer = schedule(() => {
      if (live(room) && room.phase === 'playing' && room.version === expected && hits(room).length) ring(room, player);
    }, difficulty.min + randomInt(difficulty.spread));
  }

  function newRoom(input) {
    if (rooms.size >= 250) fail(503, 'Server sedang penuh. Coba lagi sebentar.');
    let code;
    do {
      code = Array.from({ length: 6 }, () => codeAlphabet[randomInt(codeAlphabet.length)]).join('');
    } while (rooms.has(code));
    const player = makePlayer(input);
    const mode = input.mode === 'solo' ? 'solo' : 'online';
    if (mode === 'online') player.walk = spawnWalk([]);
    const room = {
      code, mode, difficulty: Object.hasOwn(difficulties, input.difficulty) ? input.difficulty : 'medium',
      players: [player], phase: 'lobby', host: player.id, turn: null, target: 5, flips: 0,
      deadline: 0, revealAt: 0, version: 0, rev: 0, eventId: 0, events: [], winners: [],
      activity: Date.now(), rate: new Map(),
    };
    rooms.set(code, room);
    if (mode === 'solo') {
      const number = Number.isInteger(input.bots) ? Math.max(1, Math.min(3, input.bots)) : 2;
      const available = avatars.filter(a => a.id !== player.avatar);
      for (let i = 0; i < number; i++) {
        const chosen = available.splice(randomInt(available.length), 1)[0];
        room.players.push(makePlayer({ name: chosen.name, avatar: chosen.id }, true));
      }
      begin(room);
    }
    return { room, player };
  }

  function forCode(code) {
    const room = rooms.get(typeof code === 'string' ? code.trim().toUpperCase() : '');
    if (!room) fail(404, 'Ruang tidak ditemukan.');
    return room;
  }

  function session(room, secret) {
    const player = typeof secret === 'string' && room.players.find(p => !p.bot && p.secret === secret);
    if (!player) fail(403, 'Sesi pemain tidak tersedia.');
    return player;
  }

  function updateHost(room) {
    const host = room.players.find(p => p.id === room.host);
    if (host?.online) return;
    const replacement = room.players.find(p => !p.bot && p.online);
    if (replacement) room.host = replacement.id;
  }

  function stream(request, response, room, player) {
    const previous = player.stream;
    player.stream = response;
    if (previous) previous.end();
    player.online = true;
    room.activity = Date.now();
    updateHost(room);
    response.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive', 'X-Accel-Buffering': 'no',
    });
    response.write('retry: 1400\n\n');
    response.on('close', () => {
      if (player.stream !== response) return;
      player.stream = null;
      player.online = false;
      player.walkInput = null;
      if (player.walk) player.walk.moving = false;
      if (live(room)) {
        publish(room);
        schedule(() => {
          if (live(room) && !player.online) {
            updateHost(room);
            publish(room);
          }
        }, 6500);
        schedule(() => {
          if (live(room) && !player.online && room.phase === 'lobby' && room.players.includes(player)) {
            removePlayer(room, player);
          }
        }, 26000);
      }
    });
    publish(room);
  }

  function removePlayer(room, player) {
    if (room.mode === 'solo') return discard(room);
    if (room.phase === 'playing' && room.turn === player.id) {
      const next = nextAfter(room, player);
      room.players = room.players.filter(p => p !== player);
      room.version++;
      if (room.players.length < 2 || room.flips >= rules.flips) end(room);
      else selectTurn(room, next);
    } else {
      room.players = room.players.filter(p => p !== player);
      if (room.phase === 'playing') {
        if (room.players.length < 2 || room.flips >= rules.flips) end(room);
        else {
          room.version++;
          selectTurn(room, room.players.find(p => p.id === room.turn));
        }
      }
    }
    player.stream?.end();
    if (!room.players.length) return discard(room);
    if (room.host === player.id) room.host = (room.players.find(p => p.online) || room.players[0]).id;
    record(room, 'leave', player);
    publish(room);
  }

  function discard(room) {
    rooms.delete(room.code);
    clearPlayTimers(room);
    room.players.forEach(p => p.stream?.end());
  }

  function slap(room,player,targetId) {
    if (room.phase !== 'playing' && room.phase !== 'lobby') fail(409, 'Emote tidak tersedia.');
    const target = room.players.find(p => p.id === targetId);
    if (!target || target === player || !target.online || !player.online) fail(409, 'Pilih pemain yang tersedia.');
    if (room.phase === 'lobby' && Math.hypot(player.walk.x-target.walk.x,player.walk.z-target.walk.z)>2.4) {
      fail(409, 'Dekati pemain itu dulu.');
    }
    const now = Date.now();
    if ((player.nextSlap || 0)>now || (target.nextReaction || 0)>now) fail(429, 'Tunggu sebentar sebelum mengulang emote.');
    player.nextSlap = now+3000;
    target.nextReaction = now+1400;
    const frame = 'event: slap\ndata: '+JSON.stringify({player:player.id,name:player.name,target:target.id,targetName:target.name})+'\n\n';
    for (const p of room.players) if (p.stream && !p.stream.writableNeedDrain) p.stream.write(frame);
  }

  function change(room, player, input) {
    if (input.action === 'slap') return slap(room,player,input.target);
    const now = Date.now();
    const last = room.rate.get(player.id);
    if (last && now - last < 80 && input.action !== 'leave') fail(429, 'Terlalu cepat. Coba lagi.');
    room.rate.set(player.id, now);
    room.activity = now;
    switch (input.action) {
      case 'leave': return removePlayer(room, player);
      case 'ready':
        if (room.phase !== 'lobby') fail(409, 'Pertandingan sudah dimulai.');
        player.ready = !player.ready;
        return publish(room);
      case 'start':
        if (room.host !== player.id || room.phase !== 'lobby') fail(409, 'Hanya host yang bisa memulai dari lobi.');
        if (room.players.length < 2 || room.players.some(p => !p.online || (!p.ready && p.id !== room.host))) {
          fail(409, 'Minimal dua pemain harus terhubung dan siap.');
        }
        return begin(room);
      case 'again':
        if (room.host !== player.id || room.phase !== 'ended') fail(409, 'Tunggu host memulai ulang.');
        if (room.mode === 'solo') return begin(room);
        room.players = room.players.filter(p => p.online || p.id === room.host);
        room.phase = 'lobby';
        room.events = [];
        room.winners = [];
        for (const p of room.players) Object.assign(p, { ready: false, score: 0, card: null, lockUntil: 0 });
        return publish(room);
      case 'flip':
        if (room.phase !== 'playing' || room.turn !== player.id || now < room.revealAt ||
            input.version !== room.version || room.flips >= rules.flips) fail(409, 'Tunggu giliranmu.');
        return flip(room, player);
      case 'bell':
        if (room.phase !== 'playing' || input.version !== room.version) fail(409, 'Kartu sudah berubah.');
        if (player.lockUntil > now || !room.players.some(p => p.card)) fail(409, 'Bel belum bisa ditekan.');
        return ring(room, player);
      default: fail(400, 'Aksi tidak dikenal.');
    }
  }

  const server = createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    try {
      const url = new URL(request.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) {
        if (url.pathname === '/api/events' && request.method === 'GET') {
          const room = forCode(url.searchParams.get('code'));
          const player = session(room, url.searchParams.get('key') || cookieValue(request, url.searchParams.get('id')));
          return stream(request, response, room, player);
        }
        if (request.method !== 'POST') fail(405, 'Metode tidak diizinkan.');
        const data = await body(request);
        if (url.pathname === '/api/create' || url.pathname === '/api/join') {
          let room, player;
          if (url.pathname === '/api/create') ({ room, player } = newRoom(data));
          else {
            room = forCode(data.code);
            if (room.mode !== 'online' || room.phase !== 'lobby') fail(409, 'Pertandingan sudah dimulai atau ruang privat.');
            if (room.players.length >= 6) fail(409, 'Ruang sudah penuh.');
            player = makePlayer(data);
            player.walk = spawnWalk(room.players);
            room.players.push(player);
            room.activity = Date.now();
            publish(room);
          }
          setPlayerCookie(request, response, player);
          return json(response, 201, { code: room.code, playerId: player.id, key: player.secret, state: state(room) });
        }
        if (url.pathname === '/api/action') {
          const room = forCode(data.code);
          const player = session(room, data.key || cookieValue(request, data.playerId));
          change(room, player, data);
          if (data.action === 'leave') setPlayerCookie(request, response, player, 0);
          return json(response, 200, { ok: true });
        }
        if (url.pathname === '/api/move') {
          const room = forCode(data.code);
          const player = session(room, data.key || cookieValue(request, data.playerId));
          setWalk(room,player,data);
          response.writeHead(204, { 'Cache-Control':'no-store' });
          return response.end();
        }
        fail(404, 'Alamat tidak ditemukan.');
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') fail(405, 'Metode tidak diizinkan.');
      const path = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
      const file = resolve(publicDir, '.' + path);
      if (!file.startsWith(resolve(publicDir) + sep) || !Object.hasOwn(types, extname(file))) {
        fail(404, 'File tidak ditemukan.');
      }
      const content = await readFile(file);
      response.writeHead(200, {
        'Content-Type': types[extname(file)], 'Content-Length': content.length,
        'Cache-Control': file.endsWith('.glb') ? 'public, max-age=86400' : 'no-cache',
      });
      response.end(request.method === 'HEAD' ? undefined : content);
    } catch (error) {
      if (response.headersSent) return response.end();
      const status = error.status || (error.code === 'ENOENT' ? 404 : error instanceof URIError ? 400 : 500);
      if (status === 500) console.error(error.message);
      json(response, status, { error: error.status ? error.message : 'Halaman atau file tidak tersedia.' });
    }
  });

  const heartbeat = setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      if (now - room.activity > roomLifetime ||
          (now - room.activity > emptyLifetime && !room.players.some(p => !p.bot && p.online))) discard(room);
      else for (const player of room.players) player.stream?.write(': keep-alive\n\n');
    }
  }, 15_000);
  heartbeat.unref();
  let lastWalk = Date.now();
  const walking = setInterval(() => {
    const now = Date.now();
    simulateWalk(now,(now-lastWalk)/1000);
    lastWalk = now;
  }, 50);
  walking.unref();
  server.on('close', () => {
    clearInterval(heartbeat);
    clearInterval(walking);
    for (const timer of timers) clearTimeout(timer);
  });
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '0.0.0.0';
  createGameServer().listen(port, host, () => console.log(`Bel Buah siap di http://localhost:${port}`));
}
