import type { ProjectEditor } from '../../hooks/useProjectEditor';
import type {
  DesignPiece,
  EffectiveDesign,
  MaterialSpec,
  Project,
} from '../../core/types';

export interface PanelBaseProps {
  project: Project;
  editor: ProjectEditor;
  design: EffectiveDesign;
  selectedPiece: DesignPiece | null;
  allSelected: boolean;
  activeMaterial: MaterialSpec;
  setActiveMaterial: (material: MaterialSpec) => void;
  onFillSelected: () => void;
}
