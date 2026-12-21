/*
 * Which pin a press or a wire's end takes when the pointer is near pins but on
 * none of them. Pins 0.1 in apart are only about 8 px apart at the zoom an example
 * opens with, so the nearest pin within a short reach is taken; between two
 * neighbours the nearer one wins, so the pin the pointer is closest to is always
 * the one connected. Pure module (no DOM), tested in Node.
 */

/** How far from a pin's centre (CSS px on screen) the pointer still takes it. */
export const PIN_REACH_PX = 10;

/**
 * Index of the point nearest to `target` within `reach` (same units), or -1.
 * On a tie the earlier point wins, so the answer never depends on rounding.
 */
export function nearestPoint(points, target, reach) {
  let best = -1;
  let bestDistance = reach;
  points.forEach((point, index) => {
    const distance = Math.hypot(point.x - target.x, point.y - target.y);
    if (distance < bestDistance || (distance === bestDistance && best < 0 && distance <= reach)) {
      best = index;
      bestDistance = distance;
    }
  });
  return best;
}
