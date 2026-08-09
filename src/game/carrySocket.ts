/** Discrete facing used for held-item attachment sockets. */
export type FacingDir = "left" | "right" | "up" | "down";

export interface CarrySocket {
  x: number;
  y: number;
  /** When true, draw the held item behind the player sprite. */
  behind: boolean;
}

/** Hand-side bias while facing up/down (sprites only flip left/right). */
export type HandSide = "left" | "right";

/**
 * Snap continuous move/facing vector to one cardinal direction.
 * Equal |x|/|y| (diagonal) prefers horizontal so it matches flipX.
 */
export function resolveFacingDir(
  facingX: number,
  facingY: number,
  fallback: FacingDir = "down",
): FacingDir {
  const ax = Math.abs(facingX);
  const ay = Math.abs(facingY);
  if (ax < 1e-6 && ay < 1e-6) return fallback;
  if (ax >= ay) return facingX > 0 ? "right" : "left";
  return facingY > 0 ? "down" : "up";
}

/** Unit vector for drop / dash fallback from a discrete facing. */
export function facingUnit(dir: FacingDir): { x: number; y: number } {
  switch (dir) {
    case "left": return { x: -1, y: 0 };
    case "right": return { x: 1, y: 0 };
    case "up": return { x: 0, y: -1 };
    case "down": return { x: 0, y: 1 };
  }
}

const SIDE_SOCKET: Record<"left" | "right", CarrySocket> = {
  right: { x: 18, y: -4, behind: false },
  left: { x: -18, y: -4, behind: false },
};

/**
 * Attachment socket for the carried item relative to the player container origin.
 * Up/down keep a slight hand-side offset so the item sits near the visible paw.
 */
export function carrySocketFor(dir: FacingDir, hand: HandSide): CarrySocket {
  if (dir === "left" || dir === "right") return SIDE_SOCKET[dir];
  const handX = hand === "right" ? 10 : -10;
  if (dir === "up") return { x: handX, y: -14, behind: true };
  return { x: handX, y: 8, behind: false };
}
