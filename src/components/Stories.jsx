import { useState } from 'react'
import { ArrowRight, Minus, Plus } from 'lucide-react'
import { Decoration } from './Ornaments'
import { Photo } from './Photo'

export function Welcome({ organization }) {
  return (
    <section id="about" className="welcome" aria-labelledby="welcome-title">
      <div className="landmark warangal" aria-hidden="true" />
      <div className="landmark st-louis" aria-hidden="true" />
      <div className="welcome-text">
        <Decoration><span lang="te">స్వాగతం</span></Decoration>
        <h1 id="welcome-title">Welcome to TAGS</h1>
        <p>The <strong>{organization.name}</strong> {organization.introduction}</p>
        <p>{organization.invitation}</p>
        <a href="#members" className="text-link">Meet our team <ArrowRight size={19} aria-hidden="true" /></a>
      </div>
    </section>
  )
}

export function Festivals({ items }) {
  return (
    <section className="festivals section" id="festivals" aria-labelledby="festivals-title">
      <div className="wrap">
        <div className="section-header">
          <h2 id="festivals-title">Festivals of Telangana</h2>
          <a className="text-link" href="#events">See local events <ArrowRight size={19} aria-hidden="true" /></a>
        </div>
        <div className="festival-grid">
          {items.map(item => (
            <article key={item.id} id={item.id}>
              {item.legacyId && <span className="legacy-anchor" id={item.legacyId} aria-hidden="true" />}
              <Photo photo={item.photo} sizes="(max-width: 720px) 91vw, (max-width: 1270px) 30vw, 380px" />
              <div lang="te">{item.telugu}</div>
              <h3>{item.name}</h3>
              <p>{item.text}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}

export function Culture({ items }) {
  const [open, setOpen] = useState(0)
  const [selected, setSelected] = useState(0)
  return (
    <section className="culture section wrap" id="culture" aria-labelledby="culture-title">
      <div className="culture-photo">
        <Photo photo={items[selected].photo} sizes="(max-width: 800px) 92vw, (max-width: 1280px) 46vw, 590px" />
      </div>
      <div className="culture-text">
        <h2 id="culture-title">Culture &amp; food</h2>
        {items.map((item, index) => (
          <div className="tradition" key={item.title}>
            <h3>
              <button aria-expanded={open === index} aria-controls={'story-' + index}
                onClick={() => {
                  setOpen(open === index ? null : index)
                  setSelected(index)
                }}>
                {item.title}
                {open === index ? <Minus aria-hidden="true" /> : <Plus aria-hidden="true" />}
              </button>
            </h3>
            <p hidden={open !== index} id={'story-' + index}>{item.text}</p>
          </div>
        ))}
      </div>
    </section>
  )
}
