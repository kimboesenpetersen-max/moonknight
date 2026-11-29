// Delt kamera: rammer alle aktive riddere ind og zoomer ud, når de spreder sig.
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface CameraTarget {
  pos: Vec3;
  look: Vec3;
}

export function frameTargets(points: readonly { x: number; z: number }[], height: number, distance: number, aspect: number): CameraTarget {
  if (points.length === 0) {
    return { pos: { x: 0, y: height, z: distance }, look: { x: 0, y: 1, z: 0 } };
  }
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
  }
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  // Smalle skærme skal zoome mere ud for samme bredde.
  const spreadX = (maxX - minX) / Math.max(0.6, Math.min(aspect, 2.4));
  const spreadZ = maxZ - minZ;
  const spread = Math.max(spreadX * 1.25, spreadZ);
  const zoom = 1 + Math.max(0, spread - 2) * 0.13;
  return {
    pos: { x: cx, y: height * zoom, z: cz + distance * zoom },
    look: { x: cx, y: 1, z: cz - 0.5 },
  };
}
