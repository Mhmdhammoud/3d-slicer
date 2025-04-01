'use client';

import { useState, useRef, useEffect } from 'react';
import Scene3D from '@/components/scene/Scene3D';
import ObjectManagementScene from '@/components/scene/ObjectManagementScene';
import Sidebar from '@/components/ui/Sidebar';
import Toolbar from '@/components/ui/Toolbar';
import SlicePreview from '@/components/ui/SlicePreview';
import { Model3D, PrintSettings } from '@/types';
import { defaultPrintSettings, loadSTL } from '@/utils/modelUtils';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SceneRegistry } from '@/utils/SceneRegistry';
import { ModelObject } from '@/types/ModelObject';
import { ObjectType } from '@/types/SceneObject';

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
  const [useAdvancedScene, setUseAdvancedScene] = useState(false);
  const sceneRegistryRef = useRef<SceneRegistry | null>(null);

  // Effect to update the advanced scene when models change
  useEffect(() => {
    if (useAdvancedScene && sceneRegistryRef.current) {
      // Clear existing objects in registry
      const existingIds = sceneRegistryRef.current
        .getAllObjects()
        .map((obj) => obj.id);
      existingIds.forEach((id) => sceneRegistryRef.current?.removeObject(id));

      // Add all current models to registry
      models.forEach((model) => {
        // Create a new ModelObject (advanced scene object type)
        const modelObject = new ModelObject({
          id: model.id,
          name: model.name,
          url: model.url,
          position: new THREE.Vector3(...model.position),
          rotation: new THREE.Euler(...model.rotation),
          scale: new THREE.Vector3(...model.scale),
        });

        // Add to registry
        sceneRegistryRef.current?.addObject(modelObject);
      });

      // Set selection
      if (selectedModelId) {
        sceneRegistryRef.current.selectObject(selectedModelId);
      }
    }
  }, [models, selectedModelId, useAdvancedScene]);

  const handleSelectModel = (id: string) => {
    setSelectedModelId(id === selectedModelId ? null : id);
  };

  const handleAddModel = (model: Model3D) => {
    // Add to the standard model collection
    setModels([...models, model]);

    // If advanced scene is active, also add to the registry
    if (useAdvancedScene && sceneRegistryRef.current) {
      // Create a new ModelObject
      const modelObject = new ModelObject({
        id: model.id,
        name: model.name,
        url: model.url,
        position: new THREE.Vector3(...model.position),
        rotation: new THREE.Euler(...model.rotation),
        scale: new THREE.Vector3(...model.scale),
      });

      // Add to registry
      sceneRegistryRef.current.addObject(modelObject);
    }
  };

  const handleRemoveModel = (id: string) => {
    // Remove from standard model collection
    setModels(models.filter((model) => model.id !== id));

    // Clear selection if needed
    if (selectedModelId === id) {
      setSelectedModelId(null);
    }

    // If advanced scene is active, also remove from registry
    if (useAdvancedScene && sceneRegistryRef.current) {
      sceneRegistryRef.current.removeObject(id);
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

  const handleToggleSceneMode = () => {
    setUseAdvancedScene(!useAdvancedScene);
  };

  const handleSceneChange = (registry: SceneRegistry) => {
    // Store reference to the registry
    sceneRegistryRef.current = registry;

    // Handle changes from the advanced scene
    console.log('Scene registry updated');

    // Convert objects from registry back to Model3D format
    // and update the models state
    const advancedSceneModels = registry.getObjectsByType(ObjectType.MODEL);

    if (advancedSceneModels.length > 0) {
      const convertedModels: Model3D[] = advancedSceneModels.map((obj) => {
        // Cast to ModelObject to get URL
        const modelObj = obj as ModelObject;

        // Convert ModelObject to Model3D
        return {
          id: obj.id,
          name: obj.name,
          url: modelObj.url || '',
          position: [obj.position.x, obj.position.y, obj.position.z] as [
            number,
            number,
            number
          ],
          rotation: [obj.rotation.x, obj.rotation.y, obj.rotation.z] as [
            number,
            number,
            number
          ],
          scale: [obj.scale.x, obj.scale.y, obj.scale.z] as [
            number,
            number,
            number
          ],
        };
      });

      // Only update if there are actual changes
      if (JSON.stringify(convertedModels) !== JSON.stringify(models)) {
        setModels(convertedModels);
      }
    }
  };

  const handleSelectionChange = (selectedIds: string[]) => {
    // Update selection state when using advanced scene
    if (selectedIds.length > 0) {
      setSelectedModelId(selectedIds[0]);
    } else {
      setSelectedModelId(null);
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
            useAdvancedScene={useAdvancedScene}
            onToggleSceneMode={handleToggleSceneMode}
          />

          <div className="flex-1 bg-black">
            {!useAdvancedScene ? (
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
            ) : (
              <ObjectManagementScene
                initialBuildPlateSize={{
                  width: printSettings.bedWidth,
                  depth: printSettings.bedDepth,
                  height: 200,
                }}
                onSceneChange={handleSceneChange}
                onSelectionChange={handleSelectionChange}
              />
            )}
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
