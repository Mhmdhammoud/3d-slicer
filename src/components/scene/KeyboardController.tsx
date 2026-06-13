'use client';

import { useKeyboardControls } from '@/hooks/useKeyboardControls';
import { useSceneStore } from '@/lib/store';

/**
 * KeyboardController component that adds keyboard control functionality
 * but doesn't render any visible elements
 */
export default function KeyboardController() {
  // Get current selected model from store
  const { selectedModelId } = useSceneStore();

  // Use the keyboard controls hook
  useKeyboardControls();

  // Log the current selection state for debugging
  if (selectedModelId) {
    console.log(`KeyboardController active for model: ${selectedModelId}`);
  }

  // This component doesn't render anything visible
  return null;
}
