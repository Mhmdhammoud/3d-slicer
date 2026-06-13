import * as THREE from 'three';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import fs from 'fs';
import path from 'path';

// Function to generate a sample cube STL
function generateCubeSTL() {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const mesh = new THREE.Mesh(geometry);
  
  const exporter = new STLExporter();
  const result = exporter.parse(mesh, { binary: true });
  
  return result;
}

// Function to generate a sample sphere STL
function generateSphereSTL() {
  const geometry = new THREE.SphereGeometry(0.5, 32, 32);
  const mesh = new THREE.Mesh(geometry);
  
  const exporter = new STLExporter();
  const result = exporter.parse(mesh, { binary: true });
  
  return result;
}

// Function to save the generated STL to a file
function saveSTL(data: any, filepath: string) {
  fs.mkdirSync(path.dirname(filepath), { recursive: true });
  fs.writeFileSync(filepath, data);
}

// Generate and save sample STLs
export function generateSampleSTLs() {
  const cubeSTL = generateCubeSTL();
  const sphereSTL = generateSphereSTL();
  
  saveSTL(cubeSTL, './public/models/cube.stl');
  saveSTL(sphereSTL, './public/models/sphere.stl');
  
  console.log('Sample STL files generated successfully');
}

// Generate the STLs if this module is run directly
if (require.main === module) {
  generateSampleSTLs();
}