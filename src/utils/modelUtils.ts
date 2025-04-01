import * as THREE from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { Model3D } from '@/types';

// Cache for loaded STL files
const stlCache: Record<string, THREE.BufferGeometry> = {};

// Sample models - using external STL files from public domain sources
export const sampleModels: Model3D[] = [
  {
    id: '1',
    name: 'Cube',
    url: 'https://hassans.s3.eu-central-1.amazonaws.com/ddzsafl_outputmodel_precast06-12-2024:11:06:7.stl',
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
  },
  {
    id: '2',
    name: 'Sphere',
    url: 'https://hassans.s3.eu-central-1.amazonaws.com/ddzsafr_outputmodel_precast06-12-2024:11:06:16.stl',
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
      // Fallback to cube if no URL provided
      const geometry = new THREE.BoxGeometry(5, 5, 5);
      setTimeout(() => {
        if (onProgress) onProgress(100);
        resolve(geometry);
      }, 500);
      return;
    }

    // Check if the STL is already in cache
    if (stlCache[url]) {
      console.log('Loading STL from cache:', url);
      if (onProgress) onProgress(100);
      resolve(stlCache[url]);
      return;
    }

    const loader = new STLLoader();
    loader.load(
      url,
      (geometry: THREE.BufferGeometry) => {
        // Add to cache
        stlCache[url] = geometry;
        if (onProgress) onProgress(100);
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
  geometry: THREE.BufferGeometry,
  supportDiameter: number = defaultPrintSettings.supportDiameter,
  supportTipDiameter: number = defaultPrintSettings.supportTipDiameter,
  supportContactDepth: number = defaultPrintSettings.supportContactDepth,
  overhangAngle: number = defaultPrintSettings.overhangAngle
): THREE.BufferGeometry[] => {
  // This is an improved support generation algorithm for resin printing
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const bbox = new THREE.Box3();

  // Handle position attribute safely
  if (position) {
    bbox.setFromBufferAttribute(position as THREE.BufferAttribute);
  }

  // If we don't have position or normal data, return empty array
  if (!position || !normal) {
    return [];
  }

  const min = bbox.min;
  const max = bbox.max;
  const supports: THREE.BufferGeometry[] = [];

  // For better visualization, create a grid of potential support points
  // Larger grid spacing for heavier areas, finer for detailed areas
  const gridSize = 1.0; // Base grid spacing

  // Create a reference vector pointing down (negative y-axis)
  const downVector = new THREE.Vector3(0, -1, 0);

  // Convert support diameters from mm to Three.js units
  const pillarRadius = supportDiameter * 0.005; // Convert mm to Three.js units and half
  const tipRadius = supportTipDiameter * 0.005; // Tip is thinner for less scarring
  const contactDepth = supportContactDepth * 0.01; // How deep the tip penetrates the model

  // Use a hash map to prevent closely packed supports
  const supportPoints = new Map();
  const minDistance = gridSize * 0.8; // Minimum distance between supports

  // Analyze the geometry to find faces that need support
  for (let x = min.x; x <= max.x; x += gridSize) {
    for (let z = min.z; z <= max.z; z += gridSize) {
      // Cast a ray from above to find where we might need supports
      const raycaster = new THREE.Raycaster(
        new THREE.Vector3(x, max.y + 1, z),
        downVector
      );

      // Create a temporary mesh for raycasting
      const tempMesh = new THREE.Mesh(geometry);
      const intersects = raycaster.intersectObject(tempMesh);

      if (intersects.length > 0) {
        const intersection = intersects[0];

        // Check if this face has an overhang (normal pointing downward too much)
        if (intersection.face) {
          const normalVec = intersection.face.normal.clone();

          // Transform the normal to world space
          normalVec.transformDirection(tempMesh.matrixWorld);

          // Calculate the angle between the normal and down vector
          const angle = THREE.MathUtils.radToDeg(
            Math.acos(normalVec.dot(new THREE.Vector3(0, 1, 0)))
          );

          // If the angle exceeds our threshold, add a support
          if (angle > overhangAngle) {
            const point = intersection.point;

            // Only add support if the point is above the bed
            if (point.y > 0.1) {
              // Check if there's already a support point nearby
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

  // If no supports were generated, add a sample one
  if (supports.length === 0) {
    const center = new THREE.Vector3();
    bbox.getCenter(center);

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
  // Create the main support pillar (from bed to just below the contact point)
  const pillarHeight = point.y - contactDepth;

  // Create main pillar
  const pillarGeometry = new THREE.CylinderGeometry(
    pillarRadius, // top radius
    pillarRadius * 1.5, // slightly wider at the base for stability
    pillarHeight,
    6 // segment count
  );

  // Position the pillar
  pillarGeometry.translate(point.x, pillarHeight / 2, point.z);
  supports.push(pillarGeometry);

  // Create the tapered tip that connects to the model
  const tipHeight = contactDepth * 2; // tip height
  const tipGeometry = new THREE.CylinderGeometry(
    tipRadius, // top radius (smaller contact point)
    pillarRadius, // bottom radius (matches pillar top)
    tipHeight,
    6
  );

  // Position the tip at the top of the pillar
  tipGeometry.translate(point.x, pillarHeight + tipHeight / 2, point.z);
  supports.push(tipGeometry);
}

// Slice a model into layers - improved implementation
export const sliceModel = (
  geometry: THREE.BufferGeometry,
  layerHeight: number
): THREE.BufferGeometry[] => {
  const position = geometry.getAttribute('position');
  const bbox = new THREE.Box3();

  // Handle position attribute safely
  if (position) {
    bbox.setFromBufferAttribute(position as THREE.BufferAttribute);
  }

  const min = bbox.min;
  const max = bbox.max;
  const height = max.y - min.y;
  const layerCount = Math.ceil(height / layerHeight);

  const slices: THREE.BufferGeometry[] = [];

  // Create a series of horizontal slice planes
  for (let i = 0; i < layerCount; i++) {
    const sliceY = min.y + i * layerHeight;

    // Create a thin slice geometry using BoxGeometry
    // In a real slicer, this would use actual intersection calculations
    const sliceGeometry = new THREE.BoxGeometry(
      max.x - min.x,
      layerHeight * 0.9, // Slightly thinner than the layer height for visualization
      max.z - min.z
    );

    // Position the slice at the correct height
    sliceGeometry.translate(
      (min.x + max.x) / 2, // Center X
      sliceY + layerHeight / 2, // Position at the correct layer
      (min.z + max.z) / 2 // Center Z
    );

    // In a real slicer, we would compute the intersection between the model and the slice plane
    // But for visualization purposes, this simplified approach is sufficient

    // Store the slice
    slices.push(sliceGeometry);
  }

  return slices;
};

// Generate infill pattern for a slice
export const generateInfill = (
  sliceGeometry: THREE.BufferGeometry,
  infillDensity: number,
  pattern: 'grid' | 'triangular' | 'honeycomb' | 'concentric' = 'grid'
): THREE.BufferGeometry => {
  // This is a more sophisticated implementation with multiple infill patterns
  // Real slicers have complex algorithms for various patterns

  // Get the bounds of the slice
  const bbox = new THREE.Box3().setFromObject(new THREE.Mesh(sliceGeometry));
  const width = bbox.max.x - bbox.min.x;
  const depth = bbox.max.z - bbox.min.z;
  const center = new THREE.Vector3();
  bbox.getCenter(center);

  // Calculate the spacing based on infill density
  // Higher density means smaller spacing
  const spacing = 1 - infillDensity / 100;
  const lineSpacing = Math.max(0.5, spacing * 2);

  // Create a geometry for the infill
  const infillGeometry = new THREE.BufferGeometry();
  const vertices: number[] = [];

  // Generate the appropriate pattern
  switch (pattern) {
    case 'grid':
      generateGridInfill(vertices, bbox.min, bbox.max, lineSpacing);
      break;
    case 'triangular':
      generateTriangularInfill(vertices, bbox.min, bbox.max, lineSpacing);
      break;
    case 'honeycomb':
      generateHoneycombInfill(vertices, bbox.min, bbox.max, lineSpacing);
      break;
    case 'concentric':
      generateConcentricInfill(
        vertices,
        center,
        Math.min(width, depth) / 2,
        lineSpacing
      );
      break;
    default:
      generateGridInfill(vertices, bbox.min, bbox.max, lineSpacing);
  }

  infillGeometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(vertices, 3)
  );

  return infillGeometry;
};

// Grid infill pattern - perpendicular lines
function generateGridInfill(
  vertices: number[],
  min: THREE.Vector3,
  max: THREE.Vector3,
  spacing: number
) {
  // Horizontal lines (X axis)
  for (let z = min.z; z <= max.z; z += spacing) {
    vertices.push(min.x, min.y, z);
    vertices.push(max.x, min.y, z);
  }

  // Vertical lines (Z axis)
  for (let x = min.x; x <= max.x; x += spacing) {
    vertices.push(x, min.y, min.z);
    vertices.push(x, min.y, max.z);
  }
}

// Triangular infill pattern - creates a triangular grid
function generateTriangularInfill(
  vertices: number[],
  min: THREE.Vector3,
  max: THREE.Vector3,
  spacing: number
) {
  const height = (spacing * Math.sqrt(3)) / 2;

  // Horizontal lines
  for (let z = min.z; z <= max.z; z += height) {
    vertices.push(min.x, min.y, z);
    vertices.push(max.x, min.y, z);
  }

  // Diagonal lines (positive slope)
  for (
    let offset = min.x - (max.z - min.z);
    offset <= max.x;
    offset += spacing
  ) {
    const startX = Math.max(min.x, offset);
    const startZ = min.z + (startX - offset);
    const endX = Math.min(max.x, offset + (max.z - min.z));
    const endZ = min.z + (endX - offset);

    if (startZ <= max.z && endZ >= min.z) {
      vertices.push(startX, min.y, startZ);
      vertices.push(endX, min.y, endZ);
    }
  }

  // Diagonal lines (negative slope)
  for (let offset = min.x + min.z; offset <= max.x + max.z; offset += spacing) {
    const startX = Math.max(min.x, offset - max.z);
    const startZ = Math.min(max.z, offset - startX);
    const endX = Math.min(max.x, offset - min.z);
    const endZ = Math.max(min.z, offset - endX);

    if (startX <= max.x && endX >= min.x) {
      vertices.push(startX, min.y, startZ);
      vertices.push(endX, min.y, endZ);
    }
  }
}

// Honeycomb infill pattern - hexagonal pattern
function generateHoneycombInfill(
  vertices: number[],
  min: THREE.Vector3,
  max: THREE.Vector3,
  baseSpacing: number
) {
  const spacing = baseSpacing * 2; // Adjust for hexagon size
  const height = (spacing * Math.sqrt(3)) / 2;

  // Generate a grid of hexagons
  for (let row = 0; row < Math.ceil((max.z - min.z) / height); row++) {
    const offset = (row % 2) * (spacing / 2); // Offset every other row
    const z = min.z + row * height;

    for (let col = -1; col < Math.ceil((max.x - min.x) / spacing) + 1; col++) {
      const x = min.x + col * spacing + offset;

      // Draw a hexagon
      if (z <= max.z) {
        // Define the 6 points of the hexagon
        const hexPoints = [
          [x, min.y, z], // Center left
          [x + spacing / 2, min.y, z - height / 2], // Top left
          [x + spacing, min.y, z], // Center right
          [x + spacing, min.y, z + height], // Bottom right
          [x + spacing / 2, min.y, z + height * 1.5], // Bottom
          [x, min.y, z + height], // Bottom left
        ];

        // Connect the hexagon points with lines
        for (let i = 0; i < hexPoints.length; i++) {
          const [x1, y1, z1] = hexPoints[i];
          const [x2, y2, z2] = hexPoints[(i + 1) % hexPoints.length];

          // Only add lines that are within the bounding box
          if (
            x1 >= min.x &&
            x1 <= max.x &&
            z1 >= min.z &&
            z1 <= max.z &&
            x2 >= min.x &&
            x2 <= max.x &&
            z2 >= min.z &&
            z2 <= max.z
          ) {
            vertices.push(x1, y1, z1);
            vertices.push(x2, y2, z2);
          }
        }
      }
    }
  }
}

// Concentric infill pattern - concentric shapes from outside in
function generateConcentricInfill(
  vertices: number[],
  center: THREE.Vector3,
  maxRadius: number,
  spacing: number
) {
  // Generate concentric circles or squares from the outside in
  // Using squares for simplicity, but circles would be more realistic

  for (let radius = maxRadius; radius > spacing; radius -= spacing) {
    // Create a square with the given radius
    const x1 = center.x - radius;
    const x2 = center.x + radius;
    const z1 = center.z - radius;
    const z2 = center.z + radius;

    // Bottom edge (z1)
    vertices.push(x1, center.y, z1);
    vertices.push(x2, center.y, z1);

    // Right edge (x2)
    vertices.push(x2, center.y, z1);
    vertices.push(x2, center.y, z2);

    // Top edge (z2)
    vertices.push(x2, center.y, z2);
    vertices.push(x1, center.y, z2);

    // Left edge (x1)
    vertices.push(x1, center.y, z2);
    vertices.push(x1, center.y, z1);
  }
}

// Generate perimeters for a slice
export const generatePerimeters = (
  sliceGeometry: THREE.BufferGeometry,
  shellCount: number = 2
): THREE.BufferGeometry => {
  // In a real slicer, you would calculate the actual perimeter
  // For this demo, we'll create a simple outline

  const bbox = new THREE.Box3().setFromObject(new THREE.Mesh(sliceGeometry));

  const perimeterGeometry = new THREE.BufferGeometry();
  const vertices: number[] = [];

  // Create a rectangle for each shell
  for (let i = 0; i < shellCount; i++) {
    const offset = i * 0.2; // Shell spacing

    // Bottom side
    vertices.push(bbox.min.x + offset, bbox.min.y, bbox.min.z + offset);
    vertices.push(bbox.max.x - offset, bbox.min.y, bbox.min.z + offset);

    // Right side
    vertices.push(bbox.max.x - offset, bbox.min.y, bbox.min.z + offset);
    vertices.push(bbox.max.x - offset, bbox.min.y, bbox.max.z - offset);

    // Top side
    vertices.push(bbox.max.x - offset, bbox.min.y, bbox.max.z - offset);
    vertices.push(bbox.min.x + offset, bbox.min.y, bbox.max.z - offset);

    // Left side
    vertices.push(bbox.min.x + offset, bbox.min.y, bbox.max.z - offset);
    vertices.push(bbox.min.x + offset, bbox.min.y, bbox.min.z + offset);
  }

  perimeterGeometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(vertices, 3)
  );

  return perimeterGeometry;
};
