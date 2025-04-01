'use client';

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Grid, PerspectiveCamera } from '@react-three/drei';
import { SceneRegistry } from '@/utils/SceneRegistry';
import { SupportObject, SupportStyle } from '@/types/SupportObject';
import { ObjectType } from '@/types/SceneObject';
import SceneObject3D from './SceneObject3D';
import { ModelObject } from '@/types/ModelObject';
import ObjectSelectionManager, {
  TransformMode,
} from './ObjectSelectionManager';
import { v4 as uuidv4 } from 'uuid';

// Props for the scene component
interface ObjectManagementSceneProps {
  initialBuildPlateSize?: {
    width: number;
    depth: number;
    height: number;
  };
  onSceneChange?: (registry: SceneRegistry) => void;
  onSelectionChange?: (selectedIds: string[]) => void;
}

// Main 3D scene component with object management
export default function ObjectManagementScene({
  initialBuildPlateSize = { width: 200, depth: 200, height: 200 },
  onSceneChange,
  onSelectionChange,
}: ObjectManagementSceneProps) {
  // Create registry for scene objects
  const registryRef = useRef<SceneRegistry>(
    new SceneRegistry(initialBuildPlateSize)
  );

  // Various scene state
  const [transformMode, setTransformMode] =
    useState<TransformMode>('translate');
  const [snapToGrid, setSnapToGrid] = useState(false);
  const [supportMode, setSupportMode] = useState(false);
  const [currentSupportStyle, setCurrentSupportStyle] = useState<SupportStyle>(
    SupportStyle.CONICAL
  );
  const cameraRef = useRef<THREE.PerspectiveCamera>(null);
  const [renderedObjects, setRenderedObjects] = useState<
    Record<string, THREE.Object3D>
  >({});
  const [activeTarget, setActiveTarget] = useState<THREE.Object3D | null>(null);
  const [selectedHighlightId, setSelectedHighlightId] = useState<string | null>(
    null
  );

  // Ref for file input
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Effect to notify about scene changes
  useEffect(() => {
    if (!onSceneChange) return;

    // Create event listeners for scene changes
    const handleSceneChange = () => {
      onSceneChange(registryRef.current);
    };

    // Register event listeners
    const registry = registryRef.current;
    registry.addEventListener('add', handleSceneChange);
    registry.addEventListener('remove', handleSceneChange);
    registry.addEventListener('update', handleSceneChange);

    // Initial notification
    onSceneChange(registry);

    // Cleanup on unmount
    return () => {
      registry.removeEventListener('add', handleSceneChange);
      registry.removeEventListener('remove', handleSceneChange);
      registry.removeEventListener('update', handleSceneChange);
    };
  }, [onSceneChange]);

  // Handle file selection for model upload
  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    // Process each file
    Array.from(files).forEach((file) => {
      // Create a unique URL for the file
      const fileUrl = URL.createObjectURL(file);

      // Get base filename (without extension)
      const fileName = file.name.replace(/\.[^/.]+$/, '');

      // Create a new model object
      const modelObject = new ModelObject({
        id: uuidv4(),
        name: fileName,
        url: fileUrl,
        position: new THREE.Vector3(0, 0, 0),
        rotation: new THREE.Euler(0, 0, 0),
        scale: new THREE.Vector3(1, 1, 1),
      });

      // Add to registry
      const modelId = registryRef.current.addObject(modelObject);

      // Select the newly added model
      registryRef.current.clearSelection();
      registryRef.current.selectObject(modelId);
    });

    // Reset the file input
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Trigger file dialog
  const openFileDialog = () => {
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  // Handle selection changes
  const handleSelectionChange = (selectedIds: string[]) => {
    // Keep objects from sliding below the build plate
    registryRef.current.enforceBuildPlateConstraints();

    // Notify parent about selection changes
    if (onSelectionChange) {
      onSelectionChange(selectedIds);
    }
  };

  // Toggle between transform modes (translate/rotate/scale)
  const toggleTransformMode = (mode: TransformMode) => {
    setTransformMode(mode);
  };

  // Toggle grid snapping
  const toggleSnapToGrid = () => {
    setSnapToGrid((prev) => !prev);
  };

  // Create a support with current style
  const createSupport = (
    contactPoint: THREE.Vector3,
    basePoint = new THREE.Vector3(contactPoint.x, 0, contactPoint.z),
    style: SupportStyle = currentSupportStyle
  ) => {
    console.log('Support creation parameters:', {
      contact: contactPoint.toArray(),
      base: basePoint.toArray(),
      style,
    });

    const support = new SupportObject({
      name: 'Support',
      contactPoint,
      basePoint,
      style,
    });

    const supportId = registryRef.current.addObject(support);
    console.log('Created support with ID:', supportId);
    return supportId;
  };

  // Delete selected objects
  const deleteSelected = () => {
    const selected = registryRef.current.getSelectedObjects();
    selected.forEach((obj) => {
      registryRef.current.removeObject(obj.id);
    });
  };

  // Duplicate selected objects
  const duplicateSelected = () => {
    registryRef.current.duplicateSelected(10, 10);
  };

  // Create group from selected objects
  const groupSelected = () => {
    registryRef.current.groupSelected();
  };

  // Toggle support placement mode
  const toggleSupportMode = () => {
    setSupportMode((prev) => !prev);

    // Clear selection when entering support mode
    if (!supportMode) {
      registryRef.current.clearSelection();
    }
  };

  // Handle mouse click on the build plate to place supports
  const handlePlaneClick = (event: {
    stopPropagation: () => void;
    point?: THREE.Vector3;
  }) => {
    if (!supportMode) return;

    // Prevent the default behavior
    event.stopPropagation();

    // Get the click position from the event's point property
    if (!event.point) return;

    const position = event.point.clone();

    // For plane clicks, we add supports that go up from the build plate
    // The contact point should be a reasonable height above the click point
    const contactPoint = new THREE.Vector3(
      position.x,
      position.y + 10, // Lower height - 10 units above the build plate
      position.z
    );

    // Base point is directly on the build plate
    const basePoint = new THREE.Vector3(position.x, 0, position.z);

    console.log('Creating support from plane click:', {
      contactPoint: contactPoint.toArray(),
      basePoint: basePoint.toArray(),
      style: currentSupportStyle,
    });

    // Create the support
    createSupport(contactPoint, basePoint, currentSupportStyle);
  };

  // Register a Three.js object with its corresponding SceneObject ID
  const registerObjectWithTransform = (id: string, object: THREE.Object3D) => {
    console.log('Registering object with transform:', id);

    // Store the object for later reference
    setRenderedObjects((prev) => ({
      ...prev,
      [id]: object,
    }));

    // If this object is selected in the registry, update active target
    const selectedObjects = registryRef.current.getSelectedObjects();
    if (selectedObjects.some((obj) => obj.id === id) && !activeTarget) {
      setActiveTarget(object);
    }
  };

  // Unregister a Three.js object
  const unregisterObjectWithTransform = (id: string) => {
    console.log('Unregistering object with transform:', id);

    setRenderedObjects((prev) => {
      const newObjects = { ...prev };
      delete newObjects[id];
      return newObjects;
    });

    // If this was the active target, clear it
    if (activeTarget && renderedObjects[id] === activeTarget) {
      setActiveTarget(null);
    }
  };

  // Render all objects in the registry
  const renderSceneObjects = () => {
    const allObjects = registryRef.current.getAllObjects();

    return allObjects.map((obj) => {
      // Skip rendering children of groups (they're handled by the group)
      if (obj.parent) return null;

      return (
        <SceneObject3D
          key={obj.id}
          sceneObject={obj}
          isSelected={obj.selected}
          isHighlighted={obj.id === selectedHighlightId}
          onSelect={(intersection) => handleObjectSelect(obj.id, intersection)}
          registerObject={registerObjectWithTransform}
          unregisterObject={unregisterObjectWithTransform}
        />
      );
    });
  };

  // Handle object selection
  const handleObjectSelect = (id: string, event?: THREE.Intersection) => {
    // When in support mode, different behavior
    if (supportMode) {
      // Get the object from registry
      const obj = registryRef.current.getObject(id);
      if (obj && obj.type === ObjectType.MODEL) {
        // Log the object's current position and other properties
        console.log('Selected model:', {
          id: obj.id,
          position: obj.position.toArray(),
          rotation: obj.rotation.toArray(),
          scale: obj.scale.toArray(),
        });

        if (event && event.point) {
          // This should be the actual ThreeJS mesh with proper world matrix
          const intersectedObject = event.object as THREE.Mesh;

          if (intersectedObject) {
            console.log('Intersection object details:', {
              hasMatrix: !!intersectedObject.matrix,
              hasMatrixWorld: !!intersectedObject.matrixWorld,
              worldPos: new THREE.Vector3()
                .setFromMatrixPosition(intersectedObject.matrixWorld)
                .toArray(),
              point: event.point.toArray(),
            });
          }

          // Use the exact intersection point from the ray cast
          const contactPoint = event.point.clone();

          // Highlight the selected model briefly
          setSelectedHighlightId(id);
          setTimeout(() => setSelectedHighlightId(null), 500);

          // Create base point directly below the contact point on the build plate
          const basePoint = new THREE.Vector3(
            contactPoint.x,
            0,
            contactPoint.z
          );

          console.log('Creating support:', {
            contactPoint: contactPoint.toArray(),
            basePoint: basePoint.toArray(),
            style: currentSupportStyle,
          });

          // Create the support directly to this point
          createSupport(contactPoint, basePoint, currentSupportStyle);
        } else {
          console.warn(
            'No intersection point data available for support placement'
          );
        }
      }
      return;
    }

    // Normal selection behavior
    registryRef.current.selectObject(id, false);
  };

  return (
    <div className="w-full h-full relative">
      {/* Hidden file input for model upload */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept=".stl"
        multiple
        style={{ display: 'none' }}
      />

      {/* Transform mode controls */}
      <div className="absolute top-2 left-2 z-10 flex gap-2">
        <button
          onClick={() => toggleTransformMode('translate')}
          className={`p-2 rounded ${
            transformMode === 'translate' ? 'bg-blue-600' : 'bg-gray-700'
          }`}
          title="Move (G)"
        >
          <span>Move</span>
        </button>
        <button
          onClick={() => toggleTransformMode('rotate')}
          className={`p-2 rounded ${
            transformMode === 'rotate' ? 'bg-blue-600' : 'bg-gray-700'
          }`}
          title="Rotate (R)"
        >
          <span>Rotate</span>
        </button>
        <button
          onClick={() => toggleTransformMode('scale')}
          className={`p-2 rounded ${
            transformMode === 'scale' ? 'bg-blue-600' : 'bg-gray-700'
          }`}
          title="Scale (S)"
        >
          <span>Scale</span>
        </button>

        {/* Add STL model button */}
        <button
          onClick={openFileDialog}
          className="p-2 bg-green-600 rounded"
          title="Add STL File"
        >
          <span>Add STL</span>
        </button>
      </div>

      {/* Object manipulation controls */}
      <div className="absolute top-2 right-2 z-10 flex gap-2">
        <button
          onClick={toggleSnapToGrid}
          className={`p-2 rounded ${
            snapToGrid ? 'bg-blue-600' : 'bg-gray-700'
          }`}
          title="Snap to Grid"
        >
          <span>Snap Grid</span>
        </button>
        <button
          onClick={deleteSelected}
          className="p-2 bg-red-700 rounded"
          title="Delete Selected (Del)"
        >
          <span>Delete</span>
        </button>
        <button
          onClick={duplicateSelected}
          className="p-2 bg-gray-700 rounded"
          title="Duplicate Selected (Ctrl+D)"
        >
          <span>Duplicate</span>
        </button>
        <button
          onClick={groupSelected}
          className="p-2 bg-gray-700 rounded"
          title="Group Selected (Ctrl+G)"
        >
          <span>Group</span>
        </button>
      </div>

      {/* Support mode toggle and style selector */}
      <div className="absolute bottom-2 left-2 z-10 flex gap-2 items-center">
        <button
          onClick={toggleSupportMode}
          className={`p-2 rounded ${
            supportMode ? 'bg-blue-600' : 'bg-gray-700'
          }`}
        >
          <span>{supportMode ? 'Exit Support Mode' : 'Add Supports'}</span>
        </button>

        {supportMode && (
          <select
            className="p-2 rounded bg-gray-700 text-white"
            value={currentSupportStyle}
            onChange={(e) =>
              setCurrentSupportStyle(e.target.value as SupportStyle)
            }
          >
            <option value={SupportStyle.STANDARD}>Standard</option>
            <option value={SupportStyle.CONICAL}>Conical</option>
            <option value={SupportStyle.TREE}>Tree</option>
            <option value={SupportStyle.SKATE}>Skate</option>
          </select>
        )}
      </div>

      {/* The 3D canvas */}
      <Canvas shadows>
        <PerspectiveCamera
          makeDefault
          position={[0, 150, 300]}
          fov={45}
          ref={cameraRef}
        />

        {/* Scene lighting */}
        <ambientLight intensity={0.5} />
        <directionalLight
          position={[100, 100, 100]}
          intensity={0.8}
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
        />

        {/* Build plate */}
        <mesh
          position={[0, -0.1, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
          onClick={handlePlaneClick}
        >
          <planeGeometry
            args={[initialBuildPlateSize.width, initialBuildPlateSize.depth]}
          />
          <meshStandardMaterial
            color="#444444"
            roughness={0.8}
            metalness={0.2}
          />
        </mesh>

        {/* Grid helper */}
        <Grid
          infiniteGrid
          cellSize={10}
          sectionSize={100}
          fadeDistance={1000}
          fadeStrength={1.5}
          position={[0, -0.01, 0]}
        />

        {/* Render all scene objects */}
        {renderSceneObjects()}

        {/* Object selection and transformation manager */}
        <ObjectSelectionManager
          registry={registryRef.current}
          transformMode={transformMode}
          snapToGrid={snapToGrid}
          snapValue={5}
          onSelectionChange={handleSelectionChange}
          enableMultiSelect
        />

        {/* Camera controls */}
        <OrbitControls
          enablePan={true}
          enableRotate={true}
          enableZoom={true}
          minDistance={10}
          maxDistance={1000}
          dampingFactor={0.05}
          enableDamping
          screenSpacePanning
        />
      </Canvas>
    </div>
  );
}
