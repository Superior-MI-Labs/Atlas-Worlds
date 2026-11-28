// Atlas views start at the object's front and advance in positive camera yaw.
// Degrees in world XY: +X is front, +Y is positive rotation.
export function viewIndex(cameraYaw:number,objectYaw:number,count:number){if(![4,6,8].includes(count))return 0;return Math.round(((cameraYaw-objectYaw)%360+360)%360/(360/count))%count;}
