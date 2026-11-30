// The token radar's model, v5 (radar-5): one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and adds
// every pre-token protocol below the watchlist floor the radar can rank: the early rows the radar
// exists to find, uncapped. A protocol is pre-token when its index entry records no token (no
// market cap, no CoinGecko id, no symbol); the snapshot's live-token protocols are kept apart and
// shown as the market's own values, never mixed into the ranked board.
//
// Implied value follows only from the snapshot's own figures, and every number in it is derived
// from the snapshot at run time, never hardcoded. The base is a fitted curve, not a category
// median: radar-2's category median was tested out of sample and lost to the curve (see
// validateModel), so radar-3, radar-4 and radar-5 rank on the curve plus the category's own effect:
//
//   ln(mcap) = intercept + slope x ln(TVL)   (median / L1 regression on the live comparables)
//   curve_value  = exp(intercept + slope x ln(TVL))
//   cat_mult     = exp(the category's trimmed-mean residual from the curve, shrunk toward 1)
//   growth       = clamp(change_7d, -60, 120) per cent
//   growth_mult  = 1 + (growth / 100) x GROWTH_WEIGHT
//   maturity     = 0.6 + min(age_days, 1095) / 1095 x 0.4   (age_days unknown: 365)
//   implied      = max(1, round(curve_value x cat_mult x growth_mult x maturity_mult))
//
// Radar-4 adds a second number beside the implied value: the expected value, the implied value
// weighted by the launch odds (the share of dated protocols like this one that already have a
// token). It is a reference column and a second sort, never the ranking: the board stays ranked by
// implied value, so one clean function of value decides the order while the reader can see what
// the value is worth once the chance of a launch is counted. The curve's own fit is reported
// (intercept, slope, R^2) and the model is validated out of sample in the dashboard: five folds,
// seven methods, the curve plus its category effect winning. Each row also carries a bootstrap
// p10-p90 range (200 resamples of the live comparables, a fixed seed, so the range is the same on
// every run), and the dashboard shows the live comparables behind each row's category adjustment.
// No protocol name is ever special-cased: the same function scores every row. Farm plans for the
// watchlist rows and for the thirty highest early rows are researched per protocol (see
// lib/farm-steps.json); the remaining early rows use category templates derived from the
// protocol's own record.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  shrink_k: number;
  multiple_floor: number;
  multiple_cap: number;
  min_comps: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.5,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.6,
  maturity_range: 0.4,
  maturity_days: 1095,
  unknown_age_days: 365,
  shrink_k: 4,
  multiple_floor: 0.05,
  multiple_cap: 1.0,
  min_comps: 3,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-5';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  /** The expected value: the implied value weighted by the launch odds, rounded to a whole
   * dollar. A reference column and a second sort, never the ranking: the board stays ranked by
   * implied value. */
  expected_value_usd: number;
  /** The bootstrap p10-p90 of the implied value: 200 resamples of the live comparables, refit
   * each time, a fixed seed. The range is the model's own uncertainty, shown beside the point
   * estimate, never multiplied into it. */
  implied_lo: number;
  implied_hi: number;
  /** How much the row's multiple rests on: the count of live comparables in its category. */
  confidence: 'high' | 'medium' | 'low';
  /** The share of dated protocols like this one that already have a token. Never multiplied into
   * the implied value: it is a second number, shown beside it, so the ranking stays one clean
   * function of value while the reader can see how often this kind of protocol launches. */
  launch_odds: number;
  model: {
    /** The fitted curve's value for this protocol's TVL, in dollars, rounded to a whole dollar. */
    curve_value: number;
    /** The category's adjustment to the curve, as a multiplier (1.0 = the curve as fitted). */
    category_multiplier: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
  note: string | null;
  /** Whether the protocol runs a points program a farmer can join (null when the row has no
   * researched plan). The dashboard filters on this. */
  points_program: 'yes' | 'no' | 'unknown' | null;
  /** What the whole farm plan costs and takes (total cost range, total active time, what is
   * needed), or null when the row has no summary. The detail view shows it above the steps. */
  farm_summary: string | null;
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  expected_value_usd: number;
  implied_lo: number;
  implied_hi: number;
  curve_value: number;
  category_multiplier: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  confidence: 'high' | 'medium' | 'low';
  launch_odds: number;
  farm_steps: string[];
  note: string | null;
  points_program: 'yes' | 'no' | 'unknown' | null;
  farm_summary: string | null;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  global_multiple: number;
  /** The fitted curve, as the dashboard states it: ln(mcap) = intercept + slope x ln(TVL). */
  curve: { intercept: number; slope: number; r2: number; n: number };
  /** The out-of-sample validation: five folds, seven methods, the winner named. */
  validation: { folds: number; n: number; winner: string; methods: { name: string; male: number; median_abs_log_err: number }[] };
  /** The bootstrap behind every row's range: how many resamples, and the fixed seed. */
  bootstrap: { resamples: number; seed: number };
  /** Each category's adjustment to the curve, as a multiplier (1.0 = the curve as fitted). */
  category_adjustments: Record<string, number>;
  /** The live comparables behind each category's adjustment: the five largest by market cap,
   * with their own multiple, so the detail view can show what an adjustment rests on. */
  category_comps: Record<string, { name: string; mcap_usd: number; tvl_usd: number; multiple: number }[]>;
  /** Live comparables behind each category's adjustment, so the page can say how much evidence a
   * row's adjustment rests on. */
  category_peers: Record<string, number>;
  protocol_size: number;
  pretoken_size: number;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The median of a list; deterministic for any length. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  if (n === 0) return NaN;
  const mid = Math.floor(n / 2);
  return n % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** The comparables the multiples are derived from: live-token protocols with a market cap and TVL. */
export interface CategoryStats {
  globalMedian: number;
  byCategory: Map<string, { n: number; median: number }>;
}

export function categoryStats(snapshot: Snapshot): CategoryStats {
  const live = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const globalMedian = median(live.map((p) => p.mcap_usd! / p.tvl_usd));
  const byCategory = new Map<string, { n: number; median: number }>();
  const grouped = new Map<string, number[]>();
  for (const p of live) {
    const key = p.category ?? '';
    const arr = grouped.get(key);
    if (arr === undefined) grouped.set(key, [p.mcap_usd! / p.tvl_usd]);
    else arr.push(p.mcap_usd! / p.tvl_usd);
  }
  for (const [key, values] of grouped) byCategory.set(key, { n: values.length, median: median(values) });
  return { globalMedian, byCategory };
}

/** A category's multiple: its comparables' median shrunk toward the universe median, or the universe
 * median when the category has too few comparables to trust. Clamped to the model's band. */
export function multipleFor(category: string | null, stats: CategoryStats, model: ModelConstants): number {
  const entry = category === null ? undefined : stats.byCategory.get(category);
  let m: number;
  if (entry === undefined || entry.n < model.min_comps) {
    m = stats.globalMedian;
  } else {
    m = (entry.n * entry.median + model.shrink_k * stats.globalMedian) / (entry.n + model.shrink_k);
  }
  return Math.max(model.multiple_floor, Math.min(model.multiple_cap, m));
}

/** The live comparables the curve and the multiples are fitted on: live-token protocols with a
 * market cap and TVL. The same set categoryStats uses. */
export function liveComps(snapshot: Snapshot): SnapshotProtocol[] {
  return snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
}

/** Ordinary least squares on two lists: the line y = a + b x, and its R^2. */
function ols(xs: number[], ys: number[]): { a: number; b: number; r2: number } {
  const n = xs.length;
  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const my = ys.reduce((s, v) => s + v, 0) / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i]! - mx;
    const dy = ys[i]! - my;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  const b = sxx === 0 ? 0 : sxy / sxx;
  const a = my - b * mx;
  const r2 = sxx === 0 || syy === 0 ? 0 : (sxy * sxy) / (sxx * syy);
  return { a, b, r2 };
}

/** The fitted curve: ln(mcap) = intercept + slope x ln(TVL), on the live comparables. The fit is
 * a median (L1) regression — iteratively reweighted least squares, a fixed 20 rounds from the
 * least-squares line — so one protocol with an extreme market cap cannot drag the line the way a
 * least-squares fit lets it. R² is the share of log-market-cap variance the line explains
 * (1 - residual sum of squares / total sum of squares), computed for this line. */
export interface CurveFit {
  intercept: number;
  slope: number;
  r2: number;
  n: number;
}

export function curveFit(live: SnapshotProtocol[]): CurveFit {
  const xs = live.map((p) => Math.log(p.tvl_usd));
  const ys = live.map((p) => Math.log(p.mcap_usd!));
  let { a, b } = ols(xs, ys);
  for (let it = 0; it < 20; it++) {
    const w = ys.map((y, i) => 1 / Math.max(0.05, Math.abs(y - (a + b * xs[i]!))));
    const sw = w.reduce((s, v) => s + v, 0);
    const mx = xs.reduce((s, x, i) => s + w[i]! * x, 0) / sw;
    const my = ys.reduce((s, y, i) => s + w[i]! * y, 0) / sw;
    let sxx = 0;
    let sxy = 0;
    for (let i = 0; i < xs.length; i++) {
      const dx = xs[i]! - mx;
      const dy = ys[i]! - my;
      sxx += w[i]! * dx * dx;
      sxy += w[i]! * dx * dy;
    }
    const nb = sxx === 0 ? b : sxy / sxx;
    b = nb;
    a = my - b * mx;
  }
  const my = ys.reduce((s, v) => s + v, 0) / ys.length;
  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < ys.length; i++) {
    ssRes += (ys[i]! - (a + b * xs[i]!)) ** 2;
    ssTot += (ys[i]! - my) ** 2;
  }
  return { intercept: a, slope: b, r2: ssTot === 0 ? 0 : 1 - ssRes / ssTot, n: live.length };
}

/** A category's adjustment to the curve: the trimmed mean of its live comparables' residuals
 * (ln actual mcap minus ln curve value), shrunk toward zero with the model's shrink_k, so a
 * category with one or two comparables barely moves the curve and a category with none leaves it
 * alone. Trimmed means the highest and lowest residual in the category are set aside before the
 * mean is taken (a category with two or fewer comparables uses all of them): a single extreme
 * protocol cannot drag its whole category the way a plain mean lets it, while the mean still
 * uses more of the category's evidence than a median. The five-fold test showed the trimmed mean
 * predicts best out of sample. Returned as a log adjustment; exponentiate it for the multiplier. */
export function categoryAdjustments(live: SnapshotProtocol[], fit: CurveFit, model: ModelConstants): Map<string, number> {
  const byCat = new Map<string, number[]>();
  for (const p of live) {
    const r = Math.log(p.mcap_usd!) - (fit.intercept + fit.slope * Math.log(p.tvl_usd));
    const arr = byCat.get(p.category ?? '');
    if (arr === undefined) byCat.set(p.category ?? '', [r]);
    else arr.push(r);
  }
  const adj = new Map<string, number>();
  for (const [cat, rs] of byCat) {
    const trimmed = rs.length <= 2 ? rs : [...rs].sort((a, b) => a - b).slice(1, -1);
    const meanRes = trimmed.reduce((s, v) => s + v, 0) / trimmed.length;
    adj.set(cat, (rs.length * meanRes) / (rs.length + model.shrink_k));
  }
  return adj;
}

/** The bootstrap's resample count and its fixed seed: the same seed on every run, so two runs of
 * the program write identical bytes. */
export const BOOTSTRAP_RESAMPLES = 200;
export const BOOTSTRAP_SEED = 20261130;

/** A deterministic generator (mulberry32): the bootstrap's resamples come from this seed and no
 * other source of randomness, so the ranges are reproducible. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One bootstrap resample of the live comparables: the same size, drawn with replacement. */
function resample(live: SnapshotProtocol[], rng: () => number): SnapshotProtocol[] {
  const out: SnapshotProtocol[] = [];
  for (let i = 0; i < live.length; i++) out.push(live[Math.floor(rng() * live.length)]!);
  return out;
}

/** The refitted models of every bootstrap resample: the curve and the category adjustments,
 * computed once and shared by every row's range, so the resampling is done once, not once per row. */
export function bootstrapSamples(
  live: SnapshotProtocol[],
  model: ModelConstants,
): { fit: CurveFit; adj: Map<string, number> }[] {
  const rng = mulberry32(BOOTSTRAP_SEED);
  const samples: { fit: CurveFit; adj: Map<string, number> }[] = [];
  for (let i = 0; i < BOOTSTRAP_RESAMPLES; i++) {
    const sample = resample(live, rng);
    const fit = curveFit(sample);
    samples.push({ fit, adj: categoryAdjustments(sample, fit, model) });
  }
  return samples;
}

/** The bootstrap p10-p90 of one protocol's implied value under the refitted models. */
export function bootstrapRange(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  samples: { fit: CurveFit; adj: Map<string, number> }[],
): { lo: number; hi: number } {
  const values = samples.map((s) => impliedValue(protocol, asOf, model, s.fit, s.adj).implied);
  values.sort((a, b) => a - b);
  const q = (t: number): number => values[Math.min(values.length - 1, Math.floor(t * values.length))]!;
  return { lo: q(0.1), hi: q(0.9) };
}

/** One method's out-of-sample error: the mean absolute log error, and its median, over the held-out
 * comparables. A log error of 0.69 is a factor of two either way. */
export interface ValidationMethod {
  name: string;
  male: number;
  median_abs_log_err: number;
}

/** The model's out-of-sample validation: five folds over the live comparables, seven methods, the
 * winner the one with the lowest mean absolute log error. The folds are deterministic (comparables
 * sorted by slug, fold = index mod 5) and every method is fitted on the training folds only, so the
 * numbers are an honest test of what each method would have predicted for a protocol it had not seen. */
export interface Validation {
  folds: number;
  n: number;
  winner: string;
  methods: ValidationMethod[];
}

const VALIDATION_FOLDS = 5;

export function validateModel(snapshot: Snapshot, model: ModelConstants): Validation {
  const live = liveComps(snapshot).sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  const names = [
    'global median',
    'category median',
    'fitted curve',
    'curve + category',
    'blend',
    'category median, full',
    'curve + category, full',
  ];
  const errs = new Map<string, number[]>();
  for (const name of names) errs.set(name, []);
  for (let f = 0; f < VALIDATION_FOLDS; f++) {
    const test = live.filter((_, i) => i % VALIDATION_FOLDS === f);
    const train = live.filter((_, i) => i % VALIDATION_FOLDS !== f);
    const trainSnap: Snapshot = { ...snapshot, protocols: train };
    const stats = categoryStats(trainSnap);
    const fit = curveFit(train);
    const adj = categoryAdjustments(train, fit, model);
    for (const p of test) {
      const actual = Math.log(p.mcap_usd!);
      const predGlobal = Math.log(p.tvl_usd * stats.globalMedian);
      const predMedian = Math.log(p.tvl_usd * multipleFor(p.category, stats, model));
      const predCurve = fit.intercept + fit.slope * Math.log(p.tvl_usd);
      const predCurveCat = predCurve + (adj.get(p.category ?? '') ?? 0);
      const predBlend = (predMedian + predCurve) / 2;
      // The growth and maturity multipliers the board applies, as a log shift.
      const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, finite(p.change_7d, 0)));
      const growthMult = 1 + (growthPct / 100) * model.growth_weight;
      const age = ageDays(snapshot.as_of, p.listed_at);
      const ageForModel = age ?? model.unknown_age_days;
      const maturityMult =
        model.maturity_floor +
        (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
      const gm = Math.log(growthMult * maturityMult);
      const preds: Record<string, number> = {
        'global median': predGlobal,
        'category median': predMedian,
        'fitted curve': predCurve,
        'curve + category': predCurveCat,
        blend: predBlend,
        'category median, full': predMedian + gm,
        'curve + category, full': predCurveCat + gm,
      };
      for (const name of names) errs.get(name)!.push(Math.abs(preds[name]! - actual));
    }
  }
  const methods: ValidationMethod[] = names.map((name) => {
    const e = errs.get(name)!.slice().sort((a, b) => a - b);
    const male = e.reduce((s, v) => s + v, 0) / e.length;
    return { name, male: round4(male), median_abs_log_err: round4(e[Math.floor(e.length / 2)]!) };
  });
  const winner = methods.reduce((best, m) => (m.male < best.male ? m : best), methods[0]!).name;
  return { folds: VALIDATION_FOLDS, n: live.length, winner, methods };
}

const round3 = (n: number): number => Math.round(n * 1e3) / 1e3;

/** How much a row's multiple rests on, from the count of live comparables in its category: ten or
 * more peers is high, the minimum the model trusts is medium, anything thinner is low and its
 * multiple already fell back to the universe median. */
export function confidenceFor(n: number, minComps: number): 'high' | 'medium' | 'low' {
  if (n >= 10) return 'high';
  if (n >= minComps) return 'medium';
  return 'low';
}

/** The age buckets the launch-odds cohort is cut by, in days. */
const AGE_BUCKETS = [180, 365, 730, 1100];

/** Which bucket an age falls in, or -1 when the age is unknown. */
function ageBucket(age: number | null): number {
  if (age === null) return -1;
  for (let i = 0; i < AGE_BUCKETS.length; i++) if (age <= AGE_BUCKETS[i]!) return i;
  return AGE_BUCKETS.length;
}

/** The cohort table behind launch odds: for a category and an age, the share of dated protocols
 * like it that already have a token. */
export interface LaunchOddsTable {
  oddsFor(category: string | null, age: number | null): number;
}

/** Build the cohort table from the snapshot's own figures. Dated protocols only; exchanges and
 * versioned pools are a different kind and are left out, the same exclusion the board's
 * rankability rule uses. A cell with fewer than five protocols falls back to its age bucket's
 * rate, and a thin bucket falls back to the whole snapshot's rate, so no row ever shows a rate
 * computed from one or two protocols. */
export function launchOdds(snapshot: Snapshot): LaunchOddsTable {
  const dated = snapshot.protocols.filter((p) => p.listed_at !== null && p.category !== 'CEX' && !VERSIONED.test(p.name));
  const cell = new Map<string, [number, number]>();
  const bucket = new Map<number, [number, number]>();
  let globalLive = 0;
  let globalTotal = 0;
  for (const p of dated) {
    const age = ageDays(snapshot.as_of, p.listed_at);
    const b = ageBucket(age);
    if (b < 0) continue;
    const live = isPreToken(p) ? 0 : 1;
    const key = `${p.category ?? ''}|${b}`;
    const c = cell.get(key) ?? [0, 0];
    c[0] += live;
    c[1] += 1;
    cell.set(key, c);
    const bt = bucket.get(b) ?? [0, 0];
    bt[0] += live;
    bt[1] += 1;
    bucket.set(b, bt);
    globalLive += live;
    globalTotal += 1;
  }
  const global = globalTotal === 0 ? 0.5 : globalLive / globalTotal;
  return {
    oddsFor(category, age) {
      const b = ageBucket(age);
      if (b < 0) return round3(global);
      const c = cell.get(`${category ?? ''}|${b}`);
      if (c !== undefined && c[1] >= 5) return round3(c[0] / c[1]);
      const bt = bucket.get(b);
      if (bt !== undefined && bt[1] >= 5) return round3(bt[0] / bt[1]);
      return round3(global);
    },
  };
}

/** The curve value, the category adjustment and the implied value one protocol gets under `model`.
 * The curve value is rounded to a whole dollar and the multipliers to 4 decimals before they are
 * used, so the dashboard (which reads the rounded components from data.js) recomputes exactly the
 * number board.json carries. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  fit: CurveFit,
  adj: Map<string, number>,
): {
  implied: number;
  curveValue: number;
  categoryMultiplier: number;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  age: number | null;
} {
  const age = ageDays(asOf, protocol.listed_at);
  const curveValue =
    protocol.tvl_usd > 0
      ? Math.max(1, Math.round(Math.exp(fit.intercept + fit.slope * Math.log(protocol.tvl_usd))))
      : 1;
  const categoryMultiplier = round4(Math.exp(adj.get(protocol.category ?? '') ?? 0));
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = round4(1 + (growthPct / 100) * model.growth_weight);
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = round4(
    model.maturity_floor +
      (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range,
  );
  const implied = Math.max(1, Math.round(curveValue * categoryMultiplier * growthMult * maturityMult));
  return { implied, curveValue, categoryMultiplier, growthPct, growthMult, maturityMult, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

import { readFileSync } from 'node:fs';

/** One researched protocol's farm plan, as the research file records it. */
interface ResearchedPlan {
  slug: string;
  name: string;
  steps: string[];
  notes: string | null;
  /** Whether the protocol runs a points program a farmer can join. The watchlist file records
   * this as a sentence; the early files record "yes" | "no" | "unknown". pointsProgram() normalises it. */
  points_program?: string;
  /** A short summary of what the whole farm plan costs and takes (total cost range, total active
   * time, what is needed), written by the research session. Only the top rows carry one. */
  farm_summary?: string;
}

/**
 * The research file: the researched protocols' farm plans, each researched by hand against the
 * protocol's own pages and docs, with its cost, time and honest caveats. Loaded at run time so the
 * program never carries a hardcoded list of names; the file is the research session's own record.
 */
function loadResearchedPlans(): Map<string, ResearchedPlan> {
  const raw = readFileSync(new URL('./farm-steps.json', import.meta.url), 'utf8');
  const doc = JSON.parse(raw) as { protocols: ResearchedPlan[] };
  return new Map(doc.protocols.map((p) => [p.slug, p]));
}

const RESEARCHED = loadResearchedPlans();

/** Whether the research file holds a researched farm plan for this slug. */
export function hasResearchedPlan(slug: string): boolean {
  return RESEARCHED.has(slug);
}

/** A row's points-program status, normalised from the research file's wording: "yes" when the
 * protocol runs a points program a farmer can join, "no" when it does not, "unknown" when the
 * research could not establish it, null when the row has no researched plan at all. */
export function pointsProgram(slug: string): 'yes' | 'no' | 'unknown' | null {
  const raw = RESEARCHED.get(slug)?.points_program;
  if (raw === undefined || raw === null) return null;
  const s = raw.trim().toLowerCase();
  if (s.startsWith('yes')) return 'yes';
  if (s.startsWith('no')) return 'no';
  if (s.startsWith('unknown')) return 'unknown';
  if (s.includes('no points')) return 'no';
  if (s.includes('points program')) return 'yes';
  return 'unknown';
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** Gas for one transaction on a chain, in dollars, as a farmer would budget it. */
function gasFor(chain: string): string {
  const c = chain.toLowerCase();
  if (c === 'ethereum') return 'about $3 of gas';
  if (c === 'bitcoin') return 'about $1 of network fees';
  if (c === 'solana') return 'about $0.05 of fees';
  if (c.includes('tron')) return 'about $1 of energy fees';
  return 'under $1 of gas';
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open; borrow a small amount once to register activity on both sides.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain}, in the range the app suggests, and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app the same week.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt token in the same wallet.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedged position, then close it after a week.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}, then settle it and keep the receipt.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} through its partner app and keep the vault shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it in the same wallet.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it; check the redemption terms before you buy.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active for the full term.`;
  if (c.includes('chain')) return `Bridge $${capital} of USDC to the ${name} chain and use one of its native apps, keeping the funds there for the hold period.`;
  if (c.includes('payment')) return `Open a payment channel or deposit $${capital} through ${name} and route at least one payment a week.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. Watchlist rows use the
 * researched plan for that protocol; early rows use a plan derived from the protocol's own record
 * (category, chains, TVL, age), never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const researched = RESEARCHED.get(p.slug);
  if (researched !== undefined) {
    // Researched plans are stored as finished step strings; split off the trailing Cost/Time tail
    // only to re-attach it through stepText so the gate's length rule is enforced in one place.
    return researched.steps.map((s) => {
      const tail = s.match(/^(.*?) Cost: (.*)\. Time: (.*)\.$/);
      if (tail !== null) return { text: `${tail[1]}.`, cost: tail[2]!, time: tail[3]! };
      return { text: s, cost: 'see the protocol page', time: 'as the plan says' };
    });
  }
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = gasFor(chain);
  const action = actionFor(p, capital, chain);
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'no cost to create',
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and ${gas} for the transaction`,
      time: '15 minutes to set up',
    },
    {
      text: `Make one qualifying action each week, such as a deposit, a swap, a vote or a claim, and keep the receipts.`,
      cost: `${gas} a week`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes; never pay to claim.`,
      cost: 'no fee to check',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The protocols the board ranks, strongest first, with ranks 1..n. The watchlist is the floor;
 * the early radar adds every rankable pre-token protocol below the floor, uncapped. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const stats = categoryStats(snapshot);
  const odds = launchOdds(snapshot);
  const live = liveComps(snapshot);
  const fit = curveFit(live);
  const adj = categoryAdjustments(live, fit, model);
  const samples = bootstrapSamples(live, model);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but the
  // board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every rankable pre-token protocol below the watchlist floor. Never a
  // replacement for a watchlist row: a chosen protocol stays chosen.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd) chosen.set(p.slug, p);
  }

  const scored = [...chosen.values()].map((p) => {
    const { implied, curveValue, categoryMultiplier, growthPct, growthMult, maturityMult, age } = impliedValue(
      p,
      snapshot.as_of,
      model,
      fit,
      adj,
    );
    const range = bootstrapRange(p, snapshot.as_of, model, samples);
    const launchOdds = odds.oddsFor(p.category, age);
    return { p, implied, curveValue, categoryMultiplier, growthPct, growthMult, maturityMult, age, range, launchOdds };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    expected_value_usd: Math.max(1, Math.round(s.implied * s.launchOdds)),
    implied_lo: s.range.lo,
    implied_hi: s.range.hi,
    confidence: confidenceFor(stats.byCategory.get(s.p.category ?? '')?.n ?? 0, model.min_comps),
    launch_odds: s.launchOdds,
    model: {
      curve_value: s.curveValue,
      category_multiplier: s.categoryMultiplier,
      growth_pct: s.growthPct,
      growth_multiplier: s.growthMult,
      maturity_multiplier: s.maturityMult,
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
    note: RESEARCHED.get(s.p.slug)?.notes ?? null,
    points_program: pointsProgram(s.p.slug),
    farm_summary: RESEARCHED.get(s.p.slug)?.farm_summary ?? null,
  }));
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    expected_value_usd: row.expected_value_usd,
    implied_lo: row.implied_lo,
    implied_hi: row.implied_hi,
    curve_value: row.model.curve_value,
    category_multiplier: row.model.category_multiplier,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    confidence: row.confidence,
    launch_odds: row.launch_odds,
    farm_steps: row.farm_steps,
    note: row.note,
    points_program: row.points_program,
    farm_summary: row.farm_summary,
  };
}

/** The live comparables behind each category's adjustment: the five largest by market cap, with
 * their own multiple, so the detail view can show what an adjustment rests on. */
export function categoryComps(
  live: SnapshotProtocol[],
): Record<string, { name: string; mcap_usd: number; tvl_usd: number; multiple: number }[]> {
  const grouped = new Map<string, SnapshotProtocol[]>();
  for (const p of live) {
    const key = p.category ?? '';
    const arr = grouped.get(key);
    if (arr === undefined) grouped.set(key, [p]);
    else arr.push(p);
  }
  const out: Record<string, { name: string; mcap_usd: number; tvl_usd: number; multiple: number }[]> = {};
  for (const [cat, ps] of grouped) {
    out[cat] = ps
      .sort((a, b) => b.mcap_usd! - a.mcap_usd!)
      .slice(0, 5)
      .map((p) => ({ name: p.name, mcap_usd: p.mcap_usd!, tvl_usd: p.tvl_usd, multiple: round4(p.mcap_usd! / p.tvl_usd) }));
  }
  return out;
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const stats = categoryStats(snapshot);
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const comps = liveComps(snapshot);
  const fit = curveFit(comps);
  const adj = categoryAdjustments(comps, fit, model);
  const validation = validateModel(snapshot, model);
  const categoryAdjustmentMap: Record<string, number> = {};
  for (const [cat, a] of adj) categoryAdjustmentMap[cat] = round4(Math.exp(a));
  const categoryPeers: Record<string, number> = {};
  for (const [cat, entry] of stats.byCategory) categoryPeers[cat] = entry.n;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    global_multiple: round4(stats.globalMedian),
    curve: { intercept: round4(fit.intercept), slope: round4(fit.slope), r2: Math.round(fit.r2 * 1000) / 1000, n: fit.n },
    validation,
    bootstrap: { resamples: BOOTSTRAP_RESAMPLES, seed: BOOTSTRAP_SEED },
    category_adjustments: categoryAdjustmentMap,
    category_comps: categoryComps(comps),
    category_peers: categoryPeers,
    protocol_size: snapshot.protocols.length,
    pretoken_size: snapshot.protocols.filter((p) => isPreToken(p)).length,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
