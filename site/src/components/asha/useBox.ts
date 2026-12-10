'use client'
import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
/** The size of an element, kept current with a ResizeObserver. Zero until the first measurement. */
export function useBox<T extends HTMLElement>(): [RefObject<T | null>, { w: number; h: number }] {
  const ref = useRef<T>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const read = () =>
      setBox((b) =>
        b.w === el.clientWidth && b.h === el.clientHeight
          ? b
          : { w: el.clientWidth, h: el.clientHeight },
      )
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, box]
}
/** True while the media query matches. False on the first render. */
export function useMediaQuery(query: string): boolean {
  const [on, setOn] = useState(false)
  useLayoutEffect(() => {
    const mq = window.matchMedia(query)
    const read = () => setOn(mq.matches)
    read()
    mq.addEventListener('change', read)
    return () => mq.removeEventListener('change', read)
  }, [query])
  return on
}
