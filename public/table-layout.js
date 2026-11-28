export const TABLE_Y = 1.06;
export const BELL_Z = 0;
export const TABLE_WIDTH = 5.64;
export const TABLE_DEPTH = 3.26;

// Slots are filled across the table before filling the seats beside each other.
export const tableSeats = [
  { x:-1.28, z: 2.18, yaw:Math.PI },
  { x: 1.28, z:-2.18, yaw:0 },
  { x:-1.28, z:-2.18, yaw:0 },
  { x: 1.28, z: 2.18, yaw:Math.PI },
  { x:-3.42, z:0, yaw:Math.PI/2 },
  { x: 3.42, z:0, yaw:-Math.PI/2 },
].map((seat,i) => ({ ...seat, i, short:i>=4,
  outX:-Math.sin(seat.yaw), outZ:-Math.cos(seat.yaw),
  cardX:i>=4 ? seat.x*.66 : seat.x*.89, cardZ:i>=4 ? 0 : seat.z*.56,
}));

export function seatPositions(players, ownId) {
  const occupied = players.map((player,index) => ({
    ...tableSeats[player.seat ?? index], player,
  }));
  return { local:occupied.find(({player}) => player.id === ownId), opponents:occupied.filter(({player}) => player.id !== ownId) };
}

export function tableCamera(seat) {
  const behind = seat.short ? 2.65 : 3.20;
  return {
    // Move toward the middle of the long side to separate overlapping faces.
    eye:[seat.x * (seat.short ? 1 : .42) + seat.outX * behind, 2.78, seat.z + seat.outZ * behind],
    target:[seat.short ? 0 : -.18 * seat.x, 1.54, .02 * seat.z],
  };
}

export function matchFocalLength(aspect) {
  // Keep the same horizontal coverage on narrow displays.
  return Math.min(1.62, 1.04 * aspect);
}

export function pointInHandFrame(seat,x,y,z) {
  const dx = x-seat.x, dz = z-seat.z;
  return [dx*seat.outZ-dz*seat.outX,y,1.98+dx*seat.outX+dz*seat.outZ];
}

export function rankPlayers(players) {
  const ordered = [...players].sort((a,b)=>b.score-a.score);
  let rank = 1;
  return ordered.map((player,index) => {
    if (index && player.score !== ordered[index-1].score) rank = index+1;
    return {player,rank};
  });
}
