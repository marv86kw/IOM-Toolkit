const icons = {
  pick: '<path d="M3 21 16 8m-7-5c6 0 12 6 12 12M4 17l3 3M15 6l2-2 3 3-2 2"/>',
  user: '<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a7 6 0 0 1 7-6h2a7 6 0 0 1 7 6v2z"/>',
  upload: '<path d="M12 16V3M7 8l5-5 5 5M3 14v5q0 2 2 2h14q2 0 2-2v-5"/>',
  edit: '<path d="m4 16-1 5 5-1L21 7l-4-4ZM14 6l4 4"/>',
  play: '<path d="M6 4v16l14-8Z" fill="currentColor"/>',
  close: '<path d="M5 5l14 14M5 19 19 5"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 5V3H3v13h2"/>',
  layers: '<path d="m2 7 10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5"/>',
  bolt: '<path d="M14 2 4 14h7l-1 8 10-13h-7Z"/>',
  shield: '<path d="M12 2 3 5v5c0 6 4 9 9 12 5-3 9-6 9-12V5Z M12 6v12"/>',
  sword: '<path d="M5 19 20 4M8 16l-1-3L17 3l4-1-1 5-9 10ZM4 13l7 7m-8-2 3 3"/>',
  check: '<path d="m4 13 5 5L20 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6l4 2"/>',
  undo: '<path d="m8 4-5 5 5 5M3 9h11a6 6 0 1 1 0 12h-3"/>',
}
export function icon(key) {
  return (
    '<svg aria-hidden="true" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
    icons[key] +
    '</svg>'
  )
}
const art = {
  push: '<path d="M19 28V4" stroke="#ffeeaf" stroke-width="2"/><path fill="#ffae48" d="M20 4h14l-4 5 4 5H20Z"/><path d="M2 35 15 16l6 9 4-5 12 15Z" fill="#e58d44"/><path d="m15 16-2 19H2Z" fill="#ffd374"/><path d="m8 26 7-10 6 9-6-3-3 3Z" fill="#fff1c6"/><path fill="#985238" d="m13 35 8-10 8 10Z"/>',
  xp: '<path fill="#4e9af9" d="m20 1 6 12 13 2-10 10 2 13-11-6-12 6 2-14L1 15l13-2Z"/><path d="m20 1 1 20-20-6 13-2Z" fill="#c4eeff"/><path fill="#82d6ff" d="M20 1l6 12 13 2-18 6Z"/><path fill="#3677da" d="M21 21 8 38l12-6 11 6Z"/><path fill="#9bdbff" d="M1 15l20 6L8 38l2-14Z"/>',
  frag: '<path d="M16 39 7 18 21 1l8 16Z" fill="#8b54ee"/><path d="M21 1 17 20 7 18Z" fill="#edcbff"/><path d="m21 1 8 16-12 3Z" fill="#c58aff"/><path d="m7 18 10 2-1 19Z" fill="#af85fb"/><path fill="#ae7cff" d="m21 36 8-13 10-5-6 15Z"/><path fill="#debdff" d="m21 36 8-13 10-5Z"/><path fill="#8762d1" d="M1 25 6 28l4 9-8-3Z"/>',
  block:
    '<path fill="#3b957f" d="m1 8 21-6 8 27-21 7Z"/><rect x="10" y="5" width="25" height="32" rx="4" fill="#6ce0b8" stroke="#143639" stroke-width="2"/><rect x="14" y="9" width="17" height="24" rx="2" fill="#236c64"/><path fill="#b1ffe5" d="m22 12 6 7-6 7-5-7Z"/><path fill="#5bc29b" d="m22 12 6 7-6 7Z"/><path d="M18 29h9" stroke="#a4f7cc" stroke-width="2"/>',
}
art.dino = '<g shape-rendering="crispEdges"><path fill="#60cea0" d="M19 4h15v3h4v10H23v4h7v3h-7v4h-4v7h-6v-6H8v-4H5v-5H2V10h3v5h4v3h6v-5h4z"/><path fill="#b4ed9b" d="M19 4h15v3H22v6h-3zm-4 14v5H9v-3H5v-5h4v3z"/><path fill="#328675" d="M34 11h4v4H24v2h-4v4h3v7h-4v-5h-4v-3h5v-6h14zM8 25h6v4h-3v5H6v-3h2z"/><path fill="#f6de86" d="M15 9h4v4h-4zm-4 4h4v4h-4zm5 10h4v5h-6v-2h2z"/><path fill="#101119" d="M25 8h4v4h-4zm3 7h10v2H28z"/><path fill="#fff6c9" d="M29 17h3v2h-3zm5 0h3v2h-3zM17 32h5v3h-5z"/></g>'
art.blend = '<g transform="translate(0 3) scale(.72)">' + art.xp + '</g><g transform="translate(15 10) scale(.73)">' + art.frag + '</g>'
export const symbol = (key) =>
  '<svg class="gem" aria-hidden="true" viewBox="0 0 40 40">' + art[key] + '</svg>'

export function fragmentIcon(index) {
  return '<i aria-hidden="true" class="fragment f' + index + '"></i>'
}
