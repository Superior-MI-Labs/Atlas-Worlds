export type CameraProjection="editor"|"isometric"|"dimetric";
export const ISO=Math.atan(1/Math.sqrt(2));
export function projectionPitch(mode:Exclude<CameraProjection,"editor">){return mode==="isometric"?ISO:Math.PI/6;}
export function snapGameYaw(yaw:number){return -Math.PI/4+Math.round((yaw+Math.PI/4)/(Math.PI/2))*Math.PI/2;}
