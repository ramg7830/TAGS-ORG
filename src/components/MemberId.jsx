import { useState, useRef, useEffect } from 'react'
import { Copy, Check, ChevronDown } from 'lucide-react'
import { api } from '../api'
import { lookupDetail } from '../content/memberLookup'

export function ForgetAutofill({ onForget, disabled }) {
  const [state, setState] = useState('')
  async function forget() {
    setState('busy')
    try {
      await api('member-forget', 'POST', {})
      setState('done')
      onForget?.()
    } catch {
      setState('error')
    }
  }
  if (state === 'done') return <p role="status">Autofill cleared on this browser.</p>
  return (
    <p>
      <button type="button" className="contact-help" disabled={disabled || state === 'busy'} onClick={forget}>
        Forget this browser
      </button>
      {state === 'error' && <span role="alert"> Couldn’t clear autofill. Try again.</span>}
    </p>
  )
}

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
          : 'Keep your ID private. For 30 minutes on this browser, use your Member ID, phone or email to fill in RSVP, volunteer and contribution forms.'}
      </p>
      {!fullCode && <ForgetAutofill />}
    </div>
  )
}

export function MemberLookup({ kind, profile, onLoad, busy, looking, setLooking }) {
  const [id, setId] = useState('')
  const [contact, setContact] = useState('')
  const contactInput = useRef(null)
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState('')
  const type = lookupDetail(id)?.type
  const secondLabel = {
    id: 'Registered email or phone',
    email: 'Registered phone or Member ID',
    phone: 'Registered email or Member ID',
  }[type]

  useEffect(() => {
    if (confirm) contactInput.current?.focus()
  }, [confirm])

  async function get() {
    if (looking || busy || profile || !id.trim()) return
    if (!type) {
      setError('Enter a Member ID, phone number or email address.')
      return
    }
    if (confirm && !contact.trim()) {
      contactInput.current?.focus()
      return
    }
    setLooking(true)
    setError('')
    try {
      const details = await api('member-lookup', 'POST', {
        memberId: id.trim(),
        kind,
        memberContact: confirm ? contact.trim() : undefined,
      })
      onLoad(details)
    } catch (e) {
      if (e.status === 404 && !confirm && secondLabel) {
        setConfirm(true)
      } else {
        setError(e.message)
      }
    } finally {
      setLooking(false)
    }
  }

  function change(value) {
    setId(value)
    setContact('')
    setError('')
    setConfirm(false)
    if (profile) onLoad(null)
  }
  function enter(e) {
    if (e.key === 'Enter') {
      e.preventDefault()
      get()
    }
  }
  return (
    <div className="wide id-panel">
      <label htmlFor="member-id">Member ID, phone or email (optional)</label>
      <div className="id-row">
        <input
          id="member-id"
          name="memberId"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="ID, phone or email"
          maxLength={254}
          value={id}
          readOnly={!!profile || looking || busy}
          onChange={(e) => change(e.target.value)}
          onKeyDown={enter}
        />
        {profile ? (
          <button className="button secondary" type="button" disabled={busy} onClick={() => change('')}>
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
      {confirm && (
        <label className="member-contact" hidden={!!profile}>
          {secondLabel}
          <input
            ref={contactInput}
            type={profile ? 'hidden' : 'text'}
            name="memberContact"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={254}
            value={contact}
            readOnly={!!profile || looking || busy}
            onChange={(e) => {
              setContact(e.target.value)
              setError('')
            }}
            onKeyDown={enter}
          />
        </label>
      )}
      {error && (
        <p role="alert" className="problem">
          {error}
        </p>
      )}
      {profile ? (
        <>
          <p role="status">Details filled in. Clear to enter a different contact.</p>
          <ForgetAutofill disabled={busy} onForget={() => change('')} />
        </>
      ) : (
        <p aria-live="polite">
          {confirm
            ? 'Confirm one more detail, then select GET. This browser will remember you for 30 minutes.'
            : 'Select GET to fill in your details, or leave this blank and enter them below.'}
          {id && (
            <button type="button" disabled={busy || looking} className="clear-id" onClick={() => change('')}>
              Clear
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
