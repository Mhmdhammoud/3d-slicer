import {
  LayerContours,
  ResinPrinterProfile,
  ResinSettings,
  SliceBounds,
  SliceEstimates,
  SliceProgress,
} from './types';
import { TriangleSoup } from './contour';

export interface SliceResult {
  layers: LayerContours[];
  bounds: SliceBounds;
  estimates: SliceEstimates;
}

type ProgressFn = (p: SliceProgress) => void;

/**
 * Thin main-thread wrapper around the slicing Web Worker. One operation
 * (slice or export) is in flight at a time. The worker retains the sliced
 * contours, so export() reuses them without re-transferring geometry.
 */
export class SlicerClient {
  private worker: Worker;
  private pending: {
    resolve: (v: unknown) => void;
    reject: (e: Error) => void;
    onProgress?: ProgressFn;
    doneType: string;
  } | null = null;

  constructor() {
    this.worker = new Worker(new URL('./slicer.worker.ts', import.meta.url), {
      type: 'module',
    });
    this.worker.onmessage = (e: MessageEvent) => this.handle(e.data);
    this.worker.onerror = (e) => {
      this.pending?.reject(new Error(e.message || 'Worker error'));
      this.pending = null;
    };
  }

  private handle(data: {
    type: string;
    phase?: SliceProgress['phase'];
    current?: number;
    total?: number;
    message?: string;
    [k: string]: unknown;
  }) {
    if (!this.pending) return;
    if (data.type === 'progress') {
      this.pending.onProgress?.({
        phase: data.phase ?? 'contour',
        current: data.current ?? 0,
        total: data.total ?? 0,
      });
      return;
    }
    if (data.type === 'error') {
      this.pending.reject(new Error(data.message ?? 'Slicing failed'));
      this.pending = null;
      return;
    }
    if (data.type === this.pending.doneType) {
      this.pending.resolve(data);
      this.pending = null;
    }
  }

  private run<T>(
    message: Record<string, unknown>,
    transfer: Transferable[],
    doneType: string,
    onProgress?: ProgressFn
  ): Promise<T> {
    if (this.pending) {
      return Promise.reject(new Error('Slicer is busy'));
    }
    return new Promise<T>((resolve, reject) => {
      this.pending = {
        resolve: resolve as (v: unknown) => void,
        reject,
        onProgress,
        doneType,
      };
      this.worker.postMessage(message, transfer);
    });
  }

  /** Slice a triangle soup. The soup's buffer is transferred (consumed). */
  async slice(
    soup: TriangleSoup,
    profile: ResinPrinterProfile,
    settings: ResinSettings,
    onProgress?: ProgressFn
  ): Promise<SliceResult> {
    const res = await this.run<{
      layers: LayerContours[];
      bounds: SliceBounds;
      estimates: SliceEstimates;
    }>(
      {
        type: 'slice',
        positions: soup.positions.buffer,
        triangleCount: soup.triangleCount,
        profile,
        settings,
      },
      [soup.positions.buffer],
      'sliced',
      onProgress
    );
    return res;
  }

  /** Rasterize + pack the previously-sliced layers into a ZIP Blob. */
  async exportZip(
    profile: ResinPrinterProfile,
    settings: ResinSettings,
    onProgress?: ProgressFn
  ): Promise<Blob> {
    const res = await this.run<{ blob: Blob }>(
      { type: 'export', profile, settings },
      [],
      'exported',
      onProgress
    );
    return res.blob;
  }

  terminate() {
    this.worker.terminate();
    this.pending = null;
  }
}
