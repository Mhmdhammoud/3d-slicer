export interface Model3D {
  id: string;
  name: string;
  url: string;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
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
}

export interface SlicerState {
  models: Model3D[];
  selectedModelId: string | null;
  printSettings: PrintSettings;
  showSupports: boolean;
}
