import assert from 'node:assert/strict';
import test from 'node:test';
import { TurnCue, seatedLook, slapContact } from '../public/match-camera.js';
import { tableCamera, tableSeats } from '../public/table-layout.js';

test('a slap briefly shakes the fixed seated camera before returning to its framing', () => {
  for (const seat of tableSeats) {
    const original = seatedLook(seat);
    const before = seatedLook(seat, slapContact - .01);
    const during = seatedLook(seat, slapContact + .04);
    const after = seatedLook(seat, slapContact + .50);
    assert.deepEqual(original.eye, tableCamera(seat).eye);
    assert.deepEqual(before, original);
    assert.deepEqual(during.eye, original.eye);
    assert.notDeepEqual(during.target, original.target);
    assert.notDeepEqual(during.up, original.up);
    assert.deepEqual(after, original);
  }
});

test('a turn cue fires once when the local player can flip, including consecutive turns', () => {
  const cue=new TurnCue();
  const turn={version:1,turn:'mine',revealAt:1000,deadline:7500};
  assert.deepEqual(cue.update(turn,'mine',false,1000,false),{active:false,notify:false});
  assert.equal(cue.update(turn,'mine',true,940,false).notify,false);
  assert.deepEqual(cue.update(turn,'mine',true,1000,false),{active:true,notify:true});
  assert.equal(cue.update(turn,'mine',false,1040,false).active,false);
  assert.equal(cue.update(turn,'mine',true,1080,false).notify,false);
  assert.equal(cue.update(turn,'mine',true,7500,false).active,false);
  const next={...turn,version:2,revealAt:8000,deadline:14500};
  assert.equal(cue.update(next,'other',true,8000,false).notify,false);
  assert.equal(cue.update(next,'mine',true,8000,true).notify,false);
  assert.equal(cue.update(next,'mine',true,8000,false).notify,true);
});
