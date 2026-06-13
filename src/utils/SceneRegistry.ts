import {
  SceneObject,
  ObjectType,
  SerializedSceneObject,
} from '@/types/SceneObject';
import { ModelObject, SerializedModelObject } from '@/types/ModelObject';
import {
  SupportObject,
  SerializedSupportObject,
  SupportStyle,
} from '@/types/SupportObject';
import * as THREE from 'three';
import { v4 as uuidv4 } from 'uuid';

export type SceneObjectTypes = SceneObject | ModelObject | SupportObject;

/**
 * Types for registry event callbacks
 */
export type SceneRegistryEventType =
  | 'add'
  | 'remove'
  | 'update'
  | 'select'
  | 'deselect'
  | 'groupCreate'
  | 'groupDissolve';

/**
 * Event data structure for registry callbacks
 */
export interface SceneRegistryEvent {
  type: SceneRegistryEventType;
  objectIds: string[];
  objects: SceneObjectTypes[];
}

/**
 * Event listener type for registry events
 */
export type SceneRegistryEventListener = (event: SceneRegistryEvent) => void;

/**
 * Central registry for managing all objects in the 3D scene
 */
export class SceneRegistry {
  // Main storage for all objects
  private objects: Map<string, SceneObjectTypes> = new Map();

  // Index by type for quick filtering
  private objectsByType: Map<ObjectType, Set<string>> = new Map();

  // Currently selected objects
  private selectedObjects: Set<string> = new Set();

  // Build plate bounds
  private buildPlateBounds: THREE.Box3;

  // Event listeners for registry changes
  private eventListeners: Map<
    SceneRegistryEventType,
    Set<SceneRegistryEventListener>
  > = new Map();

  // Undo/redo history
  private history: Array<{
    action: 'add' | 'remove' | 'update';
    objectIds: string[];
    before: SerializedSceneObject[];
    after?: SerializedSceneObject[];
  }> = [];
  private historyIndex: number = -1;
  private maxHistoryLength: number = 100;
  // While true, mutations don't record new history entries. Used so that the
  // add/remove/update calls performed *by* undo()/redo() (and clear()) don't
  // push fresh entries and corrupt the stack.
  private suppressHistory: boolean = false;

  constructor(buildPlateSize: {
    width: number;
    depth: number;
    height: number;
  }) {
    // Initialize the build plate bounds
    this.buildPlateBounds = new THREE.Box3(
      new THREE.Vector3(
        -buildPlateSize.width / 2,
        0,
        -buildPlateSize.depth / 2
      ),
      new THREE.Vector3(
        buildPlateSize.width / 2,
        buildPlateSize.height,
        buildPlateSize.depth / 2
      )
    );

    // Initialize object type index
    Object.values(ObjectType).forEach((type) => {
      this.objectsByType.set(type, new Set<string>());
    });
  }

  /**
   * Add a new object to the registry
   */
  addObject(object: SceneObjectTypes): string {
    // Ensure the object has a unique ID
    if (!object.id) {
      object.id = uuidv4();
    } else if (this.objects.has(object.id)) {
      // Generate a new ID if this one is already used
      object.id = uuidv4();
    }

    // Save a copy of the object state for history
    const objectStateBefore = object.toJSON();

    // Add to main storage
    this.objects.set(object.id, object);

    // Add to type index
    const typeSet = this.objectsByType.get(object.type);
    if (typeSet) {
      typeSet.add(object.id);
    }

    // Add history entry
    this.addHistoryEntry('add', [object.id], [objectStateBefore]);

    // Emit event
    this.emitEvent('add', [object.id], [object]);

    return object.id;
  }

  /**
   * Remove an object from the registry
   */
  removeObject(objectId: string): boolean {
    const object = this.objects.get(objectId);
    if (!object) return false;

    // Save object state for history
    const objectStateBefore = object.toJSON();

    // Remove from selection if selected
    if (this.selectedObjects.has(objectId)) {
      this.deselectObject(objectId);
    }

    // Remove from type index
    const typeSet = this.objectsByType.get(object.type);
    if (typeSet) {
      typeSet.delete(objectId);
    }

    // Remove from main storage
    this.objects.delete(objectId);

    // Add history entry
    this.addHistoryEntry('remove', [objectId], [objectStateBefore]);

    // Emit event
    this.emitEvent('remove', [objectId], [object]);

    return true;
  }

  /**
   * Get an object by ID
   */
  getObject<T extends SceneObjectTypes = SceneObjectTypes>(
    objectId: string
  ): T | null {
    const object = this.objects.get(objectId);
    return object ? (object as T) : null;
  }

  /**
   * Get all objects
   */
  getAllObjects(): SceneObjectTypes[] {
    return Array.from(this.objects.values());
  }

  /**
   * Get objects by type
   */
  getObjectsByType<T extends SceneObjectTypes = SceneObjectTypes>(
    type: ObjectType
  ): T[] {
    const typeSet = this.objectsByType.get(type);
    if (!typeSet) return [];

    return Array.from(typeSet)
      .map((id) => this.objects.get(id))
      .filter(Boolean) as T[];
  }

  /**
   * Update an object's properties
   */
  updateObject(
    objectId: string,
    updateFn: (object: SceneObjectTypes) => void
  ): boolean {
    const object = this.objects.get(objectId);
    if (!object) return false;

    // Save object state before update
    const objectStateBefore = object.toJSON();

    // Apply the update
    updateFn(object);

    // Save object state after update
    const objectStateAfter = object.toJSON();

    // Add history entry
    this.addHistoryEntry(
      'update',
      [objectId],
      [objectStateBefore],
      [objectStateAfter]
    );

    // Emit event
    this.emitEvent('update', [objectId], [object]);

    return true;
  }

  /**
   * Select an object or multiple objects
   */
  selectObject(
    objectId: string | string[],
    addToExisting: boolean = false
  ): void {
    const ids = Array.isArray(objectId) ? objectId : [objectId];

    // Clear existing selection if not adding to it
    if (!addToExisting) {
      this.clearSelection();
    }

    // Add new objects to selection
    const selectedObjects: SceneObjectTypes[] = [];

    ids.forEach((id) => {
      const object = this.objects.get(id);
      if (object) {
        // Mark object as selected
        object.selected = true;
        this.selectedObjects.add(id);
        selectedObjects.push(object);
      }
    });

    // Emit event
    this.emitEvent('select', ids, selectedObjects);
  }

  /**
   * Deselect an object or multiple objects
   */
  deselectObject(objectId: string | string[]): void {
    const ids = Array.isArray(objectId) ? objectId : [objectId];
    const deselectedObjects: SceneObjectTypes[] = [];

    ids.forEach((id) => {
      const object = this.objects.get(id);
      if (object && this.selectedObjects.has(id)) {
        // Mark object as not selected
        object.selected = false;
        this.selectedObjects.delete(id);
        deselectedObjects.push(object);
      }
    });

    if (deselectedObjects.length > 0) {
      // Emit event
      this.emitEvent('deselect', ids, deselectedObjects);
    }
  }

  /**
   * Clear all selections
   */
  clearSelection(): void {
    const selectedIds = Array.from(this.selectedObjects);
    const deselectedObjects: SceneObjectTypes[] = [];

    selectedIds.forEach((id) => {
      const object = this.objects.get(id);
      if (object) {
        object.selected = false;
        deselectedObjects.push(object);
      }
    });

    this.selectedObjects.clear();

    if (deselectedObjects.length > 0) {
      // Emit event
      this.emitEvent('deselect', selectedIds, deselectedObjects);
    }
  }

  /**
   * Get all currently selected objects
   */
  getSelectedObjects(): SceneObjectTypes[] {
    return Array.from(this.selectedObjects)
      .map((id) => this.objects.get(id))
      .filter(Boolean) as SceneObjectTypes[];
  }

  /**
   * Create a group from selected objects
   */
  groupSelected(groupName: string = 'Group'): string | null {
    const selectedObjects = this.getSelectedObjects();
    if (selectedObjects.length < 2) return null;

    // Create a new group object
    const group = new SceneObject({
      name: groupName,
      type: ObjectType.GROUP,
    });

    // Add all selected objects to the group
    selectedObjects.forEach((object) => {
      group.addChild(object);
    });

    // Add the group to the registry
    const groupId = this.addObject(group);

    // Emit event
    this.emitEvent('groupCreate', [groupId], [group]);

    return groupId;
  }

  /**
   * Dissolve a group, making its children direct objects in the scene
   */
  dissolveGroup(groupId: string): boolean {
    const group = this.getObject(groupId);
    if (!group || group.type !== ObjectType.GROUP) return false;

    // Get children before removing the group
    const children = [...group.children];

    // Remove the group
    this.removeObject(groupId);

    // Add all children to the registry
    const childIds: string[] = [];
    children.forEach((child) => {
      child.parent = null;
      const id = this.addObject(child);
      childIds.push(id);
    });

    // Emit event
    this.emitEvent('groupDissolve', childIds, children);

    return true;
  }

  /**
   * Add an event listener
   */
  addEventListener(
    type: SceneRegistryEventType,
    listener: SceneRegistryEventListener
  ): void {
    if (!this.eventListeners.has(type)) {
      this.eventListeners.set(type, new Set());
    }

    const listeners = this.eventListeners.get(type);
    if (listeners) {
      listeners.add(listener);
    }
  }

  /**
   * Remove an event listener
   */
  removeEventListener(
    type: SceneRegistryEventType,
    listener: SceneRegistryEventListener
  ): void {
    const listeners = this.eventListeners.get(type);
    if (listeners) {
      listeners.delete(listener);
    }
  }

  /**
   * Emit an event to registered listeners
   */
  private emitEvent(
    type: SceneRegistryEventType,
    objectIds: string[],
    objects: SceneObjectTypes[]
  ): void {
    const listeners = this.eventListeners.get(type);
    if (!listeners) return;

    const event: SceneRegistryEvent = {
      type,
      objectIds,
      objects,
    };

    listeners.forEach((listener) => {
      try {
        listener(event);
      } catch (err) {
        console.error('Error in scene registry event listener:', err);
      }
    });
  }

  /**
   * Add entry to history for undo/redo
   */
  private addHistoryEntry(
    action: 'add' | 'remove' | 'update',
    objectIds: string[],
    before: SerializedSceneObject[],
    after?: SerializedSceneObject[]
  ): void {
    // Skip while undo/redo/clear are replaying mutations.
    if (this.suppressHistory) return;

    // Remove any future history entries if we're in the middle of the stack
    if (this.historyIndex < this.history.length - 1) {
      this.history = this.history.slice(0, this.historyIndex + 1);
    }

    // Add the entry
    this.history.push({
      action,
      objectIds,
      before,
      after,
    });

    this.historyIndex = this.history.length - 1;

    // Trim history if it exceeds max length
    if (this.history.length > this.maxHistoryLength) {
      this.history.shift();
      this.historyIndex--;
    }
  }

  /**
   * Undo the last operation
   */
  undo(): boolean {
    if (this.historyIndex < 0) return false;

    const entry = this.history[this.historyIndex];
    this.suppressHistory = true;
    try {

    switch (entry.action) {
      case 'add':
        // Remove the added objects
        entry.objectIds.forEach((id) => {
          this.removeObject(id);
        });
        break;

      case 'remove':
        // Re-add the removed objects
        entry.before.forEach((serializedObj) => {
          // Determine object type and recreate
          switch (serializedObj.type) {
            case ObjectType.MODEL:
              this.addObject(
                ModelObject.fromJSON(serializedObj as SerializedModelObject)
              );
              break;

            case ObjectType.SUPPORT:
              this.addObject(
                SupportObject.fromJSON(serializedObj as SerializedSupportObject)
              );
              break;

            default:
              this.addObject(SceneObject.fromJSON(serializedObj));
              break;
          }
        });
        break;

      case 'update':
        // Restore previous state of objects
        entry.objectIds.forEach((id, index) => {
          const object = this.getObject(id);
          const prevState = entry.before[index];

          if (object && prevState) {
            switch (object.type) {
              case ObjectType.MODEL:
                Object.assign(
                  object,
                  ModelObject.fromJSON(prevState as SerializedModelObject)
                );
                break;

              case ObjectType.SUPPORT:
                Object.assign(
                  object,
                  SupportObject.fromJSON(prevState as SerializedSupportObject)
                );
                break;

              default:
                Object.assign(object, SceneObject.fromJSON(prevState));
                break;
            }
            // Re-emit so subscribers (the scene) re-render with the restored
            // transform — Object.assign alone fires no event.
            this.emitEvent('update', [id], [object]);
          }
        });
        break;
    }

    } finally {
      this.suppressHistory = false;
    }
    this.historyIndex--;
    return true;
  }

  /**
   * Redo a previously undone operation
   */
  redo(): boolean {
    if (this.historyIndex >= this.history.length - 1) return false;

    this.historyIndex++;
    const entry = this.history[this.historyIndex];
    this.suppressHistory = true;
    try {

    switch (entry.action) {
      case 'add':
        // Re-add the objects
        entry.before.forEach((serializedObj) => {
          // Determine object type and recreate
          switch (serializedObj.type) {
            case ObjectType.MODEL:
              this.addObject(
                ModelObject.fromJSON(serializedObj as SerializedModelObject)
              );
              break;

            case ObjectType.SUPPORT:
              this.addObject(
                SupportObject.fromJSON(serializedObj as SerializedSupportObject)
              );
              break;

            default:
              this.addObject(SceneObject.fromJSON(serializedObj));
              break;
          }
        });
        break;

      case 'remove':
        // Remove the objects again
        entry.objectIds.forEach((id) => {
          this.removeObject(id);
        });
        break;

      case 'update':
        // Apply the updated state
        if (entry.after) {
          entry.objectIds.forEach((id, index) => {
            const object = this.getObject(id);
            const newState = entry.after?.[index];

            if (object && newState) {
              switch (object.type) {
                case ObjectType.MODEL:
                  Object.assign(
                    object,
                    ModelObject.fromJSON(newState as SerializedModelObject)
                  );
                  break;

                case ObjectType.SUPPORT:
                  Object.assign(
                    object,
                    SupportObject.fromJSON(newState as SerializedSupportObject)
                  );
                  break;

                default:
                  Object.assign(object, SceneObject.fromJSON(newState));
                  break;
              }
              this.emitEvent('update', [id], [object]);
            }
          });
        }
        break;
    }

    } finally {
      this.suppressHistory = false;
    }
    return true;
  }

  /** Whether there is an operation to undo / redo (for UI button state). */
  canUndo(): boolean {
    return this.historyIndex >= 0;
  }
  canRedo(): boolean {
    return this.historyIndex < this.history.length - 1;
  }

  /** Remove every object and reset the undo history (used on project load). */
  clear(): void {
    this.suppressHistory = true;
    Array.from(this.objects.keys()).forEach((id) => this.removeObject(id));
    this.suppressHistory = false;
    this.history = [];
    this.historyIndex = -1;
  }

  /**
   * Check if an object is within the build plate bounds
   */
  isWithinBuildPlate(objectId: string): boolean {
    const object = this.getObject(objectId);
    return object ? object.isWithinBounds(this.buildPlateBounds) : false;
  }

  /**
   * Check for collisions between objects
   */
  checkCollisions(objectId: string): string[] {
    const object = this.getObject(objectId);
    if (!object) return [];

    const collisions: string[] = [];

    this.objects.forEach((other, otherId) => {
      if (otherId !== objectId && object.intersects(other)) {
        collisions.push(otherId);
      }
    });

    return collisions;
  }

  /**
   * Duplicate selected objects
   */
  duplicateSelected(offsetX: number = 10, offsetZ: number = 10): string[] {
    const selectedObjects = this.getSelectedObjects();
    const newIds: string[] = [];

    selectedObjects.forEach((object) => {
      // Clone the object
      const clone = object.clone(true);

      // Apply offset to avoid direct overlap
      clone.setPosition(
        object.position.x + offsetX,
        object.position.y,
        object.position.z + offsetZ
      );

      // Add to registry
      const newId = this.addObject(clone);
      newIds.push(newId);
    });

    return newIds;
  }

  /**
   * Create a support object
   */
  createSupport(contactPoint: THREE.Vector3, basePoint: THREE.Vector3): string {
    const support = new SupportObject({
      contactPoint,
      basePoint,
      style: SupportStyle.CONICAL,
    });

    return this.addObject(support);
  }

  /**
   * Ensure all objects stay on the build plate
   */
  enforceBuildPlateConstraints(): string[] {
    const adjustedObjects: string[] = [];

    this.objects.forEach((object, id) => {
      // Check if object goes below build plate
      if (object.boundingBox.min.y < 0) {
        this.updateObject(id, (obj) => {
          // Move object up so it sits on the build plate
          const yOffset = -object.boundingBox.min.y;

          obj.setPosition(
            obj.position.x,
            obj.position.y + yOffset,
            obj.position.z
          );
        });

        adjustedObjects.push(id);
      }
    });

    return adjustedObjects;
  }

  /**
   * Arrange objects on the build plate to minimize footprint
   */
  autoArrangeObjects(): void {
    // Get all top-level objects (not children)
    const topLevelObjects = this.getAllObjects().filter((obj) => !obj.parent);

    if (topLevelObjects.length <= 1) return;

    // Simple column arrangement (more sophisticated packing would be better)
    const spacing = 5; // 5mm spacing between objects
    let currentX = -this.buildPlateBounds.max.x / 2 + 20;
    let currentZ = -this.buildPlateBounds.max.z / 2 + 20;
    let rowMaxWidth = 0;

    topLevelObjects.forEach((object) => {
      // Get object dimensions
      const size = new THREE.Vector3();
      object.boundingBox.getSize(size);

      // Check if we need to start a new row
      if (currentX + size.x > this.buildPlateBounds.max.x / 2 - 20) {
        currentX = -this.buildPlateBounds.max.x / 2 + 20;
        currentZ += rowMaxWidth + spacing;
        rowMaxWidth = 0;
      }

      // Update object position
      this.updateObject(object.id, (obj) => {
        obj.setPosition(
          currentX + size.x / 2,
          obj.position.y,
          currentZ + size.z / 2
        );
      });

      // Update position for next object
      currentX += size.x + spacing;
      rowMaxWidth = Math.max(rowMaxWidth, size.z);
    });
  }

  /**
   * Calculate total print volume and statistics
   */
  calculatePrintStatistics(): {
    totalVolume: number;
    objectCount: number;
    supportCount: number;
    modelCount: number;
    estimatedTime?: number;
  } {
    let totalVolume = 0;
    let objectCount = 0;
    let supportCount = 0;
    let modelCount = 0;

    this.objects.forEach((object) => {
      objectCount++;

      if (object.type === ObjectType.MODEL) {
        modelCount++;
      } else if (object.type === ObjectType.SUPPORT) {
        supportCount++;
      }

      totalVolume += object.calculateVolume();
    });

    return {
      totalVolume,
      objectCount,
      supportCount,
      modelCount,
      // A more accurate time estimate would depend on layer height, infill, etc.
      estimatedTime: totalVolume > 0 ? totalVolume * 0.1 : undefined,
    };
  }

  /**
   * Export registry to serialized state
   */
  toJSON(): {
    objects: SerializedSceneObject[];
    buildPlate: {
      min: [number, number, number];
      max: [number, number, number];
    };
  } {
    const objects = this.getAllObjects().map((obj) => obj.toJSON());

    return {
      objects,
      buildPlate: {
        min: [
          this.buildPlateBounds.min.x,
          this.buildPlateBounds.min.y,
          this.buildPlateBounds.min.z,
        ],
        max: [
          this.buildPlateBounds.max.x,
          this.buildPlateBounds.max.y,
          this.buildPlateBounds.max.z,
        ],
      },
    };
  }

  /**
   * Import registry from serialized state
   */
  fromJSON(data: {
    objects: SerializedSceneObject[];
    buildPlate?: {
      min: [number, number, number];
      max: [number, number, number];
    };
  }): void {
    // Clear existing objects
    this.objects.clear();
    this.objectsByType.forEach((set) => set.clear());
    this.selectedObjects.clear();

    // Update build plate if specified
    if (data.buildPlate) {
      this.buildPlateBounds = new THREE.Box3(
        new THREE.Vector3(...data.buildPlate.min),
        new THREE.Vector3(...data.buildPlate.max)
      );
    }

    // Create objects from serialized data
    data.objects.forEach((objData) => {
      switch (objData.type) {
        case ObjectType.MODEL:
          this.addObject(
            ModelObject.fromJSON(objData as SerializedModelObject)
          );
          break;

        case ObjectType.SUPPORT:
          this.addObject(
            SupportObject.fromJSON(objData as SerializedSupportObject)
          );
          break;

        default:
          this.addObject(SceneObject.fromJSON(objData));
          break;
      }
    });
  }
}
