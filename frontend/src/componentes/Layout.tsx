import { ReactNode, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  CheckCircle2,
  LogOut,
  Monitor,
  Moon,
  ScanFace,
  Sun,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { ThemeMode, useTheme } from '../hooks/useTheme'
import FaceEnrollModal from './FaceEnrollModal'
import Navegacion, { MobileMenuButton } from './Navegacion'

interface LayoutProps {
  children: ReactNode
}

const TITULOS_RUTA: Record<string, { title: string; subtitle: string }> = {
  '/': { title: 'Dashboard', subtitle: 'Panorama general de datasets y experimentos' },
  '/datasets': { title: 'Datasets', subtitle: 'Gestion de archivos CSV y preprocesamiento' },
  '/entrenamiento': { title: 'Entrenamiento ML', subtitle: 'PyTorch y Random Forest' },
  '/prediccion': { title: 'Prediccion Inmobiliaria', subtitle: 'Valuacion, ROI y riesgo' },
  '/resultados': { title: 'Resultados', subtitle: 'Metricas, curvas y comparacion de modelos' },
  '/analisis-mercado': { title: 'Analisis de Mercado', subtitle: 'Segmentacion, gangas y score de inversion' },
  '/analisis-avanzado': { title: 'Analitica Avanzada', subtitle: 'Clustering, radar, residuales y VIF' },
}

export default function Layout({ children }: LayoutProps) {
  const location = useLocation()
  const { usuario, logout } = useAuth()
  const { mode, setMode } = useTheme()

  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [faceModalOpen, setFaceModalOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  const routeMeta = location.pathname.startsWith('/limpieza')
    ? { title: 'Limpieza de Datos', subtitle: 'Inspeccion estadistica y transformacion CSV' }
    : TITULOS_RUTA[location.pathname] || TITULOS_RUTA['/']

  const initials = (usuario?.nombre || 'HP')
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('')

  const themeOptions: { id: ThemeMode; label: string; icon: JSX.Element }[] = [
    { id: 'light', label: 'Claro', icon: <Sun className="w-3.5 h-3.5" /> },
    { id: 'dark', label: 'Oscuro', icon: <Moon className="w-3.5 h-3.5" /> },
    { id: 'system', label: 'Sistema', icon: <Monitor className="w-3.5 h-3.5" /> },
  ]

  return (
    <div className="min-h-screen hp-shell-bg flex">
      <Navegacion
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((c) => !c)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        onOpenFaceModal={() => setFaceModalOpen(true)}
      />

      <div
        className={`flex-1 min-w-0 flex flex-col transition-all duration-300 ${
          collapsed ? 'lg:pl-[84px]' : 'lg:pl-[258px]'
        }`}
      >
        <header className="sticky top-0 z-30 glass border-b border-slate-200/80 dark:border-slate-800/90">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <MobileMenuButton onClick={() => setMobileOpen(true)} />
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate leading-tight">
                  {routeMeta.title}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate hidden sm:block">
                  {routeMeta.subtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
              <div className="flex items-center p-1 rounded-xl bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80">
                {themeOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMode(opt.id)}
                    data-tooltip={`Modo ${opt.label}`}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      mode === opt.id
                        ? 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {opt.icon}
                    <span className="hidden md:inline">{opt.label}</span>
                  </button>
                ))}
              </div>

              <div ref={menuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((v) => !v)}
                  data-tooltip="Perfil y seguridad biometrica"
                  className="flex items-center gap-2.5 pl-1.5 pr-3 py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-800/80 hover:border-sky-400/60 transition-all"
                >
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-sky-500 to-indigo-600 text-white text-xs font-bold flex items-center justify-center shadow-sm">
                    {initials}
                  </div>
                  <div className="hidden sm:block text-left">
                    <p className="text-xs font-bold text-slate-800 dark:text-white leading-tight max-w-[120px] truncate">
                      {usuario?.nombre}
                    </p>
                    <p className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                      <ScanFace className="w-3 h-3" />
                      {usuario?.face_enrolled ? 'Face ID activo' : 'Sin Face ID'}
                    </p>
                  </div>
                </button>

                <AnimatePresence>
                  {menuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.96 }}
                      transition={{ duration: 0.16 }}
                      className="absolute right-0 mt-2 w-64 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 shadow-2xl p-3 space-y-2 z-50"
                    >
                      <div className="px-2.5 py-2 border-b border-slate-100 dark:border-slate-800">
                        <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {usuario?.nombre}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {usuario?.email}
                        </p>
                        <span className="mt-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                          <CheckCircle2 className="w-3 h-3" />
                          {usuario?.face_enrolled ? 'Rostro vinculado 128-D' : 'Face ID pendiente'}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false)
                          setFaceModalOpen(true)
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-sky-500/15 hover:text-sky-700 dark:hover:text-sky-300 transition-colors"
                      >
                        <ScanFace className="w-4 h-4 text-sky-500" />
                        <span>{usuario?.face_enrolled ? 'Actualizar Face ID' : 'Configurar Face ID'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false)
                          logout()
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors"
                      >
                        <LogOut className="w-4 h-4" />
                        <span>Cerrar sesion</span>
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </header>

        <main className="hp-content flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
          {children}
        </main>
      </div>

      <FaceEnrollModal open={faceModalOpen} onClose={() => setFaceModalOpen(false)} />
    </div>
  )
}