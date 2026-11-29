import { avatars } from './config.js';
import { FirstPerson } from './first-person.js';
import { BELL_Z, TABLE_Y, matchFocalLength, pointInHandFrame, seatPositions } from './table-layout.js';
import { seatedLook } from './match-camera.js';
import { HouseScene, lobbyProps } from './house-scene.js';
import { orbitView } from './lobby-camera.js';
import { CARD_CONTACT_MS, BELL_CONTACT_MS, SLAP_CONTACT_MS } from './action-timing.js';

const identity = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const mix = (a, b, t) => a.map((value, i) => value + t * (b[i] - value));
const unit = v => { const norm = Math.hypot(...v) || 1; return v.map(n => n / norm); };
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const dot = (a, b) => a.reduce((n, value, i) => n + value * b[i], 0);
const between = (a, b) => a.map((x, i) => x - b[i]);

function mul(a, b) {
  const output = new Array(16).fill(0);
  for (let col = 0; col < 4; col++) for (let row = 0; row < 4; row++) {
    for (let i = 0; i < 4; i++) output[4*col+row] += a[4*i+row] * b[4*col+i];
  }
  return output;
}

function trs(t = [0, 0, 0], q = [0, 0, 0, 1], s = [1, 1, 1]) {
  const [x, y, z, w] = q;
  return [
    (1-2*(y*y+z*z))*s[0], 2*(x*y+z*w)*s[0], 2*(x*z-y*w)*s[0], 0,
    2*(x*y-z*w)*s[1], (1-2*(x*x+z*z))*s[1], 2*(y*z+x*w)*s[1], 0,
    2*(x*z+y*w)*s[2], 2*(y*z-x*w)*s[2], (1-2*(x*x+y*y))*s[2], 0,
    ...t, 1,
  ];
}

function xyz(m, v) {
  return [0, 1, 2].map(i => m[i]*v[0] + m[4+i]*v[1] + m[8+i]*v[2] + m[12+i]);
}

function view(eye, target, up = [0,1,0]) {
  const z = unit(between(eye, target));
  const x = unit(cross(up, z));
  const y = cross(z, x);
  return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1];
}

function ortho(halfHeight, aspect) {
  return [1/(halfHeight*aspect), 0, 0, 0, 0, 1/halfHeight, 0, 0, 0, 0, -2/49.9, 0, 0, 0, -50.1/49.9, 1];
}

function perspective(aspect,house = false) {
  const f = house ? Math.min(1.88,2.46*aspect) : matchFocalLength(aspect);
  const near = .09, far = 35;
  return [f/aspect,0,0,0,0,f,0,0,0,0,-(far+near)/(far-near),-1,0,0,-2*far*near/(far-near),0];
}

function project(matrix, point) {
  const v = xyz(matrix, point);
  const w = matrix[3]*point[0] + matrix[7]*point[1] + matrix[11]*point[2] + matrix[15];
  return [(v[0]/w*.5+.5)*100, (.5-v[1]/w*.5)*100,w];
}

function track(elapsed, positions) {
  if (elapsed < 0 || elapsed >= positions.at(-1)[0]) return 0;
  const end = positions.findIndex(([t]) => t > elapsed);
  const [a,x] = positions[end-1], [b,y] = positions[end];
  const progress = (elapsed-a)/(b-a);
  return x + (y-x)*progress*progress*(3-2*progress);
}

function positionTag(element, point, matrix) {
  const [x,y] = project(matrix, point);
  element.style.left = x.toFixed(2) + '%';
  element.style.top = y.toFixed(2) + '%';
}

const component = {
  5120: [Int8Array, 1], 5121: [Uint8Array, 1], 5122: [Int16Array, 2],
  5123: [Uint16Array, 2], 5125: [Uint32Array, 4], 5126: [Float32Array, 4],
};
const width = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const cache = new Map();

async function parse(path) {
  const bundled = globalThis.belBuahAndroid?.models[path];
  let bytes;
  if (bundled) {
    bytes = Uint8Array.from(atob(bundled), char => char.charCodeAt(0)).buffer;
  } else {
    const response = await fetch(path);
    if (!response.ok) throw new Error('Model tidak tersedia.');
    bytes = await response.arrayBuffer();
  }
  const header = new DataView(bytes);
  if (header.getUint32(0, true) !== 0x46546c67) throw new Error('Model bukan GLB.');
  const size = header.getUint32(12, true);
  const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, size)));
  const binary = 28 + size;
  const access = index => {
    const a = doc.accessors[index], v = doc.bufferViews[a.bufferView];
    const [ArrayType, stride] = component[a.componentType];
    const count = width[a.type];
    const start = binary + (v.byteOffset || 0) + (a.byteOffset || 0);
    const step = (v.byteStride || (stride * count)) / stride;
    if (step === count) return new ArrayType(bytes, start, a.count * count);
    const source = new ArrayType(bytes, start, (a.count - 1) * step + count);
    const packed = new ArrayType(a.count * count);
    for (let i = 0; i < a.count; i++) packed.set(source.subarray(i * step, i * step + count), i * count);
    return packed;
  };
  const parents = new Array(doc.nodes.length).fill(-1);
  doc.nodes.forEach((node, i) => node.children?.forEach(child => { parents[child] = i; }));
  const clips = new Map((doc.animations || []).map(animation => {
    const tracks = animation.channels.map(({ sampler, target }) => {
      const { input, output } = animation.samplers[sampler];
      return { times: access(input), values: access(output), length: width[doc.accessors[output].type], ...target };
    });
    return [animation.name, { tracks, duration: Math.max(...tracks.map(t => t.times.at(-1))) }];
  }));
  const skins = (doc.skins || []).map(skin => {
    const values = access(skin.inverseBindMatrices);
    return { joints: skin.joints, inverses: skin.joints.map((_, i) => values.subarray(i*16, i*16+16)) };
  });
  const images = await Promise.all((doc.images || []).map(async ({ bufferView, mimeType }) => {
    const v = doc.bufferViews[bufferView];
    const blob = new Blob([new Uint8Array(bytes, binary + (v.byteOffset || 0), v.byteLength)], { type: mimeType });
    if ('createImageBitmap' in window) return createImageBitmap(blob);
    const image = new Image();
    const url = URL.createObjectURL(blob);
    try { image.src = url; await image.decode(); return image; }
    finally { URL.revokeObjectURL(url); }
  }));
  const asset = { doc, parents, clips, skins, images, access };
  const world = matrices(asset);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  doc.nodes.forEach((node, index) => {
    if (node.mesh === undefined) return;
    for (const primitive of doc.meshes[node.mesh].primitives) {
      const position = doc.accessors[primitive.attributes.POSITION];
      for (let mask = 0; mask < 8; mask++) {
        const p = xyz(world[index], [0, 1, 2].map(i => (mask & (1 << i) ? position.max : position.min)[i]));
        p.forEach((n, i) => { min[i] = Math.min(n, min[i]); max[i] = Math.max(n, max[i]); });
      }
    }
  });
  asset.bounds = { min, max, size: between(max, min) };
  return asset;
}

function sample(track, time) {
  const { times, values, length, path } = track;
  let low = 0, high = times.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (times[middle] > time) high = middle;
    else low = middle;
  }
  const a = Array.from(values.subarray(low*length, (low+1)*length));
  let b = Array.from(values.subarray(high*length, (high+1)*length));
  if (path === 'rotation' && dot(a, b) < 0) b = b.map(v => -v);
  const fraction = low === high ? 0 : Math.min(1, Math.max(0, (time-times[low]) / (times[high]-times[low])));
  const result = mix(a, b, fraction);
  return path === 'rotation' ? unit(result) : result;
}

function matrices(asset, clip, time, seated = false, reach) {
  const overrides = new Map();
  for (const track of clip?.tracks || []) {
    if (!overrides.has(track.node)) overrides.set(track.node, {});
    overrides.get(track.node)[track.path] = sample(track, time);
  }
  const world = [];
  function nodeMatrix(i) {
    if (world[i]) return world[i];
    const node = asset.doc.nodes[i], pose = overrides.get(i) || {};
    let translation = pose.translation || node.translation;
    if (seated && translation && /^Foot\.[LR]$/.test(node.name)) {
      translation = [translation[0],translation[1]+.00185,translation[2]+.0039];
    }
    const local = node.matrix || trs(translation, pose.rotation || node.rotation, pose.scale || node.scale);
    const parent = asset.parents[i];
    let matrix = parent < 0 ? local : mul(nodeMatrix(parent), local);
    if (reach?.bone === node.name) {
      matrix = mul(trs(reach.offset),matrix);
    }
    return world[i] = matrix;
  }
  asset.doc.nodes.forEach((_, i) => nodeMatrix(i));
  return world;
}

function load(name) {
  if (!cache.has(name)) {
    const promise = parse('./assets/' + name + '.glb');
    cache.set(name, promise);
    promise.catch(() => cache.delete(name));
  }
  return cache.get(name);
}

const vertex = [
  '#version 300 es',
  'layout(location=0) in vec3 position; layout(location=1) in vec3 normal;',
  'layout(location=2) in vec2 uv; layout(location=3) in vec4 joints; layout(location=4) in vec4 weights;',
  'uniform mat4 projectionView, place, part; uniform mat4 bones[32]; uniform bool skinning;',
  'out vec3 norm; out vec2 texcoord;',
  'void main() {',
  '  mat4 shape = part;',
  '  if (skinning) shape = weights.x*bones[int(joints.x)] + weights.y*bones[int(joints.y)] + weights.z*bones[int(joints.z)] + weights.w*bones[int(joints.w)];',
  '  gl_Position = projectionView * place * shape * vec4(position, 1.0);',
  '  norm = normalize(mat3(place * shape) * normal); texcoord = uv;',
  '}',
].join('\n');

const fragment = [
  '#version 300 es',
  'precision mediump float; in vec3 norm; in vec2 texcoord; out vec4 pixel;',
  'uniform vec4 base; uniform sampler2D map; uniform bool textured, flatLight;',
  'void main() {',
  '  vec4 color = base;',
  '  if (textured) color *= pow(texture(map, texcoord), vec4(2.2, 2.2, 2.2, 1.0));',
  '  if (color.a < 0.15) discard;',
  '  float key = max(dot(normalize(norm), normalize(vec3(-0.65, 1.0, 0.65))), 0.0);',
  '  float fill = max(dot(normalize(norm), normalize(vec3(1.0, 0.2, -0.4))), 0.0);',
  '  vec3 shade = color.rgb * (flatLight ? 1.0 : (0.65 + 0.48*key + 0.15*fill));',
  '  pixel = vec4(pow(shade, vec3(0.455)), color.a);',
  '}',
].join('\n');

function compile(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  return program;
}

function upload(gl, asset) {
  const { doc, images, access } = asset;
  const buffers = [], vaos = [];
  const textures = images.map(image => {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.generateMipmap(gl.TEXTURE_2D);
    return texture;
  });
  const parts = doc.meshes.map(mesh => mesh.primitives.map(primitive => {
    const vao = gl.createVertexArray();
    vaos.push(vao);
    gl.bindVertexArray(vao);
    for (const [slot, semantic] of ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'].entries()) {
      const index = primitive.attributes[semantic];
      if (index === undefined) continue;
      const a = doc.accessors[index], buffer = gl.createBuffer();
      buffers.push(buffer);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, access(index), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot, width[a.type], a.componentType, Boolean(a.normalized), 0, 0);
    }
    const index = doc.accessors[primitive.indices];
    if (index) {
      const buffer = gl.createBuffer();
      buffers.push(buffer);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, access(primitive.indices), gl.STATIC_DRAW);
    }
    const material = doc.materials?.[primitive.material]?.pbrMetallicRoughness;
    return { vao, index, count: index?.count || doc.accessors[primitive.attributes.POSITION].count,
      color: material?.baseColorFactor || [1, 1, 1, 1],
      texture: textures[doc.textures?.[material?.baseColorTexture?.index]?.source] };
  }));
  gl.bindVertexArray(null);
  return { ...asset, parts, release() {
    buffers.forEach(buffer => gl.deleteBuffer(buffer));
    vaos.forEach(vao => gl.deleteVertexArray(vao));
    textures.forEach(texture => gl.deleteTexture(texture));
  } };
}

const simple = (key, asset, x, z, size, yaw = 0) => ({ key, asset, x, z, size, yaw });
const tableWidth = 1.86;
const furniture = [
  { ...simple('rug', 'rug', 0, 0, 4.55), y: -.055, measure: 0 },
  { ...simple('table', 'table', 0, -.04, tableWidth), measure: 0 },
  { ...simple('table-bell', 'bell', 0, -.04, .29), measure: 0, onTable: true },
  simple('chair-left', 'chair', -1.18, -1.12, .64, .71),
  simple('chair-right', 'chair', 1.05, -1.05, .64, -.75),
  simple('lamp', 'lamp', 1.83, -1.25, 1.75),
  simple('bookshelf', 'bookshelf', -1.97, -1.55, 1.07, .14),
];
const matchProps = [
  { ...simple('pov-bell', 'bell', 0, BELL_Z, .44), y: TABLE_Y+.015, measure: 0 },
  simple('pov-lamp-north', 'lamp', -4.67, -3.62, 2.18),
  simple('pov-lamp-south', 'lamp', 4.86, 3.68, 2.18),
  simple('pov-rack-north', 'bookshelf', 4.32, -4.03, 1.53),
  simple('pov-rack-south', 'bookshelf', -4.38, 4.02, 1.53, Math.PI),
];
const pressTrack = [[0,0],[.30,.93],[BELL_CONTACT_MS/1000,1],[.52,.91],[.86,0]];
const flipTrack = [[0,0],[.12,.78],[CARD_CONTACT_MS/1000,1],[.47,0]];
const popTrack = [[0,0],[.08,1],[.26,0]];
const slapTrack = [[0,0],[.13,.18],[SLAP_CONTACT_MS/1000,1],[.35,.83],[.63,0]];
const reactionTrack = [[0,0],[SLAP_CONTACT_MS/1000,0],[.33,1],[.45,-.29],[.69,0]];

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' });
    this.ready = new Map();
    this.pending = new Set();
    this.poses = new Map();
    this.reactions = new Map();
    this.props = [];
    this.rotation = 0;
    this.mode = 'room';
    this.reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!this.gl) return;
    try {
      const gl = this.gl;
      this.program = compile(gl);
      this.uniform = Object.fromEntries(['projectionView', 'place', 'part', 'bones[0]', 'skinning', 'base', 'map', 'textured', 'flatLight']
        .map(name => [name, gl.getUniformLocation(this.program, name)]));
      gl.enable(gl.DEPTH_TEST);
      gl.clearColor(0, 0, 0, 0);
      this.frame = requestAnimationFrame(time => this.draw(time));
    } catch (error) {
      console.warn('Tampilan 3D tidak tersedia:', error);
      this.gl = null;
    }
  }

  set(mode, actors, match = {}) {
    if (!this.gl) return;
    this.mode = mode;
    let characters;
    if (mode === 'portrait') characters = actors.map(a => simple(a.id, a.avatar, 0, 0, 1.54, 0));
    else if (mode === 'house') {
      this.house ||= new HouseScene(this.gl,this.uniform,{ identity, trs },this.canvas.parentElement.querySelector('.house-labels'));
      this.housePlayers = actors;
      this.houseSelf = match.player;
      this.housePoses = match.poses;
      this.houseCamera = match.camera;
      characters = actors.map(player => ({ ...simple(player.id,player.avatar,0,0,1.44), walker:true }));
    }
    else if (mode === 'match') {
      this.pov ||= new FirstPerson(this.gl,this.uniform,{ identity, trs, mix, mul, unit, cross, between });
      this.seats = seatPositions(actors,match.player);
      this.currentTurn = match.turn;
      characters = this.seats.opponents.map(({player,x,z,yaw}) =>
        ({ ...simple(player.id,player.avatar,x,z,1.44,yaw), y:.42, seated:true }));
    } else {
      const menu = [[-1.31, -.12, .30], [1.30, .10, -.20], [.1, -.95, -.03]];
      characters = actors.slice(0, 3).map((a, i) => simple(a.id, a.avatar, menu[i][0], menu[i][1], 1.24, menu[i][2]));
    }
    const props = mode === 'room' ? furniture : mode === 'match' ? matchProps : mode === 'house' ? lobbyProps : [];
    this.props = [...props,...characters];
    for (const { asset } of this.props) if (!this.ready.has(asset) && !this.pending.has(asset)) {
      this.pending.add(asset);
      load(asset).then(model => {
        if (this.gl && !this.dead) {
          this.ready.set(asset, upload(this.gl, model));
          this.canvas.classList.add('loaded');
        }
      }).catch(error => {
        if (asset === 'bell' && this.mode === 'match') this.canvas.parentElement.classList.add('pov-fallback');
        console.warn(asset, error);
      }).finally(() => this.pending.delete(asset));
    }
  }

  setAngle(delta) { this.rotation += delta; }

  gesture(player, kind = 'press') {
    const action = { start: performance.now(), kind };
    this.poses.set(player, action);
    if (kind === 'press') this.bellPress = action.start;
  }

  slap(player,target) {
    const start=performance.now();
    this.poses.set(player,{start,kind:'slap',target});
    this.reactions.set(target,start);
  }

  draw(now) {
    if (this.dead) return;
    this.frame = requestAnimationFrame(time => this.draw(time));
    if (document.hidden || now - (this.last || 0) < 32) return;
    this.last = now;
    const gl = this.gl, canvas = this.canvas, u = this.uniform;
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.program);
    gl.uniform1i(u.map, 0);
    const aspect = w/h;
    const portrait = this.mode === 'portrait', match = this.mode === 'match', house = this.mode === 'house';
    const narrow = canvas.clientWidth < 550;
    let eye = portrait ? [0, 1.5, 6] : match ? [0, 2.56, narrow ? 3.52 : 3.43] : [3.35, 2.9, 7.8];
    let target = portrait ? [0, .78, 0] : match ? [0, 1.22, .08] : [0, .56, 0];
    let up;
    const half = portrait ? Math.max(.96, .74/aspect) : Math.max(1.88, 2.75/aspect);
    if (match && this.seats?.local) {
      const seat=this.seats.local;
      const impact=this.reduce ? Infinity : (now-(this.reactions.get(seat.player.id)??-Infinity))/1000;
      ({eye,target,up} = seatedLook(seat,impact));
    }
    if (house) {
      const own = this.housePoses.get(this.houseSelf);
      if (own) this.follow = this.follow ? mix(this.follow,[own.x,own.z],this.reduce ? 1 : .40) : [own.x,own.z];
      const [x,z] = this.follow || [0,3.6];
      ({eye,target} = orbitView(x,z,this.houseCamera?.state,narrow));
    }
    const camera = mul(match || house ? perspective(aspect,house) : ortho(half,aspect),view(eye,target,up));
    gl.uniformMatrix4fv(u.projectionView, false, camera);
    if (match) this.pov?.tabletop(this.seats?.local);
    if (house) {
      const own = this.housePoses.get(this.houseSelf);
      this.house?.draw(eye,own ? [own.x,1.12,own.z] : target);
    }
    gl.uniform1i(u.flatLight,false);
    for (const item of this.props) {
      const a = this.ready.get(item.asset);
      if (!a) continue;
      const { min, max, size } = a.bounds;
      const scale = item.size / (size[item.measure ?? 1] || 1);
      const walk = item.walker ? this.housePoses.get(item.key) : null;
      if (item.walker && !walk) continue;
      const rawYaw = (walk?.yaw ?? item.yaw ?? 0) + (portrait ? this.rotation : 0);
      const table = this.ready.get('table');
      if (item.onTable && !table) continue;
      const bellTime = (now-(this.bellPress ?? -Infinity))/1000;
      const dip = item.key === 'pov-bell' ? .055*track(bellTime,[[0,0],[.34,0],[.42,1],[.59,0]]) : 0;
      if (item.lobbyTable && !table) continue;
      const height = item.onTable ? tableWidth * table.bounds.size[1] / table.bounds.size[0]
        : item.lobbyTable ? 2.65 * table.bounds.size[1] / table.bounds.size[0] : (item.y ?? 0) - dip;
      const x = walk?.x ?? item.x;
      const z = walk?.z ?? item.z;
      const action = this.poses.get(item.key);
      const elapsed = action ? (now-action.start)/1000 : Infinity;
      const partner = action?.kind==='slap' ? (house ? this.housePoses.get(action.target) :
        this.seats?.opponents.find(({player})=>player.id===action.target) ||
        (this.seats?.local?.player.id===action.target ? this.seats.local : null)) : null;
      const towards = partner ? Math.atan2(partner.x-x,partner.z-z) : rawYaw;
      const yawDiff = Math.atan2(Math.sin(towards-rawYaw),Math.cos(towards-rawYaw));
      const reactionTime = (now-(this.reactions.get(item.key) ?? -Infinity))/1000;
      const angle = rawYaw+(this.reduce ? 0 : yawDiff*track(elapsed,slapTrack)+.20*track(reactionTime,reactionTrack));
      const bounce = this.reduce ? 0 : .035*Math.max(0,track(reactionTime,reactionTrack));
      const placement = mul(trs([x, height+bounce, z], [0, Math.sin(angle/2), 0, Math.cos(angle/2)], [scale, scale, scale]),
        trs([-(min[0]+max[0])/2, -min[1], -(min[2]+max[2])/2]));
      gl.uniformMatrix4fv(u.place, false, placement);
      const attack = action?.kind === 'jump' ? a.clips.get('Armature|Jump')
        : action?.kind === 'press' ? a.clips.get('Armature|PressBellRight') : null;
      const active = Boolean(attack && elapsed >= 0 && elapsed < attack.duration);
      if (action && !active && elapsed > .91) this.poses.delete(item.key);
      const clip = active ? attack : a.clips.get(walk?.moving ? 'Armature|Walk' : 'Armature|Idle');
      const time = active ? elapsed : this.reduce ? 0
        : (now*(walk?.moving ? .00132 : .001) + item.x*.6 + 20) % (clip?.duration || 1);
      const reach = action?.kind === 'flip' ? {
        bone:'Hand.L', offset:[0,.09,.28].map(value=>value*size[1]*track(elapsed,flipTrack)),
      } : action?.kind === 'slap' && !this.reduce ? {
        bone:'Hand.R', offset:[.23,.12,.32].map(value=>value*size[1]*track(elapsed,slapTrack)),
      } : null;
      const world = matrices(a, clip, time,item.seated,reach);
      const linked = new Map();
      a.doc.nodes.forEach((node, i) => {
        if (node.mesh === undefined) return;
        gl.uniformMatrix4fv(u.part, false, world[i]);
        const skin = a.skins[node.skin];
        gl.uniform1i(u.skinning, Boolean(skin));
        if (skin) {
          if (!linked.has(node.skin)) linked.set(node.skin, skin.joints.flatMap((joint, j) => mul(world[joint], skin.inverses[j])));
          gl.uniformMatrix4fv(u['bones[0]'], false, linked.get(node.skin));
        }
        for (const part of a.parts[node.mesh]) {
          gl.bindVertexArray(part.vao);
          gl.uniform4fv(u.base, part.color);
          gl.uniform1i(u.textured, Boolean(part.texture));
          if (part.texture) gl.bindTexture(gl.TEXTURE_2D, part.texture);
          if (part.index) gl.drawElements(gl.TRIANGLES, part.count, part.index.componentType, 0);
          else gl.drawArrays(gl.TRIANGLES, 0, part.count);
        }
      });
    }
    if (match && this.pov && this.seats) this.drawAtTable(camera,now,narrow);
    if (house && this.house) this.house.tags(this.housePlayers,this.houseSelf,this.housePoses,p => project(camera,p),
      id=>now-(this.reactions.get(id)??-Infinity)<680);
    for (const [id,time] of this.reactions) if (now-time>800) this.reactions.delete(id);
  }

  drawAtTable(camera, now, narrow) {
    const { local, opponents } = this.seats;
    const stage = this.canvas.parentElement;
    const labels = stage.querySelector('.table-labels');
    const bellAsset = this.ready.get('bell');
    const bellTop = TABLE_Y + .015 + (bellAsset ? .44*bellAsset.bounds.size[1]/bellAsset.bounds.size[0] : .242);
    const elapsed = id => (now-(this.poses.get(id)?.start ?? -Infinity))/1000;
    const cardRise = id => this.poses.get(id)?.kind === 'flip' ? track(elapsed(id)-CARD_CONTACT_MS/1000,popTrack) : 0;
    stage.classList.toggle('pov-active',Boolean(bellAsset));
    const ids = new Set(opponents.map(({player}) => player.id));
    for (const [id,element] of this.pov.tags) {
      if (!ids.has(id)) { element.remove(); this.pov.tags.delete(id); }
    }
    this.gl.uniformMatrix4fv(this.uniform.part,false,identity());
    this.gl.uniform1i(this.uniform.skinning,false);
    for (const seat of opponents) {
      const {player,x,z} = seat;
      this.pov.card(player.card,seat,false,cardRise(player.id));
      const label = this.pov.label(player.id,labels);
      const reactionAge = now-(this.reactions.get(player.id)??-Infinity);
      const reacted = reactionAge >= SLAP_CONTACT_MS && reactionAge < 780;
      const text = reacted ? '✦ '+player.name : player.name;
      if (label.textContent !== text) label.textContent = text;
      label.classList.toggle('turn',player.id === this.currentTurn);
      label.classList.toggle('emote',reacted);
      const [left,top,depth] = project(camera,[x,2.00,z]);
      label.hidden = depth <= 0 || left < 4 || left > 96 || top < 19 || top > 72;
      if (!label.hidden) positionTag(label,[x,2.00,z],camera);
    }
    if (!local) return;
    const {player} = local;
    const action = this.poses.get(player.id);
    const kind = action?.kind || 'press';
    const travel = this.reduce && kind==='slap' ? 0 : track(elapsed(player.id),kind==='flip'?flipTrack:kind==='slap'?slapTrack:pressTrack);
    const avatarIndex = avatars.findIndex(a => a.id === player.avatar);
    this.pov.card(player.card,local,true,cardRise(player.id));
    const opponent = opponents.find(({player}) => player.id === action?.target);
    const goal = kind==='flip' ? pointInHandFrame(local,local.cardX,TABLE_Y+.14,local.cardZ) :
      kind==='slap' && opponent ? [Math.sign(pointInHandFrame(local,opponent.x,0,opponent.z)[0])*.64,1.48,1.04] :
      pointInHandFrame(local,local.outX*.21,bellTop,BELL_Z+local.outZ*.21);
    this.pov.frame=trs([local.x-local.outX*1.98,0,local.z-local.outZ*1.98],
      [0,Math.sin((local.yaw+Math.PI)*.5),0,Math.cos((local.yaw+Math.PI)*.5)]);
    this.pov.hand(-1,kind==='flip'?travel:0,kind,avatarIndex,narrow,goal);
    this.pov.hand(1,kind!=='flip'?travel:0,kind,avatarIndex,narrow,goal);
    this.pov.frame=null;
    if (elapsed(player.id) > .91) this.poses.delete(player.id);
  }

  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.frame);
    if (!this.gl) return;
    this.pov?.dispose();
    this.house?.dispose();
    this.ready.forEach(asset => asset.release());
    this.gl.deleteProgram(this.program);
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
