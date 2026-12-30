import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, readdirSync } from 'node:fs'
import { randomBytes, createHash, generateKeyPairSync } from 'node:crypto'
import sharp from 'sharp'
import worker from '../worker/index.js'
import { encryptLogin, passwordError } from '../src/login.js'
import { api } from '../src/api.js'
import { stLouisDate } from '../src/content/events.js'
import { trustees as originalTrustees } from '../src/content/organization.js'

const testPrivateKey = JSON.stringify(
  generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ format: 'jwk' }),
)
const origin = 'https://telanganastl.org'
const person = { firstName: 'Anu', lastName: 'Rao', email: 'anu@example.org', phone: '(314) 555-1212' }
const otherPerson = { firstName: 'Mira', lastName: 'Rao', email: 'other@example.com', phone: '3145559000' }
const event = {
  title: 'Bathukamma',
  date: '2099-01-01',
  time: '17:30',
  venue: 'Park',
  groups: 'Cooking, Decoration',
  bathukamma: true,
  published: true,
}

// Use real SQLite constraints and transactional batches. No remote services in CI.
function setup({ superAdmin = false } = {}) {
  const db = new DatabaseSync(':memory:')
  for (const file of readdirSync('database/migrations').sort())
    db.exec(readFileSync('database/migrations/' + file, 'utf8'))
  const DB = {
    prepare(sql) {
      const stmt = db.prepare(sql)
      const exec = (...values) => {
        const args = values.map((x) => (x instanceof ArrayBuffer ? new Uint8Array(x) : x))
        return {
          bind: exec,
          first: () => stmt.get(...args),
          run: () => stmt.run(...args),
          all: () => ({ results: stmt.all(...args), meta: db.prepare('SELECT changes() AS changes').get() }),
        }
      }
      return exec()
    },
    batch(stmts) {
      db.exec('BEGIN')
      try {
        const result = stmts.map((s) => s.all())
        db.exec('COMMIT')
        return result
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    },
  }
  const limiter = { limit: () => ({ success: true }) }
  const env = {
    DB,
    LOGIN_PRIVATE_JWK: testPrivateKey,
    SIGNINS: limiter,
    SUBMISSIONS: limiter,
    LOOKUPS: limiter,
  }
  const key = randomBytes(32).toString('hex')
  const hash = 'key-v1:' + createHash('sha256').update(key).digest('hex')
  db.exec(`INSERT INTO users(first_name,last_name,email) VALUES ('System','Admin','anu@example.org');
    INSERT INTO user_accounts(user_id,login_email,verified_at,password_hash)
      VALUES(1,'anu@example.org',unixepoch(),'${hash}');
    INSERT INTO user_roles SELECT 1,id FROM roles WHERE name='${superAdmin ? 'Super-Admin' : 'Admin'}';`)
  let cookie = ''
  let autofillCookie = ''
  let challengeCookie = ''
  const background = []
  const ctx = { waitUntil: (promise) => background.push(promise) }
  const flush = () => Promise.all(background.splice(0))
  async function call(path, method = 'GET', body, expected = 200, headers = {}) {
    const r = await worker.fetch(
      new Request(origin + '/api/' + path, {
        method,
        headers: {
          Origin: origin,
          'Content-Type': 'application/json',
          'X-TAGS-Request': '1',
          Cookie: [cookie, challengeCookie].filter(Boolean).join('; '),
          ...headers,
        },
        body: JSON.stringify(body),
      }),
      env,
      ctx,
    )
    const data = await r.json()
    assert.equal(r.status, expected, method + ' ' + path + ' ' + JSON.stringify(data))
    const autofill = r.headers.get('Set-Cookie')
    if (path === 'login/challenge' && r.ok) {
      assert.equal(r.headers.get('Cache-Control'), 'no-store')
      assert.match(
        autofill,
        /^__Host-tags-login=[0-9a-f]{64}; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=90$/,
      )
      challengeCookie = autofill.split(';')[0]
    }
    if (autofill?.startsWith('__Host-tags-autofill=')) {
      assert.match(autofill, /Secure; HttpOnly; SameSite=Strict; Max-Age=(1800|0)$/)
      autofillCookie = autofill.split(';')[0]
    }
    if (r.headers.get('Set-Cookie') && path === 'login') {
      const token = r.headers.get('Set-Cookie')
      assert.match(token, /Secure; HttpOnly; SameSite=Strict/)
      cookie = token.split(';')[0]
    }
    return data
  }
  async function signInAs(credentials, expected = 200) {
    const start = await call('login/challenge', 'POST', {}, expected === 429 ? 429 : 200)
    if (expected === 429) return start
    return call('login', 'POST', await encryptLogin(start, credentials), expected)
  }
  async function password(path, credentials, expected = 200) {
    const start = await call('login/challenge', 'POST', {})
    const encrypted = await encryptLogin(start, credentials, path)
    assert(!JSON.stringify(encrypted).includes(credentials.newPassword))
    assert(!JSON.stringify(encrypted).includes(credentials.key))
    return call(path, 'POST', encrypted, expected)
  }
  const login = (expected = 200) => signInAs({ email: person.email, key }, expected)
  return {
    db,
    env,
    call,
    login,
    flush,
    session: () => ({ Cookie: cookie }),
    signInAs,
    password,
    challenge: () => ({ Cookie: challengeCookie }),
    key,
    browser: () => ({ Cookie: autofillCookie }),
  }
}

test('admin access requires a valid session and current role, and rejects cross-site writes', async () => {
  const { signInAs, call, db, login, env } = setup()
  await call('admin/dashboard', 'GET', undefined, 401)
  await call('admin/events', 'POST', event, 401)
  await call('admin/memberships/1', 'PATCH', { status: 'approved' }, 401)
  await call('admin/offices', 'PUT', {}, 401)
  await call('admin/roster/general', 'GET', undefined, 401)
  await signInAs({ email: person.email, key: 'invalid' }, 401)
  await login()
  await call('admin/dashboard')
  await call('admin/events', 'POST', event, 403, { Origin: 'https://example.org' })
  await call('admin/logout', 'POST', {})
  await call('admin/dashboard', 'GET', undefined, 401)
  await login()
  db.exec('DELETE FROM user_roles')
  await call('admin/dashboard', 'GET', undefined, 401)
  await login(401)
  assert.equal(db.prepare('SELECT count(*) n FROM login_failures').get().n, 2)
  env.SIGNINS = { limit: () => ({ success: false }) }
  await login(429)
})

test('a public application cannot claim an existing account or grant itself access', async () => {
  const { call, db, login } = setup()
  const body = {
    ...registration,
    transactionId: 'receipt-1',
    status: 'approved',
    role: 'Admin',
    user_id: 1,
  }
  await call('memberships', 'POST', body, 202)
  await call('memberships', 'POST', body, 409)
  await call('memberships', 'POST', { ...body, plan: 'admin' }, 400)
  await login()
  const { memberships } = await call('admin/dashboard')
  assert.equal(memberships.length, 1)
  assert.equal(memberships[0].status, 'pending')
  await call('admin/memberships/1', 'PATCH', { status: 'approved' })
  await call(
    'admin/memberships/1',
    'PATCH',
    { status: 'cancelled', declineReason: 'Could not verify payment.' },
    409,
  )
  const row = db.prepare('SELECT * FROM membership_summary').get()
  assert.equal(row.status, 'approved')
  assert.equal(row.paid, 0)
  assert.notEqual(row.user_id, 1)
  assert.equal(
    db.prepare('SELECT name FROM user_roles JOIN roles ON role_id=roles.id WHERE user_id=2').get().name,
    'Member',
  )
  await call('memberships', 'POST', { ...body, plan: 'life', transactionId: 'receipt-2' }, 400)
  await call('memberships', 'POST', { ...body, plan: 'single_annual', transactionId: 'receipt-2' }, 409)
  await call(
    'memberships',
    'POST',
    { ...body, ...otherPerson, plan: 'single_annual', transactionId: 'receipt-2' },
    202,
  )
  await call('admin/memberships/2', 'PATCH', {
    status: 'cancelled',
    declineReason: 'Could not verify payment.',
  })
  assert.equal(db.prepare('SELECT count(*) n FROM user_accounts').get().n, 1)
})

test('publishing, group selection, RSVP, pledges and edits preserve privacy and submissions', async () => {
  const { call, db, login } = setup()
  await login()
  await call('admin/events', 'POST', { ...event, date: '2026-02-30' }, 400)
  await call('admin/events', 'POST', event, 201)
  await call('admin/events', 'POST', { ...event, published: false }, 201)
  const admin = await call('admin/dashboard')
  const current = admin.events[0]
  assert.equal((await call('community')).events.length, 1)
  const detail = { ...person, eventId: 1, groupId: 1, attendees: 4, bringing: true }
  await call('volunteers', 'POST', { ...detail, groupId: 3 }, 400)
  await call('volunteers', 'POST', detail, 202)
  await call('rsvps', 'POST', { ...detail, attendees: 0 }, 400)
  await call('rsvps', 'POST', detail, 202)
  await call('rsvps', 'POST', { ...detail, attendees: 10 }, 409)
  const pledge = { ...detail, amount: '25.01', requestId: crypto.randomUUID() }
  await call('pledges', 'POST', { ...pledge, amount: '3.001' }, 400)
  await call('pledges', 'POST', pledge, 202)
  await call('pledges', 'POST', pledge, 202)
  await call('pledges', 'POST', { ...pledge, eventId: '', requestId: crypto.randomUUID() }, 202)
  const edit = { ...event, groups: 'Pickup', published: false, revision: current.revision }
  await call('admin/events/1', 'PUT', edit)
  await call('admin/events/1', 'PUT', edit, 409)
  assert.equal((await call('community')).events.length, 0)
  await call('rsvps', 'POST', detail, 409)
  const list = await call('admin/roster/1')
  assert.equal(list.rsvps[0].attendee_count, 4)
  assert.equal(list.rsvps[0].bringing_bathukamma, 1)
  assert.equal(list.volunteers[0].group_name, 'Cooking')
  assert.equal(list.pledges.length, 1)
  assert.equal(list.pledges[0].amount_cents, 2501)
  assert.equal((await call('admin/roster/general')).pledges.length, 1)
  assert.equal(db.prepare('SELECT count(*) n FROM contributions').get().n, 0)
  assert(!JSON.stringify(await call('community')).includes(person.email))
})

test('trustee swaps publish together and never change admin roles', async () => {
  const { call, db, login } = setup()
  await login()
  const { committee, revision } = await call('admin/dashboard')
  const ids = committee.map((p) => p.id)
  const assignments = [ids[1], ids[0], null, ...ids.slice(3)]
  await call('admin/offices', 'PUT', { assignments: ids.map(() => ids[0]), revision }, 400)
  await call('admin/offices', 'PUT', { assignments, revision })
  await call('admin/offices', 'PUT', { assignments: ids, revision }, 409)
  assert.deepEqual(
    (await call('community')).committee.map((p) => p.id),
    assignments,
  )
  assert.equal(db.prepare('SELECT count(*) n FROM user_roles').get().n, 1)
})

test('Super-Admins can remove trustees and restore their original portrait IDs', async () => {
  const { call, login, db } = setup({ superAdmin: true })
  const before = await call('community')
  assert.deepEqual(
    before.trustees,
    originalTrustees.map(({ id, name }) => ({ id, name })),
  )
  assert.equal(before.revision, undefined)
  const { id, name } = before.trustees.at(-1)
  const path = 'admin/trustees/' + id
  await call('admin/trustees', 'POST', { name: 'Someone New' }, 401)
  await call(path, 'DELETE', { revision: 1 }, 401)
  await login()
  await call(path, 'DELETE', { revision: 1 }, 403, { Origin: 'https://other.example' })
  for (const value of ['', '   ', '<script>', 'a'.repeat(121), 5]) {
    await call('admin/trustees', 'POST', { name: value }, 400)
  }
  await call('admin/trustees', 'POST', { name: '  SHARATH   rao  ' }, 409)
  const { revision } = await call('admin/dashboard')
  await call(path, 'DELETE', { revision })
  const after = await call('community')
  assert.deepEqual(after.committee, before.committee)
  assert(!after.trustees.some((t) => t.id === id))
  const restored = await call('admin/trustees', 'POST', { name }, 201)
  assert.deepEqual(restored, { id, name })
  await call(path, 'DELETE', { revision }, 409)
  assert.deepEqual((await call('community')).trustees, before.trustees)
  assert.equal(db.prepare('SELECT count(*) n FROM user_roles').get().n, 1)
})

test('new trustees can hold office and removal clears only their position, invalidating stale forms', async () => {
  const { call, login, db } = setup({ superAdmin: true })
  await login()
  const added = await call('admin/trustees', 'POST', { name: '  Priya    Reddy ', role: 'Admin' }, 201)
  assert.equal(added.name, 'Priya Reddy')
  assert.deepEqual((await call('community')).trustees.at(-1), added)
  const path = 'admin/trustees/' + added.id
  const { committee, revision } = await call('admin/dashboard')
  const assignments = committee.map((t) => t.id)
  assignments[0] = added.id
  await call('admin/offices', 'PUT', { assignments, revision })
  await call(path, 'DELETE', { revision }, 409)
  const updated = await call('admin/dashboard')
  assert.deepEqual(updated.committee[0], { ...added, role: 'President' })
  await call(path, 'DELETE', { revision: updated.revision })
  const removed = await call('admin/dashboard')
  assert.equal(removed.committee[0].id, null)
  assert.equal(removed.committee[0].name, '')
  assert.deepEqual(removed.committee.slice(1), committee.slice(1))
  assert(!JSON.stringify(await call('community')).includes(added.name))
  assert.equal(removed.revision, updated.revision + 1)
  await call('admin/offices', 'PUT', { assignments, revision: removed.revision }, 400)
  await call(
    'admin/offices',
    'PUT',
    { assignments: committee.map((t) => t.id), revision: updated.revision },
    409,
  )
  assert.equal((await call('community')).committee[0].id, null)
  assert.equal(db.prepare('SELECT count(*) n FROM users').get().n, 1)
  assert.equal(db.prepare('SELECT count(*) n FROM user_roles').get().n, 1)
  assert.equal(db.prepare('SELECT updated_by FROM trustees WHERE id=?').get(added.id).updated_by, 1)
})

test('expired and disabled sessions are rejected and cannot be reused', async () => {
  const { call, db, login } = setup()
  await login()
  db.exec('UPDATE user_accounts SET disabled_at=unixepoch()')
  await call('admin/dashboard', 'GET', undefined, 401)
  await login(401)
  db.exec(
    'UPDATE user_accounts SET disabled_at=NULL,registered_at=unixepoch()-9000,verified_at=unixepoch()-9000',
  )
  await call('admin/dashboard', 'GET', undefined, 401)
  await login()
  db.exec("UPDATE user_accounts SET password_hash='rotated'")
  await call('admin/dashboard', 'GET', undefined, 401)
  assert.equal(db.prepare("SELECT count(*) AS n FROM session_history WHERE status='active'").get().n, 0)
  const token = randomBytes(32).toString('hex')
  db.prepare(
    'INSERT INTO login_sessions(user_id,token_hash,started_at,last_seen_at,idle_timeout_seconds,expires_at) VALUES(1,?,unixepoch()-2000,unixepoch()-1900,1800,unixepoch()+800)',
  ).run(createHash('sha256').update(token).digest())
  await call('admin/dashboard', 'GET', undefined, 401, { Cookie: '__Host-tags=' + token })
  assert.equal(db.prepare("SELECT count(*) AS n FROM session_history WHERE status='expired'").get().n, 1)
})

const year = Number(stLouisDate().slice(0, 4))
const registration = {
  ...person,
  age: '35',
  gender: 'Female',
  plan: 'family_annual',
  transactionId: 'receipt-2026-F',
}
const address = {
  street1: '123 Example Lane',
  street2: 'Apt 2',
  city: 'St. Louis',
  county: 'St. Louis',
  state: 'MO',
  zip: '01234',
  country: 'US',
}

function captureEmail(t, env, respond = () => Response.json({ id: crypto.randomUUID() })) {
  const messages = []
  env.RESEND_API_KEY = 'test-only'
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    messages.push({ url, ...init, body: JSON.parse(init.body) })
    return respond(messages.length)
  })
  return messages
}

test('only first approvals issue IDs, in approval order within the selected year', async () => {
  const { db, call, login, browser } = setup()
  for (const invalid of [null, '', [year], year - 1, year + 2, year + '.0'])
    await call('memberships', 'POST', { ...registration, year: invalid }, 409)
  await call('memberships', 'POST', { ...registration, firstName: '123' }, 400)
  for (const [index, selected] of [year + 1, year + 1, year, year + 1].entries()) {
    const result = await call('memberships', 'POST', {
      ...registration,
      year: String(selected),
      firstName: ['asha', 'arun', 'sAM', 'amit'][index],
      phone: '314555120' + index,
      lastName: 'rao',
      email: 'person' + index + '@example.org',
      transactionId: 'payment-' + index,
    }, 202)
    assert.deepEqual(result, { ok: true, year: selected, people: 1 })
  }
  assert.equal(browser().Cookie, '')
  assert.equal(db.prepare('SELECT count(*) n FROM member_cards').get().n, 0)
  await call('member-lookup', 'POST', {
    memberId: 'person0@example.org', memberContact: '3145551200', kind: 'rsvps',
  }, 404)
  await login()
  assert((await call('admin/dashboard')).memberships.every((m) => m.memberRef === null))
  const approve = (id, code) => call('admin/memberships/' + id, 'PATCH', { status: 'approved' }, code)
  await call('admin/memberships/4', 'PATCH', { status: 'cancelled', declineReason: 'Duplicate' })
  await approve(2)
  await approve(2, 409)
  await approve(3)
  await approve(1)
  assert.deepEqual(Object.fromEntries((await call('admin/dashboard')).memberships.map((m) => [m.id, m.memberRef])), {
    1: 'TAGS-' + (year + 1) + '-AR1001',
    2: 'TAGS-' + (year + 1) + '-AR1000',
    3: 'TAGS-' + year + '-SR1000',
    4: null,
  })
  db.exec('UPDATE member_sequences SET last_number=9999')
  await call('memberships', 'POST', registration, 202)
  await approve(5, 409)
  assert.equal(db.prepare('SELECT status FROM memberships WHERE id=5').get().status, 'pending')
  assert.equal(db.prepare("SELECT count(*) n FROM membership_emails WHERE kind='confirmation'").get().n, 3)
})

test('upgrade preserves approved cards, retires provisional IDs and stops outstanding approval alerts', () => {
  const db = new DatabaseSync(':memory:')
  const migration = '0017_approved_member_ids.sql'
  for (const file of readdirSync('database/migrations').sort().filter((file) => file < migration))
    db.exec(readFileSync('database/migrations/' + file, 'utf8'))
  db.exec(`
    INSERT INTO users(first_name,last_name,email) VALUES ('Ann','Rao','a@example.org'),('Sam','Patel','b@example.org');
    INSERT INTO user_accounts(user_id,login_email) VALUES (1,'admin@example.org');
    INSERT INTO memberships(user_id,membership_type,membership_year) VALUES (1,'family_annual',2025),(2,'single_annual',2027);
    UPDATE memberships SET status='approved',reviewed_by=1 WHERE id=1;
    INSERT INTO member_cards(user_id,lookup_hash) VALUES (2,randomblob(32));
    INSERT INTO member_autofill_sessions VALUES(randomblob(32),2,unixepoch()+300);
    INSERT INTO contribution_pledges(request_id,user_id,member_id,amount_cents)
      SELECT member_ref,user_id,member_ref,500 FROM member_cards;
  `)
  const legacy = db.prepare('SELECT member_ref FROM member_cards WHERE user_id=1').get().member_ref
  db.exec(readFileSync('database/migrations/' + migration, 'utf8'))
  assert.deepEqual(db.prepare('SELECT member_id FROM contribution_pledges ORDER BY user_id').all().map((r) => r.member_id), [legacy, null])
  assert.equal(db.prepare('SELECT count(*) n FROM member_autofill_sessions').get().n, 0)
  assert.equal(db.prepare("SELECT next_attempt_at FROM membership_emails WHERE kind='approval'").get().next_attempt_at, null)
  db.exec("UPDATE memberships SET status='approved',reviewed_by=1 WHERE id=2")
  assert.equal(db.prepare('SELECT member_ref FROM member_cards WHERE user_id=2').get().member_ref, 'TAGS-2027-SP1000')
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
})

test('registration notifies both parties and approval sends the ID only to the member', async (t) => {
  const { call, login, env, flush, db } = setup()
  const messages = captureEmail(t, env)
  const body = {
    ...registration,
    address,
    comments: 'private comment',
    familyMembers: [{ firstName: 'Minor', lastName: 'Example', age: 8, gender: 'Female' }],
  }
  const result = await call('memberships', 'POST', body, 202)
  await flush()
  assert.equal(result.membershipId, undefined)
  assert.equal(result.emailQueued, true)
  assert.equal(result.memberId, undefined)
  const ref = 'TAGS-' + year + '-AR1000'
  const contact = 'tags.stl@gmail.com'
  assert.deepEqual(
    messages.map((m) => m.body.to),
    [[person.email], [contact]],
  )
  assert.match(messages[0].body.subject, /received/)
  assert.match(messages[1].body.text, /https:\/\/telanganastl\.org\/#admin/)
  await call('memberships', 'POST', body, 409)
  await call('admin/memberships/1', 'PATCH', { status: 'approved' }, 401)
  await login()
  await call('admin/memberships/1', 'PATCH', {
    status: 'approved',
    approvalReason: 'Unverified',
    email: 'unrelated@example.org',
  })
  await flush()
  await call('admin/memberships/1', 'PATCH', { status: 'approved' }, 409)
  await worker.scheduled({}, env)
  assert.equal(messages.length, 3)
  assert.deepEqual(messages[2].body.to, [person.email])
  assert.match(messages[2].body.subject, /confirmed/)
  for (const mail of messages.slice(0, 2)) assert.doesNotMatch(mail.body.text, /Amount Received/)
  for (const mail of messages.slice(2)) assert.match(mail.body.text, /^Approval reason: Amount Received$/m)
  assert.equal(db.prepare('SELECT count(*) n FROM membership_payments').get().n, 0)
  for (const mail of messages.slice(0, 2)) assert.doesNotMatch(mail.body.text, /Member ID/)
  assert(messages[2].body.text.includes('Member ID: ' + ref))
  assert.doesNotMatch(messages[2].body.text, /System Admin|anu@example\.org/)
  assert.equal(new Set(messages.map((m) => m.headers['Idempotency-Key'])).size, 3)
  for (const { url, method, headers, body } of messages) {
    assert.equal(url, 'https://api.resend.com/emails')
    assert.equal(method, 'POST')
    assert.equal(headers.Authorization, 'Bearer test-only')
    assert.equal(body.reply_to, contact)
    assert.match(body.from, /membership@telanganastl.org/)
    assert.doesNotMatch(body.text, /\.[0-9a-f]{32}/)
    assert(body.text.includes(year + ' Family Annual'))
    for (const value of [
      registration.transactionId,
      'private comment',
      address.street1,
      'Minor',
      registration.phone,
    ]) {
      assert(!JSON.stringify(body).includes(value))
    }
  }
  const data = await call('admin/dashboard')
  assert.equal(data.emailConfigured, true)
  assert.equal(data.memberships[0].approvalReason, 'Amount Received')
  assert.equal(data.memberships[0].reviewedBy, 'System Admin')
  assert.equal(data.memberships[0].declineReason, null)
  assert.deepEqual(data.memberships[0].emails, {
    receipt: 'accepted',
    review: 'accepted',
    confirmation: 'accepted',
  })
  assert.equal(
    db.prepare('SELECT count(*) n FROM membership_emails WHERE accepted_at IS NOT NULL').get().n,
    3,
  )
})

test('delayed delivery never sends an internal approval or exposes a reviewer', async (t) => {
  const { db, env, call, login } = setup()
  await call('memberships', 'POST', { ...registration, email: 'member@example.org' }, 202)
  await login()
  db.exec("UPDATE users SET email='profile@example.org', first_name='Dana',last_name='Patel' WHERE id=1")
  await call('admin/memberships/1', 'PATCH', { status: 'approved', reviewed_by: 2, approver: 'Spoof' })
  db.exec(
    "UPDATE users SET first_name='New' WHERE id=1; UPDATE user_accounts SET verified_at=NULL,password_hash=NULL,login_email='new@example.org' WHERE user_id=1",
  )
  const messages = captureEmail(t, env)
  await worker.scheduled({}, env)
  assert.equal(messages.length, 3)
  assert.deepEqual(messages.map((m) => m.body.to[0]), ['member@example.org', 'tags.stl@gmail.com', 'member@example.org'])
  assert.match(messages[1].body.subject, /New TAGS membership application/)
  for (const m of messages.slice(0, 2)) assert.doesNotMatch(m.body.text, /Member ID/)
  assert.match(messages[2].body.text, /Member ID: TAGS-/)
  for (const { body } of messages.filter((m) => m.body.to[0] === 'member@example.org'))
    assert.doesNotMatch(body.text, /Patel|anu@example/)
})

test('upgrading the email queue preserves previous jobs without retroactive approval notices', () => {
  const db = new DatabaseSync(':memory:')
  const migration = '0010_approval_alerts.sql'
  for (const file of readdirSync('database/migrations')
    .sort()
    .filter((f) => f < migration))
    db.exec(readFileSync('database/migrations/' + file, 'utf8'))
  db.exec(`INSERT INTO users(first_name,last_name,email) VALUES('A','Member','a@example.org');
    INSERT INTO user_accounts(user_id,login_email) VALUES(1,'reviewer@example.org');
    INSERT INTO memberships(user_id,membership_type,membership_year,submitted_at,applicant_age,applicant_gender,payment_transaction_id)
    VALUES (1,'single_annual',2026,unixepoch(),34,'Female','test-001');
    UPDATE memberships SET status='approved', reviewed_by=1, reviewed_at=unixepoch();
    UPDATE membership_emails SET attempts=1,provider_id='abc',accepted_at=unixepoch(),next_attempt_at=NULL WHERE kind='receipt';`)
  const jobs = () =>
    db
      .prepare(
        'SELECT id,membership_id,kind,send_key,created_at,attempts,next_attempt_at,accepted_at,provider_id FROM membership_emails ORDER BY id',
      )
      .all()
  const original = jobs()
  assert.equal(original.length, 3)
  db.exec(readFileSync('database/migrations/' + migration, 'utf8'))
  assert.deepEqual(jobs(), original)
  db.exec(`INSERT INTO memberships(user_id,membership_type,membership_year,submitted_at,applicant_age,applicant_gender,payment_transaction_id)
    VALUES(1,'single_annual',2027,unixepoch(),35,'Female','test-002');
    UPDATE memberships SET status='cancelled',reviewed_by=1,reviewed_at=unixepoch() WHERE id=2;`)
  const beforeDeclines = db.prepare('SELECT * FROM membership_emails ORDER BY id').all()
  db.exec(readFileSync('database/migrations/0011_decline_notifications.sql', 'utf8'))
  db.exec(readFileSync('database/migrations/0012_approval_reason.sql', 'utf8'))
  assert.equal(db.prepare('SELECT approval_reason FROM memberships WHERE id=1').get().approval_reason, null)
  assert.deepEqual(db.prepare('SELECT * FROM membership_emails ORDER BY id').all(), beforeDeclines)
  assert.equal(db.prepare('SELECT decline_reason FROM memberships WHERE id=2').get().decline_reason, null)
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
})

test('only admins can send due mail after enabling email, once for the selected membership', async (t) => {
  const { call, login, env } = setup()
  const path = 'admin/memberships/1/emails'
  await call('memberships', 'POST', registration, 202)
  await call(
    'memberships',
    'POST',
    { ...registration, ...otherPerson, transactionId: 'another' },
    202,
  )
  await call(path, 'POST', {}, 401)
  await login()
  await call('admin/memberships/1', 'PATCH', { status: 'approved' })
  await call(path, 'POST', {}, 503)
  const messages = captureEmail(t, env)
  await call(path, 'POST', {}, 403, { Origin: 'https://other.example' })
  await call(path, 'POST', {})
  await call(path, 'POST', {})
  assert.deepEqual(
    messages.map((m) => m.body.to),
    [[person.email], ['tags.stl@gmail.com'], [person.email]],
  )
  const { memberships } = await call('admin/dashboard')
  assert.equal(memberships.find((m) => m.id === 1).emails.confirmation, 'accepted')
  assert.equal(memberships.find((m) => m.id === 2).emails.receipt, 'queued')
})

test('declines require a member-facing reason and notify only the member and TAGS once', async (t) => {
  const { db, env, call, login, flush } = setup()
  const messages = captureEmail(t, env)
  const email = 'applicant@example.org'
  const { memberId } = await call(
    'memberships',
    'POST',
    { ...registration, email, comments: 'private note' },
    202,
  )
  await flush()
  const path = 'admin/memberships/1'
  const reason = 'We could not match the payment.\nPlease check your Zelle reference.'
  const decision = {
    status: 'cancelled',
    declineReason: '  ' + reason + '  ',
    reviewed_by: 2,
    email: 'spoof@example.org',
  }
  await call(path, 'PATCH', decision, 401)
  await login()
  for (const declineReason of [undefined, null, {}, '', ' \t\n ', 'x'.repeat(501), '\u200B']) {
    await call(path, 'PATCH', { status: 'cancelled', declineReason }, 400)
  }
  assert.equal(db.prepare('SELECT status FROM memberships').get().status, 'pending')
  assert.equal(db.prepare('SELECT count(*) n FROM membership_emails').get().n, 2)
  await call(path, 'PATCH', decision)
  await flush()
  await call(path, 'PATCH', decision, 409)
  await call(path, 'PATCH', { status: 'approved' }, 409)
  await worker.scheduled({}, env)
  assert.equal(messages.length, 4)
  const [member, alert] = messages.slice(2).map((m) => m.body)
  assert.deepEqual(member.to, [email])
  assert.deepEqual(alert.to, ['tags.stl@gmail.com'])
  assert.equal(member.reply_to, 'tags.stl@gmail.com')
  assert.match(member.text, /tags\.stl@gmail\.com/)
  assert.doesNotMatch(member.text, /System Admin|anu@example\.org/)
  assert.match(alert.text, /Declined by System Admin.*anu@example\.org/)
  assert.match(alert.text, /Declined on .*C[DS]T/)
  assert.match(alert.text, /Anu Rao/)
  assert.equal(memberId, undefined)
  assert.doesNotMatch(alert.text, /Member ID/)
  assert.equal(db.prepare('SELECT count(*) n FROM member_cards').get().n, 0)
  for (const mail of [member, alert]) {
    assert.match(mail.subject, /declined/i)
    assert.doesNotMatch(mail.text, /Amount Received/)
    assert(mail.text.includes(reason))
    assert(mail.text.includes(year + ' Family Annual'))
    for (const value of [
      'spoof@example.org',
      'private note',
      registration.transactionId,
    ])
      assert(!mail.text.includes(value))
  }
  const [row] = (await call('admin/dashboard')).memberships
  assert.equal(row.declineReason, reason)
  assert.equal(row.reviewedBy, 'System Admin')
  assert.equal(row.approvalReason, null)
  assert.equal(row.status, 'cancelled')
  assert.deepEqual(row.emails, {
    receipt: 'accepted',
    review: 'accepted',
    decline: 'accepted',
    decline_alert: 'accepted',
  })
})

test('a failed TAGS decline alert retries independently with the original reviewer', async (t) => {
  const { db, env, call, login, flush } = setup()
  const messages = captureEmail(t, env, (n) =>
    n === 4 ? new Response(null, { status: 503 }) : Response.json({ id: 'ok' }),
  )
  await call('memberships', 'POST', registration, 202)
  await flush()
  await login()
  await call('admin/memberships/1', 'PATCH', {
    status: 'cancelled',
    declineReason: 'Payment could not be verified.',
  })
  await flush()
  db.exec(
    "UPDATE users SET first_name='Changed' WHERE id=1; UPDATE membership_emails SET next_attempt_at=0 WHERE next_attempt_at IS NOT NULL",
  )
  await worker.scheduled({}, env)
  assert.equal(messages.length, 5)
  assert.deepEqual(messages[4].body.to, ['tags.stl@gmail.com'])
  assert.equal(messages[3].headers['Idempotency-Key'], messages[4].headers['Idempotency-Key'])
  assert.deepEqual(messages[3].body, messages[4].body)
  assert.equal((await call('admin/dashboard')).memberships[0].reviewedBy, 'System Admin')
})

test('unconfigured delivery queues safely, declines and failed applications never send confirmation', async (t) => {
  const { db, env, call, login, flush } = setup()
  await call('memberships', 'POST', { ...registration, email: 'a,b@example.org' }, 400)
  await call('memberships', 'POST', registration, 202)
  await login()
  await call('admin/memberships/1', 'PATCH', {
    status: 'cancelled',
    declineReason: 'Could not verify payment.',
  })
  await flush()
  assert.equal((await call('admin/dashboard')).emailConfigured, false)
  assert.equal(db.prepare('SELECT count(*) n FROM membership_emails WHERE attempts=0').get().n, 4)
  const messages = captureEmail(t, env)
  await worker.scheduled({}, env)
  assert.equal(messages.length, 4)
  assert(!messages.some((m) => m.body.subject.includes('confirmed')))
})

test('retries use the original send key and never repeat an accepted email', async (t) => {
  const { db, env, call, flush } = setup()
  const messages = captureEmail(t, env, (n) => {
    if (n === 1) throw Error('timeout')
    if (n === 3) return new Response(null, { status: 429 })
    return Response.json({ id: 'provider-id' })
  })
  await call('memberships', 'POST', registration, 202)
  await flush()
  await worker.scheduled({}, env)
  assert.equal(messages.length, 2)
  const retry = async () => {
    db.exec('UPDATE membership_emails SET next_attempt_at=0 WHERE next_attempt_at IS NOT NULL')
    await Promise.all([worker.scheduled({}, env), worker.scheduled({}, env)])
  }
  await retry()
  await retry()
  await retry()
  assert.equal(messages.length, 4)
  for (const resend of messages.slice(2)) {
    assert.equal(resend.headers['Idempotency-Key'], messages[0].headers['Idempotency-Key'])
    assert.deepEqual(resend.body, messages[0].body)
  }
  assert.equal(
    db.prepare('SELECT count(*) n FROM membership_emails WHERE provider_id IS NOT NULL').get().n,
    2,
  )
})

test('expired and permanently rejected messages are marked failed without repeated requests', async (t) => {
  const { db, env, call, login } = setup()
  await call('memberships', 'POST', registration, 202)
  db.exec("UPDATE membership_emails SET created_at=unixepoch()-86400 WHERE kind='receipt'")
  const messages = captureEmail(t, env, () => new Response(null, { status: 422 }))
  await worker.scheduled({}, env)
  await worker.scheduled({}, env)
  assert.equal(messages.length, 1)
  await login()
  assert.deepEqual((await call('admin/dashboard')).memberships[0].emails, {
    receipt: 'failed',
    review: 'failed',
  })
})

test('registration requires a reference, accepts no address, and rolls back duplicate submissions', async () => {
  const { db, call } = setup()
  for (const transactionId of [null, undefined, '', '  ', 42, 'X'.repeat(129)])
    await call('memberships', 'POST', { ...registration, transactionId }, 400)
  await call('memberships', 'POST', { ...registration, address: { city: 'Test' } }, 400)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM memberships').get().n, 0)
  const result = await call('memberships', 'POST', registration, 202)
  assert.equal(result.memberId, undefined)
  await call(
    'memberships',
    'POST',
    { ...registration, address, ...otherPerson, transactionId: ' receipt-2026-f ' },
    409,
  )
  assert.equal(db.prepare('SELECT COUNT(*) n FROM addresses').get().n, 0)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM users').get().n, 2)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM membership_payments').get().n, 0)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM member_cards').get().n, 0)
  const other = await call(
    'memberships',
    'POST',
    { ...registration, ...otherPerson, transactionId: 'other' },
    202,
  )
  assert.equal(other.memberId, undefined)
})

test('full codes work without contact confirmation and only membership lookup returns an address', async () => {
  const { call, login, db } = setup()
  await call(
    'memberships',
    'POST',
    { ...registration, address, comments: 'private' },
    202,
  )
  await call('admin/memberships/1/reissue', 'POST', {}, 401)
  await login()
  await call('admin/memberships/1/reissue', 'POST', {}, 409)
  await call('admin/memberships/1', 'PATCH', { status: 'approved' })
  const { memberId } = await call('admin/memberships/1/reissue', 'POST', {})
  const [ref] = memberId.split('.')
  await call('member-lookup', 'POST', { memberId: ref }, 404)
  await call('member-lookup', 'POST', { memberId: ref + '.' + '0'.repeat(32) }, 404)
  await call('member-lookup', 'POST', { memberId }, 403, { Origin: 'https://unrelated.example' })
  await call('member-lookup', 'POST', { memberId, kind: 'memberships' }, 403, { 'X-TAGS-Request': '' })
  const profile = { ...person, phone: '3145551212' }
  assert.deepEqual(await call('member-lookup', 'POST', { memberId, kind: 'memberships' }), {
    ...profile,
    address,
  })
  for (const kind of ['rsvps', 'volunteers', 'pledges'])
    assert.deepEqual(await call('member-lookup', 'POST', { memberId, kind }), profile)
  await call('pledges', 'POST', { memberId: ref, amount: '1', requestId: crypto.randomUUID() }, 404)
  const dashboard = await call('admin/dashboard')
  assert(!JSON.stringify(dashboard).includes(memberId))
  assert.equal(dashboard.memberships[0].transactionId, registration.transactionId)
  assert.equal(dashboard.memberships[0].memberRef, ref)
  assert.equal(dashboard.memberships[0].zip, '01234')
  assert.equal(db.prepare('SELECT address_id FROM users WHERE id=2').get().address_id, 1)
  const replacement = await call('admin/memberships/1/reissue', 'POST', {})
  assert.equal(replacement.memberId.split('.')[0], ref)
  await call('member-lookup', 'POST', { memberId }, 404)
  assert.deepEqual(await call('member-lookup', 'POST', replacement), profile)
})

test('short IDs require a matching email or phone on lookup and submission and never reveal addresses', async () => {
  const { call, login, db } = setup()
  await login()
  await call('admin/events', 'POST', event, 201)
  await call('memberships', 'POST', { ...registration, address }, 202)
  await call('admin/memberships/1', 'PATCH', { status: 'approved' })
  const { memberId: full } = await call('admin/memberships/1/reissue', 'POST', {})
  await call('admin/logout', 'POST', {})
  const memberId = full.split('.')[0].toLowerCase()
  const profile = { ...person, phone: '3145551212' }
  for (const [kind, memberContact] of [
    ['volunteers', ' ANU@EXAMPLE.ORG '],
    ['rsvps', '+1 (314) 555-1212'],
    ['pledges', '314-555-1212'],
  ]) {
    const body = {
      kind,
      memberId,
      memberContact,
      eventId: 1,
      groupId: 1,
      attendees: 2,
      bringing: false,
      amount: '5',
      requestId: crypto.randomUUID(),
    }
    for (const wrong of [undefined, '', 'other@example.org', '314555121']) {
      await call('member-lookup', 'POST', { ...body, memberContact: wrong }, 404)
      await call(kind, 'POST', { ...body, memberContact: wrong }, 404)
    }
    assert.deepEqual(await call('member-lookup', 'POST', body), profile)
    await call(kind, 'POST', { ...body, email: 'other@example.org' }, 202)
  }
  for (const table of ['event_rsvps', 'volunteers', 'contribution_pledges'])
    assert.deepEqual(
      { ...db.prepare('SELECT user_id,member_id FROM ' + table).get() },
      { user_id: 2, member_id: memberId.toUpperCase() },
    )
  const short = { memberId, memberContact: person.email }
  await call('member-lookup', 'POST', { ...short, kind: 'memberships' }, 404)
  await call('memberships', 'POST', { ...registration, ...short }, 404)
  await call(
    'member-lookup',
    'POST',
    { ...short, kind: 'volunteers', memberId: memberId + '.' + '0'.repeat(32) },
    404,
  )
  assert.deepEqual(await call('member-lookup', 'POST', { memberId: full, kind: 'volunteers' }), profile)

})

test('one detail matches the current browser only, expires, and grants no membership or admin rights', async () => {
  const { db, call, browser, login } = setup()
  await call('memberships', 'POST', { ...registration, address }, 202)
  assert.equal(browser().Cookie, '')
  await login()
  await call('admin/memberships/1', 'PATCH', { status: 'approved' })
  const ref = (await call('admin/dashboard')).memberships[0].memberRef
  await call('member-lookup', 'POST', { memberId: ref, memberContact: person.email, kind: 'pledges' })
  const first = browser()
  assert.match(first.Cookie, /^__Host-tags-autofill=[0-9a-f]{64}$/)
  const profile = { ...person, phone: '3145551212' }
  for (const value of [ref.toLowerCase(), ' ANU@EXAMPLE.ORG ', '+1 (314) 555-1212']) {
    const body = { kind: 'volunteers', memberId: value }
    await call('member-lookup', 'POST', body, 404)
    assert.deepEqual(await call('member-lookup', 'POST', body, 200, first), profile)
    await call('member-lookup', 'POST', { ...body, kind: 'memberships' }, 404, first)
    await call('memberships', 'POST', { ...registration, memberId: value }, 404, first)
  }
  await call('admin/dashboard', 'GET', undefined, 401, first)
  const details = { memberId: person.email, kind: 'pledges', amount: '4', requestId: crypto.randomUUID() }
  await call('pledges', 'POST', details, 202, first)
  assert.equal(db.prepare('SELECT user_id FROM contribution_pledges').get().user_id, 2)
  await call(
    'memberships',
    'POST',
    { ...registration, ...otherPerson, email: 'different@example.org', transactionId: 'other' },
    202,
  )
  // Simulate a pre-existing household with a shared phone.
  db.exec("UPDATE users SET phone='3145551212' WHERE email='different@example.org'")
  assert.deepEqual(browser(), first)
  await call('admin/memberships/2', 'PATCH', { status: 'approved' })
  await call('member-lookup', 'POST', {
    kind: 'pledges', memberId: 'different@example.org', memberContact: person.phone,
  })
  await call('member-lookup', 'POST', details, 404, browser())
  await call('member-lookup', 'POST', { ...details, memberId: 'different@example.org' }, 404, first)
  // The second membership shares the same phone as the first.
  await call(
    'pledges',
    'POST',
    { ...details, ...profile, memberId: profile.phone, requestId: crypto.randomUUID() },
    404,
    browser(),
  )
  assert.equal(db.prepare('SELECT count(*) n FROM contribution_pledges').get().n, 1)
  db.exec('UPDATE member_autofill_sessions SET expires_at=unixepoch()-1')
  await call('member-lookup', 'POST', details, 404, first)
  await call('pledges', 'POST', details, 404, first)
})

test('email and phone work in either order, with no arbitrary choice on shared details', async () => {
  const { db, call, browser, login } = setup()
  await call('memberships', 'POST', { ...registration, phone: '+1 314 555 1212' }, 202)
  await login()
  await call('admin/memberships/1', 'PATCH', { status: 'approved' })
  const ref = (await call('admin/dashboard')).memberships[0].memberRef
  const body = { kind: 'rsvps', memberId: 'AnU@example.org', memberContact: person.phone }
  for (const [a, b] of [
    [person.phone, person.email],
    [person.email, person.phone],
    [person.phone, ref],
    [person.email, ref],
  ]) {
    const profile = await call('member-lookup', 'POST', { ...body, memberId: a, memberContact: b })
    assert.deepEqual(profile, { ...person, phone: '13145551212' })
  }
  const prior = browser()
  await call('member-forget', 'POST', {}, 200, prior)
  await call('member-lookup', 'POST', { kind: 'pledges', memberId: person.phone }, 404, prior)
  for (const wrong of ['3145550000', person.email, ref + '.' + '0'.repeat(32)]) {
    await call('member-lookup', 'POST', { ...body, memberContact: wrong }, 404)
  }
  await call('memberships', 'POST', { ...registration, ...otherPerson, transactionId: 'second' }, 202)
  // Legacy contacts can share both details even though new applications cannot.
  db.exec("UPDATE users SET email='anu@example.org', phone='3145551212' WHERE id=3")
  await call('member-lookup', 'POST', body)
  await call('admin/memberships/2', 'PATCH', { status: 'approved' })
  await call('member-lookup', 'POST', body, 404)
  await call('member-lookup', 'POST', { ...body, memberContact: ref })
  const session = browser()
  await call('admin/memberships/1/reissue', 'POST', {})
  await call('member-lookup', 'POST', { kind: 'volunteers', memberId: ref }, 404, session)
  assert.equal(db.prepare('SELECT count(*) n FROM member_autofill_sessions WHERE user_id=2').get().n, 0)
})

test('manual participation links one matching member privately across all three forms', async () => {
  const { call, login, db } = setup()
  await login()
  await call('admin/events', 'POST', event, 201)
  await call('memberships', 'POST', { ...registration, firstName: 'Anu Devi' }, 202)
  await call('admin/memberships/1', 'PATCH', { status: 'approved' })
  const { memberId } = await call('admin/memberships/1/reissue', 'POST', {})
  const ref = memberId.split('.')[0]
  const detail = {
    firstName: '  ANU   devi ',
    lastName: ' rAo ',
    email: ' ANU@EXAMPLE.ORG ',
    phone: '+1 (314) 555-1212',
    eventId: 1,
    groupId: 1,
    attendees: 3,
    amount: '10',
    memberId: '',
    member_id: 'TAGS-0000000000',
  }
  for (const kind of ['rsvps', 'volunteers', 'pledges']) {
    const result = await call(kind, 'POST', { ...detail, requestId: crypto.randomUUID() }, 202)
    assert.deepEqual(result, { ok: true })
  }
  await call('pledges', 'POST', { ...detail, eventId: '', requestId: crypto.randomUUID() }, 202)
  const roster = await call('admin/roster/1')
  for (const rows of Object.values(roster)) {
    assert.equal(rows.length, 1)
    assert.equal(rows[0].member_id, ref)
    assert.equal(rows[0].first_name, 'Anu Devi')
  }
  assert.equal((await call('admin/roster/general')).pledges[0].member_id, ref)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM users').get().n, 2)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM member_autofill_sessions').get().n, 0)
  await call('rsvps', 'POST', { ...detail, memberId, attendees: 10 }, 409)
  assert.equal(db.prepare('SELECT attendee_count FROM event_rsvps').get().attendee_count, 3)
  assert(!JSON.stringify(roster).includes(memberId))
})

test('manual attribution requires all four fields, accepts legacy members and skips ambiguous or declined matches', async () => {
  const { call, login, db } = setup()
  await call('memberships', 'POST', registration, 202)
  const pledge = async (changes) => {
    await call('pledges', 'POST', { ...person, amount: '3', requestId: crypto.randomUUID(), ...changes }, 202)
    return db.prepare('SELECT user_id,member_id FROM contribution_pledges ORDER BY id DESC LIMIT 1').get()
  }
  for (const changes of [
    { firstName: 'Another' },
    { lastName: 'Another' },
    { email: 'other@example.org' },
    { phone: '3145551213' },
  ]) {
    const guest = await pledge(changes)
    assert.equal(guest.member_id, null)
    assert.notEqual(guest.user_id, 2)
  }
  assert.equal((await pledge({})).member_id, null)
  await login()
  await call('admin/memberships/1', 'PATCH', { status: 'approved' })
  // An imported member may have no guest key or private lookup code.
  db.exec(`INSERT INTO users(first_name,last_name,email,phone) VALUES ('Anu','Rao','anu@example.org','+1 314-555-1212');
    INSERT INTO user_roles SELECT (SELECT max(id) FROM users),id FROM roles WHERE name='Member';
    INSERT INTO member_cards(user_id,member_ref) SELECT max(id),'TAGS-AABBCCDDEE' FROM users;`)
  const legacy = db.prepare('SELECT user_id,member_ref FROM member_cards ORDER BY user_id DESC LIMIT 1').get()
  const ambiguous = await pledge({})
  assert.equal(ambiguous.member_id, null)
  assert(![2, legacy.user_id].includes(ambiguous.user_id))
  db.prepare('DELETE FROM user_roles WHERE user_id=?').run(legacy.user_id)
  const matched = await pledge({})
  assert.equal(matched.user_id, 2)
  assert.equal(matched.member_id, 'TAGS-' + year + '-AR1000')
  db.exec("INSERT INTO user_roles SELECT (SELECT max(user_id) FROM member_cards),id FROM roles WHERE name='Member'")
  const guest = await pledge({})
  assert.equal(guest.member_id, null)
  assert.equal(guest.user_id, ambiguous.user_id)
})

test('renewals and all three other forms reuse one verified user without granting account access', async () => {
  const { signInAs, call, login, db } = setup()
  await login()
  await call('admin/events', 'POST', event, 201)
  await call('memberships', 'POST', { ...registration, address }, 202)
  await call('admin/memberships/1', 'PATCH', { status: 'approved' })
  const { memberId } = await call('admin/memberships/1/reissue', 'POST', {})
  await call('admin/logout', 'POST', {})
  const detail = {
    memberId,
    eventId: 1,
    groupId: 1,
    attendees: 3,
    bringing: true,
    amount: '6.50',
    requestId: crypto.randomUUID(),
    email: 'tamper@example.org',
  }
  for (const kind of ['rsvps', 'volunteers', 'pledges']) await call(kind, 'POST', detail, 202)
  for (const table of ['memberships', 'event_rsvps', 'volunteers', 'contribution_pledges'])
    assert.equal(db.prepare('SELECT user_id FROM ' + table).get().user_id, 2)
  db.prepare('UPDATE memberships SET membership_year=? WHERE id=1').run(year - 1)
  const result = await call(
    'memberships',
    'POST',
    {
      ...registration,
      ...detail,
      transactionId: 'single-ref',
      plan: 'single_annual',
      address: { ...address, city: 'Ballwin' },
    },
    202,
  )
  assert.deepEqual(result, { ok: true, year, people: 1 })
  assert.equal(db.prepare('SELECT COUNT(*) n FROM member_cards').get().n, 1)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM memberships WHERE user_id=2').get().n, 2)
  assert.equal((await call('member-lookup', 'POST', { memberId })).email, person.email)
  await call('admin/dashboard', 'GET', undefined, 401)
  await signInAs({ email: person.email, key: memberId }, 401)
  await login()
  await call('admin/memberships/2', 'PATCH', { status: 'approved' })
  const renewed = await call('member-lookup', 'POST', { memberId, kind: 'memberships' })
  assert.equal(renewed.address.city, 'Ballwin')
})

test('manual contact matches cannot leak a new address or revive a declined lookup code', async () => {
  const { call, login, db } = setup()
  await call('memberships', 'POST', registration, 202)
  const memberId = 'TAGS-0123456789.' + 'a'.repeat(32)
  db.prepare('INSERT INTO member_cards(user_id,member_ref,lookup_hash) VALUES(2,?,?)').run(
    memberId.split('.')[0], createHash('sha256').update('a'.repeat(32)).digest(),
  )
  await login()
  await call('admin/memberships/1', 'PATCH', {
    status: 'cancelled',
    declineReason: 'Could not verify payment.',
  })
  await call('member-lookup', 'POST', { memberId }, 404)
  const next = await call('memberships', 'POST', { ...registration, address }, 202)
  assert.deepEqual(next, { ok: true, year, people: 1 })
  await call('admin/memberships/2', 'PATCH', { status: 'approved' })
  await call('member-lookup', 'POST', { memberId }, 404)
  const card = await call('admin/memberships/2/reissue', 'POST', {})
  db.prepare('UPDATE memberships SET membership_year=? WHERE id=2').run(year - 1)
  const renewal = {
    ...registration,
    plan: 'single_annual',
    transactionId: 'new-transaction',
    address: { ...address, street1: '456 Another Street' },
  }
  await call('memberships', 'POST', renewal, 409)
  assert.equal(db.prepare('SELECT count(*) n FROM memberships').get().n, 2)
  const info = await call('member-lookup', 'POST', { ...card, kind: 'memberships' })
  assert.equal(info.address.street1, address.street1)
})

test('migration assigns one reference to each existing member without exposing old applications', () => {
  const db = new DatabaseSync(':memory:')
  const migrate = (name) => db.exec(readFileSync('database/migrations/' + name, 'utf8'))
  migrate('0001_schema.sql')
  migrate('0002_community.sql')
  db.exec(`INSERT INTO users(first_name,last_name,email) VALUES
    ('First','Member','first@example.org'),('Second','Member','second@example.org'),
    ('Third','Member','third@example.org'),('Guest','Only','guest@example.org');
    INSERT INTO user_roles SELECT 1,id FROM roles WHERE name='Member';
    INSERT INTO user_roles SELECT 2,id FROM roles WHERE name='Member';
    INSERT INTO memberships(user_id,membership_type,membership_year,status,submitted_at) VALUES
      (1,'family_annual',2024,'approved',1),(1,'family_annual',2025,'approved',2),
      (3,'life',2025,'pending',3);`)
  migrate('0003_member_autofill.sql')
  const cards = db.prepare('SELECT * FROM member_cards ORDER BY user_id').all()
  assert.deepEqual(
    cards.map((card) => card.user_id),
    [1, 2, 3],
  )
  for (const card of cards) {
    assert.match(card.member_ref, /^TAGS-[A-F0-9]{10}$/)
    assert.equal(card.lookup_hash, null)
  }
  assert.equal(
    db.prepare('SELECT COUNT(*) n FROM memberships WHERE payment_transaction_id IS NULL').get().n,
    3,
  )
  db.close()
})

const relatives = [
  { firstName: 'Sam', lastName: 'Rao', age: 38, gender: 'Male' },
  { firstName: 'Anya', lastName: 'Rao', age: 8, gender: 'Female' },
  { firstName: 'Baby', lastName: 'Rao', age: 0, gender: 'Prefer not to say' },
]

const cashApplication = { ...registration, transactionId: undefined, paymentMethod: 'cash' }

test('cash approval settles the saved fee once and sends the receipt only to the member', async (t) => {
  const { db, call, login, flush, env } = setup()
  const messages = captureEmail(t, env)
  const body = {
    ...cashApplication, year: String(year + 1), cashEvent: '  Bathukamma  ', familyMembers: relatives,
    status: 'approved', cashReceived: true, amountDueCents: 1, receivedBy: 2, email: 'member@example.org',
  }
  const result = await call('memberships', 'POST', body, 202)
  await flush()
  assert.equal(result.memberId, undefined)
  assert.equal(messages.length, 2)
  assert.match(messages[0].body.text, /\$50/)
  assert.match(messages[1].body.text, /cash payment/)
  for (const mail of messages) assert.doesNotMatch(mail.body.text, /Zelle|CASH-|Member ID/)
  await call('memberships', 'POST', body, 409)
  const path = 'admin/memberships/1'
  const decision = { status: 'approved', cashReceived: true, amount: 1, receivedBy: 2 }
  await call(path, 'PATCH', decision, 401)
  await login()
  const [pending] = (await call('admin/dashboard')).memberships
  assert.equal(pending.paymentMethod, 'cash')
  assert.equal(pending.cashEvent, 'Bathukamma')
  assert.equal(pending.amountDueCents, 5000)
  assert.equal(pending.transactionId, null)
  assert.equal(pending.cashReceipt, null)
  assert.equal(pending.memberRef, null)
  assert.equal(pending.status, 'pending')
  assert.deepEqual(pending.familyMembers, relatives)
  for (const cashReceived of [undefined, false, 'true', 1])
    await call(path, 'PATCH', { status: 'approved', cashReceived }, 409)
  assert.equal(db.prepare('SELECT count(*) n FROM membership_payments').get().n, 0)
  await call(path, 'PATCH', decision)
  await flush()
  await call(path, 'PATCH', decision, 409)
  await worker.scheduled({}, env)
  const [approved] = (await call('admin/dashboard')).memberships
  assert.equal(approved.memberRef, 'TAGS-' + (year + 1) + '-AR1000')
  assert.equal(approved.receivedBy, 'System Admin')
  assert.equal(approved.cashAmountCents, 5000)
  assert.equal(approved.cashStatus, 'settled')
  assert.equal(approved.cashReceipt, 'CASH-' + (year + 1) + '-1001')
  const payments = db.prepare('SELECT *,unixepoch(created_at) received FROM membership_payments').all()
  assert.equal(payments.length, 1)
  assert.equal(payments[0].received_by, 1)
  assert.equal(payments[0].received, approved.reviewedAt)
  assert.equal(payments[0].transaction_id, approved.cashReceipt)
  const summary = db.prepare('SELECT paid,paid_cents FROM membership_summary').get()
  assert.equal(summary.paid, 1)
  assert.equal(summary.paid_cents, 5000)
  assert.equal(messages.length, 3)
  const confirmation = messages[2].body
  assert.deepEqual(confirmation.to, [body.email])
  assert(confirmation.text.includes(approved.cashReceipt))
  assert(confirmation.text.includes(approved.memberRef))
  assert.match(confirmation.text, /Amount received: \$50 USD/)
  assert.match(confirmation.text, /Received on: .*C[DS]T/)
  assert.doesNotMatch(confirmation.text, /System Admin|Zelle/)
})

test('cash can omit an event, and declines consume no receipt number', async () => {
  const { db, call, login } = setup()
  await login()
  for (const [index, selected] of [year, year, year, year + 1].entries()) {
    await call('memberships', 'POST', {
      ...cashApplication, firstName: 'Guest ' + index, phone: '314555120' + index,
      plan: 'single_annual', email: 'guest' + index + '@example.org', year: selected,
    }, 202)
    await call('admin/memberships/' + (index + 1), 'PATCH', index === 0
      ? { status: 'cancelled', declineReason: 'No cash received.' }
      : { status: 'approved', cashReceived: true })
  }
  const payments = db.prepare('SELECT transaction_id,amount_cents FROM membership_payments ORDER BY id').all()
  assert.deepEqual(payments.map((p) => p.transaction_id), [
    'CASH-' + year + '-1001', 'CASH-' + year + '-1002', 'CASH-' + (year + 1) + '-1001',
  ])
  assert(payments.every((p) => p.amount_cents === 2500))
  assert.equal(db.prepare('SELECT paid FROM membership_summary WHERE id=1').get().paid, 0)
})

test('payment methods cannot bypass Zelle validation or mix payment details', async () => {
  const { call, login, db } = setup()
  for (const change of [
    { paymentMethod: 'zelle' }, { paymentMethod: null }, { paymentMethod: 'check' },
    { cashEvent: 'a'.repeat(121) }, { cashEvent: 'A\nB' }, { transactionId: 'fake' },
    { ...registration, paymentMethod: 'zelle', cashEvent: 'Bonalu' },
  ]) await call('memberships', 'POST', { ...cashApplication, ...change }, 400)
  assert.equal(db.prepare('SELECT count(*) n FROM memberships').get().n, 0)
  await call('memberships', 'POST', registration, 202)
  await login()
  await call('admin/memberships/1', 'PATCH', { status: 'approved', cashReceived: true }, 409)
  await call('admin/memberships/1', 'PATCH', { status: 'approved' })
  assert.equal(db.prepare('SELECT count(*) n FROM membership_payments').get().n, 0)
})

test('a failed cash approval rolls back the receipt, member card and confirmation together', async () => {
  const { call, login, db } = setup()
  await call('memberships', 'POST', cashApplication, 202)
  await login()
  db.prepare('INSERT INTO member_sequences VALUES(?,9999)').run(year)
  await call('admin/memberships/1', 'PATCH', { status: 'approved', cashReceived: true }, 409)
  assert.equal(db.prepare('SELECT status FROM memberships').get().status, 'pending')
  for (const table of ['membership_payments', 'cash_receipt_sequences', 'member_cards'])
    assert.equal(db.prepare('SELECT count(*) n FROM ' + table).get().n, 0)
  assert.equal(db.prepare("SELECT count(*) n FROM membership_emails WHERE kind='confirmation'").get().n, 0)
})

test('dues come from the selected plan and a Zelle reference does not settle payment', async () => {
  const { call, db, login } = setup()
  for (const plan of ['family_annual', 'single_annual']) {
    await call(
      'memberships',
      'POST',
      {
        ...registration,
        plan,
        ...(plan === 'single_annual' ? otherPerson : person),
        transactionId: 'zelle-' + plan,
        amountDueCents: 0,
        paid: true,
      },
      202,
    )
  }
  await login()
  const { memberships } = await call('admin/dashboard')
  assert.deepEqual(Object.fromEntries(memberships.map((m) => [m.plan, m.amountDueCents])), {
    family_annual: 5000,
    single_annual: 2500,
  })
  for (const m of memberships) {
    await call('admin/memberships/' + m.id, 'PATCH', { status: 'approved' })
    const row = db.prepare('SELECT * FROM membership_summary WHERE id=?').get(m.id)
    assert.equal(row.amount_due_cents, m.amountDueCents)
    assert.equal(row.paid, 0)
    assert.equal(row.paid_cents, 0)
  }
})

test('Family Annual covers four including the applicant and keeps household details admin-only', async () => {
  const { call, db, login } = setup()
  const result = await call(
    'memberships',
    'POST',
    { ...registration, year: String(year), familyMembers: relatives },
    202,
  )
  assert.equal(result.year, year)
  assert.equal(result.people, 4)
  assert.equal(db.prepare('SELECT count(*) n FROM membership_family_members').get().n, 3)
  assert.throws(() => db.exec("INSERT INTO membership_family_members VALUES(1,5,'A','B',7,'Male')"), /CHECK/)
  assert.throws(
    () => db.exec("UPDATE memberships SET membership_type='single_annual' WHERE id=1"),
    /Remove additional/,
  )
  assert.equal(result.memberId, undefined)
  await login()
  const [app] = (await call('admin/dashboard')).memberships
  assert.equal(app.age, 35)
  assert.equal(app.gender, 'Female')
  assert.equal(app.plan, 'family_annual')
  assert.equal(app.year, year)
  assert.deepEqual(app.familyMembers, relatives)
  await call('admin/memberships/1', 'PATCH', { status: 'approved' })
  const { memberId } = await call('admin/memberships/1/reissue', 'POST', {})
  const contact = await call('member-lookup', 'POST', { memberId, kind: 'memberships' })
  assert.deepEqual(contact, { ...person, phone: '3145551212' })
  assert.deepEqual((await call('admin/dashboard')).memberships[0].familyMembers, relatives)
})

test('annual application checks every person, year and plan before writing', async () => {
  const { call, db, login } = setup()
  for (const changes of [
    { plan: 'life' },
    { plan: 'single_annual', familyMembers: relatives },
    { plan: undefined },
    { age: '' },
    { age: null },
    { age: 126 },
    { age: 2.3 },
    { age: -1 },
    { age: true },
    { gender: undefined },
    { gender: 'invalid' },
    { familyMembers: null },
    { familyMembers: [...relatives, relatives[0]] },
    { familyMembers: [null] },
    ...[{ firstName: ' ' }, { lastName: '' }, { gender: ' ' }, { age: undefined }, { age: '-1' }].map(
      (part) => ({ familyMembers: [relatives[0], { ...relatives[1], ...part }] }),
    ),
  ])
    await call('memberships', 'POST', { ...registration, ...changes }, 400)
  await call('memberships', 'POST', { ...registration, year: year - 1 }, 409)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM memberships').get().n, 0)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM users').get().n, 1)
  const result = await call('memberships', 'POST', { ...registration, plan: 'single_annual' }, 202)
  assert.equal(result.people, 1)
  assert.throws(
    () => db.exec("INSERT INTO membership_family_members VALUES(1,2,'A','B',7,'Male')"),
    /Family Annual/,
  )
  await login()
  const [app] = (await call('admin/dashboard')).memberships
  assert.equal(app.plan, 'single_annual')
  assert.deepEqual(app.familyMembers, [])
})

test('annual migration preserves old plans, member cards, settled payments and approval triggers', () => {
  const db = new DatabaseSync(':memory:')
  const migrate = (name) => db.exec(readFileSync('database/migrations/' + name, 'utf8'))
  migrate('0001_schema.sql')
  migrate('0002_community.sql')
  migrate('0003_member_autofill.sql')
  db.exec(`INSERT INTO users(first_name,last_name,email) VALUES ('Old','Member','legacy@example.org');
    INSERT INTO memberships(user_id,membership_type,membership_year,status,amount_due_cents,payment_transaction_id)
    VALUES (1,'life',2021,'approved',1000,'legacy'),(1,'family_annual',2020,'pending',500,'older');
    INSERT INTO membership_payments(membership_id,transaction_id,amount_cents,payment_type,status)
    VALUES(1,'txn',1000,'cash','settled');
    INSERT INTO member_cards(user_id) VALUES (1);`)
  const before = db.prepare('SELECT member_ref FROM member_cards').get().member_ref
  migrate('0004_annual_memberships.sql')
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
  const life = db.prepare('SELECT * FROM membership_summary WHERE id=1').get()
  assert.equal(life.membership_type, 'life')
  assert.equal(life.paid_cents, 1000)
  assert.equal(life.is_active, 1)
  assert.equal(
    db.prepare('SELECT payment_transaction_id FROM memberships WHERE id=1').get().payment_transaction_id,
    'legacy',
  )
  db.exec("UPDATE memberships SET status='approved' WHERE id=2")
  assert.equal(
    db
      .prepare(
        "SELECT count(*) n FROM user_roles r JOIN roles ON roles.id=r.role_id WHERE roles.name='Member'",
      )
      .get().n,
    1,
  )
  assert.equal(db.prepare('SELECT member_ref FROM member_cards').get().member_ref, before)
  db.close()
})

const jpegData = (bytes) => 'data:image/jpeg;base64,' + bytes.toString('base64')
const portrait = (size = 320, color = 'green') =>
  sharp({ create: { width: size, height: size, channels: 3, background: color } })
    .jpeg()
    .toBuffer()

test('trustee photo changes require an admin, same origin and a bounded square JPEG', async () => {
  const { call, login } = setup()
  const path = 'admin/trustees/sharath-rao/photo'
  const image = { photo: jpegData(await portrait()), version: 0 }
  await call(path, 'PUT', image, 401)
  await call(path, 'DELETE', { version: 0 }, 401)
  await login()
  await call(path, 'PUT', image, 403, { Origin: 'https://other.example' })
  await call(path, 'PUT', { photo: image.photo }, 400)
  for (const photo of [
    'data:image/png;base64,AAAA',
    'data:image/jpeg;base64,!',
    jpegData(Buffer.from([255, 216, 255, 217])),
    jpegData(await portrait(321)),
  ]) {
    await call(path, 'PUT', { photo, version: 0 }, 400)
  }
  await call('admin/trustees', 'POST', { name: 'Bad image', photo: 'invalid' }, 400)
  await call(path, 'PUT', { version: 0, photo: jpegData(Buffer.alloc(100001)) }, 413)
  await call(path, 'PUT', { version: 0, photo: jpegData(Buffer.alloc(106000)) }, 413)
  await call(path, 'PUT', image)
  await call(path, 'PUT', image, 409)
  await call(path, 'DELETE', { version: 0 }, 409)
  const info = (await call('admin/dashboard')).trustees.find((t) => t.id === 'sharath-rao')
  assert.equal(info.photoVersion, 1)
})

test('public photo URLs follow replacements, deactivation and explicit deletion', async () => {
  const { call, login, db, env } = setup({ superAdmin: true })
  await login()
  const name = 'Example Trustee'
  const bytes = await sharp(randomBytes(320 * 320 * 3), { raw: { width: 320, height: 320, channels: 3 } })
    .jpeg({ quality: 70 })
    .toBuffer()
  assert(bytes.length > 16384)
  const { id } = await call('admin/trustees', 'POST', { name, photo: jpegData(bytes) }, 201)
  const path = 'admin/trustees/' + id
  const url = (version) => '/api/trustees/' + id + '/photo/' + version + '.jpg'
  const get = (version) => worker.fetch(new Request(origin + url(version)), env)
  const info = async () => (await call('community')).trustees.find((t) => t.id === id)
  assert.deepEqual(await info(), { id, name, photo: url(1) })
  const response = await get(1)
  assert.equal(response.headers.get('content-type'), 'image/jpeg')
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes)
  const replacement = await portrait()
  await call(path + '/photo', 'PUT', { version: 1, photo: jpegData(replacement) })
  assert.equal((await info()).photo, url(2))
  assert.equal((await get(1)).status, 404)
  assert.deepEqual(Buffer.from(await (await get(2)).arrayBuffer()), replacement)
  await call(path, 'DELETE', { revision: (await call('admin/dashboard')).revision })
  assert.equal((await get(2)).status, 404)
  await call(path + '/photo', 'DELETE', { version: 2 }, 409)
  await call('admin/trustees', 'POST', { name }, 201)
  assert.equal((await info()).photo, url(2))
  await call(path + '/photo', 'DELETE', { version: 2 })
  assert.equal((await get(2)).status, 404)
  assert.deepEqual(await info(), { id, name })
  const row = db.prepare('SELECT photo,photo_version FROM trustees WHERE id=?').get(id)
  assert.equal(row.photo, null)
  assert.equal(row.photo_version, 3)
})
const staff = { firstName: 'Lee', lastName: 'Helper', email: 'lee@example.org' }
function mailedPassword(message) {
  assert.deepEqual(message.body.to, [staff.email])
  const match = message.body.text.match(/^([0-9]{1,3}-[a-f0-9]{32})$/m)
  assert(match, 'One temporary password on its own line')
  assert.equal(passwordError(match[1]), undefined)
  return match[1]
}

async function activate(call, message) {
  const newPassword = 'test password 1! ' + randomBytes(8).toString('hex')
  const start = await call('login/challenge', 'POST', {})
  const path = 'password/setup'
  const body = { email: staff.email, key: mailedPassword(message), newPassword }
  await call(path, 'POST', await encryptLogin(start, body, path))
  return newPassword
}

async function limited(t, permissions) {
  const app = setup({ superAdmin: true })
  const messages = captureEmail(t, app.env)
  await app.login()
  const result = await app.call('admin/access', 'POST', { ...staff, permissions }, 201)
  assert.deepEqual(result, { id: result.id, emailAccepted: true })
  const key = await activate(app.call, messages[0])
  const signIn = (expected = 200) => app.signInAs({ email: staff.email, key }, expected)
  return { ...app, signIn, account: result, messages, staffPassword: key }
}

test('dashboard profile follows the signed-in account and uses its login email', async (t) => {
  const { call, db, signIn } = await limited(t, { events: ['WRITE'] })
  db.exec("UPDATE users SET email='other-contact@example.org' WHERE id=1")
  const admin = await call('admin/dashboard')
  assert.deepEqual(admin.profile, { firstName: 'System', lastName: 'Admin', email: person.email })
  assert.equal(admin.isAdmin, true)
  await signIn()
  const user = await call('admin/dashboard')
  assert.deepEqual(user.profile, staff)
  assert.equal(user.isAdmin, false)
  assert.equal((await call('community')).profile, undefined)
  await call('admin/logout', 'POST', {})
  await call('admin/dashboard', 'GET', undefined, 401)
})

test('trustee portraits appear for restricted users without exposing the trustee list', async (t) => {
  const { signInAs, call, login, db, env } = setup()
  const messages = captureEmail(t, env)
  await login()
  const path = 'admin/trustees/sharath-rao/photo'
  const photo = jpegData(await portrait())
  await call(path, 'PUT', { version: 0, photo })
  const user = await call(
    'admin/access',
    'POST',
    { ...staff, firstName: 'SHARATH', lastName: 'Rao', permissions: { events: ['WRITE'] } },
    201,
  )
  const accountPath = 'admin/access/' + user.id + '/photo'
  const key = await activate(call, messages[0])
  const signIn = () => signInAs({ email: staff.email, key })
  assert.equal((await call('admin/access')).accounts[0].trusteeId, 'sharath-rao')
  assert.equal((await call('admin/dashboard')).profile.photo, undefined)
  await signIn()
  const d = await call('admin/dashboard')
  assert.equal(d.profile.photo, '/api/trustees/sharath-rao/photo/1.jpg')
  assert.equal(d.trustees, undefined)
  await call(accountPath, 'PUT', { trusteeId: null }, 403)
  await login()
  await call(path, 'PUT', { version: 1, photo })
  await signIn()
  assert.equal((await call('admin/dashboard')).profile.photo, '/api/trustees/sharath-rao/photo/2.jpg')
  await login()
  await call(path, 'DELETE', { version: 2 })
  await signIn()
  assert.equal((await call('admin/dashboard')).profile.photo, undefined)
  assert.equal(
    db.prepare('SELECT trustee_id FROM user_accounts WHERE user_id=?').get(user.id).trustee_id,
    'sharath-rao',
  )
})

test('only an admin can correct or clear a staff photo link without changing grants or ending sessions', async (t) => {
  const { call, account, signIn, login, session } = await limited(t, { members: ['READ'] })
  const path = 'admin/access/' + account.id + '/photo'
  await call('admin/trustees/rakesh-mora/photo', 'PUT', { version: 0, photo: jpegData(await portrait()) })
  await signIn()
  const staffSession = session()
  const profile = async () => (await call('admin/dashboard', 'GET', undefined, 200, staffSession)).profile
  assert.equal((await profile()).photo, undefined)
  await login()
  await call('admin/access/1/photo', 'PUT', { trusteeId: 'rakesh-mora' }, 409)
  await call(path, 'PUT', { trusteeId: 'missing' }, 400)
  await call(path, 'PUT', { trusteeId: 'rakesh-mora' })
  assert.equal((await profile()).photo, '/api/trustees/rakesh-mora/photo/1.jpg')
  await call(path, 'PUT', { trusteeId: null })
  assert.deepEqual(await profile(), staff)
  await call(path, 'PUT', { trusteeId: 'rakesh-mora' })
  await call('admin/trustees/rakesh-mora', 'DELETE', { revision: 1 })
  assert.deepEqual(await profile(), staff)
  await call(path, 'PUT', { trusteeId: 'rakesh-mora' }, 400)
  const saved = (await call('admin/access')).accounts[0]
  assert.equal(saved.revision, 1)
  assert.deepEqual(saved.permissions, { members: ['READ'] })
})

test('portrait migration connects exact trustee names and leaves shared and unmatched accounts alone', () => {
  const db = new DatabaseSync(':memory:')
  const file = '0014_account_trustees.sql'
  for (const name of readdirSync('database/migrations')
    .sort()
    .filter((name) => name < file))
    db.exec(readFileSync('database/migrations/' + name, 'utf8'))
  db.exec(`INSERT INTO users(first_name,last_name,email) VALUES
    ('Sharath','Rao','tags.stl@gmail.com'),('Rakesh','Mora','other@example.org'),('Rakesh','M','new@example.org');
    INSERT INTO user_accounts(user_id,login_email) SELECT id,email FROM users;`)
  db.exec(readFileSync('database/migrations/' + file, 'utf8'))
  assert.deepEqual(
    db
      .prepare('SELECT trustee_id FROM user_accounts ORDER BY user_id')
      .all()
      .map((r) => r.trustee_id),
    [null, 'rakesh-mora', null],
  )
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
})

test('staff cannot manage access and delegated grants cannot expose keys or modify a Super-Admin', async (t) => {
  const { call, account, signIn, db, messages } = await limited(t, { events: ['READ'] })
  const admin = await call('admin/dashboard')
  assert.equal(admin.isAdmin, true)
  assert.deepEqual(admin.permissions.trustees, ['READ', 'WRITE', 'DELETE'])
  const { accounts } = await call('admin/access')
  assert.equal(accounts.length, 1)
  assert.equal(accounts[0].id, account.id)
  assert(!JSON.stringify(accounts).includes(mailedPassword(messages[0])))
  assert(!JSON.stringify(accounts).includes('key-v1:'))
  for (const permissions of [
    { access: ['READ'] },
    { events: ['ADMIN'] },
    { events: 'READ' },
    { events: [] },
    {},
    null,
  ])
    await call('admin/access', 'POST', { ...staff, email: 'extra@example.org', permissions }, 400)
  await call('admin/access', 'POST', { ...staff, permissions: { events: ['READ'] } }, 409)
  await call('admin/access/1', 'PUT', { revision: 1, permissions: { events: ['READ'] } }, 409)
  await call('admin/access/1/key', 'POST', { revision: 1 }, 409)
  assert.equal(db.prepare('SELECT count(*) n FROM user_accounts').get().n, 2)
  await signIn()
  for (const [route, method] of [
    ['access', 'GET'],
    ['access', 'POST'],
    ['access/2', 'PUT'],
    ['access/2/key', 'POST'],
  ])
    await call('admin/' + route, method, method === 'GET' ? undefined : {}, 403)
  assert.equal(messages.length, 1)
})

test('independent access filters each dashboard and roster, including write-only events', async (t) => {
  const { call, signIn } = await limited(t, { events: ['WRITE'], rsvps: ['READ'] })
  await call('admin/events', 'POST', event, 201)
  await call('admin/events', 'POST', { ...event, title: 'Private draft', published: false }, 201)
  await call('memberships', 'POST', registration, 202)
  await call('rsvps', 'POST', { ...person, eventId: 1, attendees: 2 }, 202)
  await signIn()
  const d = await call('admin/dashboard')
  assert.equal(d.isAdmin, false)
  for (const key of ['memberships', 'events', 'trustees', 'committee', 'emailConfigured', 'revision'])
    assert(!(key in d))
  assert(!JSON.stringify(d).includes('Private draft'))
  assert.deepEqual(Object.keys(d.signupEvents[0]).sort(), ['date', 'id', 'title'])
  const roster = await call('admin/roster/1')
  assert.deepEqual(Object.keys(roster), ['rsvps'])
  assert.equal(roster.rsvps.length, 1)
  await call('admin/roster/general', 'GET', undefined, 403)
  await call('admin/events', 'POST', { ...event, title: 'Created' }, 201)
  for (const [path, method] of [
    ['memberships/1', 'PATCH'],
    ['memberships/1/reissue', 'POST'],
    ['memberships/1/emails', 'POST'],
    ['trustees', 'POST'],
    ['trustees/x/photo', 'PUT'],
    ['trustees/x/photo', 'DELETE'],
    ['trustees/x', 'DELETE'],
    ['offices', 'PUT'],
  ])
    await call('admin/' + path, method, {}, 403)
})

test('read-only users cannot mutate and access changes revoke sessions and stale keys', async (t) => {
  const { signInAs, call, signIn, login, account, session, messages } = await limited(t, {
    members: ['READ'],
    events: ['READ'],
    trustees: ['READ'],
    committee: ['READ'],
  })
  await signIn()
  const d = await call('admin/dashboard')
  assert(d.memberships && d.events && d.trustees && d.committee)
  await call('admin/memberships/1/renew', 'POST', {}, 403)
  await call('admin/events', 'POST', event, 403)
  await call('admin/events/1', 'PUT', event, 403)
  await call('admin/memberships/1', 'PATCH', { status: 'approved' }, 403)
  await call('admin/roster/1', 'GET', undefined, 403)
  await call('admin/trustees', 'POST', { name: 'New' }, 403)
  await call('admin/offices', 'PUT', {}, 403)
  const path = 'admin/access/' + account.id
  const previous = session()
  await login()
  const update = { revision: 1, permissions: { members: ['WRITE'], trustees: ['WRITE'] } }
  await call(path, 'PUT', update)
  await call(path, 'PUT', update, 409)
  await call('admin/dashboard', 'GET', undefined, 401, previous)
  await signIn()
  assert.equal((await call('admin/dashboard')).memberships, undefined)
  await call('admin/memberships/1/reissue', 'POST', {}, 403)
  await call('admin/memberships/1/renew', 'POST', {}, 403)
  const { id } = await call('admin/trustees', 'POST', { name: 'New trustee' }, 201)
  await call('admin/trustees/' + id, 'DELETE', { revision: 1 }, 403)
  await call('admin/trustees/' + id + '/photo', 'DELETE', { version: 0 }, 403)
  await login()
  const rotated = await call(path + '/key', 'POST', { revision: 2, email: 'unrelated@example.org' })
  assert.deepEqual(rotated, { ok: true, emailAccepted: true })
  assert.equal(messages.length, 2)
  const replacement = await activate(call, messages[1])
  assert.notEqual(mailedPassword(messages[1]), mailedPassword(messages[0]))
  await signIn(401)
  await signInAs({ email: staff.email, key: replacement })
  await login()
  await call(path, 'PUT', { revision: 3, permissions: {} })
  await signInAs({ email: staff.email, key: replacement }, 401)
  assert.equal((await call('admin/access')).accounts[0].revision, 4)
})

test('trustee and committee DELETE grants cannot remove trustees as staff or Admin', async (t) => {
  const { call, signIn, account, login } = await limited(t, {
    trustees: ['READ', 'WRITE', 'DELETE'], committee: ['READ', 'WRITE', 'DELETE'],
  })
  const { id } = await call('admin/trustees', 'POST', { name: 'Another trustee' }, 201)
  const before = await call('community')
  const denyRemoval = async () => {
    const { revision } = await call('admin/dashboard')
    for (const target of [id, 'sharath-rao']) {
      await call('admin/trustees/' + target, 'DELETE', { revision, isSuperAdmin: true }, 403)
    }
    assert.deepEqual(await call('community'), before)
  }
  await signIn()
  await denyRemoval()
  await call('admin/access', 'GET', undefined, 403)
  await login()
  await call('admin/access/' + account.id + '/role', 'PUT', { isAdmin: true, revision: 1 })
  await signIn()
  assert.equal((await call('admin/dashboard')).isSuperAdmin, false)
  await denyRemoval()
  const path = 'admin/trustees/' + id + '/photo'
  await call(path, 'PUT', { version: 0, photo: jpegData(await portrait()) })
  await call(path, 'DELETE', { version: 1 })
  assert.deepEqual(await call('community'), before)
})

test('staff decisions use the authenticated reviewer and respect independent roster grants', async (t) => {
  const { call, signIn, account, db, login } = await limited(t, {
    members: ['WRITE'],
    pledges: ['READ'],
    volunteers: ['READ'],
  })
  await call('memberships', 'POST', registration, 202)
  await signIn()
  await call('admin/memberships/1', 'PATCH', { status: 'approved', reviewed_by: 1 })
  assert.equal(db.prepare('SELECT reviewed_by FROM memberships').get().reviewed_by, account.id)
  assert.equal(
    db.prepare("SELECT count(*) n FROM membership_emails WHERE kind='approval'").get().n,
    0,
  )
  assert.deepEqual(Object.keys(await call('admin/roster/1')).sort(), ['pledges', 'volunteers'])
  await call('admin/roster/general')
  await call('admin/memberships/1/reissue', 'POST', {}, 403)
  await call('admin/logout', 'POST', {})
  await call('admin/dashboard', 'GET', undefined, 401)
  await login()
  assert.equal((await call('admin/dashboard')).memberships[0].reviewedBy, 'Lee Helper')
})

test('committee write and delete are checked separately for each changed seat', async (t) => {
  for (const action of ['WRITE', 'DELETE']) {
    const { call, signIn } = await limited(t, { committee: [action] })
    await signIn()
    const { committee, revision } = await call('admin/dashboard')
    const assignments = committee.map((c) => c.id)
    const change = (value) => ({ revision, assignments: [value, ...assignments.slice(1)] })
    const add = change('venkat-chintal')
    const remove = change(null)
    await call('admin/offices', 'PUT', action === 'WRITE' ? remove : add, 403)
    await call('admin/offices', 'PUT', action === 'WRITE' ? add : remove)
    assert.equal((await call('community')).committee[0].id, action === 'WRITE' ? 'venkat-chintal' : null)
  }
})

test('temporary passwords go only to the sign-in inbox and never into admin responses, URLs or the membership queue', async (t) => {
  const { call, db, env, login } = setup()
  const messages = captureEmail(t, env)
  await login()
  const body = { ...staff, email: 'LEE@EXAMPLE.ORG', permissions: { events: ['READ'] } }
  const created = await call('admin/access', 'POST', body, 201)
  assert.deepEqual(created, { id: 2, emailAccepted: true })
  db.prepare('UPDATE users SET email=? WHERE id=?').run('profile@example.org', created.id)
  const path = 'admin/access/2/key'
  await call(path, 'POST', { revision: 4 }, 409)
  const rotated = await call(path, 'POST', { revision: 1, email: 'spoof@example.org' })
  assert.deepEqual(rotated, { ok: true, emailAccepted: true })
  assert.equal(messages.length, 2)
  for (const message of messages) {
    const key = mailedPassword(message)
    assert.equal(message.redirect, 'manual')
    assert.match(message.body.subject, /temporary TAGS password/i)
    assert.equal(message.url, 'https://api.resend.com/emails')
    assert.match(message.body.text, /https:\/\/telanganastl\.org\/#admin\/setup/)
    assert(
      !message.body.text
        .split('\n')
        .filter((x) => x !== key)
        .join('')
        .includes(key),
    )
    assert(!message.body.cc && !message.body.bcc)
    assert(!JSON.stringify(message.headers).includes(key))
    assert(!JSON.stringify(await call('admin/access')).includes(key))
  }
  assert.equal(db.prepare('SELECT COUNT(*) n FROM membership_emails').get().n, 0)
})

test('missing or rejected email never creates a sign-in or invalidates the working password', async (t) => {
  const { signInAs, call, login, env, db, session } = setup()
  const body = { ...staff, permissions: { events: ['READ'] } }
  await login()
  await call('admin/access', 'POST', body, 503)
  const messages = captureEmail(t, env, (n) => {
    if (n === 1) return new Response(null, { status: 429 })
    if (n === 2) return Response.json({ id: 'accepted' })
    if (n === 3) return Response.json({})
    throw new Error('Delivery timeout')
  })
  await call('admin/access', 'POST', body, 502)
  assert.equal(db.prepare('SELECT count(*) n FROM users').get().n, 1)
  await call('admin/access', 'POST', body, 201)
  const key = await activate(call, messages[1])
  await signInAs({ email: staff.email, key })
  const previous = session()
  await login()
  const path = 'admin/access/2/key'
  for (const status of [502, 502, 503]) {
    if (status === 503) delete env.RESEND_API_KEY
    const result = await call(path, 'POST', { revision: 1 }, status)
    assert(!JSON.stringify(result).match(/[a-f0-9]{64}/))
  }
  assert.equal(messages.length, 4)
  assert.equal((await call('admin/access')).accounts[0].revision, 1)
  await call('admin/dashboard', 'GET', undefined, 200, previous)
  await signInAs({ email: staff.email, key })
})

test('an account change while a replacement email is in flight keeps the new temporary password inactive', async (t) => {
  const { signInAs, call, login, env, db } = setup()
  const messages = captureEmail(t, env, (n) => {
    if (n === 2) db.exec('UPDATE staff_access SET revision=revision+1 WHERE user_id=2')
    return Response.json({ id: 'accepted-' + n })
  })
  await login()
  await call('admin/access', 'POST', { ...staff, permissions: { events: ['READ'] } }, 201)
  await call('admin/access/2/key', 'POST', { revision: 1 }, 409)
  assert.equal((await call('admin/access')).accounts[0].revision, 2)
  await signInAs({ email: staff.email, key: mailedPassword(messages[1]) }, 401)
  assert.deepEqual(await signInAs({ email: staff.email, key: mailedPassword(messages[0]) }), { mustChangePassword: true })
})

test('login requires a fresh browser challenge, rejects plaintext and never publishes the private key', async () => {
  const { call, env, key } = setup()
  const challenge = await call('login/challenge', 'POST', {})
  assert.deepEqual(Object.keys(challenge).sort(), ['nonce', 'publicKey'])
  assert.deepEqual(Object.keys(challenge.publicKey).sort(), ['e', 'kty', 'n'])
  assert.match(challenge.nonce, /^[a-f0-9]{64}$/)
  await call('login', 'POST', { email: person.email, key }, 400)
  await call('login/challenge', 'POST', {}, 403, { Origin: 'https://example.org' })
  delete env.LOGIN_PRIVATE_JWK
  await call('login/challenge', 'POST', {}, 503)
})

test('browser submits only ciphertext, with no reusable key or key digest in requests', async (t) => {
  const { env, key } = setup()
  const calls = []
  let cookie = ''
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    calls.push({ path, options })
    const r = await worker.fetch(
      new Request(origin + path, {
        ...options,
        headers: { ...options.headers, Origin: origin, Cookie: cookie },
      }),
      env,
    )
    cookie = r.headers.get('Set-Cookie')?.split(';')[0] || ''
    return r
  })
  const credentials = { email: person.email, key }
  assert.deepEqual(await api('login', 'POST', credentials), { ok: true })
  assert.match(cookie, /^__Host-tags=/)
  assert.deepEqual(
    calls.map((c) => c.path),
    ['/api/login/challenge', '/api/login'],
  )
  assert.deepEqual(Object.keys(JSON.parse(calls[1].options.body)).sort(), ['email', 'encryptedKey'])
  assert(!JSON.stringify(calls).includes(key))
  assert(!JSON.stringify(calls).includes(createHash('sha256').update(key).digest('hex')))
})

test('login ciphertext requires its original cookie, email and unused unexpired challenge', async () => {
  const { call, challenge, db, key } = setup()
  const encrypt = async () =>
    encryptLogin(await call('login/challenge', 'POST', {}), { email: person.email, key })
  const first = await encrypt()
  const cookie = challenge()
  await call('login', 'POST', first, 401, { Cookie: '' })
  await call('login', 'POST', first, 200, cookie)
  await call('login', 'POST', first, 401, cookie)
  const second = await encrypt()
  assert.notEqual(first.encryptedKey, second.encryptedKey)
  await call('login', 'POST', first, 401)
  await call('login', 'POST', second, 401)
  const expired = await encrypt()
  db.exec('UPDATE login_challenges SET expires_at=unixepoch()-1')
  await call('login', 'POST', expired, 401)
  const last = await encrypt()
  assert.equal(db.prepare('SELECT count(*) AS n FROM login_challenges').get().n, 1)
  await call('login', 'POST', { ...last, email: 'other@example.org' }, 401)
  await call('login', 'POST', last, 401)
  assert.equal(db.prepare('SELECT count(*) AS n FROM login_sessions').get().n, 1)
})

test('public TAGS pages redirect to HTTPS while local previews still load over HTTP', async () => {
  const env = { ASSETS: { fetch: () => new Response('TAGS home') } }
  for (const host of ['telanganastl.org', 'www.telanganastl.org']) {
    const page = await worker.fetch(new Request('http://' + host + '/?from=invite'), env)
    assert.equal(page.status, 308)
    assert.equal(page.headers.get('location'), 'https://' + host + '/?from=invite')
  }
  for (const url of ['http://127.0.0.1:8787/', 'https://telanganastl.org/']) {
    const page = await worker.fetch(new Request(url), env)
    assert.equal(await page.text(), 'TAGS home')
  }
})

test('migration promotes only the verified TAGS login and keeps other Admin accounts manageable', () => {
  const db = new DatabaseSync(':memory:')
  const file = '0016_super_admin.sql'
  for (const name of readdirSync('database/migrations').sort().filter((name) => name < file))
    db.exec(readFileSync('database/migrations/' + name, 'utf8'))
  db.exec(`INSERT INTO users(first_name,last_name,email) VALUES
    ('Shared','Sign-in','contact@example.org'),('Other','Admin','tags.stl@gmail.com');
    INSERT INTO user_accounts(user_id,login_email,verified_at,password_hash) VALUES
    (1,'TAGS.STL@gmail.com',unixepoch(),'existing'),(2,'admin@example.org',unixepoch(),'different');
    INSERT INTO user_roles SELECT users.id,roles.id FROM roles,users WHERE name='Admin';
    INSERT INTO login_sessions(user_id,token_hash,idle_timeout_seconds,expires_at)
      VALUES (1,randomblob(32),1800,unixepoch()+1800);`)
  db.exec(readFileSync('database/migrations/' + file, 'utf8'))
  assert.deepEqual(
    db.prepare("SELECT user_id FROM user_roles JOIN roles ON role_id=id WHERE name='Super-Admin'").all().map(r => r.user_id),
    [1],
  )
  assert.equal(db.prepare('SELECT end_reason FROM login_sessions').get().end_reason, 'revoked')
  assert.equal(db.prepare('SELECT password_hash FROM user_accounts WHERE user_id=1').get().password_hash, 'existing')
  assert.equal(db.prepare('SELECT permissions FROM staff_access WHERE user_id=2').get().permissions, '{}')
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
})

test('Super-Admin can grant and remove Admin without losing prior grants or retaining old sessions', async (t) => {
  const permissions = { events: ['READ'] }
  const { call, signIn, login, session, account } = await limited(t, permissions)
  const path = 'admin/access/' + account.id
  assert.equal((await call('admin/dashboard')).isSuperAdmin, true)
  await call('admin/access/1/role', 'PUT', { isAdmin: false, revision: 1 }, 409)
  await call('admin/access/1', 'DELETE', { revision: 1 }, 409)
  await call(path + '/role', 'PUT', { role: 'Super-Admin', revision: 1 }, 400)
  await signIn()
  const staffSession = session()
  await call(path + '/role', 'PUT', { isAdmin: true, revision: 1 }, 403)
  await login()
  await call(path + '/role', 'PUT', { isAdmin: true, revision: 1 })
  await call('admin/dashboard', 'GET', undefined, 401, staffSession)
  const [promoted] = (await call('admin/access')).accounts
  assert.equal(promoted.isAdmin, true)
  assert.equal(promoted.revision, 2)
  await call(path + '/role', 'PUT', { isAdmin: false, revision: 1 }, 409)
  await call(path, 'DELETE', { revision: 1 }, 409)
  await signIn()
  const adminSession = session()
  const admin = await call('admin/dashboard')
  assert.equal(admin.isAdmin, true)
  assert.equal(admin.isSuperAdmin, false)
  assert.deepEqual((await call('admin/access')).accounts, [])
  await login()
  await call(path + '/role', 'PUT', { isAdmin: false, revision: 2 })
  await call('admin/dashboard', 'GET', undefined, 401, adminSession)
  await signIn()
  const demoted = await call('admin/dashboard')
  assert.equal(demoted.isAdmin, false)
  assert.deepEqual(demoted.permissions, permissions)
  await call('admin/access', 'GET', undefined, 403)
})

test('Admin can create staff and edit READ and WRITE but cannot change DELETE, roles or revoke access', async (t) => {
  const { call, account, signIn, login, messages } = await limited(t, { events: ['READ'] })
  await call('admin/access/' + account.id + '/role', 'PUT', { isAdmin: true, revision: 1 })
  await signIn()
  const extra = { ...staff, email: 'other@example.org' }
  await call('admin/access', 'POST', { ...extra, permissions: { trustees: ['DELETE'] } }, 403)
  assert.equal(messages.length, 1)
  const created = await call('admin/access', 'POST', {
    ...extra, permissions: { members: ['READ'] }, isAdmin: true, role: 'Super-Admin',
  }, 201)
  const path = 'admin/access/' + created.id
  const permissions = { events: ['WRITE'], members: ['READ', 'WRITE'] }
  await call(path, 'PUT', { revision: 1, permissions })
  const [user] = (await call('admin/access')).accounts
  assert.deepEqual(user.permissions, permissions)
  assert.equal(user.isAdmin, false)
  await call(path, 'PUT', { revision: 2, permissions: {} }, 403)
  await call(path + '/role', 'PUT', { revision: 2, isAdmin: true }, 403)
  await call(path, 'DELETE', { revision: 2 }, 403)
  const withDelete = { trustees: ['READ', 'DELETE'] }
  await call(path, 'PUT', { revision: 2, permissions: withDelete }, 403)
  await login()
  await call(path, 'PUT', { revision: 2, permissions: withDelete })
  await signIn()
  await call(path, 'PUT', { revision: 3, permissions }, 403)
  await call(path, 'PUT', { revision: 3, permissions: { trustees: ['WRITE', 'DELETE'] } })
  assert.deepEqual((await call('admin/access')).accounts[0].permissions.trustees, ['WRITE', 'DELETE'])
})

test('deleting staff or an Admin retires the key and sessions, preserving history and allowing reinvitation', async (t) => {
  const permissions = { events: ['READ'] }
  const { call, signIn, login, session, account, db } = await limited(t, permissions)
  const path = 'admin/access/' + account.id
  await call(path + '/role', 'PUT', { isAdmin: true, revision: 1 })
  await signIn()
  const before = session()
  await login()
  await call(path, 'DELETE', { revision: 2 })
  await call(path, 'DELETE', { revision: 2 }, 409)
  assert.deepEqual((await call('admin/access')).accounts, [])
  await call('admin/dashboard', 'GET', undefined, 401, before)
  await signIn(401)
  assert.equal(db.prepare('SELECT count(*) n FROM user_roles WHERE user_id=?').get(account.id).n, 0)
  assert.equal(db.prepare('SELECT count(*) n FROM login_sessions WHERE user_id=?').get(account.id).n, 1)
  const next = await call('admin/access', 'POST', { ...staff, permissions }, 201)
  assert.notEqual(next.id, account.id)
  await signIn(401)
  await call('admin/access/' + next.id, 'DELETE', { revision: 1 })
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
})

test('a temporary password only permits setup, expires and stops working after first use', async (t) => {
  const { call, login, signInAs, password, env, db } = setup()
  const messages = captureEmail(t, env)
  await login()
  const permissions = { events: ['READ'] }
  await call('admin/access', 'POST', { ...staff, permissions }, 201)
  await call('admin/logout', 'POST', {})
  const key = mailedPassword(messages[0])
  assert.match(messages[0].body.text, /24 hours/)
  assert.match(messages[0].body.text, /#admin\/setup/)
  const credentials = { email: staff.email, key }
  assert.deepEqual(await signInAs(credentials), { mustChangePassword: true })
  await call('admin/dashboard', 'GET', undefined, 401)
  const setupBody = { ...credentials, newPassword: 'abcdef1!' }
  const hash = db.prepare('SELECT password_hash FROM user_accounts WHERE user_id=2').get().password_hash
  assert(!hash.includes(key))
  db.prepare('UPDATE user_accounts SET password_hash=? WHERE user_id=2').run(hash.replace(/:\d+:/, ':1:'))
  await signInAs(credentials, 401)
  await password('password/setup', setupBody, 400)
  db.prepare('UPDATE user_accounts SET password_hash=? WHERE user_id=2').run(hash)
  await password('password/setup', { ...setupBody, newPassword: 'abcde1!' }, 400)
  await password('password/setup', { ...setupBody, newPassword: key }, 400)
  await password('password/setup', setupBody)
  await password('password/setup', setupBody, 400)
  await signInAs(credentials, 401)
  await signInAs({ email: staff.email, key: setupBody.newPassword })
  assert.deepEqual((await call('admin/dashboard')).permissions, permissions)
})

test('password changes require the current session and password and end all prior sessions', async (t) => {
  const { login, call, password, session, key, env, flush, signInAs, db } = setup()
  const messages = captureEmail(t, env)
  const next = 'correct new password with spaces 1!'
  const body = { email: person.email, key, newPassword: next }
  await password('admin/password', body, 401)
  await login()
  const first = session()
  await login()
  await call('password/forgot', 'POST', { email: person.email }, 202)
  await flush()
  const token = resetToken(messages[0])
  await password('admin/password', { ...body, key: 'wrong password' }, 400)
  await password('admin/password', { ...body, newPassword: 'abcdefg!' }, 400)
  await call('admin/dashboard')
  await password('admin/password', body)
  await call('admin/dashboard', 'GET', undefined, 401, first)
  await call('admin/dashboard', 'GET', undefined, 401)
  await login(401)
  await password('password/reset', { key: token, newPassword: 'a different secret 2!' }, 400)
  await signInAs({ email: person.email, key: next })
  assert.equal((await call('admin/dashboard')).isSuperAdmin, false)
  const hash = db.prepare('SELECT password_hash FROM user_accounts').get().password_hash
  assert.match(hash, /^pbkdf2-sha256-v1:[0-9a-f]{32}:[0-9a-f]{64}$/)
  assert(!hash.includes(next))
  await password('admin/password', { ...body, key: next, newPassword: next }, 400)
  await password('admin/password', { ...body, key: next, newPassword: 'a different secret 2!' })
  await signInAs({ email: person.email, key: next }, 401)
})

function resetToken(message) {
  const link = message.body.text.match(/https?:\/\/[^\s]+\/#admin\/reset\/([a-f0-9]{64})/)
  assert(link)
  return link[1]
}

test('forgot password gives a uniform response and a single-use link scoped to the login address', async (t) => {
  const { call, db, messages, signIn, password, session, flush, signInAs } = await limited(t, { members: ['READ'] })
  db.exec("UPDATE users SET email='different@example.org' WHERE id=2")
  await signIn()
  const previous = session()
  const request = (email) => call('password/forgot', 'POST', { email }, 202)
  const unknown = await request('different@example.org')
  assert.deepEqual(unknown, { ok: true })
  assert.deepEqual(await request(staff.email.toUpperCase()), unknown)
  assert.deepEqual(await request(staff.email), unknown)
  await flush()
  assert.equal(messages.length, 2)
  assert.deepEqual(messages[1].body.to, [staff.email])
  const token = resetToken(messages[1])
  assert.equal(messages[1].redirect, 'manual')
  assert.match(messages[1].body.text, /30 minutes/)
  const stored = db.prepare('SELECT hex(token_hash) AS hash FROM auth_tokens').get().hash
  assert.equal(stored.toLowerCase(), createHash('sha256').update(token).digest('hex'))
  await call('admin/dashboard')
  const body = { key: token, newPassword: 'abcdef2#' }
  await password('password/reset', { ...body, key: '0'.repeat(64) }, 400)
  await password('password/reset', { ...body, newPassword: 'abcdef12' }, 400)
  await password('password/reset', body)
  await password('password/reset', body, 400)
  await call('admin/dashboard', 'GET', undefined, 401, previous)
  await signIn(401)
  await signInAs({ email: staff.email, key: body.newPassword })
  assert.deepEqual((await call('admin/dashboard')).permissions, { members: ['READ'] })
})

test('expired links and suspended accounts cannot reset a password', async (t) => {
  const { call, db, password, env, flush, login } = setup()
  const messages = captureEmail(t, env)
  const email = person.email
  const body = { key: randomBytes(32).toString('hex'), newPassword: 'a different passphrase 3!' }
  db.prepare(`INSERT INTO auth_tokens(user_id,purpose,token_hash,issued_at,expires_at)
    VALUES (1,'reset_password',?,unixepoch()-2000,unixepoch()-1)`).run(createHash('sha256').update(body.key).digest())
  await password('password/reset', body, 400)
  await call('password/forgot', 'POST', { email }, 202)
  await flush()
  db.exec('UPDATE user_accounts SET disabled_at=unixepoch()')
  await password('password/reset', { ...body, key: resetToken(messages[0]) }, 400)
  await call('password/forgot', 'POST', { email }, 202)
  await flush()
  assert.equal(messages.length, 1)
  db.exec('UPDATE user_accounts SET disabled_at=NULL')
  await login()
})

test('password forms require same-origin encrypted submissions and local emails use the local portal', async (t) => {
  const { call, login, env, flush } = setup()
  const email = person.email
  await call('password/forgot', 'POST', { email }, 503)
  const messages = captureEmail(t, env)
  env.LOCAL_LOGIN = '1'
  await call('password/forgot', 'POST', { email }, 403, { Origin: 'https://example.org' })
  await call('password/forgot', 'POST', { email }, 202)
  await flush()
  await login()
  await call('admin/access', 'POST', { ...staff, permissions: { members: ['READ'] } }, 201)
  for (const message of messages) assert.match(message.body.text, /http:\/\/localhost:8787\/#admin\//)
  for (const path of ['password/setup', 'password/reset', 'admin/password'])
    await call(path, 'POST', { email, key: 'plaintext', newPassword: 'another long password 4@' }, 400)
})

test('staff can change their own password but a session cannot change another login', async (t) => {
  const { signIn, login, signInAs, password, key, call, staffPassword } = await limited(t, { events: ['READ'] })
  await signIn()
  const next = 'abcdef3@'
  await password('admin/password', { email: person.email, key, newPassword: next }, 400)
  await password('admin/password', { email: staff.email, key: staffPassword, newPassword: next })
  await call('admin/dashboard', 'GET', undefined, 401)
  await signIn(401)
  await signInAs({ email: staff.email, key: next })
  assert.deepEqual((await call('admin/dashboard')).permissions, { events: ['READ'] })
  await login()
})

test('new passwords need eight characters, a digit and a symbol or punctuation mark', () => {
  for (const valid of ['abcdef1!', 'a b c 2#', 'abcdef3_', '1234567@'])
    assert.equal(passwordError(valid), undefined)
  for (const invalid of ['abcde1!', 'abcdefg!', 'abcdef12', 'abcdef 1', 'abcdefé1', 'a'.repeat(127) + '1!'])
    assert.ok(passwordError(invalid))
})

test('admin renewal preserves the previous term, member ID, address and family through cash approval', async () => {
  const { call, login } = setup()
  await call('memberships', 'POST', { ...registration, address, familyMembers: relatives }, 202)
  await login()
  const path = 'admin/memberships/1/renew'
  const body = {
    year: year + 1, plan: 'family_annual', age: 36, gender: 'Female',
    familyMembers: relatives.slice(0, 1), paymentMethod: 'cash', cashEvent: 'Festival',
    userId: 1, email: 'another@example.org', status: 'approved', cashReceived: true,
  }
  await call(path, 'POST', body, 409)
  await call('admin/memberships/1', 'PATCH', { status: 'approved' })
  const [original] = (await call('admin/dashboard')).memberships
  await call(path, 'POST', { ...body, year }, 409)
  await call(path, 'POST', { ...body, year: year + 2 }, 409)
  await call(path, 'POST', body, 202)
  await call(path, 'POST', body, 409)
  const [pending, previous] = (await call('admin/dashboard')).memberships
  assert.equal(pending.status, 'pending')
  assert.equal(pending.userId, original.userId)
  assert.equal(pending.email, original.email)
  assert.ok(original.memberRef)
  assert.equal(pending.memberRef, original.memberRef)
  assert.equal(pending.street1, address.street1)
  assert.equal(pending.cashReceipt, null)
  assert.equal(pending.transactionId, null)
  assert.deepEqual(pending.familyMembers, body.familyMembers)
  assert.deepEqual(previous.familyMembers, relatives)
  assert.equal(previous.transactionId, registration.transactionId)
  await call('admin/memberships/2', 'PATCH', { status: 'approved', cashReceived: true })
  const [approved, prior] = (await call('admin/dashboard')).memberships
  assert.equal(approved.status, 'approved')
  assert.equal(approved.memberRef, original.memberRef)
  assert.equal(prior.memberRef, original.memberRef)
  assert.equal(prior.cashReceipt, null)
  assert.equal(approved.cashAmountCents, 5000)
  await call(path, 'POST', body, 409)
})

test('expired terms can renew for this year with a different plan and a fresh payment reference', async () => {
  const { call, login, db } = setup()
  await call('memberships', 'POST', registration, 202)
  await login()
  await call('admin/memberships/1', 'PATCH', { status: 'approved' })
  db.prepare('UPDATE memberships SET membership_year=? WHERE id=1').run(year - 1)
  const path = 'admin/memberships/1/renew'
  const body = { year, age: 36, gender: 'Female', plan: 'single_annual' }
  await call(path, 'POST', body, 400)
  await call(path, 'POST', { ...body, transactionId: registration.transactionId }, 409)
  await call(path, 'POST', { ...body, transactionId: 'renew-1' }, 202)
  const [renewal, original] = (await call('admin/dashboard')).memberships
  assert.equal(renewal.year, year)
  assert.equal(renewal.amountDueCents, 2500)
  assert.equal(original.year, year - 1)
  assert.equal(original.status, 'approved')
  assert.ok(original.memberRef)
  assert.equal(renewal.memberRef, original.memberRef)
})

test('an admin reminder uses the saved address and the selected year without changing the membership', async (t) => {
  const { call, login, db, env } = setup()
  const path = 'admin/memberships/1/reminder'
  const body = { year, expectedEmail: person.email, to: 'other@example.org', text: 'untrusted text' }
  await call(path, 'POST', body, 401)
  await login()
  await call('memberships', 'POST', registration, 202)
  await call('admin/memberships/1', 'PATCH', { status: 'approved' })
  db.prepare('UPDATE memberships SET membership_year=? WHERE id=1').run(year - 1)
  await call(path, 'POST', body, 503)
  const messages = captureEmail(t, env)
  const [original] = (await call('admin/dashboard')).memberships
  assert.equal(original.reminderEligible, 1)
  await call(path, 'POST', { ...body, expectedEmail: 'changed@example.org' }, 409)
  await call(path, 'POST', { ...body, year: year - 1 }, 409)
  await call(path, 'POST', { ...body, year: year + 2 }, 409)
  assert.equal(messages.length, 0)
  assert.deepEqual(await call(path, 'POST', body), { emailAccepted: true })
  const [mail] = messages
  assert.deepEqual(mail.body.to, [person.email])
  assert.equal(mail.body.reply_to, 'tags.stl@gmail.com')
  assert.ok(mail.body.subject.includes(String(year)))
  assert.ok(mail.body.text.includes('https://telanganastl.org/renew?year=' + year + '#invite='))
  assert.ok(!mail.body.text.includes(original.memberRef))
  assert.doesNotMatch(mail.body.text, /untrusted text|receipt-2026-F/)
  await call(path, 'POST', body)
  assert.equal(messages[1].headers['Idempotency-Key'], mail.headers['Idempotency-Key'])
  assert.deepEqual(messages[1].body, mail.body)
  assert.deepEqual((await call('admin/dashboard')).memberships, [original])
  env.LOCAL_LOGIN = '1'
  await call(path, 'POST', { ...body, year: year + 1 })
  assert.ok(messages[2].body.subject.includes('[Local preview]'))
  assert.ok(messages[2].body.text.includes('http://localhost:8787/renew?year=' + (year + 1) + '#invite='))
  assert.ok(messages[2].body.text.includes(String(year + 1)))
})

test('same-day reminder retries deduplicate but a changed personal link gets a fresh send', async (t) => {
  const { call, login, env } = setup()
  await login()
  await call('memberships', 'POST', registration, 202)
  await call('admin/memberships/1', 'PATCH', { status: 'approved' })
  env.LOCAL_LOGIN = '1'
  const path = 'admin/memberships/1/reminder'
  const body = { year: year + 1, expectedEmail: person.email }
  const legacy = 'tags-renewal/local/1/' + body.year + '/' + stLouisDate()
  const sent = new Map([[legacy, 'original reminder with a new membership link']])
  const messages = captureEmail(t, env, (n) => {
    const request = messages[n - 1]
    const key = request.headers['Idempotency-Key']
    const payload = JSON.stringify(request.body)
    if (sent.has(key) && sent.get(key) !== payload)
      return Response.json({ name: 'invalid_idempotent_request' }, { status: 409 })
    sent.set(key, payload)
    return Response.json({ id: 'accepted' })
  })
  await call(path, 'POST', body)
  await call(path, 'POST', body)
  assert.equal(sent.size, 2)
  await call('admin/memberships/1/reissue', 'POST', {})
  await call(path, 'POST', body)
  assert.notEqual(messages[2].body.text, messages[0].body.text)
  assert.equal(sent.size, 3)
})

test('reminder failures describe provider errors without exposing private response details', async (t) => {
  const { call, login, env } = setup()
  await login()
  await call('memberships', 'POST', registration, 202)
  await call('admin/memberships/1', 'PATCH', { status: 'approved' })
  const errors = [
    [409, 'concurrent_idempotent_requests', /already processing/],
    [409, 'invalid_idempotent_request', /changed reminder/],
    [429, 'daily_quota_exceeded', /quota/],
    [429, 'rate_limit_exceeded', /limiting/],
    [403, 'validation_error', /sender domain/],
    [422, 'validation_error', /email address/],
    [503, 'application_error', /could not confirm/],
    [200, 'malformed', /did not return/],
    [0, 'timeout', /connection/],
  ]
  captureEmail(t, env, (n) => {
    const [status, name] = errors[n - 1]
    if (!status) throw Error('private response')
    return Response.json({ name, message: 'private response' }, { status })
  })
  for (const [, , expected] of errors) {
    const result = await call('admin/memberships/1/reminder', 'POST',
      { year: year + 1, expectedEmail: person.email }, 502)
    assert.match(result.error, expected)
    assert.doesNotMatch(result.error, /private response/)
  }
})

test('personal renewal links verify the member and year, then use normal review, receipts and the same ID', async (t) => {
  const { call, login, db, env, flush } = setup()
  await login()
  await call('memberships', 'POST', { ...registration, address, familyMembers: relatives }, 202)
  await call('admin/memberships/1', 'PATCH', { status: 'approved' })
  db.prepare('UPDATE memberships SET membership_year=? WHERE id=1').run(year - 1)
  const [member] = (await call('admin/dashboard')).memberships
  const messages = captureEmail(t, env)
  await call('admin/memberships/1/reminder', 'POST', { year: year + 1, expectedEmail: person.email })
  const link = new URL(messages[0].body.text.split('\n').find((line) => line.startsWith('https://')))
  assert.equal(link.pathname, '/renew')
  const invitation = {
    memberId: member.memberRef.toLowerCase(), year: Number(link.searchParams.get('year')),
    invite: new URLSearchParams(link.hash.slice(1)).get('invite'),
  }
  await call('admin/logout', 'POST', {})
  const lookup = 'renewals/lookup'
  for (const changes of [{ year }, { invite: null }, { memberId: 'TAGS-8B95F14F22' }, { memberId: person.email },
    { invite: invitation.invite.slice(0, 11) + '0'.repeat(64) }]) {
    await call(lookup, 'POST', { ...invitation, ...changes }, 404)
    await call('renewals', 'POST', { ...invitation, ...changes }, 404)
  }
  assert.deepEqual(await call(lookup, 'POST', invitation),
    { ...person, phone: '3145551212', plan: registration.plan, year: year + 1 })
  const renewal = {
    ...invitation, plan: 'single_annual', age: 36, gender: 'Female', paymentMethod: 'cash',
    email: 'unrelated@example.org', userId: 1, status: 'approved', cashReceived: true,
  }
  assert.deepEqual(await call('renewals', 'POST', renewal, 202),
    { ok: true, year: year + 1, people: 1, emailQueued: true })
  await flush()
  await call('renewals', 'POST', renewal, 404)
  await call(lookup, 'POST', invitation, 404)
  assert.deepEqual(messages.slice(1).map((m) => m.body.to), [[person.email], ['tags.stl@gmail.com']])
  await login()
  const [pending, prior] = (await call('admin/dashboard')).memberships
  assert.equal(pending.linkedMember, 1)
  assert.equal(pending.userId, member.userId)
  assert.equal(pending.email, member.email)
  assert.equal(pending.year, year + 1)
  assert.equal(pending.status, 'pending')
  assert.equal(pending.memberRef, member.memberRef)
  assert.equal(prior.status, 'approved')
  await call('admin/memberships/2', 'PATCH', { status: 'approved' }, 409)
  await call('admin/memberships/2', 'PATCH', { status: 'approved', cashReceived: true })
  await flush()
  const [approved] = (await call('admin/dashboard')).memberships
  assert.equal(approved.memberRef, member.memberRef)
  assert.ok(approved.cashReceipt)
  assert.ok(messages.at(-1).body.text.includes(member.memberRef))
  assert.equal(db.prepare('SELECT count(*) n FROM member_cards').get().n, 1)
})

test('renewal links expire and changing the card invalidates an open renewal', async (t) => {
  const { call, login, env } = setup()
  await login()
  await call('memberships', 'POST', registration, 202)
  await call('admin/memberships/1', 'PATCH', { status: 'approved' })
  const [member] = (await call('admin/dashboard')).memberships
  const messages = captureEmail(t, env)
  await call('admin/memberships/1/reminder', 'POST', { year: year + 1, expectedEmail: member.email })
  const invite = messages[0].body.text.split('#invite=')[1].split('\n')[0]
  const request = { invite, memberId: member.memberRef, year: year + 1 }
  await call('renewals/lookup', 'POST', request)
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  t.mock.timers.tick(15 * 86400000)
  await call('renewals/lookup', 'POST', request, 404)
  t.mock.timers.reset()
  await call('admin/memberships/1/reissue', 'POST', {})
  await call('renewals/lookup', 'POST', request, 404)
  await call('renewals', 'POST', request, 404)
})

test('reminders recheck eligibility and report email failures without sending queued mail', async (t) => {
  const { call, login, db, env } = setup({ superAdmin: true })
  await login()
  await call('memberships', 'POST', registration, 202)
  await call('admin/memberships/1', 'PATCH', { status: 'approved' })
  const path = 'admin/memberships/1/reminder'
  const body = { year: year + 1, expectedEmail: person.email }
  const messages = captureEmail(t, env, () => new Response(null, { status: 503 }))
  await call(path, 'POST', { ...body, year }, 409)
  await call(path, 'POST', body, 502)
  assert.equal(messages.length, 1)
  delete env.RESEND_API_KEY
  await call('admin/memberships/1/renew', 'POST', {
    year: year + 1, plan: 'single_annual', age: 36, gender: 'Female', transactionId: 'renew-after-preview',
  }, 202)
  env.RESEND_API_KEY = 'test-only'
  assert.ok((await call('admin/dashboard')).memberships.every((m) => !m.reminderEligible))
  await call(path, 'POST', body, 409)
  await call('admin/memberships/2/reminder', 'POST', body, 409)
  db.exec("UPDATE memberships SET status='approved' WHERE id=2")
  await call(path, 'POST', body, 409)
  db.prepare("UPDATE memberships SET membership_type='life',membership_year=? WHERE id=2").run(year - 1)
  await call(path, 'POST', body, 409)
  await call('admin/memberships/2/reminder', 'POST', body, 409)
  assert.equal(messages.length, 1)
})

test('staff with Members READ and WRITE cannot send renewal reminders', async (t) => {
  const { call, signIn, messages } = await limited(t, { members: ['READ', 'WRITE'] })
  await signIn()
  const before = messages.length
  await call('admin/memberships/1/reminder', 'POST', { year, expectedEmail: person.email }, 403)
  assert.equal(messages.length, before)
})

const permanent = { confirm: true }
const deletionPaths = ['memberships/1', 'events/1', ...['rsvps', 'volunteers', 'pledges'].map(
  (kind) => 'signups/' + kind + '/' + 'a'.repeat(32),
)]

test('permanent deletion requires a Super-Admin even with delegated DELETE grants', async (t) => {
  const admin = setup()
  for (const path of deletionPaths) await admin.call('admin/' + path, 'DELETE', permanent, 401)
  await admin.login()
  for (const path of deletionPaths) await admin.call('admin/' + path, 'DELETE', permanent, 403)
  const grants = Object.fromEntries(['members', 'events', 'rsvps', 'volunteers', 'pledges'].map(
    (key) => [key, ['READ', 'WRITE', 'DELETE']],
  ))
  const { call, signIn } = await limited(t, grants)
  await call('admin/events', 'POST', event, 201)
  await call('rsvps', 'POST', { ...person, eventId: 1, attendees: 2 }, 202)
  await signIn()
  for (const path of deletionPaths) await call('admin/' + path, 'DELETE', permanent, 403)
  assert.equal((await call('admin/roster/1')).rsvps[0].signupKey, undefined)
  assert.equal((await call('admin/dashboard')).events[0].signupVersion, undefined)
})

test('deleting a declined application removes its private data, rejects pending and stale requests and retires the number', async () => {
  const { call, login, db } = setup({ superAdmin: true })
  await login()
  await call('memberships', 'POST', { ...registration, address, familyMembers: relatives }, 202)
  const path = 'admin/memberships/1'
  const request = { confirm: true, userId: 2, year, status: 'cancelled' }
  await call(path, 'DELETE', { ...request, status: 'pending' }, 409)
  await call(path, 'DELETE', request, 409)
  await call(path, 'PATCH', { status: 'cancelled', declineReason: 'Duplicate' })
  await call(path, 'DELETE', { ...request, confirm: false }, 400)
  await call(path, 'DELETE', { ...request, status: 'approved' }, 409)
  await call(path, 'DELETE', { ...request, userId: 1 }, 409)
  await call(path, 'DELETE', request)
  for (const table of ['memberships', 'membership_family_members', 'membership_emails', 'addresses'])
    assert.equal(db.prepare('SELECT count(*) n FROM ' + table).get().n, 0)
  assert.equal(db.prepare('SELECT count(*) n FROM users').get().n, 1)
  await call('memberships', 'POST', registration, 202)
  assert.equal((await call('admin/dashboard')).memberships[0].id, 2)
  await call(path, 'DELETE', request, 409)
})

test('deleting one approved term preserves renewals, then retires the last ID without deleting signups', async () => {
  const { call, login, db } = setup({ superAdmin: true })
  await login()
  await call('admin/events', 'POST', event, 201)
  await call('memberships', 'POST', { ...cashApplication, address, familyMembers: relatives }, 202)
  const path = 'admin/memberships/1'
  await call(path, 'PATCH', { status: 'approved', cashReceived: true })
  const { memberId } = await call(path + '/reissue', 'POST', {})
  const ref = memberId.split('.')[0]
  const details = { memberId, eventId: 1, groupId: 1, amount: '10', attendees: 3, requestId: crypto.randomUUID() }
  for (const kind of ['rsvps', 'volunteers', 'pledges']) await call(kind, 'POST', details, 202)
  await call(path + '/renew', 'POST', { ...registration, year: year + 1 }, 202)
  await call('admin/memberships/2', 'PATCH', { status: 'approved' })
  const request = { confirm: true, userId: 2, year, status: 'approved' }
  await call(path, 'DELETE', request)
  const [term] = (await call('admin/dashboard')).memberships
  assert.equal(term.memberRef, ref)
  assert.equal(term.year, year + 1)
  assert.equal(db.prepare('SELECT count(*) n FROM membership_payments').get().n, 0)
  assert.equal(db.prepare('SELECT count(*) n FROM membership_emails WHERE membership_id=1').get().n, 0)
  assert.equal(db.prepare('SELECT count(*) n FROM addresses').get().n, 0)
  for (const list of Object.values(await call('admin/roster/1'))) assert.equal(list[0].member_id, ref)
  await call('admin/memberships/2', 'DELETE', { ...request, year: year + 1 })
  for (const list of Object.values(await call('admin/roster/1'))) assert.equal(list[0].member_id, null)
  assert.equal(db.prepare('SELECT count(*) n FROM member_cards').get().n, 0)
  assert.equal(db.prepare("SELECT count(*) n FROM user_roles JOIN roles ON role_id=id WHERE name='Member'").get().n, 0)
  await call('rsvps', 'POST', details, 404)
  assert.equal(db.prepare('SELECT count(*) n FROM users').get().n, 2)
  await call('memberships', 'POST', cashApplication, 202)
  await call('admin/memberships/3', 'PATCH', { status: 'approved', cashReceived: true })
  const [newTerm] = (await call('admin/dashboard')).memberships
  assert.notEqual(newTerm.memberRef, ref)
  assert.equal(newTerm.cashReceipt, 'CASH-' + year + '-1002')
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
})

test('signups can be deleted individually, including volunteer groups, repeated pledges and the general fund', async () => {
  const { call, login, db } = setup({ superAdmin: true })
  await login()
  await call('admin/events', 'POST', event, 201)
  const detail = { ...person, eventId: 1, attendees: 4, amount: '10' }
  for (const groupId of [1, 2]) await call('volunteers', 'POST', { ...detail, groupId }, 202)
  for (const eventId of [1, 1, null])
    await call('pledges', 'POST', { ...detail, eventId, requestId: crypto.randomUUID() }, 202)
  await call('rsvps', 'POST', detail, 202)
  const roster = await call('admin/roster/1')
  const remove = (kind, entry, expected = 200) =>
    call('admin/signups/' + kind + '/' + entry.signupKey, 'DELETE', permanent, expected)
  for (const [kind, list] of Object.entries(roster)) {
    assert.match(list[0].signupKey, /^[a-f0-9]{32}$/)
    await remove(kind, list[0])
    assert.deepEqual((await call('admin/roster/1'))[kind], list.slice(1))
  }
  await call('rsvps', 'POST', detail, 202)
  await remove('rsvps', roster.rsvps[0], 409)
  const general = (await call('admin/roster/general')).pledges[0]
  await remove('pledges', general)
  assert.equal((await call('admin/roster/general')).pledges.length, 0)
  assert.equal((await call('admin/roster/1')).rsvps.length, 1)
  assert.equal(db.prepare('SELECT count(*) n FROM users').get().n, 2)
})

test('event deletion checks revisions, clears only linked records and protects received contributions', async () => {
  const { call, login, db } = setup({ superAdmin: true })
  await login()
  await call('admin/events', 'POST', event, 201)
  const getEvent = async () => (await call('admin/dashboard')).events[0]
  const original = await getEvent()
  const remove = (e, expected = 200) => call('admin/events/1', 'DELETE', { ...permanent,
    revision: e.revision, signupVersion: e.signupVersion }, expected)
  const detail = { ...person, eventId: 1, attendees: 4, groupId: 1, amount: '12', requestId: crypto.randomUUID() }
  for (const kind of ['rsvps', 'volunteers', 'pledges']) await call(kind, 'POST', detail, 202)
  await call('pledges', 'POST', { ...detail, eventId: '', requestId: crypto.randomUUID() }, 202)
  await remove(original, 409)
  const signed = await getEvent()
  assert.deepEqual([signed.rsvpCount, signed.volunteerCount, signed.pledgeCount], [1, 1, 1])
  await call('admin/events/1', 'PUT', { ...event, revision: signed.revision, groups: 'Setup' })
  await remove(signed, 409)
  await remove(await getEvent())
  for (const table of ['events', 'event_rsvps', 'volunteers', 'event_volunteer_groups'])
    assert.equal(db.prepare('SELECT count(*) n FROM ' + table).get().n, 0)
  assert.equal((await call('admin/roster/general')).pledges.length, 1)
  assert.equal(db.prepare('SELECT count(*) n FROM contribution_pledges').get().n, 1)
  assert.equal((await call('admin/events', 'POST', event, 201)).id, 2)
  db.exec('INSERT INTO contributions(user_id,event_id,amount_cents) VALUES(2,2,1000)')
  const next = await getEvent()
  assert.equal(next.hasDonations, 1)
  await call('admin/events/2', 'DELETE', { ...permanent, revision: next.revision, signupVersion: 0 }, 409)
  assert.equal((await getEvent()).id, 2)
  assert.equal(db.prepare('SELECT count(*) n FROM contributions').get().n, 1)
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
})

test('migration 0019 preserves existing signups and assigns a distinct deletion key to each', () => {
  const db = new DatabaseSync(':memory:')
  const migration = '0019_permanent_deletion.sql'
  for (const file of readdirSync('database/migrations').sort().filter((file) => file < migration))
    db.exec(readFileSync('database/migrations/' + file, 'utf8'))
  db.exec(`INSERT INTO users(first_name,last_name,email,guest_key) VALUES ('Test','Guest','guest@example.org','demo');
    INSERT INTO events(event_type_id,event_date) VALUES (1,'2099-01-01');
    INSERT INTO event_volunteer_groups(event_id,name) VALUES(1,'Food');
    INSERT INTO volunteers(user_id,event_volunteer_group_id) VALUES(1,1);
    INSERT INTO event_rsvps(event_id,user_id,attendee_count) VALUES(1,1,3);
    INSERT INTO contribution_pledges(request_id,user_id,event_id,amount_cents) VALUES('demo',1,1,1000);`)
  db.exec(readFileSync('database/migrations/' + migration, 'utf8'))
  const keys = ['event_rsvps', 'volunteers', 'contribution_pledges'].map((table) =>
    db.prepare('SELECT signup_key FROM ' + table).get().signup_key)
  assert.equal(new Set(keys).size, 3)
  for (const key of keys) assert.match(key, /^[a-f0-9]{32}$/)
  assert.equal(db.prepare('SELECT attendee_count FROM event_rsvps').get().attendee_count, 3)
  db.exec('DELETE FROM events WHERE id=1')
  assert.equal(db.prepare('SELECT count(*) n FROM users').get().n, 0)
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
  db.close()
})

test('administrators can add and edit all signup types for past and draft events and the general fund', async () => {
  const { call, login, db } = setup()
  const path = 'admin/signups/'
  await call(path + 'rsvps', 'POST', {}, 401)
  await login()
  await call('admin/events', 'POST', { ...event, date: '2020-01-01', published: false }, 201)
  const [ev] = (await call('admin/dashboard')).events
  const base = { ...person, eventId: ev.id, revision: ev.revision }
  await call('rsvps', 'POST', { ...base, attendees: 2 }, 409)
  const signup = {
    rsvps: { attendees: '2', bringing: true },
    volunteers: { groupId: 1 },
    pledges: { amount: '45.80', requestId: crypto.randomUUID() },
  }
  const edits = {
    rsvps: { attendees: '7', bringing: false },
    volunteers: { groupId: '2' },
    pledges: { amount: '55.15' },
  }
  for (const [kind, entry] of Object.entries(signup)) {
    const body = { ...base, ...entry }
    await call(path + kind, 'POST', body, 201)
    await call(path + kind, 'POST', body, 409)
    const [row] = (await call('admin/roster/1'))[kind]
    const url = path + kind + '/' + row.signupKey
    await call(url, 'DELETE', { confirm: true }, 403)
    const updated = { ...base, ...edits[kind], comments: 'Revised' }
    await call(url, 'PUT', updated)
    await call(url, 'PUT', updated, 409)
    const rows = (await call('admin/roster/1'))[kind]
    assert.equal(rows.length, 1)
    assert.equal(rows[0].comments, 'Revised')
    assert.notEqual(rows[0].signupKey, row.signupKey)
  }
  const roster = await call('admin/roster/1')
  assert.equal(roster.rsvps[0].attendee_count, 7)
  assert.equal(roster.rsvps[0].bringing_bathukamma, 0)
  assert.equal(roster.volunteers[0].group_name, 'Decoration')
  assert.equal(roster.pledges[0].amount_cents, 5515)
  const general = { ...person, eventId: 'general', requestId: crypto.randomUUID(), amount: '12.30' }
  await call(path + 'pledges', 'POST', general, 201)
  const [pledge] = (await call('admin/roster/general')).pledges
  const update = path + 'pledges/' + pledge.signupKey
  await call(update, 'PUT', { ...base, amount: '8' }, 409)
  await call(update, 'PUT', { ...general, amount: '14.15' })
  assert.equal((await call('admin/roster/general')).pledges[0].amount_cents, 1415)
  assert.equal(db.prepare('SELECT count(*) n FROM contributions').get().n, 0)
  assert.equal(db.prepare('SELECT count(*) n FROM users').get().n, 2)
})

test('editing a signup isolates shared contacts, preserves membership, and rejects conflicting changes', async () => {
  const { call, login, db } = setup({ superAdmin: true })
  await login()
  await call('admin/events', 'POST', event, 201)
  await call('admin/events', 'POST', event, 201)
  await call('memberships', 'POST', registration, 202)
  await call('admin/memberships/1', 'PATCH', { status: 'approved' })
  const { events, memberships } = await call('admin/dashboard')
  const base = { ...person, eventId: 1, revision: events[0].revision, attendees: 2, groupId: 1 }
  await call('volunteers', 'POST', base, 202)
  await call('admin/signups/rsvps', 'POST', base, 201)
  const [row] = (await call('admin/roster/1')).rsvps
  assert.equal(row.member_id, memberships[0].memberRef)
  const url = 'admin/signups/rsvps/' + row.signupKey
  await call(url, 'PUT', { ...base, revision: 'outdated' }, 409)
  await call(url, 'PUT', { ...base, attendees: 101 }, 400)
  await call(url, 'PUT', { ...base, firstName: 'Rani', email: 'other@example.org', memberId: row.member_id })
  await call(url, 'DELETE', { confirm: true }, 409)
  const after = await call('admin/roster/1')
  assert.equal(after.rsvps[0].first_name, 'Rani')
  assert.equal(after.rsvps[0].member_id, null)
  assert.equal(after.volunteers[0].first_name, person.firstName)
  assert.equal(after.volunteers[0].member_id, row.member_id)
  const dashboard = await call('admin/dashboard')
  assert.equal(dashboard.memberships[0].email, person.email)
  await call('admin/events/1', 'DELETE', { confirm: true, revision: base.revision, signupVersion: 2 }, 409)
  const volunteer = 'admin/signups/volunteers/' + after.volunteers[0].signupKey
  await call(volunteer, 'PUT', { ...base, groupId: events[1].groups[0].id }, 409)
  await call('admin/signups/volunteers', 'POST', { ...base, groupId: 2 }, 201)
  await call(volunteer, 'PUT', { ...base, groupId: 2 }, 409)
  await call('admin/events/1', 'PUT', { ...event, groups: 'Food', revision: base.revision })
  const revised = (await call('admin/dashboard')).events[0]
  await call(volunteer, 'PUT', { ...base, revision: revised.revision, comments: 'Retained' })
  await call('admin/signups/volunteers', 'POST', { ...base, revision: revised.revision }, 409)
  assert.equal((await call('admin/roster/1')).volunteers.length, 2)
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
})

test('staff signup grants remain read-only even with WRITE and DELETE checked', async (t) => {
  const { call, signIn } = await limited(t, {
    rsvps: ['READ', 'WRITE', 'DELETE'], volunteers: ['READ', 'WRITE'], pledges: ['READ', 'WRITE'],
  })
  await signIn()
  for (const kind of ['rsvps', 'volunteers', 'pledges']) {
    const path = 'admin/signups/' + kind
    await call(path, 'POST', {}, 403)
    await call(path + '/' + 'a'.repeat(32), 'PUT', {}, 403)
  }
})

test('signup status follows any approved current, future or lifetime term without duplicating signups', async () => {
  const { call, login, db } = setup()
  await login()
  await call('admin/events', 'POST', event, 201)
  await call('memberships', 'POST', registration, 202)
  await call('admin/memberships/1', 'PATCH', { status: 'approved' })
  const fields = { ...person, eventId: 1, groupId: 1, amount: '10', attendees: 2 }
  for (const kind of ['volunteers', 'pledges', 'rsvps'])
    await call(kind, 'POST', { ...fields, requestId: crypto.randomUUID() }, 202)
  await call('pledges', 'POST', { ...fields, eventId: '', requestId: crypto.randomUUID() }, 202)

  async function check(status) {
    const eventRows = await call('admin/roster/1')
    const general = await call('admin/roster/general')
    for (const rows of [...Object.values(eventRows), general.pledges])
      assert.deepEqual(rows.map((r) => r.memberStatus), [status])
  }
  await check('Active')
  db.prepare('UPDATE memberships SET membership_year=? WHERE id=1').run(year - 1)
  await check('Inactive')
  await call('admin/memberships/1/renew', 'POST', {
    year: year + 1, age: 36, gender: 'Female', plan: 'single_annual', transactionId: 'next-year',
  }, 202)
  await check('Inactive')
  await call('admin/memberships/2', 'PATCH', { status: 'approved' })
  await check('Active')
  db.prepare("UPDATE memberships SET membership_type='life',membership_year=? WHERE id=2").run(year - 2)
  await check('Active')
})

test('volunteer and pledge affiliations follow membership links and current trustees', async () => {
  const { call, login, db } = setup({ superAdmin: true })
  await login()
  await call('admin/events', 'POST', event, 201)
  await call('memberships', 'POST', registration, 202)
  await call('admin/memberships/1', 'PATCH', { status: 'approved' })
  for (const contact of [person, otherPerson]) {
    const fields = { ...contact, eventId: 1, groupId: 1, amount: '10', attendees: 2 }
    for (const kind of ['volunteers', 'pledges', 'rsvps'])
      await call(kind, 'POST', { ...fields, requestId: crypto.randomUUID() }, 202)
    await call('pledges', 'POST', { ...fields, eventId: '', requestId: crypto.randomUUID() }, 202)
  }

  async function check(expected) {
    const { volunteers, pledges, rsvps } = await call('admin/roster/1')
    assert.ok(rsvps.every((row) => !('affiliation' in row)))
    for (const rows of [volunteers, pledges, (await call('admin/roster/general')).pledges]) {
      assert.equal(rows.length, 2)
      assert.equal(rows.find((row) => row.member_id).affiliation, expected)
      assert.equal(rows.find((row) => !row.member_id).affiliation, 'Volunteer')
      assert.equal(rows.find((row) => !row.member_id).memberStatus, null)
      assert.ok(rows.every((row) => !('trusteeRole' in row)))
    }
  }
  await check('Member')
  const { id } = await call('admin/trustees', 'POST', { name: 'aNu   RAO' }, 201)
  await check('BOD')
  await call('admin/trustees/' + id, 'DELETE', { revision: 1 })
  await check('Member')
  db.exec(`INSERT INTO user_roles(user_id,role_id)
    SELECT m.user_id,r.id FROM memberships m JOIN roles r ON r.name='Trustee' WHERE m.id=1`)
  await check('BOD')
})

test('admin signups automatically link all three kinds and general pledges to the same approved contact', async () => {
  const { call, login, db } = setup()
  await login()
  await call('admin/events', 'POST', event, 201)
  await call('memberships', 'POST', registration, 202)
  await call('admin/memberships/1', 'PATCH', { status: 'approved' })
  const { events, memberships } = await call('admin/dashboard')
  const { memberRef, userId } = memberships[0]
  const fields = {
    firstName: ' ANU ', lastName: 'rao', email: 'Anu@Example.org', phone: '+1 314 555-1212',
    eventId: 1, revision: events[0].revision, groupId: 1, attendees: 2, amount: '18.25',
  }
  for (const kind of ['rsvps', 'volunteers', 'pledges']) {
    const result = await call('admin/signups/' + kind, 'POST', { ...fields, requestId: crypto.randomUUID() }, 201)
    assert.deepEqual(result, { ok: true, memberRef })
  }
  const general = { ...fields, eventId: 'general', linkMemberRef: memberRef, requestId: crypto.randomUUID() }
  await call('admin/signups/pledges', 'POST', general, 201)
  const lists = await call('admin/roster/1')
  for (const rows of Object.values(lists)) assert.equal(rows[0].member_id, memberRef)
  assert.equal((await call('admin/roster/general')).pledges[0].member_id, memberRef)
  for (const table of ['event_rsvps', 'volunteers', 'contribution_pledges'])
    assert.equal(db.prepare('SELECT count(*) n FROM ' + table + ' WHERE user_id<>?').get(userId).n, 0)
  assert.equal(db.prepare('SELECT count(*) n FROM users').get().n, 2)
  assert.equal(db.prepare('SELECT count(*) n FROM member_autofill_sessions').get().n, 0)
})

test('a chosen signup member must still match, and public and ambiguous entries cannot force a link', async () => {
  const { call, login, db } = setup({ superAdmin: true })
  await login()
  await call('memberships', 'POST', registration, 202)
  await call('admin/memberships/1', 'PATCH', { status: 'approved' })
  const [member] = (await call('admin/dashboard')).memberships
  const pledge = { ...person, eventId: 'general', amount: '5', linkMemberRef: member.memberRef }
  const add = (body, status) => call('admin/signups/pledges', 'POST', {
    ...pledge, requestId: crypto.randomUUID(), ...body,
  }, status)
  await add({ firstName: 'Different', memberSelected: true }, 409)
  await add({ phone: '3145550000' }, 409)
  db.exec(`INSERT INTO users(first_name,last_name,email,phone) VALUES ('Anu','Rao','anu@example.org','3145551212');
    INSERT INTO user_roles SELECT 3,id FROM roles WHERE name='Member';
    INSERT INTO member_cards(user_id,member_ref) VALUES(3,'TAGS-AABBCCDDEE');`)
  assert.equal((await add({ linkMemberRef: undefined }, 201)).memberRef, null)
  await add({}, 409) // A previously unique preview is now ambiguous.
  assert.equal((await add({ linkMemberRef: 'TAGS-AABBCCDDEE', memberSelected: true }, 201)).memberRef, 'TAGS-AABBCCDDEE')
  const publicResult = await call('pledges', 'POST', { ...pledge, memberSelected: true, eventId: '', requestId: crypto.randomUUID() }, 202)
  assert.deepEqual(publicResult, { ok: true })
  assert.equal((await call('admin/roster/general')).pledges[0].member_id, null)
  await call('admin/memberships/1', 'DELETE', { confirm: true, userId: member.userId, year, status: 'approved' })
  await add({}, 409)
  assert.equal((await call('admin/roster/general')).pledges.length, 3)
})

test('new applications reject any matching primary identifier across plans and years without side effects', async () => {
  const { call, db, login } = setup()
  await call('memberships', 'POST', { ...registration, firstName: 'Anu Deví' }, 202)
  const different = { ...cashApplication, ...otherPerson, lastName: 'Kumar', year: year + 1, address }
  const conflicts = [
    { email: ' ANU@EXAMPLE.ORG ' },
    { phone: '+1 (314) 555-1212' },
    { firstName: '  ANU   DEVI\u0301 ', lastName: ' rAO ' },
  ]
  async function rejectEach() {
    for (const change of conflicts) {
      const { error } = await call('memberships', 'POST', {
        ...different, ...change, linkedMember: true, plan: 'single_annual',
      }, 409)
      assert.match(error, /already uses.*renewal link/)
    }
    assert.equal(db.prepare('SELECT count(*) n FROM users').get().n, 2)
    assert.equal(db.prepare('SELECT count(*) n FROM addresses').get().n, 0)
    assert.equal(db.prepare('SELECT count(*) n FROM memberships').get().n, 1)
  }
  await rejectEach()
  assert.equal(db.prepare('SELECT count(*) n FROM membership_emails').get().n, 2)
  await login()
  await call('admin/memberships/1', 'PATCH', { status: 'approved' })
  db.prepare('UPDATE memberships SET membership_year=?').run(year - 1)
  await rejectEach()
  // Either name alone can be shared.
  await call('memberships', 'POST', { ...different, firstName: 'Anu Deví' }, 202)
  await call('memberships', 'POST', { ...different, lastName: 'Rao', phone: '3145554321', email: 'mira@example.org' }, 202)
})

test('RSVP and volunteer limits follow individual identifiers within their event or group', async () => {
  const { call, db, login } = setup()
  await login()
  for (const title of ['First', 'Second']) await call('admin/events', 'POST', { ...event, title }, 201)
  const original = { ...person, eventId: 1, attendees: 2, groupId: 1 }
  await call('rsvps', 'POST', original, 202)
  await call('volunteers', 'POST', original, 202)
  for (const match of [{ email: 'ANU@example.org' }, { phone: '+1 314.555.1212' }, { firstName: 'anu', lastName: 'RAO' }]) {
    const attempt = { ...otherPerson, lastName: 'Kumar', ...match, eventId: 1, attendees: 9 }
    await call('rsvps', 'POST', attempt, 409)
    await call('volunteers', 'POST', { ...attempt, groupIds: [2, 1] }, 409)
  }
  assert.equal(db.prepare('SELECT count(*) n FROM users').get().n, 2)
  const first = await call('admin/roster/1')
  assert.deepEqual(first.rsvps.map((r) => r.attendee_count), [2])
  assert.deepEqual(first.volunteers.map((v) => v.group_id), [1])
  await call('volunteers', 'POST', { ...original, groupId: 2 }, 202)
  await call('rsvps', 'POST', { ...original, eventId: 2 }, 202)
  await call('volunteers', 'POST', { ...original, eventId: 2, groupId: 3 }, 202)
})

test('public and admin volunteer signups validate and save several groups atomically', async () => {
  const { call, login, db } = setup()
  await login()
  await call('admin/events', 'POST', { ...event, groups: 'Cooking, Setup, Cleanup' }, 201)
  await call('admin/events', 'POST', { ...event, title: 'Another' }, 201)
  await call('memberships', 'POST', registration, 202)
  await call('admin/memberships/1', 'PATCH', { status: 'approved' })
  const { events, memberships } = await call('admin/dashboard')
  const { memberRef } = memberships[0]
  const base = { eventId: 1, revision: events[0].revision, comments: 'Morning' }
  for (const groupIds of [[], null, '1', [1, '1'], [2, 4], [2, 999], [1, 0], Array(13).fill(1)])
    await call('volunteers', 'POST', { ...base, ...person, groupIds }, 400)
  await call('volunteers', 'POST', { ...base, ...person, groupIds: [2], groupId: 1 }, 400)
  await call('volunteers', 'POST', {
    ...base, memberId: memberRef, memberContact: person.email, groupIds: ['1', '2'],
  }, 202)
  const admin = { ...base, ...otherPerson, groupIds: [1, 2] }
  await call('admin/signups/volunteers', 'POST', admin, 201)
  await call('admin/signups/volunteers', 'POST', { ...admin, groupIds: [3, 2] }, 409)
  const { volunteers } = await call('admin/roster/1')
  assert.equal(volunteers.length, 4)
  for (const ref of [null, memberRef]) {
    const entries = volunteers.filter((v) => v.member_id === ref)
    assert.deepEqual(entries.map((v) => v.group_id).sort(), [1, 2])
    assert.ok(entries.every((v) => v.comments === 'Morning'))
  }
  const guest = volunteers.find((v) => !v.member_id)
  const edit = 'admin/signups/volunteers/' + guest.signupKey
  await call(edit, 'PUT', { ...admin, groupIds: [3] }, 400)
  await call(edit, 'PUT', { ...base, ...otherPerson, phone: person.phone, groupId: guest.group_id }, 409)
  assert.equal(db.prepare('SELECT count(*) n FROM users').get().n, 3)
  assert.equal(db.prepare('SELECT signup_version FROM events WHERE id=1').get().signup_version, 4)
})

test('guests and members can make repeated identical event pledges while retries count once', async () => {
  const { call, login } = setup()
  await login()
  await call('admin/events', 'POST', event, 201)
  await call('memberships', 'POST', registration, 202)
  await call('admin/memberships/1', 'PATCH', { status: 'approved' })
  const [{ memberRef }] = (await call('admin/dashboard')).memberships
  for (const contact of [otherPerson, { memberId: memberRef, memberContact: person.email }]) {
    for (let i = 0; i < 3; i++) {
      const pledge = { ...contact, amount: '25', eventId: 1, requestId: crypto.randomUUID() }
      await call('pledges', 'POST', pledge, 202)
      await call('pledges', 'POST', pledge, 202)
    }
  }
  const { pledges } = await call('admin/roster/1')
  assert.equal(pledges.length, 6)
  assert.equal(pledges.filter((p) => p.member_id === memberRef).length, 3)
  assert.equal(pledges.reduce((sum, p) => sum + p.amount_cents, 0), 15000)
})

test('migration 0020 preserves legacy overlaps and checks imported members and earlier RSVPs', () => {
  const db = new DatabaseSync(':memory:')
  const migration = '0020_unique_registrations.sql'
  for (const file of readdirSync('database/migrations').sort().filter((file) => file < migration))
    db.exec(readFileSync('database/migrations/' + file, 'utf8'))
  db.exec(`INSERT INTO users(first_name,last_name,email,phone) VALUES
      ('Anu   Devi','Rao','anu@example.org','+1 (314) 555-1000'),
      ('Two','Rao','anu@example.org',NULL),
      ('ANU Devi','RAO','third@example.org',NULL),
      ('Four','Rao',NULL,'3145551000'),
      ('Five','Rao','five@example.org',NULL);
    INSERT INTO user_roles SELECT 1,id FROM roles WHERE name='Member';
    INSERT INTO events(event_type_id,event_date) VALUES(1,'2099-01-02');
    INSERT INTO event_rsvps(event_id,user_id,attendee_count) VALUES(1,1,2),(1,2,3);`)
  db.exec(readFileSync('database/migrations/' + migration, 'utf8'))
  assert.equal(db.prepare('SELECT sum(attendee_count) total FROM event_rsvps').get().total, 5)
  assert.equal(db.prepare('SELECT first_name FROM users WHERE id=1').get().first_name, 'Anu   Devi')
  const apply = db.prepare("INSERT INTO memberships(user_id,membership_type,membership_year) VALUES(?,'single_annual',2026)")
  for (const id of [2, 3, 4]) assert.throws(() => apply.run(id), /Duplicate membership contact/)
  apply.run(5)
  db.exec('INSERT INTO event_rsvps(event_id,user_id,attendee_count) VALUES(1,5,1)')
  assert.throws(() => db.exec('UPDATE event_rsvps SET user_id=4 WHERE user_id=5'), /Duplicate RSVP/)
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
  db.close()
})

test('Super-Admin passwords are locked even with the original key, an older reset link and both roles', async (t) => {
  const { call, login, password, env, flush, db, key, signInAs } = setup()
  const messages = captureEmail(t, env)
  const email = person.email
  const newPassword = 'new test password 1!'
  await call('password/forgot', 'POST', { email }, 202)
  await flush()
  const token = resetToken(messages[0])
  db.exec("INSERT INTO user_roles SELECT 1,id FROM roles WHERE name='Super-Admin'")
  await login()
  const hash = () => db.prepare('SELECT password_hash FROM user_accounts WHERE user_id=1').get().password_hash
  const original = hash()
  await password('admin/password', { email, key, newPassword }, 403)
  await password('password/reset', { key: token, newPassword }, 400)
  await call('admin/access/1/key', 'POST', { revision: 1 }, 409)
  assert.throws(() => db.exec("UPDATE user_accounts SET password_hash='replacement' WHERE user_id=1"),
    /Super-Admin passwords cannot be changed/)
  assert.equal(hash(), original)
  assert.equal((await call('admin/dashboard')).isSuperAdmin, true)
  assert.equal(messages.length, 1)
  await signInAs({ email, key: newPassword }, 401)
  await login()
})

test('forgot password sends no mail and creates no token for a Super-Admin', async (t) => {
  const { call, env, db, flush } = setup({ superAdmin: true })
  const messages = captureEmail(t, env)
  const forgot = (email) => call('password/forgot', 'POST', { email }, 202)
  assert.deepEqual(await forgot(person.email.toUpperCase()), await forgot('unknown@example.org'))
  await flush()
  assert.equal(messages.length, 0)
  assert.equal(db.prepare('SELECT count(*) n FROM auth_tokens').get().n, 0)
})

test('a temporary password cannot set a password after the account becomes Super-Admin', async (t) => {
  const { call, login, password, db, env } = setup()
  const messages = captureEmail(t, env)
  await login()
  const { id } = await call('admin/access', 'POST', { ...staff, permissions: { events: ['READ'] } }, 201)
  const key = mailedPassword(messages[0])
  db.prepare("INSERT INTO user_roles SELECT ?,id FROM roles WHERE name='Super-Admin'").run(id)
  await password('password/setup', { email: staff.email, key, newPassword: 'new test password 1!' }, 403)
  await call('admin/access/' + id + '/key', 'POST', { revision: 1 }, 409)
  assert.equal(messages.length, 1)
})

test('migration 0021 revokes only Super-Admin reset links and preserves passwords', () => {
  const db = new DatabaseSync(':memory:')
  const file = '0021_super_admin_password.sql'
  for (const name of readdirSync('database/migrations').sort().filter((name) => name < file))
    db.exec(readFileSync('database/migrations/' + name, 'utf8'))
  db.exec(`INSERT INTO users(first_name,last_name,email) VALUES
    ('Super','Admin','super@example.org'),('Other','Admin','other@example.org');
    INSERT INTO user_accounts(user_id,login_email,verified_at,password_hash)
      SELECT id,email,unixepoch(),'existing' FROM users;
    INSERT INTO user_roles SELECT 1,id FROM roles WHERE name='Super-Admin';
    INSERT INTO user_roles SELECT 2,id FROM roles WHERE name='Admin';
    INSERT INTO auth_tokens(user_id,purpose,token_hash,expires_at)
      SELECT id,'reset_password',randomblob(32),unixepoch()+900 FROM users;`)
  db.exec(readFileSync('database/migrations/' + file, 'utf8'))
  assert.deepEqual(db.prepare('SELECT revoked_at IS NOT NULL AS revoked FROM auth_tokens ORDER BY user_id').all()
    .map((r) => r.revoked), [1, 0])
  assert.equal(db.prepare("SELECT count(*) n FROM user_accounts WHERE password_hash='existing'").get().n, 2)
  db.close()
})
