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

test('touch joystick and WASD turn the match view, and center restores it', t => {
  class Surface extends EventTarget {
    captures = new Set();
    getBoundingClientRect(){ return {left:0,top:0,width:80,height:80}; }
    setPointerCapture(id){ this.captures.add(id); }
    hasPointerCapture(id){ return this.captures.has(id); }
    releasePointerCapture(id){ this.captures.delete(id); }
    querySelector(){ return {style:{}}; }
  }
  const globals={document:new EventTarget(),window:new EventTarget(),requestAnimationFrame:()=>1,cancelAnimationFrame:()=>{}};
  const previous=Object.fromEntries(Object.keys(globals).map(key=>[key,globalThis[key]]));
  Object.assign(globalThis,globals);
  const nodes={'#match-look-stick':new Surface(),'#match-look-surface':new Surface(),'#match-look-reset':new EventTarget()};
  let enabled=0;
  const controller=new MatchLook({querySelector:id=>nodes[id]},()=>enabled++);
  t.after(()=>{
    controller.dispose();
    for(const [name,value] of Object.entries(previous)) {
      if(value===undefined) delete globalThis[name];
      else globalThis[name]=value;
    }
  });
  const stick=nodes['#match-look-stick'];
  const send=(type,x,y)=>{
    const event=new Event(type,{cancelable:true});
    Object.assign(event,{pointerId:1,pointerType:'touch',button:0,clientX:x,clientY:y});
    stick.dispatchEvent(event);
  };
  send('pointerdown',64,25);
  controller.tick(controller.time+50);
  assert.ok(controller.state.yaw > .06 && controller.state.pitch > .02);
  assert.equal(enabled,1);
  const turned={...controller.state};
  send('pointerup',64,25);
  controller.tick(controller.time+50);
  assert.deepEqual(controller.state,turned);
  nodes['#match-look-reset'].dispatchEvent(new Event('click'));
  assert.deepEqual(controller.state,{yaw:0,pitch:0});
  const press=(type,code)=>{
    const event=new Event(type,{cancelable:true});
    Object.assign(event,{code});
    globals.document.dispatchEvent(event);
    return event;
  };
  for(const [code,axis,sign] of [['KeyW','pitch',1],['KeyS','pitch',-1],['KeyA','yaw',-1],['KeyD','yaw',1]]) {
    nodes['#match-look-reset'].dispatchEvent(new Event('click'));
    assert.ok(press('keydown',code).defaultPrevented);
    controller.tick(controller.time+50);
    assert.ok(controller.state[axis]*sign>0,code+' moves in the right direction');
    press('keyup',code);
    const stopped={...controller.state};
    controller.tick(controller.time+50);
    assert.deepEqual(controller.state,stopped);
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
