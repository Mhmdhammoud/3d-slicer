'use client';

import { useRef, useState } from 'react';
import { Model3D, PrintSettings, SupportStyle } from '@/types';
import { sampleModels } from '@/utils/modelUtils';
import { Layers, Box, Trash2, Plus, Save, FolderOpen } from 'lucide-react';

interface SidebarProps {
  models: Model3D[];
  selectedModelId: string | null;
  onSelectModel: (id: string) => void;
  onAddModel: (model: Model3D) => void;
  onRemoveModel: (id: string) => void;
  printSettings: PrintSettings;
  onChangePrintSettings: (settings: PrintSettings) => void;
  showSupports: boolean;
  onToggleSupports: (show: boolean) => void;
  onPrint: () => void;
  isProcessing?: boolean;
  onSaveProject?: () => void;
  onLoadProject?: (file: File) => void;
}

type Tab = 'models' | 'print' | 'supports';

const supportStyles: { value: SupportStyle; label: string }[] = [
  { value: 'conical', label: 'Standard' },
  { value: 'tree', label: 'Tree' },
];

export default function Sidebar({
  models,
  selectedModelId,
  onSelectModel,
  onAddModel,
  onRemoveModel,
  printSettings,
  onChangePrintSettings,
  showSupports,
  onToggleSupports,
  onPrint,
  isProcessing = false,
  onSaveProject,
  onLoadProject,
}: SidebarProps) {
  const [activeTab, setActiveTab] = useState<Tab>('models');
  const loadInputRef = useRef<HTMLInputElement>(null);

  const set = (key: keyof PrintSettings, value: number) =>
    onChangePrintSettings({ ...printSettings, [key]: value });

  return (
    <div className="flex h-full w-80 shrink-0 flex-col border-r border-slate-800 bg-slate-900 text-slate-200">
      {/* Brand */}
      <div className="flex items-center gap-2.5 px-5 py-4">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/15 ring-1 ring-inset ring-sky-500/30">
          <Layers className="h-5 w-5 text-sky-400" />
        </div>
        <div className="leading-tight">
          <h1 className="text-sm font-semibold text-white">Resin Slicer</h1>
          <p className="text-[11px] text-slate-500">MSLA / LCD</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="mx-3 mb-3 flex gap-1 rounded-lg bg-slate-800/60 p-1">
        {(['models', 'print', 'supports'] as Tab[]).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`flex-1 rounded-md py-1.5 text-xs font-medium capitalize transition ${
              activeTab === tab
                ? 'bg-sky-500 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-y-auto px-4 pb-2">
        {activeTab === 'models' && (
          <div className="space-y-5">
            <section>
              <SectionLabel>Sample Models</SectionLabel>
              <div className="space-y-1.5">
                {sampleModels.map((model) => (
                  <button
                    key={model.id}
                    onClick={() =>
                      onAddModel({ ...model, id: `${model.id}-${Date.now()}` })
                    }
                    className="flex w-full items-center gap-2 rounded-lg border border-slate-800 bg-slate-800/40 px-3 py-2 text-left text-sm transition hover:border-slate-700 hover:bg-slate-800"
                  >
                    <Box className="h-4 w-4 text-slate-500" />
                    {model.name}
                    <span className="ml-auto flex items-center gap-0.5 text-xs text-sky-400">
                      <Plus className="h-3 w-3" /> Add
                    </span>
                  </button>
                ))}
              </div>
            </section>

            <section>
              <SectionLabel>Scene</SectionLabel>
              {models.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-800 px-3 py-6 text-center text-xs text-slate-500">
                  No models on the plate yet.
                  <br />
                  Add one above to begin.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {models.map((model) => (
                    <div
                      key={model.id}
                      className={`flex items-center justify-between rounded-lg border px-3 py-2 text-sm transition ${
                        selectedModelId === model.id
                          ? 'border-sky-500/50 bg-sky-500/10'
                          : 'border-slate-800 bg-slate-800/40'
                      }`}
                    >
                      <button
                        className="flex-1 truncate text-left"
                        onClick={() => onSelectModel(model.id)}
                      >
                        {model.name}
                      </button>
                      <button
                        className="ml-2 text-slate-500 transition hover:text-red-400"
                        onClick={() => onRemoveModel(model.id)}
                        aria-label="Remove model"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {activeTab === 'print' && (
          <div className="space-y-5">
            <section>
              <SectionLabel>Layer</SectionLabel>
              <NumberField
                label="Layer height"
                unit="mm"
                value={printSettings.layerHeight}
                min={0.01}
                max={0.2}
                step={0.01}
                onChange={(v) => set('layerHeight', v)}
              />
              <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
                Exposure, lift &amp; bottom-layer timings are set per printer
                in the slice preview.
              </p>
            </section>

            <section>
              <SectionLabel>Build Volume</SectionLabel>
              <div className="space-y-2.5">
                <NumberField
                  label="Bed width"
                  unit="mm"
                  value={printSettings.bedWidth}
                  min={20}
                  max={500}
                  step={1}
                  onChange={(v) => set('bedWidth', v)}
                />
                <NumberField
                  label="Bed depth"
                  unit="mm"
                  value={printSettings.bedDepth}
                  min={20}
                  max={500}
                  step={1}
                  onChange={(v) => set('bedDepth', v)}
                />
              </div>
            </section>
          </div>
        )}

        {activeTab === 'supports' && (
          <div className="space-y-5">
            <section>
              <label className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-800/40 px-3 py-2.5">
                <span className="text-sm">Show supports</span>
                <button
                  role="switch"
                  aria-checked={showSupports}
                  onClick={() => onToggleSupports(!showSupports)}
                  className={`relative h-5 w-9 rounded-full transition ${
                    showSupports ? 'bg-sky-500' : 'bg-slate-600'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition ${
                      showSupports ? 'left-[18px]' : 'left-0.5'
                    }`}
                  />
                </button>
              </label>
            </section>

            <section>
              <SectionLabel>Support Shape</SectionLabel>
              <div className="grid grid-cols-2 gap-1.5">
                {supportStyles.map((s) => (
                  <button
                    key={s.value}
                    onClick={() =>
                      onChangePrintSettings({
                        ...printSettings,
                        supportStyle: s.value,
                      })
                    }
                    className={`rounded-lg border py-2 text-xs font-medium transition ${
                      (printSettings.supportStyle ?? 'standard') === s.value
                        ? 'border-sky-500/50 bg-sky-500/10 text-sky-300'
                        : 'border-slate-800 bg-slate-800/40 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </section>

            <section>
              <SectionLabel>Geometry</SectionLabel>
              <div className="space-y-3">
                <SliderField
                  label="Density"
                  value={printSettings.supportDensity}
                  min={10}
                  max={50}
                  step={5}
                  display={`${printSettings.supportDensity}%`}
                  onChange={(v) => set('supportDensity', v)}
                />
                <SliderField
                  label="Pillar diameter"
                  value={printSettings.supportDiameter}
                  min={0.2}
                  max={2}
                  step={0.1}
                  display={`${printSettings.supportDiameter.toFixed(1)} mm`}
                  onChange={(v) => set('supportDiameter', v)}
                />
                <SliderField
                  label="Tip diameter"
                  value={printSettings.supportTipDiameter}
                  min={0.1}
                  max={1}
                  step={0.05}
                  display={`${printSettings.supportTipDiameter.toFixed(2)} mm`}
                  onChange={(v) => set('supportTipDiameter', v)}
                />
                <SliderField
                  label="Contact depth"
                  value={printSettings.supportContactDepth}
                  min={0.1}
                  max={0.5}
                  step={0.05}
                  display={`${printSettings.supportContactDepth.toFixed(2)} mm`}
                  onChange={(v) => set('supportContactDepth', v)}
                />
                <SliderField
                  label="Overhang angle"
                  value={printSettings.overhangAngle}
                  min={30}
                  max={70}
                  step={5}
                  display={`${printSettings.overhangAngle}°`}
                  onChange={(v) => set('overhangAngle', v)}
                />
              </div>
            </section>
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="space-y-2 border-t border-slate-800 p-4">
        <button
          onClick={onPrint}
          disabled={isProcessing || models.length === 0}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-sky-500 py-2.5 text-sm font-semibold text-white shadow-lg shadow-sky-500/20 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400 disabled:shadow-none"
        >
          {isProcessing ? (
            <>
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
              Processing…
            </>
          ) : (
            <>
              <Layers className="h-4 w-4" />
              Slice &amp; Preview
            </>
          )}
        </button>
        <div className="flex gap-2">
          <button
            onClick={onSaveProject}
            disabled={models.length === 0}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 py-2 text-sm font-medium text-slate-300 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Save className="h-4 w-4" />
            Save
          </button>
          <button
            onClick={() => loadInputRef.current?.click()}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 py-2 text-sm font-medium text-slate-300 transition hover:bg-slate-700"
          >
            <FolderOpen className="h-4 w-4" />
            Load
          </button>
          <input
            ref={loadInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file && onLoadProject) onLoadProject(file);
              e.target.value = '';
            }}
          />
        </div>
      </div>
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
      {children}
    </h3>
  );
}

function NumberField({
  label,
  unit,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  unit?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3">
      <span className="text-sm text-slate-300">{label}</span>
      <div className="relative">
        <input
          type="number"
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={(e) => {
            const v = parseFloat(e.target.value);
            if (!isNaN(v)) onChange(v);
          }}
          className="w-28 rounded-md border border-slate-700 bg-slate-800 py-1.5 pl-2.5 pr-9 text-right text-sm text-white outline-none transition focus:border-sky-500 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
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

function SliderField({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-sm text-slate-300">{label}</span>
        <span className="text-xs text-sky-300 tabular-nums">{display}</span>
      </div>
      <input
        type="range"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-slate-700 accent-sky-500"
      />
    </div>
  );
}
