import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Expand, Pause, Play } from 'lucide-react'
import { Photo, usePhotoNavigation } from './Photo'
import { Flourish, PhotoCorners } from './Ornaments'

function usePlayback(playing, stop, next, container) {
  useEffect(() => {
    if (!playing) return
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const timer = window.setInterval(next, 8000)
    // Stop fully when the visitor leaves. Playback always resumes by choice.
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) stop()
    })
    observer.observe(container.current)
    document.addEventListener('visibilitychange', stop)
    motion.addEventListener('change', stop)
    return () => {
      window.clearInterval(timer)
      observer.disconnect()
      document.removeEventListener('visibilitychange', stop)
      motion.removeEventListener('change', stop)
    }
  }, [playing, stop, next, container])
}

export default function Carousel({ slides, onView }) {
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const frame = useRef(null)
  const count = slides.length
  const photo = slides[index]
  const stop = useCallback(() => setPlaying(false), [])
  const next = useCallback(() => setIndex(value => (value + 1) % count), [count])
  const go = value => {
    stop()
    setIndex((value + count) % count)
  }
  const navigation = usePhotoNavigation(step => go(index + step))
  usePlayback(playing, stop, next, frame)

  if (!count) return null
  return (
    <section ref={frame} className="stage" aria-label="Telangana culture and community"
      aria-roledescription="carousel" {...navigation} onFocus={stop}>
      <div className="stage-interior">
        <div className="gold-frame">
          <div className="photograph" data-full-width={photo.fullWidthOnMobile}>
            <div className="slide" role="group" aria-roledescription="slide"
              aria-label={(index + 1) + ' of ' + count} aria-live={playing ? 'off' : 'polite'}
              aria-atomic="true">
              <Photo photo={photo} sizes="(max-width: 530px) 135vw, (max-width: 720px) 100vw, (max-width: 1650px) 84vw, 1380px" priority />
              <div className="slide-caption">
                <span className="slide-title">{photo.title}</span>
                <span className="slide-subtitle">{photo.description}</span>
              </div>
            </div>
            {count > 1 && <>
              <button className="icon-button stage-arrow previous" aria-label="Previous slide" onClick={() => go(index - 1)}>
                <ChevronLeft aria-hidden="true" />
              </button>
              <button className="icon-button stage-arrow next" aria-label="Next slide" onClick={() => go(index + 1)}>
                <ChevronRight aria-hidden="true" />
              </button>
            </>}
            <div className="stage-actions">
              {count > 1 && <button className="icon-button playback"
                aria-label={playing ? 'Pause slideshow' : 'Play slideshow'}
                title={playing ? 'Pause slideshow' : 'Play slideshow'}
                onClick={() => setPlaying(!playing)}>
                {playing ? <Pause size={17} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
              </button>}
              <button className="icon-button" aria-label="Enlarge current photo" title="Enlarge current photo" aria-haspopup="dialog"
                onClick={() => { stop(); onView(slides, index) }}>
                <Expand size={20} />
              </button>
            </div>
          </div>
          <PhotoCorners />
        </div>
        {count > 1 && <div className="slide-picker" role="group" aria-label="Choose a slide">
          <Flourish />
          {slides.map((item, i) => (
            <button key={item.id} aria-label={'Show slide ' + (i + 1) + ', ' + item.title}
              aria-pressed={i === index} onClick={() => go(i)} />
          ))}
          <Flourish />
        </div>}
      </div>
    </section>
  )
}
