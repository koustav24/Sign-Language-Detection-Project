export type Side = 'Left' | 'Right'
export interface Point { x: number; y: number; z: number; visibility?: number }
export interface Prediction { label: string; score: number }
export interface TrackedHand {
  side: Side
  points: Point[]
  predictions: Prediction[]
}
export interface SpatialFeatures {
  /** L hand (63), R hand (63), nose, L shoulder, R shoulder (3 each). */
  vector: Float32Array
  /** L hand, R hand, nose, L shoulder, R shoulder. */
  present: [boolean, boolean, boolean, boolean, boolean]
  /** L and R wrist positions relative to the shoulder midpoint, in shoulder widths. */
  wristOffsets: Float32Array
  /** Right wrist minus left wrist, in hand diagonals. Available without pose. */
  wristSeparation: [number, number]
}
export interface VisionFrame {
  timestamp: number
  width: number
  height: number
  hands: TrackedHand[]
  pose: Point[]
  features: SpatialFeatures
  delegate: 'CPU' | 'GPU'
  latency: number
}
export interface VisionAssets { hand: Uint8Array<ArrayBuffer>; pose: Uint8Array<ArrayBuffer>; wasm: Uint8Array<ArrayBuffer> }
export type WasmVariant = 'simd' | 'basic'
export type WorkerRequest =
  | { type: 'init'; assetBase: string; source: 'sample' | 'camera'; cpuOnly: boolean }
  | { type: 'assets'; assets: VisionAssets }
  | { type: 'frame'; bitmap: ImageBitmap; timestamp: number; source: 'sample' | 'camera' }
export type WorkerReply =
  | { type: 'load'; variant: WasmVariant }
  | { type: 'phase'; message: string; delegate?: 'GPU' | 'CPU' }
  | { type: 'ready'; delegate: 'GPU' | 'CPU' }
  | { type: 'result'; frame: VisionFrame }
  | { type: 'error'; message: string }

export interface OverlayOptions { skeleton: boolean; bounds: boolean; pose: boolean; mirror: boolean }
export type CameraState = 'off' | 'starting' | 'live'
