import type { OverlayOptions, Point, VisionFrame } from './types.ts'
import { visible } from './normalize.ts'

const handChains = [[0,1,2,3,4],[0,5,6,7,8],[5,9,10,11,12],[9,13,14,15,16],[13,17,18,19,20],[0,17]]
const poseChains = [[11,12],[11,13,15],[12,14,16],[11,23],[12,24],[23,24]]

/** Match object-fit: contain, including its letterbox and the optional display mirror. */
export function projector(width: number, height: number, sourceWidth: number, sourceHeight: number, mirrored: boolean) {
  const scale = Math.min(width / sourceWidth, height / sourceHeight)
  const w = sourceWidth * scale, h = sourceHeight * scale
  return (p: Point) => ({ x: (width - w) / 2 + (mirrored ? 1 - p.x : p.x) * w, y: (height - h) / 2 + p.y * h })
}

export function drawFrame(canvas: HTMLCanvasElement, frame: VisionFrame | null, options: OverlayOptions) {
  const width = canvas.clientWidth, height = canvas.clientHeight
  if (!width || !height) return
  const dpr = Math.min(window.devicePixelRatio || 1, 3)
  if (canvas.width !== Math.round(width * dpr)) canvas.width = Math.round(width * dpr)
  if (canvas.height !== Math.round(height * dpr)) canvas.height = Math.round(height * dpr)
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)
  if (!frame) return
  const project = projector(width, height, frame.width, frame.height, options.mirror)
  const drawChain = (points: Point[], indices: number[]) => {
    ctx.beginPath()
    let connected = false
    for (const index of indices) {
      if (!visible(points[index])) { connected = false; continue }
      const p = project(points[index])
      if (connected) ctx.lineTo(p.x, p.y)
      else ctx.moveTo(p.x, p.y)
      connected = true
    }
    ctx.stroke()
  }
  const dot = (x: number, y: number, r: number) => {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill()
  }
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  if (options.pose) {
    ctx.strokeStyle = '#ffbf96'; ctx.fillStyle = '#ffe0bc'; ctx.lineWidth = 1.8
    poseChains.forEach(chain => drawChain(frame.pose, chain))
    for (const i of [0,11,12,13,14,15,16,23,24]) {
      if (visible(frame.pose[i])) { const p = project(frame.pose[i]); dot(p.x, p.y, 3.4) }
    }
  }
  for (const hand of frame.hands) {
    const color = hand.side === 'Right' ? '#8affca' : '#c9abff'
    const points = hand.points.map(project)
    if (options.bounds) {
      const xs = points.map(p => p.x), ys = points.map(p => p.y)
      const x = Math.max(2, Math.min(...xs) - 12), y = Math.max(2, Math.min(...ys) - 12)
      const r = Math.min(width - 2, Math.max(...xs) + 12), b = Math.min(height - 2, Math.max(...ys) + 12)
      const arm = Math.min(14, (r - x) / 3, (b - y) / 3)
      ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.globalAlpha = 0.38
      ctx.setLineDash([3, 4]); ctx.strokeRect(x, y, r - x, b - y); ctx.setLineDash([])
      ctx.globalAlpha = 1; ctx.lineWidth = 2
      for (const [cx, cy, dx, dy] of [[x,y,1,1],[r,y,-1,1],[r,b,-1,-1],[x,b,1,-1]]) {
        ctx.beginPath(); ctx.moveTo(cx + dx * arm, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + dy * arm); ctx.stroke()
      }
      const label = hand.side.toUpperCase() + ' HAND'
      ctx.font = '10px "IBM Plex Mono", monospace'
      const topLabel = y > 23 ? y - 20 : y + 4
      const labelY = topLabel < 38 && x < 155 ? Math.max(y, b - 19) : topLabel
      const labelW = ctx.measureText(label).width + 14
      ctx.fillStyle = '#171a22e8'; ctx.fillRect(x, labelY, labelW, 17)
      ctx.fillStyle = color; ctx.fillText(label, x + 7, labelY + 12)
    }
    if (options.skeleton) {
      ctx.strokeStyle = color; ctx.lineWidth = 2.1
      ctx.shadowColor = '#192024'; ctx.shadowBlur = 2
      handChains.forEach(chain => drawChain(hand.points, chain))
      points.forEach((p, i) => {
        ctx.fillStyle = '#25352e'; dot(p.x, p.y, i % 4 === 0 ? 4.0 : 3.2)
        ctx.fillStyle = color; dot(p.x, p.y, i % 4 === 0 ? 3.0 : 2.2)
      })
      ctx.shadowBlur = 0
      const score = hand.predictions[0]?.score
      if (score !== undefined && hand.predictions[0].label !== 'None') {
        const p = points[0]
        ctx.lineWidth = 2.2; ctx.strokeStyle = '#151b238a'
        ctx.beginPath(); ctx.arc(p.x, p.y, 9, 0, 2 * Math.PI); ctx.stroke()
        ctx.strokeStyle = color; ctx.beginPath(); ctx.arc(p.x, p.y, 9, -Math.PI / 2, score * 2 * Math.PI - Math.PI / 2); ctx.stroke()
      }
    }
  }
}
