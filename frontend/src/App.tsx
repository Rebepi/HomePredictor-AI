import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import GlobalTooltip from './componentes/GlobalTooltip'
import Layout from './componentes/Layout'
import { AuthProvider, useAuth } from './context/AuthContext'

const Login = lazy(() => import('./paginas/Login'))
const Dashboard = lazy(() => import('./paginas/Dashboard'))
const Datasets = lazy(() => import('./paginas/Datasets'))
const Limpieza = lazy(() => import('./paginas/Limpieza'))
const Entrenamiento = lazy(() => import('./paginas/Entrenamiento'))
const Resultados = lazy(() => import('./paginas/Resultados'))
const Prediccion = lazy(() => import('./paginas/Prediccion'))
const AnalisisMercado = lazy(() => import('./paginas/AnalisisMercado'))
const AnalisisAvanzado = lazy(() => import('./paginas/AnalisisAvanzado'))

function RouteFallback() {
  return (
    <div className="space-y-6 py-4">
      <div className="h-36 rounded-3xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="h-40 rounded-2xl bg-slate-200/60 dark:bg-slate-800/60 animate-pulse" />
        <div className="h-40 rounded-2xl bg-slate-200/60 dark:bg-slate-800/60 animate-pulse" />
        <div className="h-40 rounded-2xl bg-slate-200/60 dark:bg-slate-800/60 animate-pulse" />
      </div>
    </div>
  )
}

function AnimatedRoutes() {
  const location = useLocation()

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={location.pathname}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -6 }}
        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      >
        <Suspense fallback={<RouteFallback />}>
          <Routes location={location}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/datasets" element={<Datasets />} />
            <Route path="/limpieza/:id" element={<Limpieza />} />
            <Route path="/entrenamiento" element={<Entrenamiento />} />
            <Route path="/resultados" element={<Resultados />} />
            <Route path="/prediccion" element={<Prediccion />} />
            <Route path="/analisis-mercado" element={<AnalisisMercado />} />
            <Route path="/analisis-avanzado" element={<AnalisisAvanzado />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </motion.div>
    </AnimatePresence>
  )
}

function AppGate() {
  const { usuario, cargando } = useAuth()

  if (cargando) {
    return (
      <div className="min-h-screen hp-shell-bg flex flex-col items-center justify-center gap-4">
        <div className="relative w-12 h-12">
          <div className="absolute inset-0 rounded-full border-4 border-sky-500/20" />
          <div className="absolute inset-0 rounded-full border-4 border-sky-500 border-t-transparent animate-spin" />
        </div>
        <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
          Iniciando Home Predictor...
        </p>
      </div>
    )
  }

  if (!usuario) {
    return (
      <Suspense fallback={<div className="min-h-screen hp-shell-bg" />}>
        <Login />
      </Suspense>
    )
  }

  return (
    <Layout>
      <AnimatedRoutes />
    </Layout>
  )
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <GlobalTooltip />
        <AppGate />
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App