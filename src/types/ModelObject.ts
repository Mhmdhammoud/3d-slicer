import * as THREE from 'three';
import {
  SceneObject,
  ObjectType,
  MaterialProperties,
  SerializedSceneObject,
} from './SceneObject';

/**
 * Additional properties specific to 3D models
 */
export interface ModelProperties {
  url: string;
  geometry?: THREE.BufferGeometry | null;
  isLoaded: boolean;
  loadProgress: number;
}

/**
 * Serialized model object data
 */
export interface SerializedModelObject extends SerializedSceneObject {
  url: string;
  isLoaded: boolean;
}

/**
 * 3D Model object class extending the base SceneObject
 */
export class ModelObject extends SceneObject {
  url: string;
  geometry: THREE.BufferGeometry | null = null;
  isLoaded: boolean = false;
  loadProgress: number = 0;

  constructor({
    id,
    name = 'Untitled Model',
    position,
    rotation,
    scale,
    material = {
      color: '#ffffff',
      opacity: 1,
      roughness: 0.4,
      metalness: 0.2,
    },
    url = '',
    geometry = null,
    isLoaded = false,
  }: {
    id?: string;
    name?: string;
    position?: THREE.Vector3;
    rotation?: THREE.Euler;
    scale?: THREE.Vector3;
    material?: MaterialProperties;
    url: string;
    geometry?: THREE.BufferGeometry | null;
    isLoaded?: boolean;
  }) {
    super({
      id,
      name,
      type: ObjectType.MODEL,
      position,
      rotation,
      scale,
      material,
    });

    this.url = url;
    this.geometry = geometry;
    this.isLoaded = isLoaded;
  }

  /**
   * Set the geometry and update the bounding box
   */
  setGeometry(geometry: THREE.BufferGeometry): this {
    this.geometry = geometry;
    this.isLoaded = true;
    this.updateBoundingBox();
    return this;
  }

  /**
   * Update load progress
   */
  updateLoadProgress(progress: number): this {
    this.loadProgress = Math.min(Math.max(progress, 0), 100);
    return this;
  }

  /**
   * Clone as a ModelObject (the base clone would drop the subclass, producing a
   * plain SceneObject that crashes when the scene treats it as a model — e.g.
   * "updateLoadProgress is not a function" when duplicating a model).
   */
  clone(withNewId: boolean = true): ModelObject {
    const cloned = new ModelObject({
      id: withNewId ? undefined : this.id,
      name: `${this.name} (Copy)`,
      position: this.position.clone(),
      rotation: this.rotation.clone(),
      scale: this.scale.clone(),
      material: { ...this.material },
      url: this.url,
      geometry: this.geometry, // share the already-loaded STL geometry
      isLoaded: this.isLoaded,
    });
    cloned.loadProgress = this.loadProgress;
    cloned.visible = this.visible;
    cloned.locked = this.locked;

    this.children.forEach((child) => {
      cloned.addChild(child.clone(withNewId));
    });

    return cloned;
  }

  /**
   * Overridden method to update bounding box based on geometry
   */
  updateBoundingBox(): void {
    if (this.geometry) {
      // Use actual geometry for precise bounding box
      this.geometry.computeBoundingBox();
      if (this.geometry.boundingBox) {
        // Create a copy of the geometry's bounding box
        this.boundingBox = this.geometry.boundingBox.clone();

        // Apply transformations to the bounding box
        const transformMatrix = new THREE.Matrix4();

        // Apply scale
        transformMatrix.makeScale(this.scale.x, this.scale.y, this.scale.z);
        this.boundingBox.applyMatrix4(transformMatrix);

        // Apply rotation
        transformMatrix.makeRotationFromEuler(this.rotation);
        this.boundingBox.applyMatrix4(transformMatrix);

        // Apply translation
        this.boundingBox.translate(this.position);
      }
    } else {
      // Fallback to base implementation if no geometry
      super.updateBoundingBox();
    }

    // Always include children in the bounding box
    this.children.forEach((child) => {
      child.updateBoundingBox();
      this.boundingBox.union(child.boundingBox);
    });
  }

  /**
   * Calculate volume for material usage estimation
   */
  calculateVolume(): number {
    if (!this.geometry) return 0;

    // A basic implementation for solid meshes using the geometry
    // For a more accurate calculation, models would need to account for
    // infill density, wall thickness, etc.
    const size = new THREE.Vector3();
    this.boundingBox.getSize(size);

    // Apply scale to get the actual volume
    const scaledVolume =
      size.x * size.y * size.z * this.scale.x * this.scale.y * this.scale.z;

    return Math.max(0, scaledVolume);
  }

  /**
   * Override toJSON to include model-specific properties
   */
  toJSON(): SerializedModelObject {
    return {
      ...super.toJSON(),
      url: this.url,
      isLoaded: this.isLoaded,
    };
  }

  /**
   * Create a ModelObject from serialized data
   */
  static fromJSON(data: SerializedModelObject): ModelObject {
    const model = new ModelObject({
      id: data.id,
      name: data.name,
      position: new THREE.Vector3(...data.position),
      rotation: new THREE.Euler(...data.rotation),
      scale: new THREE.Vector3(...data.scale),
      material: data.material,
      url: data.url,
      isLoaded: data.isLoaded,
    });

    model.visible = data.visible;
    model.locked = data.locked;

    // Recursively reconstruct children
    if (Array.isArray(data.children)) {
      data.children.forEach((childData) => {
        // We use SceneObject.fromJSON here because children could be of any type
        model.addChild(SceneObject.fromJSON(childData));
      });
    }

    return model;
  }
}
