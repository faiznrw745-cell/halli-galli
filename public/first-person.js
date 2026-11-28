import { fruits } from './config.js';
import { TABLE_Y, TABLE_WIDTH, TABLE_DEPTH } from './table-layout.js';

export function geometry(gl, vertices) {
  const vao = gl.createVertexArray(), buffer = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
  for (const [slot, size, offset] of [[0, 3, 0], [1, 3, 12], [2, 2, 24]]) {
    gl.enableVertexAttribArray(slot);
    gl.vertexAttribPointer(slot, size, gl.FLOAT, false, 32, offset);
  }
  gl.bindVertexArray(null);
  return { vao, count: vertices.length / 8, dispose() { gl.deleteVertexArray(vao); gl.deleteBuffer(buffer); } };
}

export function cube() {
  const faces = [
    [[1,0,0], [[1,-1,-1],[1,1,-1],[1,1,1],[1,-1,1]]],
    [[-1,0,0], [[-1,-1,1],[-1,1,1],[-1,1,-1],[-1,-1,-1]]],
    [[0,1,0], [[-1,1,-1],[1,1,-1],[1,1,1],[-1,1,1]]],
    [[0,-1,0], [[-1,-1,1],[1,-1,1],[1,-1,-1],[-1,-1,-1]]],
    [[0,0,1], [[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]]],
    [[0,0,-1], [[1,-1,-1],[-1,-1,-1],[-1,1,-1],[1,1,-1]]],
  ];
  return faces.flatMap(([normal, points]) => [0,1,2,0,2,3].flatMap(i =>
    [...points[i].map(n => n*.5), ...normal, 0, 0]));
}

function sphere() {
  const segments = 12, rings = 8;
  function vertex(i, j) {
    const latitude = Math.PI * i / rings, longitude = 2*Math.PI * j / segments;
    const normal = [Math.sin(latitude)*Math.cos(longitude), Math.cos(latitude), Math.sin(latitude)*Math.sin(longitude)];
    return [...normal.map(n => n*.5), ...normal, 0, 0];
  }
  const vertices = [];
  for (let i=0; i<rings; i++) for (let j=0; j<segments; j++) {
    vertices.push(...vertex(i,j), ...vertex(i+1,j), ...vertex(i+1,j+1),
      ...vertex(i,j), ...vertex(i+1,j+1), ...vertex(i,j+1));
  }
  return vertices;
}

function plane() {
  const points = [[-.5,-.5,0,0],[.5,-.5,1,0],[.5,.5,1,1],[-.5,.5,0,1]];
  return [0,1,2,0,2,3].flatMap(i => [points[i][0],0,points[i][1],0,1,0,points[i][2],points[i][3]]);
}

function cardImage(card) {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 204;
  const ctx = canvas.getContext('2d');
  const fruit = card ? fruits[card.fruit] : null;
  const path = (x, y, w, h, r) => {
    ctx.beginPath();
    ctx.roundRect(x,y,w,h,r);
  };
  if (!fruit) {
    path(0,0,160,204,13);
    ctx.fillStyle = '#9a754e'; ctx.fill();
    path(6,6,148,192,10);
    ctx.fillStyle = '#25372f'; ctx.fill();
    ctx.save(); ctx.clip();
    ctx.strokeStyle = '#476151';
    ctx.lineWidth = 5;
    for (let x=-180; x<180; x+=16) {
      ctx.beginPath(); ctx.moveTo(x,205); ctx.lineTo(x+210,0); ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = '#e3c182';
    ctx.font = 'bold 63px system-ui';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('✿',80,104);
    return canvas;
  }
  path(0,0,160,204,13); ctx.fillStyle = fruit.color; ctx.fill();
  path(7,7,146,190,9); ctx.fillStyle = '#fff7e8'; ctx.fill();
  const grid = [null, [[80,101]], [[80,58],[80,145]], [[45,60],[117,60],[80,143]],
    [[44,56],[116,56],[44,145],[116,145]]];
  ctx.font = (card.count === 1 ? 91 : 58) + 'px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const [x,y] of grid[card.count]) ctx.fillText(fruit.icon,x,y);
  return canvas;
}

const yaw = angle => [0,Math.sin(angle*.5),0,Math.cos(angle*.5)];
const pitch = angle => [Math.sin(angle*.5),0,0,Math.cos(angle*.5)];
const shade = (hex, power = 2.2) => [...hex.match(/.{2}/g).map(n => (Number.parseInt(n,16)/255)**power),1];
const wood = shade('70412a');
const trim = shade('966041');
const felt = shade('315b47');
const deep = shade('263d33');
const gold = shade('936747');
const booth = shade('502f2d');
const roomWall = shade('435a4c');
const wallLow = shade('304338');
const floor = shade('9c724f');
const floorTrim = shade('714e3a');
const glass = shade('9bad8e');
const seatPad = shade('765147');
const skin = ['cf9468','8b563d','d4a079','f4be94','ab7658','f3b37a'].map(s => shade(s));
const sleeves = ['ad5a2e','34586b','986b31','762f47','3e624d','ba7c29'].map(s => shade(s));
const cardColor = [1,1,1,1];

export class FirstPerson {
  constructor(gl, uniform, math) {
    this.gl = gl;
    this.u = uniform;
    this.math = math;
    this.box = geometry(gl, cube());
    this.oval = geometry(gl, sphere());
    this.paper = geometry(gl, plane());
    this.faces = new Map();
    this.tags = new Map();
  }

  texture(card) {
    const key = card ? card.fruit + ':' + card.count : 'back';
    if (this.faces.has(key)) return this.faces.get(key);
    const gl = this.gl, tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,cardImage(card));
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.faces.set(key,tex);
    return tex;
  }

  shape(mesh, transform, color, texture = null, flat = false) {
    const gl = this.gl, u = this.u;
    gl.uniformMatrix4fv(u.place,false,this.frame ? this.math.mul(this.frame,transform) : transform);
    gl.uniform4fv(u.base,color);
    gl.uniform1i(u.textured,Boolean(texture));
    gl.uniform1i(u.flatLight,flat);
    if (texture) gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.bindVertexArray(mesh.vao);
    gl.drawArrays(gl.TRIANGLES,0,mesh.count);
  }

  block(at, size, color) {
    this.shape(this.box,this.math.trs(at,undefined,size),color);
  }

  tabletop(local) {
    const { gl, u, math } = this;
    gl.uniformMatrix4fv(u.part,false,math.identity());
    gl.uniform1i(u.skinning,false);
    this.room();
    this.block([0,.98,0],[TABLE_WIDTH,.145,TABLE_DEPTH],wood);
    this.block([0,1.049,0],[TABLE_WIDTH-.06,.025,TABLE_DEPTH-.06],trim);
    this.block([0,TABLE_Y,0],[TABLE_WIDTH-.28,.018,TABLE_DEPTH-.28],deep);
    this.block([0,TABLE_Y+.009,0],[TABLE_WIDTH-.40,.015,TABLE_DEPTH-.40],felt);
    for (const x of [-2.49,2.49]) for (const z of [-1.30,1.30]) this.block([x,.47,z],[.21,.94,.21],wood);
    for (const sign of [-1,1]) {
      const nearBench = local && Math.sign(local.z) === sign;
      const nearChair = local && local.short && Math.sign(local.x) === sign;
      this.seatFurniture(0,2.20*sign,sign<0?Math.PI:0,4.09,nearBench);
      this.seatFurniture(3.46*sign,0,sign*Math.PI/2,1.30,nearChair);
    }
  }

  room() {
    // Leave space behind every fixed seat camera, including the end seats.
    const halfWidth = 6.52, halfDepth = 5.85, wallThickness = .15;
    const width = 2 * halfWidth + wallThickness, depth = 2 * halfDepth + wallThickness;
    const plankCount = 22, plankDepth = depth / plankCount;
    this.block([0,-.089,0],[width,.16,depth],floorTrim);
    for (let i=0;i<plankCount;i++) {
      const z = (i + .5) * plankDepth - depth / 2;
      this.block([0,-.024,z],[width-.05,.041,plankDepth-.012],i%4===0 ? trim : floor);
    }
    this.block([0,.008,0],[8.87,.028,6.29],wood);
    this.block([0,.022,0],[8.63,.019,6.06],deep);
    const {trs} = this.math;
    for (let side=0;side<4;side++) {
      const angle=side*Math.PI/2;
      const wallDistance=side%2===0 ? halfDepth : halfWidth;
      this.frame=trs([Math.sin(angle)*wallDistance,0,Math.cos(angle)*wallDistance],yaw(angle));
      const wide=side%2===0 ? width : depth;
      this.block([0,1.70,0],[wide,3.40,wallThickness],roomWall);
      this.block([0,.46,-.07],[wide,.92,.13],wallLow);
      this.block([0,.95,-.10],[wide,.088,.13],wood);
      const panels = side%2===0 ? [-3.45,3.45] : [-2.75,2.75];
      for (const x of panels) {
        this.block([x,2.10,-.09],[1.60,1.32,.09],wood);
        this.block([x,2.10,-.15],[1.43,1.15,.035],glass);
        this.block([x,2.10,-.17],[.065,1.18,.035],trim);
        this.block([x,2.05,-.17],[1.45,.065,.035],trim);
      }
    }
    this.frame = null;
  }

  seatFurniture(x,z,angle,width,nearCamera) {
    const {trs} = this.math;
    this.frame=trs([x,0,z],yaw(angle));
    this.block([0,.36,0],[width,.15,.67],booth);
    this.block([0,.455,0],[width-.05,.105,.63],seatPad);
    // The camera sits behind this seat, so its backrest would cover the local hands.
    if (!nearCamera) {
      this.block([0,.94,.28],[width,.99,.15],booth);
      this.block([0,1.45,.28],[width+.025,.065,.18],gold);
    }
    for (const end of [-1,1]) for (const depth of [-.23,.23]) this.block([end*(width*.5-.15),.16,depth],[.11,.31,.11],wood);
    this.frame=null;
  }

  card(card, seat, own, rise = 0) {
    const { trs, mul } = this.math;
    const depth = own ? .77 : .82;
    const tilt = .025+rise*.38;
    const height = TABLE_Y+.036+Math.sin(tilt)*depth*.5+rise*.09;
    const rotation = mul(trs([seat.cardX,height,seat.cardZ],yaw(seat.yaw+Math.PI)),
      trs(undefined,pitch(tilt),[own ? .64 : .69,1,depth]));
    this.shape(this.paper,rotation,cardColor,this.texture(card),true);
  }

  limb(a,b,w,h,color) {
    const { unit, cross, between } = this.math;
    const offset = between(b,a);
    const y = unit(offset), x = unit(cross(y,[0,1,0])), z = cross(x,y);
    const center = a.map((v,i)=>(v+b[i])/2);
    const length = Math.hypot(...offset);
    this.shape(this.oval,[...x.map(v=>v*w),0,...y.map(v=>v*length),0,...z.map(v=>v*h),0,...center,1],color);
  }

  hand(side, depth, kind, avatarIndex, narrow, destination, eye) {
    const { mix, trs } = this.math;
    const color = skin[avatarIndex] || skin[0], sleeve = sleeves[avatarIndex] || sleeves[0];
    const scale = narrow ? .85 : 1;
    // Anchor sleeves below the near edge of the first-person view.
    const start = [eye[0]+side*.47,eye[1]-1.72,eye[2]-.15];
    const rest = [side*(narrow ? .57 : .76),TABLE_Y+.06,1.57];
    const tip = destination || [side*.21,TABLE_Y+.14,1.05];
    const palm = mix(rest,tip,depth);
    if (kind === 'press' || kind === 'slap') palm[1] += Math.sin(depth*Math.PI)*(kind === 'slap' ? .35 : .14);
    const wrist = [palm[0]+side*.04,palm[1]-.024,palm[2]+.12];
    const cuff = mix(wrist,start,.11);
    this.limb(start,cuff,.50*scale,.31*scale,sleeve);
    this.limb(mix(wrist,start,.16),mix(wrist,start,.09),.38*scale,.23*scale,shade('d4b17d'));
    this.limb(mix(wrist,start,.12),mix(wrist,palm,.65),.22*scale,.15*scale,color);
    const angle = side * (.08 + .26*depth);
    this.shape(this.oval,trs(palm,yaw(angle),[.245*scale,.139*scale,.295*scale]),color);
    const joints = [-.072,-.023,.025,.073];
    joints.forEach((offset,i) => {
      const x = palm[0]+offset*scale;
      const y = palm[1]+.011;
      const z = palm[2]-.052;
      this.limb([x,y,z],[x-offset*.2,y-.014,z-(i===1 || i===2 ? .18 : .143)*scale],.060*scale,.062*scale,color);
    });
    this.limb([palm[0]-side*.084,palm[1]-.012,palm[2]+.025],
      [palm[0]-side*.165,palm[1]-.034,palm[2]-.080],.083*scale,.073*scale,color);
  }

  label(id, parent) {
    if (!this.tags.has(id)) {
      const span = document.createElement('span');
      span.className = 'table-name';
      span.setAttribute('aria-hidden', 'true');
      parent.append(span);
      this.tags.set(id,span);
    }
    return this.tags.get(id);
  }

  dispose() {
    this.box.dispose(); this.oval.dispose(); this.paper.dispose();
    this.faces.forEach(texture => this.gl.deleteTexture(texture));
    this.tags.forEach(tag => tag.remove());
  }
}
