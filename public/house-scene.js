import { cube, geometry } from './first-person.js';
import { HOUSE_BOUNDS, houseFurniture, houseWalls } from './house-layout.js';

const color = hex => [...hex.match(/../g).map(v => (parseInt(v,16)/255)**2.2),1];
const swatch = Object.fromEntries(Object.entries({
  wall:'546353', top:'819579', frame:'8b684c', glass:'a9b8a3', glow:'eed6a0',
  plank0:'a57854', plank1:'a0704d', plank2:'ad7d55', plank3:'986b4c',
  board:'362f2d', edge:'72533e', tile1:'d2c0a1', tile2:'abac90',
  rug:'366652', rugEdge:'8d9f67', lounge:'b66b5c', loungeEdge:'c79870',
  sofa:'5b7877', pillow:'d8a664', counter:'406d65', surface:'dfcbb0',
  leaf0:'466449', leaf1:'73986a', pot:'bd684d', plaster:'c9bea0', skirt:'425b4c',
  canvas:'efdcaf', paint:'c48854',
}).map(([name,hex]) => [name,color(hex)]));

export const lobbyProps = houseFurniture.filter(item => item.model).map(item => ({
  key:item.id, asset:item.model, x:item.x, z:item.z, size:item.size,
  yaw:item.yaw || 0, measure:item.axis,
}));
lobbyProps.push({key:'lobby-bell',asset:'bell',x:-3.65,z:-3.35,size:.38,measure:0,lobbyTable:true});

function houseBoxes() {
  const items = [];
  let wall = null;
  const box = (x,y,z,w,h,d,tone) => items.push({ at:[x,y,z], size:[w,h,d], tone:swatch[tone], wall });
  const partition = (x,z,w,d) => {
    wall = { at:[x,1.34,z], size:[w,2.68,d] };
    box(x,.39,z,w,.78,d,'wall');
    box(x,1.72,z,w,1.93,d,'plaster');
    box(x,.79,z,w+.035,.095,d+.044,'frame');
    box(x,.064,z,w+.035,.13,d+.044,'skirt');
    box(x,2.69,z,w+.035,.095,d+.044,'top');
  };
  box(0,-.25,0,15.06,.36,12.75,'board');
  box(0,-.084,0,14.6,.15,12.30,'edge');
  for (let i=0; i<24; i++) {
    const z = -5.84 + i*.507;
    const split = ((i*5)%11-5)*.61;
    box((-7.22+split)/2,-.035,z,split+7.20,.062,.497,'plank'+i%4);
    box((7.22+split)/2,-.035,z,7.20-split,.062,.497,'plank'+(i+1)%4);
  }
  for (let row=0; row<6; row++) for (let col=0; col<7; col++) {
    box(.85+col*.972,-.006,-5.65+row*.865,.955,.029,.85,(row+col)%2 ? 'tile1' : 'tile2');
  }
  const rug = (x,z,w,d,border,inside) => {
    box(x,.006,z,w,.021,d,border);
    box(x,.021,z,w-.18,.017,d-.18,inside);
  };
  rug(-3.55,-3.42,5.90,3.82,'rugEdge','rug');
  rug(-4.55,3.41,4.50,4.18,'loungeEdge','lounge');
  rug(2.93,5.73,2.25,.49,'rugEdge','rug');
  const window = (x,z,w) => {
    box(x,1.60,z,w,1.13,.052,'frame');
    box(x,1.60,z+.04,w-.22,.91,.04,'glass');
    box(x,1.60,z+.066,w-.22,.075,.024,'frame');
    box(x,1.60,z+.08,.07,.91,.016,'frame');
    box(x,1.02,z+.08,w+.20,.085,.17,'glow');
  };
  partition(0,-6.21,14.93,.24);
  window(-3.25,-6.057,2.50);
  window(4.08,-6.057,2.60);
  for (const x of [-7.37,7.37]) partition(x,0,.24,12.55);
  for (const [x,w] of [[-2.77,9.20],[5.70,3.34]]) partition(x,6.21,w,.23);
  for (const divider of houseWalls) {
    partition(divider.x,divider.z,divider.w,divider.d);
    if (divider.w > 5) for (const x of [-1.14,.76]) {
      box(x,1.64,-.421,.76,.57,.054,'frame');
      box(x,1.64,-.385,.65,.47,.028,'canvas');
      box(x,1.63,-.364,.37,.18,.026,'paint');
    }
  }
  wall = null;
  for (const [left,right] of [[-4.94,-2.55],[2.62,4.47]]) {
    for (const x of [left,right]) box(x,1.10,-.58,.15,2.20,.39,'frame');
    box((left+right)/2,2.19,-.58,right-left+.16,.16,.39,'frame');
  }
  for (const {id,x,z,w,d} of houseFurniture) {
    if (id === 'living-sofa') {
      box(x,.25,z,w,.50,d,'sofa');
      box(x-.48,.70,z,.25,.75,d,'sofa');
      for (const dz of [-1.55,1.55]) box(x,.52,z+dz,w,.48,.25,'sofa');
      for (const dz of [-.88,.88]) box(x+.02,.545,z+dz,.75,.14,.57,'pillow');
    } else if (id === 'kitchen-counter') {
      box(x,.47,z,w,.94,d,'counter');
      box(x,.97,z,w+.10,.13,d+.09,'surface');
      for (const dx of [-1.55,0,1.55]) box(x+dx,.64,z+.41,.40,.055,.042,'glow');
      box(x-1.35,1.054,z,.78,.032,.47,'edge');
      box(x+1.42,1.19,z,.47,.31,.50,'frame');
    } else if (id.endsWith('-plant')) {
      box(x,.23,z,.49,.46,.48,'pot');
      box(x,.47,z,.56,.13,.55,'pot');
      box(x,.67,z,.16,.31,.17,'leaf0');
      box(x-.19,.81,z,.29,.24,.26,'leaf1');
      box(x+.14,.98,z,.29,.43,.29,'leaf0');
      box(x,.84,z+.14,.31,.32,.29,'leaf1');
    }
  }
  return items;
}

const boxes = houseBoxes();

export function blocksCamera({at,size},eye,focus) {
  let enter = 0, exit = .99;
  for (let axis=0; axis<3; axis++) {
    const move = focus[axis]-eye[axis];
    const radius = size[axis]*.5+.18;
    const min = at[axis]-radius-eye[axis], max = at[axis]+radius-eye[axis];
    if (Math.abs(move)<.000001) {
      if (min > 0 || max < 0) return false;
      continue;
    }
    const a=min/move, b=max/move;
    enter = Math.max(enter,Math.min(a,b));
    exit = Math.min(exit,Math.max(a,b));
    if (enter > exit) return false;
  }
  return true;
}

export class HouseScene {
  constructor(gl, uniforms, math, layer) {
    this.gl = gl;
    this.u = uniforms;
    this.math = math;
    this.layer = layer;
    this.box = geometry(gl,cube());
    this.transforms = boxes.map(box => math.trs(box.at,undefined,box.size));
    this.labels = new Map();
  }

  draw(eye,focus) {
    const { gl,u,math } = this;
    gl.uniformMatrix4fv(u.part,false,math.identity());
    gl.uniform1i(u.skinning,false);
    gl.uniform1i(u.textured,false);
    gl.uniform1i(u.flatLight,false);
    gl.bindVertexArray(this.box.vao);
    const hidden = new Map();
    for (const [i,{tone,wall}] of boxes.entries()) {
      if (wall) {
        if (!hidden.has(wall)) hidden.set(wall,blocksCamera(wall,eye,focus));
        if (hidden.get(wall)) continue;
      }
      gl.uniformMatrix4fv(u.place,false,this.transforms[i]);
      gl.uniform4fv(u.base,tone);
      gl.drawArrays(gl.TRIANGLES,0,this.box.count);
    }
  }

  tags(players, self, views, project,reacting = () => false) {
    const active = new Set();
    for (const p of players) {
      const pose = views.get(p.id);
      if (!pose) continue;
      active.add(p.id);
      let label = this.labels.get(p.id);
      if (!label) {
        label = document.createElement('span');
        label.className = 'house-player-name';
        this.layer.append(label);
        this.labels.set(p.id,label);
      }
      const name = (reacting(p.id) ? '✦ ' : '')+(p.id === self ? 'Kamu' : p.name);
      if (label.textContent !== name) label.textContent = name;
      label.classList.toggle('self',p.id === self);
      label.classList.toggle('offline',!p.online);
      label.classList.toggle('emote',reacting(p.id));
      const [x,y,depth] = project([pose.x,1.71,pose.z]);
      label.hidden = depth <= 0 || x < 2 || x > 98 || y < 4 || y > 97;
      label.style.left = x+'%';
      label.style.top = y+'%';
    }
    for (const [id,label] of this.labels) if (!active.has(id)) {
      label.remove();
      this.labels.delete(id);
    }
  }

  dispose() {
    this.box.dispose();
    this.labels.forEach(label => label.remove());
  }
}

export function drawHouseMap(canvas, players, poses, self) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  ctx.clearRect(0,0,w,h);
  const scale = Math.min((w-27)/15.5,(h-25)/12.9), dx = w/2, dy = h/2;
  const mapBox = (x,z,width,depth,tone) => {
    ctx.fillStyle = tone;
    ctx.fillRect(dx+(x-width/2)*scale,dy+(z-depth/2)*scale,width*scale,depth*scale);
  };
  const {left,right,back,front} = HOUSE_BOUNDS;
  mapBox(0,0,right-left+.22,front-back+.22,'#1f271f');
  mapBox(0,0,right-left,front-back,'#a67954');
  mapBox(3.75,-3.34,7,5.4,'#c6bba0');
  mapBox(-3.65,-3.35,5.7,4,'#54775b');
  mapBox(-4.55,3.41,4.5,4.18,'#a4655b');
  for (const item of houseWalls) mapBox(item.x,item.z,item.w,item.d,'#344d40');
  for (const item of houseFurniture) mapBox(item.x,item.z,item.w,item.d,'#553f34');
  for (const p of players) {
    const pose = poses.get(p.id);
    if (!pose) continue;
    const x = dx+pose.x*scale, y = dy+pose.z*scale, me = p.id === self;
    ctx.beginPath();
    ctx.arc(x,y,me ? 7 : 6,0,Math.PI*2);
    ctx.fillStyle = me ? '#e5f198' : '#f5c88f';
    ctx.fill();
    ctx.fillStyle = '#1c2520';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 9px system-ui';
    ctx.fillText(p.name.slice(0,1).toUpperCase(),x,y);
  }
}
