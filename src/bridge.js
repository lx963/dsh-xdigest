import { randomUUID } from 'node:crypto'

/** One explicitly granted page per Session; commands are delivered at most once. */
export class SidebarBridge {
  pages = new Map()
  constructor(timeoutMs = 15000) { this.timeoutMs = timeoutMs }
  connect(sessionId) {
    if (this.pages.has(sessionId)) throw new Error('This Session already has a connected tab; disconnect it first.')
    const page = { token: randomUUID(), pending: undefined }
    this.pages.set(sessionId, page)
    return page.token
  }
  authorize(sessionId, token) {
    const page = this.pages.get(sessionId)
    if (!page || page.token !== token) throw new Error('Sidebar connection expired; reconnect the tab.')
    return page
  }
  disconnect(sessionId, token) {
    const page = this.authorize(sessionId, token)
    this.pages.delete(sessionId)
    page.pending?.reject(new Error('Sidebar disconnected.'))
  }
  poll(sessionId, token) {
    const pending = this.authorize(sessionId, token).pending
    if (!pending || pending.delivered) return null
    pending.delivered = true
    return { id: pending.id, action: pending.action, expires: pending.expires }
  }
  complete(sessionId, token, id, result, error) {
    const pending = this.authorize(sessionId, token).pending
    if (!pending || pending.id !== id) return false
    if (error) pending.reject(new Error(error))
    else pending.resolve(result)
    return true
  }
  async run(sessionId, action, signal) {
    signal.throwIfAborted()
    const page = this.pages.get(sessionId)
    if (!page) throw new Error('Open this Session in DSH Desktop, open a Browser tab, and click “连接 AI 阅读”.')
    if (page.pending) throw new Error('Another sidebar operation is in progress; retry after it finishes.')
    let timer, onAbort
    const id = randomUUID()
    try {
      return await new Promise((resolve, reject) => {
        page.pending = { id, action, expires: Date.now() + this.timeoutMs, delivered: false, resolve, reject }
        timer = setTimeout(() => reject(new Error('Sidebar timed out. The tab may be closed or Desktop disconnected.')), this.timeoutMs)
        onAbort = () => reject(signal.reason)
        signal.addEventListener('abort', onAbort, { once: true })
      })
    } finally {
      clearTimeout(timer)
      signal.removeEventListener('abort', onAbort)
      if (page.pending?.id === id) page.pending = undefined
    }
  }
  dispose() {
    for (const page of this.pages.values()) page.pending?.reject(new Error('Sidebar plugin unloaded.'))
    this.pages.clear()
  }
}
