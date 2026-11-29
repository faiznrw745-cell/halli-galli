import { tableCamera } from './table-layout.js';
import { SLAP_CONTACT_MS } from './action-timing.js';

export const slapContact = SLAP_CONTACT_MS / 1000;

export function seatedLook(seat, impactAge = Infinity) {
  const {eye,target} = tableCamera(seat);
  const dx = target[0]-eye[0], dy = target[1]-eye[1], dz = target[2]-eye[2];
  const distance = Math.hypot(dx,dy,dz);
  const t = impactAge-slapContact;
  const ring = t > 0 && t < .43 ? (1-t/.43)**2 * Math.sin(t*32) : 0;
  const yaw = Math.atan2(dx,dz)+.067*ring;
  const pitch = Math.atan2(dy,Math.hypot(dx,dz))+.036*ring;
  const radius = distance*Math.cos(pitch);
  return {
    eye,
    target:[eye[0]+radius*Math.sin(yaw),eye[1]+distance*Math.sin(pitch),eye[2]+radius*Math.cos(yaw)],
    up:[Math.cos(yaw)*.075*ring,1,-Math.sin(yaw)*.075*ring],
  };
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
