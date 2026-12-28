import { useEffect, useState } from 'react'
import { getSiteContent } from './content'
import Header from './components/Header'
import Carousel from './components/Carousel'
import { Welcome, Festivals, Culture } from './components/Stories'
import { Membership, Events } from './components/Community'
import Team from './components/Team'
import Gallery from './components/Gallery'
import { CreditsDialog, PhotoViewer } from './components/Dialogs'
import Footer from './components/Footer'
import Registration from './components/Registration'
import Admin from './components/Admin'
import { formKind } from './content/forms'
import { api } from './api'

const content = getSiteContent()
const kind = formKind(location.pathname)
const selected = new URLSearchParams(location.search).get('event')

function adminRoute(id = 0) {
  const hash = location.hash
  if (hash === '#admin') return { id, mode: 'login' }
  if (hash === '#admin/setup') return { id, mode: 'setup' }
  if (hash.startsWith('#admin/reset/')) return { id, mode: 'reset', token: hash.slice('#admin/reset/'.length) }
  return null
}

export default function App() {
  const [dialog, setDialog] = useState(null)
  const [admin, setAdmin] = useState(adminRoute)
  const [live, setLive] = useState(null)
  const [offline, setOffline] = useState(false)
  const { organization, slides, festivals, culture, gallery, membership, images } = content
  const events = live?.events ?? content.events
  // Only show the current public roster, including after a trustee is removed.
  const trustees = live?.trustees ?? []
  const committee = live?.committee ?? []

  useEffect(() => {
    const change = (event) => {
      setDialog(null)
      setAdmin(adminRoute(event.timeStamp))
    }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])

  useEffect(() => {
    if (admin) {
      if (admin.mode !== 'login') history.replaceState(null, '', '#admin')
      setLive(null)
      return
    }
    let active = true
    api('community')
      .then((result) => {
        if (active) {
          setLive(result)
          setOffline(false)
        }
      })
      .catch(() => {
        if (active) setOffline(true)
      })
    return () => {
      active = false
    }
  }, [admin])
  const dismiss = () => setDialog(null)
  const view = (photos, start) => setDialog({ photos, start })

  useEffect(() => {
    // A directly opened fragment may have been parsed before React mounted.
    if (window.location.hash) {
      document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' })
    }
  }, [admin, Boolean(live)])

  if (admin)
    return (
      <Admin
        key={admin.id}
        organization={organization}
        entry={admin}
        clearEntry={() => setAdmin({ id: admin.id, mode: 'login' })}
      />
    )
  if (kind)
    return (
      <Registration
        kind={kind}
        selected={selected}
        events={events}
        organization={organization}
        loading={!live && !offline}
        offline={offline}
      />
    )
  return (
    <>
      <a className="skip" href="#home">
        Skip to main content
      </a>
      <Header organization={organization} />
      <main id="home" tabIndex={-1}>
        <Carousel slides={slides} onView={view} />
        <Welcome organization={organization} />
        <Festivals items={festivals} />
        <Culture items={culture} />
        <Events offline={offline} events={events} email={organization.email} />
        <Gallery photos={gallery} onView={view} />
        <Team committee={committee} trustees={trustees} email={organization.email} />
        <Membership membership={membership} email={organization.email} />
      </main>
      <Footer organization={organization} onCredits={() => setDialog({ credits: true })} />
      {dialog && (dialog.credits ? (
        <CreditsDialog photos={images} onDismiss={dismiss} />
      ) : (
        <PhotoViewer {...dialog} onDismiss={dismiss} />
      ))}
    </>
  )
}
