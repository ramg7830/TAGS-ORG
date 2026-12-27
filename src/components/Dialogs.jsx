import { useLayoutEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { Photo, usePhotoNavigation } from './Photo'

export function Dialog({ title, onDismiss, children, className, navigation }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const dialog = ref.current
    const trigger = document.activeElement
    try {
      dialog.showModal()
    } catch {
      // Some mobile browsers lack native modal support. Keep the form usable.
      dialog.setAttribute('open', '')
      dialog.setAttribute('aria-modal', 'true')
      dialog.classList.add('dialog-fallback')
      const siblings = Array.from(dialog.parentElement.children).filter(el => el !== dialog && !el.inert)
      for (const sibling of siblings) sibling.inert = true
      const cancel = event => {
        if (event.key === 'Escape') onDismiss()
      }
      document.addEventListener('keydown', cancel)
      dialog.querySelector('.close').focus({ preventScroll: true })
      return () => {
        document.removeEventListener('keydown', cancel)
        for (const sibling of siblings) sibling.inert = false
        dialog.removeAttribute('open')
        dialog.removeAttribute('aria-modal')
        dialog.classList.remove('dialog-fallback')
        trigger?.focus({ preventScroll: true })
      }
    }
    return () => {
      dialog.close()
      trigger?.focus({ preventScroll: true })
    }
  }, [])

  return (
    <dialog ref={ref} className={className} aria-label={title} {...navigation}
      onCancel={onDismiss}
      onClick={event => {
        if (event.target === ref.current) onDismiss()
      }}>
      <div className="dialog-body">
        <button type="button" className="icon-button close" aria-label="Close" onClick={onDismiss}>
          <X aria-hidden="true" />
        </button>
        {children}
      </div>
    </dialog>
  )
}

function Credit({ photo }) {
  const { author, source, license, licenseUrl } = photo.credit
  return (
    <span className="credit">
      {source ? <a href={source} target="_blank" rel="noopener noreferrer">{author}</a> : author}
      {license && <> · <a href={licenseUrl} target="_blank" rel="noopener noreferrer">{license}</a></>}
    </span>
  )
}

export function PhotoViewer({ photos, start, onDismiss }) {
  const [index, setIndex] = useState(start)
  const image = photos[index]
  const step = by => setIndex(now => (now + by + photos.length) % photos.length)
  const navigation = usePhotoNavigation(step)
  return (
    <Dialog className="viewer" title="Photo viewer" onDismiss={onDismiss} navigation={navigation}>
      <figure aria-label="Enlarged photos">
        <div className="viewer-photo">
          <Photo photo={image} sizes="(max-width: 1180px) 94vw, 1100px" priority />
        </div>
        {photos.length > 1 && <>
          <button className="icon-button previous" aria-label="Previous photo" onClick={() => step(-1)}>
            <ChevronLeft aria-hidden="true" />
          </button>
          <button className="icon-button next" aria-label="Next photo" onClick={() => step(1)}>
            <ChevronRight aria-hidden="true" />
          </button>
        </>}
        <figcaption aria-live="polite" aria-atomic="true">
          <div>
            <strong>{image.title}</strong>
            {image.place && <span className="viewer-location"> {image.place}</span>}
            <Credit photo={image} />
          </div>
          {photos.length > 1 && <span className="photo-count">{index + 1} / {photos.length}</span>}
        </figcaption>
      </figure>
    </Dialog>
  )
}

export function CreditsDialog({ photos, onDismiss }) {
  return (
    <Dialog className="credits-dialog" title="Photo credits" onDismiss={onDismiss}>
      <h2>Photo credits</h2>
      <p>The collection includes TAGS community photos and photographs of festivals and performances in India.</p>
      <p>Images are resized, compressed and sometimes cropped to fit the screen. Each Creative Commons image retains the license linked below.</p>
      <ul>
        {photos.map(photo => (
          <li key={photo.id}>
            <Photo photo={photo} sizes="76px" />
            <div><strong>{photo.title}</strong><Credit photo={photo} /></div>
          </li>
        ))}
      </ul>
      <p>The landmark sketches and hanging lamps are AI-generated illustrations.</p>
    </Dialog>
  )
}
