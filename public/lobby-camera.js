const clamp = (value,min,max) => Math.max(min,Math.min(max,value));
const defaults = yaw => ({ yaw, pitch:.15, distance:3.05 });
const angleDelta = (to,from) => Math.atan2(Math.sin(to-from),Math.cos(to-from));
const behind = facing => facing-Math.PI;

export function orbitAxes(axes,yaw) {
  const sine = Math.sin(yaw), cosine = Math.cos(yaw);
  return { x:axes.x*cosine+axes.z*sine, z:axes.z*cosine-axes.x*sine };
}

export function orbitView(x,z,orbit = defaults(0),narrow = false) {
  const {yaw,pitch,distance} = orbit;
  const radius = distance*Math.cos(pitch);
  const sine = Math.sin(yaw), cosine = Math.cos(yaw);
  const lead = 1.22, shoulder = narrow ? .20 : .43, focus = 1.31;
  return {
    eye:[x+sine*radius+cosine*shoulder,focus+distance*Math.sin(pitch),z+cosine*radius-sine*shoulder],
    target:[x-sine*lead+cosine*shoulder,focus,z-cosine*lead-sine*shoulder],
  };
}

export class ChaseOrientation {
  constructor() {
    this.state = defaults(0);
    this.basis = null;
    this.initialized = false;
    this.recentering = false;
  }

  reset(facing) {
    this.state = defaults(behind(facing));
    this.basis = null;
    this.initialized = true;
    this.recentering = false;
  }

  input(axes,manual = false) {
    if (!axes.x && !axes.z) {
      this.basis = null;
      return axes;
    }
    // Preserve the direction of a held stick or key as the camera swings behind.
    if (this.basis === null || manual) this.basis = this.state.yaw;
    return orbitAxes(axes,this.basis);
  }

  follow(pose,seconds,manual = false) {
    if (!this.initialized) this.reset(pose.yaw);
    if (manual) return;
    if (pose.moving) this.recentering = true;
    if (!this.recentering) return;
    const delta = angleDelta(behind(pose.yaw),this.state.yaw);
    this.state.yaw += delta*(1-Math.exp(-seconds*8));
    if (!pose.moving && Math.abs(delta)<.012) this.recentering = false;
  }
}

export class LobbyCamera extends ChaseOrientation {
  constructor(root,facing) {
    super();
    this.surface = root.querySelector('#lobby-look');
    this.pointers = new Map();
    this.life = new AbortController();
    const events = {signal:this.life.signal};
    const listen = (name,handle) => this.surface.addEventListener(name,handle,events);
    listen('pointerdown',event => {
      if (this.pointers.size >= 2) return;
      if (event.pointerType === 'touch') {
        const rect = this.surface.getBoundingClientRect();
        if (!this.pointers.size && event.clientX < rect.left+rect.width*.5) return;
      } else if (event.button !== 0 && event.button !== 2) return;
      event.preventDefault();
      this.surface.setPointerCapture(event.pointerId);
      this.recentering = false;
      this.initialized = true;
      this.pointers.set(event.pointerId,[event.clientX,event.clientY]);
      this.surface.classList.add('dragging');
    });
    listen('pointermove',event => {
      const previous = this.pointers.get(event.pointerId);
      if (!previous) return;
      const next = [event.clientX,event.clientY];
      if (this.pointers.size === 2) {
        const other = [...this.pointers].find(([id]) => id !== event.pointerId)[1];
        const before = Math.hypot(previous[0]-other[0],previous[1]-other[1]);
        const after = Math.hypot(next[0]-other[0],next[1]-other[1]);
        if (before > 14 && after > 14) this.zoom(Math.log(before/after));
      } else {
        const scale = event.pointerType === 'touch' ? .011 : .008;
        this.turn((previous[0]-next[0])*scale,(next[1]-previous[1])*scale);
      }
      this.pointers.set(event.pointerId,next);
    });
    for (const type of ['pointerup','pointercancel','lostpointercapture']) listen(type,event => {
      this.pointers.delete(event.pointerId);
      if (!this.pointers.size) this.surface.classList.remove('dragging');
    });
    listen('contextmenu',event => event.preventDefault());
    this.surface.addEventListener('wheel',event => {
      event.preventDefault();
      const delta = event.deltaY*(event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 120 : 1);
      this.zoom(clamp(delta*.00125,-.45,.45));
    },{...events,passive:false});
    root.querySelector('#lobby-camera-reset').addEventListener('click',() => this.reset(facing()),events);
    window.addEventListener('blur',() => this.clearPointers(),events);
  }

  turn(yaw,pitch) {
    this.state.yaw = (this.state.yaw+yaw) % (Math.PI*2);
    this.state.pitch = clamp(this.state.pitch+pitch,-.09,.36);
  }

  zoom(delta) {
    this.state.distance = clamp(this.state.distance*Math.exp(delta),2.40,4.55);
  }

  clearPointers() {
    for (const id of this.pointers.keys()) if (this.surface.hasPointerCapture(id)) this.surface.releasePointerCapture(id);
    this.pointers.clear();
    this.surface.classList.remove('dragging');
  }

  dispose() {
    this.clearPointers();
    this.life.abort();
  }
}
