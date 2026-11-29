import test from 'node:test'
import assert from 'node:assert/strict'
import { associateHands, handPoints, usablePose } from '../src/vision/associate.ts'
import { extractFeatures, normalizeHand } from '../src/vision/normalize.ts'
import { projector } from '../src/vision/draw.ts'
import type { HandCandidate } from '../src/vision/associate.ts'
import type { Point, Side, TrackedHand } from '../src/vision/types.ts'

const point = (x: number, y: number, z = 0): Point => ({x, y, z})
const shape = (x: number, y: number) => Array.from({length:21}, (_, i) => point(x + i * 0.006, y + i % 4 * 0.02, -i * 0.002))
const hand = (side: Side, x: number): TrackedHand => ({ side, points: shape(x, 0.45), predictions: [] })
const candidate = (side: Side, x: number): HandCandidate => ({ ...hand(side, x), confidence:0.94 })
const pose = () => {
  const p = Array.from({length:33}, () => point(0, 0))
  p[0] = point(0.5, 0.2, -0.1)
  p[11] = point(0.7, 0.4, 0.02); p[12] = point(0.3, 0.4, -0.02)
  p[15] = point(0.75, 0.45); p[16] = point(0.25, 0.45)
  return p
}
function close(a: ArrayLike<number>, b: ArrayLike<number>) {
  assert.equal(a.length, b.length)
  Array.from(a).forEach((value, i) => assert.ok(Math.abs(value - b[i]) < 1e-5, 'Mismatch at ' + i))
}

test('hand features are wrist-relative and use the 3-D bounding-box diagonal in common image units', () => {
  const points = Array.from({length:21}, () => point(1, 2, 3))
  points[1] = point(4, 10, 15)
  const features = normalizeHand(points, 0.5)
  close(features.slice(0, 6), [0, 0, 0, 3 / 13, 4 / 13, 12 / 13])
})

test('translations and uniform rescaling preserve both hands, body anchors and wrist context', () => {
  const hands = [hand('Right', 0.25), hand('Left', 0.7)]
  const transform = (p: Point) => point(0.3 + 0.6 * p.x, -0.2 + 0.6 * p.y, 0.1 + 0.6 * p.z)
  const before = extractFeatures(hands, pose(), 1280, 720)
  const after = extractFeatures(hands.map(h => ({ ...h, points: h.points.map(transform) })), pose().map(transform), 1280, 720)
  close(before.vector, after.vector); close(before.wristOffsets, after.wristOffsets); close(before.wristSeparation, after.wristSeparation)
  assert.deepEqual(before.present, [true, true, true, true, true])
})

test('canonical left then right slots are independent of detector order; missing features are zero', () => {
  const left = hand('Left', 0.7), right = hand('Right', 0.25)
  right.points[8].y -= 0.1
  close(extractFeatures([right, left], [], 16, 9).vector, extractFeatures([left, right], [], 16, 9).vector)
  for (const h of [left, right]) {
    const f = extractFeatures([h], [], 16, 9)
    assert.equal(f.vector.length, 135)
    const offset = h.side === 'Left' ? 0 : 63
    close(f.vector.slice(offset, offset + 63), normalizeHand(h.points, 9/16))
    assert.ok(f.vector.slice(63 - offset, 126 - offset).every(x => x === 0))
    assert.ok(f.vector.slice(126).every(x => x === 0))
  }
  const empty = extractFeatures([], [], 1, 1)
  assert.ok(empty.vector.every(x => x === 0))
  assert.deepEqual(empty.present, [false, false, false, false, false])
})

test('degenerate geometry, hidden nose and missing shoulder do not create invalid body coordinates', () => {
  assert.ok(normalizeHand(Array(21).fill(point(0.4,0.5))).every(x => x === 0))
  const body = pose()
  body[0].visibility = 0.2
  const result = extractFeatures([], body, 100, 60)
  assert.deepEqual(result.present.slice(2), [false, true, true])
  close(result.vector.slice(126,129), [0,0,0])
  body[11] = body[12]
  assert.ok(extractFeatures([], body, 100, 60).vector.every(x => x === 0))
  body[11].visibility = 0.2
  assert.deepEqual(extractFeatures([], body, 100, 60).present.slice(2), [false,false,false])
})

test('hand points with unset protobuf visibility survive; duplicate labels use distinct pose wrists', () => {
  const raw = shape(0.4, 0.5).map(p => ({...p, visibility:0}))
  const detected = candidate('Right', 0.4)
  detected.points = handPoints(raw)
  assert.equal(associateHands([detected], [], [])[0].side, 'Right')
  const matched = associateHands([candidate('Left', 0.25), candidate('Left', 0.75)], pose(), [])
  assert.deepEqual(matched.map(h => h.side), ['Right','Left'])
  const reversed = associateHands([candidate('Left', 0.75), candidate('Left', 0.25)], [], matched)
  assert.deepEqual(reversed.map(h => h.side), ['Left','Right'])
})

test('an apparent torso fully contained inside a hand is excluded from pose features', () => {
  const palm = candidate('Right',0.4)
  const hidden = Array.from({length:33}, () => point(0.45,0.47))
  assert.deepEqual(usablePose(hidden, [palm]), [])
  const body = pose()
  assert.equal(usablePose(body, [palm]), body)
})

test('display mirroring and letterboxing preserve the raw feature coordinate system', () => {
  const origin = point(0.2, 0.25)
  const plain = projector(400,400,1600,800,false)(origin)
  const mirror = projector(400,400,1600,800,true)(origin)
  assert.deepEqual(plain, {x:80,y:150})
  assert.deepEqual(mirror, {x:320,y:150})
  assert.deepEqual(origin, point(0.2,0.25))
})
