import { tableCamera } from './table-layout.js';

export const slapContact = .245;
const neutral = () => ({ yaw:0, pitch:0 });
const clamp = (value,min,max) => Math.max(min,Math.min(max,value));

export function seatedLook(seat,narrow,look = neutral(),impactAge = Infinity) {
  const {eye,target} = tableCamera(seat,narrow);
  const dx = target[0]-eye[0], dy = target[1]-eye[1], dz = target[2]-eye[2];
  const distance = Math.hypot(dx,dy,dz);
  const t = impactAge-slapContact;
  const ring = t > 0 && t < .43 ? (1-t/.43)**2 * Math.sin(t*32) : 0;
  const yaw = Math.atan2(dx,dz)-look.yaw+.090*ring;
  const pitch = Math.atan2(dy,Math.hypot(dx,dz))+look.pitch+.036*ring;
  const radius = distance*Math.cos(pitch);
  return {
    eye,
    target:[eye[0]+radius*Math.sin(yaw),eye[1]+distance*Math.sin(pitch),eye[2]+radius*Math.cos(yaw)],
    up:[Math.cos(yaw)*.075*ring,1,-Math.sin(yaw)*.075*ring],
  };
}

const keyAxes = {
  KeyA:[-1,0], KeyD:[1,0], KeyW:[0,-1], KeyS:[0,1],
  ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1],
};

export class MatchLook {
  constructor(root,activateAudio) {
    this.stick = root.querySelector('#match-look-stick');
    this.knob = this.stick.querySelector('.match-look-knob');
    this.surface = root.querySelector('#match-look-surface');
    this.state = neutral();
    this.keys = new Set();
    this.stickId = null;
    this.drag = null;
    this.axes = [0,0];
    this.life = new AbortController();
    this.time = performance.now();
    const opts = {signal:this.life.signal};

    this.stick.addEventListener('pointerdown',event => {
      if (this.stickId !== null || event.button !== 0) return;
      event.preventDefault();
      activateAudio();
      this.stick.setPointerCapture(event.pointerId);
      this.stickId = event.pointerId;
      this.steer(event);
    },opts);
    this.stick.addEventListener('pointermove',event => this.steer(event),opts);
    this.surface.addEventListener('pointerdown',event => {
      if (event.pointerType==='touch' || this.drag || (event.button!==0&&event.button!==2)) return;
      event.preventDefault();
      activateAudio();
      this.surface.setPointerCapture(event.pointerId);
      this.drag={id:event.pointerId,x:event.clientX,y:event.clientY};
    },opts);
    this.surface.addEventListener('pointermove',event => {
      if (this.drag?.id!==event.pointerId) return;
      this.turn((event.clientX-this.drag.x)*.008,(this.drag.y-event.clientY)*.007);
      Object.assign(this.drag,{x:event.clientX,y:event.clientY});
    },opts);
    for (const type of ['pointerup','pointercancel','lostpointercapture']) {
      this.stick.addEventListener(type,event => {
        if (event.pointerId===this.stickId) { this.stickId=null; this.axes=[0,0]; }
      },opts);
      this.surface.addEventListener(type,event => {
        if (event.pointerId===this.drag?.id) this.drag=null;
      },opts);
    }
    this.surface.addEventListener('contextmenu',event=>event.preventDefault(),opts);
    root.querySelector('#match-look-reset').addEventListener('click',() => { this.state=neutral(); },opts);
    document.addEventListener('keydown',event => {
      if (event.altKey||event.ctrlKey||event.metaKey||!Object.hasOwn(keyAxes,event.code)||
          event.target?.closest?.('input,select,textarea,dialog,[contenteditable]')) return;
      event.preventDefault();
      activateAudio();
      this.keys.add(event.code);
    },opts);
    document.addEventListener('keyup',event=>this.keys.delete(event.code),opts);
    window.addEventListener('blur',()=>this.release(),opts);
    document.addEventListener('visibilitychange',()=>{if(document.hidden) this.release();},opts);
    this.frame=requestAnimationFrame(now=>this.tick(now));
  }

  steer(event) {
    if (event.pointerId!==this.stickId) return;
    const {left,top,width,height}=this.stick.getBoundingClientRect();
    const x=(event.clientX-left-width/2)/(width*.32);
    const y=(event.clientY-top-height/2)/(height*.32);
    const length=Math.hypot(x,y);
    this.axes=length<.13 ? [0,0] : [x/Math.max(length,1),y/Math.max(length,1)];
  }

  turn(yaw,pitch) {
    this.state.yaw=(this.state.yaw+yaw)%(Math.PI*2);
    this.state.pitch=clamp(this.state.pitch+pitch,-.32,.67);
  }

  tick(now) {
    const dt=Math.min(.055,Math.max(0,(now-this.time)*.001));
    this.time=now;
    let [x,y]=this.axes;
    if(this.stickId===null) {
      for(const key of this.keys) { x+=keyAxes[key][0];y+=keyAxes[key][1]; }
    }
    const strength=Math.max(1,Math.hypot(x,y));
    x/=strength;
    y/=strength;
    this.knob.style.transform='translate('+x*19+'px,'+y*19+'px)';
    if(x||y) this.turn(x*dt*1.95,-y*dt*1.27);
    this.frame=requestAnimationFrame(time=>this.tick(time));
  }

  release() {
    if (this.stickId!==null && this.stick.hasPointerCapture(this.stickId)) this.stick.releasePointerCapture(this.stickId);
    if (this.drag && this.surface.hasPointerCapture(this.drag.id)) this.surface.releasePointerCapture(this.drag.id);
    this.stickId=null;
    this.drag=null;
    this.axes=[0,0];
    this.keys.clear();
  }

  dispose() {
    this.release();
    this.life.abort();
    cancelAnimationFrame(this.frame);
  }
}

export class TurnCue {
  update(room,ownId,connected,now,final) {
    const active=connected && !final && room.turn===ownId && now>=room.revealAt && now<room.deadline;
    const id=room.version+':'+room.revealAt;
    const notify=active && this.last!==id;
    if(notify) this.last=id;
    return {active,notify};
  }
}
