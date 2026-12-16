import { useCallback, useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Camera, CameraOff, RefreshCw, ScanFace, ShieldCheck, Sparkles } from 'lucide-react'
import { api } from '../lib/api'

interface FaceBox {
  x: number
  y: number
  w: number
  h: number
}

interface FaceLandmarks {
  right_eye: [number, number]
  left_eye: [number, number]
  nose: [number, number]
  mouth_right: [number, number]
  mouth_left: [number, number]
}

interface Telemetry {
  detected: boolean
  count: number
  quality: string
  message: string
  brightness: number
  score: number
  box: FaceBox | null
  landmarks: FaceLandmarks | null
}

interface FaceMeshScannerProps {
  mode: 'login' | 'enroll'
  busy?: boolean
  autoCapture?: boolean
  onCapture: (imageBase64: string) => Promise<void> | void
  actionLabel?: string
}

type Pt = [number, number]

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function buildFaceMeshPoints(box: FaceBox, lm: FaceLandmarks, w: number, h: number): {
  vertices: Pt[]
  edges: [number, number][]
  keyPoints: Pt[]
} {
  const mx = (nx: number) => (1 - nx) * w
  const my = (ny: number) => ny * h

  const bx = mx(box.x + box.w)
  const by = my(box.y)
  const bw = box.w * w
  const bh = box.h * h
  const cx = bx + bw * 0.5
  const cy = by + bh * 0.5

  const rx = mx(lm.right_eye[0])
  const ry = my(lm.right_eye[1])
  const lx = mx(lm.left_eye[0])
  const ly = my(lm.left_eye[1])
  const nx = mx(lm.nose[0])
  const ny = my(lm.nose[1])
  const mrx = mx(lm.mouth_right[0])
  const mry = my(lm.mouth_right[1])
  const mlx = mx(lm.mouth_left[0])
  const mly = my(lm.mouth_left[1])

  const eyeMidX = (rx + lx) * 0.5
  const eyeMidY = (ry + ly) * 0.5
  const mouthMidX = (mrx + mlx) * 0.5
  const mouthMidY = (mry + mly) * 0.5

  const vertices: Pt[] = [
    [cx, by - bh * 0.04],
    [cx - bw * 0.24, by + bh * 0.02],
    [cx + bw * 0.24, by + bh * 0.02],
    [bx + bw * 0.06, by + bh * 0.16],
    [bx + bw * 0.94, by + bh * 0.16],
    [bx - bw * 0.02, cy - bh * 0.05],
    [bx + bw * 1.02, cy - bh * 0.05],
    [bx + bw * 0.04, cy + bh * 0.22],
    [bx + bw * 0.96, cy + bh * 0.22],
    [cx - bw * 0.26, by + bh * 0.9],
    [cx + bw * 0.26, by + bh * 0.9],
    [cx, by + bh * 1.02],
    [eyeMidX, by + bh * 0.17],
    [rx - bw * 0.11, ry - bh * 0.09],
    [rx + bw * 0.1, ry - bh * 0.08],
    [lx - bw * 0.1, ly - bh * 0.08],
    [lx + bw * 0.11, ly - bh * 0.09],
    [rx, ry],
    [lx, ly],
    [eyeMidX, eyeMidY + bh * 0.01],
    [rx - bw * 0.14, ry + bh * 0.13],
    [lx + bw * 0.14, ly + bh * 0.13],
    [nx - bw * 0.08, ny + bh * 0.02],
    [nx, ny],
    [nx + bw * 0.08, ny + bh * 0.02],
    [mrx, mry],
    [mouthMidX, mouthMidY - bh * 0.035],
    [mlx, mly],
    [mouthMidX, mouthMidY + bh * 0.05],
    [cx - bw * 0.18, by + bh * 0.67],
    [cx + bw * 0.18, by + bh * 0.67],
    [cx, by + bh * 0.87],
  ]

  const edges: [number, number][] = [
    [0, 1], [0, 2], [1, 3], [2, 4], [3, 5], [4, 6], [5, 7], [6, 8],
    [7, 9], [8, 10], [9, 11], [10, 11],
    [0, 12], [1, 12], [2, 12], [1, 13], [2, 16], [12, 14], [12, 15], [12, 19],
    [3, 13], [4, 16], [13, 14], [15, 16], [13, 17], [14, 17], [15, 18], [16, 18],
    [14, 19], [15, 19], [17, 19], [18, 19],
    [5, 13], [6, 16], [5, 20], [6, 21], [17, 20], [18, 21], [13, 20], [16, 21],
    [19, 23], [17, 22], [18, 24], [19, 22], [19, 24], [22, 23], [23, 24],
    [20, 22], [21, 24], [20, 29], [21, 30], [7, 20], [8, 21], [7, 29], [8, 30],
    [22, 25], [24, 27], [23, 26], [22, 26], [24, 26],
    [25, 26], [26, 27], [25, 28], [27, 28], [26, 28],
    [29, 25], [30, 27], [29, 22], [30, 24], [29, 9], [30, 10],
    [25, 9], [27, 10], [28, 31], [9, 31], [10, 31], [11, 31], [25, 31], [27, 31],
  ]

  const keyPoints: Pt[] = [
    [rx, ry],
    [lx, ly],
    [nx, ny],
    [mrx, mry],
    [mlx, mly],
  ]

  return { vertices, edges, keyPoints }
}

export default function FaceMeshScanner({
  mode,
  busy = false,
  autoCapture = true,
  onCapture,
  actionLabel,
}: FaceMeshScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const overlayRef = useRef<HTMLCanvasElement | null>(null)
  const captureRef = useRef<HTMLCanvasElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)

  const telemetryRef = useRef<Telemetry | null>(null)
  const smoothBoxRef = useRef<FaceBox | null>(null)
  const smoothLmRef = useRef<FaceLandmarks | null>(null)
  const lockProgressRef = useRef(0)
  const autoTriggeredRef = useRef(false)
  const busyRef = useRef(busy)
  const autoCaptureRef = useRef(autoCapture)

  const [cameraReady, setCameraReady] = useState(false)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [telemetry, setTelemetry] = useState<Telemetry>({
    detected: false,
    count: 0,
    quality: 'sin_rostro',
    message: 'Iniciando sensor biometrico...',
    brightness: 0,
    score: 0,
    box: null,
    landmarks: null,
  })
  const [lockPct, setLockPct] = useState(0)

  useEffect(() => {
    busyRef.current = busy
    if (!busy) {
      autoTriggeredRef.current = false
    }
  }, [busy])

  useEffect(() => {
    autoCaptureRef.current = autoCapture
  }, [autoCapture])

  const captureFrameBase64 = useCallback((maxWidth = 640, quality = 0.85): string | null => {
    const video = videoRef.current
    if (!video || video.readyState < 2 || !video.videoWidth) return null
    const canvas = captureRef.current || document.createElement('canvas')
    captureRef.current = canvas
    const scale = Math.min(1, maxWidth / video.videoWidth)
    canvas.width = Math.round(video.videoWidth * scale)
    canvas.height = Math.round(video.videoHeight * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', quality)
  }, [])

  const triggerCapture = useCallback(() => {
    if (busyRef.current) return
    const frame = captureFrameBase64(720, 0.9)
    if (frame) {
      onCapture(frame)
    }
  }, [captureFrameBase64, onCapture])

  const startCamera = useCallback(async () => {
    setCameraError(null)
    setCameraReady(false)
    try {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop())
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      })
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
        setCameraReady(true)
      }
    } catch {
      setCameraError('No se pudo acceder a la camara. Verifica los permisos del navegador.')
    }
  }, [])

  useEffect(() => {
    startCamera()
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop())
        streamRef.current = null
      }
    }
  }, [startCamera])

  useEffect(() => {
    if (!cameraReady) return
    let active = true
    let inFlight = false

    const pollTelemetry = async () => {
      if (!active || inFlight || busyRef.current) return
      const frame = captureFrameBase64(360, 0.7)
      if (!frame) return
      inFlight = true
      try {
        const { data } = await api.post<Telemetry>('/api/auth/detectar-rostro', { imagen: frame })
        if (!active) return
        telemetryRef.current = data
        setTelemetry(data)
      } catch {
      } finally {
        inFlight = false
      }
    }

    pollTelemetry()
    const timer = window.setInterval(pollTelemetry, 340)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [cameraReady, captureFrameBase64])

  useEffect(() => {
    let rafId = 0
    let lastTime = performance.now()

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000)
      lastTime = now

      const canvas = overlayRef.current
      if (canvas) {
        const rect = canvas.getBoundingClientRect()
        const dpr = window.devicePixelRatio || 1
        const cw = Math.max(1, Math.round(rect.width * dpr))
        const ch = Math.max(1, Math.round(rect.height * dpr))
        if (canvas.width !== cw || canvas.height !== ch) {
          canvas.width = cw
          canvas.height = ch
        }
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.save()
          ctx.scale(dpr, dpr)
          const w = rect.width
          const h = rect.height
          ctx.clearRect(0, 0, w, h)

          const tel = telemetryRef.current
          const t = now * 0.001

          if (tel?.detected && tel.box && tel.landmarks) {
            const alpha = Math.min(1, dt * 11)
            if (!smoothBoxRef.current) {
              smoothBoxRef.current = { ...tel.box }
            } else {
              smoothBoxRef.current = {
                x: lerp(smoothBoxRef.current.x, tel.box.x, alpha),
                y: lerp(smoothBoxRef.current.y, tel.box.y, alpha),
                w: lerp(smoothBoxRef.current.w, tel.box.w, alpha),
                h: lerp(smoothBoxRef.current.h, tel.box.h, alpha),
              }
            }
            if (!smoothLmRef.current) {
              smoothLmRef.current = {
                right_eye: [...tel.landmarks.right_eye] as Pt,
                left_eye: [...tel.landmarks.left_eye] as Pt,
                nose: [...tel.landmarks.nose] as Pt,
                mouth_right: [...tel.landmarks.mouth_right] as Pt,
                mouth_left: [...tel.landmarks.mouth_left] as Pt,
              }
            } else {
              const cur = smoothLmRef.current
              const keys: (keyof FaceLandmarks)[] = [
                'right_eye',
                'left_eye',
                'nose',
                'mouth_right',
                'mouth_left',
              ]
              for (const k of keys) {
                cur[k] = [
                  lerp(cur[k][0], tel.landmarks[k][0], alpha),
                  lerp(cur[k][1], tel.landmarks[k][1], alpha),
                ]
              }
            }

            const isOptimal = tel.quality === 'optimo'
            if (isOptimal && !busyRef.current) {
              lockProgressRef.current = Math.min(1, lockProgressRef.current + dt * 0.85)
            } else {
              lockProgressRef.current = Math.max(0, lockProgressRef.current - dt * 1.4)
            }

            const pct = Math.round(lockProgressRef.current * 100)
            setLockPct((prev) => (prev !== pct ? pct : prev))

            if (
              autoCaptureRef.current &&
              mode === 'login' &&
              lockProgressRef.current >= 1 &&
              !autoTriggeredRef.current &&
              !busyRef.current
            ) {
              autoTriggeredRef.current = true
              triggerCapture()
            }

            const primaryRgb = isOptimal ? '16, 185, 129' : '56, 189, 248'
            const accentRgb = isOptimal ? '56, 189, 248' : '245, 158, 11'
            const { vertices, edges, keyPoints } = buildFaceMeshPoints(
              smoothBoxRef.current,
              smoothLmRef.current,
              w,
              h
            )

            const bx = (1 - (smoothBoxRef.current.x + smoothBoxRef.current.w)) * w
            const by = smoothBoxRef.current.y * h
            const bw = smoothBoxRef.current.w * w
            const bh = smoothBoxRef.current.h * h

            const scanY = by + ((Math.sin(t * 2.4) + 1) * 0.5) * bh
            const grad = ctx.createLinearGradient(0, scanY - 26, 0, scanY + 26)
            grad.addColorStop(0, `rgba(${primaryRgb}, 0)`)
            grad.addColorStop(0.5, `rgba(${primaryRgb}, 0.28)`)
            grad.addColorStop(1, `rgba(${primaryRgb}, 0)`)
            ctx.fillStyle = grad
            ctx.fillRect(bx - 8, scanY - 26, bw + 16, 52)

            ctx.lineWidth = 1.05
            for (const [i, j] of edges) {
              const p1 = vertices[i]
              const p2 = vertices[j]
              const midY = (p1[1] + p2[1]) * 0.5
              const distLaser = Math.abs(midY - scanY)
              const boost = Math.max(0, 1 - distLaser / 55)
              ctx.strokeStyle = `rgba(${primaryRgb}, ${0.28 + boost * 0.58})`
              ctx.beginPath()
              ctx.moveTo(p1[0], p1[1])
              ctx.lineTo(p2[0], p2[1])
              ctx.stroke()
            }

            for (const [vx, vy] of vertices) {
              const distLaser = Math.abs(vy - scanY)
              const boost = Math.max(0, 1 - distLaser / 45)
              ctx.fillStyle = `rgba(${primaryRgb}, ${0.5 + boost * 0.5})`
              ctx.beginPath()
              ctx.arc(vx, vy, 1.8 + boost * 1.4, 0, Math.PI * 2)
              ctx.fill()
            }

            for (const [kx, ky] of keyPoints) {
              const pulse = 5 + Math.sin(t * 4.5) * 1.8
              ctx.strokeStyle = `rgba(${accentRgb}, 0.85)`
              ctx.lineWidth = 1.4
              ctx.beginPath()
              ctx.arc(kx, ky, pulse, 0, Math.PI * 2)
              ctx.stroke()
              ctx.fillStyle = `rgba(255, 255, 255, 0.95)`
              ctx.beginPath()
              ctx.arc(kx, ky, 2.3, 0, Math.PI * 2)
              ctx.fill()
            }

            const pad = 12
            const cLen = Math.min(24, bw * 0.22)
            const x0 = bx - pad
            const y0 = by - pad
            const x1 = bx + bw + pad
            const y1 = by + bh + pad
            ctx.strokeStyle = `rgba(${primaryRgb}, 0.92)`
            ctx.lineWidth = 2.4
            ctx.lineCap = 'round'
            const corners: [number, number, number, number, number, number][] = [
              [x0, y0 + cLen, x0, y0, x0 + cLen, y0],
              [x1 - cLen, y0, x1, y0, x1, y0 + cLen],
              [x0, y1 - cLen, x0, y1, x0 + cLen, y1],
              [x1 - cLen, y1, x1, y1, x1, y1 - cLen],
            ]
            for (const [ax, ay, px, py, cx2, cy2] of corners) {
              ctx.beginPath()
              ctx.moveTo(ax, ay)
              ctx.lineTo(px, py)
              ctx.lineTo(cx2, cy2)
              ctx.stroke()
            }

            ctx.strokeStyle = `rgba(${primaryRgb}, 0.85)`
            ctx.lineWidth = 1.5
            ctx.beginPath()
            ctx.moveTo(x0, scanY)
            ctx.lineTo(x1, scanY)
            ctx.stroke()
          } else {
            smoothBoxRef.current = null
            smoothLmRef.current = null
            lockProgressRef.current = Math.max(0, lockProgressRef.current - dt * 2)
            setLockPct((prev) => (prev !== 0 ? 0 : prev))

            const cx = w * 0.5
            const cy = h * 0.48
            const rx = Math.min(w * 0.24, 96)
            const ry = Math.min(h * 0.34, 126)

            ctx.save()
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)'
            ctx.lineWidth = 1.6
            ctx.setLineDash([7, 6])
            ctx.lineDashOffset = -t * 18
            ctx.beginPath()
            ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
            ctx.stroke()
            ctx.restore()

            const sweepY = cy - ry + ((Math.sin(t * 1.8) + 1) * 0.5) * (ry * 2)
            const sweepGrad = ctx.createLinearGradient(0, sweepY - 18, 0, sweepY + 18)
            sweepGrad.addColorStop(0, 'rgba(56, 189, 248, 0)')
            sweepGrad.addColorStop(0.5, 'rgba(56, 189, 248, 0.22)')
            sweepGrad.addColorStop(1, 'rgba(56, 189, 248, 0)')
            ctx.fillStyle = sweepGrad
            ctx.fillRect(cx - rx, sweepY - 18, rx * 2, 36)
          }

          ctx.restore()
        }
      }

      rafId = requestAnimationFrame(render)
    }

    rafId = requestAnimationFrame(render)
    return () => cancelAnimationFrame(rafId)
  }, [mode, triggerCapture])

  const statusTone =
    telemetry.quality === 'optimo'
      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
      : telemetry.detected
      ? 'bg-amber-500/20 text-amber-200 border-amber-400/40'
      : 'bg-sky-500/20 text-sky-200 border-sky-400/35'

  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-950 aspect-[4/3] shadow-2xl">
        <video
          ref={videoRef}
          muted
          playsInline
          className="w-full h-full object-cover scale-x-[-1]"
        />
        <canvas
          ref={overlayRef}
          className="absolute inset-0 w-full h-full pointer-events-none"
        />

        <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
          <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold backdrop-blur-md border ${statusTone}`}>
            <span className={`w-2 h-2 rounded-full ${telemetry.quality === 'optimo' ? 'bg-emerald-400 animate-pulse' : telemetry.detected ? 'bg-amber-400' : 'bg-sky-400 animate-pulse'}`} />
            <span>{telemetry.message}</span>
          </div>

          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono text-sky-200 bg-slate-950/70 border border-sky-400/25 backdrop-blur-md">
            <Sparkles className="w-3 h-3 text-sky-400" />
            <span>{telemetry.detected ? `YuNet ${(telemetry.score * 100).toFixed(0)}%` : '32 Nodos'}</span>
          </div>
        </div>

        {telemetry.detected && lockPct > 0 && (
          <div className="absolute bottom-3 left-3 right-3 pointer-events-none">
            <div className="bg-slate-950/75 backdrop-blur-md border border-emerald-400/30 rounded-xl px-3.5 py-2">
              <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-300 mb-1.5">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {mode === 'login' ? 'Malla biometrica alineada' : 'Rostro optimo detectado'}
                </span>
                <span className="font-mono">{lockPct}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <motion.div
                  className="h-full bg-gradient-to-r from-sky-400 via-emerald-400 to-teal-300"
                  animate={{ width: `${lockPct}%` }}
                  transition={{ duration: 0.12 }}
                />
              </div>
            </div>
          </div>
        )}

        {busy && (
          <div className="absolute inset-0 bg-slate-950/65 backdrop-blur-sm flex flex-col items-center justify-center gap-3 text-white">
            <div className="w-12 h-12 rounded-full border-2 border-sky-400 border-t-transparent animate-spin" />
            <p className="text-sm font-semibold tracking-wide">
              {mode === 'login' ? 'Comparando vector facial 128-D...' : 'Guardando firma biometrica...'}
            </p>
          </div>
        )}

        {cameraError && (
          <div className="absolute inset-0 bg-slate-950/95 flex flex-col items-center justify-center p-6 text-center gap-3">
            <div className="w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center">
              <CameraOff className="w-7 h-7 text-rose-400" />
            </div>
            <p className="text-sm text-slate-200 font-medium max-w-xs">{cameraError}</p>
            <button type="button" onClick={startCamera} className="btn-primary text-xs px-4 py-2">
              <RefreshCw className="w-4 h-4" />
              Reintentar camara
            </button>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Camera className="w-4 h-4 text-sky-500" />
          <span>
            {telemetry.detected
              ? `Luz ${Math.round(telemetry.brightness)} · 5 landmarks activos`
              : 'Mira de frente con buena iluminacion'}
          </span>
        </div>

        <button
          type="button"
          onClick={triggerCapture}
          disabled={!cameraReady || busy}
          className="btn-primary px-4 py-2 text-xs"
        >
          <ScanFace className="w-4 h-4" />
          {actionLabel || (mode === 'login' ? 'Verificar ahora' : 'Capturar rostro')}
        </button>
      </div>
    </div>
  )
}