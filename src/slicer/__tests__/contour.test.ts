/**
 * Standalone correctness checks for the cross-sectioning core.
 * Run: node --experimental-strip-types src/slicer/__tests__/contour.test.ts
 *
 * Builds known meshes as triangle soups (no THREE needed) and asserts the
 * sliced contours have the expected ring counts and areas.
 */
import { sliceToContours, computeBounds, ringArea } from '../contour.ts';
import type { TriangleSoup } from '../contour.ts';

let failures = 0;
function check(name: string, cond: boolean, detail = '') {
  if (cond) {
    console.log(`  ✓ ${name}`);
  } else {
    failures++;
    console.log(`  ✗ ${name} ${detail}`);
  }
}
function approx(a: number, b: number, tol: number) {
  return Math.abs(a - b) <= tol;
}

/** Build a triangle soup from a list of triangles (each = 9 numbers). */
function soup(tris: number[][]): TriangleSoup {
  const positions = new Float32Array(tris.length * 9);
  tris.forEach((t, i) => positions.set(t, i * 9));
  return { positions, triangleCount: tris.length };
}

/** Axis-aligned box from (0,0,0) to (sx,sy,sz) as 12 triangles. */
function box(sx: number, sy: number, sz: number): TriangleSoup {
  const v = [
    [0, 0, 0],
    [sx, 0, 0],
    [sx, sy, 0],
    [0, sy, 0],
    [0, 0, sz],
    [sx, 0, sz],
    [sx, sy, sz],
    [0, sy, sz],
  ];
  const q = (a: number, b: number, c: number, d: number) => [
    ...v[a], ...v[b], ...v[c],
    ...v[a], ...v[c], ...v[d],
  ];
  const tris: number[][] = [
    q(0, 1, 2, 3), // front z=0
    q(5, 4, 7, 6), // back z=sz
    q(4, 0, 3, 7), // left x=0
    q(1, 5, 6, 2), // right x=sx
    q(3, 2, 6, 7), // top y=sy
    q(4, 5, 1, 0), // bottom y=0
  ];
  // each q returns 18 numbers (2 tris); split
  const split: number[][] = [];
  for (const face of tris) {
    split.push(face.slice(0, 9), face.slice(9, 18));
  }
  return soup(split);
}

// ---- Test 1: cube cross-section is a square of the right area ----
console.log('cube 10x20x10, layerHeight 0.5');
{
  const s = box(10, 20, 10);
  const b = computeBounds(s);
  check('bounds Y', approx(b.maxY - b.minY, 20, 1e-3), `got ${b.maxY - b.minY}`);
  const layers = sliceToContours(s, b, 0.5);
  check('layer count ~40', layers.length === 40, `got ${layers.length}`);
  const mid = layers[Math.floor(layers.length / 2)];
  check('mid layer has 1 ring', mid.rings.length === 1, `got ${mid.rings.length}`);
  const area = Math.abs(ringArea(mid.rings[0]));
  check('mid ring area ~100', approx(area, 100, 2), `got ${area.toFixed(2)}`);
}

// ---- Test 2: box with a square hole (tube) -> 2 rings per layer ----
console.log('hollow square tube (outer 20, inner 10)');
{
  const outer = box(20, 10, 20);
  // inner box translated to center, walls are part of mesh; for a real hole we
  // need the inner surface with flipped normals, but for even-odd raster the
  // sign of crossings is irrelevant: 2 nested rings is what we assert.
  const innerRaw = box(10, 10, 10);
  // translate inner to (5, 0, 5)
  const ip = innerRaw.positions.slice();
  for (let i = 0; i < ip.length; i += 3) {
    ip[i] += 5;
    ip[i + 2] += 5;
  }
  const inner: TriangleSoup = { positions: ip, triangleCount: innerRaw.triangleCount };
  const merged: TriangleSoup = {
    positions: Float32Array.from([...outer.positions, ...inner.positions]),
    triangleCount: outer.triangleCount + inner.triangleCount,
  };
  const b = computeBounds(merged);
  const layers = sliceToContours(merged, b, 0.5);
  const mid = layers[Math.floor(layers.length / 2)];
  check('mid layer has 2 rings', mid.rings.length === 2, `got ${mid.rings.length}`);
  const areas = mid.rings.map((r) => Math.abs(ringArea(r))).sort((a, c) => c - a);
  check('outer area ~400', approx(areas[0], 400, 4), `got ${areas[0]?.toFixed(2)}`);
  check('inner area ~100', approx(areas[1], 100, 4), `got ${areas[1]?.toFixed(2)}`);
}

// ---- Test 3: tilted triangle prism still closes ----
console.log('degenerate / coverage: thin box');
{
  const s = box(5, 5, 5);
  const b = computeBounds(s);
  const layers = sliceToContours(s, b, 0.1);
  check('all layers closed (1 ring)', layers.every((l) => l.rings.length === 1),
    `bad layers: ${layers.filter((l) => l.rings.length !== 1).length}`);
}

console.log('');
if (failures === 0) {
  console.log('ALL PASSED');
} else {
  console.log(`${failures} FAILURE(S)`);
  process.exit(1);
}
