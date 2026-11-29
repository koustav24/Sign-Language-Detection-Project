import type { Point, SpatialFeatures, TrackedHand } from './types.ts'

export const FEATURE_LENGTH = 135
const EPSILON = 1e-6
export const visible = (p: Point | undefined): p is Point =>
  !!p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z) && (p.visibility ?? 1) >= 0.5

function boxDiagonal(points: Point[], aspect: number) {
  const xs = points.map(p => p.x), ys = points.map(p => p.y * aspect), zs = points.map(p => p.z)
  const range = (values: number[]) => Math.max(...values) - Math.min(...values)
  return Math.hypot(range(xs), range(ys), range(zs))
}

/** x and z use image widths in MediaPipe; convert y to the same unit first. */
export function normalizeHand(points: Point[], aspect = 1): Float32Array {
  const output = new Float32Array(63)
  if (points.length !== 21 || !points.every(visible)) return output
  const size = boxDiagonal(points, aspect)
  if (size < EPSILON) return output
  const wrist = points[0]
  points.forEach((p, i) => {
    output.set([(p.x - wrist.x) / size, (p.y - wrist.y) * aspect / size, (p.z - wrist.z) / size], i * 3)
  })
  return output
}

export function extractFeatures(hands: TrackedHand[], pose: Point[], width: number, height: number): SpatialFeatures {
  const aspect = height / Math.max(width, 1)
  const vector = new Float32Array(FEATURE_LENGTH)
  const wristOffsets = new Float32Array(6)
  const left = hands.find(h => h.side === 'Left'), right = hands.find(h => h.side === 'Right')
  const shoulderL = pose[11], shoulderR = pose[12]
  const present: SpatialFeatures['present'] = [!!left, !!right, false, false, false]
  const wristSeparation: [number, number] = [0, 0]

  if (left) vector.set(normalizeHand(left.points, aspect))
  if (right) vector.set(normalizeHand(right.points, aspect), 63)
  if (left && right) {
    const unit = Math.max(EPSILON, (boxDiagonal(left.points, aspect) + boxDiagonal(right.points, aspect)) / 2)
    wristSeparation[0] = (right.points[0].x - left.points[0].x) / unit
    wristSeparation[1] = (right.points[0].y - left.points[0].y) * aspect / unit
  }
  if (visible(shoulderL) && visible(shoulderR)) {
    const span = Math.hypot(shoulderR.x - shoulderL.x, (shoulderR.y - shoulderL.y) * aspect, shoulderR.z - shoulderL.z)
    if (span > EPSILON) {
      const center = { x: (shoulderL.x + shoulderR.x) / 2, y: (shoulderL.y + shoulderR.y) / 2, z: (shoulderL.z + shoulderR.z) / 2 }
      const relative = (p: Point) => [(p.x - center.x) / span, (p.y - center.y) * aspect / span, (p.z - center.z) / span]
      ;[pose[0], shoulderL, shoulderR].forEach((p, i) => {
        if (visible(p)) { vector.set(relative(p), 126 + i * 3); present[2 + i] = true }
      })
      hands.forEach(hand => {
        const joint = pose[hand.side === 'Left' ? 15 : 16]
        // Hand z is wrist-relative. Only the pose wrist provides body-relative depth.
        const z = visible(joint) ? joint.z : center.z
        wristOffsets.set(relative({ ...hand.points[0], z }), hand.side === 'Left' ? 0 : 3)
      })
    }
  }
  return { vector, present, wristOffsets, wristSeparation }
}
