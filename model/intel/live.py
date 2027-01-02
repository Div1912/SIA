"""Everything the app runs on, in one step: the frozen model itself, a second one for numbers a manager pastes, the scout's weekly totals,
the auditor's tables and the blends of real creators that the app shows. The test of Red Pen on earlier days is the second part.

  python train.py --share data/share --out data/model app       the model and everything the app shows
  python train.py --share data/share --out data/model redpen    the test of Red Pen

The final test is not run again and nothing is refitted on it. The frozen model is trained again with the same seed and settings, so that it can be written out."""
import json, os
import numpy as np

import redpen
import train as T
from auditor import REASONS, Auditor
from table import GAP, GROUPS, KINDS, NAMES, TREND, iso
from train import CHECK, COL, FIT, TRAIN_FROM, TRAIN_TO, TUNE, gain, lgb_fit, part, planned, quantile_fit, rows, save, say, start, weight

TODAY = TUNE[0]  # the app plans from 10 June 2019: the day after the last video the frozen model has learnt from

# ---- a tree model as plain arrays, and a small reader for them. app/src/model/trees.ts is the same reader.

def arrays(f):
    """LightGBM's trees as flat arrays. A split says: this fact, at most this much, go left. Missing facts go the way the tree learnt."""
    size, feat, flag, cut, left, right, leaf = ([] for _ in range(7))
    for tree in f.booster.dump_model(num_iteration=f.trees)['tree_info']:
        nodes, leaves = [], []
        def walk(n):
            if 'split_feature' not in n:
                leaves.append(n['leaf_value'])
                return -len(leaves)
            i = len(nodes)
            nodes.append(None)
            cat = n['decision_type'] == '=='
            if cat:
                v = sum(1 << int(x) for x in str(n['threshold']).split('||'))
                assert v < 2 ** 32
            else:
                # Six figures are enough. A cut always has 300 videos or more on each side, so it is nobody's own number.
                x = float(f"{float(n['threshold']):.6g}")
                y = np.float32(np.clip(x, -3e38, 3e38))
                v = y if float(y) <= x else np.nextafter(y, np.float32(-np.inf))
            m = n['missing_type']
            a, b = walk(n['left_child']), walk(n['right_child'])
            nodes[i] = (n['split_feature'], (1 if cat else 0) | (2 if n['default_left'] else 0) | (4 if m == 'NaN' else 0), v, a, b)
            return i
        walk(tree['tree_structure'])
        size.append((len(nodes), len(leaves)))
        for a, b, c, d, e in nodes:
            feat.append(a); flag.append(b); left.append(d); right.append(e)
            cut.append(np.uint32(c) if b & 1 else np.array([c], np.float32).view(np.uint32)[0])
        leaf += leaves
    return dict(size=np.array(size, np.uint16).ravel(), feat=np.array(feat, np.uint8), flag=np.array(flag, np.uint8), cut=np.array(cut, np.uint32), left=np.array(left, np.int16), right=np.array(right, np.int16), leaf=np.array(leaf, np.float32))


def run(A, X):
    """Adds up the trees for each row of X."""
    X = np.asarray(X, np.float32)
    out, at, lf = np.zeros(len(X)), 0, 0
    r = np.arange(len(X))
    num = A['cut'].view(np.float32)
    for n, l in A['size'].reshape(-1, 2).astype(int):
        here = np.zeros(len(X), int) if n else np.full(len(X), -1)
        while (go := here >= 0).any():
            i = at + here[go]
            x, fl = X[r[go], A['feat'][i]], A['flag'][i]
            gone = np.isnan(x)
            z = np.where(gone, 0, x)
            in_set = ((A['cut'][i].astype(np.uint64) >> np.clip(z, 0, 63).astype(np.uint64)) & 1).astype(bool) & ~gone & (z >= 0) & (z < 32)
            to_left = np.where(fl & 1, in_set, np.where(gone & ((fl & 4) > 0), (fl & 2) > 0, z <= num[i]))
            here[go] = np.where(to_left, A['left'][i], A['right'][i])
        out += A['leaf'][lf - here - 1]
        at, lf = at + n, lf + l
    return out


ORDER = (('size', 2), ('left', 2), ('right', 2), ('cut', 4), ('leaf', 4), ('feat', 1), ('flag', 1))


def pack(models, path):
    """One file for all of them. Returns where each array starts."""
    b, where = bytearray(), {}
    for name, A in models.items():
        where[name] = {}
        for k, w in ORDER:
            b += b'\0' * (-len(b) % 4)
            where[name][k] = [len(b), len(A[k])]
            b += A[k].astype(A[k].dtype.newbyteorder('<')).tobytes()
    with open(path, 'wb') as f:
        f.write(b)
    return where


# ---- the facts that a manager can paste: the last 8 to 30 view counts, and if they have them likes, followers and videos a month

PASTE = ['a10_log', 'a5_over', 'a3_over', 'a30_over', 'med_over', 'last_over', 'max5_share', 'sd10', 'slope', 'given', 'posts28', 'like10', 'like_jump', 'followers', 'views_per_follower', 'group']


def pasted(V, L, followers, posts, group):
    """V: views, oldest first, one row each, 30 wide, with NaN in front when fewer are given. L: likes in the same places, NaN when not given.
    The same sums as describe() in table.py, on these views alone. app/src/model/facts.ts is the same."""
    V = np.maximum(V, 1)
    lv, n = np.log(V), np.isfinite(V).sum(1)
    last = lambda A, k: np.nanmean(A[:, -k:], 1)
    a3, a5, a10, a30 = (last(V, k) for k in (3, 5, 10, 30))
    base = np.log(a10)
    like = L / V
    have = np.isfinite(like[:, -8:]).all(1)
    with np.errstate(all='ignore'):
        sq = lambda A, k: np.nanmean(A[:, -k:] ** 2, 1)
        X = np.stack([base, np.log(a5) - base, np.log(a3) - base, np.log(a30) - base, np.nanmedian(lv[:, -20:], 1) - base, lv[:, -1] - base,
                      np.nanmax(V[:, -5:], 1) / (a5 * 5), np.sqrt(np.maximum(sq(lv, 10) - last(lv, 10) ** 2, 0)), last(lv, 5) - last(lv, 20), n, posts,
                      np.where(have, last(like, 10), np.nan), np.where(have, np.log((last(like, 2) + 1e-4) / (last(like, 12) + 1e-4)), np.nan),
                      np.log(np.maximum(followers, 1)), base - np.log(np.maximum(followers, 1)), np.where(group > 0, group, np.nan)], 1)
    return X.astype(np.float32), a5, a10, np.exp(np.nanmedian(lv[:, -20:], 1))


def windows(t, q, k_of):
    """The last views and likes before each row's video, as a manager would paste them."""
    V, L = (np.full((len(q['c']), 30), np.nan) for _ in range(2))
    posts = q['X'][:, COL['posts28']].astype(float)
    a = t.first[q['c']]
    k = np.array([np.searchsorted(t.d[x:t.first[c + 1]], d - GAP, 'right') for x, c, d in zip(a, q['c'], q['d'])])
    n = np.minimum(k, k_of)
    for j in range(30):
        m = n > j
        V[m, 29 - j], L[m, 29 - j] = t.v[(a + k - 1 - j)[m]], t.likes[(a + k - 1 - j)[m]]
    return V, np.where(L > 0, L, np.nan), np.exp(q['X'][:, COL['followers']].astype(float)), posts


def paste_rows(t, q, g, some=True, given=None):
    """Rows for the second model. some: now and then likes, followers or posts are left out, and fewer views are given, as in real life."""
    N = len(q['c'])
    V, L, F, P = windows(t, q, g.choice([10, 15, 20, 30], N) if given is None else given)
    if some:
        L[g.random(N) < .35] = np.nan; F[g.random(N) < .3] = np.nan; P[g.random(N) < .3] = np.nan
    X, a5, a10, us = pasted(V, L, F, P, np.nan_to_num(q['X'][:, COL['group']]))
    return dict(q, X=X, a5=a5, a10=a10, usual=us)


def fit(r, s, p, a=None):
    """The same training as the frozen model, with the pasted facts only."""
    import lightgbm as lgb
    P = dict(learning_rate=p['rate'], num_leaves=p['leaves'], min_data_in_leaf=300, feature_fraction=.7, bagging_fraction=.8, bagging_freq=1, lambda_l2=20, max_bin=127, seed=T.SEED, verbose=-1, num_threads=os.cpu_count() or 4, deterministic=True, force_row_wise=True)
    cat = [PASTE.index('group')]
    if a is None:
        mk = lambda q, D=None: lgb.Dataset(q['X'], q['y'] / T.UNIT * p['w'](q), init_score=np.log(start(q) / T.UNIT * p['w'](q)), categorical_feature=cat, reference=D)
        P['objective'] = 'poisson'
    else:
        mk = lambda q, D=None: lgb.Dataset(q['X'], np.log(q['y'] / start(q)), categorical_feature=cat, reference=D)
        P.update(objective='quantile', alpha=a)
    D = mk(r)
    m = lgb.train(P, D, 800, valid_sets=[mk(s, D)], callbacks=[lgb.early_stopping(50, verbose=False)])
    f = lambda q: m.predict(q['X'], raw_score=True, num_iteration=m.best_iteration)
    f.booster, f.trees, f.cols = m, m.best_iteration, list(range(len(PASTE)))
    return f


def app(t, out):
    z = json.load(open(os.path.join(out, 'frozen.json'), encoding='utf-8'))
    assert z['chosen'] == 'LightGBM', 'only LightGBM can be written out'
    live, g = os.path.join(out, 'live'), np.random.default_rng(T.SEED)
    os.makedirs(live, exist_ok=True)
    F = T.Forecaster(t)
    p = dict(z['settings']['LightGBM']); p['w'] = weight(p['weight'])
    notrend = [i for i, n in enumerate(NAMES) if n not in TREND]
    allc = list(range(len(NAMES)))
    near = lambda x: part(x, planned(x))
    f0, trees = lgb_fit(F.r, F.s, notrend, p)
    say(f'the frozen model again: {trees} trees')
    Q = [quantile_fit(near(F.r), near(F.s), allc, a) for a in (.1, .5, .9)]
    level = z['level']['chosen']
    main = lambda q: f0(q) * level
    u = rows(t, TUNE[0], TUNE[1], np.arange(t.n)); u = part(u, planned(u)); late = u['d'] >= CHECK[0]
    again = round(float(u['y'][late].sum() / f0(part(u, late)).sum()), 4)
    say(f'level now {again}, level when it was frozen {level}')
    same = abs(again / level - 1) < .003
    say('the same model as the frozen one' if same else 'WARNING: NOT THE SAME AS THE FROZEN MODEL. Send the report back and use nothing else.')
    fk = main
    if z['trend_moves_money']:
        f1, _ = lgb_fit(F.r, F.s, allc, p)
        fk = lambda q: f1(q) * level

    # ---- the model for pasted numbers, trained on the same videos, checked on the weeks before the final test
    q = u
    r, s = (paste_rows(t, x, g) for x in (F.r, F.s))
    ok = lambda x: part(x, x['X'][:, PASTE.index('given')] >= 8)
    r, s = ok(r), ok(s)
    small = dict(p, leaves=47)
    pf, pq = fit(r, s, small), [fit(near(r), near(s), dict(small, rate=.07), a) for a in (.1, .5, .9)]
    first, second = q['d'] <= FIT[1], q['d'] >= CHECK[0]
    check, pl, pwide = {}, None, None
    for name, given, some in (('20 views, likes, followers and posts', 20, False), ('only the last 10 views', 10, None)):
        x = paste_rows(t, q, g, some=False, given=np.full(len(q['c']), given))
        if some is None:
            for n in ('posts28', 'like10', 'like_jump', 'followers', 'views_per_follower'):
                x['X'][:, PASTE.index(n)] = np.nan
        m = x['X'][:, PASTE.index('given')] >= 8
        e = start(x) * np.exp(pf(x))
        if pl is None:
            pl = float(x['y'][m & first].sum() / e[m & first].sum())
            y = np.log(x['y'] / start(x)); lo, hi = pq[0](x), pq[2](x)
            pwide = float(np.quantile(np.maximum(lo - y, y - hi)[m & first], .8))
        y = np.log(x['y'] / start(x)); lo, hi = pq[0](x) - pwide, pq[2](x) + pwide
        k = m & second
        lv = {n: float(x['y'][m & first].sum() / x[n][m & first].sum()) for n in ('a5', 'a10', 'usual')}
        full = main(part(q, k))
        h = part(x, k)
        check[name] = dict(videos=int(k.sum()), creators=int(len(np.unique(h['c']))), miss_lower_than_last10=gain(h, e[k] * pl, h['a10'] * lv['a10']), miss_lower_than_last5=gain(h, e[k] * pl, h['a5'] * lv['a5']), miss_lower_than_middle_value=gain(h, e[k] * pl, h['usual'] * lv['usual']), full_history_miss_lower_than_last10=gain(h, full, h['a10'] * lv['a10']), inside_the_range=round(float(((y >= lo) & (y <= hi))[k].mean()), 3))
        say('pasted:', name, json.dumps(check[name]))

    # ---- write the trees, and check that they say what LightGBM says
    models = dict(expected=arrays(f0), low=arrays(Q[0]), middle=arrays(Q[1]), high=arrays(Q[2]), paste_expected=arrays(pf), paste_low=arrays(pq[0]), paste_middle=arrays(pq[1]), paste_high=arrays(pq[2]))
    where = pack(models, os.path.join(live, 'model.bin'))
    some = g.permutation(len(q['c']))[:20000]
    a = part(q, some)
    off = {}
    for n, f in (('expected', f0), ('low', Q[0]), ('middle', Q[1]), ('high', Q[2])):
        was = np.log(f(a) / start(a)) if n == 'expected' else f(a)
        d = np.abs(np.exp(run(models[n], a['X'][:, f.cols]) - was) - 1)
        off[n] = [round(float(np.median(d)), 6), round(float(np.quantile(d, .999)), 5), round(float(d.max()), 4)]
    say('written trees against LightGBM, typical, 999 in 1,000 and worst difference:', json.dumps(off))
    # Test rows for the app's own reader: every fact is shuffled on its own, so no row is a person.
    X = a['X'][:300].copy()
    for i in range(X.shape[1]):
        X[:, i] = X[g.permutation(len(X)), i]
    fix = dict(note='Shuffled facts. No row is a person. Made by model/intel/live.py to check that the app runs the model exactly as Python does.', rows=[[None if not np.isfinite(v) else float(np.float32(v)) for v in x] for x in X],
               want={n: [float(v) for v in run(models[n], X[:, f.cols])] for n, f in (('expected', f0), ('low', Q[0]), ('middle', Q[1]), ('high', Q[2]))})
    V = np.exp(g.normal(11, .8, (40, 30)) + g.normal(0, 1, (40, 1))).round()
    for i in range(40):
        V[i, :[0, 10, 15, 22][i % 4]] = np.nan
    L = np.where(np.arange(40)[:, None] % 3 > 0, (V * np.exp(g.normal(-3.2, .3, V.shape))).round(), np.nan)
    fo, po, gr = np.where(np.arange(40) % 5 > 0, (np.nanmean(V, 1) * 3).round(), np.nan), np.where(np.arange(40) % 4 > 0, g.integers(1, 20, 40), np.nan), g.integers(0, len(GROUPS), 40)
    PX, a5, a10, _ = pasted(V, L, fo, po, gr)
    num = lambda x: None if not np.isfinite(x) else float(x)
    fix['paste'] = [dict(views=[int(v) for v in V[i] if np.isfinite(v)], likes=[int(v) for v in L[i] if np.isfinite(v)], followers=num(fo[i]), posts=num(po[i]), group=int(gr[i]), facts=[num(v) for v in PX[i]], start=float(np.sqrt(a5[i] * a10[i]))) for i in range(40)]
    fix['paste_want'] = {n: [float(v) for v in run(models['paste_' + n], PX)] for n in ('expected', 'low', 'middle', 'high')}
    save(None, live, 'parity.json', fix)
    leaf_people = fewest(f0, F.r, F)
    save(None, live, 'model.json', dict(version=1, made=iso(TODAY), kind='LightGBM', trees={n: int(len(A['size']) // 2) for n, A in models.items()}, videos=int(len(F.r['y']) + len(F.s['y'])), creators=int(len(np.unique(np.r_[F.r['c'], F.s['c']]))), learnt_from=iso(TRAIN_FROM), learnt_to=iso(TRAIN_TO),
                                        facts=NAMES, expected_facts=f0.cols, paste_facts=PASTE, groups=GROUPS, kinds=KINDS, categories=t.cats, level=level, wide=z['wide'], paste=dict(level=pl, wide=pwide, check=check), arrays=where))
    # ---- the scout: how many videos on each topic in each week, over everyone. The app works the growth out from these.
    sc, e = t.scout_groups, 0
    d0 = TODAY
    e = int(sc.first + ((d0 - sc.first) // 7) * 7)
    w0 = sc.first - 84
    weeks = [[int(sc.S[i, x + 7] - sc.S[i, x]) for x in range(w0, e, 7)] for i in range(len(GROUPS))]
    x = np.clip(d0 - GAP + 1, 28, t.heat.sum.shape[1] - 1)
    want, sd = sc.next(d0)
    save(None, live, 'scout.json', dict(version=1, topics=GROUPS, first=iso(sc.first), week0=iso(w0), until=iso(e), weeks=weeks, heat=[[round(float(H[i, x] - H[i, x - 28]), 2) for H in (t.heat.sum, t.heat.n)] for i in range(len(GROUPS))], want=dict(growth=[round(float(v), 6) for v in want], miss=round(float(sd), 6))))
    # ---- the auditor: its cuts, and the middle likes per view for each category and size, from 20 creators or more each
    aud = Auditor(t, GAP, len(GROUPS))
    aud.cut, aud.trust, aud.one = z['auditor_cut'], z['trust'], z['one_video_only']
    why, _ = aud.verdict(d0)
    X_, thin, mid = aud.day(d0)
    size = np.array([h['lv'].mean() if h['n'] >= 12 else 0 for h in (aud.history(c, d0) for c in range(t.n))])
    band = np.digitize(size, np.log([1e3, 1e4, 1e5, 1e6]))
    topic = np.array([int(np.argmax(T.shares(t, c, d0)[1:])) + 1 for c in range(t.n)])
    raw = np.array([aud.score(aud.history(c, d0))[2] for c in range(t.n)])
    table = [[None] * 5 for _ in GROUPS]
    for i in range(len(GROUPS)):
        for j in range(5):
            m = (band == j) & ~thin & np.isfinite(raw) & ((topic == i) | (i == 0))
            if m.sum() >= 20:
                table[i][j] = round(float(np.median(raw[m])), 3)
    save(None, live, 'auditor.json', dict(version=1, reasons=REASONS, cut=aud.cut, likes_middle=table, sizes=[1e3, 1e4, 1e5, 1e6], topics=GROUPS, creators_checked=int((~thin).sum()), called={k: int((why == k).sum()) for k in list(REASONS) + ['thin']}))
    say('scout and auditor written')

    # ---- the hidden creators for the app
    C = redpen.cards(t, TODAY, main, Q, z['wide'], why, np.random.default_rng())
    for K, (rows_, chk) in C.items():
        save(None, live, f'cards-{K}.json', dict(version=1, today=iso(TODAY), people=K, check=chk, cards=rows_))
    save(1, out, 'app_report.json', dict(written=T.time.strftime('%Y-%m-%d %H:%M'), model=dict(same_as_frozen=same, trees=trees, level_again=again, level_frozen=level, difference_when_written=off, fewest_creators_behind_one_answer=leaf_people, bytes=os.path.getsize(os.path.join(live, 'model.bin'))), pasted=check, cards={K: c for K, (_, c) in C.items()}))
    say('DONE, part 1')


def test(t, out):
    """Part 2: Red Pen on four earlier days. Reads nothing from part 1 and writes one file of totals."""
    z = json.load(open(os.path.join(out, 'frozen.json'), encoding='utf-8'))
    F = T.Forecaster(t)
    p = dict(z['settings']['LightGBM']); p['w'] = weight(p['weight'])
    notrend = [i for i, n in enumerate(NAMES) if n not in TREND]
    aud = Auditor(t, GAP, len(GROUPS))
    aud.cut, aud.trust, aud.one = z['auditor_cut'], z['trust'], z['one_video_only']
    f0, _ = lgb_fit(F.r, F.s, notrend, p)
    days = {d: f0 if d == TODAY else redpen.model_before(t, F.seen, d, p, notrend) for d in redpen.DAYS}
    save(1, out, 'redpen_report.json', dict(written=T.time.strftime('%Y-%m-%d %H:%M'), **redpen.test(t, days, {d: aud.verdict(d)[0] for d in redpen.DAYS})))
    say('DONE, part 2')


def fewest(f, r, F):
    """How many different creators stand behind the smallest answer of any tree: an answer learnt from one person would be that person's number."""
    L = f.booster.predict(r['X'][:, f.cols], pred_leaf=True, num_iteration=f.trees)
    low = []
    for j in range(L.shape[1]):
        pairs = np.unique(L[:, j].astype(np.int64) * 10 ** 6 + r['c'])
        low.append(np.bincount((pairs // 10 ** 6).astype(int))[np.unique(pairs // 10 ** 6)].min())
    return dict(smallest=int(np.min(low)), typical_smallest=int(np.median(low)))
