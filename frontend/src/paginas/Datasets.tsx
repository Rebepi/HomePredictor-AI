import { ChangeEvent, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Columns,
  Database,
  Home,
  Radar,
  Trash2,
  TrendingUp,
  UploadCloud,
} from 'lucide-react'
import { api, getApiError } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import type { Dataset } from '../tipos'

export default function Datasets() {
  const { usuario } = useAuth()
  const [datasets, setDatasets] = useState<Dataset[]>([])
  const [cargando, setCargando] = useState(true)
  const [subiendo, setSubiendo] = useState(false)
  const [eliminando, setEliminando] = useState<string | null>(null)
  const [modalEliminar, setModalEliminar] = useState<Dataset | null>(null)
  const [error, setError] = useState<string | null>(null)
  const navigate = useNavigate()

  useEffect(() => {
    cargarDatasets()
  }, [])

  const cargarDatasets = async () => {
    setCargando(true)
    try {
      const { data } = await api.get('/api/datasets')
      setDatasets(data || [])
    } catch (err) {
      setError(getApiError(err, 'No se pudieron cargar los datasets'))
    } finally {
      setCargando(false)
    }
  }

  const subirArchivo = async (e: ChangeEvent<HTMLInputElement>) => {
    const archivo = e.target.files?.[0]
    e.target.value = ''
    if (!archivo) return

    setSubiendo(true)
    setError(null)
    try {
      const formData = new FormData()
      formData.append('archivo', archivo)
      formData.append('nombre', archivo.name)
      if (usuario?.id) {
        formData.append('usuario_id', usuario.id)
      }
      await api.post('/api/datasets/subir', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      await cargarDatasets()
    } catch (err) {
      setError(getApiError(err, 'Error al subir archivo CSV'))
    } finally {
      setSubiendo(false)
    }
  }

  const eliminarDataset = async () => {
    if (!modalEliminar) return
    setEliminando(modalEliminar.id)
    setError(null)
    try {
      await api.delete(`/api/datasets/${modalEliminar.id}`)
      setModalEliminar(null)
      await cargarDatasets()
    } catch (err) {
      setError(getApiError(err, 'No se pudo eliminar el dataset'))
    } finally {
      setEliminando(null)
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white">
            Datasets de Propiedades
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Sube archivos CSV, limpia datos faltantes y lanza analisis de mercado o estadistica avanzada
          </p>
        </div>

        <label className="btn-primary cursor-pointer shrink-0">
          <UploadCloud className="w-4 h-4" />
          <span>{subiendo ? 'Subiendo CSV...' : 'Subir Dataset CSV'}</span>
          <input
            type="file"
            accept=".csv"
            onChange={subirArchivo}
            className="hidden"
            disabled={subiendo}
          />
        </label>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-sm font-semibold text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {cargando ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((n) => (
            <div key={n} className="card p-6 h-80 animate-pulse bg-slate-100/70 dark:bg-slate-800/50" />
          ))}
        </div>
      ) : datasets.length === 0 ? (
        <div className="card p-14 text-center space-y-4">
          <div className="w-20 h-20 mx-auto rounded-3xl bg-sky-500/10 flex items-center justify-center text-sky-500">
            <Database className="w-10 h-10" />
          </div>
          <h3 className="text-2xl font-bold text-slate-900 dark:text-white">No hay datasets registrados</h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Sube tu primer archivo CSV con propiedades inmobiliarias para empezar a limpiar, analizar y entrenar modelos.
          </p>
          <label className="btn-primary inline-flex cursor-pointer">
            <UploadCloud className="w-4 h-4" />
            <span>Subir primer CSV</span>
            <input type="file" accept=".csv" onChange={subirArchivo} className="hidden" disabled={subiendo} />
          </label>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {datasets.map((dataset, index) => (
            <motion.div
              key={dataset.id}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.05 }}
              whileHover={{ y: -4 }}
              className="card p-6 group relative flex flex-col justify-between"
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  setModalEliminar(dataset)
                }}
                data-tooltip="Eliminar dataset"
                className="absolute top-4 right-4 p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 transition-all opacity-0 group-hover:opacity-100 z-10"
              >
                <Trash2 className="w-4 h-4" />
              </button>

              <div>
                <div className="flex items-center justify-between mb-5">
                  <div
                    className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${
                      dataset.es_limpio ? 'from-emerald-500 to-teal-500' : 'from-sky-500 to-indigo-600'
                    } flex items-center justify-center text-white shadow-lg`}
                  >
                    {dataset.es_limpio ? <CheckCircle2 className="w-6 h-6" /> : <Home className="w-6 h-6" />}
                  </div>

                  <div className="flex items-center gap-2 pr-8">
                    <span className={`badge ${dataset.es_limpio ? 'badge-success' : 'badge-info'}`}>
                      {dataset.es_limpio ? 'Limpio' : 'Original'}
                    </span>
                  </div>
                </div>

                <h3
                  onClick={() => navigate(`/limpieza/${dataset.id}`)}
                  className="text-lg font-bold text-slate-900 dark:text-white mb-4 truncate cursor-pointer group-hover:text-primary-600 dark:group-hover:text-sky-400 transition-colors"
                >
                  {dataset.nombre}
                </h3>

                <div className="space-y-2.5 mb-5">
                  <div className="flex items-center justify-between py-2 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70">
                    <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <Home className="w-3.5 h-3.5 text-sky-500" />
                      Propiedades
                    </span>
                    <span className="text-sm font-bold text-slate-900 dark:text-white font-mono">
                      {dataset.filas.toLocaleString()}
                    </span>
                  </div>

                  <div className="flex items-center justify-between py-2 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70">
                    <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <Columns className="w-3.5 h-3.5 text-indigo-500" />
                      Atributos
                    </span>
                    <span className="text-sm font-bold text-slate-900 dark:text-white font-mono">
                      {dataset.columnas}
                    </span>
                  </div>

                  <div className="flex items-center justify-between py-2 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70">
                    <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <Calendar className="w-3.5 h-3.5 text-emerald-500" />
                      Cargado
                    </span>
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      {new Date(dataset.fecha_subida).toLocaleDateString('es-ES')}
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => navigate(`/limpieza/${dataset.id}`)}
                  className="btn-primary w-full py-2.5"
                >
                  <span>Explorar y Limpiar</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <Link
                    to={`/analisis-mercado?dataset=${dataset.id}`}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 transition-all"
                  >
                    <TrendingUp className="w-3.5 h-3.5" />
                    <span>Mercado</span>
                  </Link>
                  <Link
                    to={`/analisis-avanzado?dataset=${dataset.id}`}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20 transition-all"
                  >
                    <Radar className="w-3.5 h-3.5" />
                    <span>Avanzado</span>
                  </Link>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      )}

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
                <h3 className="text-xl font-bold text-slate-900 dark:text-white">Eliminar dataset</h3>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Se eliminara <strong className="text-slate-900 dark:text-white">{modalEliminar.nombre}</strong> y los modelos entrenados asociados.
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
                  onClick={eliminarDataset}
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