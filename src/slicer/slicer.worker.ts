/// <reference lib="webworker" />
import { sliceSoup } from './engine';
import { buildZipStack } from './export/zipStack';
import { TriangleSoup } from './contour';
import {
  LayerContours,
  ResinPrinterProfile,
  ResinSettings,
  SliceEstimates,
} from './types';

type InMessage =
  | {
      type: 'slice';
      positions: ArrayBuffer;
      triangleCount: number;
      profile: ResinPrinterProfile;
      settings: ResinSettings;
    }
  | {
      type: 'export';
      profile: ResinPrinterProfile;
      settings: ResinSettings;
    };

// Sliced contours are retained between 'slice' and 'export' so export reuses them.
let currentLayers: LayerContours[] = [];
let currentEstimates: SliceEstimates | null = null;

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = async (e: MessageEvent<InMessage>) => {
  const msg = e.data;
  try {
    if (msg.type === 'slice') {
      const soup: TriangleSoup = {
        positions: new Float32Array(msg.positions),
        triangleCount: msg.triangleCount,
      };
      const out = sliceSoup(soup, msg.profile, msg.settings, (phase, current, total) => {
        ctx.postMessage({ type: 'progress', phase, current, total });
      });
      currentLayers = out.layers;
      currentEstimates = out.estimates;
      ctx.postMessage({
        type: 'sliced',
        layers: out.layers,
        bounds: out.bounds,
        estimates: out.estimates,
      });
    } else if (msg.type === 'export') {
      if (currentLayers.length === 0) {
        throw new Error('Nothing sliced yet');
      }
      const blob = await buildZipStack(currentLayers, {
        profile: msg.profile,
        settings: msg.settings,
        estimates: currentEstimates ?? undefined,
        onProgress: (current, total) =>
          ctx.postMessage({ type: 'progress', phase: 'raster', current, total }),
      });
      ctx.postMessage({ type: 'exported', blob });
    }
  } catch (err) {
    ctx.postMessage({
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    });
  }
};

export {};
