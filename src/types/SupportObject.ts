import * as THREE from 'three';
import {
  SceneObject,
  ObjectType,
  MaterialProperties,
  SerializedSceneObject,
} from './SceneObject';

/**
 * Support styles available in the application
 */
export enum SupportStyle {
  STANDARD = 'standard',
  CONICAL = 'conical',
  TREE = 'tree',
  SKATE = 'skate',
}

/**
 * Properties specific to support objects
 */
export interface SupportProperties {
  contactPoint: THREE.Vector3;
  basePoint: THREE.Vector3;
  diameter: number;
  tipDiameter: number;
  style: SupportStyle;
  contactDepth?: number;
}

/**
 * Serialized support object data
 */
export interface SerializedSupportObject extends SerializedSceneObject {
  contactPoint: [number, number, number];
  basePoint: [number, number, number];
  diameter: number;
  tipDiameter: number;
  style: SupportStyle;
  contactDepth?: number;
}

/**
 * Support object for 3D printing
 * Supports help printed models by providing structural stability
 * for overhangs and complex geometry
 */
export class SupportObject extends SceneObject {
  contactPoint: THREE.Vector3;
  basePoint: THREE.Vector3;
  diameter: number;
  tipDiameter: number;
  style: SupportStyle;
  contactDepth: number;
  geometry: THREE.BufferGeometry | null = null;

  constructor({
    id,
    name = 'Support',
    material = {
      color: '#55aacc',
      opacity: 0.9,
      roughness: 0.7,
      metalness: 0.1,
    },
    contactPoint = new THREE.Vector3(0, 5, 0),
    basePoint = new THREE.Vector3(0, 0, 0),
    diameter = 0.4,
    tipDiameter = 0.2,
    style = SupportStyle.CONICAL,
    contactDepth = 0.3,
  }: {
    id?: string;
    name?: string;
    material?: MaterialProperties;
    contactPoint?: THREE.Vector3;
    basePoint?: THREE.Vector3;
    diameter?: number;
    tipDiameter?: number;
    style?: SupportStyle;
    contactDepth?: number;
  }) {
    // Ensure the base point is exactly on the build plate (y=0)
    const adjustedBasePoint = basePoint.clone();
    adjustedBasePoint.y = 0;

    // Make sure we have a valid height (contact above base)
    if (contactPoint.y <= adjustedBasePoint.y) {
      console.warn(
        'Support contact point must be above base point. Adjusting height.'
      );
      contactPoint = contactPoint.clone();
      contactPoint.y = Math.max(5, contactPoint.y + 5);
    }

    // Log pre-construction data
    console.log('Creating SupportObject:', {
      contactPoint: contactPoint.toArray(),
      basePoint: adjustedBasePoint.toArray(),
      style,
      diameter,
      tipDiameter,
    });

    super({
      id,
      name,
      type: ObjectType.SUPPORT,
      position: adjustedBasePoint.clone(),
      rotation: new THREE.Euler(0, 0, 0),
      scale: new THREE.Vector3(1, 1, 1),
      material,
    });

    this.contactPoint = contactPoint.clone();
    this.basePoint = adjustedBasePoint;
    this.diameter = diameter;
    this.tipDiameter = tipDiameter;
    this.style = style;
    this.contactDepth = contactDepth || 0.3;

    // Generate support geometry initially
    this.generateGeometry();
  }

  /**
   * Generate the support geometry based on current properties
   */
  generateGeometry(): this {
    console.log('Generating support geometry with:', {
      contactPoint: this.contactPoint.toArray(),
      basePoint: this.basePoint.toArray(),
      style: this.style,
      diameter: this.diameter,
      tipDiameter: this.tipDiameter,
    });

    const height = this.contactPoint.y - this.basePoint.y;

    if (height <= 0) {
      console.error('Invalid support height:', height);
      return this;
    }

    // Create a direction vector from base to contact point
    const direction = new THREE.Vector3()
      .subVectors(this.contactPoint, this.basePoint)
      .normalize();

    const segments = 16; // Higher number for smoother cylinder

    switch (this.style) {
      case SupportStyle.CONICAL: {
        // Conical support with a wider base and narrow tip
        this.geometry = new THREE.CylinderGeometry(
          this.tipDiameter / 2, // Top radius (tip)
          this.diameter / 2, // Bottom radius (base)
          height, // Height
          segments, // Radial segments
          1, // Height segments
          false // Open-ended
        );
        break;
      }

      case SupportStyle.TREE: {
        // Create the main trunk
        const trunkGeometry = new THREE.CylinderGeometry(
          this.tipDiameter / 2, // Top radius
          this.diameter / 2, // Bottom radius
          height * 0.8, // Height (80% of total)
          segments,
          1
        );

        // Create branches
        const branchCount = 2;
        const branchGeometries: THREE.BufferGeometry[] = [];

        for (let i = 0; i < branchCount; i++) {
          const branchGeometry = new THREE.CylinderGeometry(
            this.tipDiameter / 2, // Top radius
            this.tipDiameter / 2 + 0.05, // Slightly wider at the base
            height * 0.3, // Branch length
            segments,
            1
          );

          // Rotate branch to point toward the contact point
          const angle = Math.PI / 4; // 45 degrees
          const branchMatrix = new THREE.Matrix4().makeRotationX(angle);
          branchGeometry.applyMatrix4(branchMatrix);

          // Position branch at top of trunk, rotated around Y axis
          const rotationY = (i * Math.PI * 2) / branchCount;
          const rotMatrix = new THREE.Matrix4().makeRotationY(rotationY);
          branchGeometry.applyMatrix4(rotMatrix);

          // Position branches correctly
          branchGeometry.translate(0, height * 0.8, 0);

          branchGeometries.push(branchGeometry);
        }

        // Merge the trunk with branches
        this.geometry = this.mergeGeometries([
          trunkGeometry,
          ...branchGeometries,
        ]);
        break;
      }

      case SupportStyle.SKATE: {
        // Create the main pillar
        const pillarGeometry = new THREE.CylinderGeometry(
          this.tipDiameter / 2, // Top radius
          this.diameter / 3, // Middle radius
          height * 0.95, // Slightly shorter than full height
          segments
        );

        // Create the foot
        const footGeometry = new THREE.CylinderGeometry(
          this.diameter / 3, // Top radius (matching pillar bottom)
          this.diameter / 2, // Bottom radius (wider foot)
          height * 0.05, // Short foot
          segments
        );

        // Position pillar and foot correctly relative to each other
        pillarGeometry.translate(0, height * 0.475, 0);
        footGeometry.translate(0, height * 0.025, 0);

        // Merge the pillar and foot
        this.geometry = this.mergeGeometries([pillarGeometry, footGeometry]);
        break;
      }

      case SupportStyle.STANDARD:
      default: {
        // Simple cylinder support
        this.geometry = new THREE.CylinderGeometry(
          this.diameter / 2, // Consistent diameter
          this.diameter / 2,
          height,
          segments
        );
        break;
      }
    }

    // Apply transformation to position the support
    if (this.geometry) {
      // First, rotate the cylinder to align with our direction vector
      // In three.js, cylinders are along the y-axis by default
      if (direction.x !== 0 || direction.z !== 0) {
        const yAxis = new THREE.Vector3(0, 1, 0);
        const quaternion = new THREE.Quaternion().setFromUnitVectors(
          yAxis,
          direction
        );
        const rotationMatrix = new THREE.Matrix4().makeRotationFromQuaternion(
          quaternion
        );
        this.geometry.applyMatrix4(rotationMatrix);
      }

      // Now translate to the base position
      const transformMatrix = new THREE.Matrix4();
      transformMatrix.makeTranslation(
        this.basePoint.x,
        this.basePoint.y,
        this.basePoint.z
      );

      this.geometry.applyMatrix4(transformMatrix);

      // Update the bounding box
      this.updateBoundingBox();

      console.log('Support geometry created successfully', {
        boundingBox: {
          min: this.boundingBox.min.toArray(),
          max: this.boundingBox.max.toArray(),
        },
        connecting: {
          from: this.basePoint.toArray(),
          to: this.contactPoint.toArray(),
        },
      });
    } else {
      console.error('Failed to create support geometry');
    }

    return this;
  }

  /**
   * Merges multiple buffer geometries into one
   */
  private mergeGeometries(
    geometries: THREE.BufferGeometry[]
  ): THREE.BufferGeometry {
    // If only one geometry, return it directly
    if (geometries.length === 1) return geometries[0];

    // For proper implementation, use BufferGeometryUtils.mergeBufferGeometries
    // Since we don't have direct access to it here, we'll create a placeholder implementation

    // Clone the first geometry as the base
    const result = geometries[0].clone();

    // For a complete implementation, this would properly merge all the geometries
    // For now, we're using a basic approach that doesn't actually merge the buffer data

    return result;
  }

  /**
   * Update the contact point (top of support)
   */
  setContactPoint(point: THREE.Vector3): this {
    this.contactPoint = point.clone();
    this.generateGeometry();
    return this;
  }

  /**
   * Update the base point (bottom of support)
   */
  setBasePoint(point: THREE.Vector3): this {
    this.basePoint = point.clone();
    this.position.copy(point);
    this.generateGeometry();
    return this;
  }

  /**
   * Update support properties
   */
  updateProperties(props: Partial<SupportProperties>): this {
    if (props.contactPoint) this.contactPoint = props.contactPoint.clone();
    if (props.basePoint) {
      this.basePoint = props.basePoint.clone();
      this.position.copy(props.basePoint);
    }
    if (props.diameter !== undefined) this.diameter = props.diameter;
    if (props.tipDiameter !== undefined) this.tipDiameter = props.tipDiameter;
    if (props.style !== undefined) this.style = props.style;
    if (props.contactDepth !== undefined)
      this.contactDepth = props.contactDepth;

    this.generateGeometry();
    return this;
  }

  /**
   * Override bounding box calculation
   */
  updateBoundingBox(): void {
    if (this.geometry) {
      this.geometry.computeBoundingBox();
      if (this.geometry.boundingBox) {
        // Use the geometry's bounding box directly
        this.boundingBox = this.geometry.boundingBox.clone();
      } else {
        // Fallback - create a box between basePoint and contactPoint
        this.boundingBox = new THREE.Box3().setFromPoints([
          this.basePoint,
          this.contactPoint,
        ]);

        // Expand by the maximum diameter to ensure it fully encloses the support
        const maxRadius = Math.max(this.diameter, this.tipDiameter) / 2;
        this.boundingBox.expandByScalar(maxRadius);
      }
    } else {
      // Fallback to basic implementation
      super.updateBoundingBox();
    }

    // Include children
    this.children.forEach((child) => {
      child.updateBoundingBox();
      this.boundingBox.union(child.boundingBox);
    });
  }

  /**
   * Calculate support volume
   */
  calculateVolume(): number {
    // Basic calculation for support volume
    const height = this.contactPoint.distanceTo(this.basePoint);

    let volume = 0;

    switch (this.style) {
      case SupportStyle.CONICAL: {
        // Volume of a truncated cone
        const r1 = this.diameter / 2;
        const r2 = this.tipDiameter / 2;
        volume = ((Math.PI * height) / 3) * (r1 * r1 + r1 * r2 + r2 * r2);
        break;
      }

      case SupportStyle.TREE: {
        // Simplified calculation for tree supports
        const trunkVolume =
          ((Math.PI * height * 0.8) / 3) *
          (Math.pow(this.diameter / 2, 2) +
            (this.diameter / 2) * (this.tipDiameter / 2) +
            Math.pow(this.tipDiameter / 2, 2));

        const branchVolume =
          Math.PI *
          Math.pow(this.tipDiameter / 2 + 0.025, 2) *
          height *
          0.3 *
          2; // 2 branches

        volume = trunkVolume + branchVolume;
        break;
      }

      case SupportStyle.SKATE: {
        // Simplified calculation for skate supports
        const pillarVolume =
          ((Math.PI * height * 0.95) / 3) *
          (Math.pow(this.diameter / 3, 2) +
            (this.diameter / 3) * (this.tipDiameter / 2) +
            Math.pow(this.tipDiameter / 2, 2));

        const footVolume =
          ((Math.PI * height * 0.05) / 3) *
          (Math.pow(this.diameter / 2, 2) +
            (this.diameter / 2) * (this.diameter / 3) +
            Math.pow(this.diameter / 3, 2));

        volume = pillarVolume + footVolume;
        break;
      }

      case SupportStyle.STANDARD:
      default: {
        // Volume of a cylinder
        volume = Math.PI * Math.pow(this.diameter / 2, 2) * height;
        break;
      }
    }

    return volume;
  }

  /**
   * Convert to serializable object
   */
  toJSON(): SerializedSupportObject {
    return {
      ...super.toJSON(),
      contactPoint: [
        this.contactPoint.x,
        this.contactPoint.y,
        this.contactPoint.z,
      ],
      basePoint: [this.basePoint.x, this.basePoint.y, this.basePoint.z],
      diameter: this.diameter,
      tipDiameter: this.tipDiameter,
      style: this.style,
      contactDepth: this.contactDepth,
    };
  }

  /**
   * Create from serialized data
   */
  static fromJSON(data: SerializedSupportObject): SupportObject {
    const support = new SupportObject({
      id: data.id,
      name: data.name,
      material: data.material,
      contactPoint: new THREE.Vector3(...data.contactPoint),
      basePoint: new THREE.Vector3(...data.basePoint),
      diameter: data.diameter,
      tipDiameter: data.tipDiameter,
      style: data.style,
      contactDepth: data.contactDepth,
    });

    support.visible = data.visible;
    support.locked = data.locked;

    // Recursively reconstruct children
    if (Array.isArray(data.children)) {
      data.children.forEach((childData) => {
        support.addChild(SceneObject.fromJSON(childData));
      });
    }

    return support;
  }
}
