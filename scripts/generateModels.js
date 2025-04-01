const fs = require('fs');
const path = require('path');
const THREE = require('three');
const { STLExporter } = require('three/examples/jsm/exporters/STLExporter');

// Function to generate a sample cube STL
function generateCubeSTL() {
  const geometry = new THREE.BoxGeometry(10, 10, 10);
  const mesh = new THREE.Mesh(geometry);
  
  const exporter = new STLExporter();
  const result = exporter.parse(mesh, { binary: true });
  
  return Buffer.from(result);
}

// Function to generate a sample sphere STL
function generateSphereSTL() {
  const geometry = new THREE.SphereGeometry(7, 32, 32);
  const mesh = new THREE.Mesh(geometry);
  
  const exporter = new STLExporter();
  const result = exporter.parse(mesh, { binary: true });
  
  return Buffer.from(result);
}

// Function to save the generated STL to a file
function saveSTL(data, filepath) {
  fs.mkdirSync(path.dirname(filepath), { recursive: true });
  fs.writeFileSync(filepath, data);
}

// Generate and save sample STLs
function generateSampleSTLs() {
  const cubeSTL = generateCubeSTL();
  const sphereSTL = generateSphereSTL();
  
  const modelsDir = path.join(__dirname, '../public/models');
  
  saveSTL(cubeSTL, path.join(modelsDir, 'cube.stl'));
  saveSTL(sphereSTL, path.join(modelsDir, 'sphere.stl'));
  
  console.log('Sample STL files generated successfully');
}

// Generate the STLs
generateSampleSTLs();