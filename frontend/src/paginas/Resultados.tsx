import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertTriangle,
  BarChart3,
  Brain,
  Clock,
  Layers,
  Trash2,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { api } from '../lib/api'
import type { Experimento, MetricasEpoca } from '../tipos'

export default function Resultados() {
  const [searchParams, setSearchParams] = useSearchParams()
  const experimentoId = searchParams.get('experimento')
  const [experimento, setExperimento] = useState<Experimento | null>(null)
  const [metricas, setMetricas] = useState<MetricasEpoca[]>([])
  const [experimentos, setExperimentos] = useState<Experimento[]>([])
  const [vistaActiva, setVistaActiva] = useState<'metricas' | 'comparacion' | 'avanzado'>('metricas')
  const [eliminando, setEliminando] = useState<string | null>(null)
  const [modalEliminar, setModalEliminar] = useState<Experimento | null>(null)

  useEffect(() => {
    cargarTodosExperimentos()
  }, [])

  useEffect(() => {
    if (experimentoId) {
      cargarExperimento(experimentoId)
    }
  }, [experimentoId])

  const cargarExperimento = async (id: string) => {
    try {
      const { data } = await api.get(`/api/experimentos/${id}`)
      setExperimento(data)
      setMetricas(data.metricas_por_epoca || [])
    } catch {
    }
  }

  const cargarTodosExperimentos = async () => {
    try {
      const { data } = await api.get('/api/experimentos')
      const lista = data || []
      setExperimentos(lista)
      if (!experimentoId && lista.length > 0) {
        cargarExperimento(lista[0].id)
      }
    } catch {
    }
  }

  const eliminarExperimento = async () => {
    if (!modalEliminar) return
    setEliminando(modalEliminar.id)
    try {
      await api.delete(`/api/experimentos/${modalEliminar.id}`)
      if (experimento?.id === modalEliminar.id) {
        setExperimento(null)
        setMetricas([])
        setSearchParams({})
      }
      setModalEliminar(null)
      await cargarTodosExperimentos()
    } finally {
      setEliminando(null)
    }
  }

  const prepararDatosROC = () => {
    if (!experimento?.curva_roc) return []
    const { fpr, tpr } = experimento.curva_roc
    return fpr.map((f, i) => ({
      fpr: Number(f.toFixed(4)),
      tpr: Number(tpr[i].toFixed(4)),
      referencia: Number(f.toFixed(4)),
    }))
  }

  const prepararDatosPrediccionesVsReales = () => {
    if (!experimento?.predicciones_vs_reales?.length) return []
    const datos = experimento.predicciones_vs_reales.map((p) => ({
      real: Number(p.real.toFixed(2)),
      prediccion: Number(p.prediccion.toFixed(2)),
    }))
    const minVal = Math.min(...datos.map((d) => Math.min(d.real, d.prediccion)))
    const maxVal = Math.max(...datos.map((d) => Math.max(d.real, d.prediccion)))
    datos.push({ real: minVal, prediccion: minVal }, { real: maxVal, prediccion: maxVal })
    return datos
  }

  const prepararDatosDistribucionErrores = () => {
    if (!experimento?.distribucion_errores?.length) return []
    const errores = experimento.distribucion_errores
    const min = Math.min(...errores)
    const max = Math.max(...errores)
    const bins = 12
    const step = (max - min) / bins || 1
    const histogram: { rango: string; frecuencia: number }[] = []
    for (let i = 0; i < bins; i++) {
      const inicio = min + i * step
      const fin = inicio + step
      const count = errores.filter((e) => e >= inicio && e < fin).length
      if (count > 0) histogram.push({ rango: inicio.toFixed(0), frecuencia: count })
    }
    return histogram
  }

  const prepararComparacionModelos = () =>
    experimentos
      .filter((e) => e.metricas && e.estado === 'completado')
      .map((e) => {
        const esClasificacion = e.metricas.precision !== undefined
        return {
          nombre: e.nombre.substring(0, 16),
          metricaPrincipal: esClasificacion
            ? Number(((e.metricas.precision || 0) * 100).toFixed(2))
            : Number(((e.metricas.r2_score || 0) * 100).toFixed(2)),
          tiempo: e.tiempo_por_epoca
            ? Number(e.tiempo_por_epoca.reduce((a, b) => a + b, 0).toFixed(2))
            : 0,
        }
      })

  const prepararDatosRadar = () => {
    if (!experimento?.metricas) return []
    const m = experimento.metricas
    if (m.precision !== undefined) {
      return [
        { metrica: 'Precision', valor: Number(((m.precision || 0) * 100).toFixed(2)) },
        { metrica: 'Recall', valor: Number(((m.recall || 0) * 100).toFixed(2)) },
        { metrica: 'F1-Score', valor: Number(((m.f1_score || 0) * 100).toFixed(2)) },
        { metrica: 'AUC', valor: Number(((experimento.curva_roc?.auc || 0) * 100).toFixed(2)) },
      ]
    }
    const r2Norm = Number(Math.max(0, Math.min(100, (m.r2_score || 0) * 100)).toFixed(2))
    const mseInv = m.mse ? Number(Math.max(0, 100 - Math.min(100, Math.log10(m.mse + 1) * 10)).toFixed(2)) : 50
    return [
      { metrica: 'R2 Score', valor: r2Norm },
      { metrica: 'Ajuste', valor: mseInv },
      { metrica: 'Estabilidad', valor: 85 },
    ]
  }

  const formatearMetrica = (clave: string, valor: unknown): string => {
    if (valor === null || valor === undefined) return 'N/A'
    if (typeof valor === 'number') {
      if (clave.includes('r2') || clave.includes('precision') || clave.includes('recall') || clave.includes('f1')) {
        return `${(valor * 100).toFixed(2)}%`
      }
      if (Math.abs(valor) >= 1000) {
        return Math.round(valor).toLocaleString('es-ES')
      }
      return valor.toFixed(4)
    }
    if (typeof valor === 'object') return JSON.stringify(valor)
    return String(valor)
  }

  const tabs: { id: 'metricas' | 'avanzado' | 'comparacion'; label: string }[] = [
    { id: 'metricas', label: 'Metricas' },
    { id: 'avanzado', label: 'Avanzado' },
    { id: 'comparacion', label: 'Comparacion' },
  ]

  return (
    <div className="space-y-7">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white">
            Analisis de Resultados
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Evaluacion de rendimiento, importancia de variables y comparativa historica
          </p>
        </div>

        <div className="inline-flex p-1 rounded-2xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setVistaActiva(t.id)}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                vistaActiva === t.id
                  ? 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white shadow-md'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {experimento && vistaActiva === 'metricas' && (
        <div className="space-y-6">
          <div className="card p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold text-slate-900 dark:text-white">{experimento.nombre}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  {new Date(experimento.fecha_creacion).toLocaleString('es-ES')}
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                <span
                  className={`badge ${
                    experimento.estado === 'completado'
                      ? 'badge-success'
                      : experimento.estado === 'entrenando'
                      ? 'badge-warning'
                      : 'badge-error'
                  }`}
                >
                  {experimento.estado}
                </span>
                <button
                  type="button"
                  onClick={() => setModalEliminar(experimento)}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 inline-flex items-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                  Eliminar
                </button>
              </div>
            </div>

            {experimento.metricas && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {Object.entries(experimento.metricas)
                  .filter(
                    ([clave]) =>
                      ![
                        'matriz_confusion',
                        'curva_roc',
                        'importancia_features',
                        'distribucion_errores',
                        'predicciones_vs_reales',
                        'tiempo_por_epoca',
                      ].includes(clave)
                  )
                  .map(([clave, valor]) => (
                    <div
                      key={clave}
                      className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80"
                    >
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {String(clave).replace(/_/g, ' ')}
                      </p>
                      <p className="text-2xl font-bold text-slate-900 dark:text-white font-mono mt-1.5">
                        {formatearMetrica(clave, valor)}
                      </p>
                    </div>
                  ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {metricas.length > 1 && (
              <div className="card p-6">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-5">Curva de Perdida</h3>
                <ResponsiveContainer width="100%" height={290}>
                  <LineChart data={metricas}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="epoca" />
                    <YAxis />
                    <Tooltip />
                    <Legend />
                    <Line type="monotone" dataKey="perdida_entrenamiento" stroke="#0ea5e9" name="Entrenamiento" strokeWidth={2.5} dot={false} />
                    <Line type="monotone" dataKey="perdida_validacion" stroke="#f59e0b" name="Validacion" strokeWidth={2.5} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}

            {metricas.length > 1 && metricas[0]?.precision_entrenamiento !== undefined && (
              <div className="card p-6">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-5">Curva de Precision</h3>
                <ResponsiveContainer width="100%" height={290}>
                  <LineChart data={metricas}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="epoca" />
                    <YAxis domain={[0, 1]} />
                    <Tooltip />
                    <Legend />
                    <Line type="monotone" dataKey="precision_entrenamiento" stroke="#10b981" name="Entrenamiento" strokeWidth={2.5} dot={false} />
                    <Line type="monotone" dataKey="precision_validacion" stroke="#ef4444" name="Validacion" strokeWidth={2.5} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}

            {experimento.importancia_features && experimento.importancia_features.length > 0 && (
              <div className="card p-6">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-5">Importancia de Variables</h3>
                <ResponsiveContainer width="100%" height={290}>
                  <BarChart data={experimento.importancia_features.slice(0, 10)} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis type="number" />
                    <YAxis dataKey="feature" type="category" width={120} />
                    <Tooltip />
                    <Bar dataKey="importancia" fill="#ec4899" radius={[0, 8, 8, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            {experimento.predicciones_vs_reales && experimento.predicciones_vs_reales.length > 0 && (
              <div className="card p-6">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-5">Predicciones vs Reales</h3>
                <ResponsiveContainer width="100%" height={290}>
                  <ScatterChart>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="real" name="Real" type="number" />
                    <YAxis dataKey="prediccion" name="Prediccion" type="number" />
                    <Tooltip cursor={{ strokeDasharray: '3 3' }} />
                    <Legend />
                    <Scatter data={prepararDatosPrediccionesVsReales()} fill="#14b8a6" name="Predicciones" />
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
            )}

            {experimento.tiempo_por_epoca && experimento.tiempo_por_epoca.length > 1 && (
              <div className="card p-6">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-5">Tiempo por Epoca</h3>
                <ResponsiveContainer width="100%" height={290}>
                  <BarChart data={experimento.tiempo_por_epoca.map((t, i) => ({ epoca: i + 1, tiempo: Number(t.toFixed(4)) }))}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="epoca" />
                    <YAxis />
                    <Tooltip />
                    <Bar dataKey="tiempo" fill="#8b5cf6" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      )}

      {experimento && vistaActiva === 'avanzado' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {experimento.curva_roc && (
            <div className="card p-6">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-5">
                Curva ROC (AUC: {experimento.curva_roc.auc.toFixed(3)})
              </h3>
              <ResponsiveContainer width="100%" height={290}>
                <LineChart data={prepararDatosROC()}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="fpr" domain={[0, 1]} />
                  <YAxis domain={[0, 1]} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="tpr" stroke="#6366f1" strokeWidth={2.5} dot={false} name="Curva ROC" />
                  <Line type="monotone" dataKey="referencia" stroke="#94a3b8" strokeDasharray="5 5" dot={false} name="Referencia" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}

          {experimento.predicciones_vs_reales && experimento.predicciones_vs_reales.length > 0 && (
            <div className="card p-6">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-5">Predicciones vs Reales</h3>
              <ResponsiveContainer width="100%" height={290}>
                <ScatterChart>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="real" name="Real" type="number" />
                  <YAxis dataKey="prediccion" name="Prediccion" type="number" />
                  <Tooltip cursor={{ strokeDasharray: '3 3' }} />
                  <Legend />
                  <Scatter data={prepararDatosPrediccionesVsReales()} fill="#14b8a6" name="Predicciones" />
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          )}

          {experimento.distribucion_errores && experimento.distribucion_errores.length > 0 && (
            <div className="card p-6">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-5">Distribucion de Errores</h3>
              <ResponsiveContainer width="100%" height={290}>
                <BarChart data={prepararDatosDistribucionErrores()}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="rango" />
                  <YAxis />
                  <Tooltip />
                  <Bar dataKey="frecuencia" fill="#f97316" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {experimento.metricas && (
            <div className="card p-6">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-5">Radar de Metricas</h3>
              <ResponsiveContainer width="100%" height={290}>
                <RadarChart data={prepararDatosRadar()}>
                  <PolarGrid />
                  <PolarAngleAxis dataKey="metrica" />
                  <PolarRadiusAxis domain={[0, 100]} />
                  <Radar dataKey="valor" stroke="#8b5cf6" fill="#8b5cf6" fillOpacity={0.5} name="Rendimiento %" />
                  <Tooltip />
                  <Legend />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      )}

      {vistaActiva === 'comparacion' && (
        <div className="space-y-6">
          <div className="card p-6 sm:p-8">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-6 flex items-center gap-2.5">
              <BarChart3 className="w-5 h-5 text-sky-500" />
              Comparacion de Modelos
            </h2>
            {prepararComparacionModelos().length > 0 ? (
              <ResponsiveContainer width="100%" height={360}>
                <BarChart data={prepararComparacionModelos()}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="nombre" />
                  <YAxis domain={[0, 100]} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="metricaPrincipal" fill="#0ea5e9" name="Precision / R2 (%)" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <p className="text-center py-10 text-sm text-slate-500 dark:text-slate-400">
                No hay experimentos completados para comparar
              </p>
            )}
          </div>

          {prepararComparacionModelos().length > 0 && (
            <div className="card p-6 sm:p-8">
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-6">Tiempo de Entrenamiento</h2>
              <ResponsiveContainer width="100%" height={280}>
                <AreaChart data={prepararComparacionModelos()}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="nombre" />
                  <YAxis />
                  <Tooltip />
                  <Legend />
                  <Area type="monotone" dataKey="tiempo" stroke="#10b981" fill="#10b981" fillOpacity={0.35} name="Tiempo (s)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      )}

      <div className="card p-6 sm:p-8">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-white shadow-md">
            <Layers className="w-5 h-5" />
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">Todos los Experimentos</h2>
        </div>

        <div className="space-y-3">
          {experimentos.map((exp) => (
            <div
              key={exp.id}
              onClick={() => {
                cargarExperimento(exp.id)
                setSearchParams({ experimento: exp.id })
              }}
              className={`group flex items-center justify-between gap-4 p-4 rounded-2xl cursor-pointer border transition-all ${
                experimento?.id === exp.id
                  ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-500/10'
                  : 'border-slate-200/70 dark:border-slate-700/70 bg-slate-50 dark:bg-slate-800/60 hover:border-sky-400/50'
              }`}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white flex items-center justify-center shrink-0">
                  <Brain className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-sm text-slate-900 dark:text-white truncate">{exp.nombre}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {new Date(exp.fecha_creacion).toLocaleString('es-ES')}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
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
                  onClick={(e) => {
                    e.stopPropagation()
                    setModalEliminar(exp)
                  }}
                  data-tooltip="Eliminar experimento"
                  className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 opacity-0 group-hover:opacity-100 transition-all"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}

          {experimentos.length === 0 && (
            <p className="text-center py-10 text-sm text-slate-500 dark:text-slate-400">
              Aun no hay experimentos entrenados. Dirigete a Entrenar para crear el primero.
            </p>
          )}
        </div>
      </div>

      <AnimatePresence>
        {modalEliminar && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setModalEliminar(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl p-7 max-w-md w-full shadow-2xl space-y-5"
            >
              <div className="w-14 h-14 rounded-2xl bg-rose-500/15 flex items-center justify-center mx-auto text-rose-500">
                <AlertTriangle className="w-7 h-7" />
              </div>
              <div className="text-center space-y-1.5">
                <h3 className="text-xl font-bold text-slate-900 dark:text-white">Eliminar experimento</h3>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Se eliminara <strong className="text-slate-900 dark:text-white">{modalEliminar.nombre}</strong> de forma permanente.
                </p>
              </div>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setModalEliminar(null)}
                  disabled={eliminando !== null}
                  className="btn-secondary flex-1"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={eliminarExperimento}
                  disabled={eliminando !== null}
                  className="btn-danger flex-1"
                >
                  {eliminando ? 'Eliminando...' : 'Eliminar'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}