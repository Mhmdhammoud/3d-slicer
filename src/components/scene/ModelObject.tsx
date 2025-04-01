'use client';

import { useState, useEffect, useRef } from 'react';
import { Mesh, Vector3, Euler, BufferGeometry } from 'three';
import * as THREE from 'three';
import { TransformControls, Html } from '@react-three/drei';
import { Model3D, PrintSettings } from '@/types';
import {
  generateSupports,
  loadSTL,
  defaultPrintSettings,
} from '@/utils/modelUtils';

interface ModelObjectProps {
  model: Model3D;
  isSelected: boolean;
  onSelect: () => void;
  onMove: (position: [number, number, number]) => void;
  onRotate: (rotation: [number, number, number]) => void;
  onScale: (scale: [number, number, number]) => void;
  showSupports: boolean;
  printSettings?: PrintSettings;
  transformMode?: 'translate' | 'rotate' | 'scale';
  onCenterModel?: () => void;
  onLayFlat?: () => void;
}

export default function ModelObject({
  model,
  isSelected,
  onSelect,
  onMove,
  onRotate,
  onScale,
  showSupports,
  printSettings = defaultPrintSettings,
  transformMode = 'translate',
  onCenterModel,
  onLayFlat,
}: ModelObjectProps) {
  const meshRef = useRef<Mesh>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const transformRef = useRef<any>(null);
  const [supportGeometries, setSupportGeometries] = useState<BufferGeometry[]>(
    []
  );
  const [geometry, setGeometry] = useState<BufferGeometry | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadingProgress, setLoadingProgress] = useState(0);

  // Load the model geometry
  useEffect(() => {
    let isMounted = true;

    async function loadModel() {
      try {
        setIsLoading(true);
        setLoadingProgress(0);

        // Load the STL using the model URL with progress tracking
        const loadedGeometry = await loadSTL(model.url, (progress: number) => {
          if (isMounted) {
            setLoadingProgress(progress);
          }
        });

        if (isMounted) {
          // Auto-scale the model to real world size
          // Most STL files are in mm, so we need to scale down by 10
          // since Three.js uses meter as the default unit (1 unit = 1 meter)
          const scaleFactor = 0.1; // Convert mm to cm (Three.js units)

          // Get the bounding box of the model
          const bbox = new THREE.Box3().setFromBufferAttribute(
            loadedGeometry.getAttribute('position') as THREE.BufferAttribute
          );

          // Log the original size for debugging
          const originalSize = new THREE.Vector3();
          bbox.getSize(originalSize);
          console.log(
            'Original model size (mm):',
            originalSize.x.toFixed(2),
            originalSize.y.toFixed(2),
            originalSize.z.toFixed(2)
          );

          // Apply the scale to the geometry
          loadedGeometry.scale(scaleFactor, scaleFactor, scaleFactor);

          // Log the new size after scaling
          const newBbox = new THREE.Box3().setFromBufferAttribute(
            loadedGeometry.getAttribute('position') as THREE.BufferAttribute
          );
          const newSize = new THREE.Vector3();
          newBbox.getSize(newSize);
          console.log(
            'Scaled model size (cm):',
            newSize.x.toFixed(2),
            newSize.y.toFixed(2),
            newSize.z.toFixed(2)
          );

          setGeometry(loadedGeometry);
          setIsLoading(false);
        }
      } catch (error) {
        console.error('Error loading model:', error);
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    loadModel();

    return () => {
      isMounted = false;
    };
  }, [model.url]);

  // Attach transform controls to the mesh when selected
  useEffect(() => {
    if (isSelected && meshRef.current && transformRef.current) {
      // Use optional chaining to safely access attach method
      transformRef.current?.attach?.(meshRef.current);
    }
  }, [isSelected]);

  // Update the transform mode when it changes
  useEffect(() => {
    if (transformRef.current) {
      transformRef.current.setMode(transformMode);
    }
  }, [transformMode]);

  // This adds keyboard shortcuts for transform operations for users who have trouble with trackpad
  useEffect(() => {
    if (isSelected) {
      const handleKeyDown = (e: KeyboardEvent) => {
        if (!meshRef.current) return;

        // Define the movement/rotation/scale amount
        const moveAmount = 0.2;
        const rotateAmount = Math.PI / 36; // 5 degrees
        const scaleAmount = 0.05;

        // Position adjustments
        if (transformMode === 'translate') {
          switch (e.key) {
            case 'ArrowLeft': // X-axis negative
              meshRef.current.position.x -= moveAmount;
              break;
            case 'ArrowRight': // X-axis positive
              meshRef.current.position.x += moveAmount;
              break;
            case 'ArrowUp': // Y-axis positive
              meshRef.current.position.y += moveAmount;
              break;
            case 'ArrowDown': // Y-axis negative
              meshRef.current.position.y -= moveAmount;
              break;
            case ',': // Z-axis negative
              meshRef.current.position.z -= moveAmount;
              break;
            case '.': // Z-axis positive
              meshRef.current.position.z += moveAmount;
              break;
          }
        }

        // Rotation adjustments
        if (transformMode === 'rotate') {
          switch (e.key) {
            case 'ArrowLeft': // Y-axis negative rotation
              meshRef.current.rotation.y -= rotateAmount;
              break;
            case 'ArrowRight': // Y-axis positive rotation
              meshRef.current.rotation.y += rotateAmount;
              break;
            case 'ArrowUp': // X-axis negative rotation
              meshRef.current.rotation.x -= rotateAmount;
              break;
            case 'ArrowDown': // X-axis positive rotation
              meshRef.current.rotation.x += rotateAmount;
              break;
            case ',': // Z-axis negative rotation
              meshRef.current.rotation.z -= rotateAmount;
              break;
            case '.': // Z-axis positive rotation
              meshRef.current.rotation.z += rotateAmount;
              break;
          }
        }

        // Scale adjustments
        if (transformMode === 'scale') {
          const uniformScale = (amount: number) => {
            meshRef.current!.scale.x += amount;
            meshRef.current!.scale.y += amount;
            meshRef.current!.scale.z += amount;
          };

          switch (e.key) {
            case 'ArrowUp': // Scale up uniformly
              uniformScale(scaleAmount);
              break;
            case 'ArrowDown': // Scale down uniformly
              uniformScale(-scaleAmount);
              break;
          }
        }

        // Call the handler to update the state
        if (
          [
            'ArrowLeft',
            'ArrowRight',
            'ArrowUp',
            'ArrowDown',
            ',',
            '.',
          ].includes(e.key)
        ) {
          handleTransformChange();
        }
      };

      window.addEventListener('keydown', handleKeyDown);
      return () => {
        window.removeEventListener('keydown', handleKeyDown);
      };
    }
  }, [isSelected, transformMode]);

  // Optimize supports generation by memoizing and ensuring they follow the model
  useEffect(() => {
    let isMounted = true;

    const generateSupportGeometries = async () => {
      if (geometry) {
        if (showSupports) {
          // Use a timeout to avoid blocking the main thread
          setTimeout(() => {
            if (isMounted) {
              console.log('Generating supports, showSupports:', showSupports);
              console.log(
                'Support settings:',
                `Diameter: ${printSettings.supportDiameter}mm,`,
                `Tip: ${printSettings.supportTipDiameter}mm,`,
                `Contact depth: ${printSettings.supportContactDepth}mm,`,
                `Overhang angle: ${printSettings.overhangAngle}°`,
                `Model position: (${model.position.join(', ')})`
              );

              // Create a copy of the geometry that will be transformed according to model position/rotation
              // This ensures supports are generated in the correct world position
              const clonedGeometry = geometry.clone();

              // Apply the model's current transformation to the cloned geometry
              // This ensures supports are generated based on the current orientation
              // NOTE: We don't transform here because the support points are calculated
              // in local space then added to the group which inherits the model's transforms

              const supports = generateSupports(
                clonedGeometry,
                printSettings.supportDiameter,
                printSettings.supportTipDiameter,
                printSettings.supportContactDepth,
                printSettings.overhangAngle
              );

              setSupportGeometries(supports);
            }
          }, 0);
        } else {
          // Clear supports when showSupports is false
          console.log('Clearing supports, showSupports:', showSupports);
          setSupportGeometries([]);
        }
      } else {
        setSupportGeometries([]);
      }
    };

    generateSupportGeometries();

    return () => {
      isMounted = false;
    };
  }, [
    geometry,
    showSupports,
    printSettings.supportDiameter,
    printSettings.supportTipDiameter,
    printSettings.supportContactDepth,
    printSettings.overhangAngle,
    model.position, // Re-generate supports when position changes
    model.rotation, // Re-generate supports when rotation changes
    model.scale, // Re-generate supports when scale changes
  ]);

  const handleTransformChange = () => {
    if (meshRef.current) {
      const position = meshRef.current.position.toArray() as [
        number,
        number,
        number
      ];
      const rotation = new Euler()
        .setFromQuaternion(meshRef.current.quaternion)
        .toArray() as [number, number, number];
      const scale = meshRef.current.scale.toArray() as [number, number, number];

      // Update the model's transforms in the parent component
      onMove(position);
      onRotate(rotation);
      onScale(scale);

      // If model transformations change and the center or layFlat functions are provided
      // trigger them via callbacks
      if (
        position[0] !== model.position[0] ||
        position[1] !== model.position[1] ||
        position[2] !== model.position[2]
      ) {
        // Model was moved, if onCenterModel callback exists, can trigger it here
        if (onCenterModel && position[0] === 0 && position[2] === 0) {
          onCenterModel();
        }
      }

      if (
        rotation[0] !== model.rotation[0] ||
        rotation[1] !== model.rotation[1] ||
        rotation[2] !== model.rotation[2]
      ) {
        // Model was rotated, if onLayFlat callback exists, can trigger it here
        if (
          onLayFlat &&
          rotation[0] === 0 &&
          rotation[1] === 0 &&
          rotation[2] === 0
        ) {
          onLayFlat();
        }
      }
    }
  };

  if (isLoading) {
    return (
      <group position={new Vector3(...model.position)}>
        <mesh>
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial color="#cccccc" wireframe={true} />
        </mesh>
        <Html center>
          <div className="bg-black bg-opacity-50 text-white p-2 rounded">
            Loading... {Math.round(loadingProgress)}%
          </div>
        </Html>
      </group>
    );
  }

  if (!geometry) {
    return null;
  }

  return (
    <>
      <group
        position={new Vector3(...model.position)}
        rotation={new Euler(...model.rotation)}
        scale={new Vector3(...model.scale)}
      >
        <mesh
          ref={meshRef}
          geometry={geometry}
          onClick={(e) => {
            e.stopPropagation();
            onSelect();
          }}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            color={isSelected ? '#88ccff' : '#ffffff'}
            roughness={0.4}
            metalness={0.2}
          />
        </mesh>

        {showSupports &&
          supportGeometries.map((supportGeometry, index) => (
            <mesh key={index} geometry={supportGeometry} castShadow>
              <meshStandardMaterial
                color="#aaaaaa"
                roughness={0.7}
                transparent
                opacity={0.8}
              />
            </mesh>
          ))}
      </group>

      {isSelected && (
        <TransformControls
          ref={transformRef}
          mode={transformMode}
          onMouseUp={handleTransformChange}
          onObjectChange={handleTransformChange}
          size={0.7}
          showX
          showY
          showZ
          // Make the controls more sensitive and trackpad-friendly
          translationSnap={0.1}
          rotationSnap={Math.PI / 36} // 5 degrees
          scaleSnap={0.05}
        />
      )}
    </>
  );
}
