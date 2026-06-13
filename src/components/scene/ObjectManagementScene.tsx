'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import {
  OrbitControls,
  Grid,
  PerspectiveCamera,
  GizmoHelper,
  GizmoViewport,
} from '@react-three/drei';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SceneRegistry } from '@/utils/SceneRegistry';
import { SupportObject, SupportStyle } from '@/types/SupportObject';
import { ObjectType } from '@/types/SceneObject';
import SceneObject3D from './SceneObject3D';
import { ModelObject } from '@/types/ModelObject';
import ObjectSelectionManager from './ObjectSelectionManager';
import { v4 as uuidv4 } from 'uuid';
import { useSceneStore } from '@/lib/store';
import { useKeyboardControls } from '@/hooks/useKeyboardControls';
import KeyboardController from './KeyboardController';
import {
  Plus,
  LayoutGrid,
  Grid3x3,
  Copy,
  Group as GroupIcon,
  Trash2,
  ArrowUpFromLine,
  Sparkles,
  Droplet,
  Eye,
  TriangleAlert,
  Undo2,
  Redo2,
  ChevronUp,
  Check,
  X,
} from 'lucide-react';

// Props for the scene component
interface ObjectManagementSceneProps {
  initialBuildPlateSize?: {
    width: number;
    depth: number;
    height: number;
  };
}

// Main 3D scene component with object management
export default function ObjectManagementScene({
  initialBuildPlateSize = { width: 200, depth: 200, height: 200 },
}: ObjectManagementSceneProps) {
  // Create registry for scene objects
  const registryRef = useRef<SceneRegistry>(
    new SceneRegistry(initialBuildPlateSize)
  );

  // Use our shared store state
  const {
    transformMode,
    setSceneRegistry,
    setSelectedModelId,
    modelOpacity,
    setModelOpacity,
    drainHoles,
    addDrainHole,
    clearDrainHoles,
    overhangView,
    setOverhangView,
    supportDensity,
    setSupportDensity,
    undo,
    redo,
  } = useSceneStore();

  // Drain/vent hole placement mode (click the model to drop a hole).
  const [drainMode, setDrainMode] = useState(false);

  // Whether the Auto-Generate density menu (Light/Medium/Heavy) is open.
  const [showDensity, setShowDensity] = useState(false);

  // In-app notice (replaces native alert()): a styled toast in the scene.
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notify = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 5000);
  }, []);

  // Add keyboard controls
  useKeyboardControls();

  // Various scene state
  const [snapToGrid, setSnapToGrid] = useState(false);
  const [supportMode, setSupportMode] = useState(false);
  const [currentSupportStyle, setCurrentSupportStyle] = useState<SupportStyle>(
    SupportStyle.CONICAL
  );
  const cameraRef = useRef<THREE.PerspectiveCamera>(null);
  const [renderedObjects, setRenderedObjects] = useState<
    Record<string, THREE.Object3D>
  >({});
  const [selectedHighlightId, setSelectedHighlightId] = useState<string | null>(
    null
  );
  const [showHelp, setShowHelp] = useState(true); // Show help initially
  const [stats, setStats] = useState<{
    count: number;
    tris: number;
    w: number;
    d: number;
    h: number;
  } | null>(null);

  // Ref for file input
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Recompute model statistics (count, triangles, bounding dimensions) when the
  // rendered meshes change — shown in the stats bar for a pro feel.
  useEffect(() => {
    const reg = registryRef.current;
    const models = reg.getObjectsByType(ObjectType.MODEL);
    if (models.length === 0) {
      setStats(null);
      return;
    }
    let tris = 0;
    const box = new THREE.Box3();
    for (const m of models) {
      const o = renderedObjects[m.id];
      if (!o) continue;
      o.updateMatrixWorld(true);
      box.expandByObject(o);
      o.traverse((c) => {
        const g = (c as THREE.Mesh).geometry as
          | THREE.BufferGeometry
          | undefined;
        if (g && g.attributes.position) {
          tris += g.index
            ? g.index.count / 3
            : g.attributes.position.count / 3;
        }
      });
    }
    if (box.isEmpty()) {
      setStats(null);
      return;
    }
    const size = box.getSize(new THREE.Vector3());
    setStats({
      count: models.length,
      tris: Math.round(tris),
      w: size.x,
      d: size.z,
      h: size.y,
    });
  }, [renderedObjects]);

  // Register the scene registry with the store
  useEffect(() => {
    setSceneRegistry(registryRef.current);
  }, [setSceneRegistry]);

  // Force a re-render whenever the registry's object set changes (add / remove /
  // update). renderSceneObjects() reads the registry directly, so without this
  // the scene wouldn't reflect undo / redo or a loaded project.
  const [, setSceneVersion] = useState(0);
  useEffect(() => {
    const reg = registryRef.current;
    const bump = () => setSceneVersion((v) => v + 1);
    reg.addEventListener('add', bump);
    reg.addEventListener('remove', bump);
    reg.addEventListener('update', bump);
    return () => {
      reg.removeEventListener('add', bump);
      reg.removeEventListener('remove', bump);
      reg.removeEventListener('update', bump);
    };
  }, []);

  // Undo / redo keyboard shortcuts (⌘/Ctrl+Z, ⌘/Ctrl+Shift+Z), ignored while
  // typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  // Auto-hide help after a while
  useEffect(() => {
    if (showHelp) {
      const timer = setTimeout(() => {
        setShowHelp(false);
      }, 10000); // Hide after 10 seconds

      return () => clearTimeout(timer);
    }
  }, [showHelp]);

  // Handle file selection for model upload
  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    // Process each file
    Array.from(files).forEach((file) => {
      // Create a unique URL for the file
      const fileUrl = URL.createObjectURL(file);

      // Get base filename (without extension)
      const fileName = file.name.replace(/\.[^/.]+$/, '');

      // Create a new model object
      const modelObject = new ModelObject({
        id: uuidv4(),
        name: fileName,
        url: fileUrl,
        position: new THREE.Vector3(0, 0, 0),
        rotation: new THREE.Euler(0, 0, 0),
        scale: new THREE.Vector3(1, 1, 1),
      });

      // Add to registry
      const modelId = registryRef.current.addObject(modelObject);

      // Select the newly added model
      registryRef.current.clearSelection();
      registryRef.current.selectObject(modelId);
    });

    // Reset the file input
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Trigger file dialog
  const openFileDialog = () => {
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  // Handle selection changes
  const handleSelectionChange = (selectedIds: string[]) => {
    // Keep objects from sliding below the build plate
    registryRef.current.enforceBuildPlateConstraints();

    // Update the selected model ID in the store
    if (selectedIds.length > 0) {
      setSelectedModelId(selectedIds[0]);
    } else {
      setSelectedModelId(null);
    }
  };

  // Toggle grid snapping
  const toggleSnapToGrid = () => {
    setSnapToGrid((prev) => !prev);
  };

  // Create a support with current style
  const createSupport = (
    contactPoint: THREE.Vector3,
    basePoint = new THREE.Vector3(contactPoint.x, 0, contactPoint.z),
    style: SupportStyle = currentSupportStyle
  ) => {
    console.log('Support creation parameters:', {
      contact: contactPoint.toArray(),
      base: basePoint.toArray(),
      style,
    });

    const support = new SupportObject({
      name: 'Support',
      contactPoint,
      basePoint,
      style,
    });

    const supportId = registryRef.current.addObject(support);
    console.log('Created support with ID:', supportId);
    return supportId;
  };

  // Collect the live model meshes (with up-to-date world matrices).
  const getModelMeshes = (): THREE.Object3D[] => {
    const reg = registryRef.current;
    const meshes: THREE.Object3D[] = [];
    for (const m of reg.getObjectsByType(ObjectType.MODEL)) {
      const o = renderedObjects[m.id];
      if (o) {
        o.updateMatrixWorld(true);
        meshes.push(o);
      }
    }
    return meshes;
  };

  // Lowest model surface in the column at (x, z) — found with double-sided
  // raycasting so downward bottom faces aren't culled. Returns null if nothing.
  const lowestSurfaceAt = (x: number, z: number): THREE.Vector3 | null => {
    const meshes = getModelMeshes();
    if (meshes.length === 0) return null;

    const saved = new Map<THREE.Material, THREE.Side>();
    for (const o of meshes) {
      o.traverse((c) => {
        const m = (c as THREE.Mesh).material as THREE.Material | undefined;
        if (m && !Array.isArray(m) && !saved.has(m)) {
          saved.set(m, m.side);
          m.side = THREE.DoubleSide;
        }
      });
    }
    const box = new THREE.Box3();
    for (const o of meshes) box.expandByObject(o);
    const rc = new THREE.Raycaster();
    rc.set(new THREE.Vector3(x, box.max.y + 10, z), new THREE.Vector3(0, -1, 0));
    const hits = rc.intersectObjects(meshes, true);
    for (const [m, s] of saved) m.side = s;
    if (hits.length === 0) return null;
    return hits[hits.length - 1].point.clone();
  };

  // Automatically generate supports: raycast a grid straight down through the
  // live model meshes, find downward-facing overhang surfaces above the plate,
  // and drop a support from the plate up to each contact point. We raycast the
  // actual rendered meshes (which already carry the correct world transform and
  // loaded geometry) rather than reconstructing geometry from the model data.
  const autoGenerateSupports = (
    densityOverride?: 'light' | 'medium' | 'heavy'
  ) => {
    const density = densityOverride ?? supportDensity;
    const reg = registryRef.current;
    const modelObjs = reg.getObjectsByType(ObjectType.MODEL);
    if (modelObjs.length === 0) {
      notify('Add a model first.');
      return;
    }

    // Gather the live scene meshes for those models.
    const meshes: THREE.Object3D[] = [];
    for (const m of modelObjs) {
      const obj = renderedObjects[m.id];
      if (obj) {
        obj.updateMatrixWorld(true);
        meshes.push(obj);
      }
    }
    if (meshes.length === 0) {
      notify('Models are still loading — try again in a moment.');
      return;
    }

    // Clear existing supports so repeated runs don't stack up.
    reg
      .getObjectsByType(ObjectType.SUPPORT)
      .forEach((s) => reg.removeObject(s.id));

    // World-space bounding box across all model meshes.
    const box = new THREE.Box3();
    for (const o of meshes) box.expandByObject(o);
    const { min, max } = box;

    // Force double-sided so the raycaster sees downward-facing bottom faces
    // (FrontSide back-face culling otherwise hides them, making "lowest hit"
    // land on the TOP surface → supports run up through the whole model).
    const savedSides = new Map<THREE.Material, THREE.Side>();
    for (const o of meshes) {
      o.traverse((c) => {
        const m = (c as THREE.Mesh).material as THREE.Material | undefined;
        if (m && !Array.isArray(m) && !savedSides.has(m)) {
          savedSides.set(m, m.side);
          m.side = THREE.DoubleSide;
        }
      });
    }

    const down = new THREE.Vector3(0, -1, 0);
    const raycaster = new THREE.Raycaster();

    // Density preset → raycast grid resolution (more cells = denser supports).
    const cells = density === 'light' ? 4 : density === 'heavy' ? 16 : 8;
    const stepX = Math.max((max.x - min.x) / cells, 1.2);
    const stepZ = Math.max((max.z - min.z) / cells, 1.2);
    const minDist = Math.max(Math.min(stepX, stepZ) * 0.8, 1.0);
    const placed: THREE.Vector3[] = [];
    let total = 0;

    // For each column, find the LOWEST point of the model (its underside) and
    // support it if it floats above the plate. This is normal-independent —
    // robust against the inverted/inconsistent face normals common in STLs.
    for (let x = min.x; x <= max.x + 1e-3; x += stepX) {
      for (let z = min.z; z <= max.z + 1e-3; z += stepZ) {
        raycaster.set(new THREE.Vector3(x, max.y + 10, z), down);
        const hits = raycaster.intersectObjects(meshes, true);
        if (hits.length === 0) continue;
        // Hits are sorted near→far; the last is the lowest surface in this column.
        const lowest = hits[hits.length - 1];
        if (lowest.point.y <= 1.5) continue; // resting on / near the plate
        if (placed.some((p) => p.distanceTo(lowest.point) < minDist)) continue;
        placed.push(lowest.point.clone());
        createSupport(
          lowest.point.clone(),
          new THREE.Vector3(lowest.point.x, 0, lowest.point.z),
          currentSupportStyle
        );
        total++;
      }
    }

    // Restore original material sides.
    for (const [m, side] of savedSides) m.side = side;

    if (total === 0) {
      notify(
        'No overhangs found. Lift the model off the plate (Move up) so its underside needs support, then try again.'
      );
      return;
    }

    // Tie the pillars together into a rigid cross-braced cage (horizontal rings
    // + diagonal struts between neighbouring pillars) — the scaffold look of a
    // professional heavy-support layout.
    buildSupportCage(placed, Math.max(stepX, stepZ));
  };

  /** Build the brace network connecting the placed support pillars. */
  const buildSupportCage = (pillars: THREE.Vector3[], gridStep: number) => {
    if (pillars.length < 2) return;
    const reg = registryRef.current;

    const braceR = 0.18;
    const maxDist = gridStep * 1.7; // connect orthogonal + diagonal neighbours
    const vStep = 12; // vertical spacing between horizontal brace rings
    const parts: THREE.BufferGeometry[] = [];

    const strut = (a: THREE.Vector3, b: THREE.Vector3, radius: number) => {
      const dir = b.clone().sub(a);
      const len = dir.length();
      if (len < 1e-3) return;
      const geo = new THREE.CylinderGeometry(radius, radius, len, 6);
      geo.translate(0, len / 2, 0);
      const q = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        dir.clone().normalize()
      );
      geo.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(q));
      geo.translate(a.x, a.y, a.z);
      parts.push(geo);
    };

    for (let i = 0; i < pillars.length; i++) {
      for (let j = i + 1; j < pillars.length; j++) {
        const pi = pillars[i];
        const pj = pillars[j];
        const hd = Math.hypot(pi.x - pj.x, pi.z - pj.z);
        if (hd > maxDist || hd < 1e-3) continue;

        const maxH = Math.min(pi.y, pj.y) - 2;
        for (let h = 6; h < maxH; h += vStep) {
          const a = new THREE.Vector3(pi.x, h, pi.z);
          const b = new THREE.Vector3(pj.x, h, pj.z);
          strut(a, b, braceR); // horizontal ring
          const hUp = Math.min(h + vStep, maxH);
          strut(a, new THREE.Vector3(pj.x, hUp, pj.z), braceR * 0.85); // diagonal
        }
      }
    }

    if (parts.length === 0) return;
    const merged = mergeGeometries(parts, false);
    if (!merged) return;

    const cage = new SupportObject({
      name: 'Support Cage',
      contactPoint: new THREE.Vector3(0, 10, 0),
      basePoint: new THREE.Vector3(0, 0, 0),
    });
    cage.setRawGeometry(merged);
    reg.addObject(cage);
  };

  // Auto-align: lay every model out in a centered grid on the plate, each
  // dropped so it sits on the build surface. Uses the live mesh bounds so the
  // spacing reflects the actual (transformed) footprint.
  const autoAlignModels = () => {
    const reg = registryRef.current;
    const modelObjs = reg.getObjectsByType(ObjectType.MODEL);
    if (modelObjs.length === 0) {
      notify('Add a model first.');
      return;
    }

    const items = modelObjs
      .map((m) => {
        const o = renderedObjects[m.id];
        const box = new THREE.Box3();
        if (o) {
          o.updateMatrixWorld(true);
          box.setFromObject(o);
        }
        return { m, box };
      })
      .filter((it) => !it.box.isEmpty());

    if (items.length === 0) {
      notify('Models are still loading — try again in a moment.');
      return;
    }

    const gap = 8;
    let cellW = 0;
    let cellD = 0;
    for (const { box } of items) {
      const s = box.getSize(new THREE.Vector3());
      cellW = Math.max(cellW, s.x);
      cellD = Math.max(cellD, s.z);
    }
    cellW += gap;
    cellD += gap;

    const cols = Math.ceil(Math.sqrt(items.length));
    const rows = Math.ceil(items.length / cols);
    const totalW = cols * cellW;
    const totalD = rows * cellD;

    items.forEach(({ m, box }, i) => {
      const c = i % cols;
      const r = Math.floor(i / cols);
      const targetX = -totalW / 2 + cellW * (c + 0.5);
      const targetZ = -totalD / 2 + cellD * (r + 0.5);
      const center = box.getCenter(new THREE.Vector3());
      const dx = targetX - center.x;
      const dz = targetZ - center.z;
      const dy = -box.min.y; // drop onto the plate
      reg.updateObject(m.id, (obj) => {
        obj.setPosition(
          obj.position.x + dx,
          obj.position.y + dy,
          obj.position.z + dz
        );
      });
    });
  };

  // Pick a density from the Auto-Generate menu: set it, close the menu, and
  // immediately (re)generate supports at that density.
  const pickDensityAndGenerate = (d: 'light' | 'medium' | 'heavy') => {
    setSupportDensity(d);
    setShowDensity(false);
    autoGenerateSupports(d);
  };

  // Delete selected objects
  const deleteSelected = () => {
    const selected = registryRef.current.getSelectedObjects();
    selected.forEach((obj) => {
      registryRef.current.removeObject(obj.id);
    });
  };

  // Duplicate selected objects
  const duplicateSelected = () => {
    registryRef.current.duplicateSelected(10, 10);
  };

  // Create group from selected objects
  const groupSelected = () => {
    registryRef.current.groupSelected();
  };

  // Toggle support placement mode
  const toggleSupportMode = () => {
    setSupportMode((prev) => !prev);

    // Clear selection when entering support mode
    if (!supportMode) {
      registryRef.current.clearSelection();
    }
  };

  // Clicks on the empty build plate must NOT create supports. A support has to
  // connect the plate to a point on the model, so it is only placed when the
  // user clicks the model surface (see handleObjectSelect). Clicking bare plate
  // used to drop a floating 10mm stub wherever you clicked — that produced the
  // "random supports scattered on the plane" behavior.
  const handlePlaneClick = (event: { stopPropagation: () => void }) => {
    if (!supportMode) return;
    event.stopPropagation();
    // Intentionally no support creation here.
  };

  // Register a Three.js object with its corresponding SceneObject ID.
  // Memoized with a stable identity: these are passed into SceneObject3D's
  // registration effect deps, so a fresh function each render would make every
  // object re-register → re-render → new function → infinite loop. The prev[id]
  // === object guard also avoids redundant state updates.
  const registerObjectWithTransform = useCallback(
    (id: string, object: THREE.Object3D) => {
      setRenderedObjects((prev) =>
        prev[id] === object ? prev : { ...prev, [id]: object }
      );
    },
    []
  );

  // Unregister a Three.js object
  const unregisterObjectWithTransform = useCallback((id: string) => {
    setRenderedObjects((prev) => {
      if (!(id in prev)) return prev;
      const newObjects = { ...prev };
      delete newObjects[id];
      return newObjects;
    });
  }, []);

  // Render all objects in the registry
  const renderSceneObjects = () => {
    const allObjects = registryRef.current.getAllObjects();

    return allObjects.map((obj) => {
      // Skip rendering children of groups (they're handled by the group)
      if (obj.parent) return null;

      return (
        <SceneObject3D
          key={obj.id}
          sceneObject={obj}
          isSelected={obj.selected}
          isHighlighted={obj.id === selectedHighlightId}
          onSelect={(intersection) => handleObjectSelect(obj.id, intersection)}
          registerObject={registerObjectWithTransform}
          unregisterObject={unregisterObjectWithTransform}
        />
      );
    });
  };

  // Handle object selection
  const handleObjectSelect = (id: string, event?: THREE.Intersection) => {
    // Drain-hole mode: clicking the model drops a hole at the clicked point,
    // capturing the surface normal so the bore runs perpendicular to that face.
    if (drainMode) {
      const obj = registryRef.current.getObject(id);
      if (obj && obj.type === ObjectType.MODEL && event?.point) {
        const n = new THREE.Vector3(0, 1, 0);
        if (event.face && event.object) {
          n.copy(event.face.normal);
          const nm = new THREE.Matrix3().getNormalMatrix(
            event.object.matrixWorld
          );
          n.applyMatrix3(nm).normalize();
        }
        addDrainHole(
          event.point.x,
          event.point.y,
          event.point.z,
          n.x,
          n.y,
          n.z
        );
      }
      return;
    }

    // When in support mode, different behavior
    if (supportMode) {
      // Get the object from registry
      const obj = registryRef.current.getObject(id);
      if (obj && obj.type === ObjectType.MODEL) {
        // Log the object's current position and other properties
        console.log('Selected model:', {
          id: obj.id,
          position: obj.position.toArray(),
          rotation: obj.rotation.toArray(),
          scale: obj.scale.toArray(),
        });

        if (event && event.point) {
          // This should be the actual ThreeJS mesh with proper world matrix
          const intersectedObject = event.object as THREE.Mesh;

          if (intersectedObject) {
            console.log('Intersection object details:', {
              hasMatrix: !!intersectedObject.matrix,
              hasMatrixWorld: !!intersectedObject.matrixWorld,
              worldPos: new THREE.Vector3()
                .setFromMatrixPosition(intersectedObject.matrixWorld)
                .toArray(),
              point: event.point.toArray(),
            });
          }

          // Contact the UNDERSIDE of the clicked column, not the clicked face
          // itself — so a vertical pillar from the plate only kisses the model
          // from below instead of driving up through it when you click a
          // top/side face.
          const underside = lowestSurfaceAt(event.point.x, event.point.z);
          const contactPoint =
            underside && underside.y > 0.5 ? underside : event.point.clone();

          // Highlight the selected model briefly
          setSelectedHighlightId(id);
          setTimeout(() => setSelectedHighlightId(null), 500);

          // Create base point directly below the contact point on the build plate
          const basePoint = new THREE.Vector3(
            contactPoint.x,
            0,
            contactPoint.z
          );

          console.log('Creating support:', {
            contactPoint: contactPoint.toArray(),
            basePoint: basePoint.toArray(),
            style: currentSupportStyle,
          });

          // Create the support directly to this point
          createSupport(contactPoint, basePoint, currentSupportStyle);
        } else {
          console.warn(
            'No intersection point data available for support placement'
          );
        }
      }
      return;
    }

    // Normal selection behavior
    registryRef.current.selectObject(id, false);
  };

  return (
    <div className="w-full h-full relative bg-[radial-gradient(ellipse_at_50%_30%,#0b1220_0%,#020617_75%)]">
      {/* Keyboard controls handler (no visible UI) */}
      <KeyboardController />

      {/* Hidden file input for model upload */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept=".stl"
        multiple
        style={{ display: 'none' }}
      />

      {/* Add STL (primary) + Arrange */}
      <div className="absolute top-3 left-3 z-10 flex items-center gap-2">
        <button
          onClick={openFileDialog}
          title="Add STL File"
          className="flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-300 backdrop-blur transition hover:bg-sky-500/25"
        >
          <Plus className="h-4 w-4" />
          Add STL
        </button>
        <button
          onClick={autoAlignModels}
          title="Arrange all models in a grid on the plate"
          className="flex items-center gap-1.5 rounded-lg border border-slate-700/60 bg-slate-900/70 px-3 py-1.5 text-xs font-medium text-slate-300 backdrop-blur transition hover:bg-slate-800"
        >
          <LayoutGrid className="h-4 w-4" />
          Arrange
        </button>
      </div>

      {/* Object actions (grouped pill) */}
      <div className="absolute top-3 right-3 z-10 flex items-center gap-1 rounded-lg border border-slate-700/60 bg-slate-900/70 p-1 backdrop-blur">
        <IconAction title="Undo (⌘/Ctrl+Z)" onClick={undo}>
          <Undo2 className="h-4 w-4" />
        </IconAction>
        <IconAction title="Redo (⌘/Ctrl+Shift+Z)" onClick={redo}>
          <Redo2 className="h-4 w-4" />
        </IconAction>
        <div className="mx-0.5 h-5 w-px bg-slate-700" />
        <IconAction
          title="Highlight overhangs that need support"
          active={overhangView}
          onClick={() => setOverhangView(!overhangView)}
        >
          <TriangleAlert className="h-4 w-4" />
        </IconAction>
        <IconAction
          title="Snap moves to a 5 mm grid"
          active={snapToGrid}
          onClick={toggleSnapToGrid}
        >
          <Grid3x3 className="h-4 w-4" />
        </IconAction>
        <IconAction title="Duplicate selected (Ctrl+D)" onClick={duplicateSelected}>
          <Copy className="h-4 w-4" />
        </IconAction>
        <IconAction title="Group selected (Ctrl+G)" onClick={groupSelected}>
          <GroupIcon className="h-4 w-4" />
        </IconAction>
        <div className="mx-0.5 h-5 w-px bg-slate-700" />
        <IconAction title="Delete selected (Del)" danger onClick={deleteSelected}>
          <Trash2 className="h-4 w-4" />
        </IconAction>
      </div>

      {/* In-app notice toast (replaces native alert) */}
      {notice && (
        <div className="absolute left-1/2 top-16 z-30 flex max-w-md -translate-x-1/2 items-start gap-2.5 rounded-xl border border-amber-500/40 bg-slate-900/95 px-4 py-3 text-sm text-slate-200 shadow-2xl backdrop-blur">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <p className="leading-relaxed">{notice}</p>
          <button
            onClick={() => setNotice(null)}
            aria-label="Dismiss"
            className="ml-1 shrink-0 text-slate-500 transition hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Help notification for selecting objects */}
      {showHelp && (
        <div className="absolute top-16 left-1/2 z-20 max-w-sm -translate-x-1/2 rounded-xl border border-slate-700 bg-slate-900/95 px-4 py-3 text-center text-slate-300 shadow-2xl backdrop-blur">
          <p className="mb-2 font-semibold text-white">Working in the scene</p>
          <ul className="mb-3 space-y-1 text-left text-xs">
            <li>• Click a model to select it</li>
            <li>• Use the toolbar for Move / Rotate / Scale</li>
            <li>• Drag the colored handles to transform</li>
            <li>• Arrow keys for precise movement</li>
            <li>• Hold ⌘ / Ctrl and click to multi-select</li>
          </ul>
          <button
            className="w-full rounded-md bg-sky-500 py-1.5 text-xs font-medium text-white transition hover:bg-sky-400"
            onClick={() => setShowHelp(false)}
          >
            Got it
          </button>
        </div>
      )}

      {/* Support + drain placement */}
      <div className="absolute bottom-3 left-3 z-10 flex items-center gap-2">
        <button
          onClick={toggleSupportMode}
          className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium backdrop-blur transition ${
            supportMode
              ? 'border-sky-500/50 bg-sky-500/20 text-sky-200'
              : 'border-slate-700/60 bg-slate-900/70 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <ArrowUpFromLine className="h-4 w-4" />
          {supportMode ? 'Exit Support Mode' : 'Add Supports'}
        </button>

        {/* Auto-Generate — click to choose a support density, which then
            generates. The density menu opens just above the button. */}
        <div className="relative">
          {showDensity && (
            <>
              {/* click-away backdrop */}
              <div
                className="fixed inset-0 z-10"
                onClick={() => setShowDensity(false)}
              />
              <div className="absolute bottom-full left-0 z-20 mb-2 w-44 rounded-lg border border-slate-700 bg-slate-900/95 p-1.5 shadow-xl backdrop-blur">
                <div className="px-2 pb-1 pt-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Support density
                </div>
                {(['light', 'medium', 'heavy'] as const).map((d) => (
                  <button
                    key={d}
                    onClick={() => pickDensityAndGenerate(d)}
                    className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs font-medium capitalize transition ${
                      supportDensity === d
                        ? 'bg-sky-500 text-white'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {d}
                    {supportDensity === d && <Check className="h-3.5 w-3.5" />}
                  </button>
                ))}
              </div>
            </>
          )}
          <button
            onClick={() => setShowDensity((v) => !v)}
            title="Detect overhangs and place supports automatically"
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium backdrop-blur transition ${
              showDensity
                ? 'border-sky-500/50 bg-sky-500/20 text-sky-200'
                : 'border-slate-700/60 bg-slate-900/70 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Sparkles className="h-4 w-4" />
            Auto-Generate
            <ChevronUp className="h-3.5 w-3.5 text-slate-500" />
          </button>
        </div>

        <button
          onClick={() => {
            setDrainMode((v) => !v);
            if (!drainMode) registryRef.current.clearSelection();
          }}
          title="Click the model to place drain/vent holes"
          className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium backdrop-blur transition ${
            drainMode
              ? 'border-sky-500/50 bg-sky-500/20 text-sky-200'
              : 'border-slate-700/60 bg-slate-900/70 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Droplet className="h-4 w-4" />
          {drainMode ? 'Exit Drain Mode' : 'Drain Holes'}
        </button>

        {supportMode && (
          <select
            className="rounded-lg border border-slate-700 bg-slate-900/80 px-2.5 py-1.5 text-xs text-slate-200 backdrop-blur outline-none focus:border-sky-500"
            value={currentSupportStyle}
            onChange={(e) =>
              setCurrentSupportStyle(e.target.value as SupportStyle)
            }
          >
            <option value={SupportStyle.CONICAL}>Standard (pillar)</option>
            <option value={SupportStyle.TREE}>Tree</option>
          </select>
        )}

        {drainMode && (
          <span className="rounded-lg border border-slate-700/60 bg-slate-900/70 px-2.5 py-1.5 text-xs text-slate-300 backdrop-blur">
            {drainHoles.length} hole{drainHoles.length === 1 ? '' : 's'}
            {drainHoles.length > 0 && (
              <button
                onClick={clearDrainHoles}
                className="ml-2 text-red-300 hover:text-red-200"
              >
                Clear
              </button>
            )}
          </span>
        )}
      </div>

      {/* Model stats bar — top-center, clear of the bottom toolbar row. */}
      {stats && (
        <div className="pointer-events-none absolute top-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-4 rounded-lg border border-slate-700/60 bg-slate-900/70 px-4 py-1.5 text-xs text-slate-300 backdrop-blur">
          <span>
            <span className="text-slate-500">Models</span>{' '}
            <span className="font-medium text-slate-200 tabular-nums">
              {stats.count}
            </span>
          </span>
          <span>
            <span className="text-slate-500">Triangles</span>{' '}
            <span className="font-medium text-slate-200 tabular-nums">
              {stats.tris.toLocaleString()}
            </span>
          </span>
          <span>
            <span className="text-slate-500">Size</span>{' '}
            <span className="font-medium text-slate-200 tabular-nums">
              {stats.w.toFixed(1)}×{stats.d.toFixed(1)}×{stats.h.toFixed(1)} mm
            </span>
          </span>
        </div>
      )}

      {/* Model opacity (see inside hollow parts) */}
      <div className="absolute bottom-3 right-3 z-10 flex items-center gap-2 rounded-lg border border-slate-700/60 bg-slate-900/70 px-3 py-1.5 backdrop-blur">
        <Eye className="h-4 w-4 text-slate-400" />
        <input
          type="range"
          min={0.1}
          max={1}
          step={0.05}
          value={modelOpacity}
          onChange={(e) => setModelOpacity(parseFloat(e.target.value))}
          className="h-1.5 w-28 cursor-pointer appearance-none rounded-full bg-slate-700 accent-sky-500"
          title="Model opacity"
        />
        <span className="w-8 text-right text-xs text-slate-400 tabular-nums">
          {Math.round(modelOpacity * 100)}%
        </span>
      </div>

      {/* The 3D canvas */}
      <Canvas shadows gl={{ alpha: true }} style={{ background: 'transparent' }}>
        <PerspectiveCamera
          makeDefault
          position={[0, 150, 300]}
          fov={45}
          ref={cameraRef}
        />

        {/* Scene lighting — bright, even studio setup so the plate and models
            read clearly instead of sitting in near-black. */}
        <ambientLight intensity={1.1} />
        <hemisphereLight
          args={['#dbeafe', '#0f172a', 1.0]}
          position={[0, 200, 0]}
        />
        <directionalLight
          position={[120, 200, 120]}
          intensity={2.0}
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
        />
        <directionalLight position={[-150, 120, -100]} intensity={0.9} />
        <directionalLight position={[0, 80, -200]} intensity={0.6} />

        {/* Build plate */}
        <mesh
          position={[0, -0.1, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
          onClick={handlePlaneClick}
        >
          <planeGeometry
            args={[initialBuildPlateSize.width, initialBuildPlateSize.depth]}
          />
          <meshStandardMaterial
            color="#0f172a"
            roughness={0.55}
            metalness={0.5}
          />
        </mesh>

        {/* Grid helper */}
        <Grid
          infiniteGrid
          cellSize={10}
          cellThickness={0.6}
          cellColor="#1e293b"
          sectionSize={100}
          sectionThickness={1}
          sectionColor="#334e68"
          fadeDistance={900}
          fadeStrength={2}
          position={[0, -0.01, 0]}
        />

        {/* Render all scene objects */}
        {renderSceneObjects()}

        {/* Drain hole markers — a small disc on the surface, oriented to face
            along the clicked normal (so it sits flush on whatever face you
            clicked). The round bore itself is cut at slice time. */}
        {drainHoles.map((h, i) => {
          const q = new THREE.Quaternion().setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            new THREE.Vector3(h.nx, h.ny, h.nz).normalize()
          );
          return (
            <mesh
              key={`drain-${i}`}
              position={[h.x, h.y, h.z]}
              quaternion={[q.x, q.y, q.z, q.w]}
            >
              <cylinderGeometry args={[1, 1, 0.8, 20]} />
              <meshStandardMaterial
                color="#ef4444"
                emissive="#b91c1c"
                emissiveIntensity={0.6}
              />
            </mesh>
          );
        })}

        {/* Object selection and transformation manager */}
        <ObjectSelectionManager
          registry={registryRef.current}
          transformMode={transformMode}
          snapToGrid={snapToGrid}
          snapValue={5}
          onSelectionChange={handleSelectionChange}
          enableMultiSelect
        />

        {/* Camera controls */}
        <OrbitControls
          enablePan={true}
          enableRotate={true}
          enableZoom={true}
          minDistance={10}
          maxDistance={1000}
          dampingFactor={0.05}
          enableDamping
          screenSpacePanning
          makeDefault
        />

        {/* View-orientation cube — click an axis to snap the camera to that
            view. Anchored bottom-right (clear of the top toolbar pill, sitting
            just above the opacity slider) so the toolbar no longer covers it. */}
        <GizmoHelper alignment="bottom-right" margin={[90, 104]}>
          <GizmoViewport
            axisColors={['#ef4444', '#22c55e', '#3b82f6']}
            labelColor="#e2e8f0"
          />
        </GizmoHelper>
      </Canvas>
    </div>
  );
}

function IconAction({
  title,
  active,
  danger,
  onClick,
  children,
}: {
  title: string;
  active?: boolean;
  danger?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  const base =
    'flex h-8 w-8 items-center justify-center rounded-md transition';
  const tone = active
    ? 'bg-sky-500 text-white'
    : danger
    ? 'text-slate-300 hover:bg-red-500/20 hover:text-red-300'
    : 'text-slate-300 hover:bg-slate-700 hover:text-white';
  return (
    <div className="group relative">
      <button onClick={onClick} className={`${base} ${tone}`}>
        {children}
      </button>
      <span className="pointer-events-none absolute left-1/2 top-full z-30 mt-2 -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-100 opacity-0 shadow-lg ring-1 ring-slate-700 transition-opacity duration-150 group-hover:opacity-100">
        {title}
      </span>
    </div>
  );
}
