import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, ScanFace, X } from 'lucide-react'
import FaceMeshScanner from './FaceMeshScanner'
import { useAuth } from '../context/AuthContext'
import { getApiError } from '../lib/api'

interface FaceEnrollModalProps {
  open: boolean
  onClose: () => void
}

export default function FaceEnrollModal({ open, onClose }: FaceEnrollModalProps) {
  const { usuario, enrollFace } = useAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  const handleCapture = async (frame: string) => {
    setBusy(true)
    setError(null)
    try {
      await enrollFace(frame)
      setDone(true)
      window.setTimeout(() => {
        setDone(false)
        onClose()
      }, 1200)
    } catch (err) {
      setError(getApiError(err, 'No se pudo registrar el rostro'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[100] bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ duration: 0.22 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 flex items-center justify-center text-white shadow-glow-cyan">
                  <ScanFace className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                    {usuario?.face_enrolled ? 'Actualizar Face ID' : 'Activar Face ID'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Escanea tu rostro para iniciar sesion sin contrasena
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                data-tooltip="Cerrar"
                className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs font-semibold text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            {done ? (
              <div className="py-12 flex flex-col items-center justify-center gap-3 text-center">
                <div className="w-16 h-16 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
                  <CheckCircle2 className="w-9 h-9 text-emerald-500" />
                </div>
                <p className="text-base font-bold text-slate-900 dark:text-white">
                  Firma biometrica guardada
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Ya puedes acceder con reconocimiento facial desde el login
                </p>
              </div>
            ) : (
              <FaceMeshScanner
                mode="enroll"
                busy={busy}
                autoCapture={false}
                onCapture={handleCapture}
                actionLabel="Guardar mi Face ID"
              />
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}