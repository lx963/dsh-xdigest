import { scriptFor } from './page.js'
export const name = 'xdigest-sidebar-client'
export const inject = []

export function apply(ctx) {
  // This MVP intentionally uses the existing guest DOM; fail visibly on unsupported releases.
  const entries = new Map()
  let stopped = false
  const api = async data => {
    const response = await fetch('/api/xdigest-sidebar', {
      method: 'POST', credentials: 'same-origin',
      headers: {'content-type': 'application/json', 'x-xdigest-bridge': '1'}, body: JSON.stringify(data),
      signal: AbortSignal.timeout(10000),
    })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error || `Bridge HTTP ${response.status}`)
    return result
  }
  const disconnect = async entry => {
    const token = entry.token
    entry.token = undefined
    entry.button.textContent = '连接 AI 阅读'
    if (token) await api({op: 'disconnect', sessionId: entry.sessionId, token})
  }
  const scan = () => {
    for (const [guest, entry] of entries) {
      if (!guest.isConnected) {
        entries.delete(guest)
        entry.button.remove()
        void disconnect(entry).catch(error => console.warn('XDigest disconnect:', error))
      }
    }
    for (const guest of document.querySelectorAll('webview[data-sidebar-browser-frame="webview"]')) {
      if (entries.has(guest)) continue
      const sessionId = guest.closest('[data-sidebar-right-session]')?.dataset.sidebarRightSession
      const body = guest.closest('[data-sidebar-right-tab]')
      if (!sessionId || !body) continue
      const button = document.createElement('button')
      button.textContent = '连接 AI 阅读'
      button.title = '允许本会话的 AI 读取和滚动此网页；读取内容会发送给模型。再次点击断开。'
      button.style.cssText = 'position:absolute;right:12px;bottom:12px;z-index:50;padding:6px 12px;cursor:pointer'
      const entry = {button, sessionId, token: undefined, busy: false}
      entries.set(guest, entry)
      body.append(button)
      button.onclick = async () => {
        button.disabled = true
        try {
          if (entry.token) await disconnect(entry)
          else {
            if (typeof guest.executeJavaScript !== 'function') throw new Error('当前 DSH 未暴露 webview 控制能力')
            entry.token = (await api({op: 'connect', sessionId})).token
            if (stopped || !guest.isConnected) { await disconnect(entry); return }
            button.textContent = 'AI 已连接 · 点击断开'
          }
        } catch (error) { button.textContent = '连接失败 · 重试'; button.title = error.message }
        finally { button.disabled = false }
      }
    }
  }
  const poll = async (guest, entry) => {
    if (!entry.token || entry.busy) return
    entry.busy = true
    const token = entry.token
    try {
      const {command} = await api({op: 'poll', sessionId: entry.sessionId, token})
      if (!command || stopped || token !== entry.token || !guest.isConnected || command.expires <= Date.now()) return
      let result, error
      try {
        if (!/^https?:/.test(guest.getURL())) throw new Error('请先在侧栏打开 HTTP(S) 网页')
        result = await guest.executeJavaScript(scriptFor(command.action))
        if (typeof result !== 'string' || result.length > 200000) throw new Error('Invalid or oversized page result')
      } catch (failure) { error = String(failure.message).slice(0, 2000) }
      await api({op: 'complete', sessionId: entry.sessionId, token, id: command.id, result, error})
    } catch (error) {
      entry.button.textContent = '连接异常 · 点击断开'
      entry.button.title = error.message
    } finally { entry.busy = false }
  }
  const timer = setInterval(() => {
    if (stopped) return
    scan()
    for (const [guest, entry] of entries) void poll(guest, entry)
  }, 700)
  ctx.effect(() => () => {
    stopped = true
    clearInterval(timer)
    for (const entry of entries.values()) {
      entry.button.remove()
      void disconnect(entry).catch(error => console.warn('XDigest unload:', error))
    }
    entries.clear()
  })
}
