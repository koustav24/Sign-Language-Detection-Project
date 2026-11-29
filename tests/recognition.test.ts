import test from 'node:test'
import assert from 'node:assert/strict'
import { classify, isCalibration, recognizeAsl, signature, stabilization } from '../src/languages/recognition.ts'
import { extractFeatures } from '../src/vision/normalize.ts'
import type { Point, Side, TrackedHand, VisionFrame } from '../src/vision/types.ts'

const makeHand = (shape: 'A' | 'S' | 'Open palm', side: Side = 'Right'): TrackedHand => {
  const points: number[][] = [[0,.6,0],[-.16,.47,0],[-.24,.34,0],[-.25,.20,0],[-.26,.07,0]]
  for (const x of [-.18,-.06,.06,.18]) {
    points.push([x,.15,0],[x,.01,0])
    if (shape === 'Open palm') points.push([x,-.10,0],[x,-.17,0])
    else points.push([x,.045,-.09],[x,.16,-.10])
  }
  if (shape === 'S') points[4] = [0,.16,-.07]
  const asPoints: Point[] = points.map(([x,y,z]) => ({x: .5 + (side === 'Right' ? x : -x), y, z}))
  return {side,points:asPoints,predictions:[]}
}
function frame(...hands: TrackedHand[]): VisionFrame {
  return {timestamp:0,width:100,height:100,hands,pose:[],features:extractFeatures(hands,[],100,100),delegate:'CPU',latency:0}
}

test('ASL A can be recognized with either hand, but S and an open palm do not create an A', () => {
  assert.equal(recognizeAsl(frame(makeHand('A','Left'))), 'A')
  assert.equal(recognizeAsl(frame(makeHand('A'))), 'A')
  assert.equal(recognizeAsl(frame(makeHand('S'))), null)
  assert.equal(recognizeAsl(frame(makeHand('Open palm'))), null)
  assert.equal(recognizeAsl(frame(makeHand('A','Left'),makeHand('A'))), null)
})

test('calibrated examples predict only in the matching language and reject distant or tied candidates', () => {
  const a = frame(makeHand('A'))
  const s = frame(makeHand('S'))
  const open = frame(makeHand('Open palm'))
  const sample = signature(s, 'ASL')!
  assert.ok(sample.length >= 20)
  const calibration = { ASL: { S: [sample,sample,sample] } }
  assert.deepEqual(classify(s,'ASL',calibration),{ label:'S', source:'Personal model' })
  assert.deepEqual(classify(a,'ASL',calibration),{ label:'A', source:'Built-in ASL' })
  assert.equal(classify(s,'ISL',calibration), null)
  assert.equal(classify(open,'ASL',calibration), null)
  assert.equal(classify(s,'ASL',{ ASL:{ S:[sample,sample,sample], T:[sample,sample,sample] } }), null)
})

test('stabilizes, accumulates held letters once, and permits repeat after release', () => {
  const tracking = stabilization()
  const a = {label:'A',source:'Built-in ASL' as const}
  assert.equal(tracking(a,100).stable,false)
  assert.equal(tracking(a,340).stable,false)
  assert.equal(tracking(a,620).stable,true)
  assert.equal(tracking(a,925).commit,'A')
  assert.equal(tracking(a,1140).commit,'')
  tracking(null,1300); tracking(null,1500)
  assert.equal(tracking(a,1650).commit,'')
  assert.equal(tracking(a,1920).commit,'')
  assert.equal(tracking(a,2500).commit,'A')
  assert.equal(tracking(a,4200).stable,false)
})

test('two-hand calibration signatures persist and reload without losing labels', () => {
  const sample = signature(frame(makeHand('A', 'Left'), makeHand('S')), 'BSL')!
  assert.equal(sample.length,128)
  const restored = JSON.parse(JSON.stringify({BSL:{A:[sample,sample,sample]}}))
  assert.ok(isCalibration(restored))
  assert.deepEqual(classify(frame(makeHand('A', 'Left'),makeHand('S')),'BSL',restored), {label:'A',source:'Personal model'})
  assert.equal(classify(frame(makeHand('A', 'Left'),makeHand('S')),'ISL',restored),null)
})
