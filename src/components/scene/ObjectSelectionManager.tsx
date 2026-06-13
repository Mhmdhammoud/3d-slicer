'use client';

import { useEffect, useState, useRef } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { TransformControls } from '@react-three/drei';
import {
  SceneRegistry,
  SceneRegistryEvent,
  SceneObjectTypes,
} from '@/utils/SceneRegistry';
import { SceneObject } from '@/types/SceneObject';
import { useSceneStore } from '@/lib/store';

// Type for transformation mode
export type TransformMode = 'translate' | 'rotate' | 'scale';

// Props for selection manager
interface ObjectSelectionManagerProps {
  registry: SceneRegistry;
  transformMode: TransformMode;
  enableMultiSelect?: boolean;
  onSelectionChange?: (selectedIds: string[]) => void;
  snapToGrid?: boolean;
  snapValue?: number;
}

// Component for managing object selection and transformation
export default function ObjectSelectionManager({
  registry,
  transformMode,
  enableMultiSelect = true,
  onSelectionChange,
  snapToGrid = false,
  snapValue = 1,
}: ObjectSelectionManagerProps) {
  // Access Three.js scene
  const { scene } = useThree();

  // Access the store state
  const storeTransformMode = useSceneStore((state) => state.transformMode);

  // Use store transform mode if available, otherwise use the prop
  const activeTransformMode = storeTransformMode || transformMode;

  // Ref for transform controls
  const transformControlsRef = useRef<any>(null);

  // Track scale at the start of a drag so we can keep scaling uniform
  // (ChituBox-style: dragging any handle scales all axes proportionally).
  const scaleStartRef = useRef<THREE.Vector3 | null>(null);
  const isDraggingRef = useRef(false);

  // State for active target (main selected object)
  const [activeTarget, setActiveTarget] = useState<THREE.Object3D | null>(null);

  // Track rendered objects to map IDs to Three.js objects
  const [renderedObjects, setRenderedObjects] = useState<{
    [id: string]: THREE.Object3D;
  }>({});

  // Store the enableMultiSelect value in a ref for handlers
  const multiSelectEnabled = useRef(enableMultiSelect);

  // Track keyboard state for Control key only
  useEffect(() => {
    multiSelectEnabled.current = enableMultiSelect;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Accept Ctrl (Win/Linux) or ⌘ Cmd/Meta (macOS — where Ctrl+click is a
      // right-click and can't be used for multi-select).
      if (e.ctrlKey || e.metaKey) {
        document.body.classList.add('multi-select-active');
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (!e.ctrlKey && !e.metaKey) {
        document.body.classList.remove('multi-select-active');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [enableMultiSelect]);

  // Add keyboard controls for transforming objects
  useEffect(() => {
    if (!activeTarget) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!activeTarget) return;

      // Define the movement/rotation/scale amount
      const moveAmount = 1; // Larger amount for the advanced scene scale
      const rotateAmount = Math.PI / 36; // 5 degrees
      const scaleAmount = 0.05;

      // Only process if not typing in an input field
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }

      // Position adjustments
      if (activeTransformMode === 'translate') {
        switch (e.key) {
          case 'ArrowLeft': // X-axis negative
            activeTarget.position.x -= moveAmount;
            break;
          case 'ArrowRight': // X-axis positive
            activeTarget.position.x += moveAmount;
            break;
          case 'ArrowUp': // Y-axis positive
            activeTarget.position.y += moveAmount;
            break;
          case 'ArrowDown': // Y-axis negative
            activeTarget.position.y -= moveAmount;
            break;
          case ',': // Z-axis negative
            activeTarget.position.z -= moveAmount;
            break;
          case '.': // Z-axis positive
            activeTarget.position.z += moveAmount;
            break;
        }
      }

      // Rotation adjustments
      else if (activeTransformMode === 'rotate') {
        switch (e.key) {
          case 'ArrowLeft': // Rotate around Y-axis negative
            activeTarget.rotateY(-rotateAmount);
            break;
          case 'ArrowRight': // Rotate around Y-axis positive
            activeTarget.rotateY(rotateAmount);
            break;
          case 'ArrowUp': // Rotate around X-axis negative
            activeTarget.rotateX(-rotateAmount);
            break;
          case 'ArrowDown': // Rotate around X-axis positive
            activeTarget.rotateX(rotateAmount);
            break;
          case ',': // Rotate around Z-axis negative
            activeTarget.rotateZ(-rotateAmount);
            break;
          case '.': // Rotate around Z-axis positive
            activeTarget.rotateZ(rotateAmount);
            break;
        }
      }

      // Scale adjustments — always uniform (X, Y and Z scale together).
      else if (activeTransformMode === 'scale') {
        let delta = 0;
        switch (e.key) {
          case 'ArrowUp':
          case 'ArrowRight':
          case '=':
          case '+': // Scale up
            delta = scaleAmount;
            break;
          case 'ArrowDown':
          case 'ArrowLeft':
          case '-': // Scale down
            delta = -scaleAmount;
            break;
        }
        if (delta !== 0) {
          const current = activeTarget.scale.x || 1;
          const next = Math.max(0.1, current + delta);
          // multiplyScalar keeps all three axes proportional
          activeTarget.scale.multiplyScalar(next / current);
        }
      }

      // Apply transforms after key interactions
      handleTransformChange();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeTarget, activeTransformMode]);

  // Initialization effect
  useEffect(() => {
    // Initialize transform controls
    const controls = transformControlsRef.current;
    if (!controls) return;

    // Configure snap settings
    if (snapToGrid) {
      controls.translationSnap = snapValue;
      controls.rotationSnap = THREE.MathUtils.degToRad(15); // 15-degree rotation snap
      controls.scaleSnap = 0.1; // 0.1 scale snap
    } else {
      controls.translationSnap = null;
      controls.rotationSnap = null;
      controls.scaleSnap = null;
    }

    // Set up registry event listeners
    const handleSelectionChange = (event: SceneRegistryEvent) => {
      if (event.type === 'select') {
        // Update active target if at least one object is selected
        if (event.objectIds.length > 0) {
          const primaryId = event.objectIds[0];
          const targetObject = renderedObjects[primaryId];
          if (targetObject) {
            setActiveTarget(targetObject);
          }
        }

        // Notify parent component
        if (onSelectionChange) {
          onSelectionChange(event.objectIds);
        }
      } else if (event.type === 'deselect') {
        // If all objects are deselected, clear the active target
        if (registry.getSelectedObjects().length === 0) {
          setActiveTarget(null);
        }

        // Notify parent component
        if (onSelectionChange) {
          onSelectionChange(registry.getSelectedObjects().map((obj) => obj.id));
        }
      }
    };

    // Register the listeners
    registry.addEventListener('select', handleSelectionChange);
    registry.addEventListener('deselect', handleSelectionChange);

    // Clean up on unmount
    return () => {
      registry.removeEventListener('select', handleSelectionChange);
      registry.removeEventListener('deselect', handleSelectionChange);
    };
  }, [registry, renderedObjects, onSelectionChange, snapToGrid, snapValue]);

  // Effect to detach transform controls when active target changes
  useEffect(() => {
    const controls = transformControlsRef.current;
    if (!controls) return;

    if (activeTarget) {
      controls.attach(activeTarget);
    } else {
      controls.detach();
    }
  }, [activeTarget]);

  // Effect to update transform mode
  useEffect(() => {
    const controls = transformControlsRef.current;
    if (!controls) return;

    controls.setMode(activeTransformMode);
  }, [activeTransformMode]);

  // Register a Three.js object with its corresponding SceneObject ID
  const registerObject = (id: string, object: THREE.Object3D) => {
    setRenderedObjects((prev) => ({
      ...prev,
      [id]: object,
    }));

    // If this object is selected in the registry, update active target
    const selectedObjects = registry.getSelectedObjects();
    if (selectedObjects.some((obj) => obj.id === id) && !activeTarget) {
      setActiveTarget(object);
    }
  };

  // Unregister a Three.js object
  const unregisterObject = (id: string) => {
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

  // While dragging the scale gizmo, force uniform scaling: whichever handle is
  // dragged, apply its ratio (relative to the scale at drag-start) to all axes.
  const enforceUniformScale = () => {
    if (
      activeTransformMode !== 'scale' ||
      !isDraggingRef.current ||
      !scaleStartRef.current ||
      !activeTarget
    ) {
      return;
    }
    const start = scaleStartRef.current;
    const s = activeTarget.scale;
    const dev = (r: number) => Math.abs(r - 1);
    const rx = start.x ? s.x / start.x : 1;
    const ry = start.y ? s.y / start.y : 1;
    const rz = start.z ? s.z / start.z : 1;
    // Use the axis that moved the most — that's the handle being dragged.
    let ratio = rx;
    if (dev(ry) > dev(ratio)) ratio = ry;
    if (dev(rz) > dev(ratio)) ratio = rz;
    ratio = Math.max(0.01, ratio);
    s.set(start.x * ratio, start.y * ratio, start.z * ratio);
  };

  // Called continuously while the gizmo moves the object.
  const handleObjectChange = () => {
    enforceUniformScale();
    handleTransformChange();
  };

  // Record the starting scale when a gizmo drag begins.
  const handleDragStart = () => {
    isDraggingRef.current = true;
    if (activeTarget) scaleStartRef.current = activeTarget.scale.clone();
  };

  // Finalize after a drag ends.
  const handleDragEnd = () => {
    enforceUniformScale();
    handleTransformChange();
    isDraggingRef.current = false;
    scaleStartRef.current = null;
  };

  // Handle transform changes (position, rotation, scale)
  const handleTransformChange = () => {
    // Only process if we have an active target
    if (!activeTarget) return;

    // Find the object ID from the active target
    const objectId = Object.entries(renderedObjects).find(
      ([, obj]) => obj === activeTarget
    )?.[0];

    if (!objectId) return;

    // Get the corresponding SceneObject
    const sceneObject = registry.getObject(objectId);
    if (!sceneObject) return;

    // Update the object's transform in the registry
    registry.updateObject(objectId, (obj: SceneObjectTypes) => {
      // Extract transforms from the Three.js object
      const position = new THREE.Vector3();
      const rotation = new THREE.Euler();
      const scale = new THREE.Vector3();

      // Decompose the matrix to get these values
      activeTarget.updateMatrixWorld();
      activeTarget.matrixWorld.decompose(
        position,
        new THREE.Quaternion(),
        scale
      );
      rotation.setFromQuaternion(
        new THREE.Quaternion().setFromEuler(activeTarget.rotation)
      );

      // Update the SceneObject with new transforms
      obj.setPosition(position.x, position.y, position.z);
      obj.setRotation(rotation.x, rotation.y, rotation.z);
      obj.setScale(scale.x, scale.y, scale.z);

      // Save the transform state for undo/redo
      obj.saveTransformState();
    });
  };

  // Only render the TransformControls component
  return (
    <TransformControls
      ref={transformControlsRef}
      mode={activeTransformMode}
      size={0.75} // Size of the gizmo
      showX={true}
      showY={true}
      showZ={true}
      onMouseDown={handleDragStart} // Capture scale at drag start
      onMouseUp={handleDragEnd} // Save state when finished dragging
      onObjectChange={handleObjectChange} // Update continuously during transform
    />
  );
}

// Higher-order component to make a ThreeJS object selectable and transformable
export function withSelectable(
  Component: React.ComponentType<any>,
  registry: SceneRegistry,
  registerObject: (id: string, object: THREE.Object3D) => void,
  unregisterObject: (id: string) => void
) {
  return function SelectableComponent(props: any) {
    const { sceneObjectId, onSelect, ...otherProps } = props;
    const meshRef = useRef<THREE.Mesh>(null);

    // Selection outline material
    const outlineMaterial = new THREE.MeshBasicMaterial({
      color: 0x2288ff,
      wireframe: true,
      transparent: true,
      opacity: 0.5,
    });

    // Register/unregister with the selection manager
    useEffect(() => {
      if (meshRef.current && sceneObjectId) {
        registerObject(sceneObjectId, meshRef.current);

        return () => {
          unregisterObject(sceneObjectId);
        };
      }
    }, [sceneObjectId]);

    // Check if object is currently selected
    const isSelected = registry
      .getSelectedObjects()
      .some((obj) => obj.id === sceneObjectId);

    // Handle click on this object with multi-selection
    const handleClick = (event: any) => {
      // Prevent propagation
      if (event.stopPropagation) {
        event.stopPropagation();
      }

      // Handle selection in the registry
      if (sceneObjectId) {
        // Ctrl (Win/Linux) or ⌘ Cmd/Meta (macOS) toggles multi-select.
        const multiSelect =
          document.body.classList.contains('multi-select-active') ||
          event.ctrlKey === true ||
          event.metaKey === true;

        registry.selectObject(sceneObjectId, multiSelect);
      }

      // Call the original onSelect if provided
      if (onSelect) {
        onSelect(event);
      }
    };

    return (
      <Component {...otherProps} ref={meshRef} onClick={handleClick}>
        {/* Render children if any */}
        {props.children}

        {/* Show selection outline when selected */}
        {isSelected && (
          <mesh scale={[1.02, 1.02, 1.02]}>
            {meshRef.current?.geometry.clone() && (
              <primitive
                object={meshRef.current.geometry.clone()}
                attach="geometry"
              />
            )}
            <primitive object={outlineMaterial} attach="material" />
          </mesh>
        )}
      </Component>
    );
  };
}

// Helper function to create a configured selectable HOC with the current registry
export function createSelectableComponent(registry: SceneRegistry) {
  // Create a selection manager with the registry
  const selectionManager = {
    registerObject: (id: string, object: THREE.Object3D) => {
      // Implementation would connect to your actual selection manager
      console.log(`Registered object: ${id}`);
    },
    unregisterObject: (id: string) => {
      // Implementation would connect to your actual selection manager
      console.log(`Unregistered object: ${id}`);
    },
  };

  // Return a function that wraps components with selection behavior
  return function makeSelectable(Component: React.ComponentType<any>) {
    return withSelectable(
      Component,
      registry,
      selectionManager.registerObject,
      selectionManager.unregisterObject
    );
  };
}
