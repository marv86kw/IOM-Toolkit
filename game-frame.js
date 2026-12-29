// The file can come from a different device. Derive geometry from its pixels,
// never navigator, EXIF, filenames or the size of the browser displaying it.
export function locateGame(data, width, height) {
  const count = new Uint16Array(width)
  const sampled = data.length / (4 * width)
  const step = Math.max(1, Math.floor(sampled / 240))
  let rows = 0
  for (let y = 0; y < sampled; y += step) {
    rows++
    for (let x = 0, i = 4 * y * width; x < width; x++, i += 4) {
      // The game uses a muted brown panel above and below the play area.
      if (
        data[i + 3] > 200 &&
        Math.abs(data[i] - 107) < 14 &&
        Math.abs(data[i + 1] - 82) < 12 &&
        Math.abs(data[i + 2] - 84) < 12
      )
        count[x]++
    }
  }
  const supported = (n) => n >= Math.max(4, rows * 0.057)
  let left = count.findIndex(supported),
    right = count.findLastIndex(supported) + 1
  if (left < 0 || right - left < 160) return null
  const span = right - left
  let coverage = 0
  for (let i = left; i < right; i++) if (supported(count[i])) coverage++
  if (coverage / span < 0.84) return null
  // In the 3:2 desktop game the mine stays open on the left. Look for the
  // two menu bands on the right before treating a wide image as two panes.
  if (Math.abs(span / height - 1.5) < 0.015) {
    const paneLeft = left + Math.round(span * 0.4514)
    const panelWidth = Math.floor(span * 0.35)
    const band = (top, bottom, from = paneLeft, to = right) => {
      let hits = 0,
        pixels = 0
      for (let y = Math.round(top * sampled); y < bottom * sampled; y++)
        for (let x = from; x < to; x += 4) {
          const i = (y * width + x) * 4
          if (
            Math.abs(data[i] - 107) < 14 &&
            Math.abs(data[i + 1] - 82) < 12 &&
            Math.abs(data[i + 2] - 84) < 12 &&
            data[i + 3] > 200
          )
            hits++
          pixels++
        }
      return hits > pixels * 0.49
    }
    if (
      panelWidth >= 160 &&
      band(0.1, 0.158) &&
      band(0.856, 0.914) &&
      !band(0.35, 0.65, left, paneLeft)
    )
      return {
        left: Math.round((paneLeft + right - panelWidth) / 2),
        top: 0,
        width: panelWidth,
        height,
        paneLeft,
      }
  }
  if (height / span < 1.24 || height / span > 3.6) return null
  if (left <= width * 0.012 && width - right <= width * 0.012) return null
  // Reject a second window or a coincidental color match outside the game.
  if (!supported(count[left + 1]) || !supported(count[right - 2])) return null
  return { left, top: 0, width: span, height }
}

function manualFrame(image, initial) {
  const { width: w, height: h } = image
  const editor = document.createElement('dialog')
  editor.className = 'frame-editor'
  editor.setAttribute('aria-label', 'Crop to the game')
  editor.innerHTML = `<div><strong>Crop to the game</strong><button type="button" aria-label="Cancel crop">×</button></div>
    <p>Keep the full game width, including the fragment counters. Move the edges to leave out the desktop or sidebars.</p>
    <canvas></canvas><div class="edges"></div>
    <div><output></output><button class="primary" type="button">Use crop</button></div>`
  const canvas = editor.querySelector('canvas')
  const scale = Math.min(1, 900 / w, 720 / h)
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
  const ctx = canvas.getContext('2d')
  const button = editor.querySelector('.primary')
  const defaults = initial || {
    left: Math.max(0, Math.round((w - h * 0.5) / 2)),
    top: 0,
    width: Math.min(w, Math.round(h * 0.5)),
    height: h,
  }
  const fields = ['Left', 'Right', 'Top', 'Bottom'].map((label, i) => {
    const wrap = document.createElement('label')
    wrap.textContent = label
    const input = document.createElement('input')
    input.type = 'range'
    input.min = '0'
    input.max = i < 2 ? w : h
    input.value = [defaults.left, defaults.left + defaults.width, 0, h][i]
    wrap.append(input)
    editor.querySelector('.edges').append(wrap)
    return input
  })
  let frame
  function draw() {
    const [left, right, top, bottom] = fields.map((el) => +el.value)
    const width = right - left,
      height = bottom - top
    frame = { left, top, width, height }
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    ctx.fillStyle = 'rgba(5,6,12,.75)'
    ctx.beginPath()
    ctx.rect(0, 0, canvas.width, canvas.height)
    ctx.rect(left * scale, top * scale, width * scale, height * scale)
    ctx.fill('evenodd')
    ctx.strokeStyle = '#ffc264'
    ctx.lineWidth = 3
    ctx.strokeRect(left * scale, top * scale, width * scale, height * scale)
    button.disabled = width < 160 || height / width < 0.34 || height / width > 3.65
    editor.querySelector('output').textContent = button.disabled
      ? 'Check the edges'
      : width + ' × ' + height + ' px'
  }
  fields.forEach((el) => (el.oninput = draw))
  draw()
  document.body.append(editor)
  return new Promise((resolve) => {
    editor.onclose = () => {
      editor.remove()
      resolve(editor.returnValue === 'apply' ? frame : null)
    }
    editor.querySelector('button').onclick = () => editor.close()
    button.onclick = () => editor.close('apply')
    editor.showModal()
  })
}

export async function readPixels(file, { adjust = false, info = () => {}, digsite = false } = {}) {
  if (!file || file.size > 12e6) throw Error('Choose an image under 12 MB.')
  const image = await createImageBitmap(file)
  const { width, height } = image
  try {
    if (width < 160 || height < 120 || width * height > 50000000)
      throw Error('Use a full Digsite or game screenshot.')
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    // Downsample vertically only. A single horizontal pixel can shift a digit.
    canvas.width = width
    canvas.height = Math.min(240, height)
    ctx.drawImage(image, 0, 0, width, canvas.height)
    const data = ctx.getImageData(0, 0, width, canvas.height).data
    // Evaluate the aspect ratio in original pixel coordinates.
    const match = locateGame(data, width, height)
    let frame = match || { left: 0, top: 0, width, height }
    let mode = match?.paneLeft != null ? 'Split screen' : match ? 'Game window' : 'Portrait'
    if (adjust || (!match && width > height * 0.84)) {
      frame = await manualFrame(image, match)
      if (!frame) throw Error('Crop cancelled.')
      if (match?.paneLeft != null && frame.left === match.left && frame.width === match.width)
        frame.paneLeft = match.paneLeft
      mode = 'Cropped'
    }
    info({ width, height, mode, frame })
    const h = Math.round((709 * frame.height) / frame.width)
    if (h < 240 || h > 2600) throw Error('Crop to the game window and keep both edges visible.')
    canvas.width = 709
    canvas.height = h
    ctx.drawImage(image, frame.left, frame.top, frame.width, frame.height, 0, 0, 709, h)
    const result = ctx.getImageData(0, 0, 709, h).data
    // These transient flags stay inside the local image readers.
    result.rescaled = frame.width !== 709
    result.narrow = frame.width < 690
    result.smallText = frame.width < 460
    if (digsite && result.narrow) {
      // Half a pixel can restore a thin stroke lost to interpolation.
      // Keep the second sample local and release the source bitmap below.
      ctx.drawImage(image, frame.left, frame.top, frame.width, frame.height, 0, 0.5, 709, h)
      result.alternate = ctx.getImageData(0, 0, 709, h).data
    }
    if (frame.paneLeft != null) {
      // The tab is anchored to the pane edge, while the cards are centered.
      // Keep the two coordinate systems separate even when they overlap.
      ctx.drawImage(image, frame.paneLeft, frame.top, frame.width, frame.height, 0, 0, 709, h)
      result.cardHeading = ctx.getImageData(0, 0, 709, h).data
    }
    return result
  } finally {
    image.close()
  }
}
