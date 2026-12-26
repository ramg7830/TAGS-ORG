import { photos, gallery, slides } from './photos.js'
import media from './media.json' with { type: 'json' }
import { committee, trustees, membership, organization } from './organization.js'
import { festivals, culture } from './traditions.js'
import { events } from './events.js'

function createImage(photo) {
  const sizes = media[photo.id]
  if (!sizes) throw new Error('Missing media for ' + photo.id + '. Run npm run images.')
  const { widths, height } = sizes
  const path = width => '/media/' + photo.id + '-' + width + '.webp'
  return {
    ...photo,
    width: widths.at(-1),
    height,
    src: path(widths.find(width => width >= 768) ?? widths.at(-1)),
    srcSet: widths.map(width => path(width) + ' ' + width + 'w').join(', '),
  }
}

// The only content boundary used by React. A future adapter can return the same
// data shape with image URLs supplied by an API, without local file processing.
export function getSiteContent() {
  const images = Object.fromEntries(photos.map(photo => [photo.id, createImage(photo)]))
  const byId = id => {
    if (!images[id]) throw new Error('Unknown photo ID: ' + id)
    return images[id]
  }
  const withImage = item => ({ ...item, photo: byId(item.photo) })
  return {
    organization, membership, committee, trustees, events,
    festivals: festivals.map(withImage),
    culture: culture.map(withImage),
    slides: slides.map(byId),
    gallery: gallery.map(byId),
    images: Object.values(images),
  }
}

export function emailLink(email, subject) {
  return 'mailto:' + email + (subject ? '?subject=' + encodeURIComponent(subject) : '')
}
