// Filament for the plate (level 0) and for the four contribution levels. Every
// palette gets brighter with intensity, because the build plate is dark in both themes.
export const PALETTES = {
  green: ['#59647a', '#14703f', '#27a844', '#7bdc4a', '#f2ff6b'],
  ocean: ['#59647a', '#1f5fa8', '#1f93d8', '#4fd3ea', '#e2fff3'],
  magma: ['#59647a', '#8a2f6b', '#d8453f', '#ff9a3c', '#fff0a0'],
  mono: ['#4b5160', '#737b8c', '#a2a9b8', '#d0d5de', '#ffffff'],
};

export const THEMES = {
  light: {
    body: '#39414f', bodyTop: '#2a303b', bodySide: '#20252e', edge: '#5b6679',
    frame: '#7b879b', frameTop: '#a3aebf', frameSide: '#5a6578',
    bed: '#262b35', bedEdge: '#14171d', bedLine: '#39414f', label: '#aab6c9',
    shadow: '#1f2328', shadowOpacity: 0.13, shelfText: '#ffffff',
  },
  dark: {
    body: '#c3cbd8', bodyTop: '#4a5364', bodySide: '#7d8798', edge: '#eef2f7',
    frame: '#aeb8c7', frameTop: '#e3e8ef', frameSide: '#7d8798',
    bed: '#262b35', bedEdge: '#101318', bedLine: '#39414f', label: '#aab6c9',
    shadow: '#000000', shadowOpacity: 0.45, shelfText: '#1d222b',
  },
};

/** Multiplies a hex color; factors above 1 blend toward white. */
export function shade(hex, factor) {
  const channels = hex.match(/[\da-f]{2}/gi).map((pair) => parseInt(pair, 16));
  return `#${channels.map((c) => Math.round(factor <= 1 ? c * factor : c + (255 - c) * (factor - 1)).toString(16).padStart(2, '0')).join('')}`;
}
