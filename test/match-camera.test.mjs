import assert from 'node:assert/strict';
import test from 'node:test';
import { MatchLook, TurnCue, seatedLook, slapContact } from '../public/match-camera.js';
import { tableCamera, tableSeats } from '../public/table-layout.js';

test('a seated camera turns around its own seat and the slap kick ends at the same view', () => {
  for (const seat of tableSeats) {
    const look = {yaw:.83,pitch:.14};
    const original = seatedLook(seat,true);
    const turned = seatedLook(seat,true,look);
    const before = seatedLook(seat,true,look,slapContact-.01);
    const during = seatedLook(seat,true,look,slapContact+.04);
    const after = seatedLook(seat,true,look,slapContact+.50);
    assert.deepEqual(turned.eye,tableCamera(seat,true).eye);
    assert.notDeepEqual(turned.target,original.target);
    assert.deepEqual(before,turned);
    assert.notDeepEqual(during.target,turned.target);
    assert.notDeepEqual(during.up,turned.up);
    assert.deepEqual(after,turned);
  }
});

test('touch swipes, mouse and WASD turn the match view, and center restores it', t => {
  class Surface extends EventTarget {
    captures = new Set();
    classes = new Set();
    classList = {
      toggle: (name, active) => {
        if (active) this.classes.add(name);
        else this.classes.delete(name);
      },
    };
    setPointerCapture(id) { this.captures.add(id); }
    hasPointerCapture(id) { return this.captures.has(id); }
    releasePointerCapture(id) { this.captures.delete(id); }
  }
  let coarsePointer = true;
  const globals = {
    document: new EventTarget(),
    window: Object.assign(new EventTarget(), {
      matchMedia: query => ({ matches: query === '(pointer:coarse)' && coarsePointer }),
    }),
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
  };
  const previous = Object.fromEntries(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  let controller;
  t.after(() => {
    try {
      controller?.dispose();
    } finally {
      for (const [name, descriptor] of Object.entries(previous)) {
        if (descriptor) Object.defineProperty(globalThis, name, descriptor);
        else delete globalThis[name];
      }
    }
  });
  Object.assign(globalThis, globals);
  const surface = new Surface();
  const reset = new EventTarget();
  const nodes = { '#match-look-surface': surface, '#match-look-reset': reset };
  let enabled = 0;
  controller = new MatchLook({ querySelector: id => nodes[id] }, () => enabled++);
  const send = (target, type, props) => {
    const event = Object.assign(new Event(type, { cancelable: true }), props);
    target.dispatchEvent(event);
    return event;
  };
  const swipe = (type, clientX, clientY) => send(surface, type, {
    pointerId: 1, pointerType: 'touch', clientX, clientY,
  });
  const press = (type, code) => send(globals.document, type, { code });
  const center = () => {
    reset.dispatchEvent(new Event('click'));
    assert.deepEqual(controller.state, { yaw: 0, pitch: 0 });
  };

  assert.ok(swipe('pointerdown', 40, 40).defaultPrevented);
  assert.ok(surface.hasPointerCapture(1));
  swipe('pointermove', 64, 25);
  assert.ok(controller.state.yaw > 0 && controller.state.pitch > 0);
  assert.equal(enabled, 1);
  const turned = { ...controller.state };
  swipe('pointerup', 64, 25);
  swipe('pointermove', 75, 10);
  assert.deepEqual(controller.state, turned);
  center();

  coarsePointer = false;
  const moveMouse = (clientX, clientY) => send(surface, 'mousemove', { clientX, clientY });
  assert.ok(surface.classes.has('cursor-hidden'));
  moveMouse(40, 40);
  moveMouse(60, 30);
  assert.ok(controller.state.yaw > 0 && controller.state.pitch > 0);
  assert.ok(press('keydown', 'ControlLeft').defaultPrevented);
  assert.ok(!surface.classes.has('cursor-hidden'));
  center();
  moveMouse(70, 20);
  moveMouse(80, 10);
  assert.deepEqual(controller.state, { yaw: 0, pitch: 0 });
  press('keydown', 'ControlLeft');
  assert.ok(surface.classes.has('cursor-hidden'));
  moveMouse(85, 5);
  assert.deepEqual(controller.state, { yaw: 0, pitch: 0 });
  moveMouse(95, 5);
  assert.ok(controller.state.yaw > 0);

  for (const [code, axis, sign] of [['KeyW', 'pitch', 1], ['KeyS', 'pitch', -1], ['KeyA', 'yaw', -1], ['KeyD', 'yaw', 1]]) {
    center();
    assert.ok(press('keydown', code).defaultPrevented);
    controller.tick(controller.time + 50);
    assert.ok(controller.state[axis] * sign > 0, code + ' moves in the right direction');
    press('keyup', code);
    const stopped = { ...controller.state };
    controller.tick(controller.time + 50);
    assert.deepEqual(controller.state, stopped);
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
