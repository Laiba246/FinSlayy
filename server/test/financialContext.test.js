import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeFinancialContext, formatFinancialContext } from '../src/services/financialContext.js';

test('financial context accepts only bounded, supported fields', () => {
  const context = sanitizeFinancialContext({ income: '50000', totalExpenses: 12000, expenses: [{ title: 'Food', amount: 12000, category: 'Food', date: '2026-12-01', userId: 'attacker' }], secret: 'ignore' });
  assert.equal(context.income, 50000);
  assert.equal(context.expenses[0].title, 'Food');
  assert.equal('userId' in context.expenses[0], false);
  assert.equal('secret' in context, false);
});
test('missing financial context is stated rather than invented', () => {
  assert.match(formatFinancialContext(null), /No verified financial records/);
});
