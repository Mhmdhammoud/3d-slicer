import * as THREE from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { Model3D } from '@/types';

// Cache for loaded STL files
const stlCache: Record<string, THREE.BufferGeometry> = {};

// Sample models - using external STL files from public domain sources
export const sampleModels: Model3D[] = [
  {
    id: 'test-model',
    name: 'Test Model (local)',
    url: '/models/test-model.stl',
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
  },
];

// Default print settings
export const defaultPrintSettings = {
  layerHeight: 0.2,
  infillDensity: 20,
  supportDensity: 15,
  supportDiameter: 0.4, // 0.4mm diameter for supports
  supportTipDiameter: 0.2, // 0.2mm tip diameter (contact point)
  supportContactDepth: 0.3, // 0.3mm penetration depth
  overhangAngle: 45, // Default 45 degrees overhang requires support
  printSpeed: 50,
  temperature: 200,
  bedWidth: 200,
  bedDepth: 130,
  infillPattern: 'grid' as const,
  supportStyle: 'conical' as const,
};

// Define a type for the progress callback
type ProgressCallback = (progress: number) => void;

// Load STL file
export const loadSTL = (
  url?: string,
  onProgress?: ProgressCallback
): Promise<THREE.BufferGeometry> => {
  return new Promise<THREE.BufferGeometry>((resolve, reject) => {
    if (!url) {
      console.error('No URL provided to loadSTL');
      reject(new Error('No model URL provided'));
      return;
    }

    // Check if the STL is already in cache
    if (stlCache[url]) {
      console.log('Loading STL from cache:', url);
      if (onProgress) onProgress(100);
      resolve(stlCache[url]);
      return;
    }

    console.log('Loading STL from URL:', url);
    const loader = new STLLoader();
    loader.load(
      url,
      (geometry: THREE.BufferGeometry) => {
        // Add to cache
        stlCache[url] = geometry;
        if (onProgress) onProgress(100);
        console.log('STL loaded successfully');
        resolve(geometry);
      },
      (xhr: ProgressEvent) => {
        const progress = (xhr.loaded / xhr.total) * 100;
        console.log(`${progress.toFixed(0)}% loaded`);
        if (onProgress) onProgress(progress);
      },
      (error: unknown) => {
        console.error('Error loading STL:', error);
        reject(error);
      }
    );
  });
};

// Generate supports for a model - improved for resin printing
export const generateSupports = (
  meshOrGeometry:
    | THREE.Mesh
    | { geometry: THREE.BufferGeometry; matrixWorld?: THREE.Matrix4 },
  supportDiameter: number = defaultPrintSettings.supportDiameter,
  supportTipDiameter: number = defaultPrintSettings.supportTipDiameter,
  supportContactDepth: number = defaultPrintSettings.supportContactDepth,
  overhangAngle: number = defaultPrintSettings.overhangAngle
): THREE.BufferGeometry[] => {
  // Extract geometry and world matrix
  const geometry =
    'geometry' in meshOrGeometry ? meshOrGeometry.geometry : meshOrGeometry;
  const worldMatrix =
    'matrixWorld' in meshOrGeometry && meshOrGeometry.matrixWorld
      ? meshOrGeometry.matrixWorld.clone()
      : new THREE.Matrix4();

  // This is an improved support generation algorithm for resin printing
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const bbox = new THREE.Box3();

  // Make a clone of the geometry that we can apply the world transform to
  const transformedGeometry = geometry.clone();
  transformedGeometry.applyMatrix4(worldMatrix);

  // Handle position attribute safely
  if (position) {
    bbox.setFromBufferAttribute(
      transformedGeometry.getAttribute('position') as THREE.BufferAttribute
    );
  }

  // If we don't have position or normal data, return empty array
  if (!position || !normal) {
    return [];
  }

  const min = bbox.min;
  const max = bbox.max;
  const supports: THREE.BufferGeometry[] = [];

  // For better visualization, create a grid of potential support points
  // Smaller grid spacing for more accurate support placement
  const gridSize = 0.5; // Finer grid for better support placement

  // Create a reference vector pointing down (negative y-axis)
  const downVector = new THREE.Vector3(0, -1, 0);

  // Convert support diameters from mm to Three.js units
  const pillarRadius = supportDiameter * 0.005; // Convert mm to Three.js units and half
  const tipRadius = supportTipDiameter * 0.005; // Tip is thinner for less scarring
  const contactDepth = supportContactDepth * 0.01; // How deep the tip penetrates the model

  // Use a hash map to prevent closely packed supports
  const supportPoints = new Map();
  const minDistance = gridSize * 0.8; // Minimum distance between supports

  // Create a single mesh from the geometry for accurate raycasting
  const tempMesh = new THREE.Mesh(geometry.clone());
  tempMesh.matrixWorld.copy(worldMatrix);
  tempMesh.matrix.copy(worldMatrix);
  tempMesh.updateMatrix();
  tempMesh.updateMatrixWorld();

  // Analyze the geometry to find faces that need support
  // Scan approach: Create a grid on the XZ plane and scan upward
  for (let x = min.x; x <= max.x; x += gridSize) {
    for (let z = min.z; z <= max.z; z += gridSize) {
      // Cast a ray from above to find where we might need supports
      // Start point is above the model's bounding box
      const rayStart = new THREE.Vector3(x, max.y + 2, z);
      const raycaster = new THREE.Raycaster(rayStart, downVector);

      // Use the mesh for accurate raycasting with the current transformation
      const intersects = raycaster.intersectObject(tempMesh);

      if (intersects.length > 0) {
        // Sort intersections by distance to get all layer intersections
        intersects.sort((a, b) => a.distance - b.distance);

        // Process each intersection
        for (const intersection of intersects) {
          // Only process faces that have normals
          if (intersection.face) {
            const normalVec = intersection.face.normal.clone();

            // Transform the normal to world space based on the mesh's matrix
            normalVec.transformDirection(tempMesh.matrixWorld);

            // Calculate the angle between the normal and up vector
            // For resin printing, we're interested in faces pointing downward
            const angle = THREE.MathUtils.radToDeg(
              Math.acos(normalVec.dot(new THREE.Vector3(0, 1, 0)))
            );

            // If the angle exceeds our threshold, this face needs support
            if (angle > overhangAngle) {
              const point = intersection.point;

              // Only add support if the point is above the bed
              if (point.y > 0.05) {
                // Create unique key based on grid positions to prevent overlapping supports
                const key = `${Math.round(point.x / minDistance)},${Math.round(
                  point.z / minDistance
                )}`;

                if (!supportPoints.has(key)) {
                  supportPoints.set(key, point);

                  // Create resin-style support with tapered tip
                  addResinSupport(
                    supports,
                    point,
                    pillarRadius,
                    tipRadius,
                    contactDepth
                  );
                }
              }
            }
          }
        }
      }
    }
  }

  // If no supports were generated, add a sample one at center (for demo purposes)
  if (supports.length === 0) {
    const center = new THREE.Vector3();
    bbox.getCenter(center);

    // Ensure the center point is above the bottom of the model
    center.y = Math.max(center.y, min.y + 0.1);

    addResinSupport(supports, center, pillarRadius, tipRadius, contactDepth);
  }

  return supports;
};

// Helper function to create a resin-style support with tapered tip
function addResinSupport(
  supports: THREE.BufferGeometry[],
  point: THREE.Vector3,
  pillarRadius: number,
  tipRadius: number,
  contactDepth: number
) {
  // Ensure point.y is never negative - supports should always go to the bed
  const validY = Math.max(point.y, contactDepth);

  // Create the main support pillar (from bed to just below the contact point)
  const pillarHeight = validY - contactDepth;

  // Only create pillar if there's any height (model isn't directly on the bed)
  if (pillarHeight > 0.01) {
    // Create main pillar
    const pillarGeometry = new THREE.CylinderGeometry(
      pillarRadius, // top radius
      pillarRadius * 1.5, // slightly wider at the base for stability
      pillarHeight,
      6 // segment count
    );

    // Position the pillar - bottom at the bed level, top at contact point
    pillarGeometry.translate(point.x, pillarHeight / 2, point.z);
    supports.push(pillarGeometry);
  }

  // Create the tapered tip that connects to the model
  // Tip height is proportional to the diameter differences for proper taper
  const tipHeight = Math.max(contactDepth * 2, tipRadius * 4); // tip height based on contact depth or minimum size

  const tipGeometry = new THREE.CylinderGeometry(
    tipRadius, // top radius (smaller contact point)
    pillarRadius, // bottom radius (matches pillar top)
    tipHeight,
    6 // segment count
  );

  // Position the tip to connect to the model
  // If pillar exists, place on top of pillar, otherwise start from bed
  const tipY =
    pillarHeight > 0.01 ? pillarHeight + tipHeight / 2 : tipHeight / 2;
  tipGeometry.translate(point.x, tipY, point.z);
  supports.push(tipGeometry);
}

// Function to generate supports for a model
export function generateSupport(
  contactPoint: [number, number, number] | THREE.Vector3,
  basePoint: [number, number, number] | THREE.Vector3,
  diameter: number,
  tipDiameter: number,
  style: 'standard' | 'conical' | 'tree' | 'skate' = 'standard'
): THREE.BufferGeometry {
  // Debug: log input parameters
  console.log('generateSupport function called with:', {
    contactPoint: Array.isArray(contactPoint)
      ? contactPoint
      : contactPoint.toArray(),
    basePoint: Array.isArray(basePoint) ? basePoint : basePoint.toArray(),
    diameter,
    tipDiameter,
    style,
  });

  // Convert array points to Vector3 if needed
  const contactVec = Array.isArray(contactPoint)
    ? new THREE.Vector3(contactPoint[0], contactPoint[1], contactPoint[2])
    : contactPoint.clone();

  const baseVec = Array.isArray(basePoint)
    ? new THREE.Vector3(basePoint[0], basePoint[1], basePoint[2])
    : basePoint.clone();

  // Calculate the height and direction vector
  const height = contactVec.y - baseVec.y;

  // Create a direction vector for proper alignment
  const direction = new THREE.Vector3()
    .subVectors(contactVec, baseVec)
    .normalize();

  if (height <= 0) {
    console.error('Invalid support height:', height);
    // Return a minimal geometry instead of erroring
    return new THREE.BufferGeometry();
  }

  // Create a support structure based on style
  let geometry: THREE.BufferGeometry;

  switch (style) {
    case 'conical': {
      // Conical support with a wider base and narrow tip
      const segments = 16; // Higher number for smoother cylinder

      // Create a truncated cone shape (tapered cylinder)
      geometry = new THREE.CylinderGeometry(
        tipDiameter / 2, // Top radius (tip)
        diameter / 2, // Bottom radius (base)
        height, // Height
        segments, // Radial segments
        1, // Height segments
        false // Open-ended
      );

      break;
    }

    case 'tree': {
      // Tree-style support with branches
      const segments = 8; // Fewer segments for efficiency
      const branchCount = 2; // Number of branches

      // Create the main trunk
      const trunkGeometry = new THREE.CylinderGeometry(
        tipDiameter / 2, // Top radius
        diameter / 2, // Bottom radius
        height * 0.8, // Height (80% of total)
        segments,
        1
      );

      // Create branches
      const branchGeometries: THREE.BufferGeometry[] = [];

      for (let i = 0; i < branchCount; i++) {
        const branchGeometry = new THREE.CylinderGeometry(
          tipDiameter / 2, // Top radius
          tipDiameter / 2 + 0.05, // Slightly wider at the base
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

        // Translate branches to connect properly
        branchGeometry.translate(0, height * 0.8, 0);

        branchGeometries.push(branchGeometry);
      }

      // Merge the trunk with branches
      geometry = mergeGeometries([trunkGeometry, ...branchGeometries]);
      break;
    }

    case 'skate': {
      // Skate-style support with a small contact point and a wider "foot"
      const segments = 12;

      // Create the main pillar
      const pillarGeometry = new THREE.CylinderGeometry(
        tipDiameter / 2, // Top radius
        diameter / 3, // Middle radius
        height * 0.95, // Slightly shorter than full height
        segments
      );

      // Create the foot
      const footGeometry = new THREE.CylinderGeometry(
        diameter / 3, // Top radius (matching pillar bottom)
        diameter / 2, // Bottom radius (wider foot)
        height * 0.05, // Short foot
        segments
      );

      // Position the pillar and foot
      pillarGeometry.translate(0, height * 0.475, 0);
      footGeometry.translate(0, height * 0.025, 0);

      // Merge the pillar and foot
      geometry = mergeGeometries([pillarGeometry, footGeometry]);
      break;
    }

    default: {
      // Simple cylinder support
      const segments = 12;

      geometry = new THREE.CylinderGeometry(
        diameter / 2, // Consistent diameter
        diameter / 2,
        height,
        segments
      );
    }
  }

  // By default, cylinderGeometry is centered at origin with y-axis as height
  // We need to align it so that it connects basePoint to contactPoint

  // First, rotate the cylinder to align with our direction
  // In three.js, cylinders are along the y-axis by default
  if (direction.x !== 0 || direction.z !== 0) {
    // Create a quaternion to rotate the y-axis to our direction
    const yAxis = new THREE.Vector3(0, 1, 0);
    const quaternion = new THREE.Quaternion().setFromUnitVectors(
      yAxis,
      direction
    );
    const rotationMatrix = new THREE.Matrix4().makeRotationFromQuaternion(
      quaternion
    );

    // Apply rotation
    geometry.applyMatrix4(rotationMatrix);
  }

  // Now, position the support so the bottom is at the base point
  const transformMatrix = new THREE.Matrix4();
  transformMatrix.makeTranslation(baseVec.x, baseVec.y, baseVec.z);

  geometry.applyMatrix4(transformMatrix);

  // Debug output
  console.log(
    'Generated support geometry with height:',
    height,
    'connecting',
    baseVec.toArray(),
    'to',
    contactVec.toArray()
  );

  return geometry;
}

// Helper to calculate the base point directly below a contact point
export function calculateBasePoint(
  contactPoint: [number, number, number],
  bedY: number = 0
): [number, number, number] {
  // Returns a point directly below the contact point at bed level
  return [contactPoint[0], bedY, contactPoint[2]];
}

// For importing the BufferGeometryUtils
const mergeGeometries = (
  geometries: THREE.BufferGeometry[]
): THREE.BufferGeometry => {
  // This is a simplified placeholder for THREE.BufferGeometryUtils.mergeBufferGeometries
  // In a real implementation, you would use the actual THREE.BufferGeometryUtils.mergeBufferGeometries

  // If only one geometry, return it directly
  if (geometries.length === 1) return geometries[0];

  // For demonstration purposes, we'll just return the first geometry
  // In a real implementation you'd merge them properly
  try {
    // Try to do a simple merge (this won't actually work here, just a placeholder)
    return geometries[0].clone();
  } catch (error) {
    console.error('Error merging geometries:', error);
    return geometries[0].clone();
  }
};
