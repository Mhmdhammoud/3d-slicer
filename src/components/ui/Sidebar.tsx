'use client';

import { useState } from 'react';
import { Model3D, PrintSettings, SupportStyle } from '@/types';
import { sampleModels } from '@/utils/modelUtils';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';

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
}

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
}: SidebarProps) {
  const [activeTab, setActiveTab] = useState<
    'models' | 'settings' | 'advanced'
  >('models');

  const handleSettingsChange = (key: keyof PrintSettings, value: number) => {
    onChangePrintSettings({
      ...printSettings,
      [key]: value,
    });
  };

  const handleSupportStyleChange = (style: SupportStyle) => {
    onChangePrintSettings({
      ...printSettings,
      supportStyle: style,
    });
  };

  return (
    <div className="w-80 bg-gray-800 text-white p-4 flex flex-col h-full">
      <h2 className="text-xl font-bold mb-4">3D Slicer</h2>

      <div className="flex mb-4">
        <button
          className={`flex-1 py-2 ${
            activeTab === 'models' ? 'bg-blue-600' : 'bg-gray-700'
          }`}
          onClick={() => setActiveTab('models')}
        >
          Models
        </button>
        <button
          className={`flex-1 py-2 ${
            activeTab === 'settings' ? 'bg-blue-600' : 'bg-gray-700'
          }`}
          onClick={() => setActiveTab('settings')}
        >
          Settings
        </button>
        <button
          className={`flex-1 py-2 ${
            activeTab === 'advanced' ? 'bg-blue-600' : 'bg-gray-700'
          }`}
          onClick={() => setActiveTab('advanced')}
        >
          Advanced
        </button>
      </div>

      {activeTab === 'models' && (
        <div className="flex-1 overflow-y-auto">
          <h3 className="text-lg font-semibold mb-2">Available Models</h3>

          <div className="space-y-2 mb-4">
            {sampleModels.map((model) => (
              <button
                key={model.id}
                className="block w-full text-left p-2 bg-gray-700 hover:bg-gray-600 rounded"
                onClick={() =>
                  onAddModel({ ...model, id: `${model.id}-${Date.now()}` })
                }
              >
                {model.name}
              </button>
            ))}
          </div>

          <div className="mb-4 p-2 bg-gray-700 rounded">
            <h4 className="font-medium mb-2">Import Model</h4>
            <button className="w-full p-2 bg-blue-600 hover:bg-blue-500 rounded">
              Upload STL File
            </button>
          </div>

          <h3 className="text-lg font-semibold mb-2">Scene Models</h3>

          <div className="space-y-2">
            {models.map((model) => (
              <div
                key={model.id}
                className={`p-2 rounded flex justify-between items-center ${
                  selectedModelId === model.id ? 'bg-blue-700' : 'bg-gray-700'
                }`}
              >
                <span
                  className="cursor-pointer flex-1"
                  onClick={() => onSelectModel(model.id)}
                >
                  {model.name}
                </span>
                <button
                  className="text-red-400 hover:text-red-300"
                  onClick={() => onRemoveModel(model.id)}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>

          {models.length === 0 && (
            <div className="text-gray-400 text-center p-4">
              No models in scene. Add a model from the list above.
            </div>
          )}
        </div>
      )}

      {activeTab === 'settings' && (
        <div className="flex-1 overflow-y-auto">
          <h3 className="text-lg font-semibold mb-4">Print Settings</h3>

          <Accordion type="multiple" className="space-y-2">
            {/* Layer Settings */}
            <AccordionItem
              value="layer-settings"
              className="border border-gray-700 rounded-md"
            >
              <AccordionTrigger className="px-3 py-2 hover:bg-gray-700 rounded-t-md">
                Layer Settings
              </AccordionTrigger>
              <AccordionContent className="px-3 py-2 space-y-4">
                <div>
                  <label className="block mb-1">Layer Height (mm)</label>
                  <input
                    type="number"
                    min="0.05"
                    max="0.4"
                    step="0.05"
                    value={printSettings.layerHeight}
                    onChange={(e) =>
                      handleSettingsChange(
                        'layerHeight',
                        parseFloat(e.target.value)
                      )
                    }
                    className="w-full p-2 bg-gray-700 rounded text-white"
                  />
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* Infill Settings */}
            <AccordionItem
              value="infill-settings"
              className="border border-gray-700 rounded-md"
            >
              <AccordionTrigger className="px-3 py-2 hover:bg-gray-700 rounded-t-md">
                Infill Settings
              </AccordionTrigger>
              <AccordionContent className="px-3 py-2 space-y-4">
                <div>
                  <label className="block mb-1">Infill Density (%)</label>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="5"
                    value={printSettings.infillDensity}
                    onChange={(e) =>
                      handleSettingsChange(
                        'infillDensity',
                        parseInt(e.target.value)
                      )
                    }
                    className="w-full"
                  />
                  <div className="flex justify-between text-sm">
                    <span>0%</span>
                    <span>{printSettings.infillDensity}%</span>
                    <span>100%</span>
                  </div>
                </div>

                <div>
                  <label className="block mb-1">Infill Pattern</label>
                  <select
                    className="w-full p-2 bg-gray-700 rounded text-white"
                    value={printSettings.infillPattern || 'grid'}
                    onChange={(e) =>
                      onChangePrintSettings({
                        ...printSettings,
                        infillPattern: e.target.value as
                          | 'grid'
                          | 'triangular'
                          | 'honeycomb'
                          | 'concentric',
                      })
                    }
                  >
                    <option value="grid">Grid</option>
                    <option value="triangular">Triangular</option>
                    <option value="honeycomb">Honeycomb</option>
                    <option value="concentric">Concentric</option>
                  </select>
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* Support Settings */}
            <AccordionItem
              value="support-settings"
              className="border border-gray-700 rounded-md"
            >
              <AccordionTrigger className="px-3 py-2 hover:bg-gray-700 rounded-t-md">
                Support Settings
              </AccordionTrigger>
              <AccordionContent className="px-3 py-2 space-y-4">
                <div className="flex items-center mb-2">
                  <input
                    type="checkbox"
                    id="showSupports"
                    checked={showSupports}
                    onChange={(e) => onToggleSupports(e.target.checked)}
                    className="mr-2"
                  />
                  <label htmlFor="showSupports">Show Supports</label>
                </div>

                <div>
                  <label className="block mb-1">Support Style</label>
                  <select
                    className="w-full p-2 bg-gray-700 rounded text-white mb-3"
                    value={printSettings.supportStyle || 'standard'}
                    onChange={(e) =>
                      handleSupportStyleChange(e.target.value as SupportStyle)
                    }
                  >
                    <option value="standard">Standard</option>
                    <option value="conical">Conical</option>
                    <option value="tree">Tree</option>
                    <option value="skate">Skate</option>
                  </select>
                </div>

                <div>
                  <label className="block mb-1">Support Density (%)</label>
                  <input
                    type="range"
                    min="10"
                    max="50"
                    step="5"
                    value={printSettings.supportDensity}
                    onChange={(e) =>
                      handleSettingsChange(
                        'supportDensity',
                        parseInt(e.target.value)
                      )
                    }
                    className="w-full"
                  />
                  <div className="flex justify-between text-sm">
                    <span>10%</span>
                    <span>{printSettings.supportDensity}%</span>
                    <span>50%</span>
                  </div>
                </div>

                <div>
                  <label className="block mb-1">Support Diameter (mm)</label>
                  <input
                    type="range"
                    min="0.2"
                    max="2.0"
                    step="0.1"
                    value={printSettings.supportDiameter}
                    onChange={(e) =>
                      handleSettingsChange(
                        'supportDiameter',
                        parseFloat(e.target.value)
                      )
                    }
                    className="w-full"
                  />
                  <div className="flex justify-between text-sm">
                    <span>0.2mm</span>
                    <span>{printSettings.supportDiameter}mm</span>
                    <span>2.0mm</span>
                  </div>
                </div>

                <div>
                  <label className="block mb-1">
                    Support Tip Diameter (mm)
                  </label>
                  <input
                    type="range"
                    min="0.1"
                    max="1.0"
                    step="0.05"
                    value={printSettings.supportTipDiameter}
                    onChange={(e) =>
                      handleSettingsChange(
                        'supportTipDiameter',
                        parseFloat(e.target.value)
                      )
                    }
                    className="w-full"
                  />
                  <div className="flex justify-between text-sm">
                    <span>0.1mm</span>
                    <span>{printSettings.supportTipDiameter}mm</span>
                    <span>1.0mm</span>
                  </div>
                </div>

                <div>
                  <label className="block mb-1">Contact Depth (mm)</label>
                  <input
                    type="range"
                    min="0.1"
                    max="0.5"
                    step="0.05"
                    value={printSettings.supportContactDepth}
                    onChange={(e) =>
                      handleSettingsChange(
                        'supportContactDepth',
                        parseFloat(e.target.value)
                      )
                    }
                    className="w-full"
                  />
                  <div className="flex justify-between text-sm">
                    <span>0.1mm</span>
                    <span>{printSettings.supportContactDepth}mm</span>
                    <span>0.5mm</span>
                  </div>
                </div>

                <div>
                  <label className="block mb-1">Overhang Angle (°)</label>
                  <input
                    type="range"
                    min="30"
                    max="70"
                    step="5"
                    value={printSettings.overhangAngle}
                    onChange={(e) =>
                      handleSettingsChange(
                        'overhangAngle',
                        parseInt(e.target.value)
                      )
                    }
                    className="w-full"
                  />
                  <div className="flex justify-between text-sm">
                    <span>30°</span>
                    <span>{printSettings.overhangAngle}°</span>
                    <span>70°</span>
                  </div>
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* Printer Settings */}
            <AccordionItem
              value="printer-settings"
              className="border border-gray-700 rounded-md"
            >
              <AccordionTrigger className="px-3 py-2 hover:bg-gray-700 rounded-t-md">
                Printer Settings
              </AccordionTrigger>
              <AccordionContent className="px-3 py-2 space-y-4">
                <div>
                  <label className="block mb-1">Print Speed (mm/s)</label>
                  <input
                    type="number"
                    min="10"
                    max="150"
                    step="5"
                    value={printSettings.printSpeed}
                    onChange={(e) =>
                      handleSettingsChange(
                        'printSpeed',
                        parseInt(e.target.value)
                      )
                    }
                    className="w-full p-2 bg-gray-700 rounded text-white"
                  />
                </div>

                <div>
                  <label className="block mb-1">Temperature (°C)</label>
                  <input
                    type="number"
                    min="180"
                    max="250"
                    step="5"
                    value={printSettings.temperature}
                    onChange={(e) =>
                      handleSettingsChange(
                        'temperature',
                        parseInt(e.target.value)
                      )
                    }
                    className="w-full p-2 bg-gray-700 rounded text-white"
                  />
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* Build Plate Settings */}
            <AccordionItem
              value="buildplate-settings"
              className="border border-gray-700 rounded-md"
            >
              <AccordionTrigger className="px-3 py-2 hover:bg-gray-700 rounded-t-md">
                Build Plate Settings
              </AccordionTrigger>
              <AccordionContent className="px-3 py-2 space-y-4">
                <div>
                  <label className="block mb-1">Bed Width (mm)</label>
                  <input
                    type="number"
                    min="100"
                    max="500"
                    step="10"
                    value={printSettings.bedWidth}
                    onChange={(e) =>
                      handleSettingsChange('bedWidth', parseInt(e.target.value))
                    }
                    className="w-full p-2 bg-gray-700 rounded text-white"
                  />
                </div>

                <div>
                  <label className="block mb-1">Bed Depth (mm)</label>
                  <input
                    type="number"
                    min="100"
                    max="500"
                    step="10"
                    value={printSettings.bedDepth}
                    onChange={(e) =>
                      handleSettingsChange('bedDepth', parseInt(e.target.value))
                    }
                    className="w-full p-2 bg-gray-700 rounded text-white"
                  />
                </div>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
      )}

      {activeTab === 'advanced' && (
        <div className="flex-1 overflow-y-auto">
          <h3 className="text-lg font-semibold mb-4">Advanced Settings</h3>

          <Accordion type="multiple" className="space-y-2">
            {/* Quality Settings */}
            <AccordionItem
              value="quality-settings"
              className="border border-gray-700 rounded-md"
            >
              <AccordionTrigger className="px-3 py-2 hover:bg-gray-700 rounded-t-md">
                Quality Settings
              </AccordionTrigger>
              <AccordionContent className="px-3 py-2 space-y-4">
                <div className="flex justify-between">
                  <label>Wall Thickness</label>
                  <input
                    type="number"
                    min="0.8"
                    max="2.0"
                    step="0.4"
                    value="1.2"
                    className="w-20 p-1 bg-gray-600 rounded text-white"
                  />
                </div>
                <div className="flex justify-between">
                  <label>Wall Count</label>
                  <input
                    type="number"
                    min="1"
                    max="5"
                    step="1"
                    value="3"
                    className="w-20 p-1 bg-gray-600 rounded text-white"
                  />
                </div>
                <div className="flex justify-between">
                  <label>Top/Bottom Layers</label>
                  <input
                    type="number"
                    min="3"
                    max="10"
                    step="1"
                    value="4"
                    className="w-20 p-1 bg-gray-600 rounded text-white"
                  />
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* Adhesion Settings */}
            <AccordionItem
              value="adhesion-settings"
              className="border border-gray-700 rounded-md"
            >
              <AccordionTrigger className="px-3 py-2 hover:bg-gray-700 rounded-t-md">
                Adhesion Settings
              </AccordionTrigger>
              <AccordionContent className="px-3 py-2 space-y-4">
                <div>
                  <select className="w-full p-2 bg-gray-600 rounded">
                    <option value="none">None</option>
                    <option value="skirt">Skirt</option>
                    <option value="brim">Brim</option>
                    <option value="raft">Raft</option>
                  </select>
                </div>
                <div className="flex justify-between">
                  <label>Brim Width</label>
                  <input
                    type="number"
                    min="3"
                    max="20"
                    step="1"
                    value="8"
                    className="w-20 p-1 bg-gray-600 rounded text-white"
                  />
                </div>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
      )}

      <div className="mt-4 space-y-2">
        <button
          className={`w-full p-3 rounded font-bold ${
            isProcessing
              ? 'bg-gray-500 cursor-not-allowed'
              : 'bg-green-600 hover:bg-green-500'
          }`}
          onClick={onPrint}
          disabled={isProcessing}
        >
          {isProcessing ? 'Processing...' : 'Slice & Preview'}
        </button>
        <button
          className="w-full bg-blue-600 hover:bg-blue-500 p-3 rounded font-semibold"
          disabled={models.length === 0}
        >
          Save Project
        </button>
        <button className="flex-1 bg-gray-700 hover:bg-gray-600 p-2 rounded font-semibold">
          Reset Settings
        </button>
      </div>
    </div>
  );
}
