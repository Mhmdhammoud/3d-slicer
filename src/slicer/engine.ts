import {
  LayerContours,
  LayerMask,
  ResinPrinterProfile,
  ResinSettings,
  SliceBounds,
  SliceEstimates,
} from './types';
import { TriangleSoup, computeBounds, sliceToContours } from './contour';
import {
  RasterTransform,
  makeCenteredTransform,
  rasterizeLayer,
} from './raster';
import { hollowLayers, applyDrainHoles, capLayerCount } from './hollow';

export interface SliceOutput {
  layers: LayerContours[];
  bounds: SliceBounds;
  estimates: SliceEstimates;
}

/**
 * Slice a triangle soup into contours and compute print estimates.
 * Pure and side-effect free (no DOM), so it runs on the main thread or in a
 * worker, and is unit-testable.
 */
export function sliceSoup(
  soup: TriangleSoup,
  profile: ResinPrinterProfile,
  settings: ResinSettings,
  onProgress?: (phase: 'contour', current: number, total: number) => void
): SliceOutput {
  const bounds = computeBounds(soup);
  let layers = sliceToContours(
    soup,
    bounds,
    settings.layerHeightMM,
    onProgress ? (c, t) => onProgress('contour', c, t) : undefined
  );
  // Hollow the model into a shell (slice-time contour inset) if requested.
  if (settings.hollowEnabled && (settings.wallThicknessMM ?? 0) > 0) {
    const wall = settings.wallThicknessMM as number;
    layers = hollowLayers(layers, wall, settings.layerHeightMM);

    // Drain holes — only the ones the user explicitly placed (no auto-centered
    // hole). Each is a round bore at its clicked (x, z) opening the cavity.
    const positions = settings.drainHolePositions;
    const hasPlaced = !!positions && positions.length > 0;
    if (hasPlaced && (settings.drainHoleDiameterMM ?? 0) > 0) {
      layers = applyDrainHoles(layers, {
        diameterMM: settings.drainHoleDiameterMM as number,
        count: 0,
        bounds,
        capLayers: capLayerCount(wall, settings.layerHeightMM),
        positions,
      });
    }
  }
  const estimates = estimateFromContours(layers, profile, settings);
  return { layers, bounds, estimates };
}

/**
 * Area-based estimate. We rasterize each layer at a modest resolution (purely
 * transient — the mask is discarded) and accumulate cured pixel area. This
 * respects holes via even-odd fill and avoids relying on ring winding.
 */
export function estimateFromContours(
  layers: LayerContours[],
  profile: ResinPrinterProfile,
  settings: ResinSettings
): SliceEstimates {
  // ~0.1 mm/px capped to keep it cheap.
  const estWidth = Math.min(800, Math.ceil(profile.bedWidthMM / 0.1));
  const estHeight = Math.min(800, Math.ceil(profile.bedDepthMM / 0.1));
  const t = makeCenteredTransform(
    estWidth,
    estHeight,
    profile.bedWidthMM,
    profile.bedDepthMM
  );
  const pxAreaMM2 = t.mmPerPxX * t.mmPerPxY;

  let volumeMM3 = 0;
  for (const layer of layers) {
    const mask = rasterizeLayer(layer, t);
    volumeMM3 += mask.litPixels * pxAreaMM2 * settings.layerHeightMM;
  }

  const resinVolumeML = volumeMM3 / 1000; // 1 mL = 1000 mm³
  const resinWeightG = resinVolumeML * settings.resinDensity;
  const printTimeS = estimatePrintTime(layers.length, settings);

  return {
    layerCount: layers.length,
    resinVolumeML,
    resinWeightG,
    printTimeS,
  };
}

/** Per-layer time model: exposure + light-off delay + lift/retract travel. */
export function estimatePrintTime(
  layerCount: number,
  s: ResinSettings
): number {
  const liftTimeS =
    (s.liftDistanceMM / s.liftSpeedMMM) * 60 +
    (s.liftDistanceMM / s.retractSpeedMMM) * 60;
  const bottom = Math.min(s.bottomLayers, layerCount);
  const normal = Math.max(0, layerCount - bottom);
  const perLayerOverhead = s.lightOffDelayS + liftTimeS;
  return (
    bottom * (s.bottomExposureTimeS + perLayerOverhead) +
    normal * (s.exposureTimeS + perLayerOverhead)
  );
}

/** Native-resolution transform for export. */
export function exportTransform(profile: ResinPrinterProfile): RasterTransform {
  return makeCenteredTransform(
    profile.resolutionX,
    profile.resolutionY,
    profile.bedWidthMM,
    profile.bedDepthMM,
    profile.mirrorX
  );
}

/**
 * Rasterize a single layer to a native-resolution mask. Kept as a one-at-a-time
 * call so callers can encode + discard each mask without holding all of them.
 */
export function rasterizeForExport(
  layer: LayerContours,
  t: RasterTransform
): LayerMask {
  return rasterizeLayer(layer, t);
}
