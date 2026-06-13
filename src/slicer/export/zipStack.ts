import JSZip from 'jszip';
import {
  LayerContours,
  LayerMask,
  ResinPrinterProfile,
  ResinSettings,
  SliceEstimates,
} from '../types';
import { estimateFromContours, exportTransform, rasterizeForExport } from '../engine';

/**
 * Encode a 1-bit layer mask as a PNG Blob using OffscreenCanvas.
 * Only available in a browser/worker context (not plain Node).
 */
export async function encodeMaskPNG(mask: LayerMask): Promise<Blob> {
  const canvas = new OffscreenCanvas(mask.width, mask.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D context unavailable for PNG encoding');

  const img = ctx.createImageData(mask.width, mask.height);
  const data = img.data;
  const px = mask.pixels;
  for (let i = 0, j = 0; i < px.length; i++, j += 4) {
    const v = px[i];
    data[j] = v;
    data[j + 1] = v;
    data[j + 2] = v;
    data[j + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas.convertToBlob({ type: 'image/png' });
}

export interface ZipExportOptions {
  profile: ResinPrinterProfile;
  settings: ResinSettings;
  estimates?: SliceEstimates;
  onProgress?: (current: number, total: number) => void;
}

/** Pad a layer index to a fixed-width filename, e.g. 0 -> "00042.png". */
function layerFileName(index: number, total: number): string {
  const width = Math.max(5, String(total).length);
  return `layers/${String(index).padStart(width, '0')}.png`;
}

/**
 * Build a printer-style ZIP: one PNG mask per layer plus a manifest describing
 * the machine, settings, per-layer exposure schedule, and estimates.
 * Layers are rasterized + encoded one at a time so memory stays bounded.
 */
export async function buildZipStack(
  layers: LayerContours[],
  opts: ZipExportOptions
): Promise<Blob> {
  const { profile, settings } = opts;
  const zip = new JSZip();
  const t = exportTransform(profile);
  const total = layers.length;

  const estimates =
    opts.estimates ?? estimateFromContours(layers, profile, settings);

  for (let i = 0; i < total; i++) {
    const mask: LayerMask = rasterizeForExport(layers[i], t);
    const blob = await encodeMaskPNG(mask);
    zip.file(layerFileName(layers[i].index, total), blob);
    if (opts.onProgress) opts.onProgress(i + 1, total);
  }

  const manifest = {
    format: 'png-stack-v1',
    generator: '3d-slicer',
    createdAt: new Date().toISOString(),
    printer: {
      id: profile.id,
      name: profile.name,
      resolutionX: profile.resolutionX,
      resolutionY: profile.resolutionY,
      pixelPitchXUM: profile.pixelPitchXUM,
      pixelPitchYUM: profile.pixelPitchYUM,
      mirrorX: !!profile.mirrorX,
    },
    print: {
      layerHeightMM: settings.layerHeightMM,
      layerCount: total,
      exposureTimeS: settings.exposureTimeS,
      bottomLayers: settings.bottomLayers,
      bottomExposureTimeS: settings.bottomExposureTimeS,
      lightOffDelayS: settings.lightOffDelayS,
      liftDistanceMM: settings.liftDistanceMM,
      liftSpeedMMM: settings.liftSpeedMMM,
      retractSpeedMMM: settings.retractSpeedMMM,
    },
    estimates: {
      resinVolumeML: Number(estimates.resinVolumeML.toFixed(3)),
      resinWeightG: Number(estimates.resinWeightG.toFixed(2)),
      printTimeS: Math.round(estimates.printTimeS),
    },
  };
  zip.file('manifest.json', JSON.stringify(manifest, null, 2));

  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}
