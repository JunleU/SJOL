const paths = {
  sound: '<path d="M11 4 6 9H3v6h3l5 5z M15 8q4 4 0 8 M18 4.5q7.5 7.5 0 15"/>',
  mute: '<path d="M11 4 6 9H3v6h3l5 5z M16 9l6 6m0-6-6 6"/>',
  edit: '<path d="m4 16 12-12a3 3 0 0 1 4 4L8 20l-5 1z M14 6l4 4 M4 16l4 4"/>',
  gear: '<path d="m10 2-.7 2.5L7 5.8 4.5 5 2.4 8.5l1.9 2v3l-1.9 2L4.5 19l2.5-.8 2.3 1.3L10 22h4l.7-2.5 2.3-1.3 2.5.8 2.1-3.5-1.9-2v-3l1.9-2L19.5 5l-2.5.8-2.3-1.3L14 2z"/><circle cx="12" cy="12" r="3.5"/>',
  book: '<path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14 M5 9q2-.4 4 .5 M15 9.5q2-.9 4-.5 M5 13q2-.4 4 .5 M15 13.5q2-.9 4-.5"/>',
  trophy: '<path d="M6 3h12q0 13-6 13T6 3Z M6 5H2q0 7 6 7 M18 5h4q0 7-6 7 M12 16v5 M7 21h10"/>',
  add: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10M7 12h10"/>',
  join: '<path d="M11 4h9v16h-9 M3 12h12m-5-5 5 5-5 5"/>',
  play: '<path d="M6 4q0-2 2-1l13 8q1 1 0 2L8 21q-2 1-2-1Z" stroke="none" fill="currentColor"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  back: '<path d="m10 5-7 7 7 7M3 12h18"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 5V3H3v12h2"/>',
  history: '<path d="M3 4v6h6M3 10a9 9 0 1 1 1 7M12 7v5l4 2"/>',
  auto: '<rect x="3" y="7" width="18" height="14" rx="4"/><path d="M12 7V3m-2 0h4M8 12v2m8-2v2M10 17h4"/>',
  hint: '<path d="M9 17c0-4-4-4-4-9a7 7 0 1 1 14 0c0 5-4 5-4 9z M10 21h4"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  undo: '<path d="M9 4 3 10l6 6M3 10h11q7 0 7 6v3"/>',
  cards:
    '<rect x="10" y="5" width="11" height="16" rx="2"/><path d="m7 17-2 .4L2 4l11-2 M15.5 10l-2 3 2 3 2-3z"/>',
  more: '<path stroke-width="4" d="M5 12h.1m7 0h.1m7 0h.1"/>',
}
export const icon = (key) =>
  '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">' +
  paths[key] +
  '</svg>'
export const flourish =
  '<svg viewBox="0 0 82 14" fill="currentColor" aria-hidden="true"><path d="M0 7 49 6v2zM46 7l8-4 8 4-8 4zm4 0 4 2 4-2-4-2z" fill-rule="evenodd"/><path d="m63 7 5-5 5 5-5 5z M73 7l4-1 4 1-4 1z"/></svg>'
