import { create } from 'zustand';
import { TransformMode } from '@/components/scene/ObjectSelectionManager';
import { SceneRegistry } from '@/utils/SceneRegistry';
import * as THREE from 'three';

interface SceneState {
  // Core state
  transformMode: TransformMode;
  selectedModelId: string | null;
  sceneRegistry: SceneRegistry | null;
  /** Display opacity for model meshes (0.1–1), to see inside hollow parts. */
  modelOpacity: number;
  /** User-placed drain/vent holes (world coords, mm) with the clicked surface
   * normal, so the bore can run perpendicular to the face that was clicked. */
  drainHoles: Array<{
    x: number;
    y: number;
    z: number;
    nx: number;
    ny: number;
    nz: number;
  }>;
  /** Highlight downward-facing overhang surfaces (red heat-map). */
  overhangView: boolean;
  /** Overhang angle threshold in degrees from horizontal. */
  overhangAngle: number;
  /** Auto-support density preset — controls the raycast grid resolution. */
  supportDensity: 'light' | 'medium' | 'heavy';

  // Actions
  setTransformMode: (mode: TransformMode) => void;
  setSelectedModelId: (id: string | null) => void;
  setSceneRegistry: (registry: SceneRegistry) => void;
  setModelOpacity: (opacity: number) => void;
  addDrainHole: (
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number
  ) => void;
  clearDrainHoles: () => void;
  setOverhangView: (on: boolean) => void;
  setSupportDensity: (d: 'light' | 'medium' | 'heavy') => void;
  /** Undo / redo the last scene mutation via the registry. */
  undo: () => void;
  redo: () => void;

  // Object manipulation functions
  centerSelectedObject: () => void;
  layFlatSelectedObject: () => void;
  duplicateSelectedObject: () => void;
  deleteSelectedObject: () => void;

  // Keyboard movement controls
  moveSelectedObject: (
    direction: 'left' | 'right' | 'up' | 'down' | 'forward' | 'backward',
    amount: number
  ) => void;
  rotateSelectedObject: (axis: 'x' | 'y' | 'z', amount: number) => void;
  scaleSelectedObject: (
    axis: 'x' | 'y' | 'z' | 'uniform',
    amount: number
  ) => void;
}

export const useSceneStore = create<SceneState>((set, get) => ({
  // Initial state
  transformMode: 'translate',
  selectedModelId: null,
  sceneRegistry: null,
  modelOpacity: 1,
  drainHoles: [],
  overhangView: false,
  overhangAngle: 45,
  supportDensity: 'medium',

  // Actions
  setTransformMode: (mode) => set({ transformMode: mode }),
  setSelectedModelId: (id) => set({ selectedModelId: id }),
  setSceneRegistry: (registry) => set({ sceneRegistry: registry }),
  setModelOpacity: (opacity) => set({ modelOpacity: opacity }),
  addDrainHole: (x, y, z, nx, ny, nz) =>
    set((state) => ({
      drainHoles: [...state.drainHoles, { x, y, z, nx, ny, nz }],
    })),
  clearDrainHoles: () => set({ drainHoles: [] }),
  setOverhangView: (on) => set({ overhangView: on }),
  setSupportDensity: (d) => set({ supportDensity: d }),
  undo: () => {
    get().sceneRegistry?.undo();
  },
  redo: () => {
    get().sceneRegistry?.redo();
  },

  // Object manipulation functions
  centerSelectedObject: () => {
    const { selectedModelId, sceneRegistry } = get();
    if (!selectedModelId || !sceneRegistry) return;

    const obj = sceneRegistry.getObject(selectedModelId);
    if (obj) {
      // Center the object on the platform (x=0, z=0)
      obj.setPosition(0, obj.position.y, 0);

      // Notify registry of the change
      sceneRegistry.updateObject(selectedModelId, (o) => o);
    }
  },

  layFlatSelectedObject: () => {
    const { selectedModelId, sceneRegistry } = get();
    if (!selectedModelId || !sceneRegistry) return;

    const obj = sceneRegistry.getObject(selectedModelId);
    if (obj) {
      // Reset rotation to lay the object flat
      obj.setRotation(0, 0, 0);

      // Notify registry of the change
      sceneRegistry.updateObject(selectedModelId, (o) => o);
    }
  },

  duplicateSelectedObject: () => {
    const { sceneRegistry } = get();
    if (!sceneRegistry) return;

    // Use the registry's duplicate function directly
    sceneRegistry.duplicateSelected(10, 10);
  },

  deleteSelectedObject: () => {
    const { selectedModelId, sceneRegistry } = get();
    if (!selectedModelId || !sceneRegistry) return;

    sceneRegistry.removeObject(selectedModelId);
  },

  // Keyboard movement controls
  moveSelectedObject: (direction, amount) => {
    const { selectedModelId, sceneRegistry, transformMode } = get();
    if (!selectedModelId || !sceneRegistry || transformMode !== 'translate')
      return;

    const obj = sceneRegistry.getObject(selectedModelId);
    if (!obj) return;

    // Create a delta vector based on direction
    const delta = new THREE.Vector3(0, 0, 0);

    switch (direction) {
      case 'left':
        delta.x = -amount;
        break;
      case 'right':
        delta.x = amount;
        break;
      case 'up':
        delta.y = amount;
        break;
      case 'down':
        delta.y = -amount;
        break;
      case 'forward':
        delta.z = -amount;
        break;
      case 'backward':
        delta.z = amount;
        break;
    }

    // Apply the position change
    obj.setPosition(
      obj.position.x + delta.x,
      obj.position.y + delta.y,
      obj.position.z + delta.z
    );

    // Notify registry of the change
    sceneRegistry.updateObject(selectedModelId, (o) => o);
  },

  rotateSelectedObject: (axis, amount) => {
    const { selectedModelId, sceneRegistry, transformMode } = get();
    if (!selectedModelId || !sceneRegistry || transformMode !== 'rotate')
      return;

    const obj = sceneRegistry.getObject(selectedModelId);
    if (!obj) return;

    // Apply rotation based on axis
    switch (axis) {
      case 'x':
        obj.setRotation(
          obj.rotation.x + amount,
          obj.rotation.y,
          obj.rotation.z
        );
        break;
      case 'y':
        obj.setRotation(
          obj.rotation.x,
          obj.rotation.y + amount,
          obj.rotation.z
        );
        break;
      case 'z':
        obj.setRotation(
          obj.rotation.x,
          obj.rotation.y,
          obj.rotation.z + amount
        );
        break;
    }

    // Notify registry of the change
    sceneRegistry.updateObject(selectedModelId, (o) => o);
  },

  scaleSelectedObject: (axis, amount) => {
    const { selectedModelId, sceneRegistry, transformMode } = get();
    if (!selectedModelId || !sceneRegistry || transformMode !== 'scale') return;

    const obj = sceneRegistry.getObject(selectedModelId);
    if (!obj) return;

    // Apply scale based on axis
    switch (axis) {
      case 'x':
        obj.setScale(
          Math.max(0.1, obj.scale.x + amount),
          obj.scale.y,
          obj.scale.z
        );
        break;
      case 'y':
        obj.setScale(
          obj.scale.x,
          Math.max(0.1, obj.scale.y + amount),
          obj.scale.z
        );
        break;
      case 'z':
        obj.setScale(
          obj.scale.x,
          obj.scale.y,
          Math.max(0.1, obj.scale.z + amount)
        );
        break;
      case 'uniform':
        obj.setScale(
          Math.max(0.1, obj.scale.x + amount),
          Math.max(0.1, obj.scale.y + amount),
          Math.max(0.1, obj.scale.z + amount)
        );
        break;
    }

    // Notify registry of the change
    sceneRegistry.updateObject(selectedModelId, (o) => o);
  },
}));
