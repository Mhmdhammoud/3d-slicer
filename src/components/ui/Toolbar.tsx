'use client';

import { useState } from 'react';
import { useSceneStore } from '@/lib/store';
import {
  Move,
  RotateCw,
  Maximize2,
  Crosshair,
  AlignStartVertical,
  HelpCircle,
} from 'lucide-react';

type TransformMode = 'translate' | 'rotate' | 'scale';

const transformTools: {
  id: TransformMode;
  label: string;
  hint: string;
  icon: React.ReactNode;
}[] = [
  {
    id: 'translate',
    label: 'Move',
    hint: 'Move the selected object (G)',
    icon: <Move className="h-4 w-4" />,
  },
  {
    id: 'rotate',
    label: 'Rotate',
    hint: 'Rotate the selected object (R)',
    icon: <RotateCw className="h-4 w-4" />,
  },
  {
    id: 'scale',
    label: 'Scale',
    hint: 'Scale the selected object (S)',
    icon: <Maximize2 className="h-4 w-4" />,
  },
];

export default function Toolbar() {
  const [showHelp, setShowHelp] = useState(false);
  const {
    selectedModelId,
    transformMode,
    setTransformMode,
    centerSelectedObject,
    layFlatSelectedObject,
  } = useSceneStore();

  const hasSelection = !!selectedModelId;

  return (
    <div className="relative z-20 flex items-center justify-between border-b border-slate-800 bg-slate-900/80 px-3 py-2 backdrop-blur">
      {/* Transform tools (segmented) */}
      <div className="flex items-center gap-1 rounded-lg bg-slate-800/70 p-1">
        {transformTools.map((tool) => {
          const active = transformMode === tool.id;
          return (
            <Tip key={tool.id} label={tool.hint}>
              <button
                onClick={() => setTransformMode(tool.id)}
                disabled={!hasSelection}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
                  active
                    ? 'bg-sky-500 text-white shadow'
                    : 'text-slate-300 hover:bg-slate-700 hover:text-white'
                }`}
              >
                {tool.icon}
                {tool.label}
              </button>
            </Tip>
          );
        })}
      </div>

      {/* Object actions */}
      <div className="flex items-center gap-1.5">
        <ActionButton
          label="Center"
          hint="Center the selected object on the build plate"
          disabled={!hasSelection}
          onClick={centerSelectedObject}
          icon={<Crosshair className="h-4 w-4" />}
        />
        <ActionButton
          label="Lay Flat"
          hint="Reset rotation to lay the object flat"
          disabled={!hasSelection}
          onClick={layFlatSelectedObject}
          icon={<AlignStartVertical className="h-4 w-4" />}
        />
        <Tip label="Help & shortcuts">
          <button
            onClick={() => setShowHelp((v) => !v)}
            className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-700 bg-slate-800 text-slate-300 transition hover:bg-slate-700 hover:text-white"
          >
            <HelpCircle className="h-4 w-4" />
          </button>
        </Tip>
      </div>

      {showHelp && (
        <div className="absolute right-3 top-full z-30 mt-2 w-80 rounded-xl border border-slate-700 bg-slate-900 p-4 text-sm text-slate-300 shadow-2xl">
          <h3 className="mb-2 font-semibold text-white">Transform controls</h3>
          <ul className="space-y-1.5 text-xs">
            <li>• Click a model in the scene to select it</li>
            <li>• <span className="text-slate-200">Move / Rotate / Scale</span> set the active tool</li>
            <li>• Drag the colored handles on the model to transform</li>
            <li>• Arrow keys move/rotate; <span className="text-slate-200">, .</span> for the Z axis</li>
            <li>• Hold <span className="text-slate-200">⌘ / Ctrl</span> and click to multi-select</li>
          </ul>
          <button
            onClick={() => setShowHelp(false)}
            className="mt-3 w-full rounded-md bg-sky-500 py-1.5 text-xs font-medium text-white transition hover:bg-sky-400"
          >
            Got it
          </button>
        </div>
      )}
    </div>
  );
}

function ActionButton({
  label,
  hint,
  icon,
  disabled,
  onClick,
}: {
  label: string;
  hint: string;
  icon: React.ReactNode;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Tip label={hint}>
      <button
        onClick={onClick}
        disabled={disabled}
        className="flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-700 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
      >
        {icon}
        {label}
      </button>
    </Tip>
  );
}

// Lightweight hover tooltip shown below the wrapped control.
function Tip({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="group relative flex">
      {children}
      <span className="pointer-events-none absolute left-1/2 top-full z-30 mt-2 -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-100 opacity-0 shadow-lg ring-1 ring-slate-700 transition-opacity duration-150 group-hover:opacity-100">
        {label}
      </span>
    </div>
  );
}
