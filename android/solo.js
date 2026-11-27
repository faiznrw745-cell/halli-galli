import { avatars, rules } from '../public/config.js';
import { createMatchEngine, difficulties, matchState } from '../public/match-engine.js';

export function createSoloSession({ randomInt = n => Math.floor(Math.random() * n), makeDeck } = {}) {
  const listeners = new Set();
  let room;
  let lastAction = -Infinity;
  const send = (type, data) => {
    for (const listener of listeners) listener.dispatchEvent(new MessageEvent(type, { data: JSON.stringify(data) }));
  };
  const engine = createMatchEngine({
    live: current => current === room,
    schedule: (fn, delay) => setTimeout(fn, delay),
    cancel: clearTimeout,
    publish: current => send('state', matchState(current)),
    randomInt,
    makeDeck,
  });

  function player(id, name, avatar, bot = false) {
    return { id, name, avatar, bot, online: true, ready: bot, score: 0, lockUntil: 0, card: null };
  }

  function closeRoom() {
    if (room) engine.clearPlayTimers(room);
    room = null;
    for (const listener of listeners) listener.close();
  }

  function create(input) {
    closeRoom();
    const code = 'SOLO' + randomInt(1296).toString(36).toUpperCase().padStart(2, '0');
    const id = Array.from(crypto.getRandomValues(new Uint8Array(6)), n => n.toString(16).padStart(2, '0')).join('');
    const avatar = avatars.find(item => item.id === input.avatar) ?? avatars[0];
    const name = Array.from(String(input.name || '').replace(/[\u0000-\u001f\u007f]/g, '').trim()).slice(0, 18).join('');
    const players = [player(id, name || 'Pemain', avatar.id)];
    const free = avatars.filter(item => item.id !== avatar.id);
    const bots = Number.isInteger(input.bots) ? Math.max(1, Math.min(3, input.bots)) : 2;
    for (let seat = 1; seat <= bots; seat++) {
      const [bot] = free.splice(randomInt(free.length), 1);
      players.push(player(String(seat), bot.name, bot.id, true));
    }
    const difficulty = Object.hasOwn(difficulties, input.difficulty) ? input.difficulty : 'medium';
    room = { code, mode: 'solo', difficulty, players, host: id, version: 0, eventId: 0 };
    lastAction = -Infinity;
    engine.begin(room);
    return { code, playerId: id, state: matchState(room) };
  }

  function action(input) {
    if (!room || input.code !== room.code || input.playerId !== room.host) throw new Error('Sesi Solo sudah berakhir.');
    const now = Date.now();
    const me = room.players[0];
    if (input.action !== 'slap') {
      if (now - lastAction < 80 && input.action !== 'leave') throw new Error('Terlalu cepat. Coba lagi.');
      lastAction = now;
    }
    switch (input.action) {
      case 'leave': closeRoom(); break;
      case 'again':
        if (room.phase !== 'ended') throw new Error('Selesaikan pertandingan dulu.');
        engine.begin(room);
        break;
      case 'flip':
        if (room.phase !== 'playing' || room.turn !== me.id || now < room.revealAt ||
            input.version !== room.version || room.flips >= rules.flips) throw new Error('Tunggu giliranmu.');
        engine.flip(room, me);
        break;
      case 'bell':
        if (room.phase !== 'playing' || input.version !== room.version) throw new Error('Kartu sudah berubah.');
        if (me.lockUntil > now || !room.players.some(p => p.card)) throw new Error('Bel belum bisa ditekan.');
        engine.ring(room, me);
        break;
      case 'slap': {
        const target = room.players.find(p => p.id === input.target);
        if (room.phase !== 'playing' || !target?.bot) throw new Error('Emote tidak tersedia.');
        if (me.nextSlap > now) throw new Error('Tunggu sebentar sebelum mengulang emote.');
        me.nextSlap = now + 3000;
        send('slap', { player: me.id, name: me.name, target: target.id, targetName: target.name });
        break;
      }
      default: throw new Error('Aksi tidak dikenal.');
    }
    return { ok: true };
  }

  class SoloEvents extends EventTarget {
    static CLOSED = 2;
    readyState = 0;

    constructor(url) {
      super();
      const params = new URLSearchParams(url.split('?')[1]);
      queueMicrotask(() => {
        if (this.readyState === SoloEvents.CLOSED) return;
        if (room?.code !== params.get('code') || room?.host !== params.get('id')) {
          this.close();
          this.onerror?.();
          return;
        }
        this.readyState = 1;
        listeners.add(this);
        this.dispatchEvent(new MessageEvent('state', { data: JSON.stringify(matchState(room)) }));
      });
    }

    close() {
      listeners.delete(this);
      this.readyState = SoloEvents.CLOSED;
    }
  }

  return { create, action, Events: SoloEvents };
}
