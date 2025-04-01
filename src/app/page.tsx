'use client';

import { useState } from 'react';
import Scene3D from '@/components/scene/Scene3D';
import Sidebar from '@/components/ui/Sidebar';
import Toolbar from '@/components/ui/Toolbar';
import SlicePreview from '@/components/ui/SlicePreview';
import { Model3D, PrintSettings } from '@/types';
import { defaultPrintSettings, loadSTL } from '@/utils/modelUtils';
import * as THREE from 'three';

export default function Home() {
  const [models, setModels] = useState<Model3D[]>([]);
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);
  const [transformMode, setTransformMode] = useState<
    'translate' | 'rotate' | 'scale'
  >('translate');
  const [printSettings, setPrintSettings] =
    useState<PrintSettings>(defaultPrintSettings);
  const [showSupports, setShowSupports] = useState(true);
  const [showSlicePreview, setShowSlicePreview] = useState(false);
  const [previewGeometry, setPreviewGeometry] =
    useState<THREE.BufferGeometry | null>(null);

  const handleSelectModel = (id: string) => {
    setSelectedModelId(id === selectedModelId ? null : id);
  };

  const handleAddModel = (model: Model3D) => {
    setModels([...models, model]);
  };

  const handleRemoveModel = (id: string) => {
    setModels(models.filter((model) => model.id !== id));
    if (selectedModelId === id) {
      setSelectedModelId(null);
    }
  };

  const handleDuplicate = () => {
    if (selectedModelId) {
      const modelToDuplicate = models.find(
        (model) => model.id === selectedModelId
      );
      if (modelToDuplicate) {
        const duplicatedModel = {
          ...modelToDuplicate,
          id: `${modelToDuplicate.id}-copy-${Date.now()}`,
          position: [
            modelToDuplicate.position[0] + 1,
            modelToDuplicate.position[1],
            modelToDuplicate.position[2],
          ] as [number, number, number],
        };
        setModels([...models, duplicatedModel]);
      }
    }
  };

  const handleCenter = () => {
    if (selectedModelId) {
      // Find the selected model
      const modelToCenter = models.find(
        (model) => model.id === selectedModelId
      );

      if (modelToCenter) {
        // Center the model on the platform (x=0, z=0)
        setModels(
          models.map((model) =>
            model.id === selectedModelId
              ? { ...model, position: [0, 0, 0] }
              : model
          )
        );
      }
    }
  };

  const handleLayFlat = () => {
    if (selectedModelId) {
      // Reset the rotation to lay the model flat on the platform
      setModels(
        models.map((model) =>
          model.id === selectedModelId
            ? { ...model, rotation: [0, 0, 0] }
            : model
        )
      );
    }
  };

  const handlePrint = async () => {
    if (models.length > 0) {
      try {
        // In a real application, we would load the actual model
        // For this demo, we'll create a placeholder geometry
        const geometry = await loadSTL();
        setPreviewGeometry(geometry);
        setShowSlicePreview(true);
      } catch (error) {
        console.error('Error loading model for preview:', error);
      }
    }
  };

  return (
    <main className="flex flex-col h-screen">
      <div className="flex-grow flex">
        <Sidebar
          models={models}
          selectedModelId={selectedModelId}
          onSelectModel={handleSelectModel}
          onAddModel={handleAddModel}
          onRemoveModel={handleRemoveModel}
          printSettings={printSettings}
          onChangePrintSettings={setPrintSettings}
          showSupports={showSupports}
          onToggleSupports={setShowSupports}
          onPrint={handlePrint}
        />

        <div className="flex-1 flex flex-col">
          <Toolbar
            selectedModelId={selectedModelId}
            transformMode={transformMode}
            onChangeTransformMode={setTransformMode}
            onDuplicate={handleDuplicate}
            onCenter={handleCenter}
            onLayFlat={handleLayFlat}
          />

          <div className="flex-1 bg-black">
            <Scene3D
              models={models}
              onModelUpdate={setModels}
              showSupports={showSupports}
              printSettings={printSettings}
              transformMode={transformMode}
              selectedModelId={selectedModelId}
              onSelectModel={handleSelectModel}
              onCenter={handleCenter}
              onLayFlat={handleLayFlat}
            />
          </div>
        </div>
      </div>

      {showSlicePreview && previewGeometry && (
        <SlicePreview
          geometry={previewGeometry}
          printSettings={printSettings}
          onClose={() => setShowSlicePreview(false)}
        />
      )}
    </main>
  );
}
