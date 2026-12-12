import { describe, it, expect } from 'vitest';
import { suctionOffset } from '../cursor-suction-map';

describe('suctionOffset', () => {
  it('does nothing at or beyond the rim, so the lens has no edge', () => {
    expect(suctionOffset(1, 0)).toEqual({ dx: 0, dy: 0 });
    expect(suctionOffset(0.8, 0.8)).toEqual({ dx: 0, dy: 0 });
    expect(Math.hypot(suctionOffset(0.98, 0).dx, suctionOffset(0.98, 0).dy)).toBeLessThan(0.001);
  });

  it('samples from further out, which draws the page inwards', () => {
    for (const [x, y] of [[0.5, 0], [0, -0.4], [-0.3, 0.3]]) {
      const { dx, dy } = suctionOffset(x, y);
      expect(dx * x + dy * y).toBeGreaterThan(0);
    }
  });

  it('pulls harder the closer it is to the centre', () => {
    const at = (r: number) => Math.hypot(suctionOffset(r, 0).dx, suctionOffset(r, 0).dy);
    expect(at(0.2)).toBeGreaterThan(at(0.5));
    expect(at(0.5)).toBeGreaterThan(at(0.8));
  });

  it('stays inside what one colour channel can carry', () => {
    for (let r = 0.01; r < 1; r += 0.01) {
      const { dx, dy } = suctionOffset(r, 0);
      expect(Math.abs(dx)).toBeLessThanOrEqual(1);
      expect(Math.abs(dy)).toBeLessThanOrEqual(1);
    }
  });

  it('is defined at the exact centre', () => {
    expect(suctionOffset(0, 0)).toEqual({ dx: 0, dy: 0 });
  });
});
