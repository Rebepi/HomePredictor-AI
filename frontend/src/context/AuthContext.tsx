import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react'
import { api, TOKEN_STORAGE_KEY } from '../lib/api'

export interface Usuario {
  id: string
  nombre: string
  email: string
  rol: string
  face_enrolled: boolean
  created_at: string
}

interface RegisterPayload {
  nombre: string
  email: string
  password: string
  imagen?: string | null
}

interface AuthContextValue {
  usuario: Usuario | null
  token: string | null
  cargando: boolean
  loginPassword: (email: string, password: string) => Promise<Usuario>
  loginFacial: (imagen: string) => Promise<{ usuario: Usuario; similitud: number }>
  registerUser: (payload: RegisterPayload) => Promise<Usuario>
  enrollFace: (imagen: string) => Promise<Usuario>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null)
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_STORAGE_KEY))
  const [cargando, setCargando] = useState(true)

  useEffect(() => {
    let active = true
    const verify = async () => {
      const saved = localStorage.getItem(TOKEN_STORAGE_KEY)
      if (!saved) {
        if (active) setCargando(false)
        return
      }
      try {
        const { data } = await api.get('/api/auth/me')
        if (active && data?.usuario) {
          setUsuario(data.usuario)
          setToken(saved)
        }
      } catch {
        localStorage.removeItem(TOKEN_STORAGE_KEY)
        if (active) {
          setUsuario(null)
          setToken(null)
        }
      } finally {
        if (active) setCargando(false)
      }
    }
    verify()
    return () => {
      active = false
    }
  }, [])

  const persistSession = useCallback((nextToken: string, nextUser: Usuario) => {
    localStorage.setItem(TOKEN_STORAGE_KEY, nextToken)
    setToken(nextToken)
    setUsuario(nextUser)
  }, [])

  const loginPassword = useCallback(
    async (email: string, password: string) => {
      const { data } = await api.post('/api/auth/login', { email, password })
      persistSession(data.token, data.usuario)
      return data.usuario as Usuario
    },
    [persistSession]
  )

  const loginFacial = useCallback(
    async (imagen: string) => {
      const { data } = await api.post('/api/auth/login-facial', { imagen })
      persistSession(data.token, data.usuario)
      return { usuario: data.usuario as Usuario, similitud: Number(data.similitud || 0) }
    },
    [persistSession]
  )

  const registerUser = useCallback(
    async (payload: RegisterPayload) => {
      const { data } = await api.post('/api/auth/registro', payload)
      persistSession(data.token, data.usuario)
      return data.usuario as Usuario
    },
    [persistSession]
  )

  const enrollFace = useCallback(async (imagen: string) => {
    const { data } = await api.post('/api/auth/registrar-rostro', { imagen })
    setUsuario(data.usuario)
    return data.usuario as Usuario
  }, [])

  const logout = useCallback(async () => {
    try {
      await api.post('/api/auth/logout')
    } catch {
    } finally {
      localStorage.removeItem(TOKEN_STORAGE_KEY)
      setToken(null)
      setUsuario(null)
    }
  }, [])

  return (
    <AuthContext.Provider
      value={{
        usuario,
        token,
        cargando,
        loginPassword,
        loginFacial,
        registerUser,
        enrollFace,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth debe utilizarse dentro de AuthProvider')
  return ctx
}