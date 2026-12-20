import { html, useState, useEffect } from '../lib/preact.js';

// Часы устройства, как и для даты бюджета. При возврате из фона сразу обновляем позу.
const evening = () => new Date().getHours() >= 20;

export function BudgetBot({ status }) {
  const [late, setLate] = useState(evening);
  useEffect(() => {
    const refresh = () => setLate(evening());
    const clock = setInterval(refresh, 60000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(clock);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  const happy = status === 'ok';
  const sad = status === 'over';
  const mood = happy && late ? 'party' : status;
  const light = happy ? '#66ffd6' : sad ? '#ff8b89' : '#ffcc66';

  return html`<svg class=${'bot bot--' + mood} viewBox="0 0 140 150" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="bot-pearl" x1="25%" x2="65%" y2="100%">
        <stop stop-color="#fff"/><stop offset=".46" stop-color="#ebf8ff"/>
        <stop offset=".86" stop-color="#9db5c6"/><stop offset="1" stop-color="#6e889c"/>
      </linearGradient>
      <linearGradient id="bot-glass" x2="25%" y2="100%">
        <stop stop-color="#3b5567"/><stop offset=".5" stop-color="#0b1c2a"/><stop offset="1" stop-color="#05131d"/>
      </linearGradient>
    </defs>
    <ellipse cx="70" cy="139" rx="33" ry="5" fill="#001b1c" opacity=".35"/>
    <g class="bot__float" fill="url(#bot-pearl)" stroke="#163945" stroke-width="1.5" stroke-linejoin="round">
      <path d="M47 86Q70 78 93 86L90 112Q87 134 70 134T50 117Z"/>
      <rect x="52" y="94" width="36" height="22" rx="11" fill="url(#bot-glass)"/>
      <path d="M70 111L63 104Q60 97 70 101Q80 97 77 104Z" fill=${light} stroke="none"/>
      <g class="bot__head">
        <path d="M70 32V16" stroke="#d7efff" stroke-width="4"/>
        <circle cx="70" cy="14" r="6" fill=${light}/>
        <circle cx="68" cy="12" r="2" fill="white" stroke="none"/>
        <rect x="13" y="46" width="114" height="32" rx="14"/>
        <rect x="21" y="25" width="98" height="67" rx="28"/>
        <rect x="29" y="34" width="82" height="50" rx="21" fill="url(#bot-glass)" stroke="#65808c" stroke-width="2"/>
        <path d="M37 50Q41 38 59 39" stroke="white" opacity=".28" fill="none" stroke-width="3" stroke-linecap="round"/>
        <g class="bot__eyes" stroke=${light} stroke-linecap="round" fill="none" stroke-width="5">
          ${happy ? html`<path d="M43 59Q49 46 55 59M84 59Q90 46 96 59"/>`
            : sad ? html`<path d="M42 59L56 52M83 52L97 59"/><path d="M47 63v3M91 63v3" stroke-width="7"/>`
            : html`<path d="M50 54v8M88 54v8" stroke-width="8"/><path d="M43 46l10 -3M85 43l10 3" stroke-width="3"/>`}
        </g>
        <path d=${happy ? 'M60 66Q70 79 80 66' : sad ? 'M61 75Q70 64 79 75' : 'M62 71l5 -3 5 3 5 -3'}
          stroke=${light} fill="none" stroke-width="4" stroke-linecap="round"/>
        ${sad && html`<path class="bot__tear" d="M41 66q-10 14 0 14t0-14" fill="#84ddff" stroke="none"/>`}
        ${happy && html`<path d="M43 68h6m42 0h6" stroke="#ffa4b4" stroke-width="4" stroke-linecap="round"/>`}
      </g>
      ${happy ? html`<g class="bot__wave">
        <path d="M91 98Q113 88 117 78" stroke="#405966" stroke-width="8" fill="none"/>
        <rect x="107" y="63" width="20" height="30" rx="10" transform="rotate(22 117 78)"/>
      </g><rect x="29" y="90" width="18" height="30" rx="9" transform="rotate(25 38 105)"/>`
      : html`<g class="bot__wallet">
        <path d="M42 97L82 89L101 97L98 125L48 132Z" fill="#c47b3f"/>
        <path d="M43 97L81 93L99 97L60 105Z" fill="#251916" stroke="#ffc384" stroke-width="2"/>
        <path d="M43 97L60 104L100 97L98 125L59 133L44 124Z" fill="#a55332"/>
        <path d="M60 105V132M66 109L95 104" stroke="#ffc88e" stroke-dasharray="3 3"/>
        <rect x="33" y="99" width="18" height="24" rx="9" transform="rotate(-24 42 111)"/>
        <rect x="90" y="101" width="18" height="24" rx="9" transform="rotate(24 99 113)"/>
      </g>`}
    </g>
    ${mood === 'party' && html`<path class="bot__stars" d="M21 7l3 9 9 3-9 3-3 9-3-9-9-3 9-3ZM118 10l2 6 6 2-6 2-2 6-2-6-6-2 6-2Z" fill="#ffef9d"/>`}
  </svg>`;
}
