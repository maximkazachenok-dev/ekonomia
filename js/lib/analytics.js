import { addDays, daysBetween, makeISO } from './dates.js';
import { shopName } from './budget.js';

export function expenseBreakdown(txs, start, end, envById, shopById) {
  const days = Array.from({ length: daysBetween(start, end) }, (_, index) => ({
    date: addDays(start, index), spent: 0, count: 0,
  }));
  const groups = new Map();
  const entries = [];
  let spent = 0;
  for (const tx of txs) {
    const envelope = envById[tx.envelopeId];
    if (tx.type !== 'expense' || envelope?.kind === 'savings' || tx.date < start || tx.date >= end) continue;
    const sub = envelope?.subs?.find((item) => item.id === tx.subId);
    const label = tx.shopId ? shopName(shopById[tx.shopId]) : [envelope?.name || 'Без категории', sub?.name].filter(Boolean).join(' · ');
    const key = tx.shopId ? `shop:${label.trim().toLocaleLowerCase('ru')}` : `env:${tx.envelopeId || ''}:${tx.subId || ''}`;
    const group = groups.get(key) || { key, label, spent: 0, count: 0 };
    const day = days[daysBetween(start, tx.date)];
    group.spent += tx.amount;
    group.count++;
    groups.set(key, group);
    day.spent += tx.amount;
    day.count++;
    spent += tx.amount;
    entries.push({ ...tx, groupKey: key, label });
  }

  return {
    spent,
    days,
    groups: [...groups.values()].sort((a, b) => b.spent - a.spent || a.label.localeCompare(b.label, 'ru')),
    entries: entries.sort((a, b) => b.amount - a.amount || b.date.localeCompare(a.date)),
  };
}

// Граница отчёта включительна, конец периода исключён.
export function analyticsPeriod(date, startDay = 1, offset = 0) {
  const [year, month, day] = date.split('-').map(Number);
  return makeISO(year, month - 1 + offset - (day < startDay ? 1 : 0), startDay);
}

export function comparisonEnd(start, end, today, previous) {
  if (today >= end) return start;
  const aligned = addDays(previous, daysBetween(start, today) + 1);
  return aligned < start ? aligned : start;
}

export function compareExpenseGroups(current, previous) {
  const rows = new Map(previous.map((group) => [group.key, { ...group, previous: group.spent, spent: 0, count: 0 }]));
  for (const group of current) {
    rows.set(group.key, { ...group, previous: rows.get(group.key)?.previous || 0 });
  }
  return [...rows.values()].sort((a, b) => b.spent - a.spent || b.previous - a.previous);
}
