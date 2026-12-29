// Route images to the same readers as files. Text pastes (including JSON) stay native.
const targets = new WeakMap()
export function imageTarget(element, title, consume) {
  element.dataset.imageTarget = ''
  targets.set(element, { title, consume })
}
function visible(root) {
  return Array.from(root.querySelectorAll('[data-image-target]')).filter(
    (el) => !el.disabled && el.getClientRects().length && targets.has(el),
  )
}
function images(files) {
  return Array.from(files || []).filter((f) => /^image\/(png|jpe?g|webp)$/i.test(f.type))
}
function choose(files, choices) {
  if (!choices.length) return
  const send = (el) => {
    if (el.isConnected && !el.disabled) targets.get(el).consume(files)
  }
  if (choices.length === 1) return send(choices[0])
  const box = dialog('Which screenshot is this?')
  for (const el of choices) {
    const button = document.createElement('button')
    button.textContent = targets.get(el).title
    button.onclick = () => {
      box.close()
      send(el)
    }
    box.append(button)
  }
  box.showModal()
}
function dialog(title) {
  const box = document.createElement('dialog')
  box.className = 'paste-box'
  box.setAttribute('aria-label', title)
  box.innerHTML = '<div><strong></strong><button aria-label="Close" type="button">×</button></div>'
  box.querySelector('strong').textContent = title
  box.querySelector('button').onclick = () => box.close()
  document.body.append(box)
  box.onclose = () => box.remove()
  return box
}
async function readClipboard(root) {
  try {
    const files = []
    for (const item of await navigator.clipboard.read()) {
      const type = item.types.find((t) => /^image\/(png|jpeg|webp)$/.test(t))
      if (type)
        files.push(new File([await item.getType(type)], 'screenshot.' + type.slice(6), { type }))
    }
    if (files.length) return choose(files, visible(root))
  } catch {
    // Safari, Firefox and permission-denied contexts can still use a real paste event.
  }
  const box = dialog('Paste screenshot')
  const pad = document.createElement('div')
  pad.contentEditable = 'true'
  pad.className = 'paste-pad'
  pad.textContent = 'Ctrl / ⌘ + V or press and hold to paste'
  pad.onpaste = (e) => {
    e.preventDefault()
    e.stopPropagation()
    const files = images(e.clipboardData?.files)
    if (!files.length) {
      pad.textContent = 'Copy a PNG, JPEG or WebP image and paste again.'
      return
    }
    box.close()
    choose(files, visible(root))
  }
  box.append(pad)
  box.showModal()
  pad.focus()
}
if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => {
    const button = e.target.closest('[data-paste-image]')
    if (button) readClipboard(button.closest('.panel') || document)
  })
  document.addEventListener('paste', (e) => {
    if (e.defaultPrevented) return
    const files = images(e.clipboardData?.files)
    if (!files.length) return
    const choices = visible(document.querySelector('dialog[open]') || document)
    if (!choices.length) return
    e.preventDefault()
    const focus = e.target.closest?.('[data-image-target]')
    choose(files, choices.includes(focus) ? [focus] : choices)
  })
}
