export const HOUSE_BOUNDS = { left: -7.25, right: 7.25, back: -6.1, front: 6.1 };
export const WALK_SPEED = 3.5;
export const WALK_RADIUS = .29;
export const SPAWNS = [[0,3.6],[1.65,4.3],[-1.65,4.55],[2.95,3.8],[-.44,5.05],[3.46,5.20]];

export const houseWalls = [
  { x:-6.10, z:-.58, w:2.30, d:.27 },
  { x: .04, z:-.58, w:5.14, d:.27 },
  { x: 5.86, z:-.58, w:2.78, d:.27 },
  { x: .22, z:-3.33, w:.27, d:5.23 },
];

export const houseFurniture = [
  { id:'game-table', model:'table', x:-3.65, z:-3.35, w:2.65, d:1.49, size:2.65, axis:0 },
  { id:'game-chair', model:'chair', x:-3.65, z:-4.61, w:.62, d:.65, size:.99 },
  { id:'game-rack', model:'bookshelf', x:-6.36, z:-4.49, w:1.32, d:.58, size:1.38 },
  { id:'kitchen-table', model:'table', x:4.30, z:-3.77, w:2.32, d:1.34, size:2.32, axis:0 },
  { id:'kitchen-chair', model:'chair', x:4.30, z:-2.68, w:.60, d:.60, size:.98, yaw:Math.PI },
  { id:'kitchen-counter', x:3.70, z:-5.67, w:4.70, d:.76 },
  { id:'living-sofa', x:-5.90, z:3.60, w:1.18, d:3.38 },
  { id:'living-table', model:'table', x:-3.63, z:2.79, w:1.65, d:1.00, size:1.65, axis:0 },
  { id:'living-rack', model:'bookshelf', x:6.30, z:2.16, w:1.40, d:.64, size:1.45, yaw:-.12 },
  { id:'living-lamp', model:'lamp', x:-6.56, z:1.13, w:.60, d:.60, size:2.18 },
  { id:'entry-plant', x:5.72, z:4.91, w:.61, d:.61 },
  { id:'game-plant', x:-6.40, z:-1.40, w:.58, d:.58 },
];

const occupied = [...houseWalls,...houseFurniture];
const clamp = (n,min,max) => Math.max(min,Math.min(max,n));

export function spawnWalk(players) {
  const slot = SPAWNS.find(([x,z]) => players.every(p => !p.walk || Math.hypot(p.walk.x-x,p.walk.z-z) >= .85));
  const [x,z] = slot || SPAWNS[0];
  return {x,z,yaw:Math.PI,moving:false};
}

export function walkAxes(x,z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  x = clamp(x,-1,1);
  z = clamp(z,-1,1);
  const length = Math.hypot(x,z);
  if (length < .075) return {x:0,z:0};
  const scale = Math.max(1,length);
  return {x:x/scale,z:z/scale};
}

export function canStand(x,z) {
  const {left,right,back,front} = HOUSE_BOUNDS;
  if (x < left+WALK_RADIUS || x > right-WALK_RADIUS || z < back+WALK_RADIUS || z > front-WALK_RADIUS) return false;
  return occupied.every(o => {
    const dx = Math.max(0,Math.abs(x-o.x)-o.w/2);
    const dz = Math.max(0,Math.abs(z-o.z)-o.d/2);
    return dx*dx+dz*dz >= WALK_RADIUS*WALK_RADIUS;
  });
}

export function stepWalk(pose, axes, seconds) {
  const dt = Math.min(.075,Math.max(0,seconds));
  const dx = axes.x*WALK_SPEED*dt, dz = axes.z*WALK_SPEED*dt;
  let {x,z,yaw} = pose;
  if (dx || dz) {
    yaw = Math.atan2(dx,dz);
    if (canStand(x+dx,z)) x += dx;
    if (canStand(x,z+dz)) z += dz;
  }
  return { x,z,yaw,moving:Math.hypot(x-pose.x,z-pose.z) > .00001 };
}

export function houseZone(x,z) {
  if (z > -.58) return 'Ruang santai';
  return x < .22 ? 'Ruang permainan' : 'Dapur';
}
