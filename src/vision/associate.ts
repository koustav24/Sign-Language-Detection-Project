import type { Point, Prediction, Side, TrackedHand } from './types.ts'
import { visible } from './normalize.ts'

export interface HandCandidate {
  points: Point[]
  side: Side
  confidence: number
  predictions: Prediction[]
}

/** Hand landmarks have no visibility output. The SDK supplies protobuf's default zero. */
export function handPoints(points: Point[]): Point[] {
  return points.map(({ x, y, z }) => ({ x, y, z }))
}

/** A close-up hand can trigger a spurious, palm-sized torso in the pose detector. */
export function usablePose(pose: Point[], hands: HandCandidate[]) {
  const upperBody = [pose[0], pose[11], pose[12], pose[23], pose[24]].filter(visible)
  if (upperBody.length < 3) return pose
  const occluded = hands.some(hand => {
    const xs = hand.points.map(p => p.x), ys = hand.points.map(p => p.y)
    const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys)
    return upperBody.every(p => p.x >= left && p.x <= right && p.y >= top && p.y <= bottom)
  })
  return occluded ? [] : pose
}

/** Solve the two-slot assignment jointly, including duplicate handedness labels. */
export function associateHands(input: HandCandidate[], pose: Point[], previous: TrackedHand[], aspect = 1): TrackedHand[] {
  const candidates = input.filter(h => h.points.length === 21 && h.points.every(visible)).slice(0, 2)
  if (!candidates.length) return []
  function cost(hand: HandCandidate, side: Side) {
    const wrist = hand.points[0]
    const distance = (p: Point) => Math.hypot(p.x - wrist.x, (p.y - wrist.y) * aspect)
    const poseWrist = pose[side === 'Left' ? 15 : 16]
    const lastHand = previous.find(h => h.side === side)
    const handednessCost = side === hand.side ? 0 : Math.max(0, 2 * hand.confidence - 1) * 0.22
    return handednessCost + (visible(poseWrist) ? 2 * distance(poseWrist) : 0)
      + (lastHand ? Math.min(distance(lastHand.points[0]), 0.22) : 0.12)
  }
  const assignments: Side[][] = candidates.length === 1 ? [['Left'], ['Right']] : [['Left', 'Right'], ['Right', 'Left']]
  const total = (sides: Side[]) => sides.reduce((sum, side, i) => sum + cost(candidates[i], side), 0)
  const sides = total(assignments[0]) <= total(assignments[1]) ? assignments[0] : assignments[1]
  return candidates.map((h, i) => ({ side: sides[i], points: h.points, predictions: h.predictions }))
}
