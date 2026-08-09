import type { CarryItem, KitchenActionResult, RoundStats } from "../core/kitchen/types";

export type SceneEvents = {
  notice: { message: string; tone?: "error" | "info" | "success" };
  sessionChanged: void;
  delivered: NonNullable<KitchenActionResult["delivered"]>;
  customerLeft: string;
  inspectToggle: void;
  roundFinished: RoundStats;
  tutorialStep: { step: string; hint: string; active: boolean };
  productAnalysis: void;
  orderAnalysis: void;
};

export type InteractTarget =
  | { kind: "customer"; id: string }
  | { kind: "input" }
  | { kind: "produce" }
  | { kind: "output" }
  | { kind: "slot"; index: number }
  | { kind: "shelf"; moduleId: string }
  | { kind: "quick-shelf"; moduleId: string }
  | { kind: "floor"; id: string }
  | { kind: "analyzer" }
  | { kind: "order-analyzer" };

export interface StationZone {
  target: InteractTarget;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
}

export const SPEED = 220;
export const DASH_SPEED = 780;
export const DASH_DURATION = 0.12;
export const DASH_COOLDOWN = 0.55;
export const INTERACT_RANGE = 70;
export const CUE_RANGE = 160;
export const MAP_W = 960;
export const MAP_H = 580;
/** Production line sits on the former bottom-shelf row. */
export const LINE_Y = 475;
/** Left vertical module shelf column. */
export const SHELF_X = 72;
export const PLAYER_SCALE = 3;
export const PLAYER_FRAME = 32;
export const ART = "/assets/art";

export const MODULE_SPRITE: Record<string, string> = {
  "image-maker": "module-image-maker",
  "style-processor": "module-style-processor",
  "ban-list": "module-ban-list",
  "composition-planner": "module-composition-planner",
  sharpener: "module-sharpener",
  "quality-checker": "module-quality-checker",
};

export const CUSTOMER_KINDS = ["rabbit", "dog", "hamster", "duck"] as const;

export function carrySpriteKey(carry: CarryItem): string {
  if (carry.kind === "order") return "item-order";
  if (carry.kind === "product") return "item-product";
  if (carry.kind === "moduleChip") return MODULE_SPRITE[carry.moduleId] ?? "module-locked";
  return "item-order";
}
