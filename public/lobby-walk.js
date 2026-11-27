import { houseZone, stepWalk, walkAxes } from './house-layout.js';
import { drawHouseMap } from './house-scene.js';
import { LobbyCamera } from './lobby-camera.js';

const keys = new Map([
  ['KeyW',[0,-1]],['ArrowUp',[0,-1]],['KeyS',[0,1]],['ArrowDown',[0,1]],
  ['KeyA',[-1,0]],['ArrowLeft',[-1,0]],['KeyD',[1,0]],['ArrowRight',[1,0]],
]);
const still = { x:0,z:0 };
const angleDelta = (next,prev) => Math.atan2(Math.sin(next-prev),Math.cos(next-prev));

export class LobbyWalk {
  constructor(root,player,allowed,send,fallback) {
    this.id = player;
    this.allowed = allowed;
    this.send = send;
    this.stick = root.querySelector('#lobby-joystick');
    this.knob = root.querySelector('.joystick-knob');
    this.zone = root.querySelector('#lobby-zone');
    this.map = fallback ? root.querySelector('#house-map') : null;
    this.camera = fallback ? null : new LobbyCamera(root,() => this.poses.get(this.id)?.yaw ?? Math.PI);
    if (this.map) this.map.hidden = false;
    this.poses = new Map();
    this.targets = new Map();
    this.pressed = new Set();
    this.players = [];
    this.pointer = null;
    this.sending = false;
    this.lastSent = 0;
    this.lastFrame = performance.now();
    this.lastMap = 0;
    this.joy = still;
    this.reported = still;
    this.life = new AbortController();
    const options = {signal:this.life.signal};

    this.stick.addEventListener('pointerdown',event => {
      if (!this.allowed() || this.pointer !== null || event.button !== 0) return;
      event.preventDefault();
      this.pointer = event.pointerId;
      this.stick.setPointerCapture(event.pointerId);
      this.drag(event);
    },options);
    this.stick.addEventListener('pointermove',event => this.drag(event),options);
    for (const type of ['pointerup','pointercancel','lostpointercapture']) {
      this.stick.addEventListener(type,event => {
        if (event.pointerId === this.pointer) { this.pointer = null; this.joy = still; }
      },options);
    }
    document.addEventListener('keydown',event => {
      if (!this.allowed() || !keys.has(event.code) || event.ctrlKey || event.metaKey || event.altKey ||
          event.target.closest?.('input, textarea, select, [contenteditable=true]')) return;
      event.preventDefault();
      this.pressed.add(event.code);
    },options);
    document.addEventListener('keyup',event => this.pressed.delete(event.code),options);
    window.addEventListener('blur',() => this.reset(),options);
    document.addEventListener('visibilitychange',() => { if (document.hidden) this.reset(); },options);
    this.frame = requestAnimationFrame(now => this.tick(now));
  }

  drag(event) {
    if (event.pointerId !== this.pointer) return;
    const { left,top,width,height } = this.stick.getBoundingClientRect();
    const r = Math.min(width,height)*.35;
    const x = (event.clientX-left-width*.5)/r, z = (event.clientY-top-height*.5)/r;
    const length = Math.max(1,Math.hypot(x,z));
    this.joy = walkAxes(x/length,z/length) || still;
  }

  reset() {
    this.pressed.clear();
    if (this.pointer !== null && this.stick.hasPointerCapture(this.pointer)) this.stick.releasePointerCapture(this.pointer);
    this.pointer = null;
    this.joy = still;
  }

  sync(players,snapshot) {
    this.players = players;
    const ids = new Set(players.map(p => p.id));
    for (const id of this.targets.keys()) if (!ids.has(id)) {
      this.targets.delete(id);
      this.poses.delete(id);
    }
    this.receive(snapshot);
  }

  receive(snapshot) {
    for (const {id,...pose} of snapshot || []) {
      this.targets.set(id,pose);
      if (!this.poses.has(id)) {
        this.poses.set(id,{...pose});
        if (id === this.id) this.camera?.reset(pose.yaw);
      }
    }
  }

  direction() {
    if (!this.allowed() || document.hidden) return still;
    if (this.pointer !== null) return this.joy;
    let x = 0, z = 0;
    for (const key of this.pressed) {
      const [dx,dz] = keys.get(key);
      x += dx; z += dz;
    }
    return walkAxes(x,z) || still;
  }

  flush(axes,now) {
    if (this.sending || !this.allowed()) return;
    const changed = Math.abs(axes.x-this.reported.x) > .11 || Math.abs(axes.z-this.reported.z) > .11;
    const active = Boolean(axes.x || axes.z);
    if (!changed && (!active || now-this.lastSent < 90)) return;
    if (active && now-this.lastSent < 45) return;
    this.sending = true;
    this.lastSent = now;
    this.reported = axes;
    this.send(axes,this.life.signal).catch(() => {
      if (!this.life.signal.aborted) this.reported = still;
    }).finally(() => { this.sending = false; });
  }

  tick(now) {
    this.frame = requestAnimationFrame(time => this.tick(time));
    const dt = Math.min(.053,(now-this.lastFrame)*.001);
    this.lastFrame = now;
    const stick = this.direction();
    const manual = Boolean(this.camera?.pointers.size);
    const axes = this.camera ? this.camera.input(stick,manual) : stick;
    const scale = Math.max(17,this.stick.clientWidth*.28);
    this.knob.style.transform = 'translate('+(stick.x*scale)+'px,'+(stick.z*scale)+'px)';
    this.stick.classList.toggle('active',Boolean(stick.x || stick.z));
    this.flush(axes,now);

    for (const [id,target] of this.targets) {
      const pose = this.poses.get(id);
      const own = id === this.id;
      const walk = own ? stepWalk(pose,axes,dt) : {...pose,moving:target.moving};
      const lag = Math.hypot(target.x-walk.x,target.z-walk.z);
      const factor = own && (axes.x || axes.z) && lag < .55 ? 0 : 1-Math.exp(-dt*(own ? 10 : 16));
      const facing = own && (axes.x || axes.z) ? walk.yaw : target.yaw;
      walk.x += (target.x-walk.x)*factor;
      walk.z += (target.z-walk.z)*factor;
      walk.yaw = pose.yaw+angleDelta(facing,pose.yaw)*(1-Math.exp(-dt*22));
      this.poses.set(id,walk);
    }

    const me = this.poses.get(this.id);
    if (me) {
      this.camera?.follow(me,dt,manual);
      const zone = houseZone(me.x,me.z);
      if (zone !== this.zone.textContent) this.zone.textContent = zone;
    }
    if (this.map && now-this.lastMap > 32) {
      drawHouseMap(this.map,this.players,this.poses,this.id);
      this.lastMap = now;
    }
  }

  dispose() {
    this.reset();
    this.camera?.dispose();
    this.life.abort();
    cancelAnimationFrame(this.frame);
  }
}
