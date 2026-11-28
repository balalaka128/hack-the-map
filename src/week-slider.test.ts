import { expect, it } from 'vitest';
import { clampSlot, dayLabels, slotForKey, slotFromFraction } from './week-slider';
import { slotFor } from './week-time';

it('maps finger position to a half-hour slot and clamps the ends', () => {
  expect(slotFromFraction(0)).toBe(0);
  expect(slotFromFraction(1)).toBe(335);
  expect(slotFromFraction(-0.3)).toBe(0);
  expect(slotFromFraction(2)).toBe(335);
  expect(slotFromFraction(0.5)).toBe(168);
  expect(clampSlot(12.4)).toBe(12);
});

it('moves with the keyboard: half hour, hour, day, ends', () => {
  expect(slotForKey(10, 'ArrowRight')).toBe(11);
  expect(slotForKey(10, 'ArrowLeft')).toBe(9);
  expect(slotForKey(10, 'ArrowRight', true)).toBe(12);
  expect(slotForKey(10, 'PageUp')).toBe(58);
  expect(slotForKey(10, 'PageDown')).toBe(0);
  expect(slotForKey(200, 'Home')).toBe(0);
  expect(slotForKey(200, 'End')).toBe(335);
  expect(slotForKey(335, 'ArrowRight')).toBe(335);
  expect(slotForKey(5, 'a')).toBeNull();
});

it('week starts Monday: slot 48 is Tuesday 00:00, last slot is Sunday', () => {
  expect(slotFor(2, '00:00')).toBe(48);
  expect(slotFor(0, '23:30')).toBe(335);
});

it('labels seven distinct days Monday-first in every app language', () => {
  expect(dayLabels('en')[0]).toBe('Mon');
  expect(dayLabels('es')[0].toLowerCase()).toBe('lun');
  for (const lang of ['ca', 'es', 'en', 'fr', 'ar', 'ro', 'ur']) {
    const labels = dayLabels(lang);
    expect(labels).toHaveLength(7);
    expect(labels.every(Boolean)).toBe(true);
    expect(new Set(labels).size).toBe(7);
  }
});
