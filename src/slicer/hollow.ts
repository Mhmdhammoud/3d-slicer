import ClipperLib from 'clipper-lib';
import { LayerContours, Ring, SliceBounds } from './types';

/**
 * Slice-time model hollowing.
 *
 * For each layer we orient the rings (Clipper even-odd union), offset them
 * inward by the wall thickness, and append the inset loops back onto the layer.
 * The even-odd rasterizer then fills only the band between the outer contour and
 * the inset loop — i.e. a shell of `wallThicknessMM`. The bottom and top layers
 * are left solid so the shell is capped (a closed shell, not an open tube);
 * drain holes are what let the trapped resin escape afterwards.
 *
 * This is the well-known 2D per-layer approximation: walls are measured in the
 * layer plane, so on shallow slopes the true normal thickness is a little less.
 * Good enough for an MVP and matches how lightweight slicers hollow.
 */

const SCALE = 1000; // mm -> integer units (1 µm precision) for Clipper.

function ringToPath(ring: Ring): Array<{ X: number; Y: number }> {
  const path: Array<{ X: number; Y: number }> = [];
  for (let i = 0; i < ring.length; i += 2) {
    path.push({
      X: Math.round(ring[i] * SCALE),
      Y: Math.round(ring[i + 1] * SCALE),
    });
  }
  return path;
}

function pathToRing(path: Array<{ X: number; Y: number }>): Ring {
  const ring: number[] = [];
  for (const p of path) ring.push(p.X / SCALE, p.Y / SCALE);
  return ring;
}

/** Hollow a single layer's rings. Returns shell rings (outer + inset). */
export function hollowLayerRings(rings: Ring[], wallThicknessMM: number): Ring[] {
  if (rings.length === 0 || wallThicknessMM <= 0) return rings;

  const subject = rings.map(ringToPath);

  // 1) Orient + clean via an even-odd union so outers are CCW and holes CW.
  const clipper = new ClipperLib.Clipper();
  clipper.AddPaths(subject, ClipperLib.PolyType.ptSubject, true);
  const oriented: Array<Array<{ X: number; Y: number }>> = [];
  clipper.Execute(
    ClipperLib.ClipType.ctUnion,
    oriented,
    ClipperLib.PolyFillType.pftEvenOdd,
    ClipperLib.PolyFillType.pftEvenOdd
  );
  if (oriented.length === 0) return rings;

  // 2) Offset inward by the wall thickness.
  const co = new ClipperLib.ClipperOffset(2, 0.25 * SCALE);
  co.AddPaths(
    oriented,
    ClipperLib.JoinType.jtMiter,
    ClipperLib.EndType.etClosedPolygon
  );
  const inset: Array<Array<{ X: number; Y: number }>> = [];
  co.Execute(inset, -wallThicknessMM * SCALE);

  // Feature thinner than the wall → no cavity, keep it solid.
  if (inset.length === 0) return oriented.map(pathToRing);

  // 3) Shell = outer loops + inset loops; even-odd hollows out the interior.
  return [...oriented.map(pathToRing), ...inset.map(pathToRing)];
}

/**
 * Hollow a full stack of layers, keeping `cap` layers solid at the very bottom
 * and top so the shell is closed.
 */
export function hollowLayers(
  layers: LayerContours[],
  wallThicknessMM: number,
  layerHeightMM: number
): LayerContours[] {
  if (wallThicknessMM <= 0 || layers.length === 0) return layers;

  const cap = Math.max(1, Math.ceil(wallThicknessMM / layerHeightMM));
  const last = layers.length - 1;

  return layers.map((layer, i) => {
    if (i < cap || i > last - cap) return layer; // solid caps
    return { ...layer, rings: hollowLayerRings(layer.rings, wallThicknessMM) };
  });
}

/** Number of solid cap layers used by hollowing for a given wall/layer height. */
export function capLayerCount(
  wallThicknessMM: number,
  layerHeightMM: number
): number {
  return Math.max(1, Math.ceil(wallThicknessMM / layerHeightMM));
}

function circlePath(
  cx: number,
  cz: number,
  r: number,
  seg = 28
): Array<{ X: number; Y: number }> {
  const path: Array<{ X: number; Y: number }> = [];
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    path.push({
      X: Math.round((cx + r * Math.cos(a)) * SCALE),
      Y: Math.round((cz + r * Math.sin(a)) * SCALE),
    });
  }
  return path;
}

/** Subtract axis-aligned rectangles from a layer's rings (for horizontal bores,
 *  which meet a layer plane in a rectangular slot). Rects are [x0,z0,x1,z1] mm. */
function subtractRects(
  rings: Ring[],
  rects: Array<[number, number, number, number]>
): Ring[] {
  if (rings.length === 0 || rects.length === 0) return rings;
  const clipper = new ClipperLib.Clipper();
  clipper.AddPaths(rings.map(ringToPath), ClipperLib.PolyType.ptSubject, true);
  clipper.AddPaths(
    rects.map(([x0, z0, x1, z1]) => [
      { X: Math.round(x0 * SCALE), Y: Math.round(z0 * SCALE) },
      { X: Math.round(x1 * SCALE), Y: Math.round(z0 * SCALE) },
      { X: Math.round(x1 * SCALE), Y: Math.round(z1 * SCALE) },
      { X: Math.round(x0 * SCALE), Y: Math.round(z1 * SCALE) },
    ]),
    ClipperLib.PolyType.ptClip,
    true
  );
  const solution: Array<Array<{ X: number; Y: number }>> = [];
  clipper.Execute(
    ClipperLib.ClipType.ctDifference,
    solution,
    ClipperLib.PolyFillType.pftEvenOdd,
    ClipperLib.PolyFillType.pftNonZero
  );
  return solution.map(pathToRing);
}

/** Subtract a set of circular holes from a layer's rings (Clipper difference). */
function subtractCircles(
  rings: Ring[],
  holes: Array<[number, number]>,
  radiusMM: number
): Ring[] {
  if (rings.length === 0 || holes.length === 0) return rings;
  const clipper = new ClipperLib.Clipper();
  clipper.AddPaths(rings.map(ringToPath), ClipperLib.PolyType.ptSubject, true);
  clipper.AddPaths(
    holes.map(([x, z]) => circlePath(x, z, radiusMM)),
    ClipperLib.PolyType.ptClip,
    true
  );
  const solution: Array<Array<{ X: number; Y: number }>> = [];
  clipper.Execute(
    ClipperLib.ClipType.ctDifference,
    solution,
    ClipperLib.PolyFillType.pftEvenOdd,
    ClipperLib.PolyFillType.pftNonZero
  );
  return solution.map(pathToRing);
}

/**
 * Punch vertical drain/vent holes through the bottom cap of a hollowed model so
 * trapped resin and air can escape the cavity. Holes are subtracted only from
 * the bottom cap layers (they open the floor of the shell up into the cavity).
 */
export function applyDrainHoles(
  layers: LayerContours[],
  opts: {
    diameterMM: number;
    count: number;
    bounds: SliceBounds;
    capLayers: number;
    /** Explicit user-placed holes: [x, y, z, nx, ny, nz]. */
    positions?: Array<[number, number, number, number, number, number]>;
  }
): LayerContours[] {
  const { diameterMM, count, bounds, capLayers, positions } = opts;
  if (diameterMM <= 0 || layers.length === 0) return layers;

  const r = diameterMM / 2;

  // User-placed drain holes bore perpendicular to the clicked face (along the
  // dominant axis of the surface normal):
  //  • normal mostly ±Y → vertical round bore at (x,z) through every layer;
  //  • normal mostly ±X → horizontal bore along X (a slot in each affected layer);
  //  • normal mostly ±Z → horizontal bore along Z.
  // On a hollow model the bore opens the shell into the cavity.
  if (positions && positions.length > 0) {
    const padX = (bounds.maxX - bounds.minX) * 0.1 + r + 5;
    const padZ = (bounds.maxZ - bounds.minZ) * 0.1 + r + 5;
    return layers.map((layer) => {
      const circles: Array<[number, number]> = [];
      const rects: Array<[number, number, number, number]> = [];
      for (const [x, y, z, nx, ny, nz] of positions) {
        const ax = Math.abs(nx);
        const ay = Math.abs(ny);
        const az = Math.abs(nz);
        if (ay >= ax && ay >= az) {
          circles.push([x, z]); // vertical bore
        } else {
          const dy = layer.z - y;
          if (Math.abs(dy) > r) continue;
          const h = Math.sqrt(Math.max(0, r * r - dy * dy));
          if (ax >= az) {
            rects.push([bounds.minX - padX, z - h, bounds.maxX + padX, z + h]);
          } else {
            rects.push([x - h, bounds.minZ - padZ, x + h, bounds.maxZ + padZ]);
          }
        }
      }
      let rings = layer.rings;
      if (circles.length) rings = subtractCircles(rings, circles, r);
      if (rects.length) rings = subtractRects(rings, rects);
      return { ...layer, rings };
    });
  }

  if (count <= 0) return layers;

  // Auto-placed: centered (spread in a ring for count > 1), through bottom cap.
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cz = (bounds.minZ + bounds.maxZ) / 2;
  const holes: Array<[number, number]> = [];
  if (count === 1) {
    holes.push([cx, cz]);
  } else {
    const spread =
      Math.min(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) * 0.25;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      holes.push([cx + spread * Math.cos(a), cz + spread * Math.sin(a)]);
    }
  }

  return layers.map((layer, i) => {
    if (i >= capLayers) return layer; // only the solid bottom cap
    return { ...layer, rings: subtractCircles(layer.rings, holes, r) };
  });
}
