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
  generateSupport,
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
  isSupportMode?: boolean;
  onDeleteSupport?: (modelId: string, supportId: string) => void;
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
  isSupportMode = false,
  onDeleteSupport,
}: ModelObjectProps) {
  const meshRef = useRef<Mesh>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const transformRef = useRef<any>(null);
  const [supportGeometries, setSupportGeometries] = useState<BufferGeometry[]>(
    []
  );
  const [manualSupportGeometries, setManualSupportGeometries] = useState<
    {
      geometry: BufferGeometry;
      supportId: string;
    }[]
  >([]);
  const [geometry, setGeometry] = useState<BufferGeometry | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [selectedSupportId, setSelectedSupportId] = useState<string | null>(
    null
  );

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
    if (
      isSelected &&
      meshRef.current &&
      transformRef.current &&
      !isSupportMode
    ) {
      // Use optional chaining to safely access attach method
      transformRef.current?.attach?.(meshRef.current);
    }
  }, [isSelected, isSupportMode]);

  // Update the transform mode when it changes
  useEffect(() => {
    if (transformRef.current) {
      transformRef.current.setMode(transformMode);
    }
  }, [transformMode]);

  // This adds keyboard shortcuts for transform operations for users who have trouble with trackpad
  useEffect(() => {
    if (isSelected && !isSupportMode) {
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
        else if (transformMode === 'rotate') {
          switch (e.key) {
            case 'ArrowLeft': // Rotate around Y-axis negative
              meshRef.current.rotateY(-rotateAmount);
              break;
            case 'ArrowRight': // Rotate around Y-axis positive
              meshRef.current.rotateY(rotateAmount);
              break;
            case 'ArrowUp': // Rotate around X-axis negative
              meshRef.current.rotateX(-rotateAmount);
              break;
            case 'ArrowDown': // Rotate around X-axis positive
              meshRef.current.rotateX(rotateAmount);
              break;
            case ',': // Rotate around Z-axis negative
              meshRef.current.rotateZ(-rotateAmount);
              break;
            case '.': // Rotate around Z-axis positive
              meshRef.current.rotateZ(rotateAmount);
              break;
          }
        }

        // Scale adjustments
        else if (transformMode === 'scale') {
          switch (e.key) {
            case 'ArrowLeft': // Scale X-axis negative
              meshRef.current.scale.x = Math.max(
                0.1,
                meshRef.current.scale.x - scaleAmount
              );
              break;
            case 'ArrowRight': // Scale X-axis positive
              meshRef.current.scale.x += scaleAmount;
              break;
            case 'ArrowUp': // Scale Y-axis positive
              meshRef.current.scale.y += scaleAmount;
              break;
            case 'ArrowDown': // Scale Y-axis negative
              meshRef.current.scale.y = Math.max(
                0.1,
                meshRef.current.scale.y - scaleAmount
              );
              break;
            case ',': // Scale Z-axis negative
              meshRef.current.scale.z = Math.max(
                0.1,
                meshRef.current.scale.z - scaleAmount
              );
              break;
            case '.': // Scale Z-axis positive
              meshRef.current.scale.z += scaleAmount;
              break;
            case '=':
            case '+': // Uniform scale up
              meshRef.current.scale.x += scaleAmount;
              meshRef.current.scale.y += scaleAmount;
              meshRef.current.scale.z += scaleAmount;
              break;
            case '-': // Uniform scale down
              meshRef.current.scale.x = Math.max(
                0.1,
                meshRef.current.scale.x - scaleAmount
              );
              meshRef.current.scale.y = Math.max(
                0.1,
                meshRef.current.scale.y - scaleAmount
              );
              meshRef.current.scale.z = Math.max(
                0.1,
                meshRef.current.scale.z - scaleAmount
              );
              break;
          }
        }

        // Apply transforms after key interactions
        handleTransformChange();
      };

      window.addEventListener('keydown', handleKeyDown);
      return () => {
        window.removeEventListener('keydown', handleKeyDown);
      };
    }
  }, [isSelected, transformMode, isSupportMode]);

  // Generate automatic support structures for overhangs
  useEffect(() => {
    let isMounted = true;

    const generateSupportGeometries = async () => {
      if (
        geometry &&
        showSupports &&
        !isSupportMode && // Don't generate automatic supports in manual support mode
        printSettings
      ) {
        try {
          // Generate supports based on the current model transforms
          const transformedGeometry = geometry.clone();

          // Apply the model's transforms to the geometry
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

          // Generate the supports
          const supports = await generateSupports(
            transformedGeometry,
            printSettings.overhangAngle,
            printSettings.supportDiameter,
            printSettings.supportTipDiameter,
            printSettings.supportContactDepth
          );

          if (isMounted) {
            setSupportGeometries(supports);
          }
        } catch (error) {
          console.error('Error generating supports:', error);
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
    isSupportMode, // Re-evaluate when support mode changes
  ]);

  // Generate geometries for manual supports
  useEffect(() => {
    if (!model.supports || !showSupports || !Array.isArray(model.supports)) {
      setManualSupportGeometries([]);
      return;
    }

    // Create geometries for each manual support
    const supportGeoms = model.supports.map((support) => {
      const geometry = generateSupport(
        support.contactPoint,
        support.basePoint,
        support.diameter,
        support.tipDiameter,
        support.style
      );

      return {
        geometry,
        supportId: support.id,
      };
    });

    setManualSupportGeometries(supportGeoms);
  }, [model.supports, showSupports]);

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

  // Handle support click
  const handleSupportClick = (
    e: { stopPropagation: () => void },
    supportId: string
  ) => {
    e.stopPropagation(); // Prevent model selection

    // Toggle support selection
    setSelectedSupportId((prev) => (prev === supportId ? null : supportId));
  };

  // Handle keyboard events for deleting selected support
  useEffect(() => {
    if (!selectedSupportId) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Delete or Backspace key pressed
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedSupportId && onDeleteSupport) {
          onDeleteSupport(model.id, selectedSupportId);
          setSelectedSupportId(null);
        }
      }
      // Escape key to deselect
      else if (e.key === 'Escape') {
        setSelectedSupportId(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [selectedSupportId, onDeleteSupport, model.id]);

  // Clear selected support when changing models
  useEffect(() => {
    setSelectedSupportId(null);
  }, [model.id, isSupportMode]);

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
            transparent={isSupportMode}
            opacity={isSupportMode ? 0.7 : 1}
          />
        </mesh>

        {/* Auto-generated supports */}
        {showSupports &&
          !isSupportMode &&
          supportGeometries.map((supportGeometry, index) => (
            <mesh
              key={`auto-support-${index}`}
              geometry={supportGeometry}
              castShadow
            >
              <meshStandardMaterial
                color="#aaaaaa"
                roughness={0.7}
                transparent
                opacity={0.8}
              />
            </mesh>
          ))}

        {/* Manual supports */}
        {showSupports &&
          manualSupportGeometries.map((support) => (
            <mesh
              key={support.supportId}
              geometry={support.geometry}
              castShadow
              onClick={(e) => handleSupportClick(e, support.supportId)}
            >
              <meshStandardMaterial
                color={
                  selectedSupportId === support.supportId
                    ? '#ff5555'
                    : '#55aacc'
                }
                roughness={0.7}
                transparent
                opacity={0.9}
                emissive={
                  selectedSupportId === support.supportId
                    ? '#880000'
                    : '#000000'
                }
                emissiveIntensity={
                  selectedSupportId === support.supportId ? 0.5 : 0
                }
              />
            </mesh>
          ))}
      </group>

      {/* Keyboard shortcut hint */}
      {selectedSupportId && (
        <group position={[0, -5, 0]}>
          <Html center position={[0, 10, 0]}>
            <div className="bg-gray-800 text-white px-3 py-1 rounded-md text-sm opacity-90">
              Press Delete or Backspace to remove selected support
            </div>
          </Html>
        </group>
      )}

      {isSelected && !isSupportMode && (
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
