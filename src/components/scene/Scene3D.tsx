'use client';

import { Canvas } from '@react-three/fiber';
import { OrbitControls, Grid, PerspectiveCamera } from '@react-three/drei';
import PrinterBed from './PrinterBed';
import ModelObject from './ModelObject';
import { Model3D, PrintSettings } from '@/types';
import { defaultPrintSettings } from '@/utils/modelUtils';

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
  const handleModelSelect = (id: string) => {
    onSelectModel(id);
  };

  const handleModelMove = (id: string, position: [number, number, number]) => {
    if (!onModelUpdate) return;
    onModelUpdate(
      models.map((model) => (model.id === id ? { ...model, position } : model))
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

  return (
    <div className="w-full h-full">
      <Canvas shadows>
        <ambientLight intensity={0.5} />
        <directionalLight
          position={[10, 10, 10]}
          intensity={1}
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
        />
        <PerspectiveCamera makeDefault position={[0, 15, 30]} fov={40} />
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
        />
      </Canvas>
    </div>
  );
}
