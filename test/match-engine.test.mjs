import assert from 'node:assert/strict';
import test from 'node:test';
import { rules } from '../public/config.js';
import { createMatchEngine } from '../public/match-engine.js';

function setup({ difficulty = 'easy', flips = 2, combination = [2,3] } = {}) {
  let now = 0;
  const timers = new Set();
  const player = { id:'human',bot:false,card:{ fruit:0,count:combination[0] },score:0,lockUntil:0 };
  const bot = { id:'bot',bot:true,card:{ fruit:0,count:combination[1] },score:0,lockUntil:0 };
  const room = {
    mode:'solo', difficulty, phase:'playing', players:[player,bot], target:5, turn:bot.id,
    flips, version:1, eventId:0, events:[], deck:[{fruit:1,count:1}],
  };
  const engine = createMatchEngine({
    live: () => true,
    schedule(callback,delay) {
      const timer = { at:now + delay, callback };
      timers.add(timer);
      return timer;
    },
    cancel: timer => timers.delete(timer),
    publish() {},
    randomInt: () => 0,
  });
  const advance = elapsed => {
    const finish = now + elapsed;
    for (;;) {
      const next = [...timers].sort((a,b) => a.at-b.at)[0];
      if (!next || next.at > finish) break;
      now = next.at;
      timers.delete(next);
      next.callback();
    }
    now = finish;
  };
  return { engine, room, player, bot, advance, timers };
}

test('easy bot has time to ring a correct combination before opening another card', t => {
  t.mock.method(Math,'random',() => .99);
  const { engine, room, bot, advance } = setup();
  engine.selectTurn(room,bot);
  advance(2000);
  assert.equal(room.flips,2);
  advance(100);
  assert.equal(bot.score,1);
  assert.equal(room.events.at(-1).type,'hit');
});

test('last card ends immediately when the table has no valid combination', () => {
  const { engine, room, player, timers } = setup({ flips:rules.flips-1 });
  engine.flip(room,player);
  assert.equal(room.flips,rules.flips);
  assert.equal(room.phase,'ended');
  assert.equal(room.events.at(-1).type,'flip');
  assert.equal(timers.size,0);
});

test('last card grants a bell window when a matching total is possible', t => {
  t.mock.method(Math,'random',() => 0);
  const { engine, room, player, advance } = setup({ flips:rules.flips-1 });
  room.deck = [{fruit:0,count:2}];
  engine.flip(room,player);
  assert.equal(room.phase,'playing');
  assert.equal(room.turn,null);
  assert.equal(room.deadline-room.revealAt,4800);
  advance(4799);
  assert.equal(room.phase,'playing');
  advance(1);
  assert.equal(room.phase,'ended');
});
