import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

test('published Client entry registers a lazy factory in the DSH module loader', () => {
  const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)))
  const source = readFileSync(new URL('../' + manifest.exports['./client'], import.meta.url), 'utf8')
  let registration
  runInNewContext(source, {window: {__ModuleLoader__: {load(value) {registration = value}}}})
  assert.equal(registration.id, manifest.name)
  const exported = registration.factory(() => {throw new Error('Client must be self-contained')})
  assert.equal(typeof exported.apply, 'function')
  assert.equal(exported.name, 'xdigest-sidebar-client')
})
