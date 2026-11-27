import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createSoloSession } from '../android/solo.js';
import { serverAddress } from '../android/online.js';

test('Android Solo uses the shared game rules without an HTTP server', async t => {
  const solo = createSoloSession({ randomInt: () => 0, makeDeck: () => [
    { fruit: 0, count: 3 }, { fruit: 0, count: 2 },
  ] });
  const { code, playerId, state } = solo.create({ bots: 1, difficulty: 'easy' });
  const events = new solo.Events('./api/events?code=' + code + '&id=' + playerId);
  let room = state;
  events.addEventListener('state', event => { room = JSON.parse(event.data); });
  const act = (action, extra) => solo.action({ action, code, playerId, version: room.version, ...extra });
  t.after(() => {
    try { act('leave'); } catch {}
    events.close();
  });
  await once(events, 'state');
  assert.equal(room.mode, 'solo');
  assert.equal(room.players.length, 2);
  assert.equal(room.turn, playerId);
  await wait(Math.max(0, room.revealAt - Date.now()) + 15);
  act('flip');
  assert.equal(room.players[0].card.count, 2);
  await wait(90);
  act('bell');
  assert.equal(room.players[0].score, 0);
  assert.equal(room.events.at(-1).type, 'miss');
  const slap = once(events, 'slap');
  act('slap', { target: room.players[1].id });
  assert.equal(JSON.parse((await slap)[0].data).target, room.players[1].id);
  await once(events, 'state');
  assert.equal(room.players[1].card.count, 3);
  await wait(Math.max(0, room.players[0].lockUntil - Date.now()) + 15);
  act('bell');
  assert.equal(room.players[0].score, 1);
  assert.equal(room.events.at(-1).type, 'hit');
  act('leave');
  assert.equal(events.readyState, solo.Events.CLOSED);
});

test('Android Play Together accepts an HTTPS address without credentials', () => {
  assert.equal(serverAddress(' https://game.example '), 'https://game.example/');
  for (const url of ['http://game.example', 'file:///data/local', 'https://user:pass@game.example',
                     'https://game.example/?room=TEST23', 'javascript:alert(1)']) {
    assert.throws(() => serverAddress(url));
  }
});
