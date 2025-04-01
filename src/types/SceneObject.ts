import * as THREE from 'three';
import { v4 as uuidv4 } from 'uuid';

/**
 * Type classification for scene objects
 */
export enum ObjectType {
  MODEL = 'model',
  SUPPORT = 'support',
  GROUP = 'group',
  PRIMITIVE = 'primitive',
}

/**
 * Material appearance properties for scene objects
 */
export interface MaterialProperties {
  color: string;
  opacity: number;
  roughness: number;
  metalness: number;
  emissive?: string;
  emissiveIntensity?: number;
}

/**
 * Serialized object data interface
 */
export interface SerializedSceneObject {
  id: string;
  name: string;
  type: ObjectType;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  material: MaterialProperties;
  children: SerializedSceneObject[];
  visible: boolean;
  locked: boolean;
}

/**
 * Base class for all objects in the scene
 */
export class SceneObject {
  id: string;
  name: string;
  type: ObjectType;
  position: THREE.Vector3;
  rotation: THREE.Euler;
  scale: THREE.Vector3;
  material: MaterialProperties;

  // For collision and boundary detection
  boundingBox: THREE.Box3;

  // Visibility and selection state
  visible: boolean = true;
  selected: boolean = false;
  locked: boolean = false;

  // Parent-child relationships
  parent: SceneObject | null = null;
  children: SceneObject[] = [];

  // Transformation history for undo/redo
  transformHistory: Array<{
    position: THREE.Vector3;
    rotation: THREE.Euler;
    scale: THREE.Vector3;
  }> = [];
  historyIndex: number = -1;

  constructor({
    id = uuidv4(),
    name = 'Untitled Object',
    type = ObjectType.PRIMITIVE,
    position = new THREE.Vector3(0, 0, 0),
    rotation = new THREE.Euler(0, 0, 0),
    scale = new THREE.Vector3(1, 1, 1),
    material = {
      color: '#ffffff',
      opacity: 1,
      roughness: 0.5,
      metalness: 0.2,
    },
  } = {}) {
    this.id = id;
    this.name = name;
    this.type = type;
    this.position = position.clone();
    this.rotation = rotation.clone();
    this.scale = scale.clone();
    this.material = { ...material };
    this.boundingBox = new THREE.Box3();

    // Initialize with current transform
    this.saveTransformState();
  }

  /**
   * Update object position
   */
  setPosition(x: number, y: number, z: number): this {
    this.position.set(x, y, z);
    this.updateBoundingBox();
    return this;
  }

  /**
   * Update object rotation
   */
  setRotation(x: number, y: number, z: number): this {
    this.rotation.set(x, y, z);
    this.updateBoundingBox();
    return this;
  }

  /**
   * Update object scale
   */
  setScale(x: number, y: number, z: number): this {
    this.scale.set(x, y, z);
    this.updateBoundingBox();
    return this;
  }

  /**
   * Update object material properties
   */
  setMaterial(props: Partial<MaterialProperties>): this {
    this.material = { ...this.material, ...props };
    return this;
  }

  /**
   * Add a child object
   */
  addChild(child: SceneObject): this {
    if (child.parent) {
      child.parent.removeChild(child);
    }

    child.parent = this;
    this.children.push(child);
    this.updateBoundingBox();
    return this;
  }

  /**
   * Remove a child object
   */
  removeChild(child: SceneObject): this {
    const index = this.children.findIndex((c) => c.id === child.id);
    if (index !== -1) {
      this.children[index].parent = null;
      this.children.splice(index, 1);
      this.updateBoundingBox();
    }
    return this;
  }

  /**
   * Save current transform state to history
   */
  saveTransformState(): this {
    // Remove any future states if we're in the middle of history
    if (this.historyIndex < this.transformHistory.length - 1) {
      this.transformHistory = this.transformHistory.slice(
        0,
        this.historyIndex + 1
      );
    }

    this.transformHistory.push({
      position: this.position.clone(),
      rotation: this.rotation.clone(),
      scale: this.scale.clone(),
    });

    this.historyIndex = this.transformHistory.length - 1;
    return this;
  }

  /**
   * Undo last transform
   */
  undo(): boolean {
    if (this.historyIndex > 0) {
      this.historyIndex--;
      const state = this.transformHistory[this.historyIndex];
      this.position.copy(state.position);
      this.rotation.copy(state.rotation);
      this.scale.copy(state.scale);
      this.updateBoundingBox();
      return true;
    }
    return false;
  }

  /**
   * Redo previously undone transform
   */
  redo(): boolean {
    if (this.historyIndex < this.transformHistory.length - 1) {
      this.historyIndex++;
      const state = this.transformHistory[this.historyIndex];
      this.position.copy(state.position);
      this.rotation.copy(state.rotation);
      this.scale.copy(state.scale);
      this.updateBoundingBox();
      return true;
    }
    return false;
  }

  /**
   * Create a clone of this object
   */
  clone(withNewId: boolean = true): SceneObject {
    const cloned = new SceneObject({
      id: withNewId ? uuidv4() : this.id,
      name: `${this.name} (Copy)`,
      type: this.type,
      position: this.position.clone(),
      rotation: this.rotation.clone(),
      scale: this.scale.clone(),
      material: { ...this.material },
    });

    // Clone children recursively
    this.children.forEach((child) => {
      cloned.addChild(child.clone(withNewId));
    });

    return cloned;
  }

  /**
   * Update bounding box based on object and children
   */
  updateBoundingBox(): void {
    // Base implementation - to be overridden by child classes
    // Create a temporary Object3D to help with bounding box calculation
    const tempObj = new THREE.Object3D();
    tempObj.position.copy(this.position);

    this.boundingBox = new THREE.Box3().setFromObject(tempObj);

    // Incorporate children's bounding boxes
    this.children.forEach((child) => {
      child.updateBoundingBox();
      this.boundingBox.union(child.boundingBox);
    });
  }

  /**
   * Check if this object intersects with another
   */
  intersects(other: SceneObject): boolean {
    return this.boundingBox.intersectsBox(other.boundingBox);
  }

  /**
   * Check if this object is completely within given bounds
   */
  isWithinBounds(bounds: THREE.Box3): boolean {
    return bounds.containsBox(this.boundingBox);
  }

  /**
   * Calculate volume (for material usage estimation)
   */
  calculateVolume(): number {
    // Base implementation - to be overridden
    return 0;
  }

  /**
   * Convert to a serializable object
   */
  toJSON(): SerializedSceneObject {
    return {
      id: this.id,
      name: this.name,
      type: this.type,
      position: [this.position.x, this.position.y, this.position.z],
      rotation: [this.rotation.x, this.rotation.y, this.rotation.z],
      scale: [this.scale.x, this.scale.y, this.scale.z],
      material: this.material,
      children: this.children.map((child) => child.toJSON()),
      visible: this.visible,
      locked: this.locked,
    };
  }

  /**
   * Create object from serialized data
   */
  static fromJSON(data: SerializedSceneObject): SceneObject {
    const obj = new SceneObject({
      id: data.id,
      name: data.name,
      type: data.type,
      position: new THREE.Vector3(...data.position),
      rotation: new THREE.Euler(...data.rotation),
      scale: new THREE.Vector3(...data.scale),
      material: data.material,
    });

    obj.visible = data.visible;
    obj.locked = data.locked;

    // Recursively reconstruct children
    if (Array.isArray(data.children)) {
      data.children.forEach((childData) => {
        obj.addChild(SceneObject.fromJSON(childData));
      });
    }

    return obj;
  }
}
