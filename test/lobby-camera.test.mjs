import assert from 'node:assert/strict';
import test from 'node:test';
import { ChaseOrientation, LobbyCamera, orbitAxes, orbitView } from '../public/lobby-camera.js';
import { SPAWNS, stepWalk } from '../public/house-layout.js';
import { blocksCamera } from '../public/house-scene.js';

const almost = (a,b) => Math.abs(a-b) < 1e-7;

test('after orbiting, moving forward still moves away from the camera', () => {
  const [x,z] = SPAWNS[0];
  for (const yaw of [0,Math.PI/2,Math.PI,3*Math.PI/2]) {
    const view = orbitView(x,z,{yaw,pitch:.34,distance:5.25});
    const axes = orbitAxes({x:0,z:-1},yaw);
    const turn = stepWalk({x,z,yaw:0},axes,.05);
    const toCamera = [view.eye[0]-x,view.eye[2]-z];
    assert.ok(almost(Math.hypot(axes.x,axes.z),1));
    assert.ok((turn.x-x)*toCamera[0]+(turn.z-z)*toCamera[1] < 0);
    const right = orbitAxes({x:1,z:0},yaw);
    assert.ok(almost(right.x*axes.x+right.z*axes.z,0));
  }
});

test('the default camera is near shoulder level and moves behind the avatar on a turn', () => {
  const chase = new ChaseOrientation();
  chase.reset(Math.PI);
  const {eye,target} = orbitView(0,0,chase.state);
  assert.ok(eye[1] < 1.8 && target[1] > 1.2);
  assert.ok(eye[2] < 3.1 && eye[2] > 2.9);
  const held = chase.input({x:1,z:0});
  for (let i=0; i<30; i++) {
    chase.follow({yaw:Math.PI/2,moving:true},.033);
    assert.deepEqual(chase.input({x:1,z:0}),held,'a held input cannot cause the avatar to walk in circles');
  }
  const rotated = orbitView(0,0,chase.state,true);
  assert.ok(rotated.eye[0]<-2.9 && Math.abs(rotated.eye[2])<.3);
  chase.input({x:0,z:0});
  assert.ok(chase.input({x:0,z:-1}).x > .99,'forward now moves away from the turned camera');
});

test('a wall may hide only when it crosses the line from the camera to the avatar', () => {
  const wall = {at:[0,1.34,6.21],size:[8,2.68,.24]};
  assert.ok(blocksCamera(wall,[.43,1.77,6.62],[0,1.12,3.6]));
  assert.ok(!blocksCamera(wall,[.43,1.77,3.02],[0,1.12,0]));
  assert.ok(!blocksCamera(wall,[5.2,1.77,6.62],[5,1.12,3.6]));
});

test('right-side touch orbits, pinch zooms, and reset returns behind the avatar', t => {
  class Surface extends EventTarget {
    captures = new Set();
    classList = {add(){},remove(){}};
    getBoundingClientRect(){ return {left:0,width:400}; }
    setPointerCapture(id){ this.captures.add(id); }
    hasPointerCapture(id){ return this.captures.has(id); }
    releasePointerCapture(id){ this.captures.delete(id); }
  }
  const previous = globalThis.window;
  globalThis.window = new EventTarget();
  t.after(() => {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  });
  const surface = new Surface(), reset = new EventTarget();
  const controller = new LobbyCamera({querySelector:id => id === '#lobby-look' ? surface : reset},() => Math.PI/2);
  t.after(() => controller.dispose());
  const touch = (type,id,x,y) => {
    const event = new Event(type,{cancelable:true});
    Object.assign(event,{pointerType:'touch',pointerId:id,clientX:x,clientY:y,button:0});
    surface.dispatchEvent(event);
  };
  touch('pointerdown',1,100,100);
  assert.equal(controller.pointers.size,0);
  touch('pointerdown',1,250,100);
  touch('pointermove',1,282,120);
  assert.ok(controller.state.yaw < 0 && controller.state.pitch > .15);
  touch('pointerdown',2,330,120);
  const oldZoom = controller.state.distance;
  touch('pointermove',2,360,120);
  assert.ok(controller.state.distance < oldZoom);
  controller.zoom(-100);
  assert.equal(controller.state.distance,2.4);
  touch('pointerup',1,282,120);
  touch('pointercancel',2,360,120);
  assert.equal(controller.pointers.size,0);
  reset.dispatchEvent(new Event('click'));
  assert.deepEqual(controller.state,{yaw:-Math.PI/2,pitch:.15,distance:3.05});
});
