'use client';

import { useEffect, useState } from 'react';
import * as THREE from 'three';

// The actual library will be loaded dynamically because it uses WebHID,
// which is only available in a browser environment
interface SpaceMouseWatcher {
  on(event: 'connected', callback: (spaceMouse: SpaceMouse) => void): void;
  on(event: 'error', callback: (error: Error) => void): void;
  stop(): Promise<void>;
}

interface SpaceMouse {
  info: {
    name: string;
    productId: number;
    vendorId: number;
  };
  on(event: 'rotate', callback: (rotation: Rotation) => void): void;
  on(event: 'translate', callback: (translation: Translation) => void): void;
  on(event: 'down', callback: (buttonIndex: number) => void): void;
  on(event: 'up', callback: (buttonIndex: number) => void): void;
  on(event: 'disconnected', callback: () => void): void;
  on(event: 'error', callback: (...errs: unknown[]) => void): void;
  removeAllListeners(): void;
}

interface Rotation {
  pitch: number; // Rotation around the X axis
  roll: number; // Rotation around the Z axis
  yaw: number; // Rotation around the Y axis
}

interface Translation {
  x: number;
  y: number;
  z: number;
}

// Define return type for our hook
interface SpaceMouseControls {
  isConnected: boolean;
  deviceName: string | null;
  rotation: Rotation | null;
  translation: Translation | null;
  buttonPressed: number | null;
}

// Add this declaration to satisfy the TypeScript compiler
declare module 'spacemouse-webhid' {
  export class SpaceMouseWatcher {
    constructor();
    on(event: 'connected', callback: (spaceMouse: SpaceMouse) => void): void;
    on(event: 'error', callback: (error: Error) => void): void;
    stop(): Promise<void>;
  }
}

/**
 * Hook to integrate 3DConnexion SpaceMouse with the application
 * @param cameraRef Optional reference to a THREE.Camera to automatically control
 * @param sensitivity Sensitivity multiplier for rotations and translations
 */
export default function useSpaceMouse(
  cameraRef?: React.RefObject<THREE.PerspectiveCamera | null>,
  sensitivity: number = 0.01
): SpaceMouseControls {
  const [isConnected, setIsConnected] = useState(false);
  const [deviceName, setDeviceName] = useState<string | null>(null);
  const [rotation, setRotation] = useState<Rotation | null>(null);
  const [translation, setTranslation] = useState<Translation | null>(null);
  const [buttonPressed, setButtonPressed] = useState<number | null>(null);
  const [watcher, setWatcher] = useState<SpaceMouseWatcher | null>(null);

  // Initialize the SpaceMouse connection
  useEffect(() => {
    // Skip in server-side rendering
    if (typeof window === 'undefined') return;

    // Check if the browser supports WebHID
    if (!('hid' in navigator)) {
      console.warn(
        'WebHID is not supported in this browser. SpaceMouse integration will not be available.'
      );
      return;
    }

    // Dynamically import the SpaceMouse library
    import('spacemouse-webhid')
      .then(({ SpaceMouseWatcher }) => {
        const spaceMouse = new SpaceMouseWatcher();

        spaceMouse.on('error', (error: Error) => {
          console.error('SpaceMouse watcher error:', error);
        });

        spaceMouse.on('connected', (device: SpaceMouse) => {
          console.log(`SpaceMouse device connected: ${device.info.name}`);
          setIsConnected(true);
          setDeviceName(device.info.name);

          // Handle rotation events
          device.on('rotate', (rot: Rotation) => {
            setRotation(rot);

            // Automatically rotate camera if provided
            if (cameraRef?.current) {
              // Apply rotation to camera. The sensitivity factor helps control
              // how responsive the movement should be
              cameraRef.current.rotateX(rot.pitch * sensitivity);
              cameraRef.current.rotateY(rot.yaw * sensitivity);
              cameraRef.current.rotateZ(rot.roll * sensitivity);
            }
          });

          // Handle translation events
          device.on('translate', (trans: Translation) => {
            setTranslation(trans);

            // Automatically move camera if provided
            if (cameraRef?.current) {
              // Move camera according to the translation values
              const moveSpeed = sensitivity * 5; // Adjust speed as needed

              // Create a vector for the movement
              const movement = new THREE.Vector3(
                trans.x * moveSpeed,
                trans.y * moveSpeed,
                trans.z * moveSpeed
              );

              // Apply the movement in the camera's local space
              movement.applyQuaternion(cameraRef.current.quaternion);
              cameraRef.current.position.add(movement);
            }
          });

          // Handle button events
          device.on('down', (buttonIndex: number) => {
            setButtonPressed(buttonIndex);
          });

          device.on('up', () => {
            setButtonPressed(null);
          });

          // Handle disconnection
          device.on('disconnected', () => {
            console.log('SpaceMouse device disconnected');
            setIsConnected(false);
            setDeviceName(null);
            setRotation(null);
            setTranslation(null);
            setButtonPressed(null);

            // Clean up listeners
            device.removeAllListeners();
          });

          device.on('error', (...errs: unknown[]) => {
            console.error('SpaceMouse device error:', ...errs);
          });
        });

        setWatcher(spaceMouse);
      })
      .catch((error) => {
        console.error('Failed to load SpaceMouse library:', error);
      });

    // Clean up on component unmount
    return () => {
      if (watcher) {
        watcher.stop().catch(console.error);
      }
    };
  }, [cameraRef, sensitivity]);

  return {
    isConnected,
    deviceName,
    rotation,
    translation,
    buttonPressed,
  };
}
