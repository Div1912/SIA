"""Trend Scout: which topics will have a bigger share of all videos over the next four weeks, and which get more views than usual now.
Everything for a day is worked out from videos posted before it."""
import numpy as np

MONTH = 28


class Scout:
    """top: one topic per video (or -1). Learns from every past week whose next four weeks were already over."""

    def __init__(self, top, days, names, first):
        self.names, self.first = names, first
        last = int(days.max()) + 2
        C = np.zeros((len(names), last + 1))
        m = (top >= 0) & (days >= 0)
        np.add.at(C, (top[m], days[m]), 1)
        self.S = np.concatenate([np.zeros((len(names), 1)), np.cumsum(C, 1)], 1)
        self.cache = {}

    def share(self, e, w):
        n = self.S[:, e] - self.S[:, e - w]
        return (n + 5) / (n.sum() + 5 * len(n))

    def facts(self, e):
        s = self.share
        return np.stack([np.log(s(e, 28) / s(e - 28, 28)), np.log(s(e, 7) / s(e - 7, 21)), np.log(s(e, 28) / s(e, 84)), np.log(s(e - 28, 28) / s(e - 56, 28))], 1)

    def came(self, e):
        return np.log(self.share(e + MONTH, MONTH) / self.share(e, MONTH))

    def next(self, d):
        """(growth in log share over the next four weeks, its usual miss) for each topic on day d. NaN until ten past weeks can teach it."""
        e = int(self.first + ((d - self.first) // 7) * 7)
        if e not in self.cache:
            past = list(range(self.first, e - MONTH + 1, 7))
            if len(past) < 10:
                self.cache[e] = (np.full(len(self.names), np.nan), np.nan)
            else:
                X, Y = np.concatenate([self.facts(x) for x in past]), np.concatenate([self.came(x) for x in past])
                # Small topics jump about, so they teach less.
                w = np.concatenate([np.sqrt(self.S[:, x] - self.S[:, x - MONTH]) for x in past]) + .1
                A = X * w[:, None]
                b = np.linalg.solve(A.T @ X + w.sum() * .002 * np.eye(X.shape[1]), A.T @ Y)
                self.cache[e] = (self.facts(e) @ b, float(np.sqrt(np.average((Y - X @ b) ** 2, weights=w))))
        return self.cache[e]


def test(sc, weeks, big, ask=10):
    """Against two simple rules: last month repeats, and nothing changes."""
    hits, err = {'scout': [], 'last month repeats': []}, {'scout': [], 'last month repeats': [], 'nothing changes': []}
    inside = []
    for d in weeks:
        g, sd = sc.next(d)
        if np.isnan(sd):
            continue
        e = int(sc.first + ((d - sc.first) // 7) * 7)
        y, last = sc.came(e)[big], sc.facts(e)[big, 0]
        g = g[big]
        true = set(np.argsort(-y)[:ask])
        hits['scout'].append(len(true & set(np.argsort(-g)[:ask]))); hits['last month repeats'].append(len(true & set(np.argsort(-last)[:ask])))
        for k, x in (('scout', g), ('last month repeats', last), ('nothing changes', 0 * g)):
            err[k].append(np.abs(y - x))
        inside.append(np.mean(np.abs(y - g) <= 1.28 * sd))
    if not inside:
        return {'weeks': 0}
    E = {k: np.array(v).mean(0) for k, v in err.items()}  # one number per topic
    r = np.random.default_rng(1)
    pick = [r.integers(0, big.sum(), big.sum()) for _ in range(1000)]

    def lower(k):
        z = [100 * (1 - E['scout'][i].mean() / E[k][i].mean()) for i in pick]
        return [round(float(x), 2) for x in (100 * (1 - E['scout'].mean() / E[k].mean()), *np.quantile(z, [.025, .975]))]
    return {'topics': int(big.sum()), 'weeks': len(inside), f'right_in_top_{ask}': {k: round(float(np.mean(v)), 2) for k, v in hits.items()}, 'chance': round(ask * ask / max(1, int(big.sum())), 2),
            'miss_lower_than_last_month_repeats': lower('last month repeats'), 'miss_lower_than_nothing_changes': lower('nothing changes'), 'inside_its_80_range': round(float(np.mean(inside)), 3)}


class Heat:
    """Views against each creator's own recent typical, added up by topic: above zero means this topic gets more than usual now."""

    def __init__(self, t, groups, gap):
        L = np.concatenate([[0.0], np.cumsum(np.log(t.v))])
        i = np.arange(len(t.v))
        lo = np.maximum(i - 10, t.first[t.c])
        n = i - lo
        over = np.where(n >= 5, np.log(t.v) - (L[i] - L[lo]) / np.maximum(n, 1), np.nan)
        over = np.clip(over, -2.5, 2.5)
        ok = np.isfinite(over)
        last = int(t.d.max()) + 2
        self.gap, self.sum, self.n = gap, np.zeros((groups, last + 1)), np.zeros((groups, last + 1))
        for k in range(3):
            m = ok & (t.g[:, k] > 0)
            np.add.at(self.sum, (t.g[m, k], t.d[m]), over[m]); np.add.at(self.n, (t.g[m, k], t.d[m]), 1)
        # Row 0 is every video, the level that the topics are compared with.
        np.add.at(self.sum[0], t.d[ok], over[ok]); np.add.at(self.n[0], t.d[ok], 1)
        z = np.zeros((groups, 1))
        self.sum, self.n = np.concatenate([z, np.cumsum(self.sum, 1)], 1), np.concatenate([z, np.cumsum(self.n, 1)], 1)

    def now(self, g, d, back=0):
        e = np.clip(np.asarray(d) - self.gap + 1 - back, MONTH, self.sum.shape[1] - 1)
        s = lambda x: self.sum[x, e] - self.sum[x, e - MONTH]
        n = lambda x: self.n[x, e] - self.n[x, e - MONTH]
        every = s(0) / np.maximum(n(0), 1)
        return (s(g) - n(g) * every) / (n(g) + 200)
