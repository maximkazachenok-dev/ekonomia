// Шторка покупки: раздел (магазин), дата и список «что купили — сколько стоит».
// Покупка — обычная трата в главном конверте с дневным лимитом, плюс shopId и items.
import { html, useState, useEffect, useMemo } from '../lib/preact.js';
import { BottomSheet, useApp, Money, Icon } from './common.js';
import { parseAmount, toInputString, currencySymbol, formatMoney } from '../lib/money.js';
import { addDays } from '../lib/dates.js';
import { mainDailyEnvelope, shopName, itemSuggestions, lastPrice, priceChange } from '../lib/budget.js';
import { parseReceipt } from '../lib/receipt-parse.js';

const emptyRow = () => ({ name: '', price: '' });

const pluralItems = (n) => {
  const a = n % 100;
  const b = n % 10;
  if (a > 10 && a < 20) return 'товаров';
  if (b === 1) return 'товар';
  if (b >= 2 && b <= 4) return 'товара';
  return 'товаров';
};

// Итог разбора чека: что получилось (зелёным) и что проверить (жёлтым)
function ReceiptNotes({ notes }) {
  return html`${notes.ok && html`<p class="receipt__ok" role="status">${notes.ok}</p>`}
    ${notes.warnings.length > 0 &&
    html`<div class="notice notice--warn" role="alert">
      <div>${notes.warnings.map((n) => html`<p>${n}</p>`)}</div>
    </div>`}`;
}

// opts: { tx } — правка; { shopId, draft? } — новая покупка (draft приходит из голосового ввода)
export function PurchaseSheet({ opts, onClose }) {
  const app = useApp();
  const { envelopes, today, family, user, txs, openShopEdit } = app;
  const editing = opts?.tx || null;
  const main = mainDailyEnvelope(envelopes);

  const [shopId, setShopId] = useState('');
  const [date, setDate] = useState(today);
  const [rows, setRows] = useState([emptyRow()]);
  const [onlyTotal, setOnlyTotal] = useState(false);
  const [total, setTotal] = useState('');
  const [guessDone, setGuessDone] = useState(false);
  // Чек: текст, считанный камерой iPhone («Сканировать текст»), и предупреждения разбора
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [receiptText, setReceiptText] = useState('');
  const [receiptNotes, setReceiptNotes] = useState(null);

  const suggestions = useMemo(() => itemSuggestions(txs), [txs]);
  const names = useMemo(() => [...suggestions.values()].map((s) => s.name), [suggestions]);
  // Для пометки «подорожало» сравниваем с прошлой покупкой, не считая правимую
  const prevPrices = useMemo(() => (editing ? itemSuggestions(txs.filter((t) => t.id !== editing.id)) : suggestions), [txs, editing, suggestions]);

  useEffect(() => {
    if (!opts) return;
    const src = editing || opts.draft || {};
    setShopId(src.shopId || opts.shopId || '');
    setDate(src.date || today);
    const items = src.items || [];
    setRows(items.length ? items.map((it) => ({ name: it.name, price: toInputString(it.amount) })) : [emptyRow()]);
    // Правка покупки без списка или фраза «гиппо 15» — только общая сумма
    const totalOnly = editing ? !items.length : Boolean(opts.draft?.total);
    setOnlyTotal(totalOnly);
    setTotal(editing && !items.length ? toInputString(editing.amount) : opts.draft?.total ? toInputString(opts.draft.total) : '');
    setGuessDone(false);
    setReceiptOpen(false);
    setReceiptText('');
    setReceiptNotes(null);
  }, [opts]);

  if (!opts) return null;
  if (!main) {
    return html`<${BottomSheet} open=${true} onClose=${onClose} title="Покупка">
      <p class="notice">Нет конверта с дневным лимитом: покупкам не из чего вычитаться. Добавьте его в Настройках → Конверты.</p>
    <//>`;
  }

  const cur = currencySymbol(family.currency);
  const filled = rows.filter((r) => r.name.trim() || r.price.trim());
  const parsed = filled.map((r) => ({ name: r.name.trim() || 'Без названия', amount: parseAmount(r.price || '0') }));
  const rowsInvalid = parsed.some((p) => Number.isNaN(p.amount));
  const items = onlyTotal ? [] : parsed.filter((p) => p.amount > 0);
  const amount = onlyTotal ? parseAmount(total || '0') : items.reduce((s, p) => s + p.amount, 0);
  const visibleShops = app.shopsOn(date).filter((s) => !s.archived || (editing && s.id === editing.shopId));
  const selectedShop = visibleShops.find((s) => s.id === shopId) || visibleShops.find((s) => s.id === 'other') || visibleShops[0];
  const valid = selectedShop && !rowsInvalid && amount > 0 && !Number.isNaN(amount);



  const setRow = (i, patch) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  // Знакомый товар: подставляем последнюю цену, если её ещё не ввели
  const fillPrice = (i) => {
    const r = rows[i];
    if (r.price.trim()) return;
    const p = lastPrice(suggestions, r.name);
    if (p) setRow(i, { price: toInputString(p) });
  };
  // «↑ +9% · было 3,20»: цена знакомого товара изменилась с прошлой покупки
  const priceHint = (r) => {
    const amount = parseAmount(r.price || '');
    const prev = lastPrice(prevPrices, r.name);
    const change = Number.isNaN(amount) ? null : priceChange(amount, prev);
    if (change === null) return null;
    const up = change > 0;
    return html`<span class=${`item-row__hint ${up ? 'item-row__hint--up' : 'item-row__hint--down'}`}>
      ${up ? `↑ подорожало на ${change}%` : `↓ подешевело на ${-change}%`} · было <${Money} kop=${prev} forceKop=${prev % 100 !== 0} />
    </span>`;
  };
  // Разбор чека: строки покупки + сообщение, что получилось (видно сразу под блоком чека)
  const readReceipt = (text = receiptText) => {
    const r = parseReceipt(text);
    if (r.items.length) {
      setOnlyTotal(false);
      setRows(r.items.map((it) => ({ name: it.name, price: toInputString(it.amount) })));
      setReceiptOpen(false);
      const sum = r.items.reduce((s, it) => s + it.amount, 0);
      setReceiptNotes({ ok: `Из чека: ${r.items.length} ${pluralItems(r.items.length)} на ${formatMoney(sum, family.currency, { forceKop: true })} — проверьте строки и нажмите «Записать».`, warnings: r.warnings });
      setTimeout(() => document.querySelector('.sheet .item-rows')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
    } else {
      setReceiptNotes({ ok: null, warnings: r.warnings });
    }
  };
  // Вставили текст в поле — разбираем сразу, без лишней кнопки
  const onReceiptPaste = (e) => {
    const text = e.clipboardData?.getData('text');
    if (!text?.trim()) return;
    e.preventDefault();
    setReceiptText(text);
    readReceipt(text);
  };
  const onReceiptInput = (e) => {
    const v = e.target.value;
    // Текст появился целиком (вставка без события paste) — тоже разбираем сразу
    const bulk = v.length - receiptText.length > 15;
    setReceiptText(v);
    if (bulk) readReceipt(v);
  };
  // Текст чека, скопированный в Камере iPhone («Живой текст» → «Скопировать»): берём из буфера обмена.
  // iPhone покажет над кнопкой «Вставить» — его нужно нажать. Не вышло — вставляют в поле вручную.
  const pasteReceipt = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) throw new Error('empty');
      setReceiptText(text);
      readReceipt(text);
    } catch {
      setReceiptNotes({ ok: null, warnings: ['Не удалось взять текст из буфера. Скопируйте текст чека в Камере, затем нажмите и удерживайте поле ниже → «Вставить».'] });
    }
  };
  const removeRow = (i) => setRows(rows.length > 1 ? rows.filter((_, j) => j !== i) : [emptyRow()]);

  const submit = (e) => {
    e.preventDefault();
    if (!valid) return;
    const data = { envelopeId: main.id, type: 'expense', amount, shopId: selectedShop.id, items, note: '', date };
    if (editing) app.updateTx(editing, data);
    else app.addTx({ ...data, createdBy: { uid: user.uid, name: user.name }, createdAt: Date.now() });
    onClose();
  };

  return html`<${BottomSheet} open=${true} onClose=${onClose} title=${editing ? 'Покупка' : opts.draft ? 'Проверьте покупку' : 'Новая покупка'}>
    <form class="form" onSubmit=${submit}>
      ${opts.draft?.phrase && html`<p class="voice__heard">Вы сказали: «${opts.draft.phrase}»</p>`}
      ${opts.draft?.shopGuess &&
      !guessDone &&
      html`<div class="notice">
        <div>
          <strong>Магазина «${opts.draft.shopGuess}» нет в списке</strong>
          <p>Создать раздел с таким названием? Название можно поправить потом.</p>
          <button type="button" class="btn btn--primary" onClick=${async () => {
            const id = await app.saveShop({ name: opts.draft.shopGuess, icon: '🏪', order: Date.now(), archived: false }, date);
            if (id) setShopId(id);
            setGuessDone(true);
          }}>Создать «${opts.draft.shopGuess}»</button>
        </div>
      </div>`}
      <div class="chips chips--scroll" role="radiogroup" aria-label="Раздел">
        ${visibleShops.map(
          (s) => html`<button type="button" role="radio" aria-checked=${s.id === selectedShop?.id} class=${`chip ${s.id === selectedShop?.id ? 'chip--active' : ''}`} onClick=${() => setShopId(s.id)}>
            ${shopName(s)}
          </button>`,
        )}
        <button type="button" class="chip" onClick=${() => openShopEdit({ date, onCreated: setShopId })}>+ Раздел</button>
      </div>

      <div class="date-row">
        ${[0, 1, 2].map((d) => {
          const iso = addDays(today, -d);
          return html`<button type="button" class=${`chip chip--small ${date === iso ? 'chip--active' : ''}`} onClick=${() => setDate(iso)}>
            ${['Сегодня', 'Вчера', 'Позавчера'][d]}
          </button>`;
        })}
        <input class="input input--date" type="date" value=${date} max=${today} onInput=${(e) => e.target.value && setDate(e.target.value)} aria-label="Дата покупки" />
      </div>

      ${!editing &&
      (receiptOpen
        ? html`<div class="receipt">
            <ol class="receipt__steps">
              <li>Откройте приложение <strong>«Камера»</strong> и наведите его на чек. Когда в углу кадра появится значок текста (рамка со строками), нажмите его.</li>
              <li>Нажмите <strong>«Выбрать все»</strong> → <strong>«Скопировать»</strong>. Длинный чек удобнее сфотографировать и сделать то же самое в фото.</li>
              <li>Вернитесь сюда и нажмите <strong>«Вставить текст чека»</strong>, затем «Вставить» во всплывшей подсказке.</li>
            </ol>
            <button type="button" class="btn btn--primary btn--block" onClick=${pasteReceipt}>Вставить текст чека</button>
            <label class="field">
              <span class="field__label">Или вставьте вручную</span>
              <textarea class="input receipt__text" rows="4" value=${receiptText} onInput=${onReceiptInput} onPaste=${onReceiptPaste}
                placeholder="Нажмите и удерживайте здесь → «Вставить»"></textarea>
            </label>
            ${receiptNotes?.warnings.length > 0 && html`<${ReceiptNotes} notes=${receiptNotes} />`}
            <p class="field__hint">Нет значка текста в Камере? Включите: Настройки → Основные → Язык и регион → «Живой текст», и Настройки → Камера → «Показывать найденный текст».</p>
            <div class="tx-actions">
              <button type="button" class="btn btn--ghost" onClick=${() => setReceiptOpen(false)}>Отмена</button>
              <button type="button" class="btn btn--primary btn--grow" disabled=${!receiptText.trim()} onClick=${() => readReceipt()}>Разобрать чек</button>
            </div>
          </div>`
        : html`<button type="button" class="btn btn--ghost btn--block" onClick=${() => { setReceiptOpen(true); setReceiptNotes(null); }}>${Icon.receipt} Из чека</button>`)}
      ${!receiptOpen && receiptNotes && html`<${ReceiptNotes} notes=${receiptNotes} />`}

      ${onlyTotal
        ? html`<label class="field">
            <span class="field__label">Сумма покупки</span>
            <div class="input-money input-money--big">
              <input class="input" inputmode="decimal" value=${total} onInput=${(e) => setTotal(e.target.value)} placeholder="0" />
              <span>${cur}</span>
            </div>
          </label>`
        : html`<div class="field">
            <span class="field__label">Что купили</span>
            <ul class="item-rows">
              ${rows.map(
                (r, i) => html`<li class="item-row">
                  <input class="input" value=${r.name} placeholder=${i === 0 ? 'Хлеб' : 'Товар'} list="item-names" aria-label=${`Товар ${i + 1}`}
                    onInput=${(e) => setRow(i, { name: e.target.value })} onBlur=${() => fillPrice(i)} />
                  <div class="input-money">
                    <input class="input item-row__price" inputmode="decimal" value=${r.price} placeholder="0" aria-label=${`Цена товара ${i + 1}`}
                      onInput=${(e) => setRow(i, { price: e.target.value })} />
                  </div>
                  <button type="button" class="icon-btn item-row__del" onClick=${() => removeRow(i)} aria-label=${`Убрать товар ${i + 1}`}>${Icon.close}</button>
                  ${priceHint(r)}
                </li>`,
              )}
            </ul>
            <datalist id="item-names">${names.map((n) => html`<option value=${n} />`)}</datalist>
            <button type="button" class="link-btn" onClick=${() => setRows([...rows, emptyRow()])}>+ ещё товар</button>
          </div>`}

      <div class="purchase-total">
        <span>Итого</span>
        ${valid ? html`<${Money} kop=${amount} forceKop=${amount % 100 !== 0} />` : html`<span class="muted">—</span>`}
      </div>
      ${rowsInvalid && html`<p class="form-error">Проверьте цены: допустимы цифры и запятая, не больше двух знаков после неё</p>`}
      <button type="button" class="link-btn muted" onClick=${() => setOnlyTotal(!onlyTotal)}>
        ${onlyTotal ? 'Ввести список товаров' : 'Без списка — только общая сумма'}
      </button>

      <div class="tx-actions">
        ${editing && html`<button type="button" class="btn btn--danger-ghost" onClick=${() => { app.deleteTx(editing); onClose(); }}>Удалить</button>`}
        <button type="submit" class="btn btn--primary btn--grow" disabled=${!valid}>${editing ? 'Сохранить' : 'Записать'}</button>
      </div>
    </form>
  <//>`;
}
