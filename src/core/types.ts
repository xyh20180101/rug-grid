export type Rotation = 0 | 90 | 180 | 270;
export type QuarterTurn = 0 | 1 | 2 | 3;

export type TextureId =
  | 'solid'
  | 'shortPile'
  | 'longPile'
  | 'fineStripe'
  | 'thickStripe'
  | 'weave'
  | 'grain'
  | 'heather';

export type ColorFamily =
  | 'earth'
  | 'botanical'
  | 'morandi'
  | 'coast'
  | 'grey'
  | 'spice'
  | 'custom';

export interface ColorDef {
  id: string;
  name: string;
  hex: string;
  family: ColorFamily;
}

export interface MaterialSpec {
  colorId: string;
  textureId: TextureId;
  texRotation: Rotation;
}

export type CutPatternId = 'full' | 'diag' | 'hsplit' | 'vsplit' | 'quarters' | 'arc';
export type SourcePattern = CutPatternId | 'fragment';

export interface RegionState {
  material: MaterialSpec | null;
}

export interface CellLayout {
  pattern: CutPatternId;
  rotation: QuarterTurn;
  regions: RegionState[];
}

export interface Keepout {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Room {
  widthCm: number;
  heightCm: number;
  tileSizeCm: number;
  offsetX: number;
  offsetY: number;
  keepouts: Keepout[];
}

export type FloorTextureId =
  | 'solid'
  | 'woodPlank'
  | 'herringbone'
  | 'tile'
  | 'terrazzo'
  | 'concrete';

export interface FloorSettings {
  colorId: string;
  textureId: FloorTextureId;
  scalePercent: number;
}

export interface Project {
  schemaVersion: 1;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  room: Room;
  cells: Record<string, CellLayout>;
  customColors: ColorDef[];
  /** Loss reserve ratio (0..0.5), applied to recommended purchase quantities. */
  lossRate: number;
  /** Floor finish shown in the 3D room, including empty cells and keep-out cut-outs. */
  floor: FloorSettings;
}

export interface Point {
  x: number;
  y: number;
}

export interface GridBounds {
  minCol: number;
  maxCol: number;
  minRow: number;
  maxRow: number;
  cols: number;
  rows: number;
}

export interface DesignPiece {
  id: string;
  cellKey: string;
  col: number;
  row: number;
  stateRegion: number;
  source: SourcePattern;
  patternRotation: QuarterTurn;
  shape: import('./geometry').GeoShape;
  area: number;
  material: MaterialSpec | null;
  kind: 'full' | 'cut' | 'fragment';
}

export interface EffectiveDesign {
  pieces: DesignPiece[];
  byCell: Record<string, DesignPiece[]>;
  grid: GridBounds;
  fullCells: number;
  fragmentPieces: number;
  cutCells: number;
  coveredAreaCm2: number;
  tileAreaCm2: number;
}

export type PackingShapeKind = 'triangle' | 'sector' | 'complement';

export interface Placement {
  itemId: string;
  label: string;
  /** Quarter-turn applied to the installed piece for cutting. */
  rotation: QuarterTurn;
  /** Normalised geometry, already rotated, inside its own bounding box. */
  shape: import('./geometry').GeoShape;
  x: number;
  y: number;
  width: number;
  height: number;
  area: number;
  shapeKind: 'rect' | PackingShapeKind;
}

export interface PackingBin {
  id: string;
  index: number;
  kind: 'cut';
  grainRotation: QuarterTurn;
  hasDirectional: boolean;
  placements: Placement[];
  usedArea: number;
  wasteArea: number;
}

export interface PurchaseGroup {
  key: string;
  /** Representative material (first direction seen); see textureRotations for every axis used. */
  material: MaterialSpec;
  textureRotations: Rotation[];
  fullCount: number;
  cutCount: number;
  usedTiles: number;
  noReuseTiles: number;
  reuseTiles: number;
  wasteTiles: number;
  cutBins: PackingBin[];
}

export interface PurchaseReport {
  groups: PurchaseGroup[];
  totals: {
    fullCount: number;
    cutCount: number;
    usedTiles: number;
    noReuseTiles: number;
    reuseTiles: number;
    wasteTiles: number;
  };
  tileAreaCm2: number;
}

export type CanvasTool = 'select' | 'brush' | 'fill' | 'replace' | 'eyedropper' | 'eraser' | 'pan';
export type WorkspaceView = '2d' | '3d' | 'purchase';
export type PanelId = 'material' | 'cut' | 'templates' | 'room';
