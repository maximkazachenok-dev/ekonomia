// Вкладка «Расходы» (раньше «Магазины»): разделы покупок (магазины и категории) и покупки в них.
import { html, useState, useMemo } from '../lib/preact.js';
import { useApp, Money, Icon, Mono } from '../ui/common.js';
import { shopName, shopTotals, priceList } from '../lib/budget.js';
import { addDays, relativeDay, formatDay } from '../lib/dates.js';

const pluralPurchases = (n) => {
  const a = n % 100;
  const b = n % 10;
  if (a > 10 && a < 20) return `${n} покупок`;
  if (b === 1) return `${n} покупка`;
  if (b >= 2 && b <= 4) return `${n} покупки`;
  return `${n} покупок`;
};

// «Цены на товары»: что подорожало с прошлой покупки; по нажатию — история цен товара.
function PriceCard() {
  const { txs, shopById, since } = useApp();
  const [openName, setOpenName] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const prices = useMemo(() => priceList(txs), [txs]);
  if (!prices.length) return null;
  const visible = showAll ? prices : prices.slice(0, 8);

  return html`<section class="card card--flush">
    <div class="card__pad">
      <h2 class="card__title">Цены на товары</h2>
      <p class="env-row__sub muted">Как изменилась цена с прошлой покупки. Покупки с ${formatDay(since, { short: true })}</p>
    </div>
    <ul class="env-list">
      ${visible.map((p) => {
        const open = openName === p.name;
        const last = p.history[0].amount;
        return html`<li key=${p.name}>
          <button class="price-row" onClick=${() => setOpenName(open ? null : p.name)} aria-expanded=${open}>
            <span class="price-row__name">${p.name}</span>
            ${p.change !== null &&
            html`<span class=${`price-row__change ${p.change > 0 ? 'price-row__change--up' : 'price-row__change--down'}`}>
              ${p.change > 0 ? `↑ +${p.change}%` : `↓ −${-p.change}%`}
            </span>`}
            <${Money} kop=${last} forceKop=${last % 100 !== 0} />
          </button>
          ${open &&
          html`<ul class="price-history">
            ${p.history.map(
              (h) => html`<li>
                <span>${formatDay(h.date, { short: true })}</span>
                <span class="muted">${h.shopId && shopById[h.shopId] ? shopName(shopById[h.shopId]) : ''}</span>
                <${Money} kop=${h.amount} forceKop=${h.amount % 100 !== 0} />
              </li>`,
            )}
          </ul>`}
        </li>`;
      })}
    </ul>
    ${prices.length > visible.length &&
    html`<button class="link-btn card__pad" onClick=${() => setShowAll(true)}>Все товары (${prices.length})</button>`}
  </section>`;
}

function ShopList() {
  const { shops, txs, shopPeriod: period, setOpenShopId, openShopEdit, saveShop } = useApp();
  const [showHidden, setShowHidden] = useState(false);
  const totals = useMemo(() => shopTotals(txs, period.start, period.end), [txs, period]);
  const active = shops.filter((s) => !s.archived);
  const hidden = shops.filter((s) => s.archived);
  const spentAll = Object.values(totals).reduce((s, t) => s + t.spent, 0);
  // Доли разделов: от самого затратного (тёмный) к наименее затратному (светлый); дальше четвёртого — один оттенок
  const ranked = active.filter((s) => totals[s.id]?.spent > 0).sort((a, b) => totals[b.id].spent - totals[a.id].spent);
  const shadeOf = (s) => {
    const i = ranked.indexOf(s);
    return i < 0 ? undefined : Math.min(i, 3);
  };

  return html`<div class="screen">
    <header class="screen__head">
      <div>
        <p class="eyebrow">${formatDay(period.start, { short: true })} — ${formatDay(addDays(period.end, -1), { short: true })}</p>
        <h1 class="screen__title">Расходы</h1>
      </div>
    </header>
    ${spentAll > 0 &&
    html`<div class="share">
      <p class="share__total"><${Money} kop=${spentAll} forceKop=${spentAll % 100 !== 0} /> <span class="muted">из дневного лимита</span></p>
      <div class="share__bar" role="img" aria-label=${`Доли разделов: ${ranked.map((s) => `${shopName(s)} ${Math.round((totals[s.id].spent / spentAll) * 100)}%`).join(', ')}`}>
        ${ranked.map((s) => html`<span class=${`share__seg mono--shade${shadeOf(s)}`} style=${{ flexGrow: totals[s.id].spent }}></span>`)}
      </div>
    </div>`}

    ${!active.length && html`<p class="muted">В этом периоде пока нет разделов расходов.</p>`}
    <section class="card card--flush">
      <ul class="env-list">
        ${active.map((s) => {
          const t = totals[s.id];
          return html`<li key=${s.id}>
            <button class="env-row" onClick=${() => { setOpenShopId(s.id); window.scrollTo(0, 0); }}>
              <${Mono} name=${shopName(s)} shade=${shadeOf(s)} />
              <span class="env-row__main">
                <span class="env-row__top">
                  <span class="env-row__name">${shopName(s)}</span>
                  ${t && html`<span class="env-row__left"><${Money} kop=${t.spent} /></span>`}
                </span>
                <span class="env-row__sub muted">${t ? `${pluralPurchases(t.count)} за период` : 'пока без покупок'}</span>
              </span>
              <span class="env-row__chev">${Icon.chevron}</span>
            </button>
          </li>`;
        })}
      </ul>
    </section>

    <button class="btn btn--ghost btn--block" onClick=${() => openShopEdit({})}>+ Новый раздел</button>

    <${PriceCard} />

    ${hidden.length > 0 &&
    html`<button class="link-btn" onClick=${() => setShowHidden(!showHidden)}>
      ${showHidden ? 'Свернуть архив' : `Архив разделов (${hidden.length})`}
    </button>`}
    ${showHidden &&
    html`<section class="card card--flush">
      <ul class="env-list">
        ${hidden.map(
          (s) => html`<li key=${s.id} class="env-row env-row--archived">
            <${Mono} name=${shopName(s)} />
            <button class="link-btn" onClick=${() => { setOpenShopId(s.id); window.scrollTo(0, 0); }}>${shopName(s)}</button>
            ${s.periodStart && html`<span class="muted">${formatDay(s.periodStart, { short: true })} ${s.periodStart.slice(0, 4)}</span>`}
            ${!s.pastPeriod && html`<button class="link-btn" onClick=${() => saveShop({ id: s.id, archived: false })}>Вернуть</button>`}
          </li>`,
        )}
      </ul>
    </section>`}
  </div>`;
}

function ShopDetail({ shop }) {
  const { txs, today, shopPeriod: period, family, user, setOpenShopId, openShopEdit, openPurchase, since, loadEarlier } = useApp();
  const list = txs.filter((t) => t.shopId === shop.id && t.type === 'expense');
  const totals = shopTotals(list, period.start, period.end)[shop.id];
  const multi = (family.members || []).length > 1;

  return html`<div class="screen">
    <header class="shop-head">
      <button class="icon-btn" onClick=${() => setOpenShopId(null)} aria-label="Назад к разделам">${Icon.back}</button>
      <h1 class="screen__title">${shopName(shop)}</h1>
      ${!shop.archived && html`<button class="link-btn" onClick=${() => openShopEdit(shop)}>Изменить</button>`}
    </header>
    <p class="muted">
      ${shop.archived ? html`Архив · ${pluralPurchases(list.length)} с ${formatDay(since)}` : totals ? html`За период: <${Money} kop=${totals.spent} /> · ${pluralPurchases(totals.count)}` : 'В этом периоде покупок нет'}
    </p>

    ${!shop.archived && html`<button class="btn btn--primary btn--block" onClick=${() => openPurchase({ shopId: shop.id })}>+ Покупка</button>`}

    ${list.length > 0 &&
    html`<section class="card card--flush">
      ${list.map(
        (t) => html`<div class="purchase" key=${t.id}>
          <button class="purchase__btn" onClick=${() => openPurchase({ tx: t })}>
            <span class="purchase__top">
              <span>${relativeDay(t.date, today)}${multi && t.createdBy?.uid !== user.uid ? html` <span class="muted">· ${t.createdBy?.name}</span>` : ''}</span>
              <${Money} kop=${t.amount} forceKop=${t.amount % 100 !== 0} />
            </span>
            ${t.items?.length
              ? html`<span class="purchase__items">
                  ${t.items.map((it) => html`<span class="purchase__item"><span>${it.name}</span><${Money} kop=${it.amount} forceKop=${it.amount % 100 !== 0} /></span>`)}
                </span>`
              : html`<span class="purchase__items">${t.note || 'без списка товаров'}</span>`}
            ${t.pending && html`<span class="purchase__items pending">⏳ отправится, когда появится интернет</span>`}
          </button>
        </div>`,
      )}
    </section>`}

    <button class="btn btn--ghost btn--block" onClick=${loadEarlier}>Показать раньше ${formatDay(since, { short: true })}</button>
  </div>`;
}

export function ShopsScreen() {
  const { openShopId, shopById } = useApp();
  const shop = openShopId && shopById[openShopId];
  return shop ? html`<${ShopDetail} shop=${shop} />` : html`<${ShopList} />`;
}
