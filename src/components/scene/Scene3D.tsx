'use client';

import { useRef, useState, useEffect } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Grid, PerspectiveCamera } from '@react-three/drei';
import PrinterBed from './PrinterBed';
import ModelObject from './ModelObject';
import { Model3D, PrintSettings, ManualSupport, SupportStyle } from '@/types';
import { defaultPrintSettings, calculateBasePoint } from '@/utils/modelUtils';
import * as THREE from 'three';
import useSpaceMouse from '@/hooks/useSpaceMouse';
import SpaceMouseHelp from '../ui/SpaceMouseHelp';
import SupportTools from '../ui/SupportTools';

interface Scene3DProps {
  models: Model3D[];
  onModelUpdate?: (updatedModels: Model3D[]) => void;
  showSupports?: boolean;
  printSettings?: PrintSettings;
  transformMode?: 'translate' | 'rotate' | 'scale';
  selectedModelId: string | null;
  onSelectModel: (id: string) => void;
  onCenter: (id: string) => void;
  onLayFlat: (id: string) => void;
}

export default function Scene3D({
  models,
  onModelUpdate,
  showSupports = true,
  printSettings = defaultPrintSettings,
  transformMode = 'translate',
  selectedModelId,
  onSelectModel,
  onCenter,
  onLayFlat,
}: Scene3DProps) {
  const cameraRef = useRef<THREE.PerspectiveCamera>(null);
  const { isConnected, deviceName } = useSpaceMouse(cameraRef);
  const [isSupportMode, setIsSupportMode] = useState(false);
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [supportStyle, setSupportStyle] = useState<SupportStyle>(
    printSettings.supportStyle || 'conical'
  );
  const [localSupportDiameter, setLocalSupportDiameter] = useState(
    printSettings.supportDiameter
  );
  const [localSupportTipDiameter, setLocalSupportTipDiameter] = useState(
    printSettings.supportTipDiameter
  );
  const [localPrintSettings, setLocalPrintSettings] =
    useState<PrintSettings>(printSettings);
  const [notification, setNotification] = useState<string | null>(null);

  // Monitor Control key for multi-select
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey) {
        // Use Control key only for multi-select, even on Mac
        document.body.classList.add('multi-select-active');
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (!e.ctrlKey) {
        document.body.classList.remove('multi-select-active');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  // Sync local print settings with parent props
  useEffect(() => {
    setLocalPrintSettings(printSettings);
    setLocalSupportDiameter(printSettings.supportDiameter);
    setLocalSupportTipDiameter(printSettings.supportTipDiameter);
  }, [printSettings]);

  // Clear notification after timeout
  useEffect(() => {
    if (notification) {
      const timer = setTimeout(() => {
        setNotification(null);
      }, 3000);

      return () => {
        clearTimeout(timer);
      };
    }
  }, [notification]);

  // Ensure model stays on build plate
  const enforceBuildPlateConstraints = (model: Model3D): Model3D => {
    // Create a copy of the model to modify
    const updatedModel = { ...model };

    // Get model's bounding box to calculate height
    // This would normally be calculated by examining the actual model geometry
    // For this example, we'll use a simple approach
    const minHeight = 0; // Minimum height is the build plate

    // Ensure model doesn't go below build plate
    if (updatedModel.position[1] < minHeight) {
      updatedModel.position = [
        updatedModel.position[0],
        minHeight,
        updatedModel.position[2],
      ];
    }

    return updatedModel;
  };

  const handleModelSelect = (id: string) => {
    // Don't select models in support placement mode
    if (isSupportMode && selectedModelId) {
      // In support mode, clicking the model adds a support
      handleAddSupport(id);
      return;
    }

    // In selection mode, use multi-select behavior automatically
    if (isSelectionMode) {
      // Only call onSelectModel, which will update selectedModelId
      // but also preserve previous selections if Ctrl is pressed
      onSelectModel(id);
      setNotification(`Selected: ${id}`);
      return;
    }

    // Normal selection behavior
    onSelectModel(id);
  };

  const handleModelMove = (id: string, position: [number, number, number]) => {
    if (!onModelUpdate) return;

    onModelUpdate(
      models.map((model) => {
        if (model.id === id) {
          // Apply the new position and ensure model stays on build plate
          const updatedModel = enforceBuildPlateConstraints({
            ...model,
            position,
          });
          return updatedModel;
        }
        return model;
      })
    );
  };

  const handleModelRotate = (
    id: string,
    rotation: [number, number, number]
  ) => {
    if (!onModelUpdate) return;
    onModelUpdate(
      models.map((model) => (model.id === id ? { ...model, rotation } : model))
    );
  };

  const handleModelScale = (id: string, scale: [number, number, number]) => {
    if (!onModelUpdate) return;
    onModelUpdate(
      models.map((model) => (model.id === id ? { ...model, scale } : model))
    );
  };

  const handleAddSupport = (modelId: string) => {
    if (!onModelUpdate) return;

    // In a real implementation, this would use the intersection point
    // For now, we'll simulate adding a support at a point on the model
    const targetModel = models.find((m) => m.id === modelId);
    if (!targetModel) return;

    // Create a random point on the model (simulating click position)
    // In a real implementation, this would be the exact clicked point
    const randomOffset = [
      (Math.random() - 0.5) * 2,
      Math.random() * 3 + 1,
      (Math.random() - 0.5) * 2,
    ];

    // Create a contact point by adding the offset to the model's position
    const contactPoint: [number, number, number] = [
      targetModel.position[0] + randomOffset[0],
      targetModel.position[1] + randomOffset[1],
      targetModel.position[2] + randomOffset[2],
    ];

    // Calculate base point (directly below contact point at bed level)
    const basePoint = calculateBasePoint(contactPoint, 0);

    // Create a new support
    const newSupport: ManualSupport = {
      id: `support-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      contactPoint,
      basePoint,
      diameter: printSettings.supportDiameter,
      tipDiameter: printSettings.supportTipDiameter,
      style: supportStyle,
    };

    // Add the support to the model
    onModelUpdate(
      models.map((model) => {
        if (model.id === modelId) {
          return {
            ...model,
            supports: [...(model.supports || []), newSupport],
          };
        }
        return model;
      })
    );
  };

  const toggleSupportMode = () => {
    setIsSupportMode(!isSupportMode);
  };

  const handleCanvasRightClick = (e: React.MouseEvent) => {
    // Exit support mode on right-click
    if (isSupportMode) {
      e.stopPropagation();
      setIsSupportMode(false);
    }
  };

  // Handlers for support tools that update print settings
  const handleSupportDiameterChange = (diameter: number) => {
    if (!onModelUpdate) return;

    setLocalSupportDiameter(diameter);

    // Create a copy of settings with the updated diameter
    const updatedSettings = {
      ...localPrintSettings,
      supportDiameter: diameter,
    };

    // Update local settings
    setLocalPrintSettings(updatedSettings);

    // Trigger an update in the parent component
    onModelUpdate([...models]);
  };

  const handleSupportTipDiameterChange = (tipDiameter: number) => {
    if (!onModelUpdate) return;

    setLocalSupportTipDiameter(tipDiameter);

    // Create a copy of settings with the updated tip diameter
    const updatedSettings = {
      ...localPrintSettings,
      supportTipDiameter: tipDiameter,
    };

    // Update local settings
    setLocalPrintSettings(updatedSettings);

    // Trigger an update in the parent component
    onModelUpdate([...models]);
  };

  const handlePrintSettingsChange = (settings: PrintSettings) => {
    if (!onModelUpdate) return;

    // Update local settings
    setLocalPrintSettings(settings);

    // Trigger an update to the parent component
    onModelUpdate([...models]);
  };

  // Handler for deleting supports
  const handleDeleteSupport = (modelId: string, supportId: string) => {
    if (!onModelUpdate) return;

    // Find the model
    const targetModel = models.find((m) => m.id === modelId);
    if (!targetModel || !targetModel.supports) return;

    // Create a copy of the model with the support removed
    const updatedModel = {
      ...targetModel,
      supports: targetModel.supports.filter(
        (support) => support.id !== supportId
      ),
    };

    // Update all models, replacing the one with the deleted support
    const updatedModels = models.map((model) =>
      model.id === modelId ? updatedModel : model
    );

    // Notify parent component of the update
    onModelUpdate(updatedModels);
  };

  // Toggle selection mode on/off
  const toggleSelectionMode = () => {
    // Exit support mode if we're entering selection mode
    if (!isSelectionMode && isSupportMode) {
      setIsSupportMode(false);
    }

    setIsSelectionMode(!isSelectionMode);

    // Add or remove selection mode class to body
    if (!isSelectionMode) {
      document.body.classList.add('selection-mode');
      setNotification('Selection mode enabled - Click to select objects');
    } else {
      document.body.classList.remove('selection-mode');
      setNotification('Selection mode disabled');
    }
  };

  return (
    <div className="w-full h-full relative">
      {isConnected && (
        <div className="absolute top-2 right-2 bg-green-500 text-white px-3 py-1 rounded-full z-10 text-sm opacity-80">
          {deviceName} Connected
        </div>
      )}

      <SpaceMouseHelp isConnected={isConnected} deviceName={deviceName} />

      <SupportTools
        isActive={isSupportMode}
        supportStyle={supportStyle}
        onChangeStyle={setSupportStyle}
        supportDiameter={localSupportDiameter}
        onChangeSupportDiameter={handleSupportDiameterChange}
        supportTipDiameter={localSupportTipDiameter}
        onChangeSupportTipDiameter={handleSupportTipDiameterChange}
        printSettings={localPrintSettings}
        onChangePrintSettings={handlePrintSettingsChange}
      />

      {/* Support Mode Toggle Button */}
      <div className="absolute top-2 left-2 z-10 flex gap-2">
        <button
          onClick={toggleSupportMode}
          className={`px-3 py-2 rounded-lg text-sm ${
            isSupportMode
              ? 'bg-blue-600 text-white'
              : 'bg-gray-700 text-white hover:bg-gray-600'
          }`}
        >
          {isSupportMode ? 'Exit Support Mode' : 'Add Supports'}
        </button>

        {/* Selection Mode Toggle Button */}
        <button
          onClick={toggleSelectionMode}
          className={`px-3 py-2 rounded-lg text-sm ${
            isSelectionMode
              ? 'bg-green-600 text-white'
              : 'bg-gray-700 text-white hover:bg-gray-600'
          }`}
        >
          {isSelectionMode ? 'Exit Selection Mode' : 'Selection Mode'}
        </button>
      </div>

      {/* Notification */}
      {notification && (
        <div className="absolute top-16 left-1/2 transform -translate-x-1/2 bg-gray-800 text-white px-4 py-2 rounded-lg shadow-lg z-20 transition-opacity duration-300 opacity-90">
          {notification}
        </div>
      )}

      {/* Multiple selection indicator */}
      <div className="absolute bottom-4 left-4 bg-gray-700 text-white px-4 py-2 rounded-lg z-10 opacity-80">
        <div className="flex items-center gap-2">
          <span>
            {isSelectionMode ? (
              <>
                <span className="font-bold text-green-400">
                  Selection Mode Active
                </span>
                <span className="text-xs ml-2 text-gray-300">
                  Click to select objects
                </span>
              </>
            ) : (
              <>
                Hold <kbd className="px-2 py-1 bg-gray-600 rounded">Ctrl</kbd>{' '}
                for multi-select
              </>
            )}
          </span>
          <div
            className="h-2 w-2 rounded-full bg-blue-500 multi-select-indicator"
            style={{
              backgroundColor:
                isSelectionMode ||
                document.body.classList.contains('multi-select-active')
                  ? '#3b82f6'
                  : '#4b5563',
            }}
          ></div>
        </div>
      </div>

      <Canvas shadows onContextMenu={handleCanvasRightClick}>
        <ambientLight intensity={0.5} />
        <directionalLight
          position={[10, 10, 10]}
          intensity={1}
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
        />
        <PerspectiveCamera
          makeDefault
          position={[0, 15, 30]}
          fov={40}
          ref={cameraRef}
        />
        <PrinterBed size={[printSettings.bedWidth, printSettings.bedDepth]} />

        {models.map((model) => (
          <ModelObject
            key={model.id}
            model={model}
            isSelected={model.id === selectedModelId}
            onSelect={() => handleModelSelect(model.id)}
            onMove={(position) => handleModelMove(model.id, position)}
            onRotate={(rotation) => handleModelRotate(model.id, rotation)}
            onScale={(scale) => handleModelScale(model.id, scale)}
            showSupports={showSupports}
            printSettings={printSettings}
            transformMode={transformMode}
            onCenterModel={() => onCenter(model.id)}
            onLayFlat={() => onLayFlat(model.id)}
            isSupportMode={isSupportMode}
            isSelectionMode={isSelectionMode}
            onDeleteSupport={handleDeleteSupport}
          />
        ))}

        <Grid
          infiniteGrid
          cellSize={1}
          sectionSize={3}
          fadeDistance={30}
          fadeStrength={1}
          position={[0, -0.01, 0]}
        />
        <OrbitControls
          enablePan={true}
          enableZoom={true}
          enableRotate={true}
          minDistance={1}
          maxDistance={100}
          dampingFactor={0.05}
          enableDamping
          screenSpacePanning
        />
      </Canvas>
    </div>
  );
}
