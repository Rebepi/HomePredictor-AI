import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  Activity,
  BarChart3,
  Brain,
  Database,
  Home,
  LayoutDashboard,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Radar,
  ScanFace,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react'

interface NavegacionProps {
  collapsed: boolean
  onToggleCollapse: () => void
  mobileOpen: boolean
  onCloseMobile: () => void
  onOpenFaceModal: () => void
}

const ENLACES = [
  { ruta: '/', texto: 'Dashboard', sub: 'Resumen general', icon: LayoutDashboard },
  { ruta: '/datasets', texto: 'Datasets', sub: 'Carga y limpieza', icon: Database },
  { ruta: '/entrenamiento', texto: 'Entrenar', sub: 'Modelos PyTorch y RF', icon: Brain },
  { ruta: '/prediccion', texto: 'Predecir', sub: 'Valuacion y ROI', icon: Zap },
  { ruta: '/resultados', texto: 'Resultados', sub: 'Metricas y curvas', icon: BarChart3 },
  { ruta: '/analisis-mercado', texto: 'Mercado', sub: 'Gangas e inversion', icon: TrendingUp },
  { ruta: '/analisis-avanzado', texto: 'Avanzado', sub: 'Clustering y VIF', icon: Radar },
]

function SidebarPulseCanvas({ collapsed }: { collapsed: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let raf = 0
    const start = performance.now()

    const draw = (now: number) => {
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

        const isDark = document.documentElement.classList.contains('dark')
        const t = (now - start) * 0.001
        const lanes = collapsed ? 3 : 4

        for (let i = 0; i < lanes; i++) {
          const yBase = ((i + 0.5) / lanes) * h
          const phase = t * (0.9 + i * 0.18) + i * 1.4
          const speed = (t * 44 + i * 65) % (w + 90) - 45

          ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.12)' : 'rgba(14, 165, 233, 0.14)'
          ctx.lineWidth = 1
          ctx.beginPath()
          for (let x = 0; x <= w; x += 6) {
            const y = yBase + Math.sin(x * 0.045 + phase) * 5.5
            if (x === 0) ctx.moveTo(x, y)
            else ctx.lineTo(x, y)
          }
          ctx.stroke()

          const grad = ctx.createLinearGradient(speed - 32, 0, speed + 32, 0)
          grad.addColorStop(0, 'rgba(56, 189, 248, 0)')
          grad.addColorStop(0.5, i % 2 === 0 ? 'rgba(56, 189, 248, 0.9)' : 'rgba(129, 140, 248, 0.9)')
          grad.addColorStop(1, 'rgba(56, 189, 248, 0)')

          ctx.strokeStyle = grad
          ctx.lineWidth = 2
          ctx.beginPath()
          const xStart = Math.max(0, speed - 32)
          const xEnd = Math.min(w, speed + 32)
          for (let x = xStart; x <= xEnd; x += 2) {
            const y = yBase + Math.sin(x * 0.045 + phase) * 5.5
            if (x === xStart) ctx.moveTo(x, y)
            else ctx.lineTo(x, y)
          }
          ctx.stroke()
        }

        ctx.restore()
      }
      raf = requestAnimationFrame(draw)
    }

    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [collapsed])

  return (
    <div className="relative h-24 w-full overflow-hidden rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
      <canvas ref={canvasRef} className="w-full h-full block" />
      <div className="absolute bottom-2 inset-x-2 flex items-center justify-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 pointer-events-none">
        <Activity className="w-3 h-3 text-sky-500 shrink-0" />
        {!collapsed && <span>Motor ML · Activo</span>}
      </div>
    </div>
  )
}

export default function Navegacion({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  onOpenFaceModal,
}: NavegacionProps) {
  const location = useLocation()
  const [hoveredPath, setHoveredPath] = useState<string | null>(null)

  const isRouteActive = (ruta: string) => {
    if (ruta === '/') return location.pathname === '/'
    if (ruta === '/datasets') {
      return location.pathname.startsWith('/datasets') || location.pathname.startsWith('/limpieza')
    }
    return location.pathname.startsWith(ruta)
  }

  const sidebarContent = (isMobile = false) => {
    const compact = collapsed && !isMobile

    return (
      <div className="h-full flex flex-col justify-between p-3.5 select-none">
        <div className="space-y-5">
          <div className={`flex items-center ${compact ? 'justify-center' : 'justify-between'} px-1 pt-1`}>
            <Link to="/" onClick={onCloseMobile} className="flex items-center gap-3 group">
              <div className="relative w-10 h-10 shrink-0">
                <div className="absolute inset-0 bg-gradient-to-br from-sky-500 to-indigo-600 rounded-xl rotate-6 group-hover:rotate-12 transition-transform duration-300 opacity-75" />
                <div className="relative w-full h-full bg-gradient-to-br from-sky-500 via-primary-600 to-indigo-600 rounded-xl flex items-center justify-center shadow-lg shadow-primary-500/25">
                  <Home className="w-5 h-5 text-white" />
                </div>
              </div>
              {!compact && (
                <div className="min-w-0">
                  <span className="block text-base font-bold tracking-tight text-slate-900 dark:text-white leading-none">
                    HomePredictor AI
                  </span>
                  <span className="block text-[10px] font-semibold uppercase tracking-widest text-sky-600 dark:text-sky-400 mt-1">
                    AI Real Estate
                  </span>
                </div>
              )}
            </Link>
            {isMobile && (
              <button
                type="button"
                onClick={onCloseMobile}
                className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>

          <div className="space-y-1">
            {!compact && (
              <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">
                Plataforma ML
              </p>
            )}
            {ENLACES.map((enlace) => {
              const Icon = enlace.icon
              const active = isRouteActive(enlace.ruta)
              return (
                <Link
                  key={enlace.ruta}
                  to={enlace.ruta}
                  onClick={onCloseMobile}
                  onMouseEnter={() => setHoveredPath(enlace.ruta)}
                  onMouseLeave={() => setHoveredPath(null)}
                  data-tooltip={compact ? `${enlace.texto} · ${enlace.sub}` : undefined}
                  className={`relative flex items-center ${
                    compact ? 'justify-center px-2.5 py-2.5' : 'gap-3 px-3 py-2.5'
                  } rounded-xl transition-colors duration-200 group`}
                >
                  {active && (
                    <motion.span
                      layoutId={isMobile ? 'nav-pill-mobile' : 'nav-pill-desktop'}
                      transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                      className="absolute inset-0 rounded-xl bg-gradient-to-r from-sky-500 via-primary-600 to-indigo-600 shadow-lg shadow-primary-500/25"
                    />
                  )}
                  {!active && hoveredPath === enlace.ruta && (
                    <span className="absolute inset-0 rounded-xl bg-slate-100 dark:bg-slate-800/80" />
                  )}
                  <span
                    className={`relative z-10 flex items-center justify-center w-8 h-8 rounded-lg transition-colors ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'text-slate-600 dark:text-slate-300 group-hover:text-primary-600 dark:group-hover:text-sky-400'
                    }`}
                  >
                    <Icon className="w-[18px] h-[18px]" />
                  </span>
                  {!compact && (
                    <div className="relative z-10 min-w-0 flex-1">
                      <span
                        className={`block text-sm font-semibold leading-tight ${
                          active
                            ? 'text-white'
                            : 'text-slate-700 dark:text-slate-200 group-hover:text-slate-900 dark:group-hover:text-white'
                        }`}
                      >
                        {enlace.texto}
                      </span>
                      <span
                        className={`block text-[11px] truncate ${
                          active ? 'text-sky-100/90' : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {enlace.sub}
                      </span>
                    </div>
                  )}
                </Link>
              )
            })}
          </div>
        </div>

        <div className="space-y-2.5 pt-3">
          <button
            type="button"
            onClick={() => {
              onCloseMobile()
              onOpenFaceModal()
            }}
            data-tooltip={compact ? 'Configurar Face ID' : undefined}
            className={`w-full flex items-center ${
              compact ? 'justify-center p-2.5' : 'gap-2.5 px-3 py-2.5'
            } rounded-xl border border-sky-500/25 bg-sky-500/10 hover:bg-sky-500/15 text-sky-700 dark:text-sky-300 text-xs font-semibold transition-all`}
          >
            <ScanFace className="w-4 h-4 shrink-0" />
            {!compact && <span>Face ID Biometrico</span>}
          </button>

          <SidebarPulseCanvas collapsed={compact} />

          {!isMobile && (
            <button
              type="button"
              onClick={onToggleCollapse}
              data-tooltip={compact ? 'Expandir menu' : 'Colapsar menu'}
              className={`w-full flex items-center ${
                compact ? 'justify-center p-2.5' : 'justify-center gap-2 px-3 py-2.5'
              } rounded-xl border border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-semibold transition-all`}
            >
              {compact ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <>
                  <PanelLeftClose className="w-4 h-4" />
                  <span>Colapsar menu</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <>
      <aside
        className={`hidden lg:block fixed top-0 left-0 bottom-0 z-40 glass border-r border-slate-200/80 dark:border-slate-800/90 transition-all duration-300 ${
          collapsed ? 'w-[84px]' : 'w-[258px]'
        }`}
      >
        {sidebarContent(false)}
      </aside>

      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm"
          onClick={onCloseMobile}
        >
          <motion.aside
            initial={{ x: -280 }}
            animate={{ x: 0 }}
            exit={{ x: -280 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-[272px] h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 shadow-2xl"
          >
            {sidebarContent(true)}
          </motion.aside>
        </div>
      )}
    </>
  )
}

export function MobileMenuButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-tooltip="Abrir menu"
      className="lg:hidden p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200"
    >
      <Menu className="w-5 h-5" />
    </button>
  )
}