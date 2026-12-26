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
import { api } from './api'

const content = getSiteContent()

export default function App() {
  const [dialog, setDialog] = useState(null)
  const [admin, setAdmin] = useState(location.hash === '#admin')
  const [live, setLive] = useState(null)
  const [offline, setOffline] = useState(false)
  const { organization, slides, festivals, culture, gallery, membership, images } = content
  const events = live?.events ?? content.events
  // Only show the current public roster, including after a trustee is removed.
  const trustees = live?.trustees ?? []
  const committee = live?.committee ?? []
  const openForm = (kind, selected) => setDialog({ kind, selected })

  useEffect(() => {
    const change = () => {
      setDialog(null)
      setAdmin(location.hash === '#admin')
    }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])

  useEffect(() => {
    if (admin) {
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

  if (admin) return <Admin organization={organization} />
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
        <Events offline={offline} openForm={openForm} events={events} email={organization.email} />
        <Gallery photos={gallery} onView={view} />
        <Team committee={committee} trustees={trustees} email={organization.email} />
        <Membership openForm={openForm} membership={membership} email={organization.email} />
      </main>
      <Footer organization={organization} onCredits={() => setDialog({ credits: true })} />
      {dialog?.kind ? (
        <Registration {...dialog} email={organization.email} events={events} onDismiss={dismiss} />
      ) : (
        dialog &&
        (dialog.credits ? (
          <CreditsDialog photos={images} onDismiss={dismiss} />
        ) : (
          <PhotoViewer {...dialog} onDismiss={dismiss} />
        ))
      )}
    </>
  )
}
