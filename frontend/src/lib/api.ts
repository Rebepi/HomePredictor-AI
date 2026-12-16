import axios from 'axios'

export const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/$/, '')
export const TOKEN_STORAGE_KEY = 'home_predictor_token'

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 60000,
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY)
  if (token) {
    config.headers = config.headers || {}
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

export function getApiError(error: unknown, fallback = 'Ocurrio un error inesperado'): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { error?: string; mensaje?: string } | undefined
    if (data?.error) return data.error
    if (data?.mensaje) return data.mensaje
    if (error.message) return error.message
  }
  if (error instanceof Error) return error.message
  return fallback
}