export async function unpack(api, name) {
  const { payload } = await api('dev-' + name, {})
  const bytes = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0))
  const decoded = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(decoded).text()
}
export function stage(root, api) {
  let active = true
  async function open() {
    root.textContent = 'Opening the private preview…'
    try {
      const preview = await unpack(api, 'staging')
      if (!active) return
      const frame = document.createElement('iframe')
      frame.setAttribute('sandbox', 'allow-scripts allow-forms allow-downloads')
      frame.title = 'Private simulator preview'
      frame.addEventListener(
        'load',
        () => {
          if (active) frame.contentWindow.postMessage({ preview }, '*')
        },
        { once: true },
      )
      frame.src = '/api/dev-frame'
      root.replaceChildren(frame)
    } catch {
      if (active) root.textContent = 'Preview unavailable. Refresh to retry.'
    }
  }
  open()
  return () => {
    active = false
    root.replaceChildren()
  }
}
