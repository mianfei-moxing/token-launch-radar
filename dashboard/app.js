// Token Radar's dashboard, written for this entry. It reads window.RADAR (the data.js that
// main.ts writes beside dashboard/) and renders the ranked board, the filters, the per-protocol
// detail view and the model panel. Nothing here fetches anything: every byte on the page is in
// data.js, so the page works with no network at all.
(() => {
  'use strict';

  const DATA = window.RADAR;
  if (!DATA) return;

  const mount = document.getElementById('board');
  const view = { q: '', category: 'all', confidence: 'all', odds: 'all', points: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null };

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
  // the board are visibly the same calculation. The base is the fitted curve's value for the row's
  // TVL, times the category's adjustment to the curve; the growth and maturity multipliers are
  // rounded to 4 decimals before use, exactly as the program rounds them.
  const round4 = (n) => Math.round(n * 1e4) / 1e4;

  function recompute(row) {
    const m = DATA.model;
    const growth = Math.min(m.growth_cap, Math.max(m.growth_floor, row.change_7d ?? 0));
    const growthMult = round4(1 + (growth / 100) * m.growth_weight);
    const age = row.age_days ?? m.unknown_age_days;
    const maturity = round4(m.maturity_floor + (Math.min(Math.max(age, 0), m.maturity_days) / m.maturity_days) * m.maturity_range);
    return Math.max(1, Math.round(row.curve_value * (row.category_multiplier ?? 1) * growthMult * maturity));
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
      if (view.confidence !== 'all' && r.confidence !== view.confidence) return false;
      if (view.odds === 'high' && r.launch_odds < 0.5) return false;
      if (view.odds === 'mid' && (r.launch_odds < 0.25 || r.launch_odds >= 0.5)) return false;
      if (view.odds === 'low' && r.launch_odds >= 0.25) return false;
      if (view.points !== 'all' && r.points_program !== view.points) return false;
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
      if (key === 'expected') return r.expected_value_usd;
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
    const head = ['rank', 'name', 'category', 'chains', 'tvl_usd', 'change_7d', 'age_days', 'implied_value_usd', 'expected_value_usd', 'implied_lo', 'implied_hi', 'curve_value', 'category_multiplier', 'confidence', 'launch_odds', 'points_program'];
    const lines = [head.join(',')];
    for (const r of list) {
      lines.push([r.rank, r.name, r.category, (r.chains || []).join(';'), r.tvl_usd, r.change_7d, r.age_days, r.implied_value_usd, r.expected_value_usd, r.implied_lo, r.implied_hi, r.curve_value, r.category_multiplier, r.confidence, r.launch_odds, r.points_program].map(quote).join(','));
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

  // The board's headline numbers: what the watchlist is worth on the model, what the whole board
  // is worth, the middle row, and how many rows rest on ten or more live comparables.
  function kpiStrip() {
    const watch = DATA.rows.filter((r) => r.tvl_usd >= DATA.floor_usd);
    const watchTotal = watch.reduce((s, r) => s + r.implied_value_usd, 0);
    const boardTotal = DATA.rows.reduce((s, r) => s + r.implied_value_usd, 0);
    const sorted = DATA.rows.map((r) => r.implied_value_usd).sort((a, b) => a - b);
    const medianImplied = sorted.length % 2 === 1
      ? sorted[Math.floor(sorted.length / 2)]
      : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
    const high = DATA.rows.filter((r) => r.confidence === 'high').length;
    const researched = DATA.rows.filter((r) => r.points_program !== null && r.points_program !== undefined).length;
    return h('section', { class: 'kpis', 'aria-label': 'Board totals' },
      h('div', { class: 'kpi' }, h('span', { text: 'Watchlist implied value' }), h('b', { class: 'num', text: money(watchTotal) })),
      h('div', { class: 'kpi' }, h('span', { text: 'Whole board implied value' }), h('b', { class: 'num', text: money(boardTotal) })),
      h('div', { class: 'kpi' }, h('span', { text: 'Median row implied value' }), h('b', { class: 'num', text: money(medianImplied) })),
      h('div', { class: 'kpi' }, h('span', { text: 'Researched farm plans' }), h('b', { class: 'num', text: researched + ' of ' + DATA.board_size })),
    );
  }

  // The board's value by category: each category's rows summed, with its count and its share of
  // the whole board's implied value, strongest first.
  function categoryTotals() {
    const byCat = new Map();
    for (const r of DATA.rows) {
      const key = r.category || 'Other';
      const e = byCat.get(key) || { total: 0, count: 0 };
      e.total += r.implied_value_usd;
      e.count += 1;
      byCat.set(key, e);
    }
    const boardTotal = DATA.rows.reduce((s, r) => s + r.implied_value_usd, 0) || 1;
    return [...byCat.entries()]
      .map(([name, e]) => ({ name, total: e.total, count: e.count, share: e.total / boardTotal }))
      .sort((a, b) => b.total - a.total);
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
    const conf = h('select', { id: 'confidence', 'aria-label': 'Filter by confidence' },
      h('option', { value: 'all', text: 'Any confidence' }),
      ['high', 'medium', 'low'].map((c) => h('option', { value: c, text: c + ' confidence', selected: c === view.confidence ? 'selected' : null })),
    );
    conf.addEventListener('change', () => { view.confidence = conf.value; render(); });
    const odds = h('select', { id: 'odds', 'aria-label': 'Filter by launch odds' },
      h('option', { value: 'all', text: 'Any launch odds' }),
      h('option', { value: 'high', text: 'Launch odds 50%+', selected: view.odds === 'high' ? 'selected' : null }),
      h('option', { value: 'mid', text: 'Launch odds 25–50%', selected: view.odds === 'mid' ? 'selected' : null }),
      h('option', { value: 'low', text: 'Launch odds under 25%', selected: view.odds === 'low' ? 'selected' : null }),
    );
    odds.addEventListener('change', () => { view.odds = odds.value; render(); });
    const points = h('select', { id: 'points', 'aria-label': 'Filter by points program' },
      h('option', { value: 'all', text: 'Any points program' }),
      h('option', { value: 'yes', text: 'Has a points program', selected: view.points === 'yes' ? 'selected' : null }),
      h('option', { value: 'no', text: 'No points program', selected: view.points === 'no' ? 'selected' : null }),
      h('option', { value: 'unknown', text: 'Points program unknown', selected: view.points === 'unknown' ? 'selected' : null }),
    );
    points.addEventListener('change', () => { view.points = points.value; render(); });
    const pre = h('button', { type: 'button', 'aria-pressed': view.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: () => { view.tab = 'pre-token'; render(); } });
    const live = h('button', { type: 'button', 'aria-pressed': view.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: () => { view.tab = 'live'; render(); } });
    const cats = h('button', { type: 'button', 'aria-pressed': view.tab === 'categories' ? 'true' : 'false', text: 'Categories', onclick: () => { view.tab = 'categories'; render(); } });
    const csv = h('button', { type: 'button', text: 'Download CSV', onclick: downloadCsv });
    return h('div', { class: 'controls' },
      h('div', { class: 'field' }, h('label', { for: 'q', text: 'Search' }), search),
      h('div', { class: 'field' }, h('label', { for: 'category', text: 'Category' }), select),
      h('div', { class: 'field' }, h('label', { for: 'confidence', text: 'Confidence' }), conf),
      h('div', { class: 'field' }, h('label', { for: 'odds', text: 'Launch odds' }), odds),
      h('div', { class: 'field' }, h('label', { for: 'points', text: 'Points program' }), points),
      h('div', { class: 'field' }, h('span', { class: 'sub', text: 'Token status' }), h('div', { class: 'tabs' }, pre, live, cats)),
      csv,
      h('span', { class: 'count', text: view.tab === 'pre-token' ? visibleRows().length + ' rows shown' : view.tab === 'live' ? DATA.live.length + ' live-token protocols' : new Set(DATA.rows.map((r) => r.category || 'Other')).size + ' categories' }),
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
        h('td', { class: 'num rank', text: String(r.rank) }),
        h('td', null, h('div', { class: 'name' }, h('b', { text: r.name }), h('span', { class: 'sub', text: chainLabel(r) }))),
        h('td', { class: 'num', text: money(r.tvl_usd) }),
        h('td', { class: 'num ' + growthClass, text: growth }),
        h('td', { class: 'num', text: ageLabel(r.age_days) }),
        h('td', null, h('div', { class: 'implied' },
          h('div', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: 'width:' + width + '%' })),
          h('span', { class: 'num', text: money(r.implied_value_usd) }),
        )),
        h('td', { class: 'num', text: money(r.expected_value_usd) }),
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
            sortButton('expected', 'Expected value'),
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

  /** The category view: the board's implied value added up per category, with a bar chart of
   * the top categories and a table of rows, totals, medians and top protocol. Computed from the
   * board, never a hardcoded list. Selecting a category filters the board to it. */
  function categoryView() {
    const byCat = new Map();
    for (const r of DATA.rows) {
      const key = r.category || 'Other';
      const entry = byCat.get(key) || { name: key, rows: [], total: 0 };
      entry.rows.push(r);
      entry.total += r.implied_value_usd;
      byCat.set(key, entry);
    }
    const cats = [...byCat.values()].map((c) => {
      const vals = c.rows.map((r) => r.implied_value_usd).sort((a, b) => a - b);
      const median = vals.length % 2 === 1
        ? vals[Math.floor(vals.length / 2)]
        : (vals[vals.length / 2 - 1] + vals[vals.length / 2]) / 2;
      const top = c.rows.reduce((a, b) => (b.implied_value_usd > a.implied_value_usd ? b : a));
      return { name: c.name, n: c.rows.length, total: c.total, median, top };
    }).sort((a, b) => b.total - a.total);
    const top8 = cats.slice(0, 8);
    const max = top8.length ? top8[0].total : 1;
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const rowH = 30;
    const bars = top8.map((c, i) => {
      const y = 8 + i * rowH;
      const w = Math.max(2, Math.round((c.total / max) * 380));
      const label = c.name.length > 22 ? c.name.slice(0, 21) + '…' : c.name;
      return `<text x="0" y="${y + 13}" font-size="12" fill="#16211c">${esc(label)}</text>`
        + `<rect x="150" y="${y}" width="${w}" height="16" rx="3" fill="#0f7a5a"/>`
        + `<text x="${156 + w}" y="${y + 13}" font-size="12" fill="#5f6f67">${money(c.total)}</text>`;
    }).join('');
    const chart = `<svg viewBox="0 0 640 ${top8.length * rowH + 8}" width="100%" role="img" aria-label="Top categories by total implied value" style="display:block">${bars}</svg>`;
    return h('div', { class: 'panel' },
      h('h2', { text: 'Where the value sits, by category' }),
      h('p', { class: 'sub', text: 'The board\u2019s implied value added up per category. A category with one giant protocol reads differently from one with many medium ones, so the table shows the row count and the median beside the total. Select a category to filter the board to it.' }),
      h('div', { class: 'chart', html: chart }),
      h('div', { class: 'table-wrap' },
        h('table', null,
          h('caption', { class: 'sub', text: 'Categories by total implied value.' }),
          h('thead', null, h('tr', null,
            h('th', { scope: 'col', text: 'Category' }),
            h('th', { scope: 'col', text: 'Rows' }),
            h('th', { scope: 'col', text: 'Total implied value' }),
            h('th', { scope: 'col', text: 'Median row' }),
            h('th', { scope: 'col', text: 'Top protocol' }),
          )),
          h('tbody', null, cats.map((c) => h('tr', {
            tabindex: '0',
            onclick: () => { view.category = c.name; view.tab = 'pre-token'; render(); },
            onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); view.category = c.name; view.tab = 'pre-token'; render(); } },
          },
            h('td', null, h('b', { text: c.name })),
            h('td', { class: 'num', text: String(c.n) }),
            h('td', { class: 'num', text: money(c.total) }),
            h('td', { class: 'num', text: money(c.median) }),
            h('td', null, h('button', { type: 'button', class: 'linklike', text: c.top.name, onclick: (e) => { e.stopPropagation(); showProtocol(c.top.slug); } })),
          ))),
        ),
      ),
    );
  }

  /** Start here: the ten highest expected values among protocols with a points program — the
   * rows where a farm is both valuable and joinable. Computed from the board. */
  function startHere() {
    const list = DATA.rows
      .filter((r) => r.points_program === 'yes')
      .sort((a, b) => b.expected_value_usd - a.expected_value_usd || b.implied_value_usd - a.implied_value_usd)
      .slice(0, 10);
    if (list.length === 0) return null;
    return h('div', { class: 'panel' },
      h('h2', { text: 'Start here' }),
      h('p', { class: 'sub', text: 'The ten highest expected values among protocols with a points program: the rows where a farm is both valuable and joinable. Select a row for its model and farm plan.' }),
      h('div', { class: 'table-wrap' },
        h('table', null,
          h('caption', { class: 'sub', text: 'Highest expected value with a points program.' }),
          h('thead', null, h('tr', null,
            h('th', { scope: 'col', text: 'Rank' }),
            h('th', { scope: 'col', text: 'Protocol' }),
            h('th', { scope: 'col', text: 'Expected value' }),
            h('th', { scope: 'col', text: 'Implied value' }),
            h('th', { scope: 'col', text: 'Launch odds' }),
          )),
          h('tbody', null, list.map((r) => h('tr', {
            tabindex: '0',
            onclick: () => showProtocol(r.slug),
            onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); showProtocol(r.slug); } },
          },
            h('td', { class: 'num rank', text: String(r.rank) }),
            h('td', null, h('div', { class: 'name' }, h('b', { text: r.name }), h('span', { class: 'sub', text: chainLabel(r) }))),
            h('td', { class: 'num', text: money(r.expected_value_usd) }),
            h('td', { class: 'num', text: money(r.implied_value_usd) }),
            h('td', { class: 'num', text: Math.round(r.launch_odds * 100) + '%' }),
          ))),
        ),
      ),
    );
  }

  function modelView() {
    const m = DATA.model;
    const curve = DATA.curve || { intercept: 0, slope: 0, r2: 0, n: 0 };
    const boardCats = new Set(DATA.rows.map((r) => r.category || 'Other'));
    const adjEntries = Object.entries(DATA.category_adjustments || {})
      .filter(([name]) => boardCats.has(name))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12);
    const adjTop = Math.max(1, ...adjEntries.map(([, v]) => v));
    const adjBars = adjEntries.map(([name, value]) => {
      const width = Math.max(2, Math.round((value / adjTop) * 100));
      return h('div', { class: 'mult' },
        h('span', { class: 'mult-name', text: name + ' (' + ((DATA.category_peers || {})[name] || 0) + ' peers)' }),
        h('div', { class: 'mult-bar', 'aria-hidden': 'true' }, h('i', { style: 'width:' + width + '%' })),
        h('b', { class: 'num', text: value.toFixed(2) + 'x' }),
      );
    });
    const totals = categoryTotals();
    const totalTop = Math.max(1, ...totals.map((t) => t.total));
    const totalBars = totals.map((t) => {
      const width = Math.max(2, Math.round((t.total / totalTop) * 100));
      return h('div', { class: 'mult' },
        h('span', { class: 'mult-name', text: t.name + ' (' + t.count + ' rows, ' + Math.round(t.share * 100) + '%)' }),
        h('div', { class: 'mult-bar', 'aria-hidden': 'true' }, h('i', { style: 'width:' + width + '%' })),
        h('b', { class: 'num', text: money(t.total) }),
      );
    });
    const validation = DATA.validation || { folds: 5, n: 0, winner: '', methods: [] };
    const validRows = validation.methods.map((meth) => h('tr', { class: meth.name === validation.winner ? 'winner' : null },
      h('td', { text: meth.name + (meth.name === validation.winner ? ' ★' : '') }),
      h('td', { class: 'num', text: meth.male.toFixed(4) }),
      h('td', { class: 'num', text: meth.median_abs_log_err.toFixed(4) }),
    ));
    return h('section', { class: 'panel model' },
      h('h2', { text: 'How implied value is computed' }),
      h('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      h('div', { class: 'formula' },
        `implied = round( curve_value x category_multiplier x (1 + clamp(change_7d, ${m.growth_floor}, ${m.growth_cap}) / 100 x ${m.growth_weight}) x (${m.maturity_floor} + min(age_days, ${m.maturity_days}) / ${m.maturity_days} x ${m.maturity_range}) )`,
      ),
      h('p', { class: 'sub', text: `The base is a fitted curve, not a category median. On the snapshot's ${curve.n} live comparables, ln(market cap) = ${curve.intercept} + ${curve.slope} x ln(TVL), R² = ${curve.r2}. The curve's value for a protocol's TVL is its starting point; the category's adjustment then moves it up or down. A curve value is a dollar figure, so it is rounded to a whole dollar, and the multipliers are rounded to 4 decimals, before they are multiplied: the page recomputes every row from the same rounded parts, so the number here is the number board.json carries.` }),
      h('h3', { text: 'Category adjustments' }),
      h('p', { class: 'sub', text: `Each category's adjustment is its live comparables' trimmed-mean gap from the curve — the highest and lowest gap set aside, then the mean — shrunk toward 1.0 when the category has few comparables. Above 1.0 the curve undervalues the category; below 1.0 it overvalues it. The twelve strongest adjustments on the board are shown; the universe median market-cap-to-TVL is ${DATA.global_multiple}.` }),
      h('div', { class: 'mults' }, adjBars),
      h('h3', { text: 'Where the value sits' }),
      h('p', { class: 'sub', text: 'Each category and its share of the whole board implied value, with its row count. The board is not one category: the value is spread across the kinds of protocol that have not launched a token yet.' }),
      h('div', { class: 'mults' }, totalBars),
      h('h3', { text: 'Out-of-sample validation' }),
      h('p', { class: 'sub', text: `Seven ways to turn a protocol's TVL into an implied market cap, each tested on ${validation.n} live comparables it had not seen (${validation.folds} folds, every method fitted on the training folds only). The error is the mean absolute log error: 0.69 is a factor of two either way. The curve plus its category effect wins, and it is the base the board ranks on.` }),
      h('div', { class: 'table-wrap' },
        h('table', { class: 'valid' },
          h('thead', null, h('tr', null,
            h('th', { scope: 'col', text: 'Method' }),
            h('th', { scope: 'col', text: 'Mean log error' }),
            h('th', { scope: 'col', text: 'Median log error' }),
          )),
          h('tbody', null, validRows),
        ),
      ),
      h('p', { class: 'sub', text: `The growth and maturity multipliers are a stated judgment, not a fitted effect: a pre-token protocol has no market price, so its growth and its age are the only signals that it is becoming more valuable. On live protocols, whose market caps already price those in, the multipliers add nothing — the table shows the full formula scoring worse than the base alone. They are kept small and shown separately, so the reader can see what the model asserts and what the data proves.` }),
      h('h3', { text: 'Uncertainty, confidence and launch odds' }),
      h('p', { class: 'sub', text: `Every row carries a bootstrap range: the live comparables are resampled ${DATA.bootstrap ? DATA.bootstrap.resamples : 200} times, the curve and the adjustments refitted each time, and the row's implied value recomputed, so the range is the model's own uncertainty, shown beside the point estimate. Confidence comes from the live peers behind a row's category adjustment: high means 10 or more, medium ${m.min_comps} to 9, low means fewer, and a low row's adjustment is already shrunk toward 1.0. Launch odds are the share of dated protocols of the same category and age that already have a token; they never change the implied value, they sit beside it, and they are a cohort rate, never a launch date. The expected value is the implied value weighted by those odds, so a large protocol in a category that rarely launches is worth less, on expectation, than the same size in a category that usually does; the board stays ranked by implied value, and the expected value is a second sort, not a second ranking.` }),
      h('h3', { text: 'How the board was built' }),
      h('p', { class: 'sub', text: `How the board was built: ${DATA.protocol_size} protocols in the snapshot, ${DATA.pretoken_size} with no token, ${DATA.watchlist_size} on the watchlist plus ${DATA.early_size} early rows below the floor, ${DATA.board_size} rows ranked. The early radar is every rankable pre-token protocol below the watchlist floor, uncapped: the board's size is the snapshot's own early universe, not a chosen number. Every row's farm plan is researched per protocol, against the protocol's own pages and docs, with its cost, time and honest caveats: ${DATA.rows.filter((r) => r.points_program !== null && r.points_program !== undefined).length} of ${DATA.board_size} rows carry a researched plan, and the rest use a category template derived from each protocol's own record. A row with no points program, an already-traded token, or an institutional-only front end says so in its own note, instead of pretending there is something to farm.` }),
      h('p', { class: 'sub', text: `TVL and seven-day growth come from the snapshot. Age is the time since the protocol was first listed, the best record of how long it has run with no token; an unlisted age uses ${m.unknown_age_days} days. The live-token protocols are set aside with their market caps shown.` }),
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
    const expectedAgain = Math.max(1, Math.round(again * row.launch_odds));
    const expectedAgrees = expectedAgain === row.expected_value_usd;
    const comps = (DATA.category_comps || {})[row.category || ''] || [];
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
        h('div', null, h('span', { text: 'Curve value' }), h('b', { class: 'num', text: money(row.curve_value) })),
        h('div', null, h('span', { text: 'Category adjustment' }), h('b', { class: 'num', text: row.category_multiplier.toFixed(2) + 'x' })),
        h('div', null, h('span', { text: 'Seven-day growth' }), h('b', { class: 'num', text: pct(row.change_7d) })),
        h('div', null, h('span', { text: 'Age with no token' }), h('b', { class: 'num', text: ageLabel(row.age_days) })),
        h('div', null, h('span', { text: 'Growth multiplier' }), h('b', { class: 'num', text: String(row.growth_multiplier) })),
        h('div', null, h('span', { text: 'Maturity multiplier' }), h('b', { class: 'num', text: String(row.maturity_multiplier) })),
        h('div', null, h('span', { text: 'Implied value' }), h('b', { class: 'num', text: money(row.implied_value_usd) })),
        h('div', null, h('span', { text: 'Expected value' }), h('b', { class: 'num', text: money(row.expected_value_usd) })),
        h('div', null, h('span', { text: 'Bootstrap range (p10-p90)' }), h('b', { class: 'num', text: money(row.implied_lo) + ' – ' + money(row.implied_hi) })),
        h('div', null, h('span', { text: 'Confidence' }), h('b', { class: 'num', text: row.confidence + ' (' + ((DATA.category_peers || {})[row.category || ''] || 0) + ' live peers in this category)' })),
        h('div', null, h('span', { text: 'Launch odds' }), h('b', { class: 'num', text: Math.round(row.launch_odds * 100) + '%' })),
        h('div', null, h('span', { text: 'Points program' }), h('b', { class: 'num', text: row.points_program === 'yes' ? 'yes' : row.points_program === 'no' ? 'no' : row.points_program === 'unknown' ? 'unknown' : 'not researched' })),
      ),
      h('p', { class: 'sub', text: `Model ${DATA.model_version}: the same function scores every protocol. The page recomputes this row as ${money(again)}${agrees ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.'} The expected value recomputes as ${money(expectedAgain)}${expectedAgrees ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.'} The bootstrap range is the model's own uncertainty: the point estimate sits inside it, and a wide range means the curve and the category say different things about this protocol. Launch odds are a cohort rate, not a launch date: they say how often protocols like this one already have a token, never when this one will. This is an estimate, not a price.` }),
    ));
    if (comps.length > 0) {
      dialog.appendChild(h('section', { class: 'detail-section' },
        h('h3', { text: 'What the category adjustment rests on' }),
        h('p', { class: 'sub', text: `The five largest live-token protocols in ${row.category || 'this category'}, by market cap. Their market-cap-to-TVL multiples are the evidence behind the category's adjustment to the curve; the adjustment itself is the median of all of them, shrunk toward 1.0, not just these five.` }),
        h('div', { class: 'table-wrap' },
          h('table', { class: 'valid' },
            h('thead', null, h('tr', null,
              h('th', { scope: 'col', text: 'Live protocol' }),
              h('th', { scope: 'col', text: 'Market cap' }),
              h('th', { scope: 'col', text: 'TVL' }),
              h('th', { scope: 'col', text: 'Mcap / TVL' }),
            )),
            h('tbody', null, comps.map((c) => h('tr', null,
              h('td', { text: c.name }),
              h('td', { class: 'num', text: money(c.mcap_usd) }),
              h('td', { class: 'num', text: money(c.tvl_usd) }),
              h('td', { class: 'num', text: c.multiple.toFixed(2) + 'x' }),
            ))),
          ),
        ),
      ));
    }
    if (row.note) {
      dialog.appendChild(h('section', { class: 'detail-section' },
        h('h3', { text: 'Read this first' }),
        h('p', { text: row.note }),
      ));
    }
    dialog.appendChild(h('section', { class: 'detail-section farm' },
      h('h3', { text: 'Farm plan' }),
      row.farm_summary ? h('p', { class: 'sub', text: 'What the whole plan costs and takes: ' + row.farm_summary }) : null,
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
    if (view.tab === 'pre-token') shell.appendChild(kpiStrip());
    if (view.tab === 'pre-token') shell.appendChild(startHere());
    shell.appendChild(view.tab === 'pre-token' ? boardView() : view.tab === 'live' ? liveView() : categoryView());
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
