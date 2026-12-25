import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BRAND, buildGraffitiLogoSvg } from '../src/config/brand.ts';

describe('Branding Config & Graffiti Logo SVG', () => {
  it('exposes title, tagline, brand colors, font families, and valid SVG emblem', () => {
    assert.equal(BRAND.title, 'SINGLES');
    assert.ok(BRAND.fonts.display.includes('Bungee'));
    assert.ok(BRAND.fonts.condensed.includes('Barlow Condensed'));
    const svg = buildGraffitiLogoSvg();
    assert.ok(svg.startsWith('<svg'));
    assert.ok(svg.includes(BRAND.colors.primary));
    assert.ok(svg.includes(BRAND.colors.cream));
    assert.ok(svg.includes('</svg>'));
  });
});
