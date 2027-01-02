"""Influencer Intel, Trend Scout and Campaign Auditor: train, choose, test.

  python train.py --share data/clean2/share --out data/model tune     trains, chooses on the tune dates, freezes
  python train.py --share data/clean2/share --out data/model final    opens the final test, once

tune   LightGBM, XGBoost and CatBoost learn the same thing from the same rows. They are compared with the averages of the
       last 5 and last 10 videos and with blends, on 10 June to 4 August 2019 only. The best is frozen in frozen.json.
final  Refuses to run without frozen.json, and refuses to run twice. Writes the results and the app's files.
"""
import argparse, json, os, sys, time
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from table import CATS, GAP, GROUPS, KINDS, NAMES, SET, SPLIT, TREND, Data, day, describe, iso, shares  # noqa: E402
from auditor import REASONS, THIN, Auditor  # noqa: E402
from scout import test as scout_test  # noqa: E402
from planner import limits, most_followed, solve  # noqa: E402

SEED = SPLIT['seed']
START = time.time()
TRAIN_FROM, TRAIN_TO = day('2018-10-01'), day(SPLIT['train_until'])
STOP_FROM = TRAIN_TO - 41  # the last six weeks of training decide when to stop
TUNE, FIT, CHECK, TEST = ([day(x) for x in SPLIT[k]] for k in ('tune', 'tune_range_fit', 'tune_range_check', 'final_test'))
PLAN_TUNE = [day(x) for x in ('2019-06-10', '2019-06-17', '2019-06-24', '2019-07-01', '2019-07-07')]
PLAN_TEST = [day(x) for x in SPLIT['plan_dates']]
COL = {n: i for i, n in enumerate(NAMES)}
CI = [COL[c] for c in CATS]
rng = np.random.default_rng(SEED)


def say(*a):
    print(f'{(time.time() - START) / 60:5.1f} min', *a, flush=True)


def save(o, folder, name, x):
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, name), 'w', encoding='utf-8') as f:
        json.dump(x, f, indent=o, default=float)


# ---- rows

def rows(t, lo, hi, creators, every=1.0, hide=0.0, most=SET['most_rows_per_creator']['test']):
    """Real videos posted from lo to hi, each described by what came before. hide: share of rows whose kind is hidden,
    so the model also learns to forecast a video whose kind nobody has chosen yet."""
    X, y, who, when, a5, a10, med, kind, group, at = ([] for _ in range(10))
    for c in creators:
        a, b = t.first[c], t.first[c + 1]
        d = t.d[a:b]
        m = np.flatnonzero((d >= lo) & (d <= hi) & (t.age[a:b] >= SPLIT['result_age_days']))
        if len(m) > most:
            m = np.sort(rng.permutation(m)[:most])
        if every < 1:
            m = m[rng.random(len(m)) < every]
        if not len(m):
            continue
        kd, gr = t.kind[a:b][m].astype(int), t.g[a:b][m, 0].astype(int)
        if hide:
            h = rng.random(len(m)) < hide
            kd, gr = np.where(h, 0, kd), np.where(rng.random(len(m)) < hide / 2, 0, gr)
        x, f5, f10, u = describe(t, c, d[m], kd, gr)
        ok = x[:, COL['n_hist']] >= 5
        X.append(x[ok]); y.append(t.v[a:b][m][ok]); who.append(np.full(ok.sum(), c)); when.append(d[m][ok]); a5.append(f5[ok]); a10.append(f10[ok]); med.append(u[ok]); kind.append(kd[ok]); group.append(gr[ok]); at.append(a + m[ok])
    j = lambda z: np.concatenate(z)
    return dict(X=np.concatenate(X), y=j(y), c=j(who), d=j(when), a5=j(a5), a10=j(a10), usual=j(med), kind=j(kind), group=j(group), at=j(at))


def part(r, m):
    return {k: v[m] for k, v in r.items()}


# ---- the three models. Each learns the lift on the recent average, with hits counted (Poisson).

def start(r):
    return np.sqrt(r['a5'] * r['a10'])


UNIT = 1000.0


def lgb_fit(r, s, cols, p, rounds=None):
    import lightgbm as lgb
    X = r['X'][:, cols]
    cat = [cols.index(i) for i in CI if i in cols]
    P = dict(objective='poisson', learning_rate=p['rate'], num_leaves=p['leaves'], min_data_in_leaf=300, feature_fraction=.6, bagging_fraction=.8, bagging_freq=1, lambda_l2=20, max_bin=127, seed=SEED, verbose=-1, num_threads=os.cpu_count() or 4, deterministic=True, force_row_wise=True)
    D = lgb.Dataset(X, r['y'] / UNIT * p['w'](r), init_score=np.log(start(r) / UNIT * p['w'](r)), categorical_feature=cat, free_raw_data=True)
    V = lgb.Dataset(s['X'][:, cols], s['y'] / UNIT * p['w'](s), init_score=np.log(start(s) / UNIT * p['w'](s)), reference=D)
    m = lgb.train(P, D, 1500, valid_sets=[V], callbacks=[lgb.early_stopping(60, verbose=False)])
    n = m.best_iteration
    return lambda q: start(q) * np.exp(m.predict(q['X'][:, cols], raw_score=True, num_iteration=n)), n


def xgb_fit(r, s, cols, p):
    import xgboost as xgb
    types = ['c' if i in CI else 'float' for i in cols]
    mk = lambda q, y: xgb.QuantileDMatrix(q['X'][:, cols], label=q['y'] / UNIT * p['w'](q) if y else None, base_margin=np.log(start(q) / UNIT * p['w'](q)), feature_types=types, enable_categorical=True, max_bin=128, **({'ref': y} if not isinstance(y, bool) else {}))
    D = mk(r, True)
    V = mk(s, D)
    P = dict(objective='count:poisson', max_bin=128, eta=p['rate'], max_depth=0, max_leaves=p['leaves'], grow_policy='lossguide', tree_method='hist', min_child_weight=50, subsample=.8, colsample_bytree=.6, reg_lambda=20, max_delta_step=.7, seed=SEED, nthread=os.cpu_count() or 4, eval_metric='poisson-nloglik')
    m = xgb.train(P, D, 1500, evals=[(V, 'v')], early_stopping_rounds=60, verbose_eval=False)
    n = m.best_iteration + 1
    def f(q):
        M = xgb.DMatrix(q['X'][:, cols], base_margin=np.log(start(q)), feature_types=types, enable_categorical=True)
        return start(q) * np.exp(m.predict(M, output_margin=True, iteration_range=(0, n)) - np.log(start(q)))
    return f, n


def cat_fit(r, s, cols, p):
    from catboost import CatBoostRegressor, Pool
    num = [i for i in cols if i not in CI]
    ci = [i for i in cols if i in CI]
    def pool(q, y=True):
        # CatBoost wants whole numbers for categories. Hidden ones become their own.
        import pandas as pd
        F = pd.DataFrame(q['X'][:, num], copy=False)
        for i in ci:
            F[f'c{i}'] = np.nan_to_num(q['X'][:, i], nan=-1).astype(np.int32)
        return Pool(F, q['y'] / UNIT * p['w'](q) if y else None, cat_features=[f'c{i}' for i in ci], baseline=np.log(start(q) / UNIT * p['w'](q)) if y else np.zeros(len(F)))
    m = CatBoostRegressor(loss_function='Poisson', learning_rate=p['rate'] * 1.5, depth=p['depth'], l2_leaf_reg=10, iterations=1200, od_type='Iter', od_wait=60, random_seed=SEED, border_count=128, thread_count=os.cpu_count() or 4, allow_writing_files=False, verbose=False)
    m.fit(pool(r), eval_set=pool(s))
    return lambda q: start(q) * np.exp(m.predict(pool(q, False), prediction_type='RawFormulaVal')), m.tree_count_


# How much a big channel counts for. 0: a miss of one lakh views is a miss of one lakh, whoever made it. 1: one video, one vote.
def weight(a):
    return lambda q: (start(q) / 1e5) ** -a


def learn(r):
    """Training rows only: creators with at least 1,000 views, and a hit counts for at most 30 times the average, so a few freak videos do not steer the trees."""
    r = part(r, start(r) >= SET['learn']['least_views'])
    r['y'] = np.minimum(r['y'], SET['learn']['hit_cap'] * start(r))
    return r


def planned(q):
    """Creators of a size that a plan can buy. Nobody can buy a channel that costs more than 35% of the budget."""
    lo, hi = SET['sizes_a_plan_can_buy']
    return (q['usual'] >= lo) & (q['usual'] <= hi)


def quantile_fit(r, s, cols, a):
    import lightgbm as lgb
    z = lambda q: np.log(q['y'] / start(q))
    D = lgb.Dataset(r['X'][:, cols], z(r), categorical_feature=[cols.index(i) for i in CI if i in cols])
    V = lgb.Dataset(s['X'][:, cols], z(s), reference=D)
    m = lgb.train(dict(objective='quantile', alpha=a, learning_rate=.07, num_leaves=47, min_data_in_leaf=400, feature_fraction=.6, bagging_fraction=.7, bagging_freq=1, max_bin=127, seed=SEED, verbose=-1, num_threads=os.cpu_count() or 4), D, 600, valid_sets=[V], callbacks=[lgb.early_stopping(40, verbose=False)])
    return lambda q: m.predict(q['X'][:, cols], num_iteration=m.best_iteration)


# ---- measures

def miss(p, y):
    """Poisson deviance: zero for a perfect forecast, and hits count."""
    p = np.maximum(p, 1)
    return 2 * (y * np.log(y / p) - (y - p))


def typical(p, y):
    return round(float(np.exp(np.median(np.abs(np.log(y / np.maximum(p, 1)))))), 2)


def by_creator(c, *cols):
    u, i = np.unique(c, return_inverse=True)
    return np.stack([np.bincount(i, x, len(u)) for x in cols], 1)


def interval(T, f, n=1000):
    """f of the totals, with a 95% interval from drawing creators (or plans) again."""
    g = np.random.default_rng(1)
    z = [f(g.multinomial(len(T), np.full(len(T), 1 / len(T))) @ T) for _ in range(n)]
    return [round(float(x), 4) for x in (f(T.sum(0)), *np.quantile(z, [.025, .975]))]


def gain(r, p, q):
    """How much lower the miss of p is than that of q, in percent."""
    return interval(by_creator(r['c'], miss(p, r['y']), miss(q, r['y'])), lambda s: 100 * (1 - s[0] / s[1]))


def groups_of(r):
    x = r['X']
    f = lambda n: x[:, COL[n]]
    return {'rising creators': f('slope') > .25, 'falling creators': f('slope') < -.25, 'one recent hit': f('max5_share') > .6, 'new kind of video for them': (r['kind'] > 1) & (f('kind_n') < 3), 'under 20 earlier videos': f('n_hist') < 20}


# ---- plans

def pool_for(t, goal, d0, n_next=3):
    """Creators who suit the goal and posted at least three videos in the next 28 days, so a plan can be scored for everyone alike."""
    gs = [GROUPS.index(g) for g in goal]
    bad = [GROUPS.index('fairness'), GROUPS.index('betting')]
    if (tuple(goal), d0) not in POOLS:
        fit = []
        for c in range(t.n):
            a, b = t.first[c], t.first[c + 1]
            nxt = np.searchsorted(t.d[a:b], [d0, d0 + 28])
            if not n_next <= nxt[1] - nxt[0] <= SET['too_many_videos_in_28_days'] or nxt[0] < 12:
                continue
            if (c, d0) not in SHARES:
                SHARES[c, d0] = shares(t, c, d0)
            s = SHARES[c, d0]
            if s[gs].sum() >= .5 and s[bad].max() < .1:
                fit.append(c)
        POOLS[tuple(goal), d0] = np.array(fit, int)
    return POOLS[tuple(goal), d0]


POOLS, SHARES = {}, {}


def options(t, c, d0, gs):
    """Every topic and kind this creator has really made, plus the unknown kind."""
    a = t.first[c]
    k = np.searchsorted(t.d[a:t.first[c + 1]], d0 - GAP, 'right')
    g, kd = t.g[a + max(0, k - 60):a + k], t.kind[a + max(0, k - 60):a + k]
    out = []
    for x in gs:
        on = (g == x).any(1)
        if on.sum() >= 3:
            out.append((x, 0, int(on.sum())))
            for y in range(2, len(KINDS)):
                n = int((on & (kd == y)).sum())
                if n >= 3:
                    out.append((x, y, n))
    return out


def ask(t, creators, d0, gs):
    """Forecast rows for videos nobody has made yet."""
    X, a5, a10, us, who, g, k, n = ([] for _ in range(8))
    for c in creators:
        o = options(t, c, d0, gs)
        if not o:
            continue
        G, K, N = (np.array(z) for z in zip(*o))
        x, f5, f10, u = describe(t, c, np.full(len(o), d0), K, G)
        X.append(x); a5.append(f5); a10.append(f10); us.append(u); who.append(np.full(len(o), c)); g.append(G); k.append(K); n.append(N)
    j = np.concatenate
    return dict(X=j(X), a5=j(a5), a10=j(a10), usual=j(us), c=j(who), group=j(g), kind=j(k), n=j(n))


def best_option(q, value):
    """One option per creator: the highest forecast."""
    o = np.lexsort((-value, q['c']))
    return o[np.r_[True, np.diff(q['c'][o]) > 0]]


def prices(usual, power, g):
    P = SET['price']
    return np.clip(P['rupees_for_3_lakh_views'] * (usual / 3e5) ** power, P['lowest'], P['highest']) * np.exp(g.normal(0, P['spread'], len(usual)))


def really(t, c, d0, kind, group, n):
    """Real views of the next n videos of the planned kind within 28 days. Any kind fills the gaps."""
    a, b = t.first[c], t.first[c + 1]
    i, j = np.searchsorted(t.d[a:b], [d0, d0 + 28])
    v, like = t.v[a + i:a + j], (t.g[a + i:a + j] == group).any(1) & ((t.kind[a + i:a + j] == kind) | (kind == 0))
    o = np.r_[np.flatnonzero(like), np.flatnonzero(~like)][:n]
    return float(v[o].sum()), int(like[o].sum())


def plans(t, dates, expected, no_trend, aud, trend_on, kind_on, aud_on=False, seeds=6, limit_seeds=3):
    """Buys plans on past Mondays and adds up what really came. Every method sees the same people and the same prices.
    SIA's money follows the trend, the kind of video and the auditor only where each was proven on the tune dates.
    The auditor's limits are never put on the averages or the most followed: those are other ways to plan, not ours."""
    out, lim, promised, kinds_hit, pool = {}, [], [], [0, 0], []
    for power in SET['price']['powers']:
        rowsum = []
        for goal in SET['goals']:
            gs = [GROUPS.index(x) for x in goal]
            for d0 in dates:
                who = pool_for(t, goal, d0)
                if len(who) < 12:
                    continue
                q = ask(t, who, d0, gs)
                if not kind_on:
                    q = part(q, q['kind'] == 0)
                e, e0 = expected(q), no_trend(q)
                with_trend = e
                if not trend_on:
                    e = e0
                plain = e
                why, trust = aud.verdict(d0)
                careful = plain * trust[q['c']]
                e, other = (careful, (with_trend if not trend_on else e0) * trust[q['c']]) if aud_on else (plain, with_trend if not trend_on else e0)
                i = best_option(q, e)
                c = q['c'][i]
                three = np.full(len(c), SET['videos_each'])
                one = np.where(np.isin(why[c], aud.one), 1, three)
                most = one if aud_on else three
                fol = np.exp(np.nan_to_num(q['X'][i, COL['followers']], nan=0))
                for seed in range(seeds):
                    g = np.random.default_rng([SEED, seed, d0])
                    clean = np.clip(SET['price']['rupees_for_3_lakh_views'] * (q['usual'][i] / 3e5) ** power, SET['price']['lowest'], SET['price']['highest'])
                    p = clean * np.exp(g.normal(0, SET['price']['spread'], len(c)))
                    buys = {'sia': solve(p, e[i], most), 'trend_moving_money': solve(p, other[best_option(q, other)], most), 'auditor': solve(p, plain[i], three) if aud_on else solve(p, careful[i], one), 'last10': solve(p, q['a10'][i], three), 'last5': solve(p, q['a5'][i], three), 'most_followed': most_followed(p, fol)}
                    got = {}
                    for m, n in buys.items():
                        got[m] = sum(really(t, c[x], d0, q['kind'][i][x], q['group'][i][x], n[x])[0] for x in np.flatnonzero(n))
                    rowsum.append([got[m] for m in buys])
                    n = buys['sia']
                    if n.any():
                        promised.append(((e[i] * n).sum(), got['sia']))
                        if seed == 0 and power == 1.0:
                            pool.append((e[i].sum(), sum(really(t, c[x], d0, q['kind'][i][x], q['group'][i][x], 1)[0] for x in range(len(c)))))
                        for x in np.flatnonzero(n):
                            h = really(t, c[x], d0, q['kind'][i][x], q['group'][i][x], n[x])[1]
                            kinds_hit[0] += h; kinds_hit[1] += n[x]
                    if seed < limit_seeds:
                        # Limits are costly, so only the 25 strongest and 15 others.
                        top = np.argsort(-e[i])[:25]
                        rest = g.permutation(np.setdiff1d(np.arange(len(c)), top))[:15]
                        idx = np.r_[top, rest]
                        L = limits(p[idx], e[i][idx], most[idx], np.arange(len(idx)))
                        for x, l in zip(idx, L):
                            lim.append((c[x], p[x] <= l, really(t, c[x], d0, q['kind'][i][x], q['group'][i][x], 1)[0], clean[x]))
        R = np.array(rowsum)
        names = ['sia', 'trend_the_other_way', 'auditor_the_other_way', 'last10', 'last5', 'most_followed']
        res = {'plans': len(R), 'views_per_plan': {m: round(float(x)) for m, x in zip(names, R.mean(0))}}
        # Plans of one goal on one day share people, so they are drawn together.
        K = R.reshape(-1, seeds, len(names)).sum(1)
        for m in names[1:]:
            res[f'sia_over_{m}'] = interval(K[:, [0, names.index(m)]], lambda s: s[0] / s[1])
        out[f'price power {power}'] = res
        say(f'plans, price power {power}:', json.dumps({k: v for k, v in res.items() if k.startswith('sia')}))
    P = np.array(promised)
    out['real_over_promised'] = round(float(P[:, 1].sum() / P[:, 0].sum()), 3)
    # Everyone who could have been picked against those who were. A plan picks the highest forecasts, and the highest are more often too high.
    W = np.array(pool)
    out['real_over_forecast_of_everyone_who_fits'] = round(float(W[:, 1].sum() / W[:, 0].sum()), 3)
    out['planned_kind_really_posted'] = round(kinds_hit[0] / max(1, kinds_hit[1]), 3)
    if lim:
        L = np.array(lim, float)
        under = L[:, 1] == 1
        T = by_creator(L[:, 0], L[:, 2] * under, L[:, 3] * under, L[:, 2] * ~under, L[:, 3] * ~under)
        out['under_limit_over_rest_views_per_rupee'] = interval(T, lambda s: (s[0] / max(s[1], 1)) / max(s[2] / max(s[3], 1), 1e-9))
        out['creators_under_their_limit'] = round(float(under.mean()), 3)
    return out


def settle_plans(t, fk, f0, aud, trend_on, kind_on):
    """The plans of the tune dates. The auditor only warns, unless plans where it moves money do better under every price rule."""
    R = plans(t, PLAN_TUNE, fk, f0, aud, trend_on, kind_on)
    on = all(v['sia_over_auditor_the_other_way'][2] < 1 for k, v in R.items() if k.startswith('price power'))
    return (plans(t, PLAN_TUNE, fk, f0, aud, trend_on, kind_on, True) if on else R), on


# ---- the frozen forecaster

class Forecaster:
    def __init__(self, t, choice=None):
        everyone = np.random.default_rng(SEED).permutation(t.n)
        cut = int(t.n * SPLIT['unseen_creators_share'])
        self.unseen, self.seen = np.sort(everyone[:cut]), np.sort(everyone[cut:])
        n = int(np.minimum(np.bincount(t.c[(t.d >= TRAIN_FROM) & (t.d <= TRAIN_TO)]), SET['most_rows_per_creator']['train']).sum())
        every = min(1.0, MOST_ROWS / max(1, n))
        say(f'describing training videos, {every:.0%} of {n:,}')
        r = rows(t, TRAIN_FROM, TRAIN_TO, self.seen, every, hide=.25, most=SET['most_rows_per_creator']['train'])
        stop = r['d'] >= STOP_FROM
        self.r, self.s = learn(part(r, ~stop)), learn(part(r, stop))
        say(f"{len(self.r['y']):,} rows to learn from, {len(self.s['y']):,} to decide when to stop, {len(NAMES)} facts each")

    def train(self, name, trend=True, p=None):
        cols = [i for i, n in enumerate(NAMES) if trend or n not in TREND]
        p = dict(p); p['w'] = weight(p['weight'])
        f, n = {'LightGBM': lgb_fit, 'XGBoost': xgb_fit, 'CatBoost': cat_fit}[name](self.r, self.s, cols, p)
        say(f"{name}, weight {p['weight']}, size {p['leaves'] if name != 'CatBoost' else p['depth']}{'' if trend else ', no trend facts'}: {n} trees")
        return f


TRIES = [dict(weight=0, rate=.05, leaves=31, depth=6), dict(weight=.5, rate=.05, leaves=63, depth=7), dict(weight=1, rate=.05, leaves=31, depth=6), dict(weight=1, rate=.05, leaves=95, depth=8)]
MOST_ROWS = 900_000


def blend(w, q, preds):
    return w[0] * q['a5'] + w[1] * q['a10'] + sum(x * p for x, p in zip(w[2:], preds))


def choose_blend(q, preds):
    """Shares of ten for the two averages and each model, picked on the tune dates."""
    k = len(preds)
    best = (np.inf, None)
    def go(left, head):
        nonlocal best
        if len(head) == k + 1:
            w = [x / 10 for x in head + [left]]
            m = miss(blend(w, q, preds), q['y']).sum()
            if m < best[0]:
                best = (m, w)
            return
        for x in range(left + 1):
            go(left - x, head + [x])
    go(10, [])
    return best[1]


def tune(t, out):
    say('TUNE. The final test stays shut')
    F = Forecaster(t)
    q = rows(t, TUNE[0], TUNE[1], np.arange(t.n))
    say(f"{len(q['y']):,} videos on the tune dates")
    seen, can = np.isin(q['c'], F.seen), planned(q)
    Q = part(q, can)
    say(f"{can.sum():,} of them by {len(np.unique(Q['c'])):,} creators of a size a plan can buy. The choice is made on these")
    table, models = [], {}

    def line(name, p):
        m, pc = miss(p, q['y']), p[can]
        bands = {}
        for lo, hi in ((0, 9e3), (9e3, 1e5), (1e5, 1.6e6), (1.6e6, 1e12)):
            b = (q['usual'] >= lo) & (q['usual'] < hi)
            if b.sum() > 200:
                bands[f'{lo:.0f} to {hi:.0f}'] = dict(videos=int(b.sum()), over_last10=gain(part(q, b), p[b], q['a10'][b]), real_over_forecast=round(float(q['y'][b].sum() / p[b].sum()), 3), typical_miss_times=typical(p[b], q['y'][b]))
        table.append(dict(name=name, miss=round(float(m[can].sum() / Q['y'].sum()), 4), better_than_last5=gain(Q, pc, Q['a5']), better_than_last10=gain(Q, pc, Q['a10']), real_over_forecast=round(float(Q['y'].sum() / pc.sum()), 3), typical_miss_times=typical(pc, Q['y']), everyone_over_last10=gain(q, p, q['a10']), by_usual_views=bands))
        say(json.dumps(table[-1]))

    line('average of the last 5', q['a5']); line('average of the last 10', q['a10']); line('usual', q['usual'])
    tries_all = []
    for name in ('LightGBM', 'XGBoost', 'CatBoost'):
        tries = []
        for p in TRIES:
            try:
                f = F.train(name, p=p)
                x = f(q)
                tries.append((miss(x[can], Q['y']).sum(), p, f, x))
                tries_all.append(dict(name=name, **p, miss=round(float(tries[-1][0] / Q['y'].sum()), 4), everyone=round(float(miss(x, q['y']).sum() / q['y'].sum()), 4), typical_miss_times=typical(x[can], Q['y']), real_over_forecast=round(float(Q['y'].sum() / x[can].sum()), 3)))
                say(json.dumps(tries_all[-1]))
            except Exception as e:  # one model failing must not lose the others, and is written down
                say(name, 'FAILED', repr(e)[:300])
        if tries:
            _, p, f, x = min(tries, key=lambda z: z[0])
            models[name] = (p, f, x)
            line(name, x)
    names = list(models)
    w = choose_blend(Q, [models[n][2][can] for n in names])
    mix = blend(w, q, [models[n][2] for n in names])
    line('blend', mix)
    singles = {'average of the last 5': q['a5'], 'average of the last 10': q['a10'], **{n: models[n][2] for n in names}}
    win = min(singles, key=lambda n: miss(singles[n][can], Q['y']).sum())
    # A blend is kept only when it is clearly better than the best single forecast.
    edge = gain(Q, mix[can], singles[win][can])
    say('blend against the best single one:', win, edge)
    chosen = 'blend' if edge[1] > 0 else win
    e = mix if chosen == 'blend' else singles[chosen]
    report = {'written': time.strftime('%Y-%m-%d %H:%M'), 'state': 'tune', 'creators': t.n, 'tune_videos': len(q['y']), 'videos_a_plan_can_buy': int(can.sum()), 'tries': tries_all, 'table': table, 'blend': dict(zip(['last5', 'last10'] + names, w)), 'blend_over_best_single': edge, 'chosen': chosen}
    ec = e[can]
    report['chosen_by_group'] = {g: dict(videos=int(m.sum()), over_last5=gain(part(Q, m), ec[m], Q['a5'][m]), over_last10=gain(part(Q, m), ec[m], Q['a10'][m])) for g, m in groups_of(Q).items() if m.sum() > 200}
    u = ~seen[can]
    report['unseen_creators_over_last10'] = gain(part(Q, u), ec[u], Q['a10'][u])

    # Views are counted in autumn 2019, so a newer video has had less time to grow than the older ones it is compared with.
    # One factor per method, averages too, takes that out. Shown here on dates it was not measured on.
    first = Q['d'] <= FIT[1]
    level = lambda p, m: float(Q['y'][m].sum() / p[m].sum())
    report['level'] = {n: dict(first_month=round(level(p[can], first), 4), second_month=round(level(p[can], ~first), 4)) for n, p in (('chosen', e), ('last5', q['a5']), ('last10', q['a10']))}
    half = part(Q, ~first)
    a = {n: p[can][~first] * level(p[can], first) for n, p in (('chosen', e), ('last5', q['a5']), ('last10', q['a10']))}
    report['levelled_second_month'] = dict(over_last5=gain(half, a['chosen'], a['last5']), over_last10=gain(half, a['chosen'], a['last10']))
    say('level', report['level'], report['levelled_second_month'])

    # Does knowing the kind help, and does the trend?
    use = names if chosen == 'blend' else [chosen] if chosen in names else []
    fk = lambda z: predict(z, chosen, w, names, {n: models[n][1] for n in names})
    h = dict(q); h['X'] = q['X'].copy()
    for n in ('kind', 'kind_n', 'kind_over', 'kind_share', 'both_n', 'both_over'):
        h['X'][:, COL[n]] = np.nan
    known = (q['kind'] > 1) & can
    report['knowing_the_kind'] = gain(part(q, known), e[known], fk(h)[known]) if use else None
    flat = {}
    for n in use:
        flat[n] = F.train(n, trend=False, p=models[n][0])
    f0 = (lambda z: predict(z, chosen, w, names, flat)) if use else fk
    report['trend_facts'] = gain(Q, ec, f0(Q)) if use else None
    report['trend_moves_money'] = bool(use and report['trend_facts'][1] > 0)
    report['kind_moves_money'] = bool(use and report['knowing_the_kind'][1] > 0)
    say('kind helps:', report['knowing_the_kind'], ' trend helps:', report['trend_facts'])

    # The range: low, middle and high, widened until 80% land inside on the first month, then checked on the second
    allc = list(range(len(NAMES)))
    near = lambda z: part(z, planned(z))
    qs = [quantile_fit(near(F.r), near(F.s), allc, a) for a in (.1, .5, .9)]
    z = np.log(q['y'] / start(q))
    lo, mid, hi = (f(q) for f in qs)
    fit, chk = can & (q['d'] <= FIT[1]), can & (q['d'] >= CHECK[0])
    wide = float(np.quantile(np.maximum(lo - z, z - hi)[fit], .8))
    inside = (z >= lo - wide) & (z <= hi + wide)
    report['range'] = {'widened_by': round(wide, 4), 'inside_first_month': round(float(inside[fit].mean()), 3), 'inside_second_month': round(float(inside[chk].mean()), 3), 'typical_width_times': round(float(np.exp(np.median((hi - lo)[can] + 2 * wide))), 1), 'typical_miss_of_the_middle': typical((start(q) * np.exp(mid))[can], Q['y'])}
    say('range', report['range'])

    # Auditor: each reason moves money only if the creators it flags really got less than forecast, with the whole interval below 1
    aud = Auditor(t, GAP, len(GROUPS))
    aud.settle(TUNE[0])
    why = np.empty(len(Q['y']), dtype=object)
    for d0 in range(TUNE[0], TUNE[1] + 1, 14):
        m = (Q['d'] >= d0) & (Q['d'] < d0 + 14)
        why[m] = aud.verdict(d0)[0][Q['c'][m]]
    clear, rep = why == '', {}
    under = (z < lo - wide)[can].astype(float)
    for x in list(REASONS) + ['thin']:
        m = why == x
        if m.sum() < 50:
            rep[x] = dict(videos=int(m.sum()))
            continue
        ok = m | clear
        T = by_creator(Q['c'][ok], *(z[ok] * f[ok] for f in (m, clear) for z in (Q['y'], ec)))
        r = interval(T, lambda s: (s[0] / max(s[1], 1)) / (s[2] / s[3]))
        # Do their videos fall under the low end of the range more often? If so the plan buys one video from them, not three.
        T = by_creator(Q['c'][ok], m[ok] * under[ok], m[ok] * 1.0, clear[ok] * under[ok], clear[ok] * 1.0)
        f = interval(T, lambda s: (s[0] / max(s[1], 1)) / max(s[2] / s[3], 1e-9))
        rep[x] = dict(videos=int(m.sum()), creators=int(len(np.unique(Q['c'][m]))), real_over_forecast_against_clear=r, moves_money=bool(r[2] < 1 and x != 'thin'), flops_against_clear=f, one_video_only=bool(f[1] > 1))
        if f[1] > 1:
            aud.one.append(x)
        if rep[x]['moves_money']:
            aud.trust[x] = round(min(1, r[0]), 2)
    report['auditor'] = {'cuts': [round(x, 3) for x in aud.cut], 'by_reason': rep, 'trust': aud.trust, 'one_video_only': aud.one, 'planted': aud.planted(TUNE[0])}
    say('auditor', json.dumps(report['auditor']))
    weeks = range(day('2019-03-11'), TUNE[1] - 27, 7)
    sizes = lambda s, n: s.S[:, TRAIN_TO] - s.S[:, TRAIN_TO - 180] >= n
    sg = sizes(t.scout_groups, 300); sg[0] = False
    report['scout'] = {'topics': scout_test(t.scout, weeks, sizes(t.scout, 300)), 'groups': scout_test(t.scout_groups, weeks, sg, 4), 'heat_now': {GROUPS[x]: round(float(np.exp(t.heat.now(np.array([x]), np.array([TUNE[1]]))[0])), 3) for x in range(1, len(GROUPS))}}
    say('scout', json.dumps(report['scout']))

    # Rising creators against others with the same recent average
    up = (q['X'][:, COL['half_year_over']] < -np.log(1.5) + (np.log(q['a5']) - np.log(q['a10']))) & (q['X'][:, COL['followers']] < np.log(1e5))
    small = q['X'][:, COL['followers']] < np.log(1e5)
    b = np.digitize(np.log(q['usual']), np.quantile(np.log(q['usual'][small]), np.linspace(.05, .95, 19)))
    rate = np.bincount(b[small & ~up], (q['y'] / 1)[small & ~up], 20) / np.maximum(np.bincount(b[small & ~up], minlength=20), 1)
    T = by_creator(q['c'][up], q['y'][up], rate[b[up]]) if up.sum() else np.ones((1, 2))
    r = interval(T, lambda s: s[0] / s[1])
    report['rising'] = {'videos': int(up.sum()), 'real_views_over_same_usual': r, 'mark_is_shown': bool(r[1] > 1)}
    say('rising', report['rising'])
    now = report['level']['chosen']['second_month']
    level_ = lambda f: lambda z: f(z) * now
    report['plans'], report['auditor_moves_money'] = settle_plans(t, level_(fk), level_(f0), aud, report['trend_moves_money'], report['kind_moves_money'])
    frozen = {'chosen': chosen, 'blend': w, 'names': names, 'settings': {n: models[n][0] | {'w': None} for n in names}, 'wide': wide, 'auditor_cut': aud.cut, 'trust': aud.trust, 'one_video_only': aud.one, 'trend_moves_money': report['trend_moves_money'], 'kind_moves_money': report['kind_moves_money'], 'auditor_moves_money': report['auditor_moves_money'], 'level': {n: x['second_month'] for n, x in report['level'].items()}, 'rising': report['rising']['mark_is_shown'], 'haircut': report['plans']['real_over_promised']}
    save(1, out, 'tune_report.json', report)
    save(1, out, 'frozen.json', frozen)
    say('FROZEN. Chosen:', chosen, '. Look at tune_report.json before running final')


def finish(t, out):
    """After the third tune run, where the auditor moved money and the plans got worse. Trains the frozen model again with its frozen settings,
    makes only the tune plans again with an auditor that warns, and goes on to the final test only if every number that must not move is the same."""
    f = lambda n: os.path.join(out, n)
    old = {n: json.load(open(f(n), encoding='utf-8')) for n in ('frozen.json', 'tune_report.json')}
    z, rep = old['frozen.json'], old['tune_report.json']
    if os.path.exists(f('final_opened.txt')):
        sys.exit('The final test was already opened.')
    if 'auditor_moves_money' in z:
        sys.exit('The plans were already made again. Nothing was changed.')
    say('PLANS AGAIN on the tune dates. The final test is still shut')
    aud = Auditor(t, GAP, len(GROUPS))
    aud.cut, aud.trust, aud.one = z['auditor_cut'], z['trust'], z['one_video_only']
    F = Forecaster(t)
    use = [n for n, x in zip(z['names'], z['blend'][2:]) if z['chosen'] == n or (z['chosen'] == 'blend' and x)]
    M, M0 = ({n: F.train(n, trend=k, p=z['settings'][n]) for n in use} for k in (True, False))
    fk, f0 = (lambda q, m=m: predict(q, z['chosen'], z['blend'], z['names'], m) * z['level']['chosen'] for m in (M, M0))
    q = rows(t, TUNE[0], TUNE[1], np.arange(t.n))
    q = part(q, planned(q))
    now = round(float(miss(fk(q) / z['level']['chosen'], q['y']).sum() / q['y'].sum()), 4)
    was = next(x['miss'] for x in rep['table'] if x['name'] == z['chosen'])
    P, on = settle_plans(t, fk, f0, aud, z['trend_moves_money'], z['kind_moves_money'])
    same = {'miss of the forecast': (was, now)}
    for k, v in rep['plans'].items():
        if k.startswith('price power'):
            same[f'{k}, plans without the auditor'] = (v['views_per_plan']['no_auditor'], P[k]['views_per_plan']['auditor_the_other_way' if on else 'sia'])
            same[f'{k}, plans with it'] = (v['views_per_plan']['sia'], P[k]['views_per_plan']['sia' if on else 'auditor_the_other_way'])
            same[f'{k}, most followed'] = tuple(x['views_per_plan']['most_followed'] for x in (v, P[k]))
    for k, (a, b) in same.items():
        say('SAME' if a == b else 'DIFFERENT', k, a, b)
    save(1, out, 'plans_again.json', {'written': time.strftime('%Y-%m-%d %H:%M'), 'auditor_moves_money': on, 'same': same, 'plans': P, 'haircut_before': z['haircut']})
    if on or any(a != b for a, b in same.values()):
        sys.exit('STOPPED. Something moved that should not. The final test is still shut and nothing frozen was changed. Send plans_again.json')
    for n, x in old.items():
        save(1, out, n.replace('.json', '_third_run.json'), x)
    save(1, out, 'tune_report.json', rep | {'plans': P, 'auditor_moves_money': on})
    save(1, out, 'frozen.json', z | {'auditor_moves_money': on, 'haircut': P['real_over_promised']})
    say('FROZEN again. Only the auditor and the cut for hope changed. The cut was', z['haircut'], 'and is', P['real_over_promised'])
    final(t, out, False)


def predict(q, chosen, w, names, models):
    if chosen == 'average of the last 5':
        return q['a5']
    if chosen == 'average of the last 10':
        return q['a10']
    if chosen != 'blend':
        return models[chosen](q)
    return blend(w, q, [models[n](q) if x else np.zeros(len(q['a5'])) for n, x in zip(names, w[2:])])


def final(t, out, again):
    path = os.path.join(out, 'final_opened.txt')
    if not os.path.exists(os.path.join(out, 'frozen.json')):
        sys.exit('Run tune first. Nothing is frozen yet.')
    if 'auditor_moves_money' not in json.load(open(os.path.join(out, 'frozen.json'), encoding='utf-8')):
        sys.exit('This was frozen by an older version. Run finish, not final.')
    if os.path.exists(path) and not again:
        sys.exit('The final test was already opened: ' + open(path).read())
    z = json.load(open(os.path.join(out, 'frozen.json'), encoding='utf-8'))
    with open(path, 'a') as f:
        f.write(time.strftime('%Y-%m-%d %H:%M ') + json.dumps({k: z[k] for k in ('chosen', 'blend')}) + '\n')
    say('FINAL. Opening the test, with', z['chosen'])
    aud = Auditor(t, GAP, len(GROUPS))
    aud.cut, aud.trust, aud.one = z['auditor_cut'], z['trust'], z['one_video_only']
    F = Forecaster(t)
    use = [n for n, x in zip(z['names'], z['blend'][2:]) if z['chosen'] == n or (z['chosen'] == 'blend' and x)]
    M = {n: F.train(n, p=z['settings'][n]) for n in use}
    M0 = {n: F.train(n, trend=False, p=z['settings'][n]) for n in use}
    fk, f0 = (lambda q, m=m: predict(q, z['chosen'], z['blend'], z['names'], m) * z['level']['chosen'] for m in (M, M0))
    q = rows(t, TEST[0], TEST[1], np.arange(t.n))
    # The averages get their own factor, measured on the same tune dates, so nobody wins by that alone.
    avg = {n: dict(q, a5=q['a5'] * z['level']['last5'], a10=q['a10'] * z['level']['last10'])[n] for n in ('a5', 'a10')}
    e = fk(q) if z['trend_moves_money'] else f0(q)
    R0 = {'everyone': {f'{k}_{n}': gain(q, e, v) for k, s in (('as_is', q), ('levelled', avg)) for n, v in (('over_last5', s['a5']), ('over_last10', s['a10']))}}
    can = planned(q)
    q, e, avg = part(q, can), e[can], {n: v[can] for n, v in avg.items()}
    seen = np.isin(q['c'], F.seen)
    R = {'written': time.strftime('%Y-%m-%d %H:%M'), 'state': 'final', 'chosen': z['chosen'], 'videos': len(q['y']), 'creators': int(len(np.unique(q['c'])))}
    R.update(R0)
    for n in ('a5', 'a10'):
        R[f'levelled_better_than_{n}'] = gain(q, e, avg[n])
        R[f'levelled_better_than_{n}_unseen_creators'] = gain(part(q, ~seen), e[~seen], avg[n][~seen])
    R['typical_miss_times'] = {'sia': typical(e, q['y']), 'last5': typical(q['a5'], q['y']), 'last10': typical(q['a10'], q['y'])}
    for a in ('a5', 'a10', 'usual'):
        R[f'better_than_{a}'] = gain(q, e, q[a])
        R[f'better_than_{a}_unseen_creators'] = gain(part(q, ~seen), e[~seen], q[a][~seen])
    R['by_group'] = {g: dict(videos=int(m.sum()), over_last10=gain(part(q, m), e[m], q['a10'][m])) for g, m in groups_of(q).items() if m.sum() > 200}
    big = np.argmax(np.bincount(q['c'], miss(q['a10'], q['y']) - miss(e, q['y'])))
    R['better_than_a10_without_the_top_creator'] = gain(part(q, q['c'] != big), e[q['c'] != big], q['a10'][q['c'] != big])
    allc = list(range(len(NAMES)))
    near = lambda x: part(x, planned(x))
    Q = [quantile_fit(near(F.r), near(F.s), allc, a) for a in (.1, .5, .9)]
    def band(x):
        lo, mid, hi = (f(x) for f in Q)
        lo, hi = lo - z['wide'], hi + z['wide']
        mid = np.clip(mid, lo + .01, hi - .01)
        return tuple(start(x) * np.exp(y) for y in (lo, mid, hi))
    lo, mid, hi = band(q)
    ins = (q['y'] >= lo) & (q['y'] <= hi)
    R['range'] = {'inside': round(float(ins.mean()), 3), 'by_category': {t.cats[int(c)]: round(float(ins[q['X'][:, COL['category']] == c].mean()), 3) for c in np.unique(q['X'][:, COL['category']])}, 'too_low': round(float((q['y'] < lo).mean()), 3), 'too_high': round(float((q['y'] > hi).mean()), 3)}
    R['ten_groups'] = by_size(q, e)
    guess_rows(t, q, e, out)
    say(json.dumps(R))
    weeks = range(TEST[0] - 27, TEST[1] - 27, 7)
    sg = t.scout_groups.S[:, TRAIN_TO] - t.scout_groups.S[:, TRAIN_TO - 180] >= 300; sg[0] = False
    R['scout'] = {'topics': scout_test(t.scout, weeks, t.scout.S[:, TRAIN_TO] - t.scout.S[:, TRAIN_TO - 180] >= 300), 'groups': scout_test(t.scout_groups, weeks, sg, 4)}
    R['auditor_planted'] = aud.planted(TEST[0])
    R['plans'] = plans(t, PLAN_TEST, fk, f0, aud, z['trend_moves_money'], z['kind_moves_money'], z['auditor_moves_money'])
    R['haircut_used'] = z['haircut']
    R['auditor_moves_money'] = z['auditor_moves_money']
    R['trend_moves_money'], R['kind_moves_money'], R['trust'], R['one_video_only'] = z['trend_moves_money'], z['kind_moves_money'], z['trust'], z['one_video_only']
    R['real_over_promised_after_the_cut'] = round(R['plans']['real_over_promised'] / min(1.0, z['haircut']), 3)
    save(1, out, 'results.json', R)
    say('results.json written')
    export(t, out, z, fk, f0, band, aud)
    say('DONE')


# ---- what may leave the computer

def two(x):
    x = np.maximum(np.asarray(x, float), 1)
    p = 10 ** np.floor(np.log10(x) - 1)
    return np.round(np.round(x / p) * p).astype(np.int64)


def guess_rows(t, q, e, out):
    """200 test videos for the language model to guess, one per creator, with the same facts our model had. New random codes."""
    g = np.random.default_rng()
    order = g.permutation(len(q['y']))
    _, first = np.unique(q['c'][order], return_index=True)
    X, L = q['X'], []
    for n, i in enumerate(g.permutation(order[first])[:200]):
        a, f = t.first[q['c'][i]], lambda k: float(X[i, COL[k]])
        k = a + np.searchsorted(t.d[a:t.first[q['c'][i] + 1]], q['d'][i] - GAP, 'right')
        L.append(dict(code=f'V{n + 1:03d}', facts=dict(topic=GROUPS[q['group'][i]], kind=KINDS[q['kind'][i]], category=t.cats[int(f('category'))], last_ten_videos_views=[int(x) for x in two(t.v[max(a, k - 10):k])], followers=int(two(np.exp(f('followers')))) if np.isfinite(f('followers')) else None, videos_in_last_28_days=int(f('posts28')), days_since_last_video=int(f('gap'))),
                      real=int(two(q['y'][i])), sia=int(two(e[i])), last5=int(two(q['a5'][i])), last10=int(two(q['a10'][i]))))
    save(None, out, 'guess_rows.json', L)


def by_size(q, e):
    """Ten equal groups from the smallest forecast to the largest: what we said and what came. Groups, never one person."""
    o = np.array_split(np.argsort(e), 10)
    return [dict(videos=len(i), said=int(two(e[i].mean())), real=int(two(q['y'][i].mean())), last10=int(two(q['a10'][i].mean()))) for i in o]


# Followers, topic shares and numbers of videos are shown in wide steps, so a row does not work as a fingerprint.
STEPS = np.array([3, 5, 10, 20, 40])
ROUND = np.array([a * 10 ** b for b in range(3, 7) for a in (1, 1.5, 2, 3, 5, 7)])
APP_TOPICS = [g for g in SET['groups']]
NAMES_OF = {'student': 'student life', 'tech': 'phones and gadgets', 'home': 'home and garden', 'fairness': 'fairness products', 'parenting': 'family and toys', 'cars': 'cars and bikes', 'books': 'books and art'}


def export(t, out, z, fk, f0, band, aud, d0=None):
    """real.json and real-outcomes.json for the app. Renumbered in random order and rounded."""
    d0 = d0 or PLAN_TEST[0]
    g = np.random.default_rng()
    topics = [GROUPS.index(x) for x in APP_TOPICS]
    chosen = {}
    def share(c):
        if (c, d0) not in SHARES:
            SHARES[c, d0] = shares(t, c, d0)
        return SHARES[c, d0]
    for x in topics[:-2]:
        who = [c for c in range(t.n) if share(c)[x] >= .3]
        a = [(t.wf[t.wfirst[c + 1] - 1] if t.wfirst[c + 1] > t.wfirst[c] else 0, c) for c in who]
        posted = lambda c: int(np.diff(np.searchsorted(t.d[t.first[c]:t.first[c + 1]], [d0, d0 + 28]))[0])
        a = [c for f, c in sorted(a, reverse=True) if 0 < f <= 2e6 and 3 <= posted(c) <= SET['too_many_videos_in_28_days']]
        # The biggest 20 up to 20 lakh followers, and a fair draw of the others. Bigger names are out: a number that large points to one person.
        pick = a[:20] + list(g.permutation(a[20:])[:35])
        chosen.update(dict.fromkeys(pick))
    who = np.array(g.permutation(list(chosen)), int)
    # Real numbers, rounded. Names, titles and links are not here. hide_sizes above zero would scale each creator by a hidden number,
    # but our own test shows that it does not stop someone who holds the public source file, so it is off and we say so.
    h = SET['hide_sizes']
    blur = np.exp(np.clip(g.normal(0, h, len(who)), -1.75 * h, 1.75 * h))
    blurf = blur
    why, trust = aud.verdict(d0)
    pays = z['auditor_moves_money']
    creators, outcomes, prints = [], {}, []
    for n, c in enumerate(who):
        sh = SHARES[c, d0]
        # Their two main topics only: a long list of shares would point to one person.
        gs = sorted((x for x in topics[:-2] if sh[x] >= .1), key=lambda x: -sh[x])[:2]
        if not any(options(t, c, d0, [x]) for x in gs):
            continue
        q = ask(t, [c], d0, gs)
        e, e0 = fk(q), f0(q)
        lo, mid, hi = band(q)
        b = blur[n]
        a = t.first[c]
        code = f'C{len(creators) + 1:03d}'
        fol = float(np.exp(q['X'][0, COL['followers']])) if np.isfinite(q['X'][0, COL['followers']]) else 0
        if not fol:
            continue
        usual = float(q['usual'][0])
        state = {'': 'clear', 'thin': 'thin'}.get(why[c], 'check')
        half = q['X'][0, COL['half_year_over']]
        ratio = float(np.exp(np.log(q['a5'][0]) - np.log(q['a10'][0]) - half)) if np.isfinite(half) else 1.0
        fc = []
        for i in range(len(e)):
            l, m, h = (float(two(x * b)) for x in (lo[i], mid[i], hi[i]))
            fc.append(dict(topic=GROUPS[q['group'][i]], kind=KINDS[q['kind'][i]], videos=int(STEPS[STEPS <= q['n'][i]].max()), liftOnUsual=round(float(mid[i] / usual), 2), low=l, middle=min(max(m, l), h), high=h, expected=float(two(e[i] * b)), expectedNoTrend=float(two(e0[i] * b))))
            real = [really(t, c, d0, q['kind'][i], q['group'][i], k)[0] for k in (1, 2, 3)]
            outcomes.setdefault(code, {})[f"{fc[-1]['topic']}/{fc[-1]['kind']}"] = [int(two(max(1, x) * b)) for x in np.diff([0] + real)]
        P = SET['price']
        pr = float(np.clip(P['rupees_for_3_lakh_views'] * (usual * b / 3e5) ** .9 * np.exp(g.normal(0, P['spread'])), P['lowest'], P['highest']))
        s = 500 if pr < 20000 else 1000 if pr < 100000 else 5000
        creators.append(dict(code=code, followers=int(ROUND[np.argmin(np.abs(np.log(ROUND / (fol * blurf[n]))))]), topics={GROUPS[x]: max(.1, round(float(sh[x]) * 4) / 4) for x in gs + topics[-2:] if sh[x] >= (.1 if x in gs else .05)}, usualViews=int(two(usual * b)), forecasts=fc, trustFactor=float(trust[c]) if pays else 1.0,
                             audit=dict(state=state, note=THIN if state == 'thin' else REASONS.get(why[c], ''), proven=bool(pays and trust[c] < 1), oneVideo=bool(pays and why[c] in aud.one)),
                             rising=dict(**{'is': bool(ratio >= 1.5 and fol < 1e5)}, proven=bool(z['rising']), ratio=round(max(1.0, ratio), 1)), startPrice=int(max(s, round(pr / s) * s))))
        prints.append((creators[-1], int(c)))
    # Growth is the scout's own forecast for the next four weeks, with its 80% range.
    g_, sd = t.scout_groups.next(d0)
    grow = [(GROUPS[x], *(float(np.exp(g_[x] + s * sd) - 1) for s in (0, -1.28, 1.28)), round(float(np.exp(t.heat.now(np.array([x]), np.array([d0]))[0])), 2)) for x in topics]
    file = dict(version=1, mode='real', today=iso(d0), haircut=min(1.0, z['haircut']), correlation=0, topics=[dict(id=k, name=NAMES_OF.get(k, k), growth=round(v, 2), low=round(l, 2), high=round(h, 2), heat=w, proven=z['trend_moves_money']) for k, v, l, h, w in grow], creators=creators)
    save(None, out, 'real.json', file)
    save(None, out, 'real-outcomes.json', dict(version=1, mode='real', until=iso(d0 + 28), creators=outcomes))
    # Play the attacker: someone holding the whole source file, who ranks every creator by how well they fit the public row.
    # They compare followers per view, the topics, and the pattern of the three results.
    src, ids = [], []
    for c in range(t.n):
        w = np.searchsorted(t.wd[t.wfirst[c]:t.wfirst[c + 1]], d0 - GAP, 'right') - 1
        k = np.searchsorted(t.d[t.first[c]:t.first[c + 1]], d0 - GAP, 'right')
        if w >= 0 and k >= 5:
            s = share(c)
            n3 = [really(t, c, d0, 0, topics[int(np.argmax([s[x] for x in topics[:-2]]))], n)[0] for n in (1, 2, 3)]
            l3 = np.log(np.maximum(np.diff([0] + n3), 1)) if n3[2] > n3[1] else np.full(3, 99.0)
            src.append((np.log(max(1, t.wf[t.wfirst[c] + w])), np.median(np.log(t.v[t.first[c] + max(0, k - 20):t.first[c] + k])), *l3, *[s[x] for x in topics]))
            ids.append(c)
    S, ids = np.array(src), np.array(ids)
    def guess(results):
        first = ten = 0
        for row, c in prints:
            shown = np.array([row['topics'].get(k, 0) for k in APP_TOPICS])
            look = shown > 0
            f, u = np.log(row['followers']), np.log(row['usualViews'])
            far = ((S[:, 0] - S[:, 1] - f + u) / .4) ** 2 + ((S[:, 1] - u) / .8) ** 2 + (((S[:, 5:] - shown) / .1) ** 2)[:, look].sum(1)
            o = [v for k, v in outcomes.get(row['code'], {}).items() if k == max(row['topics'], key=lambda z: row['topics'][z] * (z in APP_TOPICS[:-2])) + '/any']
            if results and o and len(o[0]) == 3:
                far = far + (((S[:, 2:5] - S[:, 1:2] - np.log(np.maximum(o[0], 1)) + u) / .25) ** 2).sum(1)
            place = int((far < far[ids == c][0]).sum()) if (ids == c).any() else 10 ** 6
            first += place == 0
            ten += place < 10
        return [round(first / len(prints), 3), round(ten / len(prints), 3)]
    chk = dict(creators=len(creators), real_json_kb=round(os.path.getsize(os.path.join(out, 'real.json')) / 1000), source_creators=len(ids), named_in_one_and_ten_guesses_from_real_json=guess(False), same_with_the_envelope=guess(True))
    save(1, out, 'privacy_check.json', chk)
    say('app files written', chk)


MIX = 5  # real creators behind each stand-in


def standins(t, out):
    """A forecast file that may be shown in public: no row is one person. Each stand-in mixes five real creators with the same main topic, a similar size
    and the same auditor mark. Its forecasts are the middle of five real forecasts. Every result in its envelope is a real result of one of the five,
    scaled to the stand-in's forecast, and no two in a row come from the same one. Nobody is in two stand-ins. The test is not run again: this only reads results.json."""
    z, R = (json.load(open(os.path.join(out, n), encoding='utf-8')) for n in ('frozen.json', 'results.json'))
    d0, g = PLAN_TEST[0], np.random.default_rng()
    aud = Auditor(t, GAP, len(GROUPS))
    aud.cut, aud.trust, aud.one = z['auditor_cut'], z['trust'], z['one_video_only']
    why, _ = aud.verdict(d0)
    F = Forecaster(t)
    use = [n for n, x in zip(z['names'], z['blend'][2:]) if z['chosen'] == n or (z['chosen'] == 'blend' and x)]
    M, M0 = ({n: F.train(n, trend=k, p=z['settings'][n]) for n in use} for k in (True, False))
    fk, f0 = (lambda q, m=m: predict(q, z['chosen'], z['blend'], z['names'], m) * z['level']['chosen'] for m in (M, M0))
    near = lambda x: part(x, planned(x))
    Q = [quantile_fit(near(F.r), near(F.s), list(range(len(NAMES))), a) for a in (.1, .5, .9)]
    topics = [GROUPS.index(x) for x in APP_TOPICS]
    bad, lo_, hi_ = topics[-2:], 3000, SET['sizes_a_plan_can_buy'][1]

    P = []
    for c in range(t.n):
        s = shares(t, c, d0)
        x = topics[int(np.argmax([s[i] for i in topics[:-2]]))]
        a = t.first[c]
        posted = int(np.diff(np.searchsorted(t.d[a:t.first[c + 1]], [d0, d0 + 28]))[0])
        if s[x] < .5 or s[bad].max() >= .1 or not 3 <= posted <= SET['too_many_videos_in_28_days']:
            continue
        o = options(t, c, d0, [x])
        if not o:
            continue
        q = ask(t, [c], d0, [x])
        usual, fol = float(q['usual'][0]), float(np.exp(q['X'][0, COL['followers']]))
        if not (lo_ <= usual <= hi_ and np.isfinite(fol) and fol > 0):
            continue
        i = [0] + ([1 + int(np.argmax(q['n'][1:]))] if len(o) > 1 else [])
        half = q['X'][0, COL['half_year_over']]
        P.append(dict(c=c, x=x, s=s[topics], state=why[c], usual=usual, fol=fol, band=int(np.digitize(usual, [1e4, 4e4, 1.5e5, 5e5])), q=part(q, np.array(i)),
                      up=float(np.log(q['a5'][0]) - np.log(q['a10'][0]) - half) if np.isfinite(half) else 0.0, kind=int(q['kind'][i[-1]]) if len(i) > 1 else 0))
    say(f'{len(P):,} creators can stand behind a stand-in')
    allq = {k: np.concatenate([p['q'][k] for p in P]) for k in P[0]['q']}
    e, e0, (l, m, h) = fk(allq), f0(allq), (f(allq) for f in Q)
    l, h = l - z['wide'], h + z['wide']
    m = np.clip(m, l + .01, h - .01)
    l, m, h = (start(allq) * np.exp(y) for y in (l, m, h))
    k = 0
    for p in P:
        n = len(p['q']['n'])
        p['f'] = [dict(expected=e[j], expectedNoTrend=e0[j], low=l[j], middle=m[j], high=h[j], n=int(allq['n'][j])) for j in range(k, k + n)]
        k += n

    # Five at a time at random: first the same topic, mark, size and kind, then without the kind, then without the size.
    left, groups = [P[i] for i in g.permutation(len(P))], []
    for key, kinds in ((lambda p: (p['x'], p['state'], p['band'], p['kind']), True), (lambda p: (p['x'], p['state'], p['band']), False), (lambda p: (p['x'], p['state']), False)):
        piles = {}
        for p in left:
            piles.setdefault(key(p), []).append(p)
        left = []
        for v in piles.values():
            n = len(v) // MIX * MIX
            groups += [(v[i:i + MIX], kinds and v[0]['kind'] > 0) for i in range(0, n, MIX)]
            left += v[n:]
    seen, keep = {}, []
    for i in g.permutation(len(groups)):
        x = groups[i][0][0]['x']
        if seen.get(x, 0) < 30:
            seen[x] = seen.get(x, 0) + 1
            keep.append(groups[i])
    mid = lambda v: float(np.exp(np.mean(np.log(np.maximum(v, 1e-9)))))
    creators, outcomes, prints = [], {}, []
    for v, with_kind in keep:
        usual, fol = mid([p['usual'] for p in v]), mid([p['fol'] for p in v])
        s = np.mean([p['s'] for p in v], 0)
        code, fc, order = f'C{len(creators) + 1:03d}', [], g.permutation(MIX)
        for o in range(2 if with_kind else 1):
            r = {n: usual * mid([p['f'][o][n] / p['usual'] for p in v]) for n in ('expected', 'expectedNoTrend', 'low', 'middle', 'high')}
            kind = v[0]['kind'] if o else 0
            fc.append(dict(topic=GROUPS[v[0]['x']], kind=KINDS[kind], videos=int(STEPS[STEPS <= np.median([p['f'][o]['n'] for p in v])].max()), liftOnUsual=round(r['middle'] / usual, 2), **{n: float(two(y)) for n, y in r.items()}))
            got = []
            for n in range(3):
                p = v[order[(n + 2 * o) % MIX]]
                one = np.diff([0] + [really(t, p['c'], d0, kind, p['x'], j)[0] for j in (1, 2, 3)])[n]
                money = 'expected' if z['trend_moves_money'] else 'expectedNoTrend'
                got.append(int(two(max(1, one / p['f'][o][money] * r[money]))))
            outcomes.setdefault(code, {})[f"{fc[-1]['topic']}/{fc[-1]['kind']}"] = got
        pr = float(np.clip(SET['price']['rupees_for_3_lakh_views'] * (usual / 3e5) ** .9 * np.exp(g.normal(0, SET['price']['spread'])), SET['price']['lowest'], SET['price']['highest']))
        st = 500 if pr < 20000 else 1000 if pr < 100000 else 5000
        ratio, state = float(np.exp(np.mean([p['up'] for p in v]))), v[0]['state']
        two_topics = sorted(range(len(topics) - 2), key=lambda i: -s[i])[:2]
        creators.append(dict(code=code, followers=int(ROUND[np.argmin(np.abs(np.log(ROUND / fol)))]), topics={APP_TOPICS[i]: max(.1, round(float(s[i]) * 4) / 4) for i in two_topics if s[i] >= .1}, usualViews=int(two(usual)), forecasts=fc, trustFactor=1.0,
                             audit=dict(state={'': 'clear', 'thin': 'thin'}.get(state, 'check'), note=THIN if state == 'thin' else REASONS.get(state, ''), proven=False, oneVideo=False),
                             rising=dict(**{'is': bool(ratio >= 1.5 and fol < 1e5)}, proven=bool(z['rising']), ratio=round(max(1.0, ratio), 1)), startPrice=int(max(st, round(pr / st) * st))))
        prints.append((creators[-1], v))
    g_, sd = t.scout_groups.next(d0)
    grow = [dict(id=GROUPS[x], name=NAMES_OF.get(GROUPS[x], GROUPS[x]), **{n: round(float(np.exp(g_[x] + s * sd) - 1), 2) for n, s in (('growth', 0), ('low', -1.28), ('high', 1.28))}, heat=round(float(np.exp(t.heat.now(np.array([x]), np.array([d0]))[0])), 2), proven=z['trend_moves_money']) for x in topics]
    # The promise is cut to what plans really brought in the final test. That new cut has not met a test of its own.
    save(None, out, 'standin.json', dict(version=1, mode='standin', today=iso(d0), haircut=min(1.0, R['plans']['real_over_promised']), correlation=0, topics=grow, creators=creators))
    save(None, out, 'standin-outcomes.json', dict(version=1, mode='standin', until=iso(d0 + 28), creators=outcomes))

    # The same attacker as before, who holds the whole source file. A hit is any of the five. Beside it: five others of the same topic and size who are not behind the row.
    L = {}
    for c in range(t.n):
        a = t.first[c]
        w, k = np.searchsorted(t.wd[t.wfirst[c]:t.wfirst[c + 1]], d0 - GAP, 'right') - 1, np.searchsorted(t.d[a:t.first[c + 1]], d0 - GAP, 'right')
        i = a + np.searchsorted(t.d[a:t.first[c + 1]], d0)
        if w >= 0 and k >= 5:
            r3 = np.log(np.maximum(t.v[i:i + 3], 1)) if i + 3 <= t.first[c + 1] else np.full(3, 99.0)
            L[c] = (np.log(max(1, t.wf[t.wfirst[c] + w])), np.median(np.log(t.v[a + max(0, k - 20):a + k])), *r3, *shares(t, c, d0)[topics])
    ids = np.array(list(L)); S = np.array([L[c] for c in ids])
    def attack(results):
        hit, other = [0, 0], [0, 0]
        for row, v in prints:
            shown = np.array([row['topics'].get(n, 0) for n in APP_TOPICS])
            f, u = np.log(row['followers']), np.log(row['usualViews'])
            far = ((S[:, 0] - S[:, 1] - f + u) / .4) ** 2 + ((S[:, 1] - u) / .8) ** 2 + (((S[:, 5:] - shown) / .1) ** 2)[:, shown > 0].sum(1)
            if results:
                y = np.log(np.maximum(outcomes[row['code']][f"{row['forecasts'][0]['topic']}/any"], 1))
                far = far + (((S[:, 2:5] - S[:, 1:2] - y + u) / .25) ** 2).sum(1)
            best = ids[np.argsort(far)[:10]]
            mine = {p['c'] for p in v}
            like = [p['c'] for p in P if p['x'] == v[0]['x'] and p['band'] == v[0]['band'] and p['c'] not in mine]
            fake = set(g.permutation(like)[:MIX]) if len(like) >= MIX else set()
            for box, who in ((hit, mine), (other, fake)):
                box[0] += best[0] in who; box[1] += len(who & set(best.tolist()))
        n = len(prints)
        return dict(first_guess_is_one_of_the_five=round(hit[0] / n, 3), same_for_five_others_like_them=round(other[0] / n, 3), of_the_five_in_ten_guesses=round(hit[1] / n, 2), of_five_others_in_ten_guesses=round(other[1] / n, 2))
    inside = [f['low'] <= y <= f['high'] for c in creators for f in c['forecasts'] for y in outcomes[c['code']][f"{f['topic']}/{f['kind']}"]]
    chk = dict(standins=len(creators), real_creators_behind_them=MIX * len(creators), by_topic={GROUPS[x]: n for x, n in seen.items()}, marks={k: sum(c['audit']['state'] == k for c in creators) for k in ('clear', 'check', 'thin')}, rising=sum(c['rising']['is'] for c in creators),
               results_inside_the_range=round(float(np.mean(inside)), 3), attack_without_results=attack(False), attack_with_results=attack(True))
    save(1, out, 'standin_check.json', chk)
    say('standins written', json.dumps(chk))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--share', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('stage', choices=['tune', 'final', 'finish', 'standins'])
    ap.add_argument('--again', action='store_true', help='only to repeat a run that crashed before results.json was written')
    ap.add_argument('--rows', type=int, default=MOST_ROWS, help='fewer rows need less memory: 900000 takes about 3 GB')
    o = ap.parse_args()
    globals()['MOST_ROWS'] = o.rows
    if o.again and os.path.exists(os.path.join(o.out, 'results.json')):
        sys.exit('results.json exists. The final test is not opened again.')
    t = Data(o.share, say)
    {'tune': lambda: tune(t, o.out), 'final': lambda: final(t, o.out, o.again), 'finish': lambda: finish(t, o.out), 'standins': lambda: standins(t, o.out)}[o.stage]()


if __name__ == '__main__':
    main()
