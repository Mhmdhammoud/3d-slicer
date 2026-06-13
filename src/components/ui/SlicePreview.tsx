'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import * as THREE from 'three';
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@/components/ui/dialog';
import LayerBuildView from '@/components/ui/LayerBuildView';
import {
  Layers,
  X,
  AlertTriangle,
  Play,
  Pause,
  ChevronDown,
  Download,
} from 'lucide-react';
import { extractTriangles } from '@/slicer/contour';
import { SlicerClient, SliceResult } from '@/slicer/slicerClient';
import {
  printerProfiles,
  defaultProfileId,
  getProfile,
  defaultResinSettings,
} from '@/slicer/profiles';
import { ResinSettings } from '@/slicer/types';

interface SlicePreviewProps {
  geometry: THREE.BufferGeometry | null;
  /** Optional starting layer height (mm) from the sidebar. */
  initialLayerHeight?: number;
  /** User-placed drain holes (world coords, mm) + clicked surface normal. */
  drainHoles?: Array<{
    x: number;
    y: number;
    z: number;
    nx: number;
    ny: number;
    nz: number;
  }>;
  onClose: () => void;
}

type Status = 'idle' | 'slicing' | 'ready' | 'exporting' | 'error';

function formatTime(totalSeconds: number): string {
  const s = Math.round(totalSeconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${sec}s`;
  return `${sec}s`;
}

export default function SlicePreview({
  geometry,
  initialLayerHeight,
  drainHoles,
  onClose,
}: SlicePreviewProps) {
  const [profileId, setProfileId] = useState(defaultProfileId);
  const [settings, setSettings] = useState<ResinSettings>({
    ...defaultResinSettings,
    layerHeightMM: initialLayerHeight ?? defaultResinSettings.layerHeightMM,
  });
  const [status, setStatus] = useState<Status>('idle');
  const [progress, setProgress] = useState({ phase: '', current: 0, total: 0 });
  const [result, setResult] = useState<SliceResult | null>(null);
  const [currentLayer, setCurrentLayer] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [viewMode, setViewMode] = useState<'3d' | '2d'>('3d');

  const clientRef = useRef<SlicerClient | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animRef = useRef<number | null>(null);

  const profile = getProfile(profileId);
  const hasVents = !!drainHoles && drainHoles.length > 0;

  // Placing vent holes implies a hollow shell (a vent connects the outside to
  // the inner cavity), so force hollow + drain on when the user has placed them.
  useEffect(() => {
    if (hasVents) {
      setSettings((s) =>
        s.hollowEnabled && s.drainHolesEnabled
          ? s
          : { ...s, hollowEnabled: true, drainHolesEnabled: true }
      );
    }
  }, [hasVents]);

  // (Re)slice whenever geometry, profile, or layer height changes.
  useEffect(() => {
    if (!geometry) return;
    let cancelled = false;

    const client = new SlicerClient();
    clientRef.current = client;

    setStatus('slicing');
    setResult(null);
    setCurrentLayer(0);
    setErrorMsg(null);
    setProgress({ phase: 'contour', current: 0, total: 0 });

    const soup = extractTriangles(geometry);

    // Fold user-placed drain hole positions into the settings sent to the slicer.
    const sliceSettings: ResinSettings = {
      ...settings,
      drainHolePositions:
        drainHoles && drainHoles.length > 0
          ? drainHoles.map(
              (h) =>
                [h.x, h.y, h.z, h.nx, h.ny, h.nz] as [
                  number,
                  number,
                  number,
                  number,
                  number,
                  number
                ]
            )
          : undefined,
    };

    client
      .slice(soup, profile, sliceSettings, (p) => {
        if (!cancelled) setProgress(p);
      })
      .then((res) => {
        if (cancelled) return;
        setResult(res);
        setCurrentLayer(Math.floor(res.layers.length / 2));
        setStatus('ready');
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(err instanceof Error ? err.message : String(err));
        setStatus('error');
      });

    return () => {
      cancelled = true;
      client.terminate();
      if (clientRef.current === client) clientRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    geometry,
    profileId,
    settings.layerHeightMM,
    settings.hollowEnabled,
    settings.wallThicknessMM,
    settings.drainHolesEnabled,
    settings.drainHoleDiameterMM,
    settings.drainHoleCount,
    drainHoles,
  ]);

  // Draw the current layer's cross-section onto the 2D canvas.
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !result) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    // Fit the view to the model's XZ footprint (not the whole bed) so small
    // models on a large plate are still large and clearly visible. A square
    // mm-window is used so X and Z keep the same scale (no distortion).
    const b = result.bounds;
    const modelW = Math.max(b.maxX - b.minX, 0.001);
    const modelD = Math.max(b.maxZ - b.minZ, 0.001);
    const span = Math.max(modelW, modelD) * 1.18; // margin
    const cx = (b.minX + b.maxX) / 2;
    const cz = (b.minZ + b.maxZ) / 2;

    const pad = 32;
    const scale = Math.min((W - pad * 2) / span, (H - pad * 2) / span);
    // mm -> canvas px, centered on the model center
    const toPx = (xmm: number, zmm: number): [number, number] => [
      W / 2 + (xmm - cx) * scale,
      H / 2 + (zmm - cz) * scale,
    ];

    // Faint reference grid (1mm or 5mm depending on zoom) for scale.
    const stepMM = span > 60 ? 10 : span > 20 ? 5 : 1;
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
    ctx.beginPath();
    const startX = Math.ceil((cx - span / 2) / stepMM) * stepMM;
    for (let x = startX; x <= cx + span / 2; x += stepMM) {
      const [px] = toPx(x, 0);
      ctx.moveTo(px, 0);
      ctx.lineTo(px, H);
    }
    const startZ = Math.ceil((cz - span / 2) / stepMM) * stepMM;
    for (let z = startZ; z <= cz + span / 2; z += stepMM) {
      const [, py] = toPx(0, z);
      ctx.moveTo(0, py);
      ctx.lineTo(W, py);
    }
    ctx.stroke();

    // Subtle model bounding box for context.
    const [bx0, by0] = toPx(b.minX, b.minZ);
    const [bx1, by1] = toPx(b.maxX, b.maxZ);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    ctx.strokeRect(
      Math.min(bx0, bx1),
      Math.min(by0, by1),
      Math.abs(bx1 - bx0),
      Math.abs(by1 - by0)
    );
    ctx.setLineDash([]);

    const layer = result.layers[currentLayer];
    if (layer && layer.rings.length > 0) {
      const path = new Path2D();
      for (const ring of layer.rings) {
        const n = ring.length / 2;
        for (let i = 0; i < n; i++) {
          const [px, py] = toPx(ring[i * 2], ring[i * 2 + 1]);
          if (i === 0) path.moveTo(px, py);
          else path.lineTo(px, py);
        }
        path.closePath();
      }
      // even-odd resolves holes
      ctx.save();
      ctx.shadowColor = 'rgba(56, 189, 248, 0.45)';
      ctx.shadowBlur = 18;
      ctx.fillStyle = '#38bdf8';
      ctx.fill(path, 'evenodd');
      ctx.restore();
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.5;
      ctx.stroke(path);
    }
  }, [result, currentLayer]);

  useEffect(() => {
    draw();
  }, [draw]);

  // Layer playback animation.
  useEffect(() => {
    if (!isPlaying || !result) return;
    let last = performance.now();
    const step = (now: number) => {
      if (now - last > 40) {
        last = now;
        setCurrentLayer((prev) => {
          if (prev >= result.layers.length - 1) {
            setIsPlaying(false);
            return prev;
          }
          return prev + 1;
        });
      }
      animRef.current = requestAnimationFrame(step);
    };
    animRef.current = requestAnimationFrame(step);
    return () => {
      if (animRef.current !== null) cancelAnimationFrame(animRef.current);
    };
  }, [isPlaying, result]);

  const handleExport = async () => {
    const client = clientRef.current;
    if (!client || !result) return;
    setStatus('exporting');
    setProgress({ phase: 'raster', current: 0, total: result.layers.length });
    try {
      const blob = await client.exportZip(profile, settings, (p) =>
        setProgress(p)
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `print-${profile.id}.zip`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setStatus('ready');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      setStatus('error');
    }
  };

  const updateSetting = (patch: Partial<ResinSettings>) =>
    setSettings((s) => ({ ...s, ...patch }));

  if (!geometry) return null;

  const layers = result?.layers ?? [];
  const est = result?.estimates;
  const busy = status === 'slicing' || status === 'exporting';
  const layerHeightZ = layers[currentLayer]?.z;
  const pct = progress.total
    ? Math.round((progress.current / progress.total) * 100)
    : 0;
  const totalHeightMM = result
    ? result.bounds.maxY - result.bounds.minY
    : 0;
  // Height the print has reached: top of the current layer (base mapped to 0).
  const buildHeightMM = (currentLayer + 1) * settings.layerHeightMM;

  return (
    <Dialog open={!!geometry} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="bg-slate-950 p-0 gap-0 flex flex-col overflow-hidden rounded-xl border border-slate-800 shadow-2xl w-[94vw] sm:max-w-6xl h-[88vh] text-slate-200"
        onInteractOutside={(e) => e.preventDefault()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800 bg-slate-900/60 backdrop-blur">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-500/15 ring-1 ring-inset ring-sky-500/30">
              <Layers className="h-5 w-5 text-sky-400" />
            </div>
            <div>
              <DialogTitle className="text-base font-semibold text-white leading-tight">
                Resin Slice Preview
              </DialogTitle>
              <p className="text-xs text-slate-400 leading-tight">
                {profile.name}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <StatusPill status={status} />
            <button
              onClick={onClose}
              aria-label="Close"
              className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex flex-1 min-h-0">
          {/* Layer viewer */}
          <div className="flex-1 min-w-0 flex flex-col bg-[radial-gradient(ellipse_at_center,#27364d_0%,#0f172a_75%)]">
            <div className="flex-1 relative min-h-0">
              {/* 3D build view (model growing) */}
              {status === 'ready' && viewMode === '3d' && geometry && result && (
                <div className="absolute inset-0">
                  <LayerBuildView
                    geometry={geometry}
                    bounds={result.bounds}
                    buildHeightMM={buildHeightMM}
                    totalHeightMM={totalHeightMM}
                    drainHoles={drainHoles}
                    holeDiameterMM={settings.drainHoleDiameterMM ?? 2}
                  />
                </div>
              )}

              {/* 2D cross-section view */}
              <canvas
                ref={canvasRef}
                width={960}
                height={720}
                className={`absolute inset-0 h-full w-full object-contain ${
                  viewMode === '2d' ? '' : 'hidden'
                }`}
              />

              {/* View toggle */}
              {status === 'ready' && (
                <div className="absolute top-3 right-3 flex gap-1 rounded-lg border border-slate-700/60 bg-slate-900/70 p-1 backdrop-blur">
                  {(['3d', '2d'] as const).map((m) => (
                    <button
                      key={m}
                      onClick={() => setViewMode(m)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium uppercase transition ${
                        viewMode === m
                          ? 'bg-sky-500 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {m === '3d' ? '3D Build' : 'Layer'}
                    </button>
                  ))}
                </div>
              )}

              {busy && (
                <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm flex flex-col items-center justify-center">
                  <div className="w-80 rounded-xl border border-slate-700 bg-slate-900 p-6 text-center shadow-xl">
                    <div className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-2 border-slate-700 border-t-sky-400" />
                    <h3 className="text-sm font-medium text-white mb-3">
                      {status === 'slicing'
                        ? 'Slicing model…'
                        : 'Rasterizing & packing layers…'}
                    </h3>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-sky-500 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <p className="mt-2 text-xs text-slate-400">
                      {progress.current} / {progress.total} · {pct}%
                    </p>
                  </div>
                </div>
              )}

              {status === 'error' && (
                <div className="absolute inset-0 bg-slate-950/85 flex items-center justify-center p-6">
                  <div className="max-w-sm text-center">
                    <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-red-500/15 text-red-400">
                      <AlertTriangle className="h-6 w-6" />
                    </div>
                    <p className="font-medium text-red-300 mb-1">Slicing failed</p>
                    <p className="text-sm text-slate-400 break-words">{errorMsg}</p>
                  </div>
                </div>
              )}

              {status === 'ready' && (
                <div className="absolute top-3 left-3 flex items-center gap-2 rounded-lg border border-slate-700/60 bg-slate-900/70 px-3 py-1.5 backdrop-blur">
                  <span className="text-sm font-medium text-white tabular-nums">
                    Layer {currentLayer + 1}
                    <span className="text-slate-500"> / {layers.length}</span>
                  </span>
                  {layerHeightZ !== undefined && (
                    <span className="text-xs text-sky-300 tabular-nums">
                      Z {layerHeightZ.toFixed(2)} mm
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Layer scrubber */}
            {status === 'ready' && layers.length > 0 && (
              <div className="flex items-center gap-3 border-t border-slate-800 bg-slate-900/60 px-4 py-3">
                <button
                  onClick={() => setIsPlaying((p) => !p)}
                  className="flex h-9 w-9 items-center justify-center rounded-md bg-slate-800 text-slate-200 hover:bg-slate-700 transition-colors"
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                >
                  {isPlaying ? (
                    <Pause className="h-4 w-4" fill="currentColor" />
                  ) : (
                    <Play className="h-4 w-4" fill="currentColor" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={layers.length - 1}
                  value={currentLayer}
                  onChange={(e) => setCurrentLayer(parseInt(e.target.value))}
                  className="slice-range flex-1 h-1.5 cursor-pointer appearance-none rounded-full bg-slate-700 accent-sky-500"
                />
                <span className="w-16 text-right text-xs text-slate-400 tabular-nums">
                  {currentLayer + 1}/{layers.length}
                </span>
              </div>
            )}
          </div>

          {/* Settings + info */}
          <div className="flex w-80 shrink-0 flex-col border-l border-slate-800 bg-slate-900">
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
              {/* Printer */}
              <section>
                <SectionLabel>Printer</SectionLabel>
                <div className="relative">
                  <select
                    value={profileId}
                    onChange={(e) => setProfileId(e.target.value)}
                    disabled={busy}
                    className="w-full appearance-none rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 pr-9 text-sm text-white outline-none transition focus:border-sky-500 disabled:opacity-50"
                  >
                    {printerProfiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                  <Spec label="Resolution" value={`${profile.resolutionX}×${profile.resolutionY}`} />
                  <Spec label="Pixel" value={`${profile.pixelPitchXUM}µm`} />
                  <Spec label="Bed" value={`${profile.bedWidthMM.toFixed(0)}×${profile.bedDepthMM.toFixed(0)}`} />
                </div>
              </section>

              {/* Resin settings */}
              <section>
                <SectionLabel>Resin Settings</SectionLabel>
                <div className="space-y-2.5">
                  <LabeledNumber
                    label="Layer height"
                    unit="mm"
                    value={settings.layerHeightMM}
                    step={0.01}
                    min={0.01}
                    disabled={busy}
                    onChange={(v) => updateSetting({ layerHeightMM: v })}
                  />
                  <LabeledNumber
                    label="Exposure"
                    unit="s"
                    value={settings.exposureTimeS}
                    step={0.1}
                    min={0}
                    disabled={busy}
                    onChange={(v) => updateSetting({ exposureTimeS: v })}
                  />
                  <LabeledNumber
                    label="Bottom layers"
                    value={settings.bottomLayers}
                    step={1}
                    min={0}
                    disabled={busy}
                    onChange={(v) => updateSetting({ bottomLayers: Math.round(v) })}
                  />
                  <LabeledNumber
                    label="Bottom exposure"
                    unit="s"
                    value={settings.bottomExposureTimeS}
                    step={1}
                    min={0}
                    disabled={busy}
                    onChange={(v) => updateSetting({ bottomExposureTimeS: v })}
                  />
                </div>
              </section>

              {/* Model / hollowing */}
              <section>
                <SectionLabel>Model</SectionLabel>
                {hasVents && (
                  <p className="mb-2.5 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-[11px] leading-relaxed text-sky-200">
                    {drainHoles!.length} drain hole
                    {drainHoles!.length === 1 ? '' : 's'} placed — hollow shell is
                    enabled so each round hole opens into the cavity.
                  </p>
                )}
                <label className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-800/40 px-3 py-2">
                  <span className="text-sm text-slate-300">Hollow</span>
                  <button
                    role="switch"
                    aria-checked={!!settings.hollowEnabled}
                    disabled={busy}
                    onClick={() =>
                      updateSetting({ hollowEnabled: !settings.hollowEnabled })
                    }
                    className={`relative h-5 w-9 rounded-full transition disabled:opacity-50 ${
                      settings.hollowEnabled ? 'bg-sky-500' : 'bg-slate-600'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition ${
                        settings.hollowEnabled ? 'left-[18px]' : 'left-0.5'
                      }`}
                    />
                  </button>
                </label>
                {settings.hollowEnabled && (
                  <div className="mt-2.5">
                    <LabeledNumber
                      label="Wall thickness"
                      unit="mm"
                      value={settings.wallThicknessMM ?? 2}
                      step={0.1}
                      min={0.2}
                      disabled={busy}
                      onChange={(v) =>
                        updateSetting({
                          // Clamp: a wall thicker than the part just makes it
                          // solid again (no visible hollow).
                          wallThicknessMM: Math.min(Math.max(v, 0.2), 10),
                        })
                      }
                    />
                    <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                      See the hollow shell in the <b>Layer</b> view. Use a small
                      wall (1–3 mm) relative to the model size.
                    </p>

                    {/* Drain / vent holes */}
                    <label className="mt-3 flex items-center justify-between rounded-lg border border-slate-800 bg-slate-800/40 px-3 py-2">
                      <span className="text-sm text-slate-300">Drain holes</span>
                      <button
                        role="switch"
                        aria-checked={!!settings.drainHolesEnabled}
                        disabled={busy}
                        onClick={() =>
                          updateSetting({
                            drainHolesEnabled: !settings.drainHolesEnabled,
                          })
                        }
                        className={`relative h-5 w-9 rounded-full transition disabled:opacity-50 ${
                          settings.drainHolesEnabled
                            ? 'bg-sky-500'
                            : 'bg-slate-600'
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition ${
                            settings.drainHolesEnabled
                              ? 'left-[18px]'
                              : 'left-0.5'
                          }`}
                        />
                      </button>
                    </label>
                    {settings.drainHolesEnabled && (
                      <div className="mt-2.5 space-y-2.5">
                        <LabeledNumber
                          label="Hole diameter"
                          unit="mm"
                          value={settings.drainHoleDiameterMM ?? 2}
                          step={0.5}
                          min={0.5}
                          disabled={busy}
                          onChange={(v) =>
                            updateSetting({
                              drainHoleDiameterMM: Math.min(Math.max(v, 0.5), 8),
                            })
                          }
                        />
                        <p className="text-[11px] leading-relaxed text-slate-500">
                          Holes are placed by clicking the model in the editor
                          (Drain Holes mode). Diameter applies to all of them.
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* Estimates */}
              <section>
                <SectionLabel>Estimates</SectionLabel>
                <div className="grid grid-cols-2 gap-2">
                  <StatCard label="Layers" value={est ? String(est.layerCount) : '—'} />
                  <StatCard label="Print time" value={est ? formatTime(est.printTimeS) : '—'} />
                  <StatCard
                    label="Resin"
                    value={est ? `${est.resinVolumeML.toFixed(1)} mL` : '—'}
                  />
                  <StatCard
                    label="Weight"
                    value={est ? `${est.resinWeightG.toFixed(1)} g` : '—'}
                  />
                </div>
              </section>
            </div>

            {/* Export */}
            <div className="border-t border-slate-800 p-4">
              <button
                onClick={handleExport}
                disabled={status !== 'ready'}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-sky-500 py-2.5 text-sm font-semibold text-white shadow-lg shadow-sky-500/20 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400 disabled:shadow-none"
              >
                {status === 'exporting' ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                    Exporting…
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4" />
                    Export Print File
                  </>
                )}
              </button>
              <p className="mt-2 text-center text-[11px] text-slate-500">
                PNG layer stack (.zip) + manifest.json
              </p>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function StatusPill({ status }: { status: Status }) {
  const map: Record<Status, { label: string; cls: string; dot: string }> = {
    idle: { label: 'Idle', cls: 'text-slate-400 bg-slate-800', dot: 'bg-slate-500' },
    slicing: { label: 'Slicing', cls: 'text-amber-300 bg-amber-500/10', dot: 'bg-amber-400 animate-pulse' },
    ready: { label: 'Ready', cls: 'text-emerald-300 bg-emerald-500/10', dot: 'bg-emerald-400' },
    exporting: { label: 'Exporting', cls: 'text-sky-300 bg-sky-500/10', dot: 'bg-sky-400 animate-pulse' },
    error: { label: 'Error', cls: 'text-red-300 bg-red-500/10', dot: 'bg-red-400' },
  };
  const s = map[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${s.cls}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
      {children}
    </h3>
  );
}

function Spec({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-slate-800/60 px-1.5 py-1.5">
      <div className="text-[10px] uppercase tracking-wide text-slate-500">{label}</div>
      <div className="text-[11px] font-medium text-slate-300 tabular-nums">{value}</div>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-800/40 px-3 py-2.5">
      <div className="text-[11px] text-slate-500">{label}</div>
      <div className="text-sm font-semibold text-sky-300 tabular-nums">{value}</div>
    </div>
  );
}

function LabeledNumber({
  label,
  unit,
  value,
  step,
  min,
  disabled,
  onChange,
}: {
  label: string;
  unit?: string;
  value: number;
  step: number;
  min: number;
  disabled?: boolean;
  onChange: (v: number) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3">
      <span className="text-sm text-slate-300">{label}</span>
      <div className="relative">
        <input
          type="number"
          value={value}
          step={step}
          min={min}
          disabled={disabled}
          onChange={(e) => {
            const v = parseFloat(e.target.value);
            if (!isNaN(v)) onChange(v);
          }}
          className="w-28 rounded-md border border-slate-700 bg-slate-800 py-1.5 pl-2.5 pr-9 text-right text-sm text-white outline-none transition focus:border-sky-500 disabled:opacity-50 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        {unit && (
          <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-500">
            {unit}
          </span>
        )}
      </div>
    </label>
  );
}
