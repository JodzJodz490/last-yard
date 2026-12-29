// Pure rules, shared by the game and test.mjs.
export const HALF = 40;
export const WALLS = [[-10,-8,4,4],[10,-8,4,4],[-10,9,4,4],[10,9,4,4],[0,0,8,2],[-18,0,2,8],[18,0,2,8],
  [-28,-24,6,6],[28,-24,6,6],[-28,22,6,6],[28,22,6,6],[0,-28,12,2],[0,26,12,2],[-30,0,8,2],[30,0,8,2]]; // x,z,w,d

export function collide(p, r = 0.5) {
  p.x = Math.max(-HALF + r, Math.min(HALF - r, p.x));
  p.z = Math.max(-HALF + r, Math.min(HALF - r, p.z));
  for (const [x, z, w, d] of WALLS) {
    const dx = p.x - x, dz = p.z - z, ox = w / 2 + r - Math.abs(dx), oz = d / 2 + r - Math.abs(dz);
    if (ox > 0 && oz > 0) ox < oz ? (p.x += Math.sign(dx || 1) * ox) : (p.z += Math.sign(dz || 1) * oz);
  }
  return p;
}
// shortcut: samples the line every 0.4 units, use a ray/box test if thin walls are added
export function canSee(a, b) {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.4);
  for (let i = 1; i < n; i++) {
    const px = a.x + (b.x - a.x) * i / n, pz = a.z + (b.z - a.z) * i / n;
    if (WALLS.some(([x, z, w, d]) => Math.abs(px - x) < w / 2 && Math.abs(pz - z) < d / 2)) return false;
  }
  return true;
}
export const waveSize = (wave, players) => 3 + wave * 2 + (players - 1) * 2;
