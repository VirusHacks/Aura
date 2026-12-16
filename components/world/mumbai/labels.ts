/**
 * Screen positions of 3D-anchored labels, computed in the render loop and
 * applied to plain DOM elements (components/mumbai/MumbaiLabels.tsx) without
 * React re-renders.
 */
export type LabelKind = "zone" | "landmark" | "station" | "region";

export interface LabelAnchor {
  id: string;
  kind: LabelKind;
  x: number;
  y: number;
  z: number;
  /** Higher wins when labels overlap. */
  priority: number;
  /** Camera distances between which the label may show. */
  minDist: number;
  maxDist: number;
}

export interface LabelScreen {
  x: number;
  y: number;
  visible: boolean;
}

export const labelBus = {
  anchors: new Map<string, LabelAnchor>(),
  screen: new Map<string, LabelScreen>(),
  frame: 0,
};

export function setAnchors(kind: LabelKind, anchors: LabelAnchor[]) {
  for (const [id, a] of labelBus.anchors) if (a.kind === kind) labelBus.anchors.delete(id);
  for (const a of anchors) labelBus.anchors.set(`${kind}:${a.id}`, a);
}
