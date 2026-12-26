import { useState } from 'react'
import { Maximize2 } from 'lucide-react'
import { Photo } from './Photo'

export default function Gallery({ photos, onView }) {
  const [filter, setFilter] = useState('All photos')
  const filters = ['All photos', ...new Set(photos.map(photo => photo.category))]
  const shown = filter === 'All photos' ? photos : photos.filter(photo => photo.category === filter)
  const firstWide = shown.length % 4 === 3
  const largeFirst = firstWide || shown.length === 5

  return (
    <section className="gallery section wrap" id="gallery" aria-labelledby="gallery-title">
      <div className="section-header">
        <h2 id="gallery-title">Photo gallery</h2>
        <div className="filters" role="group" aria-label="Filter photos">
          {filters.map(category => (
            <button key={category} aria-pressed={filter === category} onClick={() => setFilter(category)}>
              {category}
            </button>
          ))}
        </div>
      </div>
      <span className="sr-only" role="status">{shown.length} {shown.length === 1 ? 'photo' : 'photos'} in {filter}</span>
      <div className={'photo-grid' + (firstWide ? ' wide-first' : '') + (shown.length <= 3 ? ' few-photos' : '')}>
        {shown.map((photo, index) => (
          <button key={photo.id} className="thumbnail" aria-label={'View ' + photo.title}
            aria-haspopup="dialog" onClick={() => onView(shown, index)}>
            <Photo photo={photo} sizes={shown.length <= 3 || (index === 0 && largeFirst)
              ? '(max-width: 720px) 90vw, (max-width: 980px) 62vw, (max-width: 1260px) 46vw, 600px'
              : '(max-width: 720px) 45vw, (max-width: 980px) 31vw, (max-width: 1260px) 23vw, 300px'} />
            <span className="enlarge"><Maximize2 size={18} aria-hidden="true" /></span>
          </button>
        ))}
      </div>
      {!shown.length && <p>We’ll share new photos here when they’re ready.</p>}
    </section>
  )
}
