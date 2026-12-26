import { useEffect, useState } from 'react'
import { ArrowUpRight, CalendarDays, HandHeart, Handshake, Mail } from 'lucide-react'
import { eventDateLabel, upcomingEvents } from '../content/events'
import { emailLink } from '../content'

export function Events({ events, email }) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    if (!events.length) return
    const timer = setInterval(() => setNow(new Date()), 60000)
    return () => clearInterval(timer)
  }, [events])

  const upcoming = upcomingEvents(events, now)
  return (
    <section id="events" className="events" aria-labelledby="event-title">
      <div className="events-inner wrap">
        <CalendarDays size={46} strokeWidth={1.5} aria-hidden="true" />
        <div className="event-content">
          <h2 id="event-title">Upcoming events</h2>
          {!upcoming.length ? (
            <p>We have no confirmed dates right now. We’ll post our next St. Louis gathering here.</p>
          ) : upcoming.map(event => (
            <article className="event" key={event.id}>
              <h3>{event.title}</h3>
              <time dateTime={event.date}>{eventDateLabel(event.date)}</time>
              {event.time && <span> · {event.time}</span>}
              {event.venue && <p>{event.venue}</p>}
              {event.details && <p>{event.details}</p>}
            </article>
          ))}
        </div>
        <a className="button button-outline" href={emailLink(email, 'Upcoming TAGS events')}>
          <Mail size={18} aria-hidden="true" /> Ask about events
        </a>
      </div>
    </section>
  )
}

export function Membership({ membership, email }) {
  return (
    <section id="membership" className="community" aria-labelledby="membership-title">
      <div className="wrap community-inner section">
        <div>
          <h2 id="membership-title">{membership.title}</h2>
          <p>{membership.description}</p>
          {membership.rate && <p className="rate">{membership.rate}</p>}
          {membership.benefits.length > 0 && <ul>
            {membership.benefits.map(item => <li key={item}>{item}</li>)}
          </ul>}
          <a className="button button-green" href={emailLink(email, membership.subject)}>
            <Mail size={19} aria-hidden="true" /> Email about membership
          </a>
        </div>
        <div className="involvement">
          <h3>Other ways to get involved</h3>
          <a className="involvement-link" href={emailLink(email, 'Volunteering with TAGS')}>
            <HandHeart size={23} aria-hidden="true" /> Volunteer with us <ArrowUpRight size={20} aria-hidden="true" />
          </a>
          <a className="involvement-link" href={emailLink(email, 'Sponsoring a TAGS event')}>
            <Handshake size={23} aria-hidden="true" /> Sponsor an event <ArrowUpRight size={20} aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  )
}
