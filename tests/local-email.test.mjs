import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, statSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

test('local mail setup hides the key, restricts the file and preserves existing settings', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'tags-config-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const target = join(cwd, '.dev.vars')
  const run = (key) =>
    spawnSync('bash', [resolve('scripts/local-email.sh')], {
      cwd,
      input: key + '\n',
      encoding: 'utf8',
    })
  const key = 're_example_0123456789abcdef'
  assert.notEqual(run('incorrect').status, 0)
  assert.equal(existsSync(target), false)
  const result = run(key)
  assert.equal(result.status, 0, result.stderr)
  assert.equal((result.stdout + result.stderr).includes(key), false)
  assert.equal(statSync(target).mode & 0o777, 0o600)
  assert.equal(readFileSync(target, 'utf8'), 'RESEND_API_KEY=' + key + '\n')
  assert.notEqual(run(key + 'extra').status, 0)
  assert.equal(readFileSync(target, 'utf8'), 'RESEND_API_KEY=' + key + '\n')
})
