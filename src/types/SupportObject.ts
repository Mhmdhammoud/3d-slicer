import * as THREE from 'three';
import { mergeGeometries as mergeBufferGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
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

    // Build a proper resin support: a flared foot on the plate, a thin body,
    // and a tapered needle tip that narrows to a fine point on the model — the
    // classic ChituBox/Lychee anatomy (vs the old single bare cylinder).
    const bodyR = Math.max(this.diameter / 2, 0.05);
    const tipR = Math.max(this.tipDiameter / 2, 0.02);
    // Skate gets a broad, flat foot for stronger plate adhesion.
    const footR = this.style === SupportStyle.SKATE ? bodyR * 4 : bodyR * 2.5;
    // Conical body is fatter at the base and tapers toward the tip.
    const bodyBottomR =
      this.style === SupportStyle.CONICAL ? bodyR * 1.6 : bodyR;

    const parts =
      this.style === SupportStyle.TREE
        ? this.buildTreeParts(height, bodyR, tipR, footR)
        : this.buildPillarParts(height, bodyR, bodyBottomR, tipR, footR);

    this.geometry = this.mergeGeometries(parts);

    // Apply transformation to position the support
    if (this.geometry) {
      // Base the geometry at local y = 0 first. The primitives above are built
      // centered on their midpoint (spanning -h/2..h/2), so without this the
      // bottom half would sink below the build plate and the tip would only
      // reach half the intended height. Shifting so the lowest point sits at 0
      // means the base lands exactly on basePoint and the tip on contactPoint.
      this.geometry.computeBoundingBox();
      const minY = this.geometry.boundingBox?.min.y ?? 0;
      if (minY !== 0) {
        this.geometry.translate(0, -minY, 0);
      }

      // Next, rotate the cylinder to align with our direction vector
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
    }

    return this;
  }

  /**
   * Build the three stacked parts of a resin support, based at local y = 0:
   * a flared foot (plate adhesion), a thin body, and a tapered needle tip
   * (fine model contact). Returned parts span y = 0 .. height.
   */
  private buildPillarParts(
    height: number,
    bodyTopR: number,
    bodyBottomR: number,
    tipR: number,
    footR: number
  ): THREE.BufferGeometry[] {
    const segments = 12;
    let footH = Math.min(height * 0.12, Math.max(footR * 1.5, 1));
    let tipH = Math.min(height * 0.3, Math.max(bodyTopR * 8, 2));
    let bodyH = height - footH - tipH;
    if (bodyH < height * 0.1) {
      // Very short support — rebalance so all three parts still fit.
      footH = height * 0.2;
      tipH = height * 0.35;
      bodyH = height - footH - tipH;
    }

    // Foot: wide at the plate, narrowing up to the body.
    const foot = new THREE.CylinderGeometry(
      bodyBottomR,
      footR,
      footH,
      segments
    );
    foot.translate(0, footH / 2, 0);

    // Body: the main pillar.
    const body = new THREE.CylinderGeometry(
      bodyTopR,
      bodyBottomR,
      bodyH,
      segments
    );
    body.translate(0, footH + bodyH / 2, 0);

    // Tip: a long, sharp cone tapering from the body down to a fine point that
    // only kisses the model surface (small contact = minimal scarring, easy to
    // snap off). No ball on top — that used to poke into the part.
    const tip = new THREE.CylinderGeometry(
      tipR * 0.4,
      bodyTopR,
      tipH,
      segments
    );
    tip.translate(0, footH + bodyH + tipH / 2, 0);

    return [foot, body, tip];
  }

  /**
   * "Tree" support: a short trunk (foot + body) that splits into several
   * tapered branches converging up to the model contact, each ending in a
   * contact ball. The branches actually reach the contact height (the old
   * version left them dangling in mid-air).
   */
  private buildTreeParts(
    height: number,
    bodyR: number,
    tipR: number,
    footR: number
  ): THREE.BufferGeometry[] {
    const segments = 12;
    const footH = Math.min(height * 0.12, Math.max(footR * 1.5, 1));
    const trunkTop = height * 0.6;
    const bodyH = Math.max(trunkTop - footH, height * 0.05);

    const foot = new THREE.CylinderGeometry(bodyR, footR, footH, segments);
    foot.translate(0, footH / 2, 0);

    const body = new THREE.CylinderGeometry(bodyR, bodyR, bodyH, segments);
    body.translate(0, footH + bodyH / 2, 0);

    const parts: THREE.BufferGeometry[] = [foot, body];

    const count = 3;
    const tilt = Math.PI / 7; // ~26° from vertical
    const branchLen = (height - trunkTop) / Math.cos(tilt);
    for (let i = 0; i < count; i++) {
      const yRot = (i * Math.PI * 2) / count;
      const tiltM = new THREE.Matrix4().makeRotationX(tilt);
      const spinM = new THREE.Matrix4().makeRotationY(yRot);
      const lift = new THREE.Matrix4().makeTranslation(0, trunkTop, 0);

      // Branch tapers to a fine point at the model (no ball — it must only
      // touch the surface, never poke into the part).
      const branch = new THREE.CylinderGeometry(
        tipR * 0.4,
        bodyR * 0.7,
        branchLen,
        8
      );
      branch.translate(0, branchLen / 2, 0);
      branch.applyMatrix4(tiltM);
      branch.applyMatrix4(spinM);
      branch.applyMatrix4(lift);
      parts.push(branch);
    }

    return parts;
  }

  /**
   * Merges multiple buffer geometries into one. Tree/skate supports are built
   * from several primitives (trunk + branches, pillar + foot); this must
   * actually combine them — the old stub returned only the first part, so those
   * styles rendered as a bare trunk/pillar and looked "broken".
   */
  private mergeGeometries(
    geometries: THREE.BufferGeometry[]
  ): THREE.BufferGeometry {
    if (geometries.length === 1) return geometries[0];

    // Normalize attributes so the merge can't fail on a mismatch: every part is
    // a non-indexed, position+normal cylinder, but be defensive.
    const normalized = geometries.map((g) => {
      const geo = g.index ? g.toNonIndexed() : g;
      if (!geo.getAttribute('normal')) geo.computeVertexNormals();
      return geo;
    });

    const merged = mergeBufferGeometries(normalized, false);
    // Fallback to the first part if the merge somehow fails.
    return merged ?? geometries[0];
  }

  /**
   * Clone as a SupportObject (base clone would drop the subclass and its
   * generated geometry).
   */
  clone(withNewId: boolean = true): SupportObject {
    const cloned = new SupportObject({
      id: withNewId ? undefined : this.id,
      name: `${this.name} (Copy)`,
      material: { ...this.material },
      contactPoint: this.contactPoint.clone(),
      basePoint: this.basePoint.clone(),
      diameter: this.diameter,
      tipDiameter: this.tipDiameter,
      style: this.style,
      contactDepth: this.contactDepth,
    });
    cloned.visible = this.visible;
    cloned.locked = this.locked;
    return cloned;
  }

  /**
   * Replace the generated geometry with a pre-built mesh (e.g. a cross-brace
   * cage that connects many pillars). The object then renders/slices this
   * geometry directly instead of a single pillar.
   */
  setRawGeometry(geo: THREE.BufferGeometry): this {
    this.geometry = geo;
    this.updateBoundingBox();
    return this;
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
