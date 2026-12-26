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

const content = getSiteContent()

export default function App() {
  const [dialog, setDialog] = useState(null)
  const { organization, slides, festivals, culture, events, gallery, membership, committee, trustees, images } = content
  const dismiss = () => setDialog(null)
  const view = (photos, start) => setDialog({ photos, start })

  useEffect(() => {
    // A directly opened fragment may have been parsed before React mounted.
    if (window.location.hash) {
      document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' })
    }
  }, [])

  return (
    <>
      <a className="skip" href="#home">Skip to main content</a>
      <Header organization={organization} />
      <main id="home" tabIndex={-1}>
        <Carousel slides={slides} onView={view} />
        <Welcome organization={organization} />
        <Festivals items={festivals} />
        <Culture items={culture} />
        <Events events={events} email={organization.email} />
        <Gallery photos={gallery} onView={view} />
        <Team committee={committee} trustees={trustees} email={organization.email} />
        <Membership membership={membership} email={organization.email} />
      </main>
      <Footer organization={organization} onCredits={() => setDialog({ credits: true })} />
      {dialog && (dialog.credits
        ? <CreditsDialog photos={images} onDismiss={dismiss} />
        : <PhotoViewer {...dialog} onDismiss={dismiss} />)}
    </>
  )
}
