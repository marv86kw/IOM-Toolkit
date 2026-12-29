const page = document.body
const $ = (selector) => document.querySelector(selector)
const version = () => $('article')?.dataset.version
if (page.hasAttribute('data-legacy')) {
  const target = [...document.querySelectorAll('[data-note]')].find(
    (a) => a.dataset.note === location.hash.slice(1),
  )
  location.replace(target?.href || '/patches/')
} else {
  const popup = $('dialog')
  const offline = page.hasAttribute('data-preview')
  const update = () => {
    if (offline) {
      const chosen =
        document.getElementById('offline-' + location.hash.slice(1)) ||
        document.getElementById('offline-' + page.dataset.latest)
      $('#reading').replaceChildren(chosen.content.cloneNode(true))
      document.querySelectorAll('.versions a').forEach((a) => {
        if (a.dataset.note === version()) a.setAttribute('aria-current', 'page')
        else a.removeAttribute('aria-current')
      })
      $('.mobile').open = false
      document.title = $('h1').textContent + ' · IOM Tools preview'
      window.scrollTo(0, 0)
    }
    const button = $('[data-copy]')
    button.hidden = false
    if (offline) button.textContent = 'Preview link'
    else if (version() === page.dataset.latest) {
      try {
        localStorage.setItem('iom-tools:patch-read', version())
      } catch {}
    }
  }
  update()
  if (offline) window.addEventListener('hashchange', update)
  let timer
  function say(text) {
    $('#status').textContent = text
    clearTimeout(timer)
    timer = setTimeout(() => ($('#status').textContent = ''), 3800)
  }
  document.addEventListener('click', async (event) => {
    const photo = event.target.closest('.enlarge')
    if (photo && popup.showModal && !event.ctrlKey && !event.metaKey) {
      event.preventDefault()
      const img = photo.querySelector('img')
      popup.querySelector('img').src = img.src
      popup.querySelector('img').alt = img.alt
      popup.querySelector('p').textContent = img.alt.replace(' | ', ' · ')
      popup.showModal()
    }
    const copy = event.target.closest('[data-copy]')
    if (copy) {
      if (offline) return say('Proposed URL · ' + copy.dataset.copy)
      try {
        await navigator.clipboard.writeText(copy.dataset.copy)
        say('Link copied for ' + version())
      } catch {
        window.prompt('Copy this patch link', copy.dataset.copy)
      }
    }
  })
  popup.addEventListener('click', (event) => {
    if (event.target === popup) popup.close()
  })
}
