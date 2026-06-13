/**
 * Core types for the resin/MSLA slicing engine.
 *
 * Coordinate convention: we slice along the scene's +Y axis (build height).
 * The build plate is the XZ plane. A layer's 2D cross-section therefore lives
 * in the XZ plane (mm) and is mapped to the printer's pixel grid as X -> pixelX,
 * Z -> pixelY.
 */

/** A resin printer / MSLA machine definition. */
export interface ResinPrinterProfile {
  id: string;
  name: string;
  /** LCD resolution in pixels. */
  resolutionX: number;
  resolutionY: number;
  /** Physical build plate size in mm (X = width, Y = depth in scene's Z). */
  bedWidthMM: number;
  bedDepthMM: number;
  /** Max build height in mm. */
  bedHeightMM: number;
  /**
   * Pixel pitch in microns (µm). Derived from bed size / resolution but stored
   * explicitly because manufacturers publish it. mmPerPixel = pitchUM / 1000.
   */
  pixelPitchXUM: number;
  pixelPitchYUM: number;
  /** Whether the LCD image must be mirrored horizontally for this machine. */
  mirrorX?: boolean;
}

/** User-tunable resin print settings. */
export interface ResinSettings {
  layerHeightMM: number;
  /** Normal layer exposure time (seconds). */
  exposureTimeS: number;
  /** Number of bottom (burn-in) layers. */
  bottomLayers: number;
  /** Bottom layer exposure time (seconds). */
  bottomExposureTimeS: number;
  /** Light-off delay between layers (seconds). */
  lightOffDelayS: number;
  /** Lift distance (mm) the build plate retracts after each layer. */
  liftDistanceMM: number;
  /** Lift speed (mm/min). */
  liftSpeedMMM: number;
  /** Retract speed (mm/min). */
  retractSpeedMMM: number;
  /** Resin density (g/mL) for weight estimate. */
  resinDensity: number;
  /** Hollow the model into a shell at slice time. */
  hollowEnabled?: boolean;
  /** Shell wall thickness (mm) when hollowing. */
  wallThicknessMM?: number;
  /** Punch drain/vent holes through the bottom of a hollow model. */
  drainHolesEnabled?: boolean;
  /** Drain hole diameter (mm). */
  drainHoleDiameterMM?: number;
  /** Number of drain holes (auto-placement, when no explicit positions). */
  drainHoleCount?: number;
  /** Explicit user-placed drain holes: [x, y, z, nx, ny, nz] (mm + surface
   * normal). The bore runs along the dominant axis of the normal, so a hole
   * clicked on a side wall bores horizontally into it, and one on the top bores
   * straight down — i.e. perpendicular to the clicked face. */
  drainHolePositions?: Array<
    [number, number, number, number, number, number]
  >;
}

/**
 * A single closed polygon ring in XZ mm space, stored as a flat
 * [x0,z0, x1,z1, ...] array. Rings may be outer contours or holes; the
 * rasterizer resolves nesting via the even-odd rule, so winding is not relied on.
 */
export type Ring = number[];

/** All closed rings produced for one layer. */
export interface LayerContours {
  /** Layer index from the bottom (0-based). */
  index: number;
  /** Absolute slice height in mm (scene Y). */
  z: number;
  rings: Ring[];
}

/** A rasterized 1-bit layer mask ready to be encoded as a PNG. */
export interface LayerMask {
  index: number;
  z: number;
  width: number;
  height: number;
  /** One byte per pixel: 255 = cured (white), 0 = empty (black). */
  pixels: Uint8Array;
  /** Number of cured pixels (for volume estimate). */
  litPixels: number;
}

/** Aggregate estimates for a sliced job. */
export interface SliceEstimates {
  layerCount: number;
  /** Total cured resin volume in mL. */
  resinVolumeML: number;
  /** Estimated resin weight in grams. */
  resinWeightG: number;
  /** Estimated print time in seconds. */
  printTimeS: number;
}

/** Progress message emitted while slicing. */
export interface SliceProgress {
  phase: 'contour' | 'raster' | 'done';
  current: number;
  total: number;
}

/** Bounds of the input geometry in scene mm space. */
export interface SliceBounds {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}
