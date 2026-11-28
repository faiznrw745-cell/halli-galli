import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import test from 'node:test';
import { createGameServer } from '../server.mjs';
import { canStand, houseZone, SPAWNS, stepWalk, walkAxes } from '../public/house-layout.js';
import { GAME_VERSION } from '../public/version.js';

async function fixture(t, options) {
  const server = createGameServer(options).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  const streams = [];
  t.after(() => {
    streams.forEach(c => c.abort());
    server.closeAllConnections();
    server.close();
  });
  return {
    base,
    async post(route, data, status = 200) {
      const response = await fetch(base + 'api/' + route, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Bel-Buah-Version': GAME_VERSION },
        body: JSON.stringify(data),
      });
      if (status === 204) {
        assert.equal(response.status,status);
        return;
      }
      const result = await response.json();
      assert.equal(response.status, status, JSON.stringify(result));
      return { ...result, cookie: response.headers.get('set-cookie')?.split(';')[0] };
    },
    async observe(player, cookieOnly = false) {
      const controller = new AbortController();
      streams.push(controller);
      const query = new URLSearchParams(cookieOnly
        ? { code: player.code, id: player.playerId } : { code: player.code, key: player.key });
      query.set('clientVersion', GAME_VERSION);
      const response = await fetch(base + 'api/events?' + query, {
        signal: controller.signal, headers: cookieOnly ? { cookie: player.cookie } : {},
      });
      assert.equal(response.status, 200);
      const reader = response.body.getReader(), decoder = new TextDecoder();
      let text = '';
      return {
        async until(matches, event = 'state') {
          for (;;) {
            const split = text.indexOf('\n\n');
            if (split < 0) {
              const next = await reader.read();
              assert.equal(next.done, false, 'Event stream ended too early');
              text += decoder.decode(next.value, { stream: true });
              continue;
            }
            const lines = text.slice(0,split).split('\n');
            const data = lines.find(line => line.startsWith('data: '));
            text = text.slice(split + 2);
            if (data && lines.includes('event: '+event)) {
              const state = JSON.parse(data.slice(6));
              if (matches(state)) return state;
            }
          }
        },
      };
    },
  };
}

const action = (player, verb, state = {}) => ({ code: player.code, key: player.key, action: verb, version: state.version });
const afterReveal = state => wait(Math.max(110, state.revealAt - Date.now() + 35));

test('house doors connect the rooms and solid furniture stops walking', () => {
  const go = (pose,x,z,frames=48) => {
    for (let i=0; i<frames; i++) pose = stepWalk(pose,walkAxes(x,z),.05);
    return pose;
  };
  const start = (x,z) => ({x,z,yaw:0,moving:false});
  assert.ok(SPAWNS.every(p => canStand(...p)));
  const divider = go(start(0,2.2),0,-1);
  assert.equal(houseZone(divider.x,divider.z),'Ruang santai');
  const west = go(start(-3.7,.75),0,-1);
  assert.equal(houseZone(west.x,west.z),'Ruang permainan');
  assert.ok(west.z < -2 && west.z > -2.42,'The game table blocks the walk');
  const east = go(start(3.4,.75),0,-1,14);
  assert.equal(houseZone(east.x,east.z),'Dapur');
  const leftWall = go(start(-6.5,5.1),-1,0);
  assert.ok(leftWall.x >= -7);
  const diagonals = walkAxes(1,1);
  assert.ok(Math.abs(Math.hypot(diagonals.x,diagonals.z)-1)<.00001);
});

test('both lobby clients receive the same movement and it stops when input expires', { timeout:8000 }, async t => {
  const server = await fixture(t);
  const host = await server.post('create',{mode:'online',name:'Jalan A'},201);
  const guest = await server.post('join',{code:host.code,name:'Jalan B'},201);
  assert.equal(guest.state.walkers.length,2);
  assert.notDeepEqual(guest.state.walkers[0],guest.state.walkers[1]);
  const h = await server.observe(host), g = await server.observe(guest);
  await h.until(s => s.players.every(p => p.online));
  const input = {code:host.code,key:host.key,x:1,z:0};
  await server.post('move',{...input,x:'kanan'},400);
  await server.post('move',{...input,key:'invalid'},403);
  await server.post('move',input,204);
  const isMoving = s => s.some(p => p.id === host.playerId && p.x > 0 && p.moving);
  const [local,remote] = await Promise.all([h.until(isMoving,'walk'),g.until(isMoving,'walk')]);
  assert.deepEqual(local,remote);
  const stopped = await g.until(s => s.some(p => p.id === host.playerId && !p.moving),'walk');
  const final = stopped.find(p => p.id === host.playerId);
  assert.ok(final.x > .15 && final.x < 1.4);
  await server.post('action',action(guest,'ready'));
  await h.until(s => s.players.find(p => p.id === guest.playerId).ready);
  await server.post('action',action(host,'start'));
  const game = await g.until(s => s.phase === 'playing');
  assert.equal(game.walkers,undefined);
  await server.post('move',input,409);
});

test('solo starts at once and a bot takes its turn', { timeout: 12500 }, async t => {
  const server = await fixture(t);
  const player = await server.post('create', { mode: 'solo', name: 'Tester', bots: 2, difficulty: 'medium' }, 201);
  const feed = await server.observe(player);
  assert.equal(player.state.phase, 'playing');
  assert.equal(player.state.players.filter(p => p.bot).length, 2);
  const turn = await feed.until(state => state.phase === 'playing');
  if (turn.turn === player.playerId) {
    await afterReveal(turn);
    await server.post('action', action(player, 'flip', turn));
  }
  const round = await feed.until(state => state.players.some(p => p.bot && p.card));
  assert.ok(round.flips > 0);
  assert.equal((await fetch(server.base + 'assets/citizen-1.glb', { method: 'HEAD' })).headers.get('content-type'), 'model/gltf-binary');
  const icon = await fetch(server.base + 'assets/bel-buah-icon.png');
  assert.equal(icon.status, 200);
  assert.equal(icon.headers.get('content-type'), 'image/png');
  assert.equal(Buffer.from(await icon.arrayBuffer()).subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  await server.post('action', action(player, 'leave'));
});

test('two clients sync turns and replay, and a wrong ring does not reduce existing points', { timeout: 12500 }, async t => {
  const server = await fixture(t, { makeDeck: () => [{ fruit: 1,count: 1 },{ fruit: 0, count: 3 }, { fruit: 0, count: 2 }] });
  const host = await server.post('create', { mode: 'online', name: 'Host' }, 201);
  const guest = await server.post('join', { code: host.code.toLowerCase(), name: 'Tamu' }, 201);
  const h = await server.observe(host), g = await server.observe(guest);
  const lobby = await h.until(s => s.players.length === 2 && s.players.every(p => p.online));
  assert.equal(lobby.phase, 'lobby');
  assert.ok(lobby.players.every(p => !('secret' in p) && !('key' in p)));
  await server.post('action', { ...action(host, 'start'), key: 'invalid' }, 403);
  await server.post('action', action(guest, 'ready'));
  await h.until(s => s.players.find(p => p.id === guest.playerId).ready);
  await server.post('action', action(host, 'start'));
  const first = await h.until(s => s.phase === 'playing');
  const otherFirst = await g.until(s => s.phase === 'playing');
  assert.equal(first.turn, otherFirst.turn);
  await afterReveal(first);
  const firstPlayer = first.turn === host.playerId ? host : guest;
  const secondPlayer = first.turn === host.playerId ? guest : host;
  await server.post('action', action(secondPlayer, 'flip', first), 409);
  await server.post('action', action(firstPlayer, 'flip', first));
  const second = await h.until(s => s.flips === 1);
  await wait(100);
  await server.post('action', action(firstPlayer, 'bell', second));
  const wrong = await g.until(s => s.events.some(e => e.type === 'miss'));
  assert.ok(wrong.players.find(p => p.id === firstPlayer.playerId).lockUntil > Date.now());
  await afterReveal(second);
  await server.post('action', action(secondPlayer, 'flip', second));
  const two = await g.until(s => s.flips === 2);
  await wait(100);
  await server.post('action', action(secondPlayer, 'bell', two));
  const scored = await h.until(s => s.events.some(e => e.type === 'hit'));
  assert.equal(scored.players.find(p => p.id === secondPlayer.playerId).score, 1);
  assert.notEqual(scored.target, 5);
  assert.ok(scored.players.every(p => p.card === null));
  const reconnected = await server.observe(guest, true);
  const restored = await reconnected.until(s => s.players.every(p => p.online));
  assert.equal(restored.version, scored.version);
  assert.equal(restored.players.find(p => p.id === secondPlayer.playerId).score, 1);
  await server.post('action', action(firstPlayer, 'bell', two), 409);
  await afterReveal(restored);
  await server.post('action', action(secondPlayer,'flip',restored));
  const third = await h.until(s => s.flips===3);
  await wait(100);
  await server.post('action',action(secondPlayer,'bell',third));
  const stillScored = await h.until(s => s.flips===3 && s.events.at(-1)?.type==='miss');
  assert.equal(stillScored.players.find(p=>p.id===secondPlayer.playerId).score,1);
  await server.post('action', action(guest, 'leave'));
  const ended = await h.until(s => s.phase === 'ended');
  assert.deepEqual(ended.leaderboard.map(({id,score})=>[id,score]),
    [[host.playerId,host.playerId===secondPlayer.playerId?1:0]]);
  await wait(100);
  await server.post('action', action(host, 'again'));
  assert.equal((await h.until(s => s.phase === 'lobby')).players.length, 1);
});

test('six players have fixed seats, and a slap is a cosmetic event in lobby and match', { timeout:10000 }, async t => {
  const server = await fixture(t);
  const host = await server.post('create',{mode:'online',name:'Host'},201);
  const guests = [];
  for (let i=1;i<=5;i++) guests.push(await server.post('join',{code:host.code,name:'Tamu '+i},201));
  const h = await server.observe(host);
  const feeds = [];
  for (const guest of guests) feeds.push(await server.observe(guest));
  const lobby = await h.until(s=>s.players.every(p=>p.online));
  const first = guests[0], sender = guests[1], receiver = guests[4];
  const emote = (from,to) => ({...action(from,'slap'),target:to.playerId});
  await server.post('action',emote(host,host),409);
  await server.post('action',emote(host,receiver),409);
  await server.post('action',emote(host,first));
  const [said,heard] = await Promise.all([h.until(e=>e.target===first.playerId,'slap'),feeds[0].until(e=>e.target===first.playerId,'slap')]);
  assert.deepEqual(said,heard);
  await server.post('action',emote(host,first),429);
  for (const guest of guests) await server.post('action',action(guest,'ready'));
  await h.until(s=>s.players.every(p=>p.id===host.playerId||p.ready));
  await server.post('action',action(host,'start'));
  const match = await h.until(s=>s.phase==='playing');
  assert.deepEqual(match.players.map(p=>p.seat),[0,1,2,3,4,5]);
  assert.equal(lobby.players.length,6);
  await server.post('action',emote(sender,receiver));
  const tap = await feeds[4].until(e=>e.player===sender.playerId,'slap');
  assert.equal(tap.target,receiver.playerId);
  await server.post('action',action(first,'leave'));
  const after = await h.until(s=>s.phase==='playing'&&s.players.length===5);
  assert.deepEqual(after.players.map(p=>p.seat),[0,2,3,4,5]);
  assert.ok(after.players.every(p=>p.score===0&&p.lockUntil===0));
});
