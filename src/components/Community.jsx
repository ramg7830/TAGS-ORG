import { useEffect, useState } from 'react'
import { ArrowUpRight, CalendarDays, UserPlus, HandHeart, Handshake, Mail } from 'lucide-react'
import { eventDateLabel, upcomingEvents } from '../content/events'
import { emailLink } from '../content'
import { clockTime } from '../api'

export function Events({ events, email, openForm, offline }) {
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
          {offline ? (
            <p>We couldn’t load the schedule. Please refresh or contact TAGS.</p>
          ) : !upcoming.length ? (
            <p>We have no confirmed dates right now. We’ll post our next St. Louis gathering here.</p>
          ) : (
            upcoming.map((event) => (
              <article className="event" key={event.id}>
                <h3>{event.title}</h3>
                <time dateTime={event.date}>{eventDateLabel(event.date)}</time>
                {event.time && <span> · {clockTime(event.time)} CT</span>}
                {event.venue && <p>{event.venue}</p>}
                {event.details && <p>{event.details}</p>}
                <div className="event-actions">
                  <button className="button button-gold" onClick={() => openForm('rsvps', event.id)}>
                    RSVP
                  </button>
                  {event.groups?.length > 0 && (
                    <button
                      className="button button-outline"
                      onClick={() => openForm('volunteers', event.id)}
                    >
                      Volunteer
                    </button>
                  )}
                  <button className="button button-outline" onClick={() => openForm('pledges', event.id)}>
                    Contribute
                  </button>
                </div>
              </article>
            ))
          )}
        </div>
        <a className="button button-outline" href={emailLink(email, 'Upcoming TAGS events')}>
          <Mail size={18} aria-hidden="true" /> Ask about events
        </a>
      </div>
    </section>
  )
}

export function Membership({ membership, email, openForm }) {
  return (
    <section id="membership" className="community" aria-labelledby="membership-title">
      <div className="wrap community-inner section">
        <div>
          <h2 id="membership-title">{membership.title}</h2>
          <p>{membership.description}</p>
          {membership.rate && <p className="rate">{membership.rate}</p>}
          {membership.benefits.length > 0 && (
            <ul>
              {membership.benefits.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
          <button className="button button-green" onClick={() => openForm('memberships')}>
            <UserPlus size={19} aria-hidden="true" /> Register for membership
          </button>
          <div>
            <a className="text-link" href={emailLink(email, membership.subject)}>
              Questions about dues?
            </a>
          </div>
        </div>
        <div className="involvement">
          <h3>Other ways to get involved</h3>
          <button className="involvement-link" onClick={() => openForm('volunteers')}>
            <HandHeart size={23} aria-hidden="true" /> Volunteer with us{' '}
            <ArrowUpRight size={20} aria-hidden="true" />
          </button>
          <button className="involvement-link" onClick={() => openForm('rsvps')}>
            <CalendarDays size={23} aria-hidden="true" /> Event RSVP{' '}
            <ArrowUpRight size={20} aria-hidden="true" />
          </button>
          <button className="involvement-link" onClick={() => openForm('pledges')}>
            <Handshake size={23} aria-hidden="true" /> Make a contribution{' '}
            <ArrowUpRight size={20} aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  )
}
