import { useEffect, useRef, useState } from 'react';
import { useToast } from '../components/Toast';
import { applyRegionEdits, type RegionEdit } from '../core/design';
import { materialShortLabel } from '../core/materials';
import type { DesignPiece, EffectiveDesign, MaterialSpec } from '../core/types';
import type { ProjectEditor } from './useProjectEditor';

type Clipboard =
  | { kind: 'single'; material: MaterialSpec }
  | { kind: 'all'; edits: RegionEdit[] };

function regionEdit(piece: DesignPiece, material: MaterialSpec | null): RegionEdit {
  return { cellKey: piece.cellKey, region: piece.stateRegion, material };
}

export function useCanvasSelection(
  editor: ProjectEditor,
  design: EffectiveDesign,
  activeMaterial: MaterialSpec,
  setActiveMaterial: (material: MaterialSpec) => void,
  enabled: boolean,
) {
  const toast = useToast();
  const [selectedId, select] = useState<string | null>(null);
  const allSelected = selectedId === 'all';
  const selectedPiece = selectedId && !allSelected
    ? design.pieces.find((piece) => piece.id === selectedId) ?? null
    : null;
  const clipboard = useRef<Clipboard | null>(null);

  useEffect(() => {
    if (selectedId && !selectedPiece && !(allSelected && design.pieces.length)) select(null);
  }, [selectedId, selectedPiece, allSelected, design.pieces.length]);

  const selection = allSelected ? design.pieces : selectedPiece ? [selectedPiece] : [];
  const apply = (edits: RegionEdit[]) => editor.update((p) => applyRegionEdits(p, edits));
  const fill = (material: MaterialSpec | null) => apply(selection.map((piece) => regionEdit(piece, material)));

  const fillSelected = () => {
    if (!selection.length) {
      toast.notify('请先点选一个画布区域。');
    } else if (fill(activeMaterial)) {
      toast.notify(`已填入 ${materialShortLabel(editor.project, activeMaterial)}。`, 'success');
    }
  };

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey || editor.isStroking) return;
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable], [role="dialog"]')) return;
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (mod ? !['a', 'c', 'x', 'v'].includes(key) : !['delete', 'escape'].includes(key)) return;
      if (key === 'escape' && !selectedId) return;
      event.preventDefault();
      if (event.repeat) return;

      if (key === 'escape') {
        select(null);
        toast.notify('已取消选择。');
      } else if (key === 'a') {
        if (!design.pieces.length) return toast.notify('当前没有可选区域。');
        select('all');
        toast.notify(`已全选 ${design.pieces.length} 个区域。按 Esc 取消选择。`);
      } else if (!selection.length) {
        toast.notify('请先点选区域，或按 Ctrl+A 全选。');
      } else if (key === 'v') {
        const copied = clipboard.current;
        if (!copied) return toast.notify('请先复制或剪切材质。');
        if (copied.kind === 'all') {
          // Only restore a whole canvas onto the same set of editable regions.
          if (!allSelected) return toast.notify('已复制全图材质，请先全选再粘贴。');
          if (copied.edits.length !== selection.length || copied.edits.some((edit, i) =>
            edit.cellKey !== selection[i].cellKey || edit.region !== selection[i].stateRegion
          )) return toast.notify('画布分区已变化，无法粘贴全图材质。');
          apply(copied.edits);
        } else {
          fill(copied.material);
        }
        toast.notify('已粘贴材质。', 'success');
      } else if (!selection.some((piece) => piece.material)) {
        toast.notify('所选区域没有材质。');
      } else if (key === 'delete') {
        fill(null);
        toast.notify('已删除所选材质，可撤销恢复。', 'success');
      } else {
        let label = '全图材质';
        if (selectedPiece?.material) {
          const material = selectedPiece.material;
          clipboard.current = { kind: 'single', material };
          setActiveMaterial(material);
          label = materialShortLabel(editor.project, material);
        } else {
          clipboard.current = { kind: 'all', edits: selection.map((piece) => regionEdit(piece, piece.material)) };
        }
        if (key === 'x') fill(null);
        toast.notify(`已${key === 'x' ? '剪切' : '复制'} ${label}。`, 'success');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return { select, selectedPiece, allSelected, fillSelected };
}
