export interface Model3D {
  id: string;
  name: string;
  url: string;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  supports?: ManualSupport[];
}

export interface PrintSettings {
  layerHeight: number;
  infillDensity: number;
  supportDensity: number;
  supportDiameter: number; // Support pillar diameter in mm
  supportTipDiameter: number; // Support contact point diameter in mm
  supportContactDepth: number; // How deep the tip penetrates the model in mm
  overhangAngle: number; // Angle threshold for requiring supports (degrees)
  printSpeed: number;
  temperature: number;
  bedWidth: number;
  bedDepth: number;
  infillPattern?: 'grid' | 'triangular' | 'honeycomb' | 'concentric';
  supportStyle?: SupportStyle;
}

export type SupportStyle = 'standard' | 'conical' | 'tree' | 'skate';

export interface ManualSupport {
  id: string;
  contactPoint: [number, number, number]; // Point where support contacts the model
  basePoint: [number, number, number]; // Point where support contacts the build plate
  diameter: number;
  tipDiameter: number;
  style: SupportStyle;
}

export interface SlicerState {
  models: Model3D[];
  selectedModelId: string | null;
  printSettings: PrintSettings;
  showSupports: boolean;
}
