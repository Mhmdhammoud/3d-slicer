'use client';

import { useState, useEffect, useRef } from 'react';
import {
  sliceModel,
  generateInfill,
  generatePerimeters,
} from '@/utils/modelUtils';
import { generateGCode } from '@/utils/gcodeUtils';
import { PrintSettings } from '@/types';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, Grid, Html } from '@react-three/drei';
import * as THREE from 'three';

interface SlicePreviewProps {
  geometry: THREE.BufferGeometry | null;
  printSettings: PrintSettings;
  onClose: () => void;
}

// Helper component to fit camera to object
function CameraFitter({ geometry }: { geometry: THREE.BufferGeometry | null }) {
  const { camera, controls } = useThree();
  const hasAdjusted = useRef(false);

  useEffect(() => {
    if (!geometry || hasAdjusted.current) return;

    // Create a bounding box from the geometry
    const box = new THREE.Box3().setFromBufferAttribute(
      geometry.getAttribute('position') as THREE.BufferAttribute
    );

    // Get box dimensions
    const size = new THREE.Vector3();
    box.getSize(size);

    // Get box center
    const center = new THREE.Vector3();
    box.getCenter(center);

    // Calculate a good distance to view the entire model
    const maxDimension = Math.max(size.x, size.y, size.z);
    const fitOffset = 1.5; // Extra space around the model

    const fov =
      camera instanceof THREE.PerspectiveCamera
        ? camera.fov * (Math.PI / 180)
        : 45;
    const distance = (maxDimension / (2 * Math.tan(fov / 2))) * fitOffset;

    // Set camera position to look at center
    camera.position.set(
      center.x + distance,
      center.y + distance * 0.7,
      center.z + distance
    );

    // Ensure we're looking at the center
    if (controls) {
      // Safely access controls properties using type assertion to unknown first
      const orbitControls = controls as unknown;

      // Now check if it has the expected properties
      if (
        orbitControls &&
        typeof orbitControls === 'object' &&
        'target' in orbitControls &&
        'update' in orbitControls &&
        typeof (orbitControls as any).update === 'function'
      ) {
        (orbitControls as any).target.set(center.x, center.y, center.z);
        (orbitControls as any).update();
      }
    }

    hasAdjusted.current = true;
  }, [geometry, camera, controls]);

  return null;
}

export default function SlicePreview({
  geometry,
  printSettings,
  onClose,
}: SlicePreviewProps) {
  const [currentLayer, setCurrentLayer] = useState(0);
  const [totalLayers, setTotalLayers] = useState(0);
  const [slices, setSlices] = useState<THREE.BufferGeometry[]>([]);
  const [showPerimeters, setShowPerimeters] = useState(true);
  const [showInfill, setShowInfill] = useState(true);
  const [showPaths, setShowPaths] = useState(true);
  const [infillPattern, setInfillPattern] = useState<
    'grid' | 'triangular' | 'honeycomb' | 'concentric'
  >('grid');
  const [perimeterGeometry, setPerimeterGeometry] =
    useState<THREE.BufferGeometry | null>(null);
  const [infillGeometry, setInfillGeometry] =
    useState<THREE.BufferGeometry | null>(null);
  const [pathGeometry, setPathGeometry] = useState<THREE.BufferGeometry | null>(
    null
  );
  const [allPerimeters, setAllPerimeters] = useState<THREE.BufferGeometry[]>(
    []
  );
  const [allInfills, setAllInfills] = useState<THREE.BufferGeometry[]>([]);
  const [allPaths, setAllPaths] = useState<THREE.BufferGeometry[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingProgress, setProcessingProgress] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const animationRef = useRef<number | null>(null);
  const [animationSpeed, setAnimationSpeed] = useState(1);
  const lastTimeRef = useRef<number>(0);

  // Initial slice generation
  useEffect(() => {
    if (geometry) {
      setIsProcessing(true);
      setProcessingProgress(0);

      // Process in a non-blocking way
      setTimeout(async () => {
        try {
          // Slice the model
          const slicedGeometry = sliceModel(
            geometry,
            printSettings.layerHeight
          );
          setSlices(slicedGeometry);
          setTotalLayers(slicedGeometry.length);

          const perimeters: THREE.BufferGeometry[] = [];
          const infills: THREE.BufferGeometry[] = [];
          const paths: THREE.BufferGeometry[] = [];

          // Pre-process all layers
          for (let i = 0; i < slicedGeometry.length; i++) {
            setProcessingProgress(Math.round((i / slicedGeometry.length) * 90));

            // Generate perimeters
            const perimeter = generatePerimeters(slicedGeometry[i]);
            perimeters.push(perimeter);

            // Generate infill based on pattern
            const infill = generateInfill(
              slicedGeometry[i],
              printSettings.infillDensity,
              infillPattern
            );
            infills.push(infill);

            // Generate tool path visualization
            const path = createToolpathVisualization(perimeter, infill);
            paths.push(path);

            // Allow UI to update
            if (i % 5 === 0) {
              await new Promise((resolve) => setTimeout(resolve, 0));
            }
          }

          setAllPerimeters(perimeters);
          setAllInfills(infills);
          setAllPaths(paths);

          // Set initial layer visualization
          if (slicedGeometry.length > 0) {
            setPerimeterGeometry(perimeters[0]);
            setInfillGeometry(infills[0]);
            setPathGeometry(paths[0]);
          }

          setProcessingProgress(100);
        } catch (error) {
          console.error('Error processing model:', error);
        } finally {
          setIsProcessing(false);
        }
      }, 100);
    }
  }, [
    geometry,
    printSettings.layerHeight,
    printSettings.infillDensity,
    infillPattern,
  ]);

  // Update displayed layer when currentLayer changes
  useEffect(() => {
    if (slices.length > 0 && currentLayer < slices.length) {
      if (allPerimeters.length > currentLayer) {
        setPerimeterGeometry(allPerimeters[currentLayer]);
      }

      if (allInfills.length > currentLayer) {
        setInfillGeometry(allInfills[currentLayer]);
      }

      if (allPaths.length > currentLayer) {
        setPathGeometry(allPaths[currentLayer]);
      }
    }
  }, [currentLayer, slices, allPerimeters, allInfills, allPaths]);

  // Animation loop for layer playback
  useEffect(() => {
    if (!isPlaying) {
      if (animationRef.current !== null) {
        cancelAnimationFrame(animationRef.current);
        animationRef.current = null;
      }
      return;
    }

    const animate = (time: number) => {
      // Only update every N milliseconds based on speed
      const interval = 1000 / animationSpeed;
      if (time - lastTimeRef.current > interval) {
        lastTimeRef.current = time;
        setCurrentLayer((prevLayer) => {
          if (prevLayer >= totalLayers - 1) {
            setIsPlaying(false);
            return prevLayer;
          }
          return prevLayer + 1;
        });
      }

      animationRef.current = requestAnimationFrame(animate);
    };

    lastTimeRef.current = performance.now();
    animationRef.current = requestAnimationFrame(animate);

    return () => {
      if (animationRef.current !== null) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [isPlaying, totalLayers, animationSpeed]);

  // Create a visualization for the print toolpath
  const createToolpathVisualization = (
    perimeter: THREE.BufferGeometry,
    infill: THREE.BufferGeometry
  ): THREE.BufferGeometry => {
    // This creates a sequential path that the printer would follow
    // Combine perimeter and infill into a visualized toolpath
    const pathGeometry = new THREE.BufferGeometry();

    const perPos = perimeter.getAttribute('position');
    const infPos = infill.getAttribute('position');

    if (!perPos || !infPos) {
      return new THREE.BufferGeometry();
    }

    // Collect all points in the order they would be printed
    const pathPoints: number[] = [];

    // First add perimeter points (outlines)
    for (let i = 0; i < perPos.count; i++) {
      pathPoints.push(perPos.getX(i), perPos.getY(i), perPos.getZ(i));
    }

    // Then add infill points
    for (let i = 0; i < infPos.count; i++) {
      pathPoints.push(infPos.getX(i), infPos.getY(i), infPos.getZ(i));
    }

    // Create sequential path
    pathGeometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(pathPoints, 3)
    );

    return pathGeometry;
  };

  const handleExportGCode = async () => {
    if (!geometry || slices.length === 0) return;

    setIsProcessing(true);
    setProcessingProgress(0);

    try {
      // Generate all perimeters and infills for all layers if not already done
      if (allPerimeters.length === 0 || allInfills.length === 0) {
        const perimeters: THREE.BufferGeometry[] = [];
        const infills: THREE.BufferGeometry[] = [];

        // Process each layer
        for (let i = 0; i < slices.length; i++) {
          // Update progress
          setProcessingProgress(Math.round((i / slices.length) * 100));

          // Generate perimeters
          const perimeter = generatePerimeters(slices[i]);
          perimeters.push(perimeter);

          // Generate infill with the current pattern
          const infill = generateInfill(
            slices[i],
            printSettings.infillDensity,
            infillPattern
          );
          infills.push(infill);

          // Allow UI to update
          await new Promise((resolve) => setTimeout(resolve, 0));
        }

        setAllPerimeters(perimeters);
        setAllInfills(infills);
      }

      // Generate G-code
      setProcessingProgress(90);
      const gcode = generateGCode(
        slices,
        allPerimeters,
        allInfills,
        printSettings
      );

      // Create a blob and download it
      setProcessingProgress(95);
      const blob = new Blob([gcode], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'print.gcode';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      setProcessingProgress(100);
    } catch (error) {
      console.error('Error generating G-code:', error);
    } finally {
      setIsProcessing(false);
    }
  };

  // Layer navigation controls
  const incrementLayer = () => {
    if (currentLayer < totalLayers - 1) {
      setCurrentLayer(currentLayer + 1);
    }
  };

  const decrementLayer = () => {
    if (currentLayer > 0) {
      setCurrentLayer(currentLayer - 1);
    }
  };

  const togglePlay = () => {
    setIsPlaying(!isPlaying);
  };

  const resetToFirstLayer = () => {
    setCurrentLayer(0);
  };

  const goToLastLayer = () => {
    setCurrentLayer(totalLayers - 1);
  };

  const handleInfillPatternChange = (
    e: React.ChangeEvent<HTMLSelectElement>
  ) => {
    const newPattern = e.target.value as
      | 'grid'
      | 'triangular'
      | 'honeycomb'
      | 'concentric';
    setInfillPattern(newPattern);

    // Regenerate infill for current layer with new pattern
    if (slices.length > 0 && currentLayer < slices.length) {
      const newInfill = generateInfill(
        slices[currentLayer],
        printSettings.infillDensity,
        newPattern
      );
      setInfillGeometry(newInfill);
    }
  };

  if (!geometry) return null;

  // Calculate print time and material usage (more detailed calculation)
  const bbox = new THREE.Box3().setFromBufferAttribute(
    geometry.getAttribute('position') as THREE.BufferAttribute
  );
  const size = new THREE.Vector3();
  bbox.getSize(size);

  // More precise volume calculation
  const volume = size.x * size.y * size.z;

  // Improved print time estimation based on more factors
  const printTimeBasic = Math.round((volume / printSettings.printSpeed) * 60); // Minutes
  const perimeterPercentage = 0.3; // 30% of the time is spent on perimeters
  const infillPercentage = printSettings.infillDensity / 100; // Time percentage based on infill
  const printTimeWithInfill =
    printTimeBasic * (perimeterPercentage + infillPercentage * 0.7);
  // Add time for travel moves and layer changes
  const printTimeTotal = Math.round(printTimeWithInfill * 1.2);

  // Better filament usage calculation
  const filamentDensity = 1.24; // g/cm³ for PLA
  const filamentVolume =
    volume * ((printSettings.infillDensity / 100) * 0.7 + 0.3); // Volume considering infill
  const filamentWeight = (filamentVolume * filamentDensity).toFixed(2); // Weight in grams
  const filamentUsage = filamentVolume.toFixed(2); // Cubic cm

  return (
    <div className="fixed inset-0 bg-black bg-opacity-80 flex items-center justify-center z-50">
      <div className="bg-gray-800 p-6 rounded-lg w-4/5 h-4/5 flex flex-col">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-xl text-white font-bold">Resin Slice Preview</h2>
          <button onClick={onClose} className="text-white hover:text-gray-300">
            Close
          </button>
        </div>

        {isProcessing && (
          <div className="absolute inset-0 bg-black bg-opacity-70 flex flex-col items-center justify-center z-10">
            <div className="bg-gray-800 p-6 rounded-lg w-96 text-center">
              <h3 className="text-white text-lg mb-3">
                {processingProgress < 100
                  ? 'Processing slices...'
                  : 'Generating G-code...'}
              </h3>
              <div className="w-full bg-gray-700 rounded-full h-4">
                <div
                  className="bg-blue-600 h-4 rounded-full"
                  style={{ width: `${processingProgress}%` }}
                ></div>
              </div>
              <p className="text-white mt-2">{processingProgress}%</p>
            </div>
          </div>
        )}

        <div className="flex flex-1 gap-4">
          <div className="flex-1 bg-black rounded overflow-hidden relative">
            <Canvas
              camera={{
                position: [5, 10, 10],
                fov: 40,
                near: 0.1,
                far: 1000,
              }}
            >
              <ambientLight intensity={0.7} />
              <directionalLight position={[10, 10, 10]} intensity={1} />
              <directionalLight position={[-10, 10, -10]} intensity={0.5} />

              {/* Add a helper axis to show orientation */}
              <axesHelper args={[5]} />

              {/* Show the original model with transparency for reference */}
              {geometry && (
                <mesh position={[0, 0, 0]}>
                  <primitive object={geometry} />
                  <meshStandardMaterial
                    color="#335577"
                    transparent
                    opacity={0.15}
                    wireframe={false}
                  />
                </mesh>
              )}

              {/* Show the current slice */}
              {slices.length > 0 && currentLayer < slices.length && (
                <mesh>
                  <primitive object={slices[currentLayer]} />
                  <meshStandardMaterial
                    color="#00aaff"
                    roughness={0.4}
                    metalness={0.3}
                    transparent
                    opacity={0.3}
                  />
                </mesh>
              )}

              {showPerimeters && perimeterGeometry && (
                <line>
                  <primitive object={perimeterGeometry} />
                  <lineBasicMaterial color="#ff0000" linewidth={2} />
                </line>
              )}

              {showInfill && infillGeometry && (
                <line>
                  <primitive object={infillGeometry} />
                  <lineBasicMaterial color="#00ff00" linewidth={1} />
                </line>
              )}

              {showPaths && pathGeometry && (
                <line>
                  <primitive object={pathGeometry} />
                  <lineBasicMaterial color="#ffaa00" linewidth={1} />
                </line>
              )}

              <Grid
                args={[
                  Math.max(10, size.x * 1.5), // Width based on model size
                  Math.max(10, size.z * 1.5), // Depth based on model size
                ]}
                position={[0, -0.01, 0]}
                cellSize={1}
                cellColor="#444444"
                sectionSize={5}
                sectionColor="#666666"
                fadeDistance={20}
                fadeStrength={1.5}
                infiniteGrid={false}
              />
              <OrbitControls
                enableDamping
                dampingFactor={0.25}
                screenSpacePanning
                minDistance={2}
                maxDistance={50}
                maxPolarAngle={Math.PI / 2}
              />

              {/* Auto-fit camera to model */}
              <CameraFitter geometry={geometry} />

              {/* Layer height indicator */}
              <Html
                position={[
                  Math.max(size.x * 0.75, 5), // Position based on model size
                  currentLayer * printSettings.layerHeight * 0.1,
                  0,
                ]}
                center
                distanceFactor={10}
                style={{
                  backgroundColor: 'rgba(0, 0, 0, 0.7)',
                  padding: '8px 12px',
                  borderRadius: '4px',
                  color: 'white',
                  fontWeight: 'bold',
                  whiteSpace: 'nowrap',
                  pointerEvents: 'none',
                }}
              >
                <div>
                  <div style={{ fontSize: '14px', marginBottom: '4px' }}>
                    Layer:{' '}
                    <span style={{ color: '#3b82f6' }}>{currentLayer + 1}</span>{' '}
                    / {totalLayers}
                  </div>
                  <div style={{ fontSize: '14px' }}>
                    Height:{' '}
                    <span style={{ color: '#3b82f6' }}>
                      {(currentLayer * printSettings.layerHeight).toFixed(2)}
                    </span>{' '}
                    mm
                  </div>
                </div>
              </Html>
            </Canvas>

            {/* Layer controls overlay */}
            <div className="absolute bottom-4 left-1/2 transform -translate-x-1/2 flex items-center gap-2 bg-black bg-opacity-75 p-3 rounded-lg shadow-md">
              <button
                onClick={resetToFirstLayer}
                className="bg-gray-700 hover:bg-gray-600 rounded-md p-2 transition-colors"
                title="First Layer"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  className="h-5 w-5 text-white"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                >
                  <path
                    d="M10 18a8 8 0 100-16 8 8 0 000 16zm.707-10.293a1 1 0 00-1.414-1.414l-3 3a1 1 0 000 1.414l3 3a1 1 0 001.414-1.414L9.414 11H13a1 1 0 100-2H9.414l1.293-1.293z"
                    clipRule="evenodd"
                  />
                </svg>
              </button>
              <button
                onClick={decrementLayer}
                className="bg-gray-700 hover:bg-gray-600 rounded-md p-2 transition-colors"
                title="Previous Layer"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  className="h-5 w-5 text-white"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                >
                  <path
                    d="M12.707 5.293a1 1 0 010 1.414L9.414 10l3.293 3.293a1 1 0 01-1.414 1.414l-4-4a1 1 0 010-1.414l4-4a1 1 0 011.414 0z"
                    clipRule="evenodd"
                  />
                </svg>
              </button>
              <button
                onClick={togglePlay}
                className={`bg-gray-700 hover:bg-gray-600 rounded-md p-2 transition-colors ${
                  isPlaying ? 'text-blue-400' : 'text-white'
                }`}
                title={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? (
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    className="h-5 w-5"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                  >
                    <path
                      d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zM7 8a1 1 0 012 0v4a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v4a1 1 0 102 0V8a1 1 0 00-1-1z"
                      clipRule="evenodd"
                    />
                  </svg>
                ) : (
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    className="h-5 w-5"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                  >
                    <path
                      d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z"
                      clipRule="evenodd"
                    />
                  </svg>
                )}
              </button>
              <button
                onClick={incrementLayer}
                className="bg-gray-700 hover:bg-gray-600 rounded-md p-2 transition-colors"
                title="Next Layer"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  className="h-5 w-5 text-white"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                >
                  <path
                    d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z"
                    clipRule="evenodd"
                  />
                </svg>
              </button>
              <button
                onClick={goToLastLayer}
                className="bg-gray-700 hover:bg-gray-600 rounded-md p-2 transition-colors"
                title="Last Layer"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  className="h-5 w-5 text-white"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                >
                  <path
                    d="M10 18a8 8 0 100-16 8 8 0 000 16zm-.707-10.293a1 1 0 00-1.414 1.414L9.414 11H6a1 1 0 100 2h3.414l-1.293 1.293a1 1 0 001.414 1.414l3-3a1 1 0 000-1.414l-3-3z"
                    clipRule="evenodd"
                  />
                </svg>
              </button>
              <div className="w-64 mx-4 flex flex-col">
                <input
                  type="range"
                  min={0}
                  max={totalLayers - 1}
                  value={currentLayer}
                  onChange={(e) => setCurrentLayer(parseInt(e.target.value))}
                  className="w-full"
                />
                <div className="flex justify-between text-white text-xs mt-1">
                  <span>Layer 1</span>
                  <span className="font-medium text-blue-400">
                    {currentLayer + 1} / {totalLayers}
                  </span>
                  <span>Layer {totalLayers}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="w-72 bg-gray-700 p-4 rounded text-white flex flex-col">
            <h3 className="text-lg font-semibold mb-4">Print Information</h3>

            <div className="space-y-4 flex-1 overflow-y-auto">
              <div>
                <label className="block mb-1">Speed</label>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0.5}
                    max={5}
                    step={0.5}
                    value={animationSpeed}
                    onChange={(e) =>
                      setAnimationSpeed(parseFloat(e.target.value))
                    }
                    className="flex-1"
                  />
                  <span>{animationSpeed}x</span>
                </div>
              </div>

              <div className="space-y-2 p-3 bg-gray-800 rounded">
                <div className="flex items-center">
                  <input
                    type="checkbox"
                    id="showPerimeters"
                    checked={showPerimeters}
                    onChange={(e) => setShowPerimeters(e.target.checked)}
                    className="mr-2"
                  />
                  <label htmlFor="showPerimeters">
                    Show Perimeters <span className="text-red-400">━━</span>
                  </label>
                </div>

                <div className="flex items-center">
                  <input
                    type="checkbox"
                    id="showInfill"
                    checked={showInfill}
                    onChange={(e) => setShowInfill(e.target.checked)}
                    className="mr-2"
                  />
                  <label htmlFor="showInfill">
                    Show Infill <span className="text-green-400">━━</span>
                  </label>
                </div>

                <div className="flex items-center">
                  <input
                    type="checkbox"
                    id="showPaths"
                    checked={showPaths}
                    onChange={(e) => setShowPaths(e.target.checked)}
                    className="mr-2"
                  />
                  <label htmlFor="showPaths">
                    Show Print Path <span className="text-yellow-400">━━</span>
                  </label>
                </div>

                <div className="mt-3">
                  <label className="block mb-1">Infill Pattern</label>
                  <select
                    className="w-full p-2 bg-gray-900 rounded"
                    value={infillPattern}
                    onChange={handleInfillPatternChange}
                  >
                    <option value="grid">Grid</option>
                    <option value="triangular">Triangular</option>
                    <option value="honeycomb">Honeycomb</option>
                    <option value="concentric">Concentric</option>
                  </select>
                </div>
              </div>

              <div>
                <h4 className="font-medium mb-1">Model Information</h4>
                <div className="bg-gray-800 p-3 rounded mb-3">
                  <div className="flex justify-between mb-1">
                    <span>Dimensions:</span>
                    <span>
                      {size.x.toFixed(2)} x {size.y.toFixed(2)} x{' '}
                      {size.z.toFixed(2)} cm
                    </span>
                  </div>
                  <div className="flex justify-between mb-1">
                    <span>Volume:</span>
                    <span>{volume.toFixed(2)} cm³</span>
                  </div>
                  <div className="flex justify-between mb-1">
                    <span>Vertices:</span>
                    <span>
                      {geometry
                        .getAttribute('position')
                        ?.count.toLocaleString() || 0}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Memory:</span>
                    <span>
                      {(
                        (geometry.getAttribute('position')?.array.byteLength ||
                          0) /
                        1024 /
                        1024
                      ).toFixed(2)}{' '}
                      MB
                    </span>
                  </div>
                </div>

                <h4 className="font-medium mb-1">Print Statistics</h4>
                <div className="bg-gray-800 p-3 rounded">
                  <div className="flex justify-between mb-2">
                    <span>Estimated Time:</span>
                    <span>
                      {Math.floor(printTimeTotal / 60)}h {printTimeTotal % 60}m
                    </span>
                  </div>
                  <div className="flex justify-between mb-2">
                    <span>Filament Volume:</span>
                    <span>{filamentUsage} cm³</span>
                  </div>
                  <div className="flex justify-between mb-2">
                    <span>Filament Weight:</span>
                    <span>{filamentWeight} g</span>
                  </div>
                  <div className="flex justify-between mb-2">
                    <span>Layer Count:</span>
                    <span>{totalLayers}</span>
                  </div>
                  <div className="flex justify-between mb-2">
                    <span>Layer Height:</span>
                    <span>{printSettings.layerHeight} mm</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Infill Density:</span>
                    <span>{printSettings.infillDensity}%</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-2 mt-4">
              <button
                className="w-full bg-green-600 hover:bg-green-500 p-3 rounded font-semibold"
                onClick={handleExportGCode}
                disabled={isProcessing}
              >
                Export G-Code
              </button>
              <button
                className="w-full bg-blue-600 hover:bg-blue-500 p-3 rounded font-semibold"
                disabled={isProcessing}
              >
                Save Settings
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
