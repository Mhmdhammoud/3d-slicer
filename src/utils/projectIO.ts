import * as THREE from 'three';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { SceneRegistry } from './SceneRegistry';
import { ModelObject } from '@/types/ModelObject';
import { ObjectType } from '@/types/SceneObject';

/** One model inside a saved project. Geometry is embedded as base64 binary STL
 *  so the project is self-contained and reloads without the original file. */
interface SavedModel {
  name: string;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  stl: string | null;
}

export interface ProjectFile {
  format: 'resin-slicer-project';
  version: 1;
  savedAt: string;
  models: SavedModel[];
  drainHoles: Array<{
    x: number;
    y: number;
    z: number;
    nx?: number;
    ny?: number;
    nz?: number;
  }>;
  modelOpacity: number;
  supportDensity: 'light' | 'medium' | 'heavy';
}

export interface ProjectExtras {
  drainHoles: Array<{
    x: number;
    y: number;
    z: number;
    nx?: number;
    ny?: number;
    nz?: number;
  }>;
  modelOpacity: number;
  supportDensity: 'light' | 'medium' | 'heavy';
}

function arrayBufferToBase64(buf: ArrayBufferLike): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

/** Serialize the current scene (models + their geometry) into a project file. */
export function buildProjectFile(
  registry: SceneRegistry,
  extras: ProjectExtras
): ProjectFile {
  const exporter = new STLExporter();
  const models: SavedModel[] = registry
    .getObjectsByType<ModelObject>(ObjectType.MODEL)
    .map((m) => {
      let stl: string | null = null;
      if (m.geometry) {
        // Export the raw (untransformed) geometry; the transform is stored
        // separately and reapplied on load.
        const mesh = new THREE.Mesh(m.geometry);
        const dv = exporter.parse(mesh, { binary: true }) as unknown as DataView;
        stl = arrayBufferToBase64(dv.buffer);
      }
      return {
        name: m.name,
        position: [m.position.x, m.position.y, m.position.z],
        rotation: [m.rotation.x, m.rotation.y, m.rotation.z],
        scale: [m.scale.x, m.scale.y, m.scale.z],
        stl,
      };
    });

  return {
    format: 'resin-slicer-project',
    version: 1,
    savedAt: new Date().toISOString(),
    models,
    drainHoles: extras.drainHoles,
    modelOpacity: extras.modelOpacity,
    supportDensity: extras.supportDensity,
  };
}

/** Recreate a ModelObject from a saved model, restoring its embedded geometry
 *  via a data URL the STL loader can consume through the normal load path. */
export function savedModelToObject(sm: SavedModel): ModelObject {
  const url = sm.stl ? `data:model/stl;base64,${sm.stl}` : '';
  return new ModelObject({
    name: sm.name,
    url,
    position: new THREE.Vector3(...sm.position),
    rotation: new THREE.Euler(...sm.rotation),
    scale: new THREE.Vector3(...sm.scale),
  });
}

/** Parse and validate a project file's text. Throws on malformed input. */
export function parseProjectFile(text: string): ProjectFile {
  const data = JSON.parse(text);
  if (data?.format !== 'resin-slicer-project') {
    throw new Error('Not a Resin Slicer project file.');
  }
  return data as ProjectFile;
}
