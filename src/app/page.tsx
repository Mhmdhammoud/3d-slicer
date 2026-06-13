'use client';

import { useState, useEffect } from 'react';
import ObjectManagementScene from '@/components/scene/ObjectManagementScene';
import Sidebar from '@/components/ui/Sidebar';
import Toolbar from '@/components/ui/Toolbar';
import SlicePreview from '@/components/ui/SlicePreview';
import { Model3D, PrintSettings } from '@/types';
import { defaultPrintSettings, loadSTL } from '@/utils/modelUtils';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ModelObject } from '@/types/ModelObject';
import { ObjectType } from '@/types/SceneObject';
import { useSceneStore } from '@/lib/store';
import {
  buildProjectFile,
  parseProjectFile,
  savedModelToObject,
} from '@/utils/projectIO';

/**
 * Reduce a geometry to a position-only, non-indexed BufferGeometry so meshes
 * with differing attributes/index can be merged for slicing.
 */
function toPositionOnly(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const src = geo.index ? geo.toNonIndexed() : geo;
  const out = new THREE.BufferGeometry();
  const pos = src.getAttribute('position');
  if (pos) out.setAttribute('position', pos.clone());
  return out;
}

export default function Home() {
  const [models, setModels] = useState<Model3D[]>([]);
  const [printSettings, setPrintSettings] =
    useState<PrintSettings>(defaultPrintSettings);
  const [showSupports, setShowSupports] = useState(true);
  const [showSlicePreview, setShowSlicePreview] = useState(false);
  const [previewGeometry, setPreviewGeometry] =
    useState<THREE.BufferGeometry | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  // Get data from the store
  const {
    selectedModelId,
    sceneRegistry,
    drainHoles,
    modelOpacity,
    supportDensity,
    setModelOpacity,
    setSupportDensity,
    addDrainHole,
    clearDrainHoles,
  } = useSceneStore();

  // Save the whole scene (models + their geometry + settings) to a JSON file.
  const handleSaveProject = () => {
    if (!sceneRegistry) return;
    const project = buildProjectFile(sceneRegistry, {
      drainHoles,
      modelOpacity,
      supportDensity,
    });
    const blob = new Blob([JSON.stringify(project)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `resin-project-${new Date()
      .toISOString()
      .slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Load a previously saved project, replacing the current scene.
  const handleLoadProject = async (file: File) => {
    if (!sceneRegistry) return;
    try {
      const project = parseProjectFile(await file.text());
      sceneRegistry.clear();
      project.models.forEach((sm) =>
        sceneRegistry.addObject(savedModelToObject(sm))
      );
      clearDrainHoles();
      project.drainHoles.forEach((h) =>
        addDrainHole(h.x, h.y, h.z, h.nx ?? 0, h.ny ?? 1, h.nz ?? 0)
      );
      setModelOpacity(project.modelOpacity);
      setSupportDensity(project.supportDensity);
    } catch (err) {
      console.error('Failed to load project:', err);
      alert(
        err instanceof Error ? err.message : 'Failed to load project file.'
      );
    }
  };

  // Effect to update models when scene registry changes
  useEffect(() => {
    if (!sceneRegistry) return;

    // Setup listeners to keep models in sync
    const handleSceneChange = () => {
      // Convert objects from registry to Model3D format
      const sceneModels = sceneRegistry.getObjectsByType(ObjectType.MODEL);

      if (sceneModels.length > 0) {
        const convertedModels: Model3D[] = sceneModels.map((obj) => {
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

    // Register event listeners
    sceneRegistry.addEventListener('add', handleSceneChange);
    sceneRegistry.addEventListener('remove', handleSceneChange);
    sceneRegistry.addEventListener('update', handleSceneChange);

    // Initial sync
    handleSceneChange();

    // Cleanup on unmount
    return () => {
      sceneRegistry.removeEventListener('add', handleSceneChange);
      sceneRegistry.removeEventListener('remove', handleSceneChange);
      sceneRegistry.removeEventListener('update', handleSceneChange);
    };
  }, [sceneRegistry, models]);

  const handleSelectModel = (id: string) => {
    // Use the store's setSelectedModelId function
    useSceneStore
      .getState()
      .setSelectedModelId(id === selectedModelId ? null : id);
  };

  const handleAddModel = (model: Model3D) => {
    // Add to the standard model collection
    setModels([...models, model]);

    // If scene registry exists, also add to it
    if (sceneRegistry) {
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
      sceneRegistry.addObject(modelObject);
    }
  };

  const handleRemoveModel = (id: string) => {
    // Remove from standard model collection
    setModels(models.filter((model) => model.id !== id));

    // If scene registry exists, also remove from it
    if (sceneRegistry) {
      sceneRegistry.removeObject(id);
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

        // Include placed supports so they are sliced (and printed) too.
        // Support geometry is already in world space.
        if (sceneRegistry) {
          const supportObjects = sceneRegistry.getObjectsByType(
            ObjectType.SUPPORT
          ) as Array<{ geometry: THREE.BufferGeometry | null }>;
          for (const support of supportObjects) {
            if (support.geometry) {
              allModelGeometries.push(support.geometry);
            }
          }
        }

        // If we have geometries, merge them. The slicer only needs vertex
        // positions, so normalize every geometry to a position-only,
        // non-indexed form first — this lets STL meshes (position+normal) and
        // support cylinders (position+normal+uv, indexed) merge without an
        // attribute mismatch.
        if (allModelGeometries.length > 0) {
          console.log(
            `Merging ${allModelGeometries.length} geometries for slicing`
          );

          const positionOnly = allModelGeometries.map(toPositionOnly);
          const mergedGeometry = mergeGeometries(positionOnly);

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
          onSaveProject={handleSaveProject}
          onLoadProject={handleLoadProject}
        />

        <div className="flex-1 flex flex-col">
          <Toolbar />

          <div className="flex-1 bg-black">
            <ObjectManagementScene
              initialBuildPlateSize={{
                width: printSettings.bedWidth,
                depth: printSettings.bedDepth,
                height: 200,
              }}
            />
          </div>
        </div>
      </div>

      {showSlicePreview && previewGeometry && (
        <SlicePreview
          geometry={previewGeometry}
          initialLayerHeight={printSettings.layerHeight}
          drainHoles={drainHoles}
          onClose={() => setShowSlicePreview(false)}
        />
      )}
    </main>
  );
}
