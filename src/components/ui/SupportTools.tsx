'use client';

import { useState, useEffect } from 'react';
import { SupportStyle, PrintSettings } from '@/types';

interface SupportToolsProps {
  isActive: boolean;
  supportStyle: SupportStyle;
  onChangeStyle: (style: SupportStyle) => void;
  supportDiameter: number;
  onChangeSupportDiameter: (value: number) => void;
  supportTipDiameter: number;
  onChangeSupportTipDiameter: (value: number) => void;
  printSettings: PrintSettings;
  onChangePrintSettings: (settings: PrintSettings) => void;
}

export default function SupportTools({
  isActive,
  supportStyle,
  onChangeStyle,
  supportDiameter,
  onChangeSupportDiameter,
  supportTipDiameter,
  onChangeSupportTipDiameter,
  printSettings,
  onChangePrintSettings,
}: SupportToolsProps) {
  // Local state for input values to ensure controlled components work properly
  const [localStyle, setLocalStyle] = useState<SupportStyle>(supportStyle);
  const [localDiameter, setLocalDiameter] = useState<number>(supportDiameter);
  const [localTipDiameter, setLocalTipDiameter] =
    useState<number>(supportTipDiameter);
  const [inputError, setInputError] = useState<string | null>(null);

  // Sync local state with parent props when they change
  useEffect(() => {
    setLocalStyle(supportStyle);
  }, [supportStyle]);

  useEffect(() => {
    setLocalDiameter(supportDiameter);
  }, [supportDiameter]);

  useEffect(() => {
    setLocalTipDiameter(supportTipDiameter);
  }, [supportTipDiameter]);

  // Validate and update support style
  const handleStyleChange = (style: SupportStyle) => {
    setLocalStyle(style);
    onChangeStyle(style);
    onChangePrintSettings({
      ...printSettings,
      supportStyle: style,
    });
  };

  // Validate and update support diameter
  const handleDiameterChange = (value: string) => {
    const numValue = parseFloat(value);
    setLocalDiameter(numValue);

    // Validate numeric input
    if (isNaN(numValue)) {
      setInputError('Please enter a valid number');
      return;
    }

    // Validate range
    if (numValue < 0.2 || numValue > 2.0) {
      setInputError('Diameter must be between 0.2mm and 2.0mm');
      return;
    }

    // Clear previous errors and update parent component
    setInputError(null);
    onChangeSupportDiameter(numValue);
    onChangePrintSettings({
      ...printSettings,
      supportDiameter: numValue,
    });
  };

  // Validate and update tip diameter
  const handleTipDiameterChange = (value: string) => {
    const numValue = parseFloat(value);
    setLocalTipDiameter(numValue);

    // Validate numeric input
    if (isNaN(numValue)) {
      setInputError('Please enter a valid number');
      return;
    }

    // Validate range
    if (numValue < 0.1 || numValue > 1.0) {
      setInputError('Tip diameter must be between 0.1mm and 1.0mm');
      return;
    }

    // Validate that tip is not larger than main diameter
    if (numValue > localDiameter) {
      setInputError('Tip diameter cannot be larger than main diameter');
      return;
    }

    // Clear previous errors and update parent component
    setInputError(null);
    onChangeSupportTipDiameter(numValue);
    onChangePrintSettings({
      ...printSettings,
      supportTipDiameter: numValue,
    });
  };

  if (!isActive) return null;

  return (
    <div className="absolute left-1/2 transform -translate-x-1/2 bottom-4 bg-gray-800 text-white p-3 rounded-lg shadow-lg z-10">
      <div className="flex flex-col">
        <div className="text-center mb-2 font-medium">
          Support Placement Tool
        </div>

        <div className="flex space-x-2 mb-3">
          <div className="flex items-center">
            <span className="text-sm mr-2">Style:</span>
            <select
              className="bg-gray-700 border-none rounded p-1 text-sm"
              value={localStyle}
              onChange={(e) =>
                handleStyleChange(e.target.value as SupportStyle)
              }
            >
              <option value="standard">Standard</option>
              <option value="conical">Conical</option>
              <option value="tree">Tree</option>
              <option value="skate">Skate</option>
            </select>
          </div>

          <div className="flex items-center">
            <span className="text-sm mr-2">Ø:</span>
            <input
              type="number"
              min="0.2"
              max="2.0"
              step="0.1"
              value={localDiameter}
              onChange={(e) => handleDiameterChange(e.target.value)}
              className="w-16 bg-gray-700 border-none rounded p-1 text-sm"
            />
            <span className="text-sm ml-1">mm</span>
          </div>

          <div className="flex items-center">
            <span className="text-sm mr-2">Tip Ø:</span>
            <input
              type="number"
              min="0.1"
              max="1.0"
              step="0.05"
              value={localTipDiameter}
              onChange={(e) => handleTipDiameterChange(e.target.value)}
              className="w-16 bg-gray-700 border-none rounded p-1 text-sm"
            />
            <span className="text-sm ml-1">mm</span>
          </div>
        </div>

        {inputError && (
          <div className="text-xs text-center text-red-400 mb-2">
            {inputError}
          </div>
        )}

        <div className="text-xs text-center text-gray-400">
          Click on model surface to place support. Right-click to cancel.
        </div>
      </div>
    </div>
  );
}
