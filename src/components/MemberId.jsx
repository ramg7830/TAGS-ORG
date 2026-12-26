import { useState, useRef } from 'react'
import { Copy, Check, ChevronDown } from 'lucide-react'
import { api } from '../api'

export function MemberReceipt({ memberId }) {
  const fullCode = memberId.includes('.')
  const [copied, setCopied] = useState(false)
  const input = useRef(null)
  async function copy() {
    try {
      await navigator.clipboard.writeText(memberId)
      setCopied(true)
    } catch {
      setCopied(false)
      input.current?.select()
    }
  }
  return (
    <div className="id-receipt">
      <label htmlFor="new-member-id">{fullCode ? 'Private autofill code' : 'Save your Member ID'}</label>
      <div className="id-row">
        <input ref={input} id="new-member-id" readOnly value={memberId} onFocus={(e) => e.target.select()} />
        <button className="button button-green" type="button" onClick={copy}>
          {copied ? <Check size={16} /> : <Copy size={16} />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <p>
        {fullCode
          ? 'Keep the full code private. Anyone with it can retrieve your contact details and address.'
          : 'Keep your ID private. Use it with your registered email or phone to fill in RSVP, volunteer and contribution forms.'}
      </p>
    </div>
  )
}

export function MemberLookup({ kind, profile, onLoad, busy, looking, setLooking }) {
  const [id, setId] = useState('')
  const [contact, setContact] = useState('')
  const contactInput = useRef(null)
  const shortId = /^TAGS-[a-f0-9]{10}$/i.test(id.trim())
  const [error, setError] = useState('')
  async function get() {
    if (looking || busy || !id.trim()) return
    if (shortId && !contact.trim()) {
      contactInput.current?.focus()
      return
    }
    setLooking(true)
    setError('')
    try {
      const details = await api('member-lookup', 'POST', {
        memberId: id.trim(),
        kind,
        memberContact: shortId ? contact.trim() : undefined,
      })
      onLoad(details)
    } catch (e) {
      setError(e.message)
    } finally {
      setLooking(false)
    }
  }
  function reset() {
    setId('')
    setContact('')
    setError('')
    if (profile) onLoad(null)
  }
  return (
    <div className="wide id-panel">
      <label htmlFor="member-id">Member ID (optional)</label>
      <div className="id-row">
        <input
          id="member-id"
          name="memberId"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="TAGS-XXXXXXXXXX"
          maxLength={80}
          value={id}
          readOnly={!!profile || looking || busy}
          onChange={(e) => {
            setId(e.target.value)
            setContact('')
            setError('')
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              if (!profile) get()
            }
          }}
        />
        {profile ? (
          <button className="button secondary" type="button" disabled={busy} onClick={reset}>
            Clear
          </button>
        ) : (
          <button
            type="button"
            className="button button-green"
            disabled={busy || looking || !id.trim()}
            onClick={get}
          >
            {looking ? 'Loading…' : 'GET'}
          </button>
        )}
      </div>
      {shortId && (
        <label className="member-contact" hidden={!!profile}>
          Registered email or phone
          <input
            ref={contactInput}
            type={profile ? 'hidden' : 'text'}
            name="memberContact"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={254}
            placeholder="Email or phone used at registration"
            value={contact}
            readOnly={!!profile || looking || busy}
            onChange={(e) => {
              setContact(e.target.value)
              setError('')
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                get()
              }
            }}
          />
        </label>
      )}
      {error && (
        <p role="alert" className="problem">
          {error}
        </p>
      )}
      {profile ? (
        <p role="status">Details filled in. Clear to use a different contact.</p>
      ) : (
        <p>
          {shortId
            ? 'Enter your registered email or phone, then select GET.'
            : 'Use a Member ID or full code to fill in your details, or leave this blank.'}
          {id && (
            <button type="button" disabled={busy || looking} className="clear-id" onClick={reset}>
              Clear ID
            </button>
          )}
        </p>
      )}
    </div>
  )
}

export const addressFields = [
  ['street1', 'Street address', 'address-line1', 150],
  ['street2', 'Apartment or suite (optional)', 'address-line2', 150],
  ['city', 'City', 'address-level2', 80],
  ['county', 'County (optional)', 'off', 80],
  ['state', 'State or province', 'address-level1', 80],
  ['zip', 'ZIP or postal code', 'postal-code', 20],
  ['country', 'Country', 'country-name', 80],
]

export function Address() {
  const [open, setOpen] = useState(false)
  return (
    <div className="wide mailing-address">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="address-fields"
        onClick={() => setOpen(!open)}
      >
        Address (optional) <ChevronDown size={18} aria-hidden="true" />
      </button>
      <div hidden={!open} id="address-fields">
        <p>Collapse to skip. To save an address, include street, city, state and ZIP.</p>
        <div className="tags-form">
          {addressFields.map(([name, label, complete, max]) => (
            <label key={name} className={name === 'country' ? 'wide' : ''}>
              {label}
              <input
                disabled={!open}
                name={name}
                autoComplete={complete}
                maxLength={max}
                defaultValue={name === 'country' ? 'US' : ''}
              />
            </label>
          ))}
        </div>
      </div>
    </div>
  )
}
