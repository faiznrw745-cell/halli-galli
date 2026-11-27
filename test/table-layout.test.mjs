import assert from 'node:assert/strict';
import test from 'node:test';
import { rankPlayers, seatPositions, tableCamera, tableSeats, pointInHandFrame } from '../public/table-layout.js';

test('six seats have four aligned long-side places and two end places with separate viewpoints', () => {
  assert.deepEqual(tableSeats.filter(s=>s.z>2).map(s=>s.x).sort((a,b)=>a-b),[-1.28,1.28]);
  assert.deepEqual(tableSeats.filter(s=>s.z< -2).map(s=>s.x).sort((a,b)=>a-b),[-1.28,1.28]);
  assert.deepEqual(tableSeats.filter(s=>s.z===0).map(s=>s.x),[-3.42,3.42]);
  const players = tableSeats.map((seat,i)=>({id:'p'+i,seat:i}));
  const eyes = new Set();
  for (const p of players) {
    const { local,opponents } = seatPositions(players,p.id);
    assert.equal(local.player.id,p.id);
    assert.equal(opponents.length,5);
    const {eye,target} = tableCamera(local,true);
    eyes.add(eye.join(','));
    assert.ok(Math.hypot(eye[0],eye[2])>Math.hypot(local.x,local.z));
    assert.ok(Math.hypot(target[0],target[2])<.4);
    const contact = pointInHandFrame(local,local.cardX,1.06,local.cardZ);
    assert.ok(contact[2]>.6&&contact[2]<1.2);
  }
  assert.equal(eyes.size,6);
});

test('leaderboard gives the same place for equal points', () => {
  const players = [{id:'a',score:2},{id:'b',score:7},{id:'c',score:0},{id:'d',score:2}];
  assert.deepEqual(rankPlayers(players).map(({player,rank})=>[player.id,rank]),[['b',1],['a',2],['d',2],['c',4]]);
});
