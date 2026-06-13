import * as THREE from 'three';

/**
 * Returns a clone of `geometry` with a per-vertex `color` attribute that paints
 * downward-facing overhang surfaces red (severity-scaled) and everything else
 * white. Face normals are evaluated in world space using `rotation` so the
 * heat-map stays correct as the model is tilted.
 *
 * Used for the overhang/island detection view — red regions are the surfaces
 * that face downward beyond the angle threshold and therefore need support.
 */
export function buildOverhangColors(
  geometry: THREE.BufferGeometry,
  rotation: THREE.Euler,
  angleDeg: number
): THREE.BufferGeometry {
  // Flat per-face colouring needs unique vertices per face.
  const geo = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const count = pos.count;
  const colors = new Float32Array(count * 3);

  const normalMatrix = new THREE.Matrix3().getNormalMatrix(
    new THREE.Matrix4().makeRotationFromEuler(rotation)
  );

  // Faces whose world normal points further down than this need support.
  // threshold = cos(angle-from-straight-down). A flat floor (normal -Y) is the
  // worst; a 90° wall (normal horizontal) is fine.
  const cosThresh = Math.cos(THREE.MathUtils.degToRad(180 - angleDeg));

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (let i = 0; i < count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    n.crossVectors(ab, ac).normalize().applyMatrix3(normalMatrix).normalize();

    // n.y = -1 → straight down (worst). Map (-1 .. -cosThresh) → severity 1..0.
    let r = 1,
      g = 1,
      bl = 1;
    if (n.y < -0.001 && -n.y >= -cosThresh) {
      // amount this face faces down beyond the threshold
      const downFactor = THREE.MathUtils.clamp(-n.y, 0, 1);
      const sev = THREE.MathUtils.clamp(
        (downFactor - Math.max(0, -cosThresh)) / (1 - Math.max(0, -cosThresh)),
        0,
        1
      );
      // white → amber → red as severity rises
      r = 1;
      g = 1 - sev * 0.85;
      bl = 1 - sev;
    }
    for (let v = 0; v < 3; v++) {
      colors[(i + v) * 3] = r;
      colors[(i + v) * 3 + 1] = g;
      colors[(i + v) * 3 + 2] = bl;
    }
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}
