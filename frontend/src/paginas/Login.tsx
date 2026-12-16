import { FormEvent, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowRight,
  Brain,
  CheckCircle2,
  Eye,
  EyeOff,
  Home,
  KeyRound,
  Lock,
  Mail,
  Monitor,
  Moon,
  ScanFace,
  ShieldCheck,
  Sparkles,
  Sun,
  TrendingUp,
  User,
  UserPlus,
} from 'lucide-react'
import FaceMeshScanner from '../componentes/FaceMeshScanner'
import { useAuth } from '../context/AuthContext'
import { ThemeMode, useTheme } from '../hooks/useTheme'
import { getApiError } from '../lib/api'

type AuthTab = 'facial' | 'password' | 'registro'

export default function Login() {
  const { loginPassword, loginFacial, registerUser } = useAuth()
  const { mode, setMode } = useTheme()

  const [tab, setTab] = useState<AuthTab>('facial')
  const [autoScan, setAutoScan] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPass, setShowPass] = useState(false)

  const [regNombre, setRegNombre] = useState('')
  const [regEmail, setRegEmail] = useState('')
  const [regPassword, setRegPassword] = useState('')
  const [regConRostro, setRegConRostro] = useState(true)
  const [regFaceFrame, setRegFaceFrame] = useState<string | null>(null)

  const handleFacialLogin = async (frameBase64: string) => {
    setBusy(true)
    setError(null)
    setInfo(null)
    try {
      const { usuario, similitud } = await loginFacial(frameBase64)
      setInfo(`Bienvenido ${usuario.nombre} · Coincidencia ${(similitud * 100).toFixed(1)}%`)
    } catch (err) {
      setError(getApiError(err, 'No se pudo verificar tu rostro'))
      setAutoScan(false)
    } finally {
      setBusy(false)
    }
  }

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setInfo(null)
    try {
      await loginPassword(email, password)
    } catch (err) {
      setError(getApiError(err, 'Credenciales invalidas'))
    } finally {
      setBusy(false)
    }
  }

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (regConRostro && !regFaceFrame) {
      setError('Captura tu rostro en la malla o desactiva el registro facial opcional')
      return
    }
    setBusy(true)
    setError(null)
    setInfo(null)
    try {
      await registerUser({
        nombre: regNombre,
        email: regEmail,
        password: regPassword,
        imagen: regConRostro ? regFaceFrame : null,
      })
    } catch (err) {
      setError(getApiError(err, 'No se pudo crear la cuenta'))
    } finally {
      setBusy(false)
    }
  }

  const fillDemoCredentials = () => {
    setTab('password')
    setEmail('demo@homepredictor.ai')
    setPassword('Demo1234!')
    setError(null)
    setInfo('Credenciales demo completadas. Puedes vincular tu Face ID al ingresar.')
  }

  const themeButtons: { id: ThemeMode; label: string; icon: JSX.Element }[] = [
    { id: 'light', label: 'Claro', icon: <Sun className="w-3.5 h-3.5" /> },
    { id: 'dark', label: 'Oscuro', icon: <Moon className="w-3.5 h-3.5" /> },
    { id: 'system', label: 'Sistema', icon: <Monitor className="w-3.5 h-3.5" /> },
  ]

  const tabs: { id: AuthTab; label: string; icon: JSX.Element }[] = [
    { id: 'facial', label: 'Face ID', icon: <ScanFace className="w-4 h-4" /> },
    { id: 'password', label: 'Acceso', icon: <KeyRound className="w-4 h-4" /> },
    { id: 'registro', label: 'Registro', icon: <UserPlus className="w-4 h-4" /> },
  ]

  return (
    <div className="min-h-screen hp-shell-bg flex items-center justify-center p-4 lg:p-8 relative overflow-hidden">
      <div className="absolute inset-0 bio-grid-bg opacity-60 pointer-events-none" />

      <div className="fixed top-5 right-5 z-40 glass rounded-2xl p-1 flex items-center gap-1 shadow-medium">
        {themeButtons.map((tb) => (
          <button
            key={tb.id}
            type="button"
            onClick={() => setMode(tb.id)}
            data-tooltip={`Tema ${tb.label}`}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
              mode === tb.id
                ? 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white shadow-md'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
            }`}
          >
            {tb.icon}
            <span className="hidden sm:inline">{tb.label}</span>
          </button>
        ))}
      </div>

      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 w-full max-w-6xl grid grid-cols-1 lg:grid-cols-12 rounded-3xl overflow-hidden border border-slate-200/80 dark:border-slate-700/60 shadow-2xl bg-white/85 dark:bg-slate-900/85 backdrop-blur-2xl"
      >
        <div className="lg:col-span-5 relative p-8 lg:p-10 bg-gradient-to-br from-sky-50 via-white to-indigo-100/80 dark:from-slate-950 dark:via-slate-900 dark:to-indigo-950 text-slate-900 dark:text-white border-b lg:border-b-0 lg:border-r border-slate-200/80 dark:border-slate-800 flex flex-col justify-between overflow-hidden">
          <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-sky-400/20 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-indigo-400/20 dark:bg-indigo-500/25 blur-3xl pointer-events-none" />

          <div className="relative z-10 space-y-6">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-500 via-primary-600 to-indigo-600 flex items-center justify-center shadow-glow-cyan">
                <Home className="w-6 h-6 text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">HomePredictor AI</h1>
                <p className="text-xs font-semibold text-sky-600 dark:text-sky-300/90 uppercase tracking-widest">
                  Real Estate AI Studio
                </p>
              </div>
            </div>

            <div className="space-y-3 pt-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-sky-500/12 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/25">
                <Sparkles className="w-3.5 h-3.5" />
                Acceso Biometrico con Malla 3D
              </span>
              <h2 className="text-3xl lg:text-4xl font-bold leading-tight text-slate-900 dark:text-white">
                Valuacion inmobiliaria y analitica predictiva en un solo motor
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300/90 leading-relaxed">
                Entrena redes neuronales PyTorch y Random Forest, limpia datasets, descubre oportunidades de inversion y accede con reconocimiento facial YuNet + SFace en tiempo real.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 pt-2">
              {[
                {
                  icon: <ScanFace className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />,
                  title: 'Biometria Facial 128-D',
                  desc: 'Malla triangulada en vivo con tracking YuNet y embeddings SFace',
                },
                {
                  icon: <Brain className="w-5 h-5 text-sky-600 dark:text-sky-400" />,
                  title: 'Modelado ML Multi-Motor',
                  desc: 'Regresion, clasificacion y redes neuronales con metricas completas',
                },
                {
                  icon: <TrendingUp className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />,
                  title: 'Inteligencia de Mercado',
                  desc: 'Score de inversion, ROI, anomalias de precios y clustering K-Means',
                },
              ].map((item, idx) => (
                <motion.div
                  key={item.title}
                  initial={{ opacity: 0, x: -16 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.15 + idx * 0.1 }}
                  className="flex items-start gap-3.5 p-3.5 rounded-2xl bg-white/80 dark:bg-white/5 border border-slate-200/80 dark:border-white/10 backdrop-blur-md shadow-sm"
                >
                  <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-white/10 flex items-center justify-center shrink-0">
                    {item.icon}
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">{item.title}</p>
                    <p className="text-xs text-slate-600 dark:text-slate-300/85 mt-0.5">{item.desc}</p>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>

          <div className="relative z-10 mt-8 pt-6 border-t border-slate-200/80 dark:border-white/10 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
              SQLite WAL · Sesiones seguras
            </span>
            <button
              type="button"
              onClick={fillDemoCredentials}
              className="text-sky-600 dark:text-sky-300 hover:text-sky-700 dark:hover:text-sky-200 font-bold underline underline-offset-4 transition-colors"
            >
              Usar cuenta demo
            </button>
          </div>
        </div>

        <div className="lg:col-span-7 p-6 sm:p-8 lg:p-10 flex flex-col justify-center">
          <div className="max-w-lg w-full mx-auto space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
                  {tab === 'facial'
                    ? 'Reconocimiento Facial'
                    : tab === 'password'
                    ? 'Iniciar Sesion'
                    : 'Crear Cuenta'}
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                  {tab === 'facial'
                    ? 'Alinea tu rostro con la malla para autenticar al instante'
                    : tab === 'password'
                    ? 'Ingresa con tu correo y contrasena registrados'
                    : 'Crea tu perfil y vincula tu rostro opcionalmente'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 p-1.5 rounded-2xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80">
              {tabs.map((item) => {
                const active = tab === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id)
                      setError(null)
                      setInfo(null)
                    }}
                    className={`relative py-2.5 px-3 rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2 ${
                      active
                        ? 'text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="login-tab-pill"
                        transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                        className="absolute inset-0 rounded-xl bg-gradient-to-r from-sky-500 via-primary-600 to-indigo-600 shadow-lg shadow-primary-500/25"
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-1.5">
                      {item.icon}
                      {item.label}
                    </span>
                  </button>
                )
              })}
            </div>

            {error && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-sm font-medium"
              >
                {error}
              </motion.div>
            )}

            {info && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-sm font-medium flex items-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{info}</span>
              </motion.div>
            )}

            <AnimatePresence mode="wait">
              {tab === 'facial' && (
                <motion.div
                  key="tab-facial"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.22 }}
                  className="space-y-4"
                >
                  <FaceMeshScanner
                    mode="login"
                    busy={busy}
                    autoCapture={autoScan}
                    onCapture={handleFacialLogin}
                    actionLabel="Autenticar rostro"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={autoScan}
                        onChange={(e) => setAutoScan(e.target.checked)}
                        className="rounded border-slate-300 text-primary-600 focus:ring-primary-500"
                      />
                      Verificacion automatica al alinear
                    </label>
                    <button
                      type="button"
                      onClick={() => setTab('registro')}
                      className="text-xs font-semibold text-primary-600 dark:text-sky-400 hover:underline"
                    >
                      Aun no registraste tu rostro? Registrate aqui
                    </button>
                  </div>
                </motion.div>
              )}

              {tab === 'password' && (
                <motion.form
                  key="tab-password"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.22 }}
                  onSubmit={handlePasswordSubmit}
                  className="space-y-4"
                >
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                      Correo electronico
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="demo@homepredictor.ai"
                        className="input-field pl-10"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                      Contrasena
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPass ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="input-field pl-10 pr-11"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPass((v) => !v)}
                        data-tooltip={showPass ? 'Ocultar' : 'Mostrar'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                      >
                        {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button type="submit" disabled={busy} className="btn-primary w-full py-3">
                    {busy ? 'Verificando...' : 'Ingresar a la plataforma'}
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-600 dark:text-slate-300">
                      Demo: <strong className="font-mono">demo@homepredictor.ai</strong> / <strong className="font-mono">Demo1234!</strong>
                    </span>
                    <button
                      type="button"
                      onClick={fillDemoCredentials}
                      className="text-primary-600 dark:text-sky-400 font-semibold hover:underline shrink-0"
                    >
                      Autocompletar
                    </button>
                  </div>
                </motion.form>
              )}

              {tab === 'registro' && (
                <motion.form
                  key="tab-registro"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.22 }}
                  onSubmit={handleRegisterSubmit}
                  className="space-y-3.5"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                        Nombre completo
                      </label>
                      <div className="relative">
                        <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          required
                          value={regNombre}
                          onChange={(e) => setRegNombre(e.target.value)}
                          placeholder="Tu nombre"
                          className="input-field pl-10 py-2"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                        Correo
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="email"
                          required
                          value={regEmail}
                          onChange={(e) => setRegEmail(e.target.value)}
                          placeholder="correo@dominio.com"
                          className="input-field pl-10 py-2"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Contrasena (minimo 6 caracteres)
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Minimo 6 caracteres"
                        className="input-field pl-10 py-2"
                      />
                    </div>
                  </div>

                  <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 cursor-pointer">
                    <span className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                      <ScanFace className="w-4 h-4 text-sky-500" />
                      Vincular reconocimiento facial (Face ID) ahora
                    </span>
                    <input
                      type="checkbox"
                      checked={regConRostro}
                      onChange={(e) => {
                        setRegConRostro(e.target.checked)
                        if (!e.target.checked) setRegFaceFrame(null)
                      }}
                      className="rounded border-slate-300 text-primary-600 focus:ring-primary-500"
                    />
                  </label>

                  {regConRostro && (
                    <div className="space-y-2">
                      {regFaceFrame ? (
                        <div className="flex items-center justify-between p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-300/60 dark:border-emerald-500/30">
                          <div className="flex items-center gap-3">
                            <img
                              src={regFaceFrame}
                              alt="Captura biometrica"
                              className="w-12 h-12 rounded-xl object-cover border border-emerald-400"
                            />
                            <div>
                              <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                                Rostro capturado correctamente
                              </p>
                              <p className="text-[11px] text-emerald-600 dark:text-emerald-400">
                                Se generara el vector SFace 128-D al registrar
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setRegFaceFrame(null)}
                            className="btn-secondary text-xs px-3 py-1.5"
                          >
                            Repetir
                          </button>
                        </div>
                      ) : (
                        <FaceMeshScanner
                          mode="enroll"
                          busy={busy}
                          autoCapture={false}
                          onCapture={(frame) => {
                            setRegFaceFrame(frame)
                            setError(null)
                          }}
                          actionLabel="Capturar mi rostro"
                        />
                      )}
                    </div>
                  )}

                  <button type="submit" disabled={busy} className="btn-primary w-full py-2.5">
                    {busy ? 'Creando cuenta...' : 'Crear cuenta e ingresar'}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </motion.form>
              )}
            </AnimatePresence>
          </div>
        </div>
      </motion.div>
    </div>
  )
}