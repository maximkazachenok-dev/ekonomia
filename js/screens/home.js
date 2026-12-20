import { html } from '../lib/preact.js';
import { useApp, Money, ProgressBar, Icon, Mono } from '../ui/common.js';
import { dailyAllowance, envelopeProgress, savingsProgress, envelopeLimit, mandatoryEnvelopes, allocationsFromPrevious, periodStats, activeSubs, subSpent } from '../lib/budget.js';
import { formatDay, pluralDays, addDays, daysBetween, parseISO } from '../lib/dates.js';
import { formatMoney } from '../lib/money.js';
import { BudgetBot } from '../ui/budget-bot.js';
import { VoiceCard } from '../ui/voice-card.js';

// Линейка периода: штрих на каждый день от зарплаты до зарплаты.
// Прошедшие дни тёмные, сегодняшний — выделен и выше, выходные чуть короче.
function PeriodRuler({ period, today, daysLeft }) {
  const passed = daysBetween(period.start, today);
  const ticks = Array.from({ length: period.days }, (_, i) => {
    const wd = new Date(parseISO(addDays(period.start, i))).getUTCDay();
    return `ruler__tick ${i < passed ? 'ruler__tick--past' : i === passed ? 'ruler__tick--today' : ''} ${wd === 0 || wd === 6 ? 'ruler__tick--short' : ''}`;
  });
  return html`<div class="ruler">
    <div class="ruler__ticks" aria-hidden="true">${ticks.map((c) => html`<span class=${c}></span>`)}</div>
    <div class="ruler__labels">
      <span>${formatDay(period.start, { short: true })}</span>
      <span class="ruler__now">${daysLeft === 1 ? 'последний день' : `осталось ${pluralDays(daysLeft)}`}</span>
      <span>${formatDay(period.end, { short: true })}</span>
    </div>
  </div>`;
}

function DailyCard({ env, hero, actions }) {
  const { txs, today, period, family, openTx, plan } = useApp();
  const limit = envelopeLimit(env, plan);
  const d = dailyAllowance({ limit, txs, envelopeId: env.id, today, period });
  const usedPct = d.todayLimit > 0 ? (d.spentToday / d.todayLimit) * 100 : 100;
  const pace = d.todayLimit - d.evenDaily;
  const cur = family.currency;
  // Главный конверт тратит свободные деньги («сколько можно потратить сегодня»), остальные — свои суммы
  const isMain = plan && env.id === plan.mainEnvelopeId;

  const status = d.leftToday <= 0 ? 'over' : d.status;
  const amount = formatMoney(d.leftToday, cur);
  let headline;
  if (d.remainingTotal <= 0 && d.spentToday === 0) headline = 'Бюджет до зарплаты исчерпан';
  else if (d.leftToday === 0) headline = 'Лимит на день исчерпан';
  else if (d.leftToday < 0) headline = `Перерасход за сегодня`;
  else if (isMain) headline = d.spentToday === 0 ? 'Сегодня можно потратить' : 'Осталось сегодня';
  else if (d.spentToday === 0) headline = `Сегодня на «${env.name}» можно`;
  else headline = `Сегодня на «${env.name}» осталось`;

  return html`<section class=${`card daily daily--${status} ${hero ? 'daily--hero' : ''}`} style=${{ '--env': env.color }}>
    <button class="daily__tap" onClick=${() => openTx({ envelopeId: env.id })} aria-label=${`${headline}: ${amount} — добавить трату в «${env.name}»`}>
      <div class="daily__label">${headline}</div>
      ${hero && html`<${BudgetBot} status=${status} />`}
      <div class="daily__amount" style=${{ '--digits': Math.max(5, amount.length - 2) }}><${Money} kop=${d.leftToday < 0 ? d.leftToday : Math.max(0, d.leftToday)} big /></div>
      <div class="daily__sub">
        ${d.spentToday > 0
          ? html`потрачено <${Money} kop=${d.spentToday} /> из <${Money} kop=${Math.max(0, d.todayLimit)} />`
          : html`это лимит на сегодня`}
      </div>
      <${ProgressBar} percent=${usedPct} status=${status} />
    </button>
  </section>
  ${actions}
  <details class="card period-detail">
    <summary class="forecast">
      <span>На покупки до ${formatDay(period.end)}<strong><${Money} kop=${d.remainingTotal} /></strong></span>
      <span>Завтра, если больше не тратить<strong>${d.tomorrow === null ? 'Зарплата' : html`≈ <${Money} kop=${Math.max(0, d.tomorrow)} />`}</strong></span>
    </summary>
    <${PeriodRuler} period=${period} today=${today} daysLeft=${d.daysLeft} />
    ${d.evenDaily > 0 &&
    html`<p class=${`daily__pace ${pace >= 0 ? 'daily__pace--good' : 'daily__pace--bad'}`}>
      ${pace >= 0
        ? html`Идёте с запасом: на ${formatMoney(pace, cur)} в день больше плана (${formatMoney(d.evenDaily, cur)})`
        : html`Нужно притормозить: на ${formatMoney(-pace, cur)} в день меньше плана (${formatMoney(d.evenDaily, cur)})`}
    </p>`}
  </details>`;
}

// Распределение дохода: доход − распределено = свободно, и категории с суммами.
// Тап по категории — распределить или поправить сумму. Без дохода — приглашение его ввести.
function AllocationCard() {
  const { plan, prevPlan, envelopes, txs, period, family, openIncome, openAllocate, openEnvelope, repeatPrevious, allocateTo } = useApp();
  if (!plan) {
    return html`<button class="banner" onClick=${openIncome}>
      <span class="banner__icon">${Icon.plus}</span>
      <span><strong>Новый период: введите доход</strong><br /><span class="muted">Сумма разделится по дням до ${formatDay(period.end)}, затем распределите её по категориям</span></span>
      <span class="banner__chev">${Icon.chevron}</span>
    </button>`;
  }
  const cats = mandatoryEnvelopes(envelopes);
  const allocated = Object.values(plan.mandatory).reduce((s, v) => s + v, 0);
  const repeat = allocationsFromPrevious(plan, prevPlan, envelopes);
  const cur = family.currency;

  return html`<section class="card">
    <div class="card__title-row">
      <h2 class="card__title">Распределение дохода</h2>
      <button class="link-btn" onClick=${openIncome}>Доход: ${formatMoney(plan.income, cur)}</button>
    </div>
    <div class="plan-line">
      <span><${Money} kop=${plan.income} /> доход</span>
      <span class="muted">−</span>
      <span><${Money} kop=${allocated} /> распределено</span>
      <span class="muted">=</span>
      <span class=${plan.free < 0 ? 'neg' : 'pos'}><${Money} kop=${plan.free} /> по плану</span>
    </div>

    <ul class="env-list">
      ${cats.map((e) => {
        const amount = plan.mandatory[e.id] || 0;
        const p = e.kind !== 'savings' && amount > 0 ? envelopeProgress({ limit: amount, txs, envelopeId: e.id, period }) : null;
        // До версии 1.4 распределение на копилку только резервировало деньги, взнос в копилку не создавался
        const notDeposited = e.kind === 'savings' && amount > 0 && !plan.savingsTx?.[e.id];
        return html`<li key=${e.id}>
          <button class="env-row" onClick=${() => openAllocate(e)} aria-label=${`Распределить на «${e.name}»`}>
            <${Mono} name=${e.name} color=${e.color} />
            <span class="env-row__main">
              <span class="env-row__top">
                <span class="env-row__name">${e.name}</span>
                ${amount > 0
                  ? html`<span class=${`env-row__left ${p ? `env-row__left--${p.status}` : ''}`}><${Money} kop=${amount} /></span>`
                  : html`<span class="alloc-cta">Распределить</span>`}
              </span>
              ${p && html`<${ProgressBar} percent=${p.percent} status=${p.status} thin />
                <span class="env-row__sub muted">${p.left < 0 ? html`перерасход <${Money} kop=${-p.left} />` : html`потрачено <${Money} kop=${p.spent} />, осталось <${Money} kop=${p.left} />`}</span>`}
              ${amount > 0 && plan.subAlloc?.[e.id] &&
              html`<span class="sub-lines">
                ${activeSubs(e).filter((s) => plan.subAlloc[e.id][s.id] > 0 || subSpent(txs, e.id, s.id, period) > 0).map((s) => {
                  const planned = plan.subAlloc[e.id][s.id] || 0;
                  const spent = subSpent(txs, e.id, s.id, period);
                  return html`<span class=${`sub-line ${spent > planned ? 'sub-line--over' : ''}`}>
                    <span>${s.name}</span><span><${Money} kop=${spent} /> из <${Money} kop=${planned} /></span>
                  </span>`;
                })}
              </span>`}
              ${e.kind === 'savings' && amount > 0 &&
              (notDeposited
                ? html`<span class="env-row__sub env-row__sub--warn">в копилку пока не попало</span>`
                : html`<span class="env-row__sub muted">отложено в копилку</span>`)}
            </span>
          </button>
          ${notDeposited &&
          html`<button class="btn btn--primary btn--block alloc-fix" onClick=${() => allocateTo(e, amount)}>
            Положить ${formatMoney(amount, cur)} в копилку «${e.name}»
          </button>`}
        </li>`;
      })}
    </ul>

    ${repeat.length > 0 &&
    html`<button class="btn btn--ghost btn--block" onClick=${repeatPrevious}>
      Как в прошлом месяце: ${formatMoney(repeat.reduce((s, a) => s + a.amount, 0), cur)}
    </button>`}
    <button class="link-btn" onClick=${() => openEnvelope({ kind: 'period' })}>+ Новая категория</button>
  </section>`;
}

function SavingsCard({ envelopes }) {
  const { setTab } = useApp();
  if (!envelopes.length) return null;
  return html`<section class="card">
    <h2 class="card__title">Копилки</h2>
    <ul class="env-list">
      ${envelopes.map((e) => {
        const s = savingsProgress(e);
        return html`<li>
          <button class="env-row" onClick=${() => setTab('savings')}>
            <${Mono} name=${e.name} color=${e.color} />
            <span class="env-row__main">
              <span class="env-row__top">
                <span class="env-row__name">${e.name}</span>
                <span class="env-row__left"><${Money} kop=${s.balance} /></span>
              </span>
              ${s.goal > 0 &&
              html`<${ProgressBar} percent=${s.percent} status="save" thin />
                <span class="env-row__sub muted">${s.percent}% от цели <${Money} kop=${s.goal} /></span>`}
            </span>
          </button>
        </li>`;
      })}
    </ul>
  </section>`;
}

// Вход в статистику; подпись — итог прошлого месяца, если в нём был введён доход.
function StatsBanner() {
  const { envelopes, txs, prevPeriod, prevPlan, openStats } = useApp();
  const prev = prevPlan ? periodStats({ envelopes, txs, period: prevPeriod, plan: prevPlan }) : null;
  return html`<button class="banner" onClick=${openStats}>
    <span class="banner__icon">${Icon.chart}</span>
    <span><strong>Статистика по месяцам</strong><br /><span class="muted">
      ${prev && prev.totalSpent > 0
        ? prev.left >= 0
          ? html`В прошлом месяце сэкономлено <${Money} kop=${prev.left} />`
          : html`В прошлом месяце перерасход <${Money} kop=${-prev.left} />`
        : 'Сколько тратите и сколько удаётся сэкономить'}
    </span></span>
    <span class="banner__chev">${Icon.chevron}</span>
  </button>`;
}

// Округление не должно скрывать остаток или небольшой перерасход.
function spentLabel(ratio) {
  if (ratio === null) return '—';
  if (ratio > 9.99) return '>999%';
  if (ratio > 1 && ratio < 1.01) return '>100%';
  if (ratio > 0 && ratio < .01) return '<1%';
  if (ratio > .99 && ratio < 1) return '>99%';
  return Math.round(100 * ratio) + '%';
}

function PeriodChart() {
  const { envelopes, txs, period, plan, setTab } = useApp();
  const { totalSpent, totalLimit, left } = periodStats({ envelopes, txs, period, plan });
  const ratio = totalLimit > 0 ? totalSpent / totalLimit : null;
  const over = plan && left < 0;
  const share = ratio === null ? (over ? 100 : 0) : Math.min(100, ratio * 100);
  const percent = spentLabel(ratio);
  return html`<section class=${'card cycle' + (over ? ' cycle--over' : '')}>
    <div class="card__title-row">
      <h2 class="card__title">Бюджет на расходы</h2>
      <button class="link-btn" onClick=${() => { setTab('history'); window.scrollTo(0, 0); }}>История</button>
    </div>
    <p class="cycle__dates">${formatDay(period.start, { short: true })} — ${formatDay(addDays(period.end, -1), { short: true })} · без копилок</p>
    <div class="cycle__body">
      <div class="cycle__ring">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle cx="60" cy="60" r="52" stroke="var(--track)" />
          <circle cx="60" cy="60" r="52" stroke="var(--spent)" pathLength="100"
            stroke-dasharray="100 100" stroke-dashoffset=${100 - share} transform="rotate(-90 60 60)" />
        </svg>
        <strong>${percent}</strong><span>${ratio === null ? 'нет лимита' : 'потрачено'}</span>
      </div>
      <dl>
        <dt>Бюджет на период</dt>
        <dd>${plan ? html`<${Money} kop=${totalLimit} />` : 'Нет плана'}</dd>
        <dt class="cycle__spent">Потрачено</dt><dd><${Money} kop=${totalSpent} /></dd>
        ${plan && html`<dt class="cycle__left">${over ? 'Перерасход' : 'Осталось'}</dt>
          <dd><${Money} kop=${Math.abs(left)} /></dd>`}
      </dl>
    </div>
  </section>`;
}

export function HomeScreen() {
  const { today, openPurchase, openTx, openStats, envelopes, family, summaryPending, openSummary, plan } = useApp();
  const active = envelopes.filter((e) => !e.archived);
  const hasDaily = active.some((e) => e.kind === 'daily');
  const daily = active.filter((e) => e.kind === 'daily' && (plan || e.limit > 0));
  // При первой настройке показываем план сразу.
  const allocFirst = !plan || Object.keys(plan.mandatory).length === 0;
  const savings = active.filter((e) => e.kind === 'savings');


  const actions = html`<div class="actions">
    <button class="btn btn--primary" onClick=${() => openTx({ envelopeId: daily[0]?.id })}>${Icon.plus} Добавить трату</button>
    ${hasDaily && html`<button class="btn btn--ghost" onClick=${() => openPurchase({})}>${Icon.receipt} Покупка</button>`}
  </div>`;
  return html`<div class="screen">

    <header class="screen__head home-head">
      <h1>${family.name}<span>${formatDay(today)}</span></h1>
      <button class="icon-btn" aria-label="Статистика" onClick=${openStats}>${Icon.chart}</button>
    </header>

    ${summaryPending &&
    html`<button class="banner" onClick=${openSummary}>
      <span class="banner__icon">${Icon.trophy}</span>
      <span><strong>Итоги прошлого периода готовы</strong><br /><span class="muted">Посмотрите, сколько удалось сэкономить</span></span>
      <span class="banner__chev">${Icon.chevron}</span>
    </button>`}

    ${!plan && html`<${AllocationCard} />`}
    ${daily.map((e, i) => html`<${DailyCard} key=${e.id} env=${e} hero=${i === 0} actions=${i === 0 ? actions : null} />`)}
    ${!daily.length && active.some(e => e.kind !== 'savings') && actions}
    ${plan || hasDaily ? html`<${PeriodChart} />` : null}
    ${plan && allocFirst && html`<${AllocationCard} />`}
    ${!allocFirst && html`<details class="card plan"><summary>План бюджета</summary><${AllocationCard} /></details>`}
    <${StatsBanner} />
    ${hasDaily && html`<${VoiceCard} />`}
    <${SavingsCard} envelopes=${savings} />
  </div>`;
}
