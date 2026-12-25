/**
 * Central branding configuration for title, tagline, colors, fonts, and graffiti logo SVG.
 * Edit this file to rebrand the game consistently across favicons, intro, menus, and HUD.
 */
export const BRAND = {
  title: 'SINGLES',
  tagline: 'BLOCK B · BOYS WASHROOM · AFTER SCHOOL',
  shortDesc: '3D School Bathroom 1v1 Fighter',
  themeColor: '#111819',
  colors: {
    primary: '#ff6b1a', // hot spray-paint orange
    primaryDark: '#c93818',
    cream: '#fff4dc', // crisp outline / highlight cream
    ink: '#111819', // deep stencil ink
    teal: '#3ec6b8',
    amber: '#f5b951',
    crimson: '#e03c3c',
  },
  fonts: {
    display: "'Bungee', Impact, system-ui, sans-serif",
    condensed: "'Barlow Condensed', 'Inter', system-ui, sans-serif",
  },
} as const;

/**
 * Original graffiti-style capital "S" emblem SVG — bold hand-painted strokes,
 * slight dynamic tilt, two spray-paint drips, cream outline, and hot orange fill.
 * Readable down to 16x16.
 */
export function buildGraffitiLogoSvg(className = 'brand-s-logo'): string {
  return `<svg class="${className}" viewBox="0 0 128 128" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${BRAND.title} logo">
  <defs>
    <linearGradient id="singlesOrange" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ff9b30"/>
      <stop offset="55%" stop-color="${BRAND.colors.primary}"/>
      <stop offset="100%" stop-color="${BRAND.colors.primaryDark}"/>
    </linearGradient>
  </defs>
  <rect x="6" y="6" width="116" height="116" rx="22" fill="${BRAND.colors.ink}" stroke="${BRAND.colors.cream}" stroke-width="5"/>
  <g transform="rotate(-7 64 64)">
    <path d="M92 31 C80 20, 40 20, 32 40 C26 56, 48 61, 66 64 C84 67, 94 74, 88 90 C80 107, 42 106, 28 94"
      fill="none" stroke="${BRAND.colors.cream}" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M92 31 C80 20, 40 20, 32 40 C26 56, 48 61, 66 64 C84 67, 94 74, 88 90 C80 107, 42 106, 28 94"
      fill="none" stroke="url(#singlesOrange)" stroke-width="19" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M40 34 C46 28, 66 26, 78 31"
      fill="none" stroke="${BRAND.colors.cream}" stroke-width="4.5" stroke-linecap="round" opacity="0.88"/>
    <path d="M81 94 L81 111 A4.5 4.5 0 0 1 72 111 L72 95 Z" fill="${BRAND.colors.primary}"/>
    <path d="M36 96 L36 108 A3.5 3.5 0 0 1 29 108 L29 94 Z" fill="${BRAND.colors.primaryDark}"/>
  </g>
</svg>`;
}
