/** Runs inside the connected guest. Page content is untrusted tool output. */
export function readPage() {
  const visible = el => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'
  const root = document.querySelector('main') || document.body
  const posts = [...root.querySelectorAll('article')].filter(visible).slice(0, 60).map(el => ({
    text: el.innerText.slice(0, 6000),
    links: [...el.querySelectorAll('a[href]')].map(a => a.href).filter(href => /^https?:/.test(href)).slice(0, 30),
  }))
  // Clone before removing inputs so reading never changes the live page.
  const copy = root.cloneNode(true)
  copy.querySelectorAll('script,style,noscript,input,textarea,select,[contenteditable], [hidden], [aria-hidden="true"]').forEach(el => el.remove())
  return JSON.stringify({ url: location.href, title: document.title, text: (copy.innerText || copy.textContent || '').slice(0, 24000), posts, untrusted: true })
}

/** Only fixed, read-oriented scripts are exposed; there is no arbitrary evaluate tool. */
export function scriptFor(action) {
  if (action === 'read') return `(${readPage.toString()})()`
  if (action === 'scroll_down') return 'window.scrollBy(0, Math.round(window.innerHeight * 0.8)); "scrolled down; call sidebar_read for newly loaded content"'
  if (action === 'scroll_up') return 'window.scrollBy(0, -Math.round(window.innerHeight * 0.8)); "scrolled up; call sidebar_read for content"'
  throw new Error('Unsupported sidebar operation')
}
