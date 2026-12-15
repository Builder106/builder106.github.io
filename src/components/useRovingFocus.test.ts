import { describe, expect, it } from 'vitest';
import { rovingTarget } from './useRovingFocus';

describe('rovingTarget', () => {
  it('moves forward with right and down, wrapping at the end', () => {
    expect(rovingTarget('ArrowRight', 0, 4)).toBe(1);
    expect(rovingTarget('ArrowDown', 2, 4)).toBe(3);
    expect(rovingTarget('ArrowRight', 3, 4)).toBe(0);
  });

  it('moves back with left and up, wrapping at the start', () => {
    expect(rovingTarget('ArrowLeft', 2, 4)).toBe(1);
    expect(rovingTarget('ArrowUp', 1, 4)).toBe(0);
    expect(rovingTarget('ArrowLeft', 0, 4)).toBe(3);
  });

  it('jumps to the ends with Home and End', () => {
    expect(rovingTarget('Home', 3, 4)).toBe(0);
    expect(rovingTarget('End', 0, 4)).toBe(3);
  });

  it('ignores other keys and empty groups', () => {
    expect(rovingTarget('Enter', 1, 4)).toBeNull();
    expect(rovingTarget('Tab', 1, 4)).toBeNull();
    expect(rovingTarget('ArrowRight', 0, 0)).toBeNull();
  });
});
