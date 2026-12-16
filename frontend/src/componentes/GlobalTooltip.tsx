import { useEffect, useState } from 'react'

interface TooltipState {
  text: string
  x: number
  y: number
  placement: 'top' | 'bottom'
}

export default function GlobalTooltip() {
  const [tip, setTip] = useState<TooltipState | null>(null)

  useEffect(() => {
    let activeTarget: HTMLElement | null = null

    const findTarget = (node: EventTarget | null): HTMLElement | null => {
      if (!(node instanceof Element)) return null
      return node.closest<HTMLElement>('[data-tooltip]')
    }

    const showFor = (el: HTMLElement) => {
      const text = el.getAttribute('data-tooltip')?.trim()
      if (!text) return
      const rect = el.getBoundingClientRect()
      const preferBottom = rect.top < 54
      setTip({
        text,
        x: Math.min(Math.max(rect.left + rect.width / 2, 72), window.innerWidth - 72),
        y: preferBottom ? rect.bottom + 10 : rect.top - 10,
        placement: preferBottom ? 'bottom' : 'top',
      })
    }

    const onPointerOver = (e: Event) => {
      const target = findTarget(e.target)
      if (!target) {
        if (activeTarget) {
          activeTarget = null
          setTip(null)
        }
        return
      }
      if (target !== activeTarget) {
        activeTarget = target
        showFor(target)
      }
    }

    const onHide = () => {
      activeTarget = null
      setTip(null)
    }

    document.addEventListener('mouseover', onPointerOver, true)
    document.addEventListener('focusin', onPointerOver, true)
    document.addEventListener('mouseout', (e) => {
      const related = (e as MouseEvent).relatedTarget
      if (activeTarget && (!(related instanceof Node) || !activeTarget.contains(related))) {
        onHide()
      }
    }, true)
    document.addEventListener('focusout', onHide, true)
    window.addEventListener('scroll', onHide, true)

    return () => {
      document.removeEventListener('mouseover', onPointerOver, true)
      document.removeEventListener('focusin', onPointerOver, true)
      document.removeEventListener('focusout', onHide, true)
      window.removeEventListener('scroll', onHide, true)
    }
  }, [])

  if (!tip) return null

  return (
    <div
      className="hp-tooltip"
      data-placement={tip.placement}
      style={{ left: tip.x, top: tip.y }}
      role="tooltip"
    >
      {tip.text}
    </div>
  )
}