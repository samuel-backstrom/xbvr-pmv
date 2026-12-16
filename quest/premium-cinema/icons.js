const shapes = {
  goggles: '<path d="M3 9a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v5a3 3 0 0 1-3 3h-2.7a2 2 0 0 1-1.6-.8l-.9-1.2a1 1 0 0 0-1.6 0l-.9 1.2a2 2 0 0 1-1.6.8H6a3 3 0 0 1-3-3V9Z"/><path d="M7 11h2m6 0h2"/>',
  grid: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/>',
  filters: '<path d="M4 7h8m4 0h4M4 12h3m4 0h9M4 17h10m4 0h2"/><path d="M12 5v4m-5 1v4m7 1v4"/>',
  sort: '<path d="M7 6v12m-3-3 3 3 3-3m7 3V6m-3 3 3-3 3 3"/>',
  file: '<path d="M6 3.5h8l4 4V20a.5.5 0 0 1-.5.5h-11A.5.5 0 0 1 6 20zM14 4v4h4"/><path d="m10.5 11 4 2.8-4 2.7z"/>',
  bookmark: '<path d="M6 5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v15l-6-4-6 4z"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
  play: '<path d="m8 5 11 7-11 7z" fill="currentColor" stroke-linejoin="round"/>',
  progress: '<path d="M4 12a8 8 0 1 0 2.7-6M4 4v5h5m2-1v5l3 2"/>',
  watched: '<path d="m5 12 4 4 10-10"/>',
  hidden: '<path d="M4 4l16 16M10 5.2c.7-.1 1.3-.2 2-.2 4.7 0 7.9 4.5 9 7-1 1.8-2 2.9-3.1 3.8M6.3 7C4.5 8.3 3.5 10 3 12c1.8 4 5.2 7 9 7 1.3 0 2.5-.3 3.6-.8"/>',
  up: '<path d="m6 14 6-6 6 6"/>',
  left: '<path d="m14 6-6 6 6 6"/>',
  right: '<path d="m10 6 6 6-6 6"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
  dot: '<circle cx="12" cy="12" r="5" fill="currentColor" stroke="none"/>'
};
export const icon = name => `<svg class="icon" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true">${shapes[name]}</svg>`;
