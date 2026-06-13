import { LayerContours, LayerMask, Ring } from './types';

/**
 * Maps XZ mm coordinates (scene space) to the printer's pixel grid.
 * Pixel (0,0) is the top-left of the LCD. `originXMM`/`originZMM` are the mm
 * coordinates that fall on pixel 0 along each axis.
 */
export interface RasterTransform {
  width: number;
  height: number;
  originXMM: number;
  originZMM: number;
  mmPerPxX: number;
  mmPerPxY: number;
  mirrorX?: boolean;
}

/**
 * Build a transform that centers the build plate on the scene origin, at the
 * given pixel resolution and mm-per-pixel. Used both for native export
 * (full resolution) and for a downscaled preview.
 */
export function makeCenteredTransform(
  width: number,
  height: number,
  bedWidthMM: number,
  bedDepthMM: number,
  mirrorX = false
): RasterTransform {
  return {
    width,
    height,
    originXMM: -bedWidthMM / 2,
    originZMM: -bedDepthMM / 2,
    mmPerPxX: bedWidthMM / width,
    mmPerPxY: bedDepthMM / height,
    mirrorX,
  };
}

interface PxEdge {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  ymin: number;
  ymax: number;
}

/** Convert a ring's mm vertices to pixel-space edges. */
function ringToEdges(ring: Ring, t: RasterTransform, edges: PxEdge[]): void {
  const n = ring.length / 2;
  let px0 = 0,
    py0 = 0,
    firstX = 0,
    firstY = 0;
  for (let i = 0; i < n; i++) {
    const xmm = ring[i * 2];
    const zmm = ring[i * 2 + 1];
    let px = (xmm - t.originXMM) / t.mmPerPxX;
    const py = (zmm - t.originZMM) / t.mmPerPxY;
    if (t.mirrorX) px = t.width - px;

    if (i === 0) {
      firstX = px;
      firstY = py;
    } else {
      pushEdge(edges, px0, py0, px, py);
    }
    px0 = px;
    py0 = py;
  }
  // close the ring
  pushEdge(edges, px0, py0, firstX, firstY);
}

function pushEdge(
  edges: PxEdge[],
  x0: number,
  y0: number,
  x1: number,
  y1: number
): void {
  if (y0 === y1) return; // horizontal edges contribute nothing to scanlines
  edges.push({
    x0,
    y0,
    x1,
    y1,
    ymin: Math.min(y0, y1),
    ymax: Math.max(y0, y1),
  });
}

/**
 * Rasterize one layer's rings into a 1-bit mask using even-odd scanline fill.
 * Holes (inner rings) are cleared automatically by the even-odd rule.
 */
export function rasterizeLayer(
  contours: LayerContours,
  t: RasterTransform
): LayerMask {
  const { width, height } = t;
  const pixels = new Uint8Array(width * height);

  const edges: PxEdge[] = [];
  for (const ring of contours.rings) ringToEdges(ring, t, edges);

  let litPixels = 0;

  if (edges.length > 0) {
    // Restrict scanline range to the rings' vertical extent.
    let yLo = Infinity;
    let yHi = -Infinity;
    for (const e of edges) {
      if (e.ymin < yLo) yLo = e.ymin;
      if (e.ymax > yHi) yHi = e.ymax;
    }
    const rowStart = Math.max(0, Math.floor(yLo));
    const rowEnd = Math.min(height - 1, Math.ceil(yHi));

    const xs: number[] = [];
    for (let row = rowStart; row <= rowEnd; row++) {
      const yc = row + 0.5;
      xs.length = 0;
      for (const e of edges) {
        // half-open [ymin, ymax) test prevents double-counting shared vertices
        if (yc >= e.ymin && yc < e.ymax) {
          const t01 = (yc - e.y0) / (e.y1 - e.y0);
          xs.push(e.x0 + (e.x1 - e.x0) * t01);
        }
      }
      if (xs.length < 2) continue;
      xs.sort((a, b) => a - b);
      const base = row * width;
      for (let k = 0; k + 1 < xs.length; k += 2) {
        let xStart = Math.round(xs[k]);
        let xEnd = Math.round(xs[k + 1]);
        if (xEnd <= xStart) continue;
        if (xStart < 0) xStart = 0;
        if (xEnd > width) xEnd = width;
        for (let x = xStart; x < xEnd; x++) {
          if (pixels[base + x] === 0) {
            pixels[base + x] = 255;
            litPixels++;
          }
        }
      }
    }
  }

  return {
    index: contours.index,
    z: contours.z,
    width,
    height,
    pixels,
    litPixels,
  };
}
