'use client';

import { useRef } from 'react';
import { Mesh, DoubleSide } from 'three';
import { Html } from '@react-three/drei';

interface PrinterBedProps {
  size: [number, number];
}

export default function PrinterBed({ size }: PrinterBedProps) {
  const meshRef = useRef<Mesh>(null);

  // Convert mm to Three.js units (typically 1 unit = 1 meter)
  const width = size[0] / 10;
  const depth = size[1] / 10;

  return (
    <group>
      {/* Main bed surface */}
      <mesh
        ref={meshRef}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[width, depth]} />
        <meshStandardMaterial
          color="#555555"
          roughness={0.7}
          metalness={0.3}
          side={DoubleSide}
        />
      </mesh>

      {/* Grid overlay for better visualization */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
        <planeGeometry args={[width, depth]} />
        <meshBasicMaterial
          color="#888888"
          transparent
          opacity={0.3}
          wireframe
        />
      </mesh>

      {/* Bed frame */}
      <mesh position={[0, -0.1, 0]}>
        <boxGeometry args={[width + 0.2, 0.1, depth + 0.2]} />
        <meshStandardMaterial color="#333333" />
      </mesh>

      {/* Display width and depth text */}
      <group position={[0, 0.1, 0]}>
        <Html center position={[width / 2 + 0.5, 0, 0]}>
          <div className="text-white bg-black bg-opacity-50 px-1 rounded">
            {size[0]}mm
          </div>
        </Html>
        <Html center position={[0, 0, depth / 2 + 0.5]}>
          <div className="text-white bg-black bg-opacity-50 px-1 rounded">
            {size[1]}mm
          </div>
        </Html>
      </group>
    </group>
  );
}
