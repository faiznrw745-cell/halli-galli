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

export function tableCamera(seat,narrow = false) {
  const behind = narrow ? 1.08 : .92;
  const aim = narrow ? .07 : .10;
  return {
    eye:[seat.x+seat.outX*behind,2.48,seat.z+seat.outZ*behind],
    target:[seat.x*aim,1.30,seat.z*aim],
  };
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
