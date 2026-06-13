import * as THREE from 'three';
import { LayerContours, Ring, SliceBounds } from './types';

/**
 * Mesh -> per-layer cross-section contours.
 *
 * We slice along +Y (build height). Each layer is sampled at its mid-height
 * (i + 0.5) * layerHeight, which keeps axis-aligned faces (e.g. a cube's flat
 * top/bottom) off the slicing planes and avoids most degenerate intersections.
 *
 * The pipeline is a single pass over triangles: each triangle contributes one
 * line segment to every layer plane it crosses. Segments are then stitched into
 * closed polygon rings per layer. Ring winding is NOT relied upon — the
 * rasterizer fills with the even-odd rule, so holes resolve automatically.
 */

/** Flat triangle soup: 9 floats per triangle (x,y,z * 3), in scene mm space. */
export interface TriangleSoup {
  positions: Float32Array;
  triangleCount: number;
}

/**
 * Extract a world-space triangle soup from a BufferGeometry. Applies `matrix`
 * (object world transform) so the soup is in scene/printer coordinates.
 */
export function extractTriangles(
  geometry: THREE.BufferGeometry,
  matrix?: THREE.Matrix4
): TriangleSoup {
  const pos = geometry.getAttribute('position') as
    | THREE.BufferAttribute
    | undefined;
  if (!pos) {
    return { positions: new Float32Array(0), triangleCount: 0 };
  }

  const index = geometry.getIndex();
  const triangleCount = index ? index.count / 3 : pos.count / 3;
  const out = new Float32Array(triangleCount * 9);

  const m = matrix ?? new THREE.Matrix4();
  const v = new THREE.Vector3();

  const writeVertex = (vertIndex: number, outOffset: number) => {
    v.set(pos.getX(vertIndex), pos.getY(vertIndex), pos.getZ(vertIndex));
    v.applyMatrix4(m);
    out[outOffset] = v.x;
    out[outOffset + 1] = v.y;
    out[outOffset + 2] = v.z;
  };

  for (let t = 0; t < triangleCount; t++) {
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
    const o = t * 9;
    writeVertex(i0, o);
    writeVertex(i1, o + 3);
    writeVertex(i2, o + 6);
  }

  return { positions: out, triangleCount };
}

/** Merge several triangle soups (e.g. model + supports) into one. */
export function mergeSoups(soups: TriangleSoup[]): TriangleSoup {
  const total = soups.reduce((n, s) => n + s.triangleCount, 0);
  const out = new Float32Array(total * 9);
  let offset = 0;
  for (const s of soups) {
    out.set(s.positions.subarray(0, s.triangleCount * 9), offset);
    offset += s.triangleCount * 9;
  }
  return { positions: out, triangleCount: total };
}

export function computeBounds(soup: TriangleSoup): SliceBounds {
  const p = soup.positions;
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity,
    maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;
  for (let i = 0; i < soup.triangleCount * 9; i += 3) {
    const x = p[i],
      y = p[i + 1],
      z = p[i + 2];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  return { minX, minY, minZ, maxX, maxY, maxZ };
}

interface RawSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
}

/**
 * Intersect a single triangle with the horizontal plane y = planeY.
 * Returns a [x0,z0,x1,z1] segment, or null if the triangle doesn't cross it.
 */
function trianglePlaneSegment(
  p: Float32Array,
  o: number,
  planeY: number
): RawSegment | null {
  // Vertex coords
  const x0 = p[o],
    y0 = p[o + 1],
    z0 = p[o + 2];
  const x1 = p[o + 3],
    y1 = p[o + 4],
    z1 = p[o + 5];
  const x2 = p[o + 6],
    y2 = p[o + 7],
    z2 = p[o + 8];

  const d0 = y0 - planeY;
  const d1 = y1 - planeY;
  const d2 = y2 - planeY;

  const pts: number[] = []; // collected crossing points as x,z pairs

  // For each edge, add a crossing point where the signed distance changes sign.
  // Using (da < 0) XOR (db < 0) with interpolation; a vertex exactly on the
  // plane (d == 0) is rare due to mid-layer sampling + epsilon nudge upstream.
  const addEdge = (
    da: number,
    ax: number,
    az: number,
    db: number,
    bx: number,
    bz: number
  ) => {
    const aNeg = da < 0;
    const bNeg = db < 0;
    if (aNeg === bNeg) return; // both on same side, no crossing
    const t = da / (da - db);
    pts.push(ax + (bx - ax) * t, az + (bz - az) * t);
  };

  addEdge(d0, x0, z0, d1, x1, z1);
  addEdge(d1, x1, z1, d2, x2, z2);
  addEdge(d2, x2, z2, d0, x0, z0);

  if (pts.length < 4) return null; // need 2 points for a segment
  return { ax: pts[0], az: pts[1], bx: pts[2], bz: pts[3] };
}

/**
 * Slice a triangle soup into closed contour rings per layer.
 */
export function sliceToContours(
  soup: TriangleSoup,
  bounds: SliceBounds,
  layerHeightMM: number,
  onProgress?: (current: number, total: number) => void
): LayerContours[] {
  const { minY, maxY } = bounds;
  const height = maxY - minY;
  if (height <= 0 || layerHeightMM <= 0) return [];

  const layerCount = Math.max(1, Math.ceil(height / layerHeightMM));
  // Per-layer segment accumulators.
  const layerSegments: RawSegment[][] = Array.from(
    { length: layerCount },
    () => []
  );

  const p = soup.positions;
  // Tiny nudge so planes never land exactly on a shared vertex height.
  const eps = layerHeightMM * 1e-4;

  // Single pass over triangles: assign each to the layers it spans.
  for (let t = 0; t < soup.triangleCount; t++) {
    const o = t * 9;
    const y0 = p[o + 1],
      y1 = p[o + 4],
      y2 = p[o + 7];
    const tymin = Math.min(y0, y1, y2);
    const tymax = Math.max(y0, y1, y2);

    // Layer i samples at planeY = minY + (i + 0.5) * lh. Solve for the range of
    // i where planeY lies within [tymin, tymax].
    const lo = (tymin - minY) / layerHeightMM - 0.5;
    const hi = (tymax - minY) / layerHeightMM - 0.5;
    let first = Math.ceil(lo);
    let last = Math.floor(hi);
    if (first < 0) first = 0;
    if (last > layerCount - 1) last = layerCount - 1;

    for (let i = first; i <= last; i++) {
      const planeY = minY + (i + 0.5) * layerHeightMM + eps;
      const seg = trianglePlaneSegment(p, o, planeY);
      if (seg) layerSegments[i].push(seg);
    }
  }

  const result: LayerContours[] = [];
  for (let i = 0; i < layerCount; i++) {
    const planeY = minY + (i + 0.5) * layerHeightMM;
    const rings = stitchSegments(layerSegments[i], layerHeightMM);
    result.push({ index: i, z: planeY, rings });
    if (onProgress) onProgress(i + 1, layerCount);
  }

  return result;
}

/**
 * Stitch unordered line segments into closed polygon rings.
 *
 * Points are quantized to a small grid (1µm) so coincident endpoints from
 * adjacent triangles share a node. We then greedily walk the adjacency graph,
 * consuming each edge once, emitting a ring whenever we return to the start.
 */
function stitchSegments(segments: RawSegment[], layerHeightMM: number): Ring[] {
  if (segments.length === 0) return [];

  const quantum = 1e-3; // 1 micron
  const keyOf = (x: number, z: number) =>
    `${Math.round(x / quantum)},${Math.round(z / quantum)}`;

  const coords = new Map<string, [number, number]>();
  const adjacency = new Map<string, string[]>();
  // canonical edge id -> not yet used
  const edges: Array<[string, string]> = [];

  const addNode = (key: string, x: number, z: number) => {
    if (!coords.has(key)) coords.set(key, [x, z]);
    if (!adjacency.has(key)) adjacency.set(key, []);
  };

  for (const s of segments) {
    const ka = keyOf(s.ax, s.az);
    const kb = keyOf(s.bx, s.bz);
    if (ka === kb) continue; // degenerate / zero-length
    addNode(ka, s.ax, s.az);
    addNode(kb, s.bx, s.bz);
    adjacency.get(ka)!.push(kb);
    adjacency.get(kb)!.push(ka);
    edges.push([ka, kb]);
  }

  const usedEdge = new Set<string>();
  const edgeId = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

  const takeEdge = (from: string): string | null => {
    const neighbors = adjacency.get(from);
    if (!neighbors) return null;
    for (const n of neighbors) {
      const id = edgeId(from, n);
      if (!usedEdge.has(id)) {
        usedEdge.add(id);
        return n;
      }
    }
    return null;
  };

  const rings: Ring[] = [];

  for (const [startA, startB] of edges) {
    const id = edgeId(startA, startB);
    if (usedEdge.has(id)) continue;
    usedEdge.add(id);

    const ring: Ring = [];
    const start = startA;
    let cur = startB;
    const [sx, sz] = coords.get(start)!;
    ring.push(sx, sz);

    let guard = 0;
    const maxSteps = edges.length * 2 + 8;
    while (cur !== start && guard++ < maxSteps) {
      const [cx, cz] = coords.get(cur)!;
      ring.push(cx, cz);
      const next = takeEdge(cur);
      if (next === null) break; // open chain (non-watertight slice)
      cur = next;
    }

    // Keep only closed, non-trivial rings.
    if (cur === start && ring.length >= 6) {
      // Drop near-zero-area slivers.
      if (Math.abs(ringArea(ring)) > layerHeightMM * layerHeightMM * 0.01) {
        rings.push(ring);
      }
    }
  }

  return rings;
}

/** Signed area of a flat [x0,z0,x1,z1,...] ring (shoelace). */
export function ringArea(ring: Ring): number {
  let area = 0;
  const n = ring.length / 2;
  for (let i = 0; i < n; i++) {
    const x0 = ring[i * 2];
    const z0 = ring[i * 2 + 1];
    const j = (i + 1) % n;
    const x1 = ring[j * 2];
    const z1 = ring[j * 2 + 1];
    area += x0 * z1 - x1 * z0;
  }
  return area / 2;
}
