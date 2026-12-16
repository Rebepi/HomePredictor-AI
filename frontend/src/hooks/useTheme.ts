import { useCallback, useEffect, useState } from 'react'

export type ThemeMode = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

const STORAGE_KEY = 'home_predictor_theme'

function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined') return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function getStoredMode(): ThemeMode {
  if (typeof window === 'undefined') return 'system'
  const raw = localStorage.getItem(STORAGE_KEY)
  if (raw === 'light' || raw === 'dark' || raw === 'system') return raw
  return 'system'
}

export function useTheme() {
  const [mode, setModeState] = useState<ThemeMode>(getStoredMode)
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(() => {
    const initial = getStoredMode()
    return initial === 'system' ? getSystemTheme() : initial
  })

  const applyTheme = useCallback((nextMode: ThemeMode) => {
    const resolved: ResolvedTheme = nextMode === 'system' ? getSystemTheme() : nextMode
    setResolvedTheme(resolved)
    document.documentElement.classList.toggle('dark', resolved === 'dark')
    document.documentElement.setAttribute('data-theme', resolved)
  }, [])

  useEffect(() => {
    applyTheme(mode)
    if (mode !== 'system') return

    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => applyTheme('system')
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [mode, applyTheme])

  const setMode = useCallback(
    (nextMode: ThemeMode) => {
      localStorage.setItem(STORAGE_KEY, nextMode)
      setModeState(nextMode)
      applyTheme(nextMode)
    },
    [applyTheme]
  )

  return { mode, setMode, resolvedTheme, isDark: resolvedTheme === 'dark' }
}