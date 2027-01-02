"""Reads the clean tables into compact arrays, and describes a creator on any day using only what came before it."""
import csv, glob, gzip, json, os
from array import array
from datetime import date, timedelta
import numpy as np

from scout import Heat, Scout

HERE = os.path.dirname(os.path.abspath(__file__))
SPLIT = json.load(open(os.path.join(HERE, '..', 'splits.json'), encoding='utf-8'))
SET = json.load(open(os.path.join(HERE, '..', 'settings.json'), encoding='utf-8'))
ZERO = date(2017, 1, 1)
day = lambda s: (date.fromisoformat(s) - ZERO).days
iso = lambda d: (ZERO + timedelta(days=int(d))).isoformat()
GAP = SPLIT['history_gap_days']
KINDS = ['any', 'other', 'review', 'haul', 'explainer', 'tutorial', 'vlog', 'challenge', 'gameplay']
GROUPS = ['none'] + list(SET['groups'])
GROUP_OF = {t: GROUPS.index(g) for g, ts in SET['groups'].items() for t in ts}


class Data:
    """Videos sorted by creator then day. Creator c owns rows first[c]:first[c + 1]."""

    def __init__(self, folder, say):
        code, d, age, secs, views, likes, kind = array('i'), array('h'), array('h'), array('i'), array('f'), array('f'), array('b')
        g = [array('b') for _ in range(3)]
        self.topic_names, tops, ids = [], array('h'), {}
        for path in sorted(glob.glob(os.path.join(folder, 'videos_*.csv.gz'))):
            with gzip.open(path, 'rt', encoding='utf-8', newline='') as f:
                for r in csv.DictReader(f):
                    c = ids.setdefault(r['code'], len(ids))
                    code.append(c); d.append(day(r['date'])); age.append(int(r['read_days_later'] or -1)); secs.append(min(86400, int(r['seconds'] or 0)))
                    views.append(float(r['views'])); likes.append(float(r['likes']) if r['likes'] else float('nan')); kind.append(KINDS.index(r['kind']) if r['kind'] in KINDS else 1)
                    ts = [t for t in r['topics'].split('|') if t]
                    gs = list(dict.fromkeys(GROUP_OF[t] for t in ts if t in GROUP_OF))
                    for i in range(3):
                        g[i].append(gs[i] if i < len(gs) else 0)
                    if ts and ts[0] not in self.topic_names:
                        self.topic_names.append(ts[0])
                    tops.append(self.topic_names.index(ts[0]) if ts else -1)
            say(f'{os.path.basename(path)} read, {len(code):,} videos')
        code = np.frombuffer(code, np.int32); d = np.frombuffer(d, np.int16)
        o = np.lexsort((d, code))
        take = lambda a, t: np.frombuffer(a, t)[o]
        self.c, self.d = code[o], d[o].astype(np.int32)
        self.age, self.secs, self.v, self.likes, self.kind = take(age, np.int16), take(secs, np.int32), np.maximum(take(views, np.float32), 1).astype(np.float64), take(likes, np.float32), take(kind, np.int8)
        self.g = np.stack([take(x, np.int8) for x in g], 1)
        self.top = take(tops, np.int16)
        self.n = len(ids)
        self.codes = sorted(ids, key=ids.get)
        self.first = np.searchsorted(self.c, np.arange(self.n + 1))
        # Creator facts
        self.cat, cats = np.zeros(self.n, np.int16), {}
        with gzip.open(os.path.join(folder, 'creators.csv.gz'), 'rt', encoding='utf-8', newline='') as f:
            for r in csv.DictReader(f):
                if r['code'] in ids:
                    self.cat[ids[r['code']]] = cats.setdefault(r['category'], len(cats))
        self.cats = list(cats)
        wc, wd, wf, wv = array('i'), array('h'), array('f'), array('d')
        with gzip.open(os.path.join(folder, 'weeks.csv.gz'), 'rt', encoding='utf-8', newline='') as f:
            for r in csv.DictReader(f):
                if r['code'] in ids and r['followers'] and r['views']:
                    wc.append(ids[r['code']]); wd.append(day(r['date'])); wf.append(float(r['followers'])); wv.append(float(r['views']))
        wc, wd = np.frombuffer(wc, np.int32), np.frombuffer(wd, np.int16).astype(np.int32)
        o = np.lexsort((wd, wc))
        self.wd, self.wf, self.wv = wd[o], np.frombuffer(wf, np.float32)[o].astype(np.float64), np.frombuffer(wv, np.float64)[o]
        self.wfirst = np.searchsorted(wc[o], np.arange(self.n + 1))
        say(f'{self.n:,} creators, {len(self.d):,} videos, {len(self.wd):,} weeks')
        self.trend = Trend(self)
        self.heat = Heat(self, len(GROUPS), GAP)
        # Older videos are only kept for some creators, so the scout starts where every video is in, with twelve weeks behind it.
        first = day('2018-12-26')
        self.scout = Scout(self.top, self.d, self.topic_names, first)
        self.scout_groups = Scout(self.g[:, 0].astype(int), self.d, GROUPS, first)


class Trend:
    """How fast each group of topics grows: videos in the last 28 known days against the 28 before."""

    def __init__(self, t):
        last = int(t.d.max()) + 1
        self.count = np.zeros((len(GROUPS), last + 1))
        for i in range(3):
            m = t.g[:, i] > 0
            np.add.at(self.count, (t.g[m, i], t.d[m]), 1)
        self.sum = np.concatenate([np.zeros((len(GROUPS), 1)), np.cumsum(self.count, 1)], 1)
        self.all = self.sum[1:].sum(0)

    def growth(self, g, d, back=0):
        """Change in this group's share of all videos, so a busy month does not look like a trend."""
        e = np.clip(np.asarray(d) - GAP + 1 - back, 56, self.sum.shape[1] - 1)
        now, was = self.sum[g, e] - self.sum[g, e - 28], self.sum[g, e - 28] - self.sum[g, e - 56]
        alln, allw = self.all[e] - self.all[e - 28], self.all[e - 28] - self.all[e - 56]
        return np.log((now + 20) / (alln + 400)) - np.log((was + 20) / (allw + 400))


NAMES = ['a10_log', 'a5_over', 'a3_over', 'a30_over', 'med_over', 'last_over', 'max5_share', 'sd10', 'slope', 'n_hist', 'half_year_over', 'hist_age',
         'gap', 'posts28', 'posts90', 'secs10', 'like10', 'like_jump', 'followers', 'views_per_follower', 'fgrow4', 'fgrow12', 'chan_views4_over', 'chan_views_trend',
         'category', 'kind', 'kind_n', 'kind_over', 'kind_share', 'group', 'group_n', 'group_over', 'group_share', 'both_n', 'both_over',
         'topic_growth', 'topic_growth_before', 'topic_next', 'topic_heat', 'topic_heat_before']
CATS = ['category', 'kind', 'group']
TREND = ['topic_growth', 'topic_growth_before', 'topic_next', 'topic_heat', 'topic_heat_before']


def describe(t, c, days, kinds, groups):
    """One row per wanted video of creator c. Only videos GAP days or more before each day are used. Returns rows, last 5, last 10, usual."""
    a, b = t.first[c], t.first[c + 1]
    d, v, kd, gr = t.d[a:b], t.v[a:b], t.kind[a:b], t.g[a:b]
    lv = np.log(v)
    k = np.searchsorted(d, days - GAP, 'right')
    X = np.full((len(days), len(NAMES)), np.nan, np.float32)
    col = {n: i for i, n in enumerate(NAMES)}
    put = lambda n, x: X.__setitem__((slice(None), col[n]), x)
    cs = lambda x: np.concatenate([[0.0], np.cumsum(x)])
    V, L, L2 = cs(v), cs(lv), cs(lv * lv)
    mean = lambda C, n: (C[k] - C[np.maximum(k - n, 0)]) / np.maximum(np.minimum(k, n), 1)
    ok = k >= 1
    a3, a5, a10, a30 = (np.where(ok, mean(V, n), 1.0) for n in (3, 5, 10, 30))
    base = np.log(a10)
    l10 = mean(L, 10)
    # usual: the middle one of the last 20
    w = 20
    pad = np.concatenate([np.full(w, np.nan), lv])
    win = np.lib.stride_tricks.sliding_window_view(pad, w)[k] if len(pad) >= w else None
    srt = np.sort(win, 1)
    m = np.minimum(k, w)
    lo, hi = np.maximum((m - 1) // 2, 0), m // 2
    r = np.arange(len(days))
    med = np.where(ok, (srt[r, lo] + srt[r, np.minimum(hi, w - 1)]) / 2, 0)
    put('a10_log', base); put('a5_over', np.log(a5) - base); put('a3_over', np.log(a3) - base); put('a30_over', np.log(a30) - base); put('med_over', med - base)
    put('last_over', lv[np.maximum(k - 1, 0)] - base)
    top5 = np.nanmax(np.where(np.isnan(win[:, -5:]), -np.inf, win[:, -5:]), 1)
    put('max5_share', np.exp(top5) / (a5 * np.minimum(np.maximum(k, 1), 5)))
    put('sd10', np.sqrt(np.maximum(mean(L2, 10) - l10 ** 2, 0)))
    put('slope', mean(L, 5) - mean(L, 20)); put('n_hist', np.minimum(k, 300))
    h1, h0 = np.searchsorted(d, days - 150, 'right'), np.searchsorted(d, days - 210, 'right')
    half = np.where(h1 - h0 >= 3, (V[h1] - V[h0]) / np.maximum(h1 - h0, 1), np.nan)
    put('half_year_over', np.log(half) - base)
    put('hist_age', days - d[np.maximum(k - 10, 0)]); put('gap', days - d[np.maximum(k - 1, 0)])
    put('posts28', k - np.searchsorted(d, days - GAP - 28, 'right')); put('posts90', k - np.searchsorted(d, days - GAP - 90, 'right'))
    put('secs10', mean(cs(t.secs[a:b].astype(float)), 10))
    lr = np.nan_to_num(t.likes[a:b].astype(float) / v, nan=0.0)
    Q = cs(lr)
    put('like10', mean(Q, 10)); put('like_jump', np.log((mean(Q, 2) + 1e-4) / (mean(Q, 12) + 1e-4)))
    wa, wb = t.wfirst[c], t.wfirst[c + 1]
    if wb - wa >= 2:
        wd, wf, wv = t.wd[wa:wb], t.wf[wa:wb], t.wv[wa:wb]
        at = lambda back: np.searchsorted(wd, days - GAP - back, 'right') - 1
        now, p4, p12 = at(0), at(28), at(84)
        have = now >= 0
        f = np.where(have, np.maximum(wf[np.maximum(now, 0)], 1), np.nan)
        put('followers', np.log(f)); put('views_per_follower', base - np.log(f))
        put('fgrow4', np.where(p4 >= 0, np.log(f / np.maximum(wf[np.maximum(p4, 0)], 1)), np.nan)); put('fgrow12', np.where(p12 >= 0, np.log(f / np.maximum(wf[np.maximum(p12, 0)], 1)), np.nan))
        r4 = np.where((p4 >= 0) & (now > p4), (wv[np.maximum(now, 0)] - wv[np.maximum(p4, 0)]) / 4, np.nan); r12 = np.where((p12 >= 0) & (now > p12), (wv[np.maximum(now, 0)] - wv[np.maximum(p12, 0)]) / 12, np.nan)
        put('chan_views4_over', np.log(np.maximum(r4, 1)) - base); put('chan_views_trend', np.log(np.maximum(r4, 1) / np.maximum(r12, 1)))
    put('category', t.cat[c]); put('kind', np.where(kinds == 0, np.nan, kinds)); put('group', np.where(groups == 0, np.nan, groups))
    seen = np.maximum(k, 1)
    typical = np.where(ok, mean(L, 30), 0)

    def like_this(mask, n_name, o_name, s_name, pick):
        """How videos of the same kind did against this creator's typical one."""
        P = np.flatnonzero(mask)
        q = np.searchsorted(P, k[pick])
        C = cs(lv[P])
        m8 = np.minimum(q, 8)
        X[pick, col[n_name]] = q
        # Few videos lean on the creator's own typical result.
        X[pick, col[o_name]] = np.where(q > 0, (C[q] - C[q - m8] - m8 * typical[pick]) / (m8 + 3), 0)
        if s_name:
            X[pick, col[s_name]] = q / seen[pick]

    for x in np.unique(kinds):
        if x:
            like_this(kd == x, 'kind_n', 'kind_over', 'kind_share', kinds == x)
    for x in np.unique(groups):
        if x:
            on = (gr == x).any(1)
            like_this(on, 'group_n', 'group_over', 'group_share', groups == x)
            for y in np.unique(kinds[groups == x]):
                if y:
                    like_this(on & (kd == y), 'both_n', 'both_over', None, (groups == x) & (kinds == y))
    put('topic_growth', np.where(groups > 0, t.trend.growth(groups, days), 0)); put('topic_growth_before', np.where(groups > 0, t.trend.growth(groups, days, 28), 0))
    put('topic_heat', np.where(groups > 0, t.heat.now(groups, days), 0)); put('topic_heat_before', np.where(groups > 0, t.heat.now(groups, days, 28), 0))
    weeks, back = np.unique(days // 7, return_inverse=True)
    grow = np.stack([t.scout_groups.next(int(w * 7))[0] for w in weeks])
    put('topic_next', np.where(groups > 0, grow[back, groups], 0))
    X[~ok] = np.nan
    return X, np.where(ok, a5, np.nan), np.where(ok, a10, np.nan), np.where(ok, np.exp(med), np.nan)


def shares(t, c, d0, last=40):
    """Share of the creator's last videos known on day d0 for each group. A video on two topics counts half for each."""
    a = t.first[c]
    k = np.searchsorted(t.d[a:t.first[c + 1]], d0 - GAP, 'right')
    g = t.g[a + max(0, k - last):a + k]
    w = (g > 0).sum(1)
    out = np.zeros(len(GROUPS))
    for i in range(3):
        m = g[:, i] > 0
        np.add.at(out, g[m, i], 1 / w[m])
    return out / max(1, len(g))
