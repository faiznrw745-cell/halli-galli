import { fruits, rules } from './config.js';

export const difficulties = {
  easy: { min: 2100, spread: 1550, skip: .35 },
  medium: { min: 1350, spread: 850, skip: .15 },
  hard: { min: 700, spread: 620, skip: .04 },
};
export function shuffledDeck(randomInt) {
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

export function createMatchEngine({ live, schedule, cancel, publish, randomInt, makeDeck = () => shuffledDeck(randomInt) }) {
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
    let delay = player.bot ? pause + 1480 + randomInt(430) : pause + rules.turnMs;
    const bellDelay = room.mode === 'solo' ? scheduleBotBell(room) : null;
    if (player.bot && bellDelay !== null) delay = Math.max(delay, bellDelay + 100);
    room.deadline = room.revealAt - pause + delay;
    const expected = room.version;
    room.turnTimer = schedule(() => {
      if (live(room) && room.phase === 'playing' && room.version === expected && room.turn === player.id) {
        flip(room, player);
      }
    }, delay);
  }

  function flip(room, player) {
    if (room.flips === rules.flips) return end(room);
    player.card = room.deck.pop();
    room.flips++;
    room.version++;
    record(room, 'flip', player);
    if (room.flips === rules.flips) {
      clearPlayTimers(room);
      if (!hits(room).length) return end(room);
      room.turn = null;
      room.revealAt = Date.now();
      room.deadline = room.revealAt + 4800;
      const expected = room.version;
      room.turnTimer = schedule(() => {
        if (live(room) && room.phase === 'playing' && room.version === expected) end(room);
      }, 4800);
      if (room.mode === 'solo') scheduleBotBell(room);
    } else selectTurn(room, nextAfter(room, player));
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
    if (!hits(room).length) return null;
    const difficulty = difficulties[room.difficulty];
    const bots = room.players.filter(p => p.bot && p.lockUntil <= Date.now() && Math.random() >= difficulty.skip);
    if (!bots.length) return null;
    const expected = room.version;
    const player = bots[randomInt(bots.length)];
    const delay = difficulty.min + randomInt(difficulty.spread);
    room.botTimer = schedule(() => {
      if (live(room) && room.phase === 'playing' && room.version === expected && hits(room).length) ring(room, player);
    }, delay);
    return delay;
  }

  return { begin, clearPlayTimers, end, flip, nextAfter, record, ring, selectTurn };
}

export function matchState(room) {
  return {
    code: room.code, mode: room.mode, difficulty: room.difficulty, phase: room.phase,
    host: room.host, turn: room.turn, deadline: room.deadline, revealAt: room.revealAt,
    target: room.target, flips: room.flips, version: room.version, events: room.events,
    winners: room.winners, serverTime: Date.now(),
    ...(room.phase === 'ended' ? { leaderboard: room.leaderboard } : {}),
    players: room.players.map(({ id, name, avatar, bot, online, ready, score, lockUntil, card, seat }) =>
      ({ id, name, avatar, bot, online, ready, score, lockUntil, card, seat })),
  };
}

