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

// Detects whether the primary input is a touch/pen device (mobile) or mouse (PC).
const isTouchDevice = () => window.matchMedia('(pointer:coarse)').matches;

export class MatchLook {
  constructor(root,activateAudio) {
    this.surface = root.querySelector('#match-look-surface');
    this.state = neutral();
    this.keys = new Set();
    this.life = new AbortController();
    this.time = performance.now();
    // Touch swipe state (mobile)
    this.touch = null; // { id, x, y }
    // Mouse look state (PC)
    this.cursorVisible = false;
    this.lastMouseX = null;
    this.lastMouseY = null;
    const opts = {signal:this.life.signal};

    // ── Mobile: swipe anywhere on the surface to look around ──
    this.surface.addEventListener('pointerdown', event => {
      if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return;
      if (this.touch) return; // only track first finger
      event.preventDefault();
      activateAudio();
      this.surface.setPointerCapture(event.pointerId);
      this.touch = { id: event.pointerId, x: event.clientX, y: event.clientY };
    }, opts);
    this.surface.addEventListener('pointermove', event => {
      if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return;
      if (this.touch?.id !== event.pointerId) return;
      const dx = event.clientX - this.touch.x;
      const dy = event.clientY - this.touch.y;
      this.turn(dx * .008, -dy * .007);
      this.touch.x = event.clientX;
      this.touch.y = event.clientY;
    }, opts);
    for (const type of ['pointerup','pointercancel','lostpointercapture']) {
      this.surface.addEventListener(type, event => {
        if (this.touch?.id === event.pointerId) this.touch = null;
      }, opts);
    }

    // ── PC: mouse move always rotates camera unless cursor is visible ──
    this.surface.addEventListener('mousemove', event => {
      if (isTouchDevice()) return;
      if (this.cursorVisible) {
        // Cursor shown — reset last position so no jump when cursor is hidden again
        this.lastMouseX = null;
        this.lastMouseY = null;
        return;
      }
      if (this.lastMouseX === null) {
        this.lastMouseX = event.clientX;
        this.lastMouseY = event.clientY;
        return;
      }
      const dx = event.clientX - this.lastMouseX;
      const dy = event.clientY - this.lastMouseY;
      this.lastMouseX = event.clientX;
      this.lastMouseY = event.clientY;
      this.turn(dx * .004, -dy * .0035);
    }, opts);

    // ── Ctrl key: toggle cursor visibility ──
    document.addEventListener('keydown', event => {
      if (event.repeat) return;
      // Toggle cursor on Ctrl alone (no other modifier)
      if ((event.code === 'ControlLeft' || event.code === 'ControlRight') && !event.shiftKey && !event.altKey && !event.metaKey) {
        event.preventDefault();
        this.setCursor(!this.cursorVisible);
        return;
      }
      if (event.altKey || event.ctrlKey || event.metaKey || !Object.hasOwn(keyAxes, event.code) ||
          event.target?.closest?.('input,select,textarea,dialog,[contenteditable]')) return;
      event.preventDefault();
      activateAudio();
      this.keys.add(event.code);
    }, opts);
    document.addEventListener('keyup', event => {
      this.keys.delete(event.code);
    }, opts);

    this.surface.addEventListener('contextmenu', event => event.preventDefault(), opts);
    root.querySelector('#match-look-reset').addEventListener('click', () => { this.state = neutral(); }, opts);
    window.addEventListener('blur', () => this.release(), opts);
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.release(); }, opts);
    this.frame = requestAnimationFrame(now => this.tick(now));
    // Start with cursor hidden on PC; on touch devices this has no visual effect.
    this.setCursor(false);
  }

  setCursor(visible) {
    this.cursorVisible = visible;
    this.surface.classList.toggle('cursor-hidden', !visible);
    this.lastMouseX = null;
    this.lastMouseY = null;
  }

  turn(yaw,pitch) {
    this.state.yaw = (this.state.yaw + yaw) % (Math.PI * 2);
    this.state.pitch = clamp(this.state.pitch + pitch, -.32, .67);
  }

  tick(now) {
    const dt = Math.min(.055, Math.max(0, (now - this.time) * .001));
    this.time = now;
    let x = 0, y = 0;
    for (const key of this.keys) { x += keyAxes[key][0]; y += keyAxes[key][1]; }
    const strength = Math.max(1, Math.hypot(x, y));
    x /= strength; y /= strength;
    if (x || y) this.turn(x * dt * 1.95, -y * dt * 1.27);
    this.frame = requestAnimationFrame(time => this.tick(time));
  }

  release() {
    if (this.touch && this.surface.hasPointerCapture(this.touch.id)) this.surface.releasePointerCapture(this.touch.id);
    this.touch = null;
    this.lastMouseX = null;
    this.lastMouseY = null;
    this.keys.clear();
    // Restore cursor when focus is lost
    this.setCursor(true);
  }

  dispose() {
    this.release();
    this.life.abort();
    cancelAnimationFrame(this.frame);
  }
}

export class TurnCue {
  update(room,ownId,connected,now,final) {
    const active = connected && !final && room.turn === ownId && now >= room.revealAt && now < room.deadline;
    const id = room.version + ':' + room.revealAt;
    const notify = active && this.last !== id;
    if (notify) this.last = id;
    return {active, notify};
  }
}
