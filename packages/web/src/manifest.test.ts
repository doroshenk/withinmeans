import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const publicDir = join(__dirname, '..', 'public');
const manifest = JSON.parse(readFileSync(join(publicDir, 'manifest.webmanifest'), 'utf8')) as {
  id: string;
  scope: string;
  display: string;
  theme_color: string;
  icons: { src: string; sizes: string; type: string; purpose?: string }[];
};

/** Width and height from a PNG's header. */
function pngSize(src: string): [number, number] {
  const bytes = readFileSync(join(publicDir, src));
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

describe('P6-07: the web app manifest (spec §8: home-screen icon, full-screen)', () => {
  it('opens full-screen from the home screen, in a fixed scope', () => {
    expect(manifest.display).toBe('standalone');
    expect(manifest.id).toBe('/');
    expect(manifest.scope).toBe('/');
  });

  it('uses the page’s theme colour', () => {
    const html = readFileSync(join(__dirname, '..', 'index.html'), 'utf8');

    expect(html).toContain(`<meta name="theme-color" content="${manifest.theme_color}"`);
  });

  it('has 192px and 512px icons for any use, and every file is the size it says', () => {
    const any = manifest.icons.filter(
      (icon) => icon.type === 'image/png' && icon.purpose === 'any',
    );

    expect(any.map((icon) => icon.sizes).sort()).toEqual(['192x192', '512x512']);
    for (const icon of any) {
      const [w, h] = pngSize(icon.src);
      expect(`${w}x${h}`, icon.src).toBe(icon.sizes);
    }
  });

  it('has its own maskable icon, never one file doing both jobs', () => {
    const maskable = manifest.icons.filter((icon) => icon.purpose === 'maskable');

    expect(maskable).toHaveLength(1);
    expect(pngSize(maskable[0]?.src ?? '')).toEqual([512, 512]);
    expect(manifest.icons.some((icon) => icon.purpose?.includes(' '))).toBe(false);
  });
});
