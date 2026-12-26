import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, readdirSync } from 'node:fs'
import { randomBytes, createHash } from 'node:crypto'
import worker from '../worker/index.js'

const origin = 'https://telanganastl.org'
const person = { firstName: 'Anu', lastName: 'Rao', email: 'anu@example.org', phone: '(314) 555-1212' }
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
function setup() {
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
  const env = { DB, SIGNINS: limiter, SUBMISSIONS: limiter }
  const key = randomBytes(32).toString('hex')
  const hash = 'key-v1:' + createHash('sha256').update(key).digest('hex')
  db.exec(`INSERT INTO users(first_name,last_name,email) VALUES ('System','Admin','anu@example.org');
    INSERT INTO user_accounts(user_id,login_email,verified_at,password_hash)
      VALUES(1,'anu@example.org',unixepoch(),'${hash}');
    INSERT INTO user_roles SELECT 1,id FROM roles WHERE name='Admin';`)
  let cookie = ''
  async function call(path, method = 'GET', body, expected = 200, headers = {}) {
    const r = await worker.fetch(
      new Request(origin + '/api/' + path, {
        method,
        headers: {
          Origin: origin,
          'Content-Type': 'application/json',
          'X-TAGS-Request': '1',
          Cookie: cookie,
          ...headers,
        },
        body: JSON.stringify(body),
      }),
      env,
    )
    const data = await r.json()
    assert.equal(r.status, expected, method + ' ' + path + ' ' + JSON.stringify(data))
    if (r.headers.get('Set-Cookie') && path === 'login') {
      const token = r.headers.get('Set-Cookie')
      assert.match(token, /Secure; HttpOnly; SameSite=Strict/)
      cookie = token.split(';')[0]
    }
    return data
  }
  const login = (expected = 200) => call('login', 'POST', { email: person.email, key }, expected)
  return { db, env, call, login }
}

test('admin access requires a valid session and current role, and rejects cross-site writes', async () => {
  const { call, db, login, env } = setup()
  await call('admin/dashboard', 'GET', undefined, 401)
  await call('admin/events', 'POST', event, 401)
  await call('admin/memberships/1', 'PATCH', { status: 'approved' }, 401)
  await call('admin/offices', 'PUT', {}, 401)
  await call('admin/roster/general', 'GET', undefined, 401)
  await call('login', 'POST', { email: person.email, key: 'invalid' }, 401)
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
  const body = { ...person, plan: 'family_annual', status: 'approved', role: 'Admin', user_id: 1 }
  await call('memberships', 'POST', body, 202)
  await call('memberships', 'POST', body, 202)
  await call('memberships', 'POST', { ...body, plan: 'admin' }, 400)
  await login()
  const { memberships } = await call('admin/dashboard')
  assert.equal(memberships.length, 1)
  assert.equal(memberships[0].status, 'pending')
  await call('admin/memberships/1', 'PATCH', { status: 'approved' })
  await call('admin/memberships/1', 'PATCH', { status: 'cancelled' }, 409)
  const row = db.prepare('SELECT * FROM membership_summary').get()
  assert.equal(row.status, 'approved')
  assert.equal(row.paid, 0)
  assert.notEqual(row.user_id, 1)
  assert.equal(
    db.prepare('SELECT name FROM user_roles JOIN roles ON role_id=roles.id WHERE user_id=2').get().name,
    'Member',
  )
  await call('memberships', 'POST', { ...body, plan: 'life' }, 202)
  await call('admin/memberships/2', 'PATCH', { status: 'cancelled' })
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
  await call('rsvps', 'POST', { ...detail, attendees: 10 }, 202)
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
