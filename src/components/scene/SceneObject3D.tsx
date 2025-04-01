'use client';

import React, { useRef, useEffect, useState } from 'react';
import * as THREE from 'three';
import { useLoader } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { SceneObjectTypes } from '@/utils/SceneRegistry';
import { ModelObject } from '@/types/ModelObject';
import { SupportObject } from '@/types/SupportObject';
import { ObjectType } from '@/types/SceneObject';

// Import manually due to typing issues

const STLLoader = require('three/examples/jsm/loaders/STLLoader').STLLoader;

// Props for the scene object component
interface SceneObject3DProps {
  sceneObject: SceneObjectTypes;
  isSelected?: boolean;
  isHighlighted?: boolean;
  isPreview?: boolean;
  onSelect?: () => void;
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
  // Ref to the rendered mesh
  const meshRef = useRef<THREE.Mesh>(null);

  // State for holding the geometry
  const [geometry, setGeometry] = useState<THREE.BufferGeometry | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Register with the selection manager if provided
  useEffect(() => {
    if (meshRef.current && registerObject) {
      registerObject(sceneObject.id, meshRef.current);

      return () => {
        if (unregisterObject) {
          unregisterObject(sceneObject.id);
        }
      };
    }
  }, [sceneObject.id, registerObject, unregisterObject]);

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
            <mesh {...commonProps} ref={meshRef} onClick={onSelect}>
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
            <mesh {...commonProps} ref={meshRef} onClick={onSelect}>
              <sphereGeometry args={[0.5, 8, 8]} />
              <meshStandardMaterial color="red" />
              {renderErrorIndicator()}
            </mesh>
          );
        }

        if (!modelGeometry) {
          // Fallback if no geometry available
          return (
            <mesh {...commonProps} ref={meshRef} onClick={onSelect}>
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
            onClick={onSelect}
            geometry={modelGeometry}
          >
            <meshStandardMaterial
              color={isSelected ? '#88ccff' : sceneObject.material.color}
              opacity={isPreview ? 0.5 : sceneObject.material.opacity}
              transparent={isPreview || sceneObject.material.opacity < 1}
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

        // If support has generated geometry, use it
        if (supportObject.geometry) {
          return (
            <mesh
              {...commonProps}
              ref={meshRef}
              onClick={onSelect}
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
          <mesh {...commonProps} ref={meshRef} onClick={onSelect}>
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
          <group {...commonProps} ref={meshRef as any} onClick={onSelect}>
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
          <mesh {...commonProps} ref={meshRef} onClick={onSelect}>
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
  const renderLoadingIndicator = (progress: number) => {
    return (
      <Html center>
        <div className="bg-black bg-opacity-70 text-white px-3 py-2 rounded text-sm">
          Loading... {progress.toFixed(0)}%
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
