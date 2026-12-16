import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  AlertCircle,
  Brain,
  CheckSquare,
  Database,
  Sliders,
  Target,
  Zap,
} from 'lucide-react'
import { api, getApiError } from '../lib/api'
import type { ConfiguracionEntrenamiento, Dataset } from '../tipos'

export default function Entrenamiento() {
  const navigate = useNavigate()
  const [datasets, setDatasets] = useState<Dataset[]>([])
  const [columnas, setColumnas] = useState<string[]>([])
  const [entrenando, setEntrenando] = useState(false)
  const [error, setError] = useState<string>('')
  const [config, setConfig] = useState<ConfiguracionEntrenamiento>({
    dataset_id: '',
    columnas_entrada: [],
    columna_objetivo: '',
    tipo_modelo: 'regresion',
    tasa_aprendizaje: 0.001,
    epocas: 100,
    tamano_lote: 32,
    validacion_split: 0.2,
  })

  useEffect(() => {
    cargarDatasets()
  }, [])

  const cargarDatasets = async () => {
    try {
      const { data } = await api.get('/api/datasets')
      const lista = Array.isArray(data) ? data : []
      setDatasets(lista)
      if (lista.length > 0 && !config.dataset_id) {
        seleccionarDataset(lista[0].id)
      }
    } catch (err) {
      setError(getApiError(err, 'Error al cargar datasets'))
    }
  }

  const seleccionarDataset = async (datasetId: string) => {
    setConfig((prev) => ({ ...prev, dataset_id: datasetId, columnas_entrada: [], columna_objetivo: '' }))
    setColumnas([])
    setError('')
    if (!datasetId) return

    try {
      const { data } = await api.get(`/api/datasets/${datasetId}/columnas`)
      const names = (data || []).map((c: { nombre: string }) => c.nombre)
      setColumnas(names)
      if (names.includes('precio')) {
        setConfig((prev) => ({
          ...prev,
          dataset_id: datasetId,
          columna_objetivo: 'precio',
          columnas_entrada: names.filter((n: string) => n !== 'precio'),
        }))
      }
    } catch (err) {
      setError(getApiError(err, 'Error al cargar columnas del dataset'))
    }
  }

  const iniciarEntrenamiento = async () => {
    setError('')
    if (!config.dataset_id) {
      setError('Debe seleccionar un dataset')
      return
    }
    if (config.columnas_entrada.length === 0) {
      setError('Debe seleccionar al menos una columna de entrada')
      return
    }
    if (!config.columna_objetivo) {
      setError('Debe seleccionar una columna objetivo')
      return
    }
    if (config.columnas_entrada.includes(config.columna_objetivo)) {
      setError('La columna objetivo no puede estar en las columnas de entrada')
      return
    }

    setEntrenando(true)
    try {
      const { data } = await api.post('/api/entrenamientos', config)
      navigate(`/resultados?experimento=${data.id}`)
    } catch (err) {
      setError(getApiError(err, 'Error al iniciar el entrenamiento'))
      setEntrenando(false)
    }
  }

  const toggleColumnaEntrada = (columna: string) => {
    const nuevas = config.columnas_entrada.includes(columna)
      ? config.columnas_entrada.filter((c) => c !== columna)
      : [...config.columnas_entrada, columna]
    setConfig({ ...config, columnas_entrada: nuevas })
  }

  const seleccionarTodasColumnas = () => {
    setConfig({
      ...config,
      columnas_entrada: columnas.filter((col) => col !== config.columna_objetivo),
    })
  }

  return (
    <div className="space-y-7">
      <div>
        <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white">
          Entrenar Modelo de Prediccion
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Configura hiperparametros y variables para entrenar modelos Random Forest o PyTorch
        </p>
      </div>

      {error && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 flex items-center gap-2.5 text-sm font-semibold text-rose-700 dark:text-rose-300"
        >
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </motion.div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-6">
          <div className="card p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-500 to-cyan-500 flex items-center justify-center text-white shadow-md">
                <Database className="w-5 h-5" />
              </div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Dataset de Propiedades</h2>
            </div>
            <select
              value={config.dataset_id}
              onChange={(e) => seleccionarDataset(e.target.value)}
              className="input-field"
            >
              <option value="">Seleccionar dataset</option>
              {datasets.map((ds) => (
                <option key={ds.id} value={ds.id}>
                  {ds.nombre} ({ds.filas.toLocaleString()} filas)
                </option>
              ))}
            </select>
          </div>

          {columnas.length > 0 && (
            <div className="card p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-500 flex items-center justify-center text-white shadow-md">
                    <CheckSquare className="w-5 h-5" />
                  </div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">Caracteristicas de Entrada</h2>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={seleccionarTodasColumnas}
                    className="px-3 py-1.5 text-xs bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-semibold transition-colors"
                  >
                    Todas
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfig({ ...config, columnas_entrada: [] })}
                    className="btn-secondary px-3 py-1.5 text-xs"
                  >
                    Ninguna
                  </button>
                </div>
              </div>

              <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                {columnas.map((col) => (
                  <label
                    key={col}
                    className="flex items-center gap-3 cursor-pointer p-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/70 rounded-xl transition-colors"
                  >
                    <input
                      type="checkbox"
                      checked={config.columnas_entrada.includes(col)}
                      onChange={() => toggleColumnaEntrada(col)}
                      disabled={col === config.columna_objetivo}
                      className="w-4 h-4 text-primary-600 rounded focus:ring-primary-500"
                    />
                    <span
                      className={`text-sm font-medium ${
                        col === config.columna_objetivo
                          ? 'text-slate-400 line-through'
                          : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {col}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {columnas.length > 0 && (
            <div className="card p-6 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-500 flex items-center justify-center text-white shadow-md">
                  <Target className="w-5 h-5" />
                </div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">Variable Objetivo</h2>
              </div>
              <select
                value={config.columna_objetivo}
                onChange={(e) => {
                  const target = e.target.value
                  setConfig({
                    ...config,
                    columna_objetivo: target,
                    columnas_entrada: config.columnas_entrada.filter((c) => c !== target),
                  })
                }}
                className="input-field"
              >
                <option value="">Seleccionar variable objetivo</option>
                {columnas.map((col) => (
                  <option key={col} value={col}>
                    {col}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="space-y-6">
          <div className="card p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 flex items-center justify-center text-white shadow-md">
                <Brain className="w-5 h-5" />
              </div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Tipo de Modelo</h2>
            </div>

            <div className="space-y-3">
              {[
                {
                  id: 'regresion',
                  title: 'Regresion (Random Forest)',
                  desc: 'Rapido, robusto ante outliers e ideal para valuacion tabular',
                },
                {
                  id: 'red_neuronal',
                  title: 'Red Neuronal Profunda (PyTorch)',
                  desc: 'Arquitectura MLP con curvas de perdida por epoca',
                },
              ].map((opt) => (
                <label
                  key={opt.id}
                  className={`flex items-start gap-3 cursor-pointer p-4 rounded-2xl border-2 transition-all ${
                    config.tipo_modelo === opt.id
                      ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-500/10'
                      : 'border-slate-200 dark:border-slate-700 hover:border-sky-400/50'
                  }`}
                >
                  <input
                    type="radio"
                    name="tipo_modelo"
                    value={opt.id}
                    checked={config.tipo_modelo === opt.id}
                    onChange={(e) => setConfig({ ...config, tipo_modelo: e.target.value as ConfiguracionEntrenamiento['tipo_modelo'] })}
                    className="mt-1 w-4 h-4 text-primary-600"
                  />
                  <div>
                    <span className="font-bold text-sm text-slate-800 dark:text-white block">
                      {opt.title}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">{opt.desc}</span>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div className="card p-6 space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-rose-500 to-pink-500 flex items-center justify-center text-white shadow-md">
                <Sliders className="w-5 h-5" />
              </div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Hiperparametros</h2>
            </div>

            {config.tipo_modelo === 'red_neuronal' ? (
              <>
                <div>
                  <div className="flex justify-between items-center mb-2">
                    <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Tasa de Aprendizaje
                    </label>
                    <span className="badge badge-info font-mono">{config.tasa_aprendizaje}</span>
                  </div>
                  <input
                    type="range"
                    min="0.0005"
                    max="0.05"
                    step="0.0005"
                    value={config.tasa_aprendizaje}
                    onChange={(e) => setConfig({ ...config, tasa_aprendizaje: parseFloat(e.target.value) })}
                    className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-lg accent-sky-500 cursor-pointer"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                      Epocas
                    </label>
                    <input
                      type="number"
                      value={config.epocas}
                      onChange={(e) => setConfig({ ...config, epocas: parseInt(e.target.value, 10) || 20 })}
                      className="input-field"
                      min="10"
                      max="300"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                      Tamano de Lote
                    </label>
                    <input
                      type="number"
                      value={config.tamano_lote}
                      onChange={(e) => setConfig({ ...config, tamano_lote: parseInt(e.target.value, 10) || 16 })}
                      className="input-field"
                      min="8"
                      max="256"
                    />
                  </div>
                </div>
              </>
            ) : (
              <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-500/10 border border-sky-200/80 dark:border-sky-500/20 text-xs text-sky-700 dark:text-sky-300 font-medium">
                Random Forest utiliza 100 arboles balanceados y codificacion semantica automatica para variables categoricas.
              </div>
            )}

            <div>
              <div className="flex justify-between items-center mb-2">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Split de Validacion
                </label>
                <span className="badge badge-success font-mono">
                  {(config.validacion_split * 100).toFixed(0)}%
                </span>
              </div>
              <input
                type="range"
                min="0.1"
                max="0.4"
                step="0.05"
                value={config.validacion_split}
                onChange={(e) => setConfig({ ...config, validacion_split: parseFloat(e.target.value) })}
                className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-lg accent-emerald-500 cursor-pointer"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={iniciarEntrenamiento}
            disabled={entrenando || !config.dataset_id || config.columnas_entrada.length === 0 || !config.columna_objetivo}
            className="w-full btn-primary py-3.5 text-base"
          >
            {entrenando ? (
              <>
                <span className="w-5 h-5 rounded-full border-2 border-white border-t-transparent animate-spin" />
                <span>Entrenando modelo...</span>
              </>
            ) : (
              <>
                <Zap className="w-5 h-5" />
                <span>Iniciar Entrenamiento</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}