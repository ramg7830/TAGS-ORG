import { useEffect, useState } from 'react'
import { ArrowUp, Check, Copy, Mail, MapPin } from 'lucide-react'
import { emailLink } from '../content'
import { Brand, navigation } from './Header'

function EmailAddress({ email }) {
  const [message, setMessage] = useState('')
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(''), 3500)
    return () => clearTimeout(timer)
  }, [message])
  async function copy() {
    try {
      await navigator.clipboard.writeText(email)
      setMessage('Email copied')
    } catch {
      setMessage('Select the address above to copy it.')
    }
  }

  return (
    <div className="contact-email">
      <a href={emailLink(email)}><Mail size={19} aria-hidden="true" />{email}</a>
      {navigator.clipboard?.writeText &&
        <button className="icon-button" onClick={copy} aria-label="Copy email address" title="Copy email address">
          {message === 'Email copied' ? <Check size={17} /> : <Copy size={17} />}
        </button>}
      <span role="status">{message}</span>
    </div>
  )
}

export default function Footer({ organization, onCredits }) {
  return (
    <footer className="footer" id="contact">
      <div className="wrap">
        <div className="footer-main">
          <div className="footer-brand">
            <Brand organization={organization} />
          </div>
          <nav aria-label="Footer">
            {navigation.slice(1, -1).map(([id, label]) => <a href={'#' + id} key={id}>{label}</a>)}
          </nav>
          <section aria-labelledby="contact-heading">
            <h2 id="contact-heading">Contact TAGS</h2>
            <div className="location"><MapPin size={19} aria-hidden="true" />{organization.location}</div>
            <EmailAddress email={organization.email} />
            {organization.socials.map(({ name, url }) => <a className="social" href={url} key={name}>{name}</a>)}
          </section>
        </div>
        <div className="footer-base">
          <small>© {new Date().getFullYear()} {organization.name}</small>
          <a href="#admin">Admin login</a>
          <button onClick={onCredits} aria-haspopup="dialog">Photo credits</button>
          <a href="#home">Back to top <ArrowUp size={16} aria-hidden="true" /></a>
        </div>
      </div>
    </footer>
  )
}
