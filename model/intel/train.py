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


# What a big channel counts for. "views": a miss of one lakh views is a miss of one lakh, whoever made it. "even": closer to one creator, one vote.
WEIGHT = {'views': lambda q: 1.0, 'even': lambda q: UNIT * 5 / np.sqrt(start(q) * UNIT)}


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


# ---- agents

def audit(t, c, d0):
    """clear, check (odd numbers) or thin (too few posts), and how odd. Uses only videos known on day d0."""
    a = t.first[c]
    k = np.searchsorted(t.d[a:t.first[c + 1]], d0 - GAP, 'right')
    if k < 12:
        return 'thin', 0.0
    lv, like = np.log(t.v[a + k - 12:a + k]), np.nan_to_num(t.likes[a + k - 12:a + k] / t.v[a + k - 12:a + k])
    return judge(lv, like, d0 - t.d[a + k - 3])


def judge(lv, like, since):
    was, now = lv[:-2], lv[-2:]
    jump = (now.mean() - np.median(was)) / max(.25, was.std())
    drop = np.log((like[-2:].mean() + 1e-4) / (np.median(like[:-2]) + 1e-4))
    odd = max(0, jump) * max(0, -drop) * 2 + max(0, jump - 3)
    if since > 75:
        return 'thin', odd
    return ('check' if odd > ODD[0] else 'clear'), odd


ODD = [2.0]


def planted(t, who, d0):
    """Puts four known problems into clean histories and counts how many each rule finds, at the same number of false alarms."""
    g = np.random.default_rng(SEED)
    hist = []
    for c in who:
        a = t.first[c]
        k = np.searchsorted(t.d[a:t.first[c + 1]], d0 - GAP, 'right')
        if k >= 12:
            s = slice(a + k - 12, a + k)
            hist.append((np.log(t.v[s]), np.nan_to_num(t.likes[s] / t.v[s]), d0 - t.d[a + k - 3]))
    hist = [hist[i] for i in g.permutation(len(hist))[:3000]]
    jump_rule = lambda lv: (lv[-2:].mean() - lv[:-2].mean()) / max(.25, lv[:-2].std())
    ours0 = np.array([judge(lv, lk, 0)[1] for lv, lk, _ in hist]); theirs0 = np.array([jump_rule(lv) for lv, *_ in hist])
    rate = float((ours0 > ODD[0]).mean())
    cut = np.quantile(theirs0, 1 - rate) if rate else np.inf
    out = {'flagged_in_clean_histories': round(rate, 3)}
    for name, lift, likes in (('bought views, small', .9, .4), ('bought views, large', 1.8, .2), ('likes fall away', 0.3, .3), ('honest hit', 1.5, 1.0)):
        o = np.mean([judge(np.r_[lv[:-2], lv[-2:] + lift], np.r_[lk[:-2], lk[-2:] * likes], 0)[1] > ODD[0] for lv, lk, _ in hist])
        s = np.mean([jump_rule(np.r_[lv[:-2], lv[-2:] + lift]) > cut for lv, *_ in hist])
        out[name] = {'auditor': round(float(o), 3), 'jump_rule': round(float(s), 3)}
    return out


def scout(t, lo, hi):
    """Topics: does our growth forecast name the fastest growers better than last month's growers do?"""
    n = len(t.topic_names)
    last = int(t.d.max()) + 1
    C = np.zeros((n, last + 1))
    m = t.top >= 0
    np.add.at(C, (t.top[m], t.d[m]), 1)
    S = np.concatenate([np.zeros((n, 1)), np.cumsum(C, 1)], 1)
    share = lambda e, w: (S[:, e] - S[:, e - w] + 10) / ((S[:, e] - S[:, e - w]).sum() + 10 * n)
    big = S[:, TRAIN_TO] - S[:, TRAIN_TO - 180] >= 300
    F = lambda e: np.stack([np.log(share(e, 28) / share(e - 28, 28)), np.log(share(e, 7) / share(e - 7, 21)), np.log(share(e, 28) / share(e, 84)), np.log(share(e - 28, 28) / share(e - 56, 28))], 1)[big]
    Y = lambda e: np.log(share(e + 28, 28) / share(e, 28))[big]
    past = range(day('2018-02-01'), TRAIN_TO - 28, 7)
    X, y = np.concatenate([F(e) for e in past]), np.concatenate([Y(e) for e in past])
    w = np.linalg.solve(X.T @ X + len(X) * .002 * np.eye(4), X.T @ y)
    hits = {'scout': [], 'last_month': []}
    for e in range(lo, hi - 27, 7):
        true = set(np.argsort(-Y(e))[:10])
        hits['scout'].append(len(true & set(np.argsort(-(F(e) @ w))[:10])))
        hits['last_month'].append(len(true & set(np.argsort(-F(e)[:, 0])[:10])))
    k = int(big.sum())
    return {'topics': k, 'weeks': len(hits['scout']), 'right_in_top_10': {a: round(float(np.mean(b)), 2) for a, b in hits.items()}, 'chance': round(100 / max(k, 1), 2), 'weights': [round(float(x), 3) for x in w]}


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


def plans(t, dates, expected, no_trend, trust=1.0, seeds=6, want_limits=True):
    """Buys plans on past Mondays and adds up what really came. Every method sees the same people and the same prices."""
    out, lim, promised, kinds_hit = {}, [], [], [0, 0]
    for power in SET['price']['powers']:
        rowsum = []
        for goal in SET['goals']:
            gs = [GROUPS.index(x) for x in goal]
            for d0 in dates:
                who = pool_for(t, goal, d0)
                if len(who) < 12:
                    continue
                q = ask(t, who, d0, gs)
                e, e0 = expected(q), no_trend(q)
                plain = e
                if trust < 1:
                    odd = np.array([trust if audit(t, x, d0)[0] == 'check' else 1.0 for x in who])[np.searchsorted(who, q['c'])]
                    e, e0 = e * odd, e0 * odd
                i = best_option(q, e)
                i0 = best_option(q, e0)
                c = q['c'][i]
                most = np.full(len(c), SET['videos_each'])
                fol = np.exp(np.nan_to_num(q['X'][i, COL['followers']], nan=0))
                for seed in range(seeds):
                    g = np.random.default_rng([SEED, seed, d0])
                    clean = np.clip(SET['price']['rupees_for_3_lakh_views'] * (q['usual'][i] / 3e5) ** power, SET['price']['lowest'], SET['price']['highest'])
                    p = clean * np.exp(g.normal(0, SET['price']['spread'], len(c)))
                    buys = {'sia': solve(p, e[i], most), 'no_trend': solve(p, e0[i0], most), 'no_auditor': solve(p, plain[i], most), 'last10': solve(p, q['a10'][i], most), 'last5': solve(p, q['a5'][i], most), 'most_followed': most_followed(p, fol)}
                    got = {}
                    for m, n in buys.items():
                        got[m] = sum(really(t, c[x], d0, q['kind'][i][x], q['group'][i][x], n[x])[0] for x in np.flatnonzero(n))
                    rowsum.append([got[m] for m in buys])
                    n = buys['sia']
                    if n.any():
                        promised.append(((e[i] * n).sum(), got['sia']))
                        for x in np.flatnonzero(n):
                            h = really(t, c[x], d0, q['kind'][i][x], q['group'][i][x], n[x])[1]
                            kinds_hit[0] += h; kinds_hit[1] += n[x]
                    if want_limits and seed == 0 and power == 1.0:
                        # Limits are costly, so only the 25 strongest and 15 others.
                        top = np.argsort(-e[i])[:25]
                        rest = g.permutation(np.setdiff1d(np.arange(len(c)), top))[:15]
                        idx = np.r_[top, rest]
                        L = limits(p[idx], e[i][idx], most[idx], np.arange(len(idx)))
                        for x, l in zip(idx, L):
                            lim.append((c[x], p[x] <= l, really(t, c[x], d0, q['kind'][i][x], q['group'][i][x], 1)[0], clean[x]))
        R = np.array(rowsum)
        names = ['sia', 'no_trend', 'no_auditor', 'last10', 'last5', 'most_followed']
        res = {'plans': len(R), 'views_per_plan': {m: round(float(x)) for m, x in zip(names, R.mean(0))}}
        # Plans of one goal on one day share people, so they are drawn together.
        K = R.reshape(-1, seeds, len(names)).sum(1)
        for m in names[1:]:
            res[f'sia_over_{m}'] = interval(K[:, [0, names.index(m)]], lambda s: s[0] / s[1])
        out[f'price power {power}'] = res
        say(f'plans, price power {power}:', json.dumps({k: v for k, v in res.items() if k.startswith('sia')}))
    P = np.array(promised)
    out['real_over_promised'] = round(float(P[:, 1].sum() / P[:, 0].sum()), 3)
    out['planned_kind_really_posted'] = round(kinds_hit[0] / max(1, kinds_hit[1]), 3)
    if lim:
        L = np.array(lim, float)
        under = L[:, 1] == 1
        T = by_creator(L[:, 0], L[:, 2] * under, L[:, 3] * under, L[:, 2] * ~under, L[:, 3] * ~under)
        out['under_limit_over_rest_views_per_rupee'] = interval(T, lambda s: (s[0] / max(s[1], 1)) / max(s[2] / max(s[3], 1), 1e-9))
        out['creators_under_their_limit'] = round(float(under.mean()), 3)
    return out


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
        self.r, self.s = part(r, ~stop), part(r, stop)
        say(f"{len(self.r['y']):,} rows to learn from, {len(self.s['y']):,} to decide when to stop, {len(NAMES)} facts each")

    def train(self, name, trend=True, p=None):
        cols = [i for i, n in enumerate(NAMES) if trend or n not in TREND]
        p = dict(p); p['w'] = WEIGHT[p['weight']]
        f, n = {'LightGBM': lgb_fit, 'XGBoost': xgb_fit, 'CatBoost': cat_fit}[name](self.r, self.s, cols, p)
        say(f"{name}, {'big channels count more' if p['weight'] == 'views' else 'closer to one vote each'}, size {p['leaves'] if name != 'CatBoost' else p['depth']}{'' if trend else ', no trend facts'}: {n} trees")
        return f


TRIES = [dict(weight='views', rate=.05, leaves=31, depth=6), dict(weight='views', rate=.05, leaves=95, depth=8), dict(weight='even', rate=.05, leaves=63, depth=7)]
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
    seen = np.isin(q['c'], F.seen)
    table, models = [], {}
    def line(name, p):
        m = miss(p, q['y'])
        table.append(dict(name=name, miss=round(float(m.sum() / q['y'].sum()), 4), better_than_last5=gain(q, p, q['a5']), better_than_last10=gain(q, p, q['a10']), real_over_forecast=round(float(q['y'].sum() / p.sum()), 3), typical_miss_times=round(float(np.exp(np.median(np.abs(np.log(q['y'] / np.maximum(p, 1)))))), 2)))
        say(json.dumps(table[-1]))
    line('average of the last 5', q['a5']); line('average of the last 10', q['a10'])
    for name in ('LightGBM', 'XGBoost', 'CatBoost'):
        tries = []
        for p in TRIES:
            try:
                f = F.train(name, p=p)
                x = f(q)
                tries.append((miss(x, q['y']).sum(), p, f, x))
            except Exception as e:  # one model failing must not lose the others, and is written down
                say(name, 'FAILED', repr(e)[:300])
        if tries:
            _, p, f, x = min(tries, key=lambda z: z[0])
            models[name] = (p, f, x)
            line(name, x)
    names = list(models)
    w = choose_blend(q, [models[n][2] for n in names])
    mix = blend(w, q, [models[n][2] for n in names])
    line('blend', mix)
    best_one = min(names, key=lambda n: miss(models[n][2], q['y']).sum()) if names else None
    singles = {'average of the last 5': q['a5'], 'average of the last 10': q['a10'], **{n: models[n][2] for n in names}}
    win = min(singles, key=lambda n: miss(singles[n], q['y']).sum())
    # A blend is kept only when it is clearly better than the best single forecast.
    edge = gain(q, mix, singles[win])
    say('blend against the best single one:', win, edge)
    chosen = 'blend' if edge[1] > 0 else win
    e = mix if chosen == 'blend' else singles[chosen]
    report = {'written': time.strftime('%Y-%m-%d %H:%M'), 'state': 'tune', 'creators': t.n, 'tune_videos': len(q['y']), 'table': table, 'blend': dict(zip(['last5', 'last10'] + names, w)), 'blend_over_best_single': edge, 'chosen': chosen}
    report['chosen_by_group'] = {g: dict(videos=int(m.sum()), over_last5=gain(part(q, m), e[m], q['a5'][m]), over_last10=gain(part(q, m), e[m], q['a10'][m])) for g, m in groups_of(q).items() if m.sum() > 200}
    report['unseen_creators_over_last10'] = gain(part(q, ~seen), e[~seen], q['a10'][~seen])

    # Does knowing the kind help, and does the trend?
    use = names if chosen == 'blend' else [chosen] if chosen in names else []
    fk = lambda z: predict(z, chosen, w, names, {n: models[n][1] for n in names})
    h = dict(q); h['X'] = q['X'].copy()
    for n in ('kind', 'kind_n', 'kind_over', 'kind_share', 'both_n', 'both_over'):
        h['X'][:, COL[n]] = np.nan
    known = q['kind'] > 1
    report['knowing_the_kind'] = gain(part(q, known), e[known], fk(h)[known]) if use else None
    flat = {}
    for n in use:
        flat[n] = F.train(n, trend=False, p=models[n][0])
    f0 = (lambda z: predict(z, chosen, w, names, flat)) if use else fk
    report['trend_facts'] = gain(q, e, f0(q)) if use else None
    report['trend_moves_money'] = bool(use and report['trend_facts'][1] > 0)
    say('kind helps:', report['knowing_the_kind'], ' trend helps:', report['trend_facts'])

    # The range: low, middle and high, widened until 80% land inside on the first month, then checked on the second
    allc = list(range(len(NAMES)))
    qs = [quantile_fit(F.r, F.s, allc, a) for a in (.1, .5, .9)]
    z = np.log(q['y'] / start(q))
    lo, mid, hi = (f(q) for f in qs)
    fit, chk = q['d'] <= FIT[1], q['d'] >= CHECK[0]
    wide = float(np.quantile(np.maximum(lo - z, z - hi)[fit], .8))
    inside = (z >= lo - wide) & (z <= hi + wide)
    report['range'] = {'widened_by': round(wide, 4), 'inside_first_month': round(float(inside[fit].mean()), 3), 'inside_second_month': round(float(inside[chk].mean()), 3), 'typical_width_times': round(float(np.exp(np.median(hi - lo + 2 * wide))), 1)}
    say('range', report['range'])

    # Auditor: does money have to move, or only the number of videos?
    # The cut is set so that about one in ten ordinary creators is flagged.
    odd = np.array([audit(t, c, TUNE[0])[1] for c in range(t.n)])
    ODD[0] = float(np.quantile(odd, .9))
    flag = np.isin(q['c'], np.flatnonzero(odd > ODD[0]))
    T = by_creator(q['c'], q['y'] * flag, e * flag, q['y'] * ~flag, e * ~flag)
    r = interval(T, lambda s: (s[0] / s[1]) / (s[2] / s[3]))
    report['auditor'] = {'cut': round(ODD[0], 3), 'flagged_real_over_forecast_against_the_rest': r, 'moves_money': bool(r[2] < 1), 'trust_factor': round(min(1, r[0]), 2) if r[2] < 1 else 1.0, 'planted': planted(t, np.arange(t.n), TUNE[0])}
    say('auditor', report['auditor'])
    report['scout'] = scout(t, TUNE[0], TUNE[1])
    say('scout', report['scout'])

    # Rising creators against others with the same recent average
    up = (q['X'][:, COL['half_year_over']] < -np.log(1.5) + (np.log(q['a5']) - np.log(q['a10']))) & (q['X'][:, COL['followers']] < np.log(1e5))
    small = q['X'][:, COL['followers']] < np.log(1e5)
    b = np.digitize(np.log(q['usual']), np.quantile(np.log(q['usual'][small]), np.linspace(.05, .95, 19)))
    rate = np.bincount(b[small & ~up], (q['y'] / 1)[small & ~up], 20) / np.maximum(np.bincount(b[small & ~up], minlength=20), 1)
    T = by_creator(q['c'][up], q['y'][up], rate[b[up]]) if up.sum() else np.ones((1, 2))
    r = interval(T, lambda s: s[0] / s[1])
    report['rising'] = {'videos': int(up.sum()), 'real_views_over_same_usual': r, 'mark_is_shown': bool(r[1] > 1)}
    say('rising', report['rising'])
    report['plans'] = plans(t, PLAN_TUNE, fk, f0, report['auditor']['trust_factor'])
    frozen = {'chosen': chosen, 'blend': w, 'names': names, 'settings': {n: models[n][0] | {'w': None} for n in names}, 'wide': wide, 'odd_cut': ODD[0], 'trust': report['auditor']['trust_factor'], 'trend_moves_money': report['trend_moves_money'], 'rising': report['rising']['mark_is_shown'], 'haircut': report['plans']['real_over_promised'], 'scout_weights': report['scout']['weights']}
    save(1, out, 'tune_report.json', report)
    save(1, out, 'frozen.json', frozen)
    say('FROZEN. Chosen:', chosen, '. Look at tune_report.json before running final')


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
    if os.path.exists(path) and not again:
        sys.exit('The final test was already opened: ' + open(path).read())
    z = json.load(open(os.path.join(out, 'frozen.json'), encoding='utf-8'))
    with open(path, 'a') as f:
        f.write(time.strftime('%Y-%m-%d %H:%M ') + json.dumps({k: z[k] for k in ('chosen', 'blend')}) + '\n')
    say('FINAL. Opening the test, with', z['chosen'])
    ODD[0] = z['odd_cut']
    F = Forecaster(t)
    use = [n for n, x in zip(z['names'], z['blend'][2:]) if z['chosen'] == n or (z['chosen'] == 'blend' and x)]
    M = {n: F.train(n, p=z['settings'][n]) for n in use}
    M0 = {n: F.train(n, trend=False, p=z['settings'][n]) for n in use}
    fk, f0 = (lambda q, m=m: predict(q, z['chosen'], z['blend'], z['names'], m) for m in (M, M0))
    q = rows(t, TEST[0], TEST[1], np.arange(t.n))
    e = fk(q)
    seen = np.isin(q['c'], F.seen)
    R = {'written': time.strftime('%Y-%m-%d %H:%M'), 'state': 'final', 'chosen': z['chosen'], 'videos': len(q['y']), 'creators': int(len(np.unique(q['c'])))}
    for a in ('a5', 'a10', 'usual'):
        R[f'better_than_{a}'] = gain(q, e, q[a])
        R[f'better_than_{a}_unseen_creators'] = gain(part(q, ~seen), e[~seen], q[a][~seen])
    R['by_group'] = {g: dict(videos=int(m.sum()), over_last10=gain(part(q, m), e[m], q['a10'][m])) for g, m in groups_of(q).items() if m.sum() > 200}
    big = np.argmax(np.bincount(q['c'], miss(q['a10'], q['y']) - miss(e, q['y'])))
    R['better_than_a10_without_the_top_creator'] = gain(part(q, q['c'] != big), e[q['c'] != big], q['a10'][q['c'] != big])
    allc = list(range(len(NAMES)))
    Q = [quantile_fit(F.r, F.s, allc, a) for a in (.1, .5, .9)]
    def band(x):
        lo, mid, hi = (f(x) for f in Q)
        lo, hi = lo - z['wide'], hi + z['wide']
        mid = np.clip(mid, lo + .01, hi - .01)
        return tuple(start(x) * np.exp(y) for y in (lo, mid, hi))
    lo, mid, hi = band(q)
    ins = (q['y'] >= lo) & (q['y'] <= hi)
    R['range'] = {'inside': round(float(ins.mean()), 3), 'by_category': {t.cats[int(c)]: round(float(ins[q['X'][:, COL['category']] == c].mean()), 3) for c in np.unique(q['X'][:, COL['category']])}, 'too_low': round(float((q['y'] < lo).mean()), 3), 'too_high': round(float((q['y'] > hi).mean()), 3)}
    R['ten_groups'] = by_size(q, e)
    say(json.dumps(R))
    R['scout'] = scout(t, TEST[0] - 28, TEST[1] - 1)
    R['auditor_planted'] = planted(t, np.arange(t.n), TEST[0])
    R['plans'] = plans(t, PLAN_TEST, fk, f0, z['trust'])
    R['haircut_used'] = z['haircut']
    save(1, out, 'results.json', R)
    say('results.json written')
    export(t, out, z, fk, f0, band)
    say('DONE')


# ---- what may leave the computer

def two(x):
    x = np.maximum(np.asarray(x, float), 1)
    p = 10 ** np.floor(np.log10(x) - 1)
    return np.round(np.round(x / p) * p).astype(np.int64)


def by_size(q, e):
    """Ten equal groups from the smallest forecast to the largest: what we said and what came. Groups, never one person."""
    o = np.array_split(np.argsort(e), 10)
    return [dict(videos=len(i), said=int(two(e[i].mean())), real=int(two(q['y'][i].mean())), last10=int(two(q['a10'][i].mean()))) for i in o]


# Followers, topic shares and numbers of videos are shown in wide steps, so a row does not work as a fingerprint.
STEPS = np.array([3, 5, 10, 20, 40])
ROUND = np.array([a * 10 ** b for b in range(3, 7) for a in (1, 1.5, 2, 3, 5, 7)])
APP_TOPICS = [g for g in SET['groups']]
NAMES_OF = {'student': 'student life', 'tech': 'phones and gadgets', 'home': 'home and garden', 'fairness': 'fairness products', 'parenting': 'family and toys', 'cars': 'cars and bikes', 'books': 'books and art'}


def export(t, out, z, fk, f0, band, d0=None):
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
        state, _ = audit(t, c, d0)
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
        creators.append(dict(code=code, followers=int(ROUND[np.argmin(np.abs(np.log(ROUND / (fol * blurf[n]))))]), topics={GROUPS[x]: max(.1, round(float(sh[x]) * 4) / 4) for x in gs + topics[-2:] if sh[x] >= (.1 if x in gs else .05)}, usualViews=int(two(usual * b)), forecasts=fc, trustFactor=z['trust'] if state == 'check' else 1,
                             audit=dict(state=state, note={'check': 'their last two videos jumped with fewer likes than usual', 'thin': 'they have posted only a few videos lately', 'clear': ''}[state], proven=z['trust'] < 1),
                             rising=dict(**{'is': bool(ratio >= 1.5 and fol < 1e5)}, proven=bool(z['rising']), ratio=round(max(1.0, ratio), 1)), startPrice=int(max(s, round(pr / s) * s))))
        prints.append((creators[-1], int(c)))
    grow = []
    for x in topics:
        # The range is how much this number moved from month to month over the last year.
        past = [float(t.trend.growth(np.array([x]), np.array([d0 - 28 * m]))[0]) for m in range(13)]
        grow.append((GROUPS[x], *(float(np.exp(past[0] + s * np.std(past[1:])) - 1) for s in (0, -1.28, 1.28))))
    file = dict(version=1, mode='real', today=iso(d0), haircut=min(1.0, z['haircut']), correlation=0, topics=[dict(id=k, name=NAMES_OF.get(k, k), growth=round(v, 2), low=round(l, 2), high=round(h, 2), proven=z['trend_moves_money']) for k, v, l, h in grow], creators=creators)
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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--share', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('stage', choices=['tune', 'final'])
    ap.add_argument('--again', action='store_true', help='only to repeat a run that crashed before results.json was written')
    ap.add_argument('--rows', type=int, default=MOST_ROWS, help='fewer rows need less memory: 900000 takes about 3 GB')
    o = ap.parse_args()
    globals()['MOST_ROWS'] = o.rows
    if o.again and os.path.exists(os.path.join(o.out, 'results.json')):
        sys.exit('results.json exists. The final test is not opened again.')
    t = Data(o.share, say)
    tune(t, o.out) if o.stage == 'tune' else final(t, o.out, o.again)


if __name__ == '__main__':
    main()
