'use client';

import { useState } from 'react';
import Scene3D from '@/components/scene/Scene3D';
import Sidebar from '@/components/ui/Sidebar';
import Toolbar from '@/components/ui/Toolbar';
import SlicePreview from '@/components/ui/SlicePreview';
import { Model3D, PrintSettings } from '@/types';
import { defaultPrintSettings, loadSTL } from '@/utils/modelUtils';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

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
  const [isProcessing, setIsProcessing] = useState(false);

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
        setIsProcessing(true);

        // Create a collection for all model geometries
        const allModelGeometries: THREE.BufferGeometry[] = [];

        // Load all models on the bed
        for (const model of models) {
          try {
            console.log(
              `Loading model for preview: ${model.name} (${model.url})`
            );

            // Load the actual model geometry
            const geometry = await loadSTL(model.url, (progress) => {
              console.log(`Loading model ${model.id}: ${progress.toFixed(0)}%`);
            });

            if (!geometry) continue;

            // Clone the geometry and apply transformations
            const transformedGeometry = geometry.clone();

            // Apply transforms in the correct order: scale, rotation, then position
            transformedGeometry.scale(
              model.scale[0],
              model.scale[1],
              model.scale[2]
            );

            // Apply rotation (creating a matrix from Euler angles)
            const rotationMatrix = new THREE.Matrix4().makeRotationFromEuler(
              new THREE.Euler(
                model.rotation[0],
                model.rotation[1],
                model.rotation[2]
              )
            );
            transformedGeometry.applyMatrix4(rotationMatrix);

            // Apply position
            transformedGeometry.translate(
              model.position[0],
              model.position[1],
              model.position[2]
            );

            // Add to our collection
            allModelGeometries.push(transformedGeometry);
          } catch (error) {
            console.error(`Error loading model ${model.id}:`, error);
          }
        }

        // If we have geometries, merge them
        if (allModelGeometries.length > 0) {
          console.log(
            `Merging ${allModelGeometries.length} models for slicing`
          );

          const mergedGeometry = mergeGeometries(allModelGeometries);

          if (!mergedGeometry) {
            throw new Error('Failed to merge model geometries');
          }

          setPreviewGeometry(mergedGeometry);
          setShowSlicePreview(true);
        } else {
          throw new Error('No valid models to print');
        }
      } catch (error) {
        console.error('Error preparing models for printing:', error);
        alert('Failed to prepare models for printing. Please try again.');
      } finally {
        setIsProcessing(false);
      }
    } else {
      alert('Please add at least one model before printing.');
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
          isProcessing={isProcessing}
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
