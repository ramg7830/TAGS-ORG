import { createHash, randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { writeFileSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

// Operator provisioning. Only this tool can create a new Super-Admin sign-in.
// Only a digest ever crosses the Wrangler command line.
const [target, action, input] = process.argv.slice(2)
const email = input?.toLowerCase()
if (
  !['--local', '--remote'].includes(target) ||
  !['create', 'rotate', 'disable'].includes(action) ||
  !email ||
  email.length > 254 ||
  !/^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)
) {
  throw Error('Usage: npm run admin -- --local|--remote create|rotate|disable email@example.org')
}
function sql(command) {
  const output = execFileSync(
    'node_modules/.bin/wrangler',
    ['d1', 'execute', 'DB', target, '--json', '--command', command],
    { encoding: 'utf8' },
  )
  return JSON.parse(output).at(-1).results
}
const where = `login_email='${email}'`
const protectedRole = `user_id IN (SELECT user_id FROM user_roles JOIN roles ON roles.id=role_id WHERE name='Super-Admin')`
const existing = sql(`SELECT user_id,${protectedRole} AS protected FROM user_accounts WHERE ${where}`)
if (action !== 'disable' && existing[0]?.protected)
  throw Error('Super-Admin passwords cannot be changed.')
if (action === 'create' && existing.length) throw Error('Account exists. Use rotate to replace the key.')
if (action !== 'create' && !existing.length) throw Error('Account does not exist.')
const admin = `user_id IN (SELECT user_id FROM user_roles JOIN roles ON role_id=roles.id WHERE name IN ('Admin','Super-Admin'))`
if (action === 'disable') {
  if (
    !sql(`UPDATE user_accounts SET disabled_at=unixepoch() WHERE ${where} AND ${admin} RETURNING user_id`)
      .length
  )
    throw Error('Admin account not found.')
  console.log('Admin disabled. Sessions revoked.')
} else {
  const key = randomBytes(32).toString('hex')
  const digest = 'key-v1:' + createHash('sha256').update(key).digest('hex')
  const dir = join(homedir(), '.config', 'tags-org')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const file = join(dir, `${target.slice(2)}-${email}-${Date.now()}.txt`)
  writeFileSync(file, key + '\n', { mode: 0o600, flag: 'wx' })
  const statement =
    action === 'create'
      ? `INSERT INTO users(first_name,last_name,email) VALUES ('TAGS','Administrator','${email}');
       INSERT INTO user_accounts(user_id,login_email,verified_at,password_hash)
         VALUES (last_insert_rowid(),'${email}',unixepoch(),'${digest}');
       INSERT INTO user_roles(user_id,role_id)
         SELECT user_id,roles.id FROM user_accounts,roles
         WHERE ${where} AND password_hash='${digest}' AND roles.name='${email === 'tags.stl@gmail.com' ? 'Super-Admin' : 'Admin'}';`
      : `UPDATE user_accounts SET password_hash='${digest}',disabled_at=NULL
       WHERE ${where} AND ${admin} AND NOT (${protectedRole});`
  sql(statement)
  if (
    !sql(`SELECT user_id FROM user_accounts WHERE ${where} AND ${admin} AND password_hash='${digest}'`).length
  )
    throw Error('Admin provisioning failed.')
  console.log('Store this key in your password manager, then delete the private file:', file)
}
