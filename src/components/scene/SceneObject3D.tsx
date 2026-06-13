'use client';

import React, { useRef, useEffect, useState, useMemo } from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import { SceneObjectTypes } from '@/utils/SceneRegistry';
import { ModelObject } from '@/types/ModelObject';
import { SupportObject } from '@/types/SupportObject';
import { ObjectType } from '@/types/SceneObject';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { useSceneStore } from '@/lib/store';
import { buildOverhangColors } from '@/utils/overhang';

// For type safety with the ref
type MeshWithGeometry = THREE.Mesh & {
  geometry: THREE.BufferGeometry;
};

// Props for the scene object component
interface SceneObject3DProps {
  sceneObject: SceneObjectTypes;
  isSelected?: boolean;
  isHighlighted?: boolean;
  isPreview?: boolean;
  onSelect?: (intersection?: THREE.Intersection) => void;
  registerObject?: (id: string, object: THREE.Object3D) => void;
  unregisterObject?: (id: string) => void;
}

// Component for rendering different types of scene objects
export default function SceneObject3D({
  sceneObject,
  isSelected = false,
  isHighlighted = false,
  isPreview = false,
  onSelect,
  registerObject,
  unregisterObject,
}: SceneObject3DProps) {
  // Global model display opacity (lets the user see inside hollow parts).
  const modelOpacity = useSceneStore((s) => s.modelOpacity);
  const overhangView = useSceneStore((s) => s.overhangView);
  const overhangAngle = useSceneStore((s) => s.overhangAngle);

  // Ref to the rendered mesh
  const meshRef = useRef<MeshWithGeometry>(null);

  // In the group case, we need to use a different type
  const groupRef = useRef<THREE.Group>(null);

  // State for holding the geometry
  const [geometry, setGeometry] = useState<THREE.BufferGeometry | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Overhang heat-map geometry (red where the model faces downward and needs
  // support), recomputed when the model is rotated or the threshold changes.
  const rx = sceneObject.rotation.x;
  const ry = sceneObject.rotation.y;
  const rz = sceneObject.rotation.z;
  const overhangGeometry = useMemo(() => {
    if (!overhangView || sceneObject.type !== ObjectType.MODEL) return null;
    const g = (sceneObject as ModelObject).geometry || geometry;
    if (!g) return null;
    return buildOverhangColors(g, new THREE.Euler(rx, ry, rz), overhangAngle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overhangView, overhangAngle, geometry, rx, ry, rz, sceneObject.type]);

  // Register with the selection manager if provided
  useEffect(() => {
    // Register the appropriate ref based on object type
    if (registerObject && sceneObject.id) {
      if (sceneObject.type === ObjectType.GROUP && groupRef.current) {
        registerObject(sceneObject.id, groupRef.current);
      } else if (meshRef.current) {
        registerObject(sceneObject.id, meshRef.current);
      }

      return () => {
        if (unregisterObject) {
          unregisterObject(sceneObject.id);
        }
      };
    }
    // `geometry` / `isLoading` are included so we re-register once the real STL
    // mesh replaces the loading placeholder — otherwise consumers (e.g. auto
    // support generation) keep a stale reference to the 1×1 placeholder box.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    sceneObject.id,
    registerObject,
    unregisterObject,
    sceneObject.type,
    geometry,
    isLoading,
  ]);

  // Effect to load model geometry if needed
  useEffect(() => {
    async function loadModelGeometry() {
      // Only load for model objects with a URL
      if (sceneObject.type !== ObjectType.MODEL) return;

      const modelObject = sceneObject as ModelObject;

      // Skip if already loaded or loading
      if (modelObject.geometry || isLoading) return;

      try {
        setIsLoading(true);

        // Create STL loader
        const loader = new STLLoader();

        // Load the STL file
        const geometry = await new Promise<THREE.BufferGeometry>(
          (resolve, reject) => {
            loader.load(
              modelObject.url,
              resolve,
              (event) => {
                const progress = Math.round(
                  (event.loaded / (event.total || 1)) * 100
                );
                modelObject.updateLoadProgress(progress);
              },
              reject
            );
          }
        );

        // Update the model object with the loaded geometry
        modelObject.setGeometry(geometry);
        setGeometry(geometry);
        setIsLoading(false);
      } catch (error) {
        console.error('Error loading model:', error);
        setLoadError(
          error instanceof Error ? error.message : 'Failed to load model'
        );
        setIsLoading(false);
      }
    }

    loadModelGeometry();
  }, [sceneObject]);

  // Render different objects based on type
  const renderObject = () => {
    const commonProps = {
      position: new THREE.Vector3(
        sceneObject.position.x,
        sceneObject.position.y,
        sceneObject.position.z
      ),
      rotation: new THREE.Euler(
        sceneObject.rotation.x,
        sceneObject.rotation.y,
        sceneObject.rotation.z
      ),
      scale: new THREE.Vector3(
        sceneObject.scale.x,
        sceneObject.scale.y,
        sceneObject.scale.z
      ),
    };

    switch (sceneObject.type) {
      case ObjectType.MODEL: {
        const modelObject = sceneObject as ModelObject;

        // Use loaded geometry if available
        const modelGeometry = modelObject.geometry || geometry;

        if (isLoading) {
          // Render loading placeholder
          return (
            <mesh
              {...commonProps}
              ref={meshRef}
              onClick={(e) => {
                e.stopPropagation();
                // Important: make sure it's the first intersection
                if (onSelect && e.intersections && e.intersections.length > 0) {
                  console.log('Model intersection data:', {
                    point: e.intersections[0].point.toArray(),
                    distance: e.intersections[0].distance,
                    face: e.intersections[0].face
                      ? 'Has face data'
                      : 'No face data',
                  });
                  onSelect(e.intersections[0]);
                } else if (onSelect) {
                  console.warn('Click detected but no intersections found');
                  onSelect();
                }
              }}
            >
              <boxGeometry args={[1, 1, 1]} />
              <meshStandardMaterial
                color="#cccccc"
                wireframe
                opacity={0.6}
                transparent
              />
              {renderLoadingIndicator(modelObject.loadProgress)}
            </mesh>
          );
        }

        if (loadError) {
          // Render error indicator
          return (
            <mesh
              {...commonProps}
              ref={meshRef}
              onClick={(e) => {
                e.stopPropagation();
                if (onSelect) onSelect(e.intersections[0]);
              }}
            >
              <sphereGeometry args={[0.5, 8, 8]} />
              <meshStandardMaterial color="red" />
              {renderErrorIndicator()}
            </mesh>
          );
        }

        if (!modelGeometry) {
          // Fallback if no geometry available
          return (
            <mesh
              {...commonProps}
              ref={meshRef}
              onClick={(e) => {
                e.stopPropagation();
                if (onSelect) onSelect(e.intersections[0]);
              }}
            >
              <boxGeometry args={[1, 1, 1]} />
              <meshStandardMaterial
                color={sceneObject.material.color}
                opacity={isPreview ? 0.5 : sceneObject.material.opacity}
                transparent={isPreview || sceneObject.material.opacity < 1}
                wireframe={isPreview}
              />
            </mesh>
          );
        }

        // Render the actual model
        return (
          <mesh
            {...commonProps}
            ref={meshRef}
            onClick={(e) => {
              e.stopPropagation();
              // Ensure we pass the object reference for better debugging
              if (e.intersections && e.intersections.length > 0) {
                // Add our mesh ref to the intersection object for debugging
                const intersection = e.intersections[0];
                if (meshRef.current) {
                  console.log(
                    'Adding mesh ref to intersection for better debugging'
                  );
                  intersection.object = meshRef.current;
                }

                console.log('Model intersection data:', {
                  point: intersection.point.toArray(),
                  distance: intersection.distance,
                  face: intersection.face ? 'Has face data' : 'No face data',
                  object: intersection.object
                    ? 'Has object reference'
                    : 'No object reference',
                  worldPos: meshRef.current
                    ? new THREE.Vector3()
                        .setFromMatrixPosition(meshRef.current.matrixWorld)
                        .toArray()
                    : 'No mesh ref',
                  modelMatrix: meshRef.current?.matrix
                    ? 'Has matrix'
                    : 'No matrix',
                  worldMatrix: meshRef.current?.matrixWorld
                    ? 'Has world matrix'
                    : 'No world matrix',
                });

                if (onSelect) onSelect(intersection);
              } else if (onSelect) {
                console.warn('Click detected but no intersections found');
                onSelect();
              }
            }}
            geometry={overhangGeometry ?? modelGeometry}
          >
            <meshStandardMaterial
              // Key flips with transparency/overhang so R3F rebuilds the
              // material — a standard material won't switch transparent or
              // vertexColors at runtime otherwise (this is why the opacity
              // slider appeared to do nothing).
              key={`${isPreview || modelOpacity < 1 ? 't' : 's'}-${
                overhangGeometry ? 'oh' : 'n'
              }`}
              vertexColors={!!overhangGeometry}
              color={
                overhangGeometry
                  ? '#ffffff'
                  : isSelected
                  ? '#88ccff'
                  : sceneObject.material.color
              }
              opacity={
                isPreview ? 0.5 : (sceneObject.material.opacity ?? 1) * modelOpacity
              }
              transparent={isPreview || modelOpacity < 1}
              depthWrite={modelOpacity >= 1}
              side={modelOpacity < 1 ? THREE.DoubleSide : THREE.FrontSide}
              roughness={sceneObject.material.roughness}
              metalness={sceneObject.material.metalness}
              emissive={isHighlighted ? '#444499' : undefined}
              emissiveIntensity={isHighlighted ? 0.5 : 0}
              wireframe={isPreview}
            />
          </mesh>
        );
      }

      case ObjectType.SUPPORT: {
        const supportObject = sceneObject as SupportObject;

        // If support has generated geometry, use it. The geometry is already
        // baked in world space (generateGeometry translates it to basePoint),
        // so the mesh itself must stay at the origin — applying the object's
        // position here too would double-offset the support (the old bug that
        // made supports appear scattered away from where they were placed).
        if (supportObject.geometry) {
          return (
            <mesh
              position={[0, 0, 0]}
              ref={meshRef}
              onClick={(e) => {
                e.stopPropagation();
                if (onSelect) onSelect(e.intersections[0]);
              }}
              geometry={supportObject.geometry}
            >
              <meshStandardMaterial
                color={isSelected ? '#ff5555' : sceneObject.material.color}
                opacity={sceneObject.material.opacity}
                transparent
                roughness={sceneObject.material.roughness}
                metalness={sceneObject.material.metalness}
                emissive={isHighlighted ? '#884444' : undefined}
                emissiveIntensity={isHighlighted ? 0.5 : 0}
              />
            </mesh>
          );
        }

        // Fallback for supports without geometry
        return (
          <mesh
            {...commonProps}
            ref={meshRef}
            onClick={(e) => {
              e.stopPropagation();
              if (onSelect) onSelect(e.intersections[0]);
            }}
          >
            <cylinderGeometry args={[0.2, 0.4, 5, 16]} />
            <meshStandardMaterial
              color={isSelected ? '#ff5555' : sceneObject.material.color}
              opacity={sceneObject.material.opacity}
              transparent
            />
          </mesh>
        );
      }

      case ObjectType.GROUP: {
        // For groups, just render a bounding box representation
        // Children will be rendered separately
        return (
          <group
            {...commonProps}
            ref={groupRef}
            onClick={(e) => {
              e.stopPropagation();
              if (onSelect) onSelect(e.intersections[0]);
            }}
          >
            {/* Group bounding box visualization if selected */}
            {isSelected && (
              <lineSegments>
                <edgesGeometry attach="geometry">
                  <boxGeometry
                    args={[
                      sceneObject.boundingBox.max.x -
                        sceneObject.boundingBox.min.x,
                      sceneObject.boundingBox.max.y -
                        sceneObject.boundingBox.min.y,
                      sceneObject.boundingBox.max.z -
                        sceneObject.boundingBox.min.z,
                    ]}
                  />
                </edgesGeometry>
                <lineBasicMaterial
                  attach="material"
                  color="#44aaff"
                  transparent
                  opacity={0.7}
                />
              </lineSegments>
            )}
          </group>
        );
      }

      default: {
        // Default fallback for other object types
        return (
          <mesh
            {...commonProps}
            ref={meshRef}
            onClick={(e) => {
              e.stopPropagation();
              if (onSelect) onSelect(e.intersections[0]);
            }}
          >
            <sphereGeometry args={[0.5, 16, 16]} />
            <meshStandardMaterial
              color={isSelected ? '#88ccff' : sceneObject.material.color}
              opacity={sceneObject.material.opacity}
              transparent={sceneObject.material.opacity < 1}
            />
          </mesh>
        );
      }
    }
  };

  // Helper to render loading indicator
  const renderLoadingIndicator = (progress?: number) => {
    return (
      <Html center>
        <div className="bg-black bg-opacity-70 text-white px-3 py-2 rounded text-sm">
          Loading... {(progress ?? 0).toFixed(0)}%
        </div>
      </Html>
    );
  };

  // Helper to render error indicator
  const renderErrorIndicator = () => {
    return (
      <Html center>
        <div className="bg-red-900 bg-opacity-70 text-white px-3 py-2 rounded text-sm">
          Error: {loadError || 'Failed to load'}
        </div>
      </Html>
    );
  };

  // Render the appropriate object type
  return renderObject();
}
