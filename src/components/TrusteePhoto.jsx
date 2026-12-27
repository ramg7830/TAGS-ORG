import { useEffect, useRef, useState } from 'react'
import { Upload, Trash2 } from 'lucide-react'
import { jpegPrefix, portraitSize, maxPortraitBytes } from '../content/portrait'
import { Dialog } from './Dialogs'
import { Portrait } from './Team'

function renderCrop(bitmap, position) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = portraitSize
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fffbf2'
  ctx.fillRect(0, 0, portraitSize, portraitSize)
  ctx.imageSmoothingQuality = 'high'
  const { width, height } = bitmap
  const side = Math.min(width, height)
  ctx.drawImage(
    bitmap,
    (width - side) * position,
    (height - side) * position,
    side,
    side,
    0,
    0,
    portraitSize,
    portraitSize,
  )
  for (const quality of [0.92, 0.85, 0.76, 0.65, 0.5]) {
    const url = canvas.toDataURL('image/jpeg', quality)
    if (url.startsWith(jpegPrefix) && atob(url.slice(jpegPrefix.length)).length <= maxPortraitBytes)
      return url
  }
  throw Error('Unable to compress image')
}

export default function TrusteePhoto({ person, onCommit, onDismiss, allowRemove, removeOnly }) {
  const picker = useRef(null)
  const [image, setImage] = useState(null)
  const [preview, setPreview] = useState(person.photo)
  const [position, setPosition] = useState(50)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState(removeOnly)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  useEffect(() => () => image?.close(), [image])

  async function choose(event) {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    setError('')
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10_000_000) {
      setError('Choose a JPG, PNG or WebP file up to 10 MB.')
      return
    }
    setWorking(true)
    let bitmap
    try {
      bitmap = await createImageBitmap(file)
      if (!mounted.current) return bitmap.close()
      setPreview(renderCrop(bitmap, 0.5))
      setImage(bitmap)
      setPosition(50)
    } catch {
      bitmap?.close()
      setError('This photo could not be read. Choose another image.')
    } finally {
      setWorking(false)
    }
  }

  function adjust(event) {
    const next = Number(event.target.value)
    setPosition(next)
    try {
      setPreview(renderCrop(image, next / 100))
      setError('')
    } catch {
      setError('Try another photo.')
    }
  }

  return (
    <Dialog title="Trustee photo" className="photo-editor" onDismiss={onDismiss}>
      <h2>{removing ? 'Remove photo?' : 'Trustee photo'}</h2>
      <div className="photo-preview">
        <Portrait member={{ name: person.name, photo: removing ? null : preview }} />
        <strong>{person.name || 'New trustee'}</strong>
      </div>
      {removing ? (
        <p>The photo will be deleted. Initials will appear on Our Team.</p>
      ) : (
        <>
          <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={choose} />
          <button
            className="button secondary"
            type="button"
            disabled={working}
            onClick={() => picker.current.click()}
          >
            <Upload size={16} aria-hidden="true" />
            {working ? 'Preparing…' : preview ? 'Choose another photo' : 'Choose photo'}
          </button>
          <p>JPG, PNG or WebP up to 10 MB. Only the 320 × 320 crop is saved.</p>
          {image && image.width !== image.height && (
            <label className="photo-crop">
              Adjust crop
              <input type="range" min="0" max="100" value={position} onChange={adjust} />
              <span>{image.width > image.height ? 'Left' : 'Top'}</span>
              <span>{image.width > image.height ? 'Right' : 'Bottom'}</span>
            </label>
          )}
          {image && !error && (
            <p role="status">
              Preview · {Math.ceil(atob(preview.slice(jpegPrefix.length)).length / 1000)} KB
            </p>
          )}
          {error && (
            <p className="problem" role="alert">
              {error}
            </p>
          )}
          {allowRemove && person.photo && (
            <button
              type="button"
              className="remove-trustee"
              disabled={working}
              onClick={() => setRemoving(true)}
            >
              <Trash2 size={16} aria-hidden="true" />
              Remove photo
            </button>
          )}
        </>
      )}
      <div className="photo-actions">
        <button type="button" className="button secondary" onClick={onDismiss}>
          Cancel
        </button>
        {removing ? (
          <button type="button" className="button remove-confirm" onClick={() => onCommit(null)}>
            Confirm removal
          </button>
        ) : (
          <button
            type="button"
            className="button button-green"
            disabled={!image || working || !!error}
            onClick={() => onCommit(preview)}
          >
            {person.id ? 'Save photo' : 'Use photo'}
          </button>
        )}
      </div>
    </Dialog>
  )
}
