'use client';

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Grid, PerspectiveCamera } from '@react-three/drei';
import { SceneRegistry, SceneObjectTypes } from '@/utils/SceneRegistry';
import { ModelObject } from '@/types/ModelObject';
import { SupportObject, SupportStyle } from '@/types/SupportObject';
import { ObjectType } from '@/types/SceneObject';
import SceneObject3D from './SceneObject3D';
import ObjectSelectionManager, {
  TransformMode,
} from './ObjectSelectionManager';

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
  const [isDragging, setIsDragging] = useState(false);
  const [supportMode, setSupportMode] = useState(false);
  const cameraRef = useRef<THREE.PerspectiveCamera>(null);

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

    // Cleanup on unmount
    return () => {
      registry.removeEventListener('add', handleSceneChange);
      registry.removeEventListener('remove', handleSceneChange);
      registry.removeEventListener('update', handleSceneChange);
    };
  }, [onSceneChange]);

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

  // Load a model from URL
  const loadModel = (url: string, name: string = 'Model') => {
    const model = new ModelObject({
      name,
      url,
      position: new THREE.Vector3(0, 0, 0),
    });

    registryRef.current.addObject(model);
  };

  // Create a support
  const createSupport = (
    contactPoint: THREE.Vector3,
    basePoint = new THREE.Vector3(contactPoint.x, 0, contactPoint.z),
    style: SupportStyle = SupportStyle.CONICAL
  ) => {
    const support = new SupportObject({
      name: 'Support',
      contactPoint,
      basePoint,
      style,
    });

    registryRef.current.addObject(support);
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
  const handlePlaneClick = (event: THREE.Event) => {
    if (!supportMode) return;

    // Get the click position
    const position = event.point.clone();

    // Create a support at the clicked position
    const contactPoint = new THREE.Vector3(
      position.x,
      position.y + 20,
      position.z
    );
    const basePoint = new THREE.Vector3(position.x, 0, position.z);

    createSupport(contactPoint, basePoint, SupportStyle.CONICAL);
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
          onSelect={() => handleObjectSelect(obj.id)}
          registerObject={(id, object) => {
            // This function is passed to the ObjectSelectionManager
            // for tracking ThreeJS objects
          }}
          unregisterObject={(id) => {
            // Cleanup function for when objects are removed
          }}
        />
      );
    });
  };

  // Handle object selection
  const handleObjectSelect = (id: string) => {
    // When in support mode, different behavior
    if (supportMode) {
      // In a real impl, you'd do ray casting to find the exact contact point
      const obj = registryRef.current.getObject(id);
      if (obj && obj.type === ObjectType.MODEL) {
        // Add support to the model at an estimated contact point
        const position = obj.position.clone();
        position.y += 5; // Some arbitrary height on the model

        const contactPoint = position.clone();
        const basePoint = new THREE.Vector3(position.x, 0, position.z);

        createSupport(contactPoint, basePoint, SupportStyle.CONICAL);
      }
      return;
    }

    // Normal selection behavior
    registryRef.current.selectObject(id, false);
  };

  return (
    <div className="w-full h-full relative">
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

      {/* Support mode toggle */}
      <div className="absolute bottom-2 left-2 z-10">
        <button
          onClick={toggleSupportMode}
          className={`p-2 rounded ${
            supportMode ? 'bg-blue-600' : 'bg-gray-700'
          }`}
        >
          <span>{supportMode ? 'Exit Support Mode' : 'Add Supports'}</span>
        </button>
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
          dampingFactor={0.1}
          onStart={() => setIsDragging(true)}
          onEnd={() => setIsDragging(false)}
        />
      </Canvas>
    </div>
  );
}
