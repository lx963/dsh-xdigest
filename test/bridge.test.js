import test from 'node:test'
import assert from 'node:assert/strict'
import { SidebarBridge } from '../src/bridge.js'
import { scriptFor } from '../src/page.js'

const signal = () => new AbortController().signal

test('read is routed only to the granted Session and delivered once', async () => {
  const bridge = new SidebarBridge()
  const a = bridge.connect('a'), b = bridge.connect('b')
  const result = bridge.run('a', 'read', signal())
  assert.equal(bridge.poll('b', b), null)
  assert.throws(() => bridge.poll('a', b), /expired/)
  const command = bridge.poll('a', a)
  assert.equal(command.action, 'read')
  assert.equal(bridge.poll('a', a), null)
  bridge.complete('a', a, command.id, '{"posts":[]}', undefined)
  assert.equal(await result, '{"posts":[]}')
  assert.equal(bridge.pages.get('a').pending, undefined)
})

test('a second tab cannot silently replace a grant', () => {
  const bridge = new SidebarBridge()
  bridge.connect('a')
  assert.throws(() => bridge.connect('a'), /already/)
})

test('disconnect cancels pending work and invalidates the old capability', async () => {
  const bridge = new SidebarBridge()
  const token = bridge.connect('a')
  const result = bridge.run('a', 'read', signal())
  bridge.disconnect('a', token)
  await assert.rejects(result, /disconnected/)
  const next = bridge.connect('a')
  assert.notEqual(next, token)
  assert.throws(() => bridge.poll('a', token), /expired/)
})

test('cancellation removes undelivered work', async () => {
  const bridge = new SidebarBridge()
  const token = bridge.connect('a'), controller = new AbortController()
  const result = bridge.run('a', 'scroll_down', controller.signal)
  controller.abort()
  await assert.rejects(result, {name: 'AbortError'})
  assert.equal(bridge.poll('a', token), null)
})

test('late results do not settle a newer command', async () => {
  const bridge = new SidebarBridge(10)
  const token = bridge.connect('a')
  const first = bridge.run('a', 'read', signal())
  const old = bridge.poll('a', token)
  await assert.rejects(first, /timed out/)
  const second = bridge.run('a', 'read', signal())
  assert.equal(bridge.complete('a', token, old.id, 'old'), false)
  const current = bridge.poll('a', token)
  bridge.complete('a', token, current.id, 'new')
  assert.equal(await second, 'new')
})

test('concurrent tools fail visibly instead of overwriting a command', async () => {
  const bridge = new SidebarBridge()
  const token = bridge.connect('a')
  const first = bridge.run('a', 'read', signal())
  await assert.rejects(bridge.run('a', 'read', signal()), /in progress/)
  const command = bridge.poll('a', token)
  bridge.complete('a', token, command.id, 'done')
  assert.equal(await first, 'done')
})

test('provider unload rejects work and clears grants', async () => {
  const bridge = new SidebarBridge()
  bridge.connect('a')
  const result = bridge.run('a', 'read', signal())
  bridge.dispose()
  await assert.rejects(result, /unloaded/)
  assert.equal(bridge.pages.size, 0)
})

test('only the three fixed read-oriented guest scripts are accepted', () => {
  for (const action of ['read', 'scroll_down', 'scroll_up']) {
    assert.doesNotThrow(() => new Function(scriptFor(action)))
  }
  assert.throws(() => scriptFor('document.cookie'), /Unsupported/)
})
