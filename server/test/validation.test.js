import test from 'node:test';
import assert from 'node:assert/strict';
import { amount, cleanString, isoDate, monthKey } from '../src/middleware/validate.js';

test('amount accepts positive and optional zero values', () => {
  assert.equal(amount('125.50'), 125.5);
  assert.equal(amount(0, 'budget', true), 0);
  assert.throws(() => amount(0), /positive amount/);
  assert.throws(() => amount(-1, 'budget', true), /non-negative amount/);
});
test('string validation trims and enforces limits', () => {
  assert.equal(cleanString('  groceries  ', 'Title'), 'groceries');
  assert.throws(() => cleanString('', 'Title'), /required/);
  assert.throws(() => cleanString('abcdef', 'Title', 3), /too long/);
});
test('date and month validators reject malformed values', () => {
  assert.equal(isoDate('2026-12-20', 'Date'), '2026-12-20');
  assert.throws(() => isoDate('20-12-2026', 'Date'));
  assert.throws(() => isoDate('2026-02-31', 'Date'));
  assert.equal(isoDate('2024-02-29', 'Date'), '2024-02-29');
  assert.equal(monthKey('2026-12'), '2026-12');
  assert.throws(() => monthKey('2026-13'));
});
