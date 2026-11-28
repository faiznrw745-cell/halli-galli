import assert from 'node:assert/strict';
import test from 'node:test';
import { rankPlayers, seatPositions, matchFocalLength, tableCamera, tableSeats, pointInHandFrame } from '../public/table-layout.js';
import { FirstPerson } from '../public/first-person.js';

test('all six cameras are inside the walls drawn around the table', () => {
  const walls = [];
  const room = {
    math: { trs: translation => translation },
    block(at, size) {
      if (size[1] === 3.40) walls.push({ center:this.frame, thickness:size[2] });
    },
  };
  FirstPerson.prototype.room.call(room);
  assert.equal(walls.length, 4);
  for (const [index, seat] of tableSeats.entries()) {
    const { eye } = tableCamera(seat);
    for (const { center, thickness } of walls) {
      const axis = Math.abs(center[0]) > Math.abs(center[2]) ? 0 : 2;
      const inwardFace = Math.abs(center[axis]) - thickness / 2;
      assert.ok(Math.sign(center[axis]) * eye[axis] < inwardFace - .09,
        `Seat ${index + 1} must have clearance before the wall at ${center[axis]}`);
    }
  }
});

test('the local seat keeps its cushion and its backrest cannot occlude first-person hands', () => {
  for (const seat of tableSeats) {
    const blocks = [];
    const view = Object.create(FirstPerson.prototype);
    Object.assign(view, {
      gl: { uniformMatrix4fv() {}, uniform1i() {} },
      u: {},
      math: { identity: () => [], trs: translation => translation },
      room() {},
      block(at, size) {
        if (this.frame) blocks.push({ position:this.frame, height:at[1], size });
      },
    });
    view.tabletop(seat);
    const localSide = ({ position:[x,,z] }) => seat.short
      ? Math.sign(x) === Math.sign(seat.x)
      : Math.sign(z) === Math.sign(seat.z);
    const backrests = blocks.filter(({size}) => size[1] === .99);
    assert.equal(backrests.length,3);
    assert.ok(backrests.every(block => !localSide(block)));
    assert.ok(blocks.some(block => localSide(block) && block.height === .455));
  }
});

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
    const {eye,target} = tableCamera(local);
    eyes.add(eye.join(','));
    assert.ok(Math.hypot(eye[0],eye[2])>Math.hypot(local.x,local.z));
    assert.ok(Math.hypot(target[0],target[2])<.4);
    const contact = pointInHandFrame(local,local.cardX,1.06,local.cardZ);
    assert.ok(contact[2]>.6&&contact[2]<1.2);
  }
  assert.equal(eyes.size,6);
});

test('each fixed camera frames the five opponents and the local card on mobile and desktop', () => {
  const minus = (a,b) => a.map((value,i) => value-b[i]);
  const normalize = v => v.map(value => value/Math.hypot(...v));
  const cross = (a,b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
  const dot = (a,b) => a.reduce((sum,value,i) => sum+value*b[i],0);

  for (const seat of tableSeats) {
    const {eye,target} = tableCamera(seat);
    const forward = normalize(minus(target,eye));
    const right = normalize(cross(forward,[0,1,0]));
    const up = cross(right,forward);
    for (const aspect of [320/850,390/844,844/390,1280/800]) {
      const focal = matchFocalLength(aspect);
      const project = point => {
        const delta = minus(point,eye);
        const depth = dot(delta,forward);
        assert.ok(depth > 0);
        return [dot(delta,right)*focal/(aspect*depth), dot(delta,up)*focal/depth];
      };
      const opponents = tableSeats.filter(other => other !== seat);
      const positions = opponents.map(({x,z}) => {
        for (const dx of [-.35,.35]) for (const dz of [-.35,.35]) {
          const [side,y] = project([x+dx,1.84,z+dz]);
          assert.ok(Math.abs(side) < .95 && Math.abs(y) < .65, 'Opponent head fits in frame');
        }
        return project([x,1.84,z])[0];
      }).sort((a,b) => a-b);
      assert.ok(positions.slice(1).every((side,i) => side-positions[i] > .08), 'Opponent centers are separated');
      const [cardX,cardY] = project([seat.cardX,1.06,seat.cardZ]);
      assert.ok(Math.abs(cardX) < 1 && Math.abs(cardY) < 1, 'Local card fits in frame');
    }
  }
});

test('leaderboard gives the same place for equal points', () => {
  const players = [{id:'a',score:2},{id:'b',score:7},{id:'c',score:0},{id:'d',score:2}];
  assert.deepEqual(rankPlayers(players).map(({player,rank})=>[player.id,rank]),[['b',1],['a',2],['d',2],['c',4]]);
});
