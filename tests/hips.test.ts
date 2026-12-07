import {describe, expect, it} from 'vitest';
import {hipsLocate, hipsOrderFor, hipsTilePixel, hipsTileUrl, interleave, loc2xyf} from '../src/hips';
import {hipsModelAlpha, starModelLimit} from '../src/starModel';

describe('HiPS tiles (F-062)', () => {
  it('puts the poles and the equator on the right HEALPix base faces', () => {
    expect(loc2xyf(1, 0.1, 1).face).toBeLessThan(4);
    expect(loc2xyf(-1, 0.1, 1).face).toBeGreaterThanOrEqual(8);
    const equator = loc2xyf(0, 0, 1);
    expect(equator.face).toBe(4);
    // Nested numbering at nside 1 is the face number itself.
    expect(hipsLocate(0, 0, 0).tile).toBe(4);
  });
  it('interleaves x on even and y on odd bits', () => {
    expect(interleave(1, 0)).toBe(1);
    expect(interleave(0, 1)).toBe(2);
    expect(interleave(3, 3)).toBe(15);
    expect(interleave(5, 0)).toBe(17);
  });
  it('locates known DSS tiles (verified against the images)', () => {
    // Betelgeuse at order 6 is in tile 23611; Vega in 14906 (checked against DSS2 colour tiles).
    expect(hipsLocate(88.7929 * Math.PI / 180, 7.4071 * Math.PI / 180, 6).tile).toBe(23611);
    expect(hipsLocate(279.2347 * Math.PI / 180, 38.7837 * Math.PI / 180, 6).tile).toBe(14906);
  });
  it('maps face y to image column and face x to image row', () => {
    expect(hipsTilePixel(10, 300)).toEqual({col: 300, row: 10});
  });
  it('builds HiPS URLs and picks finer orders when zoomed in', () => {
    expect(hipsTileUrl('https://example.org/DSS', 6, 23611)).toBe('https://example.org/DSS/Norder6/Dir20000/Npix23611.jpg');
    expect(hipsOrderFor(90 / 3 / 720)).toBe(3);
    expect(hipsOrderFor(90 / 60 / 720)).toBeGreaterThan(hipsOrderFor(90 / 10 / 720));
    expect(hipsOrderFor(1e-5)).toBe(9);
  });
  it('fades images in from 3× to 6× in a dark sky, later in moonlight, never below 3× (F-079 step 2b)', () => {
    const alpha = (zoom: number, adaptation = 0) => hipsModelAlpha(zoom, starModelLimit(zoom, adaptation));
    expect(alpha(2.9)).toBe(0);
    expect(alpha(3)).toBeCloseTo(0, 2);
    expect(alpha(4.5)).toBeGreaterThan(.3);
    expect(alpha(6)).toBeGreaterThan(.95);
    expect(alpha(60)).toBe(1);
    expect(alpha(4.5, 1)).toBeLessThan(alpha(4.5));
  });
});

describe('hipsLocateFast', () => {
  it('matches hipsLocate tile and pixel offset', async () => {
    const {hipsLocate, hipsLocateFast} = await import('../src/hips');
    const out = new Int32Array(1);
    for (let i = 0; i < 200; i++) {
      const ra = (i * 37.3 % 360) * Math.PI / 180, dec = ((i * 13.7 % 178) - 89) * Math.PI / 180;
      for (const order of [3, 6, 9]) {
        const slow = hipsLocate(ra, dec, order), tile = hipsLocateFast(ra, Math.sin(dec), order, out);
        expect(tile).toBe(slow.tile);
        expect(out[0]).toBe((slow.row * 512 + slow.col) * 4);
      }
    }
  });
});

describe('HiPS loader helpers (F-063)', () => {
  it('spreads tiles over the mirrors and finds all-sky preview pixels', async () => {
    const {DSS_MIRRORS, allskyOffset, mirrorUrl} = await import('../src/hipsTiles');
    expect(mirrorUrl(0, 6, 23611)).toBe(`${DSS_MIRRORS[0]}/Norder6/Dir20000/Npix23611.jpg`);
    expect(mirrorUrl(4, 6, 1)).toContain(DSS_MIRRORS[1]);
    // Tile 28 is in row 1, column 1 (27 per row); pixel (row 8, col 16) → (y 64 + 1, x 64 + 2).
    expect(allskyOffset(28, (8 * 512 + 16) * 4)).toBe((65 * 1728 + 66) * 4);
  });
});

describe('HiPS loading without visible loading (F-079 step 2A)', () => {
  const fakeImage = (url: string) => ({src: url}) as unknown as HTMLImageElement;
  const flush = () => new Promise(resolve => setTimeout(resolve, 0));
  it('asks for the parent first, then the finer tile only after the rest delay', async () => {
    const {HipsTiles, ancestorTile} = await import('../src/hipsTiles');
    const urls: string[] = [];
    const tiles = new HipsTiles(() => {}, async url => { urls.push(url); return fakeImage(url); }, 600);
    const wish = [{order: 6, tile: 23611}];
    tiles.want(wish, 1000);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain(`Norder3/Dir0/Npix${ancestorTile(6, 23611, 3)}.jpg`);
    await flush();
    // Base level loaded; order 4 is not asked for before the wish has lasted 600 ms.
    tiles.want(wish, 1300);
    expect(urls).toHaveLength(1);
    tiles.want(wish, 1650);
    expect(urls[1]).toContain(`Norder4/`);
    await flush();
    tiles.want(wish, 1700);
    expect(urls[2]).toContain(`Norder5/`);
    await flush();
    tiles.want(wish, 1710);
    expect(urls[3]).toContain(`Norder6/Dir20000/Npix23611.jpg`);
    tiles.dispose();
  });
  it('restarts the delay when the view moves on, so swept-past tiles are never fetched', async () => {
    const {HipsTiles} = await import('../src/hipsTiles');
    const urls: string[] = [];
    const tiles = new HipsTiles(() => {}, async url => { urls.push(url); return fakeImage(url); }, 600);
    tiles.want([{order: 6, tile: 100}], 0);
    await flush();
    tiles.want([{order: 6, tile: 5000}], 400);
    await flush();
    tiles.want([{order: 6, tile: 100}], 800);
    // Only the two base tiles: the order-6 areas were never wanted for 600 ms in a row.
    expect(urls.every(url => url.includes('Norder3/'))).toBe(true);
    tiles.dispose();
  });
  it('draws the nearest loaded ancestor while a tile is missing', async () => {
    const {HipsTiles, ancestorTile} = await import('../src/hipsTiles');
    const tiles = new HipsTiles(() => {}, async url => fakeImage(url), 0);
    const wish = [{order: 6, tile: 23611}];
    tiles.want(wish, 0); await flush();
    tiles.want(wish, 10); await flush();
    const drawn = tiles.drawable(wish);
    expect(drawn).toHaveLength(1);
    expect(drawn[0]).toMatchObject({order: 4, tile: ancestorTile(6, 23611, 4)});
    tiles.dispose();
  });
  it('remembers tiles that no mirror has and never asks for them or their children again', async () => {
    const {HipsTiles, DSS_MIRRORS} = await import('../src/hipsTiles');
    const urls: string[] = [];
    const tiles = new HipsTiles(() => {}, async url => { urls.push(url); return 'missing'; }, 0);
    const wish = [{order: 5, tile: 4000}];
    tiles.want(wish, 0);
    for (let i = 0; i < 5; i++) await flush();
    expect(urls).toHaveLength(DSS_MIRRORS.length);
    expect(new Set(urls.map(url => url.split('/Norder')[0])).size).toBe(DSS_MIRRORS.length);
    expect(tiles.stats.missing).toBe(1);
    tiles.want(wish, 100);
    tiles.want([{order: 6, tile: 4000 * 4 + 1}], 200);
    await flush();
    expect(urls).toHaveLength(DSS_MIRRORS.length);
    tiles.dispose();
  });
  it('tries the next mirror after an ordinary failure and waits before retrying', async () => {
    const {HipsTiles, DSS_MIRRORS} = await import('../src/hipsTiles');
    const urls: string[] = [];
    const tiles = new HipsTiles(() => {}, async url => { urls.push(url); throw new Error('429'); }, 0);
    tiles.want([{order: 3, tile: 10}], performance.now());
    for (let i = 0; i < 5; i++) await flush();
    expect(urls).toHaveLength(DSS_MIRRORS.length);
    expect(tiles.stats.missing).toBe(0);
    tiles.want([{order: 3, tile: 10}], performance.now());
    expect(urls).toHaveLength(DSS_MIRRORS.length);
    tiles.dispose();
  });
});
