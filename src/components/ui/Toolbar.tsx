'use client';

import { useState } from 'react';

interface ToolbarProps {
  selectedModelId: string | null;
  transformMode: 'translate' | 'rotate' | 'scale';
  onChangeTransformMode: (mode: 'translate' | 'rotate' | 'scale') => void;
  onDuplicate: () => void;
  onCenter: () => void;
  onLayFlat: () => void;
  useAdvancedScene?: boolean;
  onToggleSceneMode?: () => void;
}

export default function Toolbar({
  selectedModelId,
  transformMode,
  onChangeTransformMode,
  onDuplicate,
  onCenter,
  onLayFlat,
  useAdvancedScene = false,
  onToggleSceneMode,
}: ToolbarProps) {
  const [showHelp, setShowHelp] = useState(false);

  return (
    <div className="bg-gray-800 text-white p-2 flex gap-2 relative">
      <div className="flex-1 flex gap-2">
        <button
          className={`p-2 rounded ${
            transformMode === 'translate' ? 'bg-blue-600' : 'bg-gray-700'
          }`}
          onClick={() => onChangeTransformMode('translate')}
          disabled={!selectedModelId || useAdvancedScene}
        >
          Move
        </button>
        <button
          className={`p-2 rounded ${
            transformMode === 'rotate' ? 'bg-blue-600' : 'bg-gray-700'
          }`}
          onClick={() => onChangeTransformMode('rotate')}
          disabled={!selectedModelId || useAdvancedScene}
        >
          Rotate
        </button>
        <button
          className={`p-2 rounded ${
            transformMode === 'scale' ? 'bg-blue-600' : 'bg-gray-700'
          }`}
          onClick={() => onChangeTransformMode('scale')}
          disabled={!selectedModelId || useAdvancedScene}
        >
          Scale
        </button>

        {onToggleSceneMode && (
          <button
            className={`p-2 rounded ${
              useAdvancedScene ? 'bg-green-600' : 'bg-gray-700'
            }`}
            onClick={onToggleSceneMode}
          >
            {useAdvancedScene ? 'Simple Mode' : 'Advanced Mode'}
          </button>
        )}
      </div>

      <div className="flex gap-2">
        <button
          className="p-2 rounded bg-gray-700 hover:bg-gray-600 disabled:opacity-50 disabled:hover:bg-gray-700"
          onClick={onDuplicate}
          disabled={!selectedModelId || useAdvancedScene}
        >
          Duplicate
        </button>
        <button
          className="p-2 rounded bg-gray-700 hover:bg-gray-600 disabled:opacity-50 disabled:hover:bg-gray-700"
          onClick={onCenter}
          disabled={!selectedModelId || useAdvancedScene}
        >
          Center
        </button>
        <button
          className="p-2 rounded bg-gray-700 hover:bg-gray-600 disabled:opacity-50 disabled:hover:bg-gray-700"
          onClick={onLayFlat}
          disabled={!selectedModelId || useAdvancedScene}
        >
          Lay Flat
        </button>

        <button
          className="p-2 rounded bg-gray-700 hover:bg-gray-600"
          onClick={() => setShowHelp(!showHelp)}
        >
          ?
        </button>
      </div>

      {showHelp && (
        <div className="absolute top-full right-0 mt-2 p-4 bg-gray-900 text-white rounded shadow-lg z-10 max-w-md">
          <h3 className="font-bold mb-2">How to use transform controls:</h3>
          <ul className="list-disc pl-5 space-y-1 mb-3">
            <li>
              <b>Trackpad users:</b> Click and drag on the colored handles
            </li>
            <li>
              <b>Move mode:</b> Drag the{' '}
              <span className="text-red-400">red</span>,{' '}
              <span className="text-green-400">green</span>, or{' '}
              <span className="text-blue-400">blue</span> arrows
            </li>
            <li>
              <b>Rotate mode:</b> Drag the colored rings around the model
            </li>
            <li>
              <b>Scale mode:</b> Drag the colored squares at the end of each
              axis
            </li>
            <li>
              <b>Tip for trackpad:</b> Try clicking directly on the colored
              handles and making slow, deliberate movements
            </li>
          </ul>

          <h4 className="font-bold mb-1">
            Keyboard Controls (when model is selected):
          </h4>
          <ul className="list-disc pl-5 space-y-1">
            <li>
              <b>Arrow keys:</b> Move/rotate in X and Y axes
            </li>
            <li>
              <b>Comma (,) / Period (.):</b> Move/rotate in Z axis
            </li>
            <li>
              <b>Up/Down:</b> Uniform scale (in Scale mode)
            </li>
            <li>
              <b>Alternative:</b> Use Center and Lay Flat buttons for quick
              positioning
            </li>
          </ul>

          {useAdvancedScene && (
            <div className="mt-2 pt-2 border-t border-gray-700">
              <h4 className="font-bold mb-1">Advanced Mode:</h4>
              <p>
                Advanced mode provides additional features like support
                creation, object groups, and more sophisticated manipulation
                tools.
              </p>
            </div>
          )}

          <button
            onClick={() => setShowHelp(false)}
            className="mt-3 px-3 py-1 bg-blue-600 rounded hover:bg-blue-500"
          >
            Close
          </button>
        </div>
      )}
    </div>
  );
}
