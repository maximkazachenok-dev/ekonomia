// Запуск: jsc -m tests/budget.test.js  (или открыть tests/index.html в браузере)
import {
  getPeriod, previousPeriod, dailyAllowance, envelopeProgress, periodSummary, sumExpenses,
  mainDailyEnvelope, mandatoryEnvelopes, planPeriod, newPlan, withIncome, allocate, allocationsFromPrevious, applyEnvelopeToPlan, envelopeLimit,
  itemsTotal, shopsForPeriod, shopTotals, itemSuggestions, lastPrice, shopName, priceChange, priceList,
  periodsSince, periodStats, statsTotals, monogram, allocateSubs, subSpent, activeSubs,
} from '../js/lib/budget.js';
import { parseAmount, formatAmount, toInputString } from '../js/lib/money.js';
import { pluralDays, addDays, daysBetween } from '../js/lib/dates.js';

const out = typeof print === 'function' ? print : (...a) => console.log(...a);
let passed = 0;
let failed = 0;

function eq(actual, expected, name) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) passed++;
  else {
    failed++;
    out(`✗ ${name}\n    ожидали: ${e}\n    получили: ${a}`);
  }
}

const tx = (date, amount, envelopeId = 'shop', type = 'expense') => ({ date, amount, envelopeId, type });

// ── Периоды ──
eq(getPeriod('2026-10-14', 10), { start: '2026-10-10', end: '2026-11-10', days: 31 }, 'период: середина месяца');
eq(getPeriod('2026-10-10', 10), { start: '2026-10-10', end: '2026-11-10', days: 31 }, 'период: день зарплаты — начало нового');
eq(getPeriod('2026-10-09', 10), { start: '2026-09-10', end: '2026-10-10', days: 30 }, 'период: накануне зарплаты');
eq(getPeriod('2027-01-05', 10), { start: '2026-12-10', end: '2027-01-10', days: 31 }, 'период: через Новый год');
eq(getPeriod('2026-12-20', 10), { start: '2026-12-10', end: '2027-01-10', days: 31 }, 'период: декабрь → январь');
eq(getPeriod('2027-02-28', 31), { start: '2027-02-28', end: '2027-03-31', days: 31 }, 'payday=31: в феврале последний день');
eq(getPeriod('2027-02-15', 31), { start: '2027-01-31', end: '2027-02-28', days: 28 }, 'payday=31: январь → февраль');
eq(getPeriod('2026-11-30', 31), { start: '2026-11-30', end: '2026-12-31', days: 31 }, 'payday=31: 30-дневный месяц');
eq(getPeriod('2028-02-29', 30), { start: '2028-02-29', end: '2028-03-30', days: 30 }, 'payday=30: високосный февраль');
eq(getPeriod('2028-02-20', 30), { start: '2028-01-30', end: '2028-02-29', days: 30 }, 'payday=30: до конца февраля');
eq(getPeriod('2026-10-01', 1), { start: '2026-10-01', end: '2026-11-01', days: 31 }, 'payday=1');
eq(previousPeriod(getPeriod('2026-10-14', 10), 10), { start: '2026-09-10', end: '2026-10-10', days: 30 }, 'предыдущий период');

// Переход на отдельные списки расходов с 10 декабря.
const shopRecords = [
  { id: 'old' }, { id: 'used' }, { id: 'hidden', archived: true },
  { id: 'dec', name: 'Кофе', periodStart: '2026-12-10' },
  { id: 'jan', name: 'Кофе', periodStart: '2027-01-10' },
];
const rolloverPurchases = [
  { ...tx('2026-12-09', 1), shopId: 'old' },
  { ...tx('2026-12-10', 1, 'main', 'deposit'), shopId: 'old' },
  { ...tx('2026-12-10', 2), shopId: 'used' },
  { ...tx('2027-01-09', 3), shopId: 'hidden' },
];
const listOn = (date, records = shopRecords) => shopsForPeriod(records, rolloverPurchases, getPeriod(date, 10));
const activeIds = (list) => list.filter((s) => !s.archived).map((s) => s.id);
eq(activeIds(listOn('2026-12-10')), ['used', 'dec'], '10 декабря: старая покупка и пополнение не сохраняют раздел');
eq(activeIds(listOn('2027-01-09')), ['used', 'dec'], '9 января: декабрьские разделы ещё видны');
eq(activeIds(listOn('2027-01-10', shopRecords.slice(0, -1))), [], '10 января: список пуст до создания первого раздела');
eq(activeIds(listOn('2027-01-10')), ['jan'], 'новый одноимённый раздел активен без покупок');
eq(listOn('2027-01-10').map((s) => s.id), shopRecords.map((s) => s.id), 'архив сохраняет исходные id для истории');
eq(activeIds(listOn('2027-03-10')), [], 'пропущенные месяцы не переносят разделы');
eq(shopRecords[1], { id: 'used' }, 'просмотр архива не меняет документы');

// ── Дневной лимит ──
const period = getPeriod('2026-10-10', 10); // 31 день
const limit = 100000; // 1000 р.

let r = dailyAllowance({ limit, txs: [], envelopeId: 'shop', today: '2026-10-10', period });
eq(r.daysLeft, 31, 'дней осталось в первый день');
eq(r.todayLimit, Math.floor(100000 / 31), 'лимит в первый день = 1000/31');
eq(r.status, 'ok', 'статус ok без трат');

// Покупка сегодня не меняет «лимит на сегодня», только «осталось сегодня»
r = dailyAllowance({ limit, txs: [tx('2026-10-10', 2000)], envelopeId: 'shop', today: '2026-10-10', period });
eq(r.todayLimit, 3225, 'лимит на сегодня не сдвигается после покупки');
eq(r.leftToday, 1225, 'осталось сегодня = лимит − покупка');
eq(r.status, 'ok', 'осталось 38% — ok');
eq(r.tomorrow, Math.floor((100000 - 2000) / 30), 'прогноз на завтра');

// Сэкономили вчера → сегодня можно больше
r = dailyAllowance({ limit, txs: [tx('2026-10-10', 1000)], envelopeId: 'shop', today: '2026-10-11', period });
eq(r.todayLimit, Math.floor(99000 / 30), 'экономия вчера увеличила лимит сегодня');
eq(r.todayLimit > Math.floor(100000 / 31), true, 'лимит вырос');

// Перерасход вчера → сегодня меньше
r = dailyAllowance({ limit, txs: [tx('2026-10-10', 10000)], envelopeId: 'shop', today: '2026-10-11', period });
eq(r.todayLimit, 3000, 'перерасход вчера уменьшил лимит');

// Перерасход сегодня
r = dailyAllowance({ limit, txs: [tx('2026-10-14', 5000)], envelopeId: 'shop', today: '2026-10-14', period });
eq(r.status, 'over', 'перерасход за день → over');
eq(r.leftToday < 0, true, 'осталось сегодня отрицательное');

// Почти исчерпан
r = dailyAllowance({ limit, txs: [tx('2026-10-10', 2500)], envelopeId: 'shop', today: '2026-10-10', period });
eq(r.status, 'warn', 'осталось меньше 30% → warn');

// Последний день периода
r = dailyAllowance({ limit, txs: [tx('2026-10-15', 90000)], envelopeId: 'shop', today: '2026-11-09', period });
eq(r.daysLeft, 1, 'последний день: 1 день');
eq(r.todayLimit, 10000, 'последний день: весь остаток');
eq(r.tomorrow, null, 'последний день: прогноза нет');

// Весь бюджет исчерпан
r = dailyAllowance({ limit, txs: [tx('2026-10-12', 120000)], envelopeId: 'shop', today: '2026-10-20', period });
eq(r.status, 'over', 'бюджет исчерпан → over');
eq(r.remainingTotal, -20000, 'остаток отрицательный');

// Траты других конвертов, пополнения и прошлых периодов не учитываются
r = dailyAllowance({
  limit,
  txs: [tx('2026-10-11', 5000, 'fuel'), tx('2026-10-11', 5000, 'shop', 'deposit'), tx('2026-10-05', 5000)],
  envelopeId: 'shop', today: '2026-10-12', period,
});
eq(r.spentTotal, 0, 'чужие траты не учитываются');

// ── Конверты на период ──
let p = envelopeProgress({ limit: 20000, txs: [tx('2026-10-12', 5000, 'beauty')], envelopeId: 'beauty', period });
eq(p, { spent: 5000, left: 15000, percent: 25, status: 'ok' }, 'конверт: 25%');
p = envelopeProgress({ limit: 20000, txs: [tx('2026-10-12', 18000, 'beauty')], envelopeId: 'beauty', period });
eq(p.status, 'warn', 'конверт: почти исчерпан');
p = envelopeProgress({ limit: 20000, txs: [tx('2026-10-12', 25000, 'beauty')], envelopeId: 'beauty', period });
eq([p.status, p.percent, p.left], ['over', 100, -5000], 'конверт: перерасход');
p = envelopeProgress({ limit: 0, txs: [], envelopeId: 'beauty', period });
eq(p.percent, 0, 'конверт без лимита и трат');

// ── Итоги периода ──
const envs = [
  { id: 'shop', kind: 'daily', limit: 100000 },
  { id: 'fuel', kind: 'period', limit: 30000 },
  { id: 'save', kind: 'savings', limit: 0 },
];
const s = periodSummary({ envelopes: envs, txs: [tx('2026-10-11', 80000), tx('2026-10-11', 35000, 'fuel')], period });
eq([s.totalLimit, s.totalSpent, s.totalSaved], [130000, 115000, 20000], 'итоги: экономия без учёта перерасхода');
eq(s.rows.length, 2, 'итоги: копилки не входят');

eq(sumExpenses([tx('2026-10-10', 1), tx('2026-11-10', 1)], 'shop', period.start, period.end), 1, 'end не входит в период');

// ── Деньги ──
eq(parseAmount('12,5'), 1250, 'парсинг 12,5');
eq(parseAmount('12.05'), 1205, 'парсинг 12.05');
eq(parseAmount('1 200'), 120000, 'парсинг с пробелом');
eq(parseAmount('0,99'), 99, 'парсинг 0,99');
eq(Number.isNaN(parseAmount('12,345')), true, 'три знака после запятой — ошибка');
eq(Number.isNaN(parseAmount('abc')), true, 'буквы — ошибка');
eq(formatAmount(123450), '1 234,50', 'формат с копейками');
eq(formatAmount(100000), '1 000', 'формат без копеек');
eq(formatAmount(-500), '−5', 'формат отрицательный');
eq(toInputString(125050), '1250,5', 'в поле ввода');
eq(toInputString(125005), '1250,05', 'в поле ввода с 05');

// ── Даты ──
eq([pluralDays(1), pluralDays(3), pluralDays(5), pluralDays(11), pluralDays(21), pluralDays(22)],
  ['1 день', '3 дня', '5 дней', '11 дней', '21 день', '22 дня'], 'склонение дней');
eq(addDays('2026-03-28', 2), '2026-03-30', 'переход на летнее время не ломает дни');
eq(daysBetween('2026-10-25', '2026-10-26'), 1, 'переход на зимнее время');

// ── Доход и распределение по категориям ──
const envs2 = [
  { id: 'shop', kind: 'daily', limit: 100000, name: 'Покупки' },
  { id: 'save', kind: 'savings', goal: 1000000 },
  { id: 'car', kind: 'period', limit: 40000 },
  { id: 'beauty', kind: 'period', limit: 30000 },
  { id: 'flat', kind: 'period', limit: 20000 },
  { id: 'old', kind: 'period', limit: 99900, archived: true },
];
eq(mainDailyEnvelope(envs2).id, 'shop', 'главный дневной конверт');
eq(mandatoryEnvelopes(envs2).map((e) => e.id), ['save', 'car', 'beauty', 'flat'], 'категории: без главного и скрытых');

// Шаг 1: внесли доход 5000 — свободен весь доход, ≈ 161,29 в день на 31 день
let plan = newPlan({ income: 500000, envelopes: envs2 });
eq(plan, { income: 500000, mandatory: {}, free: 500000, mainEnvelopeId: 'shop' }, 'после ввода дохода всё свободно');
eq(planPeriod({ income: plan.income, mandatory: plan.mandatory, days: 31 }).perDay, 16129, 'весь доход по дням: 5000 / 31');
eq(envelopeLimit(envs2[0], plan), 500000, 'дневной конверт получает весь доход');
eq(envelopeLimit(envs2[3], plan), 0, 'нераспределённая категория — 0, а не старая сумма');

// Шаг 2: распределяем по одной категории — свободных денег и дневной лимит становится меньше
plan = allocate(plan, 'save', 300000);
eq(plan.free, 200000, 'накопление 3000 → свободно 2000');
plan = allocate(plan, 'car', 40000);
plan = allocate(plan, 'beauty', 30000);
plan = allocate(plan, 'flat', 20000);
eq([plan.free, envelopeLimit(envs2[0], plan), envelopeLimit(envs2[3], plan)], [110000, 110000, 30000], 'после распределения: свободно 1100, бьюти 300');
eq(planPeriod({ income: plan.income, mandatory: plan.mandatory, days: 31 }), { mandatoryTotal: 390000, free: 110000, perDay: 3548 }, '≈ 35,48 в день после распределения');
eq(dailyAllowance({ limit: envelopeLimit(envs2[0], plan), txs: [], envelopeId: 'shop', today: '2026-10-10', period }).todayLimit, 3548, 'дневной лимит уменьшился');

// Правка и отмена распределения
eq(allocate(plan, 'beauty', 50000).free, 90000, 'бьюти увеличили до 500 — свободных меньше');
eq(allocate(plan, 'beauty', 0).free, 140000, 'бьюти убрали — деньги вернулись в свободные');
eq('beauty' in allocate(plan, 'beauty', 0).mandatory, false, 'убранная категория исчезает из распределения');
eq(withIncome(plan, 600000).free, 210000, 'доход исправили — распределение сохранилось');
eq(planPeriod({ income: 300000, mandatory: plan.mandatory, days: 31 }).free, -90000, 'распределили больше дохода — свободно с минусом');

// «Как в прошлом месяце»
const fresh = allocate(newPlan({ income: 500000, envelopes: envs2 }), 'car', 50000);
eq(allocationsFromPrevious(fresh, plan, envs2).map((a) => [a.envelope.id, a.amount]), [['save', 300000], ['beauty', 30000], ['flat', 20000]], 'повтор прошлого месяца: только нераспределённые категории');
eq(allocationsFromPrevious(fresh, null, envs2), [], 'без прошлого месяца — нечего повторять');

// Скрыли категорию посреди месяца
eq(applyEnvelopeToPlan(plan, { ...envs2[3], archived: true }).free, 140000, 'категорию скрыли — её деньги вернулись в свободные');
eq(applyEnvelopeToPlan(plan, { ...envs2[3], name: 'Красота' }), plan, 'переименование не меняет распределение');
eq(applyEnvelopeToPlan(null, envs2[1]), null, 'без плана ничего не делаем');
eq(envelopeLimit(envs2[0], null), 100000, 'без дохода — старая сумма конверта');

// Итоги берут суммы из плана того периода
const sum2 = periodSummary({ envelopes: envs2, txs: [tx('2026-10-11', 100000), tx('2026-10-12', 10000, 'beauty')], period, plan });
eq(sum2.rows.map((r) => [r.envelope.id, r.limit, r.saved]), [['shop', 110000, 10000], ['car', 40000, 40000], ['beauty', 30000, 20000], ['flat', 20000, 20000]], 'итоги по плану периода');

// ── Разделы покупок ──
const buy = (date, shopId, items, extra = {}) => ({ date, envelopeId: 'shop', type: 'expense', shopId, items, amount: itemsTotal(items), ...extra });
const purchases = [
  buy('2026-10-14', 'gippo', [{ name: 'Хлеб', amount: 350 }, { name: 'Молоко', amount: 280 }]),
  buy('2026-10-12', 'gippo', [{ name: 'хлеб ', amount: 320 }]),
  buy('2026-10-11', 'household', [{ name: 'Порошок', amount: 890 }, { name: 'Мыло', amount: 200 }]),
  { date: '2026-10-11', envelopeId: 'shop', type: 'expense', shopId: 'other', amount: 450 },
  buy('2026-09-20', 'gippo', [{ name: 'Хлеб', amount: 300 }]),
];
eq(itemsTotal([{ amount: 350 }, { amount: 280 }]), 630, 'сумма позиций: 3,50 + 2,80 = 6,30');
eq(itemsTotal(), 0, 'без позиций — 0');
eq(shopTotals(purchases, period.start, period.end), {
  gippo: { spent: 950, count: 2 }, household: { spent: 1090, count: 1 }, other: { spent: 450, count: 1 },
}, 'траты по разделам за период (сентябрь не входит)');
const sugg = itemSuggestions(purchases);
eq(lastPrice(sugg, 'хлеб'), 350, 'подсказка: последняя цена хлеба');
eq(lastPrice(sugg, ' ХЛЕБ'), 350, 'подсказка не зависит от регистра и пробелов');
eq(lastPrice(sugg, 'сыр'), null, 'неизвестный товар — без подсказки');
// История цен
eq(priceChange(350, 320), 9, 'цена: 3,20 → 3,50 = +9%');
eq(priceChange(300, 350), -14, 'цена: 3,50 → 3,00 = −14%');
eq(priceChange(350, 350), null, 'цена не изменилась — без пометки');
eq(priceChange(350, null), null, 'первая покупка — сравнивать не с чем');
const prices = priceList(purchases);
eq(prices.map((p) => p.name), ['Хлеб', 'Молоко', 'Мыло', 'Порошок'], 'цены: подорожавшие сверху, разовые покупки внизу по алфавиту');
eq(prices[0].history.map((h) => h.amount), [350, 320, 300], 'история цен хлеба от новых к старым');
eq(prices[0].history[1].shopId, 'gippo', 'в истории цен виден магазин');
eq(prices[0].change, 9, 'хлеб подорожал на 9% к прошлой покупке');
eq(prices[1].change, null, 'у разовой покупки нет изменения');
eq(shopName({ defaultName: 'Другое' }), 'Другое', 'имя раздела по умолчанию');
eq(shopName({ name: 'Мелочи', defaultName: 'Другое' }), 'Мелочи', 'переименованный раздел');
// Покупки идут в главный дневной конверт — дневной лимит считает их как обычные траты
eq(dailyAllowance({ limit: 110000, txs: purchases, envelopeId: 'shop', today: '2026-10-15', period }).spentTotal, 2490, 'покупки в разделах вычитаются из дневного лимита');

// ── Статистика по месяцам ──
const cur = getPeriod('2026-10-24', 10);
eq(periodsSince('2026-08-15', cur, 10).map((p) => p.start), ['2026-10-10', '2026-09-10', '2026-08-10'], 'статистика: периоды от первой траты до текущего');
eq(periodsSince('2026-10-12', cur, 10).map((p) => p.start), ['2026-10-10'], 'статистика: всё в текущем периоде — один период');
eq(periodsSince('2020-01-01', cur, 10, 3).length, 3, 'статистика: не больше заданного числа периодов');
const sEnvs = [
  { id: 'shop', kind: 'daily', name: 'Покупки' },
  { id: 'beauty', kind: 'period', name: 'Бьюти' },
  { id: 'old', kind: 'period', name: 'Старое', archived: true },
  { id: 'piggy', kind: 'savings', name: 'Копилка' },
];
const sTxs = [
  tx('2026-10-15', 5000), tx('2026-10-11', 3000, 'beauty'),
  tx('2026-09-20', 80000), tx('2026-09-12', 15000, 'beauty'), tx('2026-09-11', 2000, 'old'),
  tx('2026-09-11', 50000, 'piggy', 'deposit'),
  tx('2026-08-20', 70000),
];
const sepPlan = { income: 150000, mandatory: { beauty: 10000, piggy: 50000 }, free: 90000, mainEnvelopeId: 'shop' };
const sep = periodStats({ envelopes: sEnvs, txs: sTxs, period: getPeriod('2026-09-20', 10), plan: sepPlan });
eq(sep.rows.map((r) => [r.envelope.id, r.spent, r.limit]), [['shop', 80000, 90000], ['beauty', 15000, 10000], ['old', 2000, 0]], 'статистика периода: категории по убыванию трат, скрытая с тратами тоже, копилка нет');
eq([sep.totalSpent, sep.totalLimit, sep.left], [97000, 100000, 3000], 'статистика периода: потрачено 970 из 1000, осталось 30');
const aug = periodStats({ envelopes: sEnvs, txs: sTxs, period: getPeriod('2026-08-20', 10) });
eq([aug.totalSpent, aug.totalLimit, aug.left], [70000, null, null], 'период без дохода: только траты, без плана и экономии');
const octPlan = { income: 150000, mandatory: { beauty: 10000 }, free: 140000, mainEnvelopeId: 'shop' };
const oct = periodStats({ envelopes: sEnvs, txs: sTxs, period: cur, plan: octPlan });
eq(statsTotals([oct, sep, aug], '2026-10-24'), { saved: 3000, plannedCount: 1, avgSpent: 83500, since: '2026-09-10' },
  'итог: экономия только за закрытые периоды с доходом, текущий не считается; средние траты по закрытым');
eq(statsTotals([oct], '2026-10-24'), { saved: 0, plannedCount: 0, avgSpent: 0, since: null }, 'итог: закрытых периодов ещё нет');
const overPlan = { ...sepPlan, free: 50000 };
eq(periodStats({ envelopes: sEnvs, txs: sTxs, period: getPeriod('2026-09-20', 10), plan: overPlan }).left, -37000, 'перерасход периода — с минусом');

// ── Значок-монограмма ──
eq(monogram('Топливо'), 'То', 'значок: одно слово — две первые буквы');
eq(monogram('ремонт авто'), 'Ра', 'значок: два слова — первые буквы слов');
eq(monogram('Бытовая химия и гигиена'), 'Бх', 'значок: союз «и» не считается словом');
eq(monogram(' Я '), 'Я', 'значок: одна буква');
eq(monogram(''), '•', 'значок: пустое название');

// ── Подразделы статей ──
const util = { id: 'util', kind: 'period', name: 'Коммуналка', subs: [{ id: 'light', name: 'Свет' }, { id: 'water', name: 'Вода' }, { id: 'gas', name: 'Газ', archived: true }] };
eq(activeSubs(util).map((s) => s.id), ['light', 'water'], 'подразделы: скрытый не показывается');
const p0 = newPlan({ income: 100000, envelopes: [{ id: 'main', kind: 'daily' }, util] });
const p1 = allocateSubs(p0, 'util', { light: 4000, water: 2500, gas: 0 });
eq([p1.mandatory.util, p1.subAlloc.util, p1.free], [6500, { light: 4000, water: 2500 }, 93500], 'подразделы: сумма статьи = сумма подразделов, свободно уменьшилось');
const p2 = allocate(p1, 'util', 7000);
eq([p2.mandatory.util, p2.subAlloc.util], [7000, undefined], 'сумма статьи целиком — разбивка по подразделам снимается');
const p3 = allocateSubs(p1, 'util', { light: 0, water: 0 });
eq(['util' in p3.mandatory, p3.subAlloc.util, p3.free], [false, undefined, 100000], 'все подразделы по нулям — статья убрана');
const prevSubs = allocationsFromPrevious(p0, p1, [{ id: 'main', kind: 'daily' }, util]);
eq(prevSubs.map((a) => [a.envelope.id, a.amount, a.subs]), [['util', 6500, { light: 4000, water: 2500 }]], '«как в прошлом месяце» переносит суммы подразделов');
const subTxs = [
  { date: '2026-10-12', envelopeId: 'util', type: 'expense', amount: 3500, subId: 'light' },
  { date: '2026-10-13', envelopeId: 'util', type: 'expense', amount: 1000 },
  { date: '2026-09-13', envelopeId: 'util', type: 'expense', amount: 900, subId: 'light' },
];
eq([subSpent(subTxs, 'util', 'light', period), subSpent(subTxs, 'util', null, period)], [3500, 1000], 'траты подраздела и траты без подраздела за период');

out(`\n${failed ? '✗' : '✓'} Пройдено: ${passed}, упало: ${failed}`);
if (typeof globalThis.__testResult === 'function') globalThis.__testResult(passed, failed);
// Node (GitHub Actions): ненулевой код выхода, чтобы проверка на GitHub покраснела
if (failed && typeof process !== 'undefined') process.exitCode = 1;
