import { useEffect, useRef, useState } from 'react'
import { Menu, UsersRound, X } from 'lucide-react'

export const navigation = [
  ['home', 'Home'],
  ['about', 'About'],
  ['festivals', 'Festivals'],
  ['culture', 'Culture & Food'],
  ['events', 'Events'],
  ['gallery', 'Gallery'],
  ['members', 'Our Team'],
  ['membership', 'Membership'],
  ['contact', 'Contact'],
]

export function Brand({ organization, onClick }) {
  return (
    <a className="brand" href="/#home" onClick={onClick}>
      <img src={organization.logo} alt="" width="72" height="72" />
      <span className="brand-name">
        <strong>{organization.shortName}</strong>{' '}
        <span>Telangana Association of Greater St. Louis</span>
      </span>
      <span className="sr-only"> home</span>
    </a>
  )
}

function useCurrentSection(header) {
  const [current, setCurrent] = useState('home')
  useEffect(() => {
    const sections = navigation.map(([id]) => document.getElementById(id)).filter(Boolean)
    const update = () => {
      const nearTop = header.current.offsetHeight + 60
      const section = sections.findLast(el => el.getBoundingClientRect().top <= nearTop)
      const atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2
      const target = sections.find(el => el.id === window.location.hash.slice(1))
      const targetTop = target?.getBoundingClientRect().top
      if (target && targetTop >= 0 && (targetTop <= nearTop || atBottom)) {
        setCurrent(target.id)
      } else if (atBottom) {
        setCurrent('contact')
      } else {
        setCurrent(section?.id ?? 'home')
      }
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    window.addEventListener('hashchange', update)
    return () => {
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
      window.removeEventListener('hashchange', update)
    }
  }, [header])
  return current
}

export default function Header({ organization }) {
  const [open, setOpen] = useState(false)
  const header = useRef(null)
  const toggle = useRef(null)
  const current = useCurrentSection(header)
  const close = () => setOpen(false)

  useEffect(() => {
    if (!open) return
    function clickOutside(event) {
      if (!header.current.contains(event.target)) setOpen(false)
    }
    const wide = window.matchMedia('(min-width: 1120px)')
    wide.addEventListener('change', close)
    document.addEventListener('pointerdown', clickOutside)
    return () => {
      wide.removeEventListener('change', close)
      document.removeEventListener('pointerdown', clickOutside)
    }
  }, [open])

  return (
    <header
      className="masthead" ref={header}
      onKeyDown={event => {
        if (open && event.key === 'Escape') {
          close()
          toggle.current.focus()
        }
      }}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) close()
      }}
    >
      <div className="header-content">
        <Brand organization={organization} onClick={close} />
        <button type="button" className="menu-toggle icon-button" ref={toggle}
          aria-expanded={open} aria-controls="main-menu"
          aria-label={open ? 'Close navigation' : 'Open navigation'}
          onClick={() => setOpen(value => !value)}>
          {open ? <X /> : <Menu />}
        </button>
        <nav id="main-menu" aria-label="Main" className={open ? 'main-menu is-open' : 'main-menu'}>
          {navigation.filter(([id]) => id !== 'membership').map(([id, label]) => (
            <a key={id} href={'#' + id} onClick={close}
              aria-current={current === id ? 'location' : undefined}>
              {label}
            </a>
          ))}
        </nav>
        <a className="button button-gold membership-link" href="#membership" onClick={close}
          aria-current={current === 'membership' ? 'location' : undefined}>
          <UsersRound size={19} aria-hidden="true" />
          Membership
        </a>
      </div>
    </header>
  )
}
