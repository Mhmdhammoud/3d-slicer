'use client';

import { useMemo, useRef } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { SliceBounds } from '@/slicer/types';

interface LayerBuildViewProps {
  geometry: THREE.BufferGeometry;
  bounds: SliceBounds;
  /** World height (mm) the build has reached — everything below is printed. */
  buildHeightMM: number;
  /** Total model height (mm) for framing/plate sizing. */
  totalHeightMM: number;
  /** User-placed drain holes (scene/world coords, mm) + clicked surface normal. */
  drainHoles?: Array<{
    x: number;
    y: number;
    z: number;
    nx: number;
    ny: number;
    nz: number;
  }>;
  /** Drain hole diameter (mm) — used to draw the bore channels. */
  holeDiameterMM?: number;
}

/**
 * A WebGL view of the print being built layer by layer. The full mesh is
 * rendered but clipped at the current build height, so as the layer advances
 * the model physically rises off the plate exactly like a resin print growing.
 */
export default function LayerBuildView({
  geometry,
  bounds,
  buildHeightMM,
  totalHeightMM,
  drainHoles = [],
  holeDiameterMM = 2,
}: LayerBuildViewProps) {
  const hasHoles = drainHoles.length > 0;
  // Shared clip plane (world space): keep y <= buildHeightMM.
  const clipPlanes = useRef([new THREE.Plane(new THREE.Vector3(0, -1, 0), 0)]);
  clipPlanes.current[0].constant = buildHeightMM;
  const footprint = Math.max(
    bounds.maxX - bounds.minX,
    bounds.maxZ - bounds.minZ,
    1
  );
  // Re-center the model: horizontally centered, base sitting on y = 0.
  const offset = useMemo<[number, number, number]>(
    () => [
      -(bounds.minX + bounds.maxX) / 2,
      -bounds.minY,
      -(bounds.minZ + bounds.maxZ) / 2,
    ],
    [bounds]
  );

  // Position-only merged geometry has no normals → lighting would be flat.
  const lit = useMemo(() => {
    const g = geometry.clone();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    return g;
  }, [geometry]);

  const dist = Math.max(footprint, totalHeightMM) * 1.9 + footprint;

  return (
    <Canvas
      onCreated={({ gl }) => {
        gl.localClippingEnabled = true;
      }}
      camera={{
        position: [dist * 0.7, totalHeightMM * 0.8 + footprint * 0.6, dist],
        fov: 40,
        near: 0.1,
        far: dist * 12,
      }}
      gl={{ antialias: true, alpha: true }}
      style={{ background: 'transparent' }}
    >
      <ambientLight intensity={1.0} />
      <hemisphereLight args={['#dbeafe', '#1e293b', 0.8]} position={[0, 1, 0]} />
      <directionalLight position={[1, 2, 1]} intensity={1.6} />
      <directionalLight position={[-1, 0.5, -1]} intensity={0.7} color="#7dd3fc" />
      <directionalLight position={[0, 1, -2]} intensity={0.5} />

      <group position={offset}>
        <ClippedModel geometry={lit} planes={clipPlanes.current} />
        {/* Drain hole openings — a flat dark dot at each clicked point, like the
            holes you see on a real hollow resin print. Only shown once the build
            has risen past the hole height (so it appears as the print grows). */}
        {hasHoles &&
          drainHoles.map((h, i) => {
            if (h.y > buildHeightMM + 0.5) return null;
            const q = new THREE.Quaternion().setFromUnitVectors(
              new THREE.Vector3(0, 1, 0),
              new THREE.Vector3(h.nx, h.ny, h.nz).normalize()
            );
            return (
              <mesh
                key={`hole-${i}`}
                position={[h.x, h.y, h.z]}
                quaternion={[q.x, q.y, q.z, q.w]}
              >
                <cylinderGeometry
                  args={[holeDiameterMM / 2, holeDiameterMM / 2, 0.8, 24]}
                />
                <meshStandardMaterial
                  color="#0a1626"
                  roughness={0.85}
                  clippingPlanes={clipPlanes.current}
                />
              </mesh>
            );
          })}
        {/* Glowing band marking the layer currently being cured. The clip plane
            works in world space (base at world 0), but this band lives inside
            the offset group, so add back bounds.minY to land it on the cut. */}
        <CureBand
          y={buildHeightMM + bounds.minY}
          width={bounds.maxX - bounds.minX}
          depth={bounds.maxZ - bounds.minZ}
          centerX={(bounds.minX + bounds.maxX) / 2}
          centerZ={(bounds.minZ + bounds.maxZ) / 2}
        />
      </group>

      {/* Build plate at y = 0. */}
      <BuildPlate size={footprint * 1.8} />

      <OrbitControls
        target={[0, Math.min(buildHeightMM, totalHeightMM) / 2, 0]}
        enablePan={false}
        minDistance={footprint * 0.6}
        maxDistance={dist * 6}
      />
    </Canvas>
  );
}

function ClippedModel({
  geometry,
  planes,
}: {
  geometry: THREE.BufferGeometry;
  planes: THREE.Plane[];
}) {
  // World-space clip (keep y <= constant) is applied by the caller's plane.
  return (
    <mesh geometry={geometry} castShadow>
      <meshStandardMaterial
        color="#38bdf8"
        emissive="#0c4a6e"
        emissiveIntensity={0.3}
        metalness={0.1}
        roughness={0.5}
        side={THREE.DoubleSide}
        clippingPlanes={planes}
      />
    </mesh>
  );
}

function CureBand({
  y,
  width,
  depth,
  centerX,
  centerZ,
}: {
  y: number;
  width: number;
  depth: number;
  centerX: number;
  centerZ: number;
}) {
  // Local position is relative to the offset group (model base at world 0).
  return (
    <mesh position={[centerX, y, centerZ]}>
      <boxGeometry args={[width * 1.04, 0.4, depth * 1.04]} />
      <meshBasicMaterial color="#e0f2fe" transparent opacity={0.18} />
    </mesh>
  );
}

function BuildPlate({ size }: { size: number }) {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]}>
        <planeGeometry args={[size, size]} />
        <meshStandardMaterial
          color="#0f172a"
          metalness={0.6}
          roughness={0.4}
        />
      </mesh>
      <gridHelper
        args={[size, 20, '#1e293b', '#15203a']}
        position={[0, 0, 0]}
      />
    </group>
  );
}
