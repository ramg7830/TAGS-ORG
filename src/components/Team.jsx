import { useState } from 'react'
import { ArrowRight, UserRound } from 'lucide-react'
import { emailLink } from '../content'
import { initials } from '../content/organization'
import { Flourish } from './Ornaments'
import OfficerIcon from './OfficerIcon'
import '../styles/team.css'

// Vite resolves only files that exist. Empty slots make no network requests.
const files = import.meta.glob('../portraits/*.{jpg,jpeg,png,webp,avif}', {
  eager: true, import: 'default', query: '?url',
})
const portraits = Object.fromEntries(
  Object.entries(files).map(([path, url]) => [path.split('/').pop().split('.')[0], url]),
)

function Portrait({ member }) {
  const [failed, setFailed] = useState(null)
  const src = member.name && (member.photo || portraits[member.id])
  return (
    <span className="portrait" aria-hidden="true">
      {member.name ? initials(member.name) : <UserRound />}
      {src && src !== failed && (
        <img src={src} alt="" width="192" height="192" loading="lazy" decoding="async"
          onError={() => setFailed(src)} />
      )}
    </span>
  )
}

function TrusteeName({ name }) {
  const breakAt = name.lastIndexOf(' ')
  if (breakAt < 0) return name
  return <>{name.slice(0, breakAt)}{' '}<span>{name.slice(breakAt + 1)}</span></>
}

function TeamGroup({ title, people, officers = false }) {
  if (!people.length) return null
  return (
    <div className="team-panel">
      <h3 className="team-group-title">{title}</h3>
      <ul className={officers ? 'officers' : 'trustees'} role="list">
        {people.map(person => (
          <li key={officers ? person.role : person.id}>
            {officers ? (
              <>
                <span className="role-icon" aria-hidden="true">
                  <OfficerIcon role={person.role} />
                </span>
                <span className="officer-role">{person.role}</span>
              </>
            ) : <Portrait member={person} />}
            <span className="member-name">
              {!person.name ? 'Position open' : officers ? person.name : <TrusteeName name={person.name} />}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default function Team({ committee, trustees, email }) {
  return (
    <section className="team" id="members" aria-labelledby="members-title">
      <div className="wrap">
        <h2 id="members-title"><Flourish />Our Team<Flourish /></h2>
        <TeamGroup title="Founding Trustees" people={trustees} />
        <TeamGroup title="Executive Committee" people={committee} officers />
        {!committee.length && !trustees.length &&
          <a className="button button-outline" href={emailLink(email, 'TAGS leadership')}>
            Email the committee <ArrowRight size={18} aria-hidden="true" />
          </a>}
      </div>
    </section>
  )
}
