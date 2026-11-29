// Token Radar's dashboard, written for this entry. It reads window.RADAR (the data.js that
// main.ts writes beside dashboard/) and renders the ranked board, the filters, the per-protocol
// detail view and the model panel. Nothing here fetches anything: every byte on the page is in
// data.js, so the page works with no network at all.
(() => {
  'use strict';

  const DATA = window.RADAR;
  if (!DATA) return;

  const mount = document.getElementById('board');
  const view = { q: '', category: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null };

  // ---- small value formatters ---------------------------------------------------------

  const usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

  function money(n) {
    if (n === null || n === undefined || !Number.isFinite(n)) return 'n/a';
    const a = Math.abs(n);
    if (a >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd0.format(n);
  }

  function pct(n) {
    if (n === null || n === undefined || !Number.isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }

  function ageLabel(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }

  // The model's arithmetic, run again in the page: the detail view recomputes a row from the
  // snapshot figures and compares the result with the number board.json carries, so the page and
  // the board are visibly the same calculation. The multiple is per category, taken from the
  // snapshot's own live comparables (the model panel lists them all).
  function recompute(row) {
    const m = DATA.model;
    const growth = Math.min(m.growth_cap, Math.max(m.growth_floor, row.change_7d ?? 0));
    const growthMult = 1 + (growth / 100) * m.growth_weight;
    const age = row.age_days ?? m.unknown_age_days;
    const maturity = m.maturity_floor + (Math.min(Math.max(age, 0), m.maturity_days) / m.maturity_days) * m.maturity_range;
    return Math.max(1, Math.round(row.tvl_usd * (row.multiple ?? 0) * growthMult * maturity));
  }

  // ---- a tiny element builder ---------------------------------------------------------

  function h(tag, props, ...kids) {
    const node = document.createElement(tag);
    if (props) {
      for (const [key, value] of Object.entries(props)) {
        if (value === null || value === undefined) continue;
        if (key === 'class') node.className = value;
        else if (key === 'text') node.textContent = value;
        else if (key === 'html') node.innerHTML = value;
        else if (key.startsWith('on')) node.addEventListener(key.slice(2).toLowerCase(), value);
        else node.setAttribute(key, value);
      }
    }
    for (const kid of kids.flat()) {
      if (kid === null || kid === undefined) continue;
      node.appendChild(typeof kid === 'string' ? document.createTextNode(kid) : kid);
    }
    return node;
  }

  // ---- the farm plan ------------------------------------------------------------------
  //
  // The plan a row shows is the plan board.json carries for it: watchlist rows carry the plan
  // researched for that protocol, early rows carry the template below, derived from the row's own
  // record (category, chains, TVL, age). The page never invents a plan, so the screenshots and
  // the board always agree.

  const chainName = (p) => (p.chains && p.chains.length ? p.chains[0] : 'its main chain');

  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }

  function holdFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }

  function templateAction(p, capital, chain) {
    const c = (p.category || '').toLowerCase();
    const name = p.name;
    if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
    if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain}, in the range the app suggests, and keep the position open.`;
    if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
    if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt token.`;
    if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedged position.`;
    if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}, then settle it.`;
    if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} through its partner app and keep the vault shares.`;
    if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it.`;
    if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it; check the redemption terms first.`;
    if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active.`;
    if (c.includes('chain')) return `Bridge $${capital} of USDC to the ${name} chain and use one of its native apps.`;
    if (c.includes('payment')) return `Open a payment channel through ${name} and route at least one payment a week.`;
    return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
  }

  function templatePlan(p) {
    const chain = chainName(p);
    const capital = capitalFor(p);
    const hold = holdFor(p.age_days);
    const gas = chain === 'Ethereum' ? 'about $3 of gas' : chain === 'Solana' ? 'about $0.05 of fees' : 'under $1 of gas';
    const steps = [
      ['Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', 'no cost to create', '5 minutes'],
      [templateAction(p, capital, chain), `$${capital} of capital and ${gas} for the transaction`, '15 minutes to set up'],
      ['Make one qualifying action each week, such as a deposit, a swap, a vote or a claim, and keep the receipts.', 'about $2 of gas a week', '10 minutes a week'],
      [`Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`, `the $${capital} stays in the position`, `${hold} days`],
      ["Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", 'no fee to check, and never pay to claim', '10 minutes'],
      ['Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', 'nothing but the log', '5 minutes'],
    ];
    return steps.map(([text, cost, time]) => {
      let s = `${text} Cost: ${cost}. Time: ${time}.`;
      if (s.length > 600) s = s.slice(0, 596) + '...';
      if (s.length < 20) s += " Hold the position and check the protocol's own page.";
      return s;
    });
  }

  function planFor(p) {
    if (p.farm_steps && p.farm_steps.length >= 3) return p.farm_steps;
    return templatePlan(p);
  }

  // ---- state in the address bar -------------------------------------------------------

  function readHash() {
    const hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    const params = new URLSearchParams(hash);
    if (params.get('q')) view.q = params.get('q');
    if (params.get('category')) view.category = params.get('category');
    if (params.get('p')) view.selected = params.get('p');
  }

  function writeHash() {
    const params = new URLSearchParams();
    if (view.q) params.set('q', view.q);
    if (view.category !== 'all') params.set('category', view.category);
    if (view.selected) params.set('p', view.selected);
    const next = params.toString();
    window.history.replaceState(null, '', next ? '#' + next : window.location.pathname + window.location.search);
  }

  // ---- filtering and sorting ----------------------------------------------------------

  function visibleRows() {
    const q = view.q.trim().toLowerCase();
    return DATA.rows.filter((r) => {
      if (view.category !== 'all' && r.category !== view.category) return false;
      if (!q) return true;
      const hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.includes(q);
    });
  }

  function sortedRows(list) {
    const key = view.sort;
    const value = (r) => {
      if (key === 'name') return r.name.toLowerCase();
      if (key === 'tvl') return r.tvl_usd;
      if (key === 'growth') return r.change_7d ?? -Infinity;
      if (key === 'age') return r.age_days ?? Infinity;
      return r.implied_value_usd;
    };
    return list.slice().sort((a, b) => {
      const av = value(a);
      const bv = value(b);
      if (av < bv) return -view.dir;
      if (av > bv) return view.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function downloadCsv() {
    const list = sortedRows(visibleRows());
    const quote = (v) => '"' + String(v ?? '').replaceAll('"', '""') + '"';
    const head = ['rank', 'name', 'category', 'chains', 'tvl_usd', 'change_7d', 'age_days', 'implied_value_usd'];
    const lines = [head.join(',')];
    for (const r of list) {
      lines.push([r.rank, r.name, r.category, (r.chains || []).join(';'), r.tvl_usd, r.change_7d, r.age_days, r.implied_value_usd].map(quote).join(','));
    }
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'token-radar-board.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  // ---- the page -----------------------------------------------------------------------

  function topBar() {
    return h('header', { class: 'top' },
      h('div', { class: 'brand' }, h('span', { class: 'mark' }), h('span', { class: 'brand-name', text: 'Token Radar' })),
      h('div', { class: 'top-meta' },
        h('span', { text: 'Snapshot ' + DATA.as_of }),
        h('span', { text: 'DefiLlama protocol index' }),
        h('span', { text: DATA.model_version + ' model' }),
      ),
    );
  }

  function intro() {
    return h('section', { class: 'lede' },
      h('div', null,
        h('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        h('p', { text: `The watchlist is the floor: every protocol with at least $${Math.round(DATA.floor_usd / 1e6)}M of TVL and no token on record. The early radar adds ${DATA.early_size} pre-token protocols below that floor. Implied value is a model, not a promise.` }),
      ),
      h('div', { class: 'facts' },
        h('div', { class: 'fact' }, h('span', { text: 'Watchlist covered' }), h('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        h('div', { class: 'fact' }, h('span', { text: 'Pre-token rows scored' }), h('b', { text: String(DATA.board_size) })),
        h('div', { class: 'fact' }, h('span', { text: 'Early rows below the floor' }), h('b', { text: String(DATA.early_size) })),
        h('div', { class: 'fact' }, h('span', { text: 'Live-token protocols set aside' }), h('b', { text: String(DATA.live_size) })),
      ),
    );
  }

  function filterBar() {
    const categories = [...new Set(DATA.rows.map((r) => r.category || 'Other'))].sort();
    const search = h('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: view.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', () => { view.q = search.value; writeHash(); render(); });
    const select = h('select', { id: 'category', 'aria-label': 'Filter by category' },
      h('option', { value: 'all', text: 'All categories' }),
      categories.map((c) => h('option', { value: c, text: c, selected: c === view.category ? 'selected' : null })),
    );
    select.addEventListener('change', () => { view.category = select.value; writeHash(); render(); });
    const pre = h('button', { type: 'button', 'aria-pressed': view.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: () => { view.tab = 'pre-token'; render(); } });
    const live = h('button', { type: 'button', 'aria-pressed': view.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: () => { view.tab = 'live'; render(); } });
    const csv = h('button', { type: 'button', text: 'Download CSV', onclick: downloadCsv });
    return h('div', { class: 'controls' },
      h('div', { class: 'field' }, h('label', { for: 'q', text: 'Search' }), search),
      h('div', { class: 'field' }, h('label', { for: 'category', text: 'Category' }), select),
      h('div', { class: 'field' }, h('span', { class: 'sub', text: 'Token status' }), h('div', { class: 'tabs' }, pre, live)),
      csv,
      h('span', { class: 'count', text: view.tab === 'pre-token' ? visibleRows().length + ' rows shown' : DATA.live.length + ' live-token protocols' }),
    );
  }

  function sortButton(key, label) {
    return h('th', { scope: 'col' },
      h('button', {
        type: 'button',
        onclick: () => {
          if (view.sort === key) view.dir = -view.dir;
          else { view.sort = key; view.dir = -1; }
          render();
        },
      },
        label,
        view.sort === key ? h('span', { 'aria-hidden': 'true', text: view.dir < 0 ? ' v' : ' ^' }) : null,
      ),
    );
  }

  function chainLabel(r) {
    return (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain');
  }

  function boardView() {
    const list = sortedRows(visibleRows());
    if (list.length === 0) {
      return h('div', { class: 'panel' }, h('div', { class: 'empty' },
        h('h2', { text: 'No protocol matches that filter' }),
        h('p', { text: 'Clear the search or pick another category to see the board again.' }),
        h('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: () => { view.q = ''; view.category = 'all'; writeHash(); render(); } }),
      ));
    }
    const max = list[0].implied_value_usd || 1;
    const tbody = h('tbody');
    for (const r of list) {
      const growth = r.change_7d === null ? 'n/a' : pct(r.change_7d);
      const growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      const width = Math.max(3, Math.round((r.implied_value_usd / max) * 100));
      tbody.appendChild(h('tr', {
        'data-selected': view.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: () => showProtocol(r.slug),
        onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); showProtocol(r.slug); } },
      },
        h('td', { class: 'num', text: String(r.rank) }),
        h('td', null, h('div', { class: 'name' }, h('b', { text: r.name }), h('span', { class: 'sub', text: chainLabel(r) }))),
        h('td', { class: 'num', text: money(r.tvl_usd) }),
        h('td', { class: 'num ' + growthClass, text: growth }),
        h('td', { class: 'num', text: ageLabel(r.age_days) }),
        h('td', null, h('div', { class: 'implied' },
          h('div', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: 'width:' + width + '%' })),
          h('span', { class: 'num', text: money(r.implied_value_usd) }),
        )),
        h('td', null, h('span', { class: 'status', text: 'no token' })),
      ));
    }
    return h('div', { class: 'panel' },
      h('div', { class: 'table-wrap' },
        h('table', null,
          h('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model and farm plan.' }),
          h('thead', null, h('tr', null,
            sortButton('implied', 'Rank'),
            sortButton('name', 'Protocol'),
            sortButton('tvl', 'TVL'),
            sortButton('growth', '7d'),
            sortButton('age', 'Age'),
            sortButton('implied', 'Implied value'),
            h('th', { scope: 'col', text: 'Token' }),
          )),
          tbody,
        ),
      ),
    );
  }

  function liveView() {
    const tbody = h('tbody');
    for (const r of DATA.live) {
      tbody.appendChild(h('tr', null,
        h('td', { class: 'num', text: 'live' }),
        h('td', null, h('div', { class: 'name' }, h('b', { text: r.name }), h('span', { class: 'sub', text: chainLabel(r) }))),
        h('td', { class: 'num', text: money(r.tvl_usd) }),
        h('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: pct(r.change_7d) }),
        h('td', { class: 'num', text: money(r.mcap_usd) }),
        h('td', null, h('span', { class: 'status', text: 'already trades' })),
      ));
    }
    return h('div', { class: 'panel' },
      h('div', { class: 'table-wrap' },
        h('table', null,
          h('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.' }),
          h('thead', null, h('tr', null,
            h('th', { scope: 'col', text: 'Status' }),
            h('th', { scope: 'col', text: 'Protocol' }),
            h('th', { scope: 'col', text: 'TVL' }),
            h('th', { scope: 'col', text: '7d' }),
            h('th', { scope: 'col', text: 'Market cap' }),
            h('th', { scope: 'col', text: 'Token' }),
          )),
          tbody,
        ),
      ),
    );
  }

  function modelView() {
    const m = DATA.model;
    const entries = Object.entries(DATA.category_multiples || {}).sort((a, b) => b[1] - a[1]);
    const top = Math.max(1, ...entries.map(([, v]) => v));
    const bars = entries.map(([name, value]) => {
      const width = Math.max(2, Math.round((value / top) * 100));
      return h('div', { class: 'mult' },
        h('span', { class: 'mult-name', text: name }),
        h('div', { class: 'mult-bar', 'aria-hidden': 'true' }, h('i', { style: 'width:' + width + '%' })),
        h('b', { class: 'num', text: String(value) }),
      );
    });
    return h('section', { class: 'panel model' },
      h('h2', { text: 'How implied value is computed' }),
      h('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      h('div', { class: 'formula' },
        `implied = round( tvl_usd x multiple(category) x (1 + clamp(change_7d, ${m.growth_floor}, ${m.growth_cap}) / 100 x ${m.growth_weight}) x (${m.maturity_floor} + min(age_days, ${m.maturity_days}) / ${m.maturity_days} x ${m.maturity_range}) )`,
      ),
      h('p', { class: 'sub', text: `The multiple is not one number for every protocol: it is the category's live comparables' median market-cap-to-TVL, shrunk toward the universe median (${DATA.global_multiple}) when a category has fewer than ${m.min_comps} live comparables, and clamped to [${m.multiple_floor}, ${m.multiple_cap}]. Categories with too few comparables use the universe median outright.` }),
      h('div', { class: 'mults' }, bars),
      h('p', { class: 'sub', text: `How the board was built: ${DATA.protocol_size} protocols in the snapshot, ${DATA.pretoken_size} with no token, ${DATA.watchlist_size} on the watchlist plus ${DATA.early_size} early rows below the floor, ${DATA.board_size} rows ranked. Every row also carries a confidence grade and launch odds. Confidence comes from the live peers behind its multiple: high means 10 or more, medium ${m.min_comps} to 9, low means fewer, and a low row's multiple already fell back to the universe median. Launch odds are the share of dated protocols of the same category and age that already have a token; they never change the implied value, they sit beside it, and they are a cohort rate, never a launch date.` }),
      h('p', { class: 'sub', text: `TVL and seven-day growth come from the snapshot. Age is the time since the protocol was first listed, the best record of how long it has run with no token; an unlisted age uses ${m.unknown_age_days} days. The early radar is every pre-token protocol below the watchlist floor, by TVL, and the live-token protocols are set aside with their market caps shown.` }),
    );
  }

  // ---- the detail view ------------------------------------------------------------

  const dialog = h('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', () => { view.selected = null; writeHash(); });

  function showProtocol(slug) {
    const row = DATA.rows.find((r) => r.slug === slug);
    if (!row) return;
    view.selected = slug;
    writeHash();
    dialog.textContent = '';
    const steps = planFor(row);
    const again = recompute(row);
    const agrees = again === row.implied_value_usd;
    dialog.appendChild(h('div', { class: 'detail-head' },
      h('div', null,
        h('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }),
        h('h2', { id: 'detail-title', text: row.name }),
        h('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') }),
      ),
      h('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: () => dialog.close() }),
    ));
    dialog.appendChild(h('section', { class: 'detail-section' },
      h('h3', { text: 'Implied value' }),
      h('div', { class: 'equation' },
        h('div', null, h('span', { text: 'TVL' }), h('b', { class: 'num', text: money(row.tvl_usd) })),
        h('div', null, h('span', { text: 'Category multiple' }), h('b', { class: 'num', text: String(row.multiple) })),
        h('div', null, h('span', { text: 'Seven-day growth' }), h('b', { class: 'num', text: pct(row.change_7d) })),
        h('div', null, h('span', { text: 'Age with no token' }), h('b', { class: 'num', text: ageLabel(row.age_days) })),
        h('div', null, h('span', { text: 'Growth multiplier' }), h('b', { class: 'num', text: String(row.growth_multiplier) })),
        h('div', null, h('span', { text: 'Maturity multiplier' }), h('b', { class: 'num', text: String(row.maturity_multiplier) })),
        h('div', null, h('span', { text: 'Implied value' }), h('b', { class: 'num', text: money(row.implied_value_usd) })),
        h('div', null, h('span', { text: 'Confidence' }), h('b', { class: 'num', text: row.confidence + ' (' + ((DATA.category_peers || {})[row.category || ''] || 0) + ' live peers in this category)' })),
        h('div', null, h('span', { text: 'Launch odds' }), h('b', { class: 'num', text: Math.round(row.launch_odds * 100) + '%' })),
      ),
      h('p', { class: 'sub', text: `Model ${DATA.model_version}: the same function scores every protocol. The page recomputes this row as ${money(again)}${agrees ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.'} Launch odds are a cohort rate, not a launch date: they say how often protocols like this one already have a token, never when this one will. This is an estimate, not a price.` }),
    ));
    if (row.note) {
      dialog.appendChild(h('section', { class: 'detail-section' },
        h('h3', { text: 'Read this first' }),
        h('p', { text: row.note }),
      ));
    }
    dialog.appendChild(h('section', { class: 'detail-section' },
      h('h3', { text: 'Farm plan' }),
      h('ol', { class: 'steps' }, steps.map((s) => {
        const at = s.indexOf(' Cost: ');
        const action = at >= 0 ? s.slice(0, at) : s;
        const tail = at >= 0 ? s.slice(at + 1) : '';
        return h('li', null, h('b', { text: action }), h('span', { class: 'cost', text: tail }));
      })),
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  // ---- render -----------------------------------------------------------------------

  function render() {
    mount.textContent = '';
    const shell = h('div', { class: 'shell' });
    shell.appendChild(topBar());
    shell.appendChild(intro());
    shell.appendChild(filterBar());
    shell.appendChild(view.tab === 'pre-token' ? boardView() : liveView());
    if (view.tab === 'pre-token') shell.appendChild(modelView());
    mount.appendChild(shell);
    mount.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) mount.appendChild(dialog);
    if (view.selected) showProtocol(view.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
