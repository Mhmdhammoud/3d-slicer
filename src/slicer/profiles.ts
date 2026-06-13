import { ResinPrinterProfile, ResinSettings } from './types';

/**
 * Seed printer profiles. Values are real published specs for common machines.
 * Pixel pitch is the source of truth for mm/px; bed size is derived but stored
 * for build-volume checks.
 */
export const printerProfiles: ResinPrinterProfile[] = [
  {
    id: 'phrozen-sonic-mini-8k-s',
    name: 'Phrozen Sonic Mini 8K S',
    resolutionX: 7680,
    resolutionY: 4320,
    bedWidthMM: 165.888, // 7680 * 21.6µm
    bedDepthMM: 93.312, // 4320 * 21.6µm
    bedHeightMM: 170,
    pixelPitchXUM: 21.6,
    pixelPitchYUM: 21.6,
    mirrorX: true,
  },
  {
    id: 'elegoo-mars-4-ultra',
    name: 'Elegoo Mars 4 Ultra (9K)',
    resolutionX: 8520,
    resolutionY: 4320,
    bedWidthMM: 153.36, // 8520 * 18µm
    bedDepthMM: 77.76, // 4320 * 18µm
    bedHeightMM: 165,
    pixelPitchXUM: 18,
    pixelPitchYUM: 18,
    mirrorX: true,
  },
  {
    id: 'anycubic-photon-mono-m5s',
    name: 'Anycubic Photon Mono M5s (12K)',
    resolutionX: 11520,
    resolutionY: 5120,
    bedWidthMM: 218.88, // 11520 * 19µm
    bedDepthMM: 122.88, // 5120 * 24µm
    bedHeightMM: 200,
    pixelPitchXUM: 19,
    pixelPitchYUM: 24,
    mirrorX: true,
  },
  {
    id: 'generic-4k',
    name: 'Generic 4K (50µm)',
    resolutionX: 3840,
    resolutionY: 2400,
    bedWidthMM: 192,
    bedDepthMM: 120,
    bedHeightMM: 200,
    pixelPitchXUM: 50,
    pixelPitchYUM: 50,
  },
];

export const defaultProfileId = 'phrozen-sonic-mini-8k-s';

export function getProfile(id: string): ResinPrinterProfile {
  return (
    printerProfiles.find((p) => p.id === id) ??
    printerProfiles.find((p) => p.id === defaultProfileId)!
  );
}

export const defaultResinSettings: ResinSettings = {
  layerHeightMM: 0.05,
  exposureTimeS: 2.5,
  bottomLayers: 6,
  bottomExposureTimeS: 30,
  lightOffDelayS: 0.5,
  liftDistanceMM: 6,
  liftSpeedMMM: 60,
  retractSpeedMMM: 150,
  resinDensity: 1.1,
  hollowEnabled: false,
  wallThicknessMM: 2,
  drainHolesEnabled: false,
  drainHoleDiameterMM: 2,
  drainHoleCount: 1,
};

/** mm represented by a single pixel along each axis. */
export function mmPerPixel(profile: ResinPrinterProfile): {
  x: number;
  y: number;
} {
  return {
    x: profile.pixelPitchXUM / 1000,
    y: profile.pixelPitchYUM / 1000,
  };
}
