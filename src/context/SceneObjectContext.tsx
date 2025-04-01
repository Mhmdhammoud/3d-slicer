'use client';

import React, {
  createContext,
  useContext,
  useRef,
  useState,
  useEffect,
} from 'react';
import * as THREE from 'three';
import { SceneRegistry } from '@/utils/SceneRegistry';
import { ObjectType } from '@/types/SceneObject';
import { ModelObject } from '@/types/ModelObject';
import { SupportObject, SupportStyle } from '@/types/SupportObject';
import { TransformMode } from '@/components/scene/ObjectSelectionManager';

// Define initial build plate size
const DEFAULT_BUILD_PLATE_SIZE = {
  width: 200,
  depth: 200,
  height: 200,
};

// Type for scene context state
interface SceneObjectContextState {
  registry: SceneRegistry;
  selectedObjectIds: string[];
  transformMode: TransformMode;
  snapToGrid: boolean;
  snapValue: number;
  supportMode: boolean;
  buildPlateSize: {
    width: number;
    depth: number;
    height: number;
  };
}

// Type for scene context actions
interface SceneObjectContextActions {
  selectObject: (objectId: string, addToExisting?: boolean) => void;
  clearSelection: () => void;
  setTransformMode: (mode: TransformMode) => void;
  toggleSnapToGrid: () => void;
  toggleSupportMode: () => void;
  loadModel: (url: string, name?: string) => Promise<string>;
  createSupport: (
    contactPoint: THREE.Vector3,
    basePoint?: THREE.Vector3,
    style?: SupportStyle
  ) => string;
  deleteObject: (objectId: string) => boolean;
  deleteSelected: () => void;
  duplicateSelected: () => string[];
  groupSelected: (groupName?: string) => string | null;
  dissolveGroup: (groupId: string) => boolean;
  undo: () => boolean;
  redo: () => boolean;
  autoArrangeObjects: () => void;
  calculatePrintStatistics: () => {
    totalVolume: number;
    objectCount: number;
    supportCount: number;
    modelCount: number;
    estimatedTime?: number;
  };
}

// Combined context type
interface SceneObjectContextValue
  extends SceneObjectContextState,
    SceneObjectContextActions {}

// Create context
const SceneObjectContext = createContext<SceneObjectContextValue | null>(null);

// Custom hook for using the context
export const useSceneObjects = () => {
  const context = useContext(SceneObjectContext);
  if (!context) {
    throw new Error(
      'useSceneObjects must be used within a SceneObjectProvider'
    );
  }
  return context;
};

// Props for the context provider
interface SceneObjectProviderProps {
  children: React.ReactNode;
  initialBuildPlateSize?: {
    width: number;
    depth: number;
    height: number;
  };
}

// Context provider component
export function SceneObjectProvider({
  children,
  initialBuildPlateSize = DEFAULT_BUILD_PLATE_SIZE,
}: SceneObjectProviderProps) {
  // Create registry and keep it in a ref
  const registryRef = useRef<SceneRegistry>(
    new SceneRegistry(initialBuildPlateSize)
  );

  // State for UI
  const [selectedObjectIds, setSelectedObjectIds] = useState<string[]>([]);
  const [transformMode, setTransformMode] =
    useState<TransformMode>('translate');
  const [snapToGrid, setSnapToGrid] = useState(false);
  const [snapValue, setSnapValue] = useState(5);
  const [supportMode, setSupportMode] = useState(false);
  const [buildPlateSize, setBuildPlateSize] = useState(initialBuildPlateSize);

  // Listen for selection changes from the registry
  useEffect(() => {
    const handleSelectionChange = () => {
      const selectedObjects = registryRef.current.getSelectedObjects();
      setSelectedObjectIds(selectedObjects.map((obj) => obj.id));
    };

    // Register listeners
    registryRef.current.addEventListener('select', handleSelectionChange);
    registryRef.current.addEventListener('deselect', handleSelectionChange);

    // Clean up
    return () => {
      registryRef.current.removeEventListener('select', handleSelectionChange);
      registryRef.current.removeEventListener(
        'deselect',
        handleSelectionChange
      );
    };
  }, []);

  // Object selection
  const selectObject = (objectId: string, addToExisting = false) => {
    registryRef.current.selectObject(objectId, addToExisting);
  };

  // Clear selection
  const clearSelection = () => {
    registryRef.current.clearSelection();
  };

  // Toggle grid snapping
  const toggleSnapToGrid = () => {
    setSnapToGrid((prev) => !prev);
  };

  // Toggle support mode
  const toggleSupportMode = () => {
    setSupportMode((prev) => !prev);

    // Clear selection when entering support mode
    if (!supportMode) {
      clearSelection();
    }
  };

  // Load a model from URL
  const loadModel = async (
    url: string,
    name: string = 'Model'
  ): Promise<string> => {
    const model = new ModelObject({
      name,
      url,
      position: new THREE.Vector3(0, 0, 0),
    });

    return registryRef.current.addObject(model);
  };

  // Create a support
  const createSupport = (
    contactPoint: THREE.Vector3,
    basePoint = new THREE.Vector3(contactPoint.x, 0, contactPoint.z),
    style: SupportStyle = SupportStyle.CONICAL
  ): string => {
    const support = new SupportObject({
      name: 'Support',
      contactPoint,
      basePoint,
      style,
    });

    return registryRef.current.addObject(support);
  };

  // Delete object by ID
  const deleteObject = (objectId: string): boolean => {
    return registryRef.current.removeObject(objectId);
  };

  // Delete all selected objects
  const deleteSelected = () => {
    const selected = registryRef.current.getSelectedObjects();
    selected.forEach((obj) => {
      registryRef.current.removeObject(obj.id);
    });
  };

  // Duplicate selected objects
  const duplicateSelected = (): string[] => {
    return registryRef.current.duplicateSelected(10, 10);
  };

  // Group selected objects
  const groupSelected = (groupName?: string): string | null => {
    return registryRef.current.groupSelected(groupName);
  };

  // Dissolve a group
  const dissolveGroup = (groupId: string): boolean => {
    return registryRef.current.dissolveGroup(groupId);
  };

  // Undo the last operation
  const undo = (): boolean => {
    return registryRef.current.undo();
  };

  // Redo a previously undone operation
  const redo = (): boolean => {
    return registryRef.current.redo();
  };

  // Arrange objects on the build plate
  const autoArrangeObjects = () => {
    registryRef.current.autoArrangeObjects();
  };

  // Calculate print statistics
  const calculatePrintStatistics = () => {
    return registryRef.current.calculatePrintStatistics();
  };

  // Create the context value object
  const contextValue: SceneObjectContextValue = {
    // State
    registry: registryRef.current,
    selectedObjectIds,
    transformMode,
    snapToGrid,
    snapValue,
    supportMode,
    buildPlateSize,

    // Actions
    selectObject,
    clearSelection,
    setTransformMode,
    toggleSnapToGrid,
    toggleSupportMode,
    loadModel,
    createSupport,
    deleteObject,
    deleteSelected,
    duplicateSelected,
    groupSelected,
    dissolveGroup,
    undo,
    redo,
    autoArrangeObjects,
    calculatePrintStatistics,
  };

  return (
    <SceneObjectContext.Provider value={contextValue}>
      {children}
    </SceneObjectContext.Provider>
  );
}
