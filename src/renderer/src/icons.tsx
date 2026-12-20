// Line icons from the approved Apple calm / ColorOS fresh mocks (24 grid, round caps)
const P: Record<string, string> = {
  home: 'm3 10 9-7 9 7v10H3zM9 20v-6h6v6',
  rec: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  chart: 'M4 20h16M6 16v-5m6 5V5m6 11V8',
  history: 'M3 12a9 9 0 1 1 2.6 6.4M3 5v7h7m2-5v5l3 2',
  book: 'M7 3h12v17H7a3 3 0 0 1 0-6h12M4 17V6a3 3 0 0 1 3-3',
  zap: 'm13 2-8 12h6l-1 8 9-12h-6z',
  pen: 'm4 16-1 5 5-1L20 8a2.8 2.8 0 0 0-4-4ZM12 21h9',
  settings: 'M4 7h2m6 0h8M4 17h8m6 0h2M9 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM15 14a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 10v2a7 7 0 0 0 14 0v-2m-7 9v3',
  sparkle: 'M12 2c1 6 4 9 10 10-6 1-9 4-10 10-1-6-4-9-10-10 6-1 9-4 10-10Z',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
  flame: 'M12 22a7 7 0 0 0 7-7c0-4-3-6-4-10-1 3-2 4-3 4-1-2-1-4 0-7-5 3-7 8-7 13a7 7 0 0 0 7 7ZM12 22a3 3 0 0 0 3-3c0-1-1-3-3-5-2 2-3 4-3 5a3 3 0 0 0 3 3Z',
  text: 'M4 5h16M4 10h16M4 15h12M4 20h8',
  mail: 'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm-2 2 9 6 9-6',
  people: 'M9 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM3 20v-2a6 6 0 0 1 12 0v2m1-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 4v2',
  code: 'm8 7-5 5 5 5m8-10 5 5-5 5',
  folder: 'M3 6h7l2 2h9v11H3z',
  x: 'm6 6 12 12M18 6 6 18',
  check: 'm5 12 4 4L19 6',
  copy: 'M10 8h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zM16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2',
  trash: 'M4 7h16M9 7V4h6v3m3 0-1 14H7L6 7m4 4v6m4-6v6',
  search: 'M10 4.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM14 14l5 5',
  plus: 'M12 5v14m-7-7h14',
  minus: 'M5 12h14',
  shield: 'M12 22s7-3 7-10V5l-7-3-7 3v7c0 7 7 10 7 10Zm-3-10 2 2 4-4',
  refresh: 'M20 8a8 8 0 1 0 0 8m0-12v4h-4',
  arrow: 'M4 12h15m-5-5 5 5-5 5',
  pause: 'M9 5v14m6-14v14',
  play: 'm8 4 12 8-12 8z'
}

export function Icon({ name, size = 18, stroke = 1.7 }: { name: keyof typeof P | string; size?: number; stroke?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[name] ?? P.text} />
    </svg>
  )
}

// The green wave mark in both looks (Sir: never tint it blue). Plate colour comes from .logo in styles.css (light/dark).
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="Murmur">
      <rect width="64" height="64" rx="15" fill="#265947" />
      <path d="M12 32h8.5L26 18.5 36.2 46 42 31h10" fill="none" stroke="#fff" strokeWidth="5.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
