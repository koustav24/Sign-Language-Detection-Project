import { FilesetResolver, GestureRecognizer, PoseLandmarker } from '@mediapipe/tasks-vision'
import { associateHands, handPoints, usablePose } from './associate'
import { extractFeatures } from './normalize'
import type { Side, TrackedHand, VisionAssets, VisionFrame, WorkerReply, WorkerRequest } from './types'

type Delegate = 'CPU' | 'GPU'
interface Tasks { hands: GestureRecognizer; pose: PoseLandmarker; delegate: Delegate }
type Init = Extract<WorkerRequest, { type: 'init' }>
type Input = Extract<WorkerRequest, { type: 'frame' }>
let tasks: Tasks
let files: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>
let assets: VisionAssets
let cpuOnly = false
let mode: 'IMAGE' | 'VIDEO'
let previous: TrackedHand[] = []
let lastTime = -Infinity
const reply = (data: WorkerReply, transfer: Transferable[] = []) => self.postMessage(data, { transfer })

// MediaPipe forwards Emscripten's documented Module options when constructing each graph.
// Providing bytes here also avoids a second, unobservable WASM fetch for the pose task.
const moduleHost = self as typeof self & { Module?: { wasmBinary: Uint8Array; onAbort: (reason: unknown) => void } }
function prepareGraph(name: string, delegate: Delegate) {
  reply({type:'phase', message:'Starting ' + name + ' on ' + delegate, delegate})
  moduleHost.Module = { wasmBinary: assets.wasm, onAbort: reason => console.warn(name + ' initialization aborted', String(reason)) }
}

function hasHardwareWebGL() {
  const gl = new OffscreenCanvas(1, 1).getContext('webgl2')
  if (!gl) return false
  try {
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    const renderer: string = gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)
    return !/swiftshader|llvmpipe|software|basic render/i.test(renderer)
  } finally { gl.getExtension('WEBGL_lose_context')?.loseContext() }
}

async function createTasks(delegate: Delegate): Promise<Tasks> {
  prepareGraph('hand tracker', delegate)
  const hands = await GestureRecognizer.createFromOptions(files, {
    baseOptions: { modelAssetBuffer: assets.hand, delegate },
    canvas: new OffscreenCanvas(1, 1), numHands: 2, runningMode: mode,
    minHandDetectionConfidence: 0.55, minHandPresenceConfidence: 0.55, minTrackingConfidence: 0.5,
    cannedGesturesClassifierOptions: { maxResults: 4, scoreThreshold: 0 },
  })
  try {
    prepareGraph('pose tracker', delegate)
    const pose = await PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetBuffer: assets.pose, delegate },
      canvas: new OffscreenCanvas(1, 1), numPoses: 1, runningMode: mode, outputSegmentationMasks: false,
      minPoseDetectionConfidence: 0.7, minPosePresenceConfidence: 0.7,
    })
    return { hands, pose, delegate }
  } catch (error) { hands.close(); throw error }
}

async function initialize(request: Init) {
  cpuOnly = request.cpuOnly
  mode = request.source === 'camera' ? 'VIDEO' : 'IMAGE'
  reply({type:'phase', message:'Checking vision runtime'})
  await WebAssembly.compile(new Uint8Array([0,97,115,109,1,0,0,0]))
  files = await FilesetResolver.forVisionTasks(request.assetBase + 'runtime/wasm')
  reply({type:'load', variant:files.wasmBinaryPath.includes('nosimd') ? 'basic' : 'simd'})
}

async function startGraphs(buffers: VisionAssets) {
  assets = buffers
  // A still needs only one pass. Avoid the GPU shader warm-up for sample images.
  if (!cpuOnly && mode === 'VIDEO' && hasHardwareWebGL()) {
    try { tasks = await createTasks('GPU') }
    catch { tasks = await createTasks('CPU') }
  } else tasks = await createTasks('CPU')
  reply({ type: 'ready', delegate: tasks.delegate })
}

function infer(bitmap: ImageBitmap, timestamp: number): VisionFrame {
  const start = performance.now()
  const handData = mode === 'IMAGE' ? tasks.hands.recognize(bitmap) : tasks.hands.recognizeForVideo(bitmap, timestamp)
  const poseData = mode === 'IMAGE' ? tasks.pose.detect(bitmap) : tasks.pose.detectForVideo(bitmap, timestamp)
  const candidates = handData.landmarks.map((points, i) => {
    const category = handData.handedness[i]?.[0]
    const side: Side = category?.categoryName === 'Right' ? 'Right' : 'Left'
    return {
      points: handPoints(points), side, confidence: category?.score ?? 0.5,
      predictions: (handData.gestures[i] ?? []).map(p => ({ label: p.categoryName, score: p.score })).sort((a, b) => b.score - a.score),
    }
  })
  const pose = usablePose(poseData.landmarks[0] ?? [], candidates)
  const hands = associateHands(candidates, pose, timestamp - lastTime < 500 ? previous : [], bitmap.height / bitmap.width)
  previous = hands
  lastTime = timestamp
  const features = extractFeatures(hands, pose, bitmap.width, bitmap.height)
  return { width: bitmap.width, height: bitmap.height, timestamp, hands, pose, features, delegate: tasks.delegate, latency: performance.now() - start }
}

async function processFrame({bitmap, timestamp}: Input) {
  try {
    let frame: VisionFrame
    try { frame = infer(bitmap, timestamp) }
    catch (error) {
      if (tasks.delegate !== 'GPU') throw error
      tasks.hands.close()
      tasks.pose.close()
      tasks = await createTasks('CPU')
      frame = infer(bitmap, timestamp)
    }
    reply({ type: 'result', frame }, [frame.features.vector.buffer as ArrayBuffer, frame.features.wristOffsets.buffer as ArrayBuffer])
  } finally { bitmap.close() }
}

self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  try {
    if (data.type === 'init') await initialize(data)
    else if (data.type === 'assets') await startGraphs(data.assets)
    else await processFrame(data)
  } catch (error) {
    reply({ type: 'error', message: error instanceof Error ? error.message : String(error) })
  }
}
