import { useRef } from 'react'

export function Photo({ photo, sizes, priority = false, className }) {
  return (
    <img className={className} src={photo.src} srcSet={photo.srcSet}
      sizes={priority ? sizes : 'auto, ' + sizes}
      width={photo.width} height={photo.height} alt={photo.alt}
      style={{ objectPosition: photo.position }}
      loading={priority ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : 'auto'}
      decoding="async" />
  )
}

export function usePhotoNavigation(onStep) {
  const start = useRef(null)
  return {
    onKeyDown(event) {
      if (event.altKey || event.ctrlKey || event.metaKey) return
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        event.preventDefault()
        onStep(event.key === 'ArrowRight' ? 1 : -1)
      }
    },
    onTouchStart(event) {
      start.current = event.touches.length === 1 ? event.touches[0] : null
    },
    onTouchEnd(event) {
      const point = start.current
      start.current = null
      if (!point || event.touches.length) return
      const dx = event.changedTouches[0].clientX - point.clientX
      const dy = event.changedTouches[0].clientY - point.clientY
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) onStep(dx < 0 ? 1 : -1)
    },
    onTouchCancel() {
      start.current = null
    },
  }
}
