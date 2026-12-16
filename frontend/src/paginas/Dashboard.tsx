import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  ArrowRight,
  BarChart3,
  Brain,
  Building2,
  CheckCircle2,
  Clock,
  Coins,
  Database,
  Home,
  Radar,
  Ruler,
  ScanFace,
  Sparkles,
  Trash2,
  TrendingUp,
  Zap,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { api } from '../lib/api'
import { useAuth } from '../context/AuthContext'

interface DashboardResumen {
  estadisticas: {
    total_datasets: number
    total_experimentos: number
    experimentos_activos: number
    rostros_registrados: number
    ultimo_entrenamiento?: string | null
  }
  mercado: {
    total_propiedades: number
    precio_promedio: number
    precio_min: number
    precio_max: number
    area_promedio: number
    precio_m2_promedio: number
    dataset_id: string | null
    dataset_nombre: string | null
  }
  precios_por_zona: Array<{ zona: string; precio_promedio: number; propiedades: number }>
  distribucion_precios: Array<{ rango: string; cantidad: number }>
  mejor_modelo: {
    id: string
    nombre: string
    score: number
    tipo_modelo: string
    columnas_entrada: string[]
    importancia_features: Array<{ feature: string; importancia: number }>
  } | null
  experimentos_recientes: Array<{
    id: string
    nombre: string
    estado: string
    fecha_creacion: string
  }>
}

interface QuickSimResult {
  precio_predicho: number
  confianza: number
  rentabilidad_alquiler: { roi_anual: number; ingreso_mensual: number }
  tiempo_venta: { dias_minimo: number; dias_maximo: number; nivel_demanda: string }
  riesgo_inversion: { nivel_riesgo: string }
}

export default function Dashboard() {
  const { usuario } = useAuth()
  const [resumen, setResumen] = useState<DashboardResumen | null>(null)
  const [cargando, setCargando] = useState(true)
  const [chartTab, setChartTab] = useState<'zonas' | 'distribucion'>('zonas')
  const [eliminando, setEliminando] = useState<string | null>(null)

  const [simArea, setSimArea] = useState(140)
  const [simHab, setSimHab] = useState(3)
  const [simZona, setSimZona] = useState(2)
  const [simLoading, setSimLoading] = useState(false)
  const [simResult, setSimResult] = useState<QuickSimResult | null>(null)

  const cargarResumen = useCallback(async () => {
    try {
      const { data } = await api.get<DashboardResumen>('/api/dashboard/resumen')
      setResumen(data)
    } catch {
    } finally {
      setCargando(false)
    }
  }, [])

  useEffect(() => {
    cargarResumen()
  }, [cargarResumen])

  const ejecutarSimulacion = useCallback(
    async (modelId: string, area: number, hab: number, zona: number) => {
      setSimLoading(true)
      try {
        const { data } = await api.post<QuickSimResult>('/api/prediccion', {
          experimento_id: modelId,
          autocompletar_faltantes: true,
          datos: {
            area_m2: area,
            habitaciones: hab,
            banos: Math.max(1, Math.min(4, Math.round(hab * 0.7))),
            zona,
            ano_construccion: 2018,
            estado_conservacion: 3,
          },
        })
        setSimResult(data)
      } catch {
      } finally {
        setSimLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    if (resumen?.mejor_modelo?.id && !simResult) {
      ejecutarSimulacion(resumen.mejor_modelo.id, simArea, simHab, simZona)
    }
  }, [resumen?.mejor_modelo?.id])

  const eliminarExperimento = async (id: string) => {
    setEliminando(id)
    try {
      await api.delete(`/api/experimentos/${id}`)
      await cargarResumen()
    } finally {
      setEliminando(null)
    }
  }

  const formatMoney = (v: number) =>
    `S/ ${Math.round(v || 0).toLocaleString('es-PE')}`

  const kpis = [
    {
      titulo: 'Precio Promedio',
      valor: formatMoney(resumen?.mercado.precio_promedio || 0),
      detalle: resumen?.mercado.precio_max
        ? `Rango ${formatMoney(resumen.mercado.precio_min)} - ${formatMoney(resumen.mercado.precio_max)}`
        : 'Sin datos cargados',
      icon: Coins,
      bar: 'from-sky-500 to-cyan-400',
      iconTone: 'bg-sky-500/12 text-sky-600 dark:text-sky-400',
    },
    {
      titulo: 'Propiedades Analizadas',
      valor: (resumen?.mercado.total_propiedades || 0).toLocaleString('es-ES'),
      detalle: `${resumen?.estadisticas.total_datasets || 0} dataset(s) activos`,
      icon: Building2,
      bar: 'from-indigo-500 to-violet-500',
      iconTone: 'bg-indigo-500/12 text-indigo-600 dark:text-indigo-400',
    },
    {
      titulo: 'Precision Mejor Modelo',
      valor: resumen?.mejor_modelo ? `${resumen.mejor_modelo.score}%` : 'Sin modelo',
      detalle: resumen?.mejor_modelo
        ? `${resumen.estadisticas.total_experimentos} modelo(s) entrenados`
        : 'Entrena tu primer modelo',
      icon: Brain,
      bar: 'from-emerald-500 to-teal-400',
      iconTone: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400',
    },
    {
      titulo: 'Valor Promedio / m²',
      valor: `${formatMoney(resumen?.mercado.precio_m2_promedio || 0)}/m²`,
      detalle: `Area media ${resumen?.mercado.area_promedio || 0} m²`,
      icon: Ruler,
      bar: 'from-amber-500 to-orange-500',
      iconTone: 'bg-amber-500/12 text-amber-600 dark:text-amber-400',
    },
  ]

  const accesos = [
    { label: 'Datasets', desc: 'CSV y limpieza', to: '/datasets', icon: Database, color: 'from-sky-500 to-cyan-500' },
    { label: 'Entrenar', desc: 'PyTorch y RF', to: '/entrenamiento', icon: Brain, color: 'from-indigo-500 to-violet-500' },
    { label: 'Predecir', desc: 'Valuacion y ROI', to: '/prediccion', icon: Zap, color: 'from-amber-500 to-orange-500' },
    { label: 'Mercado', desc: 'Gangas y score', to: '/analisis-mercado', icon: TrendingUp, color: 'from-emerald-500 to-teal-500' },
    { label: 'Avanzado', desc: 'Clustering y VIF', to: '/analisis-avanzado', icon: Radar, color: 'from-rose-500 to-pink-500' },
    { label: 'Resultados', desc: 'Metricas y curvas', to: '/resultados', icon: BarChart3, color: 'from-purple-500 to-indigo-500' },
  ]

  if (cargando) {
    return (
      <div className="space-y-6">
        <div className="h-44 rounded-3xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-36 rounded-2xl bg-slate-200/60 dark:bg-slate-800/60 animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 h-80 rounded-2xl bg-slate-200/60 dark:bg-slate-800/60 animate-pulse" />
          <div className="lg:col-span-5 h-80 rounded-2xl bg-slate-200/60 dark:bg-slate-800/60 animate-pulse" />
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-7">
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="relative overflow-hidden rounded-3xl p-7 sm:p-9 border border-sky-200/80 dark:border-sky-500/20 bg-gradient-to-br from-white via-sky-50/85 to-indigo-50/90 dark:from-slate-900 dark:via-[#0d1730] dark:to-[#0a1428] shadow-medium"
      >
        <div className="absolute inset-0 bio-grid-bg opacity-50 dark:opacity-35 pointer-events-none" />
        <div className="absolute -top-24 -right-20 w-72 h-72 rounded-full bg-sky-400/20 dark:bg-sky-500/20 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 left-1/3 w-72 h-72 rounded-full bg-indigo-400/15 dark:bg-indigo-500/20 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-7">
          <div className="space-y-3.5 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-sky-500/10 dark:bg-white/10 border border-sky-500/20 dark:border-white/15 text-xs font-semibold text-sky-700 dark:text-sky-200">
              <Sparkles className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400" />
              <span>Hola, {usuario?.nombre || 'Especialista'} · Centro de Inteligencia Inmobiliaria</span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white leading-tight">
              Valuacion predictiva y analitica de mercado en tiempo real
            </h1>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
              Dataset activo <strong className="text-slate-900 dark:text-white">{resumen?.mercado.dataset_nombre || 'casas_nuevo.csv'}</strong> con analitica cacheada, estimador instantaneo y acceso biometrico YuNet + SFace.
            </p>

            <div className="flex flex-wrap gap-3 pt-1">
              <Link to="/prediccion" className="btn-primary">
                <Zap className="w-4 h-4" />
                <span>Prediccion Detallada</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link to="/datasets" className="btn-secondary">
                <Database className="w-4 h-4 text-sky-500" />
                <span>Explorar Datasets</span>
              </Link>
              <Link to="/analisis-mercado" className="btn-secondary">
                <TrendingUp className="w-4 h-4 text-emerald-500" />
                <span>Oportunidades</span>
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 shrink-0 xl:w-[340px]">
            {[
              { label: 'Biometria', value: 'YuNet + SFace', icon: ScanFace },
              { label: 'Motores ML', value: 'PyTorch + RF', icon: Brain },
              { label: 'Persistencia', value: 'SQLite WAL', icon: Database },
              { label: 'Rostros', value: `${resumen?.estadisticas.rostros_registrados || 0} activos`, icon: CheckCircle2 },
            ].map((item) => {
              const Icon = item.icon
              return (
                <div
                  key={item.label}
                  className="p-3.5 rounded-2xl bg-white/80 dark:bg-white/5 border border-slate-200/80 dark:border-white/10 backdrop-blur-md shadow-sm"
                >
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {item.label}
                  </p>
                  <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white mt-1 flex items-center gap-1.5 whitespace-nowrap">
                    <Icon className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>{item.value}</span>
                  </p>
                </div>
              )
            })}
          </div>
        </div>
      </motion.section>

      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        {kpis.map((kpi, idx) => {
          const Icon = kpi.icon
          return (
            <motion.div
              key={kpi.titulo}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.05 }}
              whileHover={{ y: -4 }}
              className="card p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {kpi.titulo}
                </span>
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${kpi.iconTone}`}>
                  <Icon className="w-5 h-5" />
                </div>
              </div>
              <p className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white font-display tracking-tight">
                {kpi.valor}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{kpi.detalle}</p>
              <div className={`h-1.5 rounded-full bg-gradient-to-r ${kpi.bar}`} />
            </motion.div>
          )
        })}
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 card p-6 flex flex-col justify-between">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {chartTab === 'zonas' ? 'Precio Promedio por Zona' : 'Distribucion de Precios'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Datos reales de {resumen?.mercado.dataset_nombre || 'tu dataset'}
              </p>
            </div>
            <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setChartTab('zonas')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  chartTab === 'zonas'
                    ? 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Por Zona
              </button>
              <button
                type="button"
                onClick={() => setChartTab('distribucion')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  chartTab === 'distribucion'
                    ? 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Distribucion
              </button>
            </div>
          </div>

          <div className="h-72 w-full">
            {chartTab === 'zonas' && (resumen?.precios_por_zona.length || 0) > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={resumen?.precios_por_zona}>
                  <defs>
                    <linearGradient id="hpZoneGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#0ea5e9" stopOpacity={0.95} />
                      <stop offset="100%" stopColor="#6366f1" stopOpacity={0.75} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="zona" interval={0} tick={{ fontSize: 11 }} />
                  <YAxis tickFormatter={(v) => `S/ ${Math.round(v / 1000)}k`} />
                  <Tooltip formatter={(val: number) => [`S/ ${val.toLocaleString('es-PE')}`, 'Precio Promedio']} />
                  <Bar dataKey="precio_promedio" fill="url(#hpZoneGrad)" radius={[10, 10, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (resumen?.distribucion_precios.length || 0) > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={resumen?.distribucion_precios}>
                  <defs>
                    <linearGradient id="hpDistGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10b981" stopOpacity={0.5} />
                      <stop offset="100%" stopColor="#10b981" stopOpacity={0.04} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="rango" />
                  <YAxis />
                  <Tooltip />
                  <Area type="monotone" dataKey="cantidad" stroke="#10b981" strokeWidth={2.5} fill="url(#hpDistGrad)" name="Propiedades" />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
                Sube un dataset con columnas zona y precio para visualizar tendencias
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 card p-6 flex flex-col justify-between space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-white flex items-center justify-center shadow-md">
                <Zap className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">Simulador Rapido IA</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {resumen?.mejor_modelo?.nombre || 'Requiere modelo entrenado'}
                </p>
              </div>
            </div>
            {simResult && (
              <span className="badge badge-success">{simResult.confianza}% conf.</span>
            )}
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs font-semibold mb-1.5">
                <span className="text-slate-600 dark:text-slate-300">Superficie</span>
                <span className="font-mono font-bold text-sky-600 dark:text-sky-400">{simArea} m²</span>
              </div>
              <input
                type="range"
                min={45}
                max={320}
                step={5}
                value={simArea}
                onChange={(e) => setSimArea(Number(e.target.value))}
                className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-lg accent-sky-500 cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="flex justify-between text-xs font-semibold mb-1.5">
                  <span className="text-slate-600 dark:text-slate-300">Habitaciones</span>
                  <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{simHab}</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={6}
                  step={1}
                  value={simHab}
                  onChange={(e) => setSimHab(Number(e.target.value))}
                  className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-lg accent-indigo-500 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold mb-1.5">
                  <span className="text-slate-600 dark:text-slate-300">Zona</span>
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">Zona {simZona}</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={5}
                  step={1}
                  value={simZona}
                  onChange={(e) => setSimZona(Number(e.target.value))}
                  className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-lg accent-emerald-500 cursor-pointer"
                />
              </div>
            </div>
          </div>

          {simResult ? (
            <div className="p-4 rounded-2xl bg-gradient-to-br from-sky-50 to-indigo-50 dark:from-sky-500/10 dark:to-indigo-500/10 border border-sky-200/80 dark:border-sky-500/25 space-y-3">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Valor Estimado
                </span>
                <span className="text-2xl font-bold font-display text-slate-900 dark:text-white">
                  {formatMoney(simResult.precio_predicho)}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-sky-200/70 dark:border-slate-700/70 text-center">
                <div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 uppercase">ROI Anual</p>
                  <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                    {simResult.rentabilidad_alquiler.roi_anual.toFixed(1)}%
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 uppercase">Venta Est.</p>
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    {simResult.tiempo_venta.dias_minimo}-{simResult.tiempo_venta.dias_maximo}d
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 uppercase">Riesgo</p>
                  <p className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                    {simResult.riesgo_inversion.nivel_riesgo}
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          <button
            type="button"
            disabled={simLoading || !resumen?.mejor_modelo}
            onClick={() =>
              resumen?.mejor_modelo &&
              ejecutarSimulacion(resumen.mejor_modelo.id, simArea, simHab, simZona)
            }
            className="btn-primary w-full"
          >
            {simLoading ? 'Calculando...' : 'Actualizar Valuacion IA'}
          </button>
        </div>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Factores de Mayor Impacto</h2>
            <Link to="/resultados" className="text-xs font-bold text-primary-600 dark:text-sky-400 hover:underline">
              Ver detalle
            </Link>
          </div>
          {resumen?.mejor_modelo?.importancia_features?.length ? (
            <div className="space-y-3">
              {resumen.mejor_modelo.importancia_features.map((feat) => {
                const pct = Math.min(100, Math.round(feat.importancia * 1000) / 10)
                return (
                  <div key={feat.feature} className="space-y-1">
                    <div className="flex justify-between text-xs font-semibold">
                      <span className="text-slate-700 dark:text-slate-200 capitalize">
                        {feat.feature.replace(/_/g, ' ')}
                      </span>
                      <span className="font-mono text-sky-600 dark:text-sky-400">{pct}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.max(4, pct)}%` }}
                        transition={{ duration: 0.6 }}
                        className="h-full rounded-full bg-gradient-to-r from-sky-500 to-indigo-500"
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
              Entrena un modelo para visualizar la importancia de variables
            </p>
          )}
        </div>

        <div className="lg:col-span-7 card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Clock className="w-5 h-5 text-sky-500" />
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Modelos Recientes</h2>
            </div>
            <Link to="/resultados" className="text-xs font-bold text-primary-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1">
              <span>Ver todos</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
            {(resumen?.experimentos_recientes || []).map((exp) => (
              <div
                key={exp.id}
                className="group flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 hover:border-sky-400/50 transition-all"
              >
                <Link to={`/resultados?experimento=${exp.id}`} className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white flex items-center justify-center shrink-0">
                    <Home className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{exp.nombre}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {new Date(exp.fecha_creacion).toLocaleString('es-ES')}
                    </p>
                  </div>
                </Link>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`badge ${
                      exp.estado === 'completado'
                        ? 'badge-success'
                        : exp.estado === 'entrenando'
                        ? 'badge-warning'
                        : 'badge-error'
                    }`}
                  >
                    {exp.estado}
                  </span>
                  <button
                    type="button"
                    onClick={() => eliminarExperimento(exp.id)}
                    disabled={eliminando === exp.id}
                    data-tooltip="Eliminar modelo"
                    className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 opacity-0 group-hover:opacity-100 transition-all"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        {accesos.map((acc) => {
          const Icon = acc.icon
          return (
            <Link
              key={acc.to}
              to={acc.to}
              className="card p-4 flex flex-col items-center text-center gap-2 hover:-translate-y-1 group"
            >
              <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${acc.color} text-white flex items-center justify-center shadow-md group-hover:scale-110 transition-transform`}>
                <Icon className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-white">{acc.label}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{acc.desc}</p>
              </div>
            </Link>
          )
        })}
      </section>
    </div>
  )
}