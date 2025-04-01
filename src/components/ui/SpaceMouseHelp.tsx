'use client';

import { useState } from 'react';

interface SpaceMouseHelpProps {
  isConnected: boolean;
  deviceName: string | null;
}

export default function SpaceMouseHelp({
  isConnected,
  deviceName,
}: SpaceMouseHelpProps) {
  const [isOpen, setIsOpen] = useState(false);

  if (!isConnected) return null;

  return (
    <div className="absolute bottom-4 right-4 z-10">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center bg-blue-600 text-white px-3 py-2 rounded-lg text-sm hover:bg-blue-700 transition-colors"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          className="h-5 w-5 mr-2"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
        3D Mouse Help
      </button>

      {isOpen && (
        <div className="absolute bottom-12 right-0 bg-gray-800 text-white p-4 rounded-lg shadow-lg max-w-md">
          <div className="flex justify-between items-center mb-2">
            <h3 className="text-lg font-bold">
              {deviceName || '3DConnexion'} Controls
            </h3>
            <button
              onClick={() => setIsOpen(false)}
              className="text-gray-400 hover:text-white"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-5 w-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </button>
          </div>

          <div className="space-y-3 text-sm">
            <p>
              Your 3D mouse is connected and ready to use. Here&apos;s how to
              navigate:
            </p>

            <div className="grid grid-cols-2 gap-2">
              <div className="bg-gray-700 p-2 rounded">
                <h4 className="font-medium">Push/Pull</h4>
                <p className="text-gray-300">Move along Z-axis</p>
              </div>
              <div className="bg-gray-700 p-2 rounded">
                <h4 className="font-medium">Left/Right</h4>
                <p className="text-gray-300">Move along X-axis</p>
              </div>
              <div className="bg-gray-700 p-2 rounded">
                <h4 className="font-medium">Up/Down</h4>
                <p className="text-gray-300">Move along Y-axis</p>
              </div>
              <div className="bg-gray-700 p-2 rounded">
                <h4 className="font-medium">Tilt</h4>
                <p className="text-gray-300">Rotate around X-axis</p>
              </div>
              <div className="bg-gray-700 p-2 rounded">
                <h4 className="font-medium">Spin</h4>
                <p className="text-gray-300">Rotate around Y-axis</p>
              </div>
              <div className="bg-gray-700 p-2 rounded">
                <h4 className="font-medium">Roll</h4>
                <p className="text-gray-300">Rotate around Z-axis</p>
              </div>
            </div>

            <p>
              <strong>Tip:</strong> Move gently for precise control. Use
              standard mouse for selecting objects.
            </p>

            <div className="mt-2 text-xs text-gray-400">
              <p>
                Button functions vary depending on your 3DConnexion device
                model.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
