import { html, useEffect, useMemo, useState } from '../lib/preact.js';
import { useApp, Money, Icon } from '../ui/common.js';
import { addDays, formatDay } from '../lib/dates.js';
import { analyticsPeriod, comparisonEnd, compareExpenseGroups, expenseBreakdown } from '../lib/analytics.js';
import { formatMoney } from '../lib/money.js';

const monthName = new Intl.DateTimeFormat('ru', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const labelMonth = (date) => monthName.format(new Date(date));
const rangeLabel = (start, end) => `${formatDay(start, { short: true })} — ${formatDay(addDays(end, -1), { short: true })} ${addDays(end, -1).slice(0, 4)}`;
const money = (amount) => html`<${Money} kop=${amount} forceKop=${amount % 100 !== 0} />`;

function DailyChart({ days, currency }) {
  const [selected, setSelected] = useState(null);
  const peak = days.reduce((max, day) => day.spent > max.spent ? day : max, days[0]);
  const active = days.find((day) => day.date === selected) || peak;
  return html`<section class="card analysis-panel">
    <h2>Расходы по дням</h2>
    <div class="analysis-day-label" aria-live="polite">
      <span>${formatDay(active.date)} · операций ${active.count}</span><strong>${money(active.spent)}</strong>
    </div>
    <div class="analysis-days">
      ${days.map((day) => html`<button key=${day.date} type="button" aria-pressed=${active === day}
        aria-label=${`${formatDay(day.date)}, ${formatMoney(day.spent, currency)}`}
        onClick=${() => setSelected(day.date)}>
        <span style=${{ height: `${Math.max(3, (day.spent / (peak.spent || 1)) * 100)}%` }}></span>
      </button>`)}
    </div>
    <div class="analysis-axis"><span>${formatDay(days[0].date, { short: true })}</span><span>${formatDay(days.at(-1).date, { short: true })}</span></div>
  </section>`;
}

function ExpenseList({ entries }) {
  return html`<ol class="analysis-list">
    ${entries.map((tx, index) => html`<li key=${tx.id}>
      <details>
        <summary class="analysis-entry">
          <span class="analysis-rank">${index + 1}</span>
          <span><strong>${tx.note || tx.label}</strong><small>${formatDay(tx.date, { short: true })}${tx.note ? ` · ${tx.label}` : ''}</small></span>
          <strong>${money(tx.amount)}</strong>
        </summary>
        <div class="analysis-entry-body">
          ${tx.createdBy?.name && html`<p class="muted">Записал(а) ${tx.createdBy.name}</p>`}
          ${tx.items?.length ? tx.items.map((item) => html`<p class="analysis-line"><span>${item.name}</span>${money(item.amount)}</p>`) : html`<p class="muted">Без списка товаров</p>`}
        </div>
      </details>
    </li>`)}
  </ol>`;
}

export function AnalyticsScreen() {
  const { backend, fid, family, txs, since, today, envById, shopById, setTab } = useApp();
  const [startDay, setStartDay] = useState(1);
  const current = analyticsPeriod(today, startDay);
  const [month, setMonth] = useState(() => analyticsPeriod(today, 1, -1));
  const [history, setHistory] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [groupKey, setGroupKey] = useState(null);

  useEffect(() => {
    let active = true;
    setFailed(false);
    backend.fetchAllTransactions(fid, { fromServer: true })
      .then((rows) => { if (active) setHistory(rows); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [backend, fid, attempt]);

  // Подписка на свежие операции также учитывает офлайн-записи и удаления.
  const source = useMemo(() => [...(history || []).filter((tx) => tx.date < since), ...txs], [history, txs, since]);
  const periodEnd = analyticsPeriod(month, startDay, 1);
  const end = month === current ? addDays(today, 1) : periodEnd;
  const previous = analyticsPeriod(month, startDay, -1);
  const previousEnd = comparisonEnd(month, periodEnd, today, previous);
  const report = useMemo(() => expenseBreakdown(source, month, end, envById, shopById), [source, month, end, envById, shopById]);
  const prior = useMemo(() => expenseBreakdown(source, previous, previousEnd, envById, shopById), [source, previous, previousEnd, envById, shopById]);
  const earliest = source.reduce((first, tx) => tx.date < first ? tx.date : first, analyticsPeriod(today, startDay, -5));
  const firstPeriod = analyticsPeriod(earliest, startDay);
  const periodOptions = useMemo(() => {
    const options = [];
    for (let start = current; start >= firstPeriod; start = analyticsPeriod(start, startDay, -1)) options.push(start);
    return options;
  }, [current, firstPeriod, startDay]);
  const trend = useMemo(() => Array.from({ length: 6 }, (_, index) => analyticsPeriod(current, startDay, index - 5))
    .filter((start) => history || start >= since)
    .map((start) => ({ start, spent: expenseBreakdown(source, start, start === current ? addDays(today, 1) : analyticsPeriod(start, startDay, 1), envById, shopById).spent })),
  [source, history, since, current, today, startDay, envById, shopById]);
  const trendMax = Math.max(1, ...trend.map((entry) => entry.spent));
  const group = report.groups.find((row) => row.key === groupKey);
  const top = (group ? report.entries.filter((tx) => tx.groupKey === group.key) : report.entries).slice(0, 10);
  const selectMonth = (date) => { setMonth(date); setGroupKey(null); };
  const average = Math.round(report.spent / report.days.length);
  const difference = report.spent - prior.spent;
  const complete = Boolean(history || month >= since);
  const comparable = complete && Boolean(history || previous >= since);
  const rows = compareExpenseGroups(report.groups, comparable ? prior.groups : []);
  const selectedLabel = startDay === 1 ? labelMonth(month) : rangeLabel(month, periodEnd);
  const changeMode = (day) => {
    setStartDay(day);
    selectMonth(analyticsPeriod(today, day, -1));
  };

  return html`<div class="screen analysis">
    <header class="shop-head">
      <button class="icon-btn" type="button" aria-label="Назад в настройки" onClick=${() => { setTab('settings'); window.scrollTo(0, 0); }}>${Icon.back}</button>
      <h1 class="screen__title">Аналитика</h1>
    </header>
    <div class="chips" role="group" aria-label="Тип периода">
      <button type="button" class=${`chip ${startDay === 1 ? 'chip--active' : ''}`} aria-pressed=${startDay === 1} onClick=${() => changeMode(1)}>Календарный месяц</button>
      <button type="button" class=${`chip ${startDay === 10 ? 'chip--active' : ''}`} aria-pressed=${startDay === 10} onClick=${() => changeMode(10)}>С 10-го по 9-е</button>
    </div>
    <div class="analysis-month">
      <button class="icon-btn" type="button" aria-label="Предыдущий период" disabled=${month <= firstPeriod} onClick=${() => selectMonth(previous)}>‹</button>
      ${startDay === 1
        ? html`<input class="input" type="month" aria-label="Месяц отчёта" value=${month.slice(0, 7)} max=${current.slice(0, 7)}
          min=${firstPeriod.slice(0, 7)} onChange=${(e) => {
            const value = e.target.value;
            if (value && value <= current.slice(0, 7) && value >= firstPeriod.slice(0, 7)) selectMonth(`${value}-01`);
          }} />`
        : html`<select class="input" aria-label="Расчётный период" value=${month} onChange=${(e) => selectMonth(e.target.value)}>
            ${periodOptions.map((start) => html`<option value=${start}>${rangeLabel(start, analyticsPeriod(start, startDay, 1))}</option>`)}
          </select>`}
      <button class="icon-btn" type="button" aria-label="Следующий период" disabled=${month >= current} onClick=${() => selectMonth(periodEnd)}>›</button>
    </div>
    ${!history && !failed && html`<p class="muted" role="status">Загружаем историю расходов…</p>`}
    ${failed && html`<div class="notice analysis-notice"><span>Доступны записи с ${formatDay(since)}. Для полной истории подключитесь к интернету.</span>
      <button class="link-btn" type="button" onClick=${() => setAttempt((n) => n + 1)}>Повторить</button></div>`}

    ${complete && html`
      <section class="analysis-hero">
        <p>Потрачено · ${selectedLabel}</p>
        <strong><${Money} kop=${report.spent} forceKop=${report.spent % 100 !== 0} big /></strong>
        ${comparable && html`<p class="analysis-comparison">
          ${difference === 0 ? 'Столько же' : html`${difference > 0 ? 'Больше' : 'Меньше'} на ${money(Math.abs(difference))}${prior.spent > 0 ? ` (${Math.round(Math.abs(difference) / prior.spent * 100)}%)` : ''}`}
          ${month === current ? 'к тем же дням предыдущего периода' : 'к предыдущему периоду'}
        </p>`}
      </section>
      <dl class="analysis-metrics">
        <div><dt>Операций</dt><dd>${report.entries.length}</dd></div>
        <div><dt>Средняя трата</dt><dd>${money(Math.round(report.spent / (report.entries.length || 1)))}</dd></div>
        <div><dt>В среднем в день</dt><dd>${money(average)}</dd></div>
      </dl>
      ${report.entries.length > 0 && html`<${DailyChart} key=${month} days=${report.days} currency=${family.currency} />`}
      ${rows.length > 0 && html`
        <section class="card analysis-panel">
          <h2>На что потратили</h2>
          ${comparable && html`<p class="muted">Сравнение с ${rangeLabel(previous, previousEnd)}</p>`}
          <ul class="analysis-list">
            ${rows.map((row) => html`<li key=${row.key}>
              <button type="button" class="analysis-group" disabled=${row.count === 0} aria-pressed=${groupKey === row.key} onClick=${() => setGroupKey(groupKey === row.key ? null : row.key)}>
                <span class="analysis-line"><strong>${row.label}</strong><strong>${money(row.spent)}</strong></span>
                <span class="analysis-line muted"><span>Операций ${row.count}</span><span>${(row.spent / (report.spent || 1) * 100).toLocaleString('ru', { maximumFractionDigits: 1 })}%</span></span>
                <span class="analysis-meter"><span style=${{ width: `${row.spent / (report.spent || 1) * 100}%` }}></span></span>
                ${comparable && html`<span class="analysis-line muted">
                  <span>Раньше ${money(row.previous)}</span>
                  <span class="analysis-delta">${row.spent === row.previous ? 'Без изменений' : html`${row.spent > row.previous ? '+' : '−'}${money(Math.abs(row.spent - row.previous))}`}</span>
                </span>`}
              </button>
            </li>`)}
          </ul>
        </section>
      `}
      ${report.entries.length ? html`
        <section class="card analysis-panel">
          <h2>Топ-10 затрат</h2>
          ${group && html`<div class="analysis-line muted"><span>${group.label}</span><button class="link-btn" type="button" onClick=${() => setGroupKey(null)}>Все разделы</button></div>`}
          <${ExpenseList} entries=${top} />
        </section>
      ` : html`<p class="empty">В этом периоде расходов пока нет.</p>`}
    `}

    ${trend.length > 0 && html`<section class="card analysis-panel">
      <h2>${startDay === 1 ? 'Расходы по месяцам' : 'Расходы по расчётным периодам'}</h2>
      <ul class="analysis-list">
        ${trend.map((entry) => html`<li key=${entry.start}>
          <button type="button" class="analysis-group" aria-pressed=${entry.start === month} onClick=${() => selectMonth(entry.start)}>
            <span class="analysis-line"><span>${startDay === 1 ? labelMonth(entry.start) : rangeLabel(entry.start, analyticsPeriod(entry.start, startDay, 1))}${entry.start === current ? ' · идёт' : ''}</span><strong>${money(entry.spent)}</strong></span>
            <span class="analysis-meter"><span style=${{ width: `${entry.spent / trendMax * 100}%` }}></span></span>
          </button>
        </li>`)}
      </ul>
    </section>`}
  </div>`;
}
