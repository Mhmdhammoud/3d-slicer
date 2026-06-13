import { useEffect } from 'react';
import { useSceneStore } from '@/lib/store';

/**
 * Hook to handle keyboard controls for model manipulation
 */
export function useKeyboardControls() {
  const {
    selectedModelId,
    transformMode,
    moveSelectedObject,
    rotateSelectedObject,
    scaleSelectedObject,
    duplicateSelectedObject,
    deleteSelectedObject,
  } = useSceneStore();

  // Constants for movement amounts
  const MOVE_AMOUNT = 10; // Larger amount for better visibility
  const ROTATE_AMOUNT = Math.PI / 12; // 15 degrees
  const SCALE_AMOUNT = 0.2;

  useEffect(() => {
    // Only activate keyboard controls when an object is selected
    if (!selectedModelId) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't process keys when typing in an input field
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }

      // Prevent default behavior for these keys
      if (
        [
          'ArrowUp',
          'ArrowDown',
          'ArrowLeft',
          'ArrowRight',
          '.',
          ',',
          '+',
          '-',
          'Delete',
        ].includes(e.key)
      ) {
        e.preventDefault();
      }

      console.log(`Keyboard event: ${e.key}, transform mode: ${transformMode}`);

      // Handle arrow keys for movement
      switch (e.key) {
        // Movement keys
        case 'ArrowLeft':
          if (transformMode === 'translate')
            moveSelectedObject('left', MOVE_AMOUNT);
          else if (transformMode === 'rotate')
            rotateSelectedObject('y', -ROTATE_AMOUNT);
          else if (transformMode === 'scale')
            scaleSelectedObject('x', -SCALE_AMOUNT);
          break;
        case 'ArrowRight':
          if (transformMode === 'translate')
            moveSelectedObject('right', MOVE_AMOUNT);
          else if (transformMode === 'rotate')
            rotateSelectedObject('y', ROTATE_AMOUNT);
          else if (transformMode === 'scale')
            scaleSelectedObject('x', SCALE_AMOUNT);
          break;
        case 'ArrowUp':
          if (transformMode === 'translate')
            moveSelectedObject('up', MOVE_AMOUNT);
          else if (transformMode === 'rotate')
            rotateSelectedObject('x', -ROTATE_AMOUNT);
          else if (transformMode === 'scale')
            scaleSelectedObject('y', SCALE_AMOUNT);
          break;
        case 'ArrowDown':
          if (transformMode === 'translate')
            moveSelectedObject('down', MOVE_AMOUNT);
          else if (transformMode === 'rotate')
            rotateSelectedObject('x', ROTATE_AMOUNT);
          else if (transformMode === 'scale')
            scaleSelectedObject('y', -SCALE_AMOUNT);
          break;
        case ',': // Z-axis negative
          if (transformMode === 'translate')
            moveSelectedObject('forward', MOVE_AMOUNT);
          else if (transformMode === 'rotate')
            rotateSelectedObject('z', -ROTATE_AMOUNT);
          else if (transformMode === 'scale')
            scaleSelectedObject('z', -SCALE_AMOUNT);
          break;
        case '.': // Z-axis positive
          if (transformMode === 'translate')
            moveSelectedObject('backward', MOVE_AMOUNT);
          else if (transformMode === 'rotate')
            rotateSelectedObject('z', ROTATE_AMOUNT);
          else if (transformMode === 'scale')
            scaleSelectedObject('z', SCALE_AMOUNT);
          break;

        // Uniform scaling
        case '=':
        case '+':
          if (transformMode === 'scale')
            scaleSelectedObject('uniform', SCALE_AMOUNT);
          break;
        case '-':
          if (transformMode === 'scale')
            scaleSelectedObject('uniform', -SCALE_AMOUNT);
          break;

        // Object manipulation
        case 'Delete':
        case 'Backspace':
          deleteSelectedObject();
          break;
        case 'd':
          if (e.ctrlKey) {
            e.preventDefault();
            duplicateSelectedObject();
          }
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    selectedModelId,
    transformMode,
    moveSelectedObject,
    rotateSelectedObject,
    scaleSelectedObject,
    duplicateSelectedObject,
    deleteSelectedObject,
  ]);
}
