"""Red Pen: a list of creators somebody was about to pay for, corrected for the same money. Does it bring more views? And the hidden creators the app shows.

The rules and the pass marks below were written on 2 January 2027, after a rehearsal on invented data and before any run on real videos.
The closed final test (5 August to 29 September 2019) is never read here.

Four plan days. Each has a model that has learnt only from videos before that day, with the frozen settings. The first two days choose how big a gap is
needed before a name is struck, and the chance that is shown. The last two are only reported.
A swap is allowed between two creators with the same main topic and the same last ten average, within 10%, so the fee can stay the same. At most two per list.
Nobody with an open question from the auditor is brought in. Score: the real average of the next three videos.
The same rules are given to two simple rivals: the middle value of the last twenty videos, and the last five average."""
import json
import numpy as np

import train as T
from table import GAP, GROUPS, KINDS, NAMES, SET, TREND, day, iso
from train import COL, TRAIN_FROM, part, really, say

DAYS = [day(x) for x in ('2019-04-15', '2019-05-13', '2019-06-10', '2019-07-08')]
SAME, MOST, BARS, LISTS, SIZE, MARKET = .10, 2, (1.1, 1.25, 1.5, 2.0), 40, 6, 60
MARKS = dict(more_views_percent=5, swaps_right_percent=60, lists_with_a_swap_percent=50, total_within=[90, 110], people_behind_a_card=20, card_within_percent=10, cards_for_the_sunscreen_goal=16, of_them_with_a_question=2)
RIVALS = ('sia', 'middle value', 'last five')


def model_before(t, seen, d0, p, cols):
    """The frozen recipe on videos before d0 only."""
    r = T.rows(t, TRAIN_FROM, d0 - 1, seen, hide=.25, most=SET['most_rows_per_creator']['train'])
    late = r['d'] >= d0 - 42
    a, b = T.learn(part(r, ~late)), T.learn(part(r, late))
    f, n = T.lgb_fit(a, b, cols, p)
    say(f'Red Pen, model before {iso(d0)}: {len(a["y"]) + len(b["y"]):,} videos, {n} trees')
    return f


def market(t, d0, goal, f, why):
    """Everyone who fits the goal on that day, what each way of planning expects from them, and what their next three videos really got."""
    gs = [GROUPS.index(x) for x in goal]
    who = T.pool_for(t, goal, d0)
    if len(who) < 30:
        return None
    q = T.ask(t, who, d0, gs)
    q = part(q, q['kind'] == 0)
    e = f(q)
    i = T.best_option(q, e)
    q, e = part(q, i), e[i]
    real = np.array([really(t, c, d0, 0, x, 3)[0] / 3 for c, x in zip(q['c'], q['group'])])
    return dict(c=q['c'], topic=q['group'], average=q['a10'], v=np.stack([e, q['usual'], q['a5']]), real=real, clear=why[q['c']] == '')


def lists(m, g):
    """Six names out of sixty. leaning: from the bigger half, as people who go by the average do. mixed: from anyone. biggest: the six highest averages."""
    for s in range(LISTS):
        some = g.permutation(len(m['c']))[:MARKET]
        by = some[np.argsort(-m['average'][some])]
        for kind, take in (('leaning', g.choice(by[:max(SIZE, len(by) // 2)], SIZE, replace=False)), ('mixed', g.choice(some, SIZE, replace=False)), ('biggest', by[:SIZE])):
            yield kind, take, np.setdiff1d(some, take)


def swaps(m, take, rest, v, bar):
    """The best swap for each name by one way of planning, then the two that add most."""
    found = []
    for x in take:
        ok = rest[(np.abs(np.log(m['average'][rest] / m['average'][x])) <= np.log(1 + SAME)) & (m['topic'][rest] == m['topic'][x]) & m['clear'][rest]]
        if len(ok):
            y = ok[np.argmax(v[ok])]
            if v[y] >= bar * v[x]:
                found.append((v[y] - v[x], x, y))
    out, used = [], set()
    for _, x, y in sorted(found, reverse=True):
        if y not in used and len(out) < MOST:
            out.append((x, y)); used.add(y)
    return out


def share(w, n=1000, g=np.random.default_rng(5)):
    """Ranges that resample creators, not lists, because one creator stands in many lists. w: one row per creator, sums are compared as first over second."""
    w = w[np.abs(w).sum(1) > 0]
    f = lambda k: (k @ w[:, 0]) / max(k @ w[:, 1], 1e-9)
    b = [f(g.poisson(1, len(w))) for _ in range(n)]
    return [round(float(x), 4) for x in (f(np.ones(len(w))), *np.quantile(b, [.025, .975]))]


def test(t, models, why):
    """models: one forecaster per day. why: the auditor's answers per day."""
    M = {}
    for d0 in DAYS:
        for k, goal in enumerate(SET['goals']):
            m = market(t, d0, goal, models[d0], why[d0])
            if m is not None:
                M[d0, k] = (m, list(lists(m, np.random.default_rng([T.SEED, d0, k]))))
    def play(days, rival, bar, kind):
        """Real views by creator: with the corrections, without, and for every swap the one in and the one out."""
        W, pairs, hit, n, e = np.zeros((t.n, 2)), [], 0, 0, [0.0, 0.0]
        for (d0, _), (m, L) in M.items():
            if d0 not in days:
                continue
            for k, take, rest in L:
                if k != kind:
                    continue
                s = swaps(m, take, rest, m['v'][rival], bar)
                new = list(take)
                for x, y in s:
                    new[new.index(x)] = y
                    pairs.append((m['c'][y], m['real'][y] > m['real'][x], m['v'][rival][y] / m['v'][rival][x]))
                np.add.at(W[:, 0], m['c'][new], m['real'][new]); np.add.at(W[:, 1], m['c'][take], m['real'][take])
                hit += bool(s); n += 1
                e[0] += m['v'][0][new].sum(); e[1] += m['real'][new].sum()
        return W, pairs, hit / max(1, n), n, e
    first, last, out = DAYS[:2], DAYS[2:], {}
    bar = {}
    for r, name in enumerate(RIVALS):
        gain = {b: float(np.divide(*play(first, r, b, 'leaning')[0].sum(0))) for b in BARS}
        bar[r] = max(gain, key=gain.get)
        out[f'gap needed, {name}'] = dict(chosen=bar[r], tried={str(b): round(x, 4) for b, x in gain.items()})
    chance = {}
    _, pairs, _, _, e = play(first, 0, bar[0], 'leaning')
    fix = e[1] / e[0]
    P = np.array(pairs, float).reshape(-1, 3)
    for lo, hi in ((bar[0], 1.5), (1.5, 2), (2, 1e9)):
        k = (P[:, 2] >= lo) & (P[:, 2] < hi)
        if k.sum() >= 50:
            chance[f'{lo} to {hi}' if hi < 1e9 else f'{lo} or more'] = dict(swaps=int(k.sum()), right=round(float(P[k, 1].mean()), 3))
    out['chance shown, from April and May'], out['totals are multiplied by'] = chance, round(float(fix), 3)
    for kind in ('leaning', 'mixed', 'biggest'):
        res, W = {}, {}
        for r, name in enumerate(RIVALS):
            W[r], pairs, hit, n, e = play(last, r, bar[r], kind)
            P = np.array(pairs, float).reshape(-1, 3)
            right = np.zeros((t.n, 2)); np.add.at(right, P[:, 0].astype(int), np.c_[P[:, 1], np.ones(len(P))])
            res[name] = dict(lists=n, more_views=[round(100 * (x - 1), 1) for x in share(W[r])], swaps=len(P), swaps_right=[round(100 * x, 1) for x in share(right)], lists_with_a_swap=round(100 * hit, 1))
            if r == 0:
                res[name]['real_over_shown_total'] = round(100 * e[1] / (fix * e[0]), 1)
        for r in (1, 2):
            D = np.stack([W[0][:, 0] - W[r][:, 0], W[0][:, 1]], 1)
            res[f'sia minus {RIVALS[r]}'] = [round(100 * x, 1) for x in share(D)]
        out[f'{kind} lists, June and July'] = res
        say('Red Pen', kind, json.dumps(res))
    a = out['leaning lists, June and July']
    s = a['sia']
    out['marks'] = dict(written_before_the_run=MARKS, more_views=bool(s['more_views'][0] >= 5 and s['more_views'][1] > 0), beats_the_middle_value=bool(a['sia minus middle value'][1] > 0),
                        swaps_right=bool(s['swaps_right'][0] >= 60 and s['swaps_right'][1] > 50), enough_lists=bool(s['lists_with_a_swap'] >= 50), totals=bool(90 <= s['real_over_shown_total'] <= 110))
    say('MARKS', json.dumps(out['marks']))
    return out


# ---- hidden creators: each card is a blend of 20 real people or more with the same topic, a similar size and the same story

STORIES = ('one hit', 'climbing', 'falling', 'steady', 'numbers to check')
SUNSCREEN = ('skincare', 'student')
STEP, BAR = .1, .05  # a fact is rounded to a tenth of its spread in the cell, a bar to a twentieth of the average


def story(t, c, d0, x, flag):
    """What the last ten videos look like, and their views from highest to lowest as parts of their own average."""
    a = t.first[c]
    k = a + np.searchsorted(t.d[a:t.first[c + 1]], d0 - GAP, 'right')
    v = t.v[max(a, k - 10):k].astype(float)
    s = float(x[COL['slope']])
    return 4 if flag else 0 if v.max() > .4 * v.sum() else 1 if s > .25 else 2 if s < -.25 else 3, np.sort(v / v.mean())[::-1]


def cells(t, d0, x, why, forecast):
    """People with one topic, by size and story. Someone with an open question stands only with others like that."""
    who = T.pool_for(t, [GROUPS[x]], d0)
    who = who[why[who] != 'thin']
    if len(who) < 20:
        return {}
    every = T.ask(t, who, d0, [x])
    every = part(every, T.planned(every) & (every['X'][:, COL['n_hist']] >= 12))
    q = part(every, every['kind'] == 0)
    lift = np.log(forecast(q) / q['a10'])
    n = int((why[q['c']] == '').sum())
    cut = np.quantile(q['a10'], [1 / 3, 2 / 3]) if n >= 240 else [np.median(q['a10'])] if n >= 120 else []
    out = {}
    first = np.searchsorted(every['c'], q['c']) if (np.diff(every['c']) >= 0).all() else [int(np.flatnonzero(every['c'] == c)[0]) for c in q['c']]
    for i, c in enumerate(q['c']):
        mine = np.arange(first[i], first[i] + int((every['c'] == c).sum()))
        s, bars = story(t, c, d0, q['X'][i], why[c] != '')
        size = 0 if s in (0, 4) else int(np.digitize(q['a10'][i], cut))
        out.setdefault((size, s), []).append(dict(q=part(q, np.array([i])), bars=bars, lift=float(lift[i]), c=int(c), kinds={int(every['kind'][j]): part(every, np.array([j])) for j in mine if every['kind'][j]}))
    return out


def blend(v, P, forecast, Q, wide):
    """The average person of a group: every fact is a plain average over all of them, in steps. The model then runs on that."""
    A, X = (np.concatenate([m['q']['X'] for m in w]).astype(float) for w in (P, v))
    some = np.isfinite(X).sum(0) >= 10  # a fact that under ten of them have is left out
    fact = np.full(X.shape[1], np.nan)
    S = STEP * (np.nanstd(A[:, some], 0) + 1e-9)
    fact[some] = np.round(np.nanmean(X[:, some], 0) / S) * S
    for n in T.CATS:
        u, k = np.unique(X[:, COL[n]], return_counts=True)
        fact[COL[n]] = u[k.argmax()]
    fact = np.array([float(f'{z:.5g}') if np.isfinite(z) else np.nan for z in fact])
    a10 = float(np.exp(fact[COL['a10_log']]))
    r = dict(X=fact.astype(np.float32)[None], a10=np.array([a10]), a5=np.array([a10 * np.exp(fact[COL['a5_over']])]), usual=np.array([a10 * np.exp(fact[COL['med_over']])]))
    l, h = (float(T.start(r)[0] * np.exp(float(f(r)[0]) + o)) for f, o in ((Q[0], -wide), (Q[2], wide)))
    return fact, r, float(forecast(r)[0]), l, h


def cards(t, d0, forecast, Q, wide, why, g):
    """Blends, each checked three ways: the model says the same of the blend as of its people, enough people stand behind it, and a search can not tell who they are.
    Inside a cell people are ordered by how the forecast stands to their average, with some chance, so that cards with the same average really differ.
    The code and the data set are both public, so anyone can work out who could stand in a cell. A card adds nothing to that: no number on it belongs to one person,
    and no real result of its people is shown. How well a search finds the people is reported, not used as a mark."""
    topics = [GROUPS.index(x) for x in T.APP_TOPICS][:-2]
    C = {x: cells(t, d0, x, why, forecast) for x in topics}
    out = {}
    for K in (12, 20, 30):  # 12 only for people with an open question, kept apart in case no topic has 20 of them
        made = []
        for x in topics:
            for (size, s), P in C[x].items():
                n = len(P) // K
                if n < 1 or K == 12 and s != 4 or len(P) < 1.5 * K and s not in (0, 4):
                    continue
                order = (lambda m: np.log(m['q']['a10'][0])) if s in (0, 4) else (lambda m: m['lift'])
                spread = np.std([order(m) for m in P])
                by = sorted(P, key=lambda m: order(m) + g.normal(0, .5 * spread))
                by = [by[i] for i in np.sort(g.permutation(len(by))[:n * K])]
                made += [(x, size, s, by[i * K:i * K + K], P) for i in range(n)]
        rows, off, got, blind, sure = [], [], [], [], []
        for x, size, s, v, P in made:
            fact, r, e, l, h = blend(v, P, forecast, Q, wide)
            a10 = float(r['a10'][0])
            off.append(e / a10 / np.exp(np.mean([m['lift'] for m in v])) - 1)
            kinds = []
            for y in sorted({y for m in v for y in m['kinds']}):
                # The kinds of video that most of them make, each with its own facts and the number of such videos behind it.
                some = [dict(q=m['kinds'][y]) for m in v if y in m['kinds']]
                if len(some) >= .6 * K:
                    f_ = blend(some, [dict(q=m['kinds'][y]) for m in P if y in m['kinds']], forecast, Q, wide)[0]
                    kinds.append(dict(kind=KINDS[y], people=len(some), videos=int(np.median([m['q']['n'][0] for m in some])), facts=[None if not np.isfinite(z) else float(z) for z in f_]))
            why_ = [why[m['c']] for m in v if why[m['c']]]
            rows.append(dict(topic=GROUPS[x], story=STORIES[s], people=K, average=round(a10), usual=round(float(r['usual'][0])), followers=round(float(np.exp(fact[COL['followers']]))), question=max(set(why_), key=why_.count) if why_ else '',
                             bars=[round(round(float(z) / BAR) * BAR, 2) for z in np.mean([m['bars'] for m in v], 0)] if all(len(m['bars']) == 10 for m in v) else None,
                             facts=[None if not np.isfinite(z) else float(z) for z in fact], kinds=kinds, start=float(T.start(r)[0]), says=dict(expected=e, low=l, high=h)))
        for i in g.permutation(len(made))[:80]:
            # Someone who has the whole public data set, this code and the card looks for its people among everyone who could be in it.
            x, size, s, v, P = made[i]
            if len(P) < 1.5 * K:
                continue
            A = np.concatenate([m['q']['X'] for m in P]).astype(float)
            S = np.nanstd(A, 0) + 1e-9
            f_ = np.array([z if z is not None else np.nan for z in rows[i]['facts']])
            use = np.isfinite(A).all(0) & np.isfinite(f_) & (S > 1e-6) & ~np.isin(np.arange(A.shape[1]), T.CI)
            A, want, near = (A / S)[:, use], (f_ / S)[use], [STEP / 2] * int(use.sum())
            best, _ = search(A, want, np.array(near), K, g, tries=12)
            mine = {m['c'] for m in v}
            got.append(np.mean([P[j]['c'] in mine for j in best])); blind.append(K / len(P))
        off = np.array(off)
        good = [r for r, z in zip(rows, off) if abs(z) <= .1]
        sun = [r for r in good if r['topic'] in SUNSCREEN]
        twins = [(a, b) for a in good for b in good if a is not b and a['topic'] == b['topic'] and abs(np.log(a['average'] / b['average'])) <= np.log(1 + SAME) and not b['question']]
        chk = dict(people=K, cards=len(rows), kept=len(good), by_topic={GROUPS[x]: sum(r['topic'] == GROUPS[x] for r in good) for x in topics}, by_story={s: sum(r['story'] == s for r in good) for s in STORIES},
                   model_agrees_within_10_percent=round(float((np.abs(off) <= .1).mean()), 3) if len(off) else 0, typical_difference=round(float(np.median(off)), 3) if len(off) else 0,
                   same_average_pairs={str(b): sum(y['says']['expected'] >= b * x['says']['expected'] for x, y in twins) for b in BARS},
                   members_found_by_search=round(float(np.mean(got)), 3) if got else None, by_blind_guess=round(float(np.mean(blind)), 3) if got else None, people_with_a_question={GROUPS[x]: sum(len(P) for (_, s), P in C[x].items() if s == 4) for x in topics}, sunscreen=len(sun), sunscreen_with_a_question=sum(bool(r['question']) for r in sun))
        chk['marks'] = dict(people=K, model_agrees='every kept card, the others are left out', enough=bool(len(sun) >= 16 and chk['sunscreen_with_a_question'] >= 2))
        say('cards', json.dumps(chk))
        out[K] = (good, chk)
    return out


def search(A, b, w, K, g, tries=40, steps=60):
    """The set of K rows of A whose average comes closest to b, by swapping one in and one out from many random starts. Anything inside the rounding counts as a perfect fit."""
    n, best, low = len(A), None, np.inf
    for _ in range(tries):
        on = np.zeros(n, bool)
        on[g.permutation(n)[:K]] = True
        S = A[on].sum(0)
        off = float((np.maximum(np.abs(S / K - b) / w - 1, 0) ** 2).sum())
        for _ in range(steps):
            I, J = np.flatnonzero(on), np.flatnonzero(~on)
            C = (S - A[I])[:, None] + A[J][None]
            far = (np.maximum(np.abs(C / K - b) / w - 1, 0) ** 2).sum(2)
            i, j = np.unravel_index(int(far.argmin()), far.shape)
            if far[i, j] >= off - 1e-12:
                break
            off, S = float(far[i, j]), C[i, j]
            on[I[i]], on[J[j]] = False, True
        if off < low:
            low, best = off, np.flatnonzero(on)
        if low == 0:
            break
    return best, low
