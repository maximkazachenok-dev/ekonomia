import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calendarMonth, expenseBreakdown } from '../js/lib/analytics.js';

test('calendar months cross years and keep leap days', () => {
  assert.equal(calendarMonth('2027-01-03', -1), '2026-12-01');
  assert.equal(expenseBreakdown([], '2028-02-01', '2028-03-01', {}, {}).days.length, 29);
});

test('expenses reconcile across days and groups and keep archived shop names', () => {
  const tx = (id, date, amount, fields) => ({ id, date, amount, type: 'expense', envelopeId: 'main', ...fields });
  const result = expenseBreakdown([
    tx('old', '2026-11-30', 999, {}),
    tx('shop', '2026-12-01', 371, { shopId: 'groceries' }),
    tx('rent', '2026-12-01', 14000, { envelopeId: 'home', subId: 'rent' }),
    tx('new-shop', '2026-12-10', 100, { shopId: 'new-groceries' }),
    tx('daily', '2026-12-18', 29, {}),
    tx('deposit', '2026-12-18', 1000, { type: 'deposit', envelopeId: 'stash' }),
    tx('withdrawal', '2026-12-21', 1000, { envelopeId: 'stash' }),
    tx('next', '2027-01-01', 800, {}),
  ], '2026-12-01', '2027-01-01', {
    main: { name: 'Расходы' },
    home: { name: 'Дом', subs: [{ id: 'rent', name: 'Аренда' }] },
    stash: { kind: 'savings' },
  }, { groceries: { archived: true, name: 'Продукты' }, 'new-groceries': { name: 'Продукты' } });

  assert.equal(result.spent, 14500);
  assert.deepEqual(result.groups.map((group) => group.label), ['Дом · Аренда', 'Продукты', 'Расходы']);
  assert.deepEqual(result.entries.map((entry) => entry.id), ['rent', 'shop', 'new-shop', 'daily']);
  assert.deepEqual(result.days[0], { date: '2026-12-01', count: 2, spent: 14371 });
  assert.equal(result.days.reduce((total, day) => total + day.spent, 0), result.spent);
  assert.equal(result.groups.reduce((total, group) => total + group.spent, 0), result.spent);
});
