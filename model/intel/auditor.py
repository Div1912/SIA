"""Campaign Auditor: looks at a creator's own numbers on a day, using only what came before it, and says what is odd and why.
It never says that somebody cheated. It says what to ask before paying."""
import numpy as np

REASONS = {
    'views': 'their last two videos jumped with fewer likes than usual',
    'followers': 'their followers jumped in one week and their views did not',
    'likes': 'their videos get far fewer likes than others of their size',
    'subject': 'they have just changed what they post about',
}
THIN = 'they have posted only a few videos lately'
KEEP = {'views': .96, 'followers': .98, 'likes': .98, 'subject': .98}  # clean creators who stay below the cut


def odd_views(lv, like):
    """Last two videos against the ten before: views up and likes per view down. A hit that people like scores near zero."""
    # Hidden or missing likes say nothing about anybody, so they never count against a creator.
    if np.isfinite(like[:-2]).sum() < 6 or not np.isfinite(like[-2:]).all():
        return 0.0
    was, now = lv[:-2], lv[-2:]
    jump = (now.mean() - np.median(was)) / max(.25, was.std())
    drop = np.log((np.nanmedian(like[:-2]) + 1e-4) / (like[-2:].mean() + 1e-4))
    # Likes per view wobble by themselves, so a small dip does not count.
    return max(0.0, jump) * max(0.0, drop - .25)


def odd_followers(lf, lw):
    """Biggest one week rise in followers in the last eight weeks against the usual week, if channel views did not rise with it."""
    if len(lf) < 16:
        return 0.0
    g = np.diff(lf)
    i = len(g) - 8 + int(np.argmax(g[-8:]))
    rest = np.delete(g, i)
    spike = (g[i] - np.median(rest)) / max(.015, rest.std())
    w = np.median(lw[:-1])
    lift = lw[min(i + 1, len(lw) - 1)] - w
    return max(0.0, spike) * float(np.exp(-max(0.0, lift) * 4))


def moved(now, was):
    """How much of what they post about is new: 0 the same, 1 all new."""
    return float(1 - np.minimum(now, was).sum())


class Auditor:
    def __init__(self, t, gap, groups):
        self.t, self.gap, self.groups, self.days, self.cut, self.trust, self.one = t, gap, groups, {}, None, {}, []

    def history(self, c, d0):
        t = self.t
        a = t.first[c]
        k = a + np.searchsorted(t.d[a:t.first[c + 1]], d0 - self.gap, 'right')
        w0 = t.wfirst[c]
        w = w0 + np.searchsorted(t.wd[w0:t.wfirst[c + 1]], d0 - self.gap, 'right')
        s, ws = slice(k - 12, k), slice(max(w0, w - 27), w)
        v = t.v[s] if k - a >= 12 else np.ones(0)
        like = t.likes[s] / v if len(v) else v
        like = np.where(like > 0, like, np.nan)  # no count, or hidden
        lf = np.log(np.maximum(t.wf[ws], 1))
        return dict(n=k - a, lv=np.log(v), like=like, since=d0 - t.d[k - 3] if k - a >= 12 else 999,
                    lf=lf, lw=np.log(np.maximum(np.diff(t.wv[ws], prepend=np.nan if ws.stop == ws.start else t.wv[ws.start]), 1)) if len(lf) > 1 else np.zeros(len(lf)), g=t.g[max(a, k - 40):k])

    def mix(self, g):
        m = np.bincount(g[g > 0], minlength=self.groups).astype(float)
        return m / max(1, m.sum())

    def score(self, h):
        """Four numbers, the third still to be compared with others of their size."""
        if h['n'] < 12:
            return np.zeros(4)
        like = -np.log(np.nanmedian(h['like']) + 1e-4) if np.isfinite(h['like']).sum() >= 8 else np.nan
        new, old = h['g'][-10:], h['g'][:-10]
        # A change of subject needs enough videos with a known subject on both sides.
        subject = moved(self.mix(new), self.mix(old)) if (new[:, 0] > 0).sum() >= 5 and (old[:, 0] > 0).sum() >= 10 else 0.0
        return np.array([odd_views(h['lv'], h['like']), odd_followers(h['lf'], h['lw']), like, subject])

    def day(self, d0):
        """Everyone on one day."""
        if d0 not in self.days:
            H = [self.history(c, d0) for c in range(self.t.n)]
            X = np.array([self.score(h) for h in H])
            size = np.array([h['lv'].mean() if h['n'] >= 12 else 0 for h in H])
            cat, thin = self.t.cat, np.array([h['n'] < 12 or h['since'] > 75 for h in H])
            # Likes against the middle of their own category, by size.
            band = np.digitize(size, np.log([1e3, 1e4, 1e5, 1e6]))
            mid = np.zeros(self.t.n)
            for x in np.unique(cat):
                for y in np.unique(band):
                    m = (cat == x) & (band == y) & ~thin & np.isfinite(X[:, 2])
                    if m.sum() >= 20:
                        mid[(cat == x) & (band == y)] = np.median(X[m, 2])
                    else:
                        mid[(cat == x) & (band == y)] = np.inf
            X[:, 2] = np.nan_to_num(np.maximum(0, X[:, 2] - mid))
            self.days[d0] = (X, thin, mid)
        return self.days[d0]

    def settle(self, d0):
        X, thin, _ = self.day(d0)
        self.cut = [max(float(np.quantile(X[~thin, i], KEEP[r])), .15) for i, r in enumerate(REASONS)]
        # Overlap runs from 0 to 1, so a cut near 1 could never be passed.
        self.cut[3] = min(self.cut[3], .8)

    def verdict(self, d0):
        """One reason per creator: '' clear, 'thin', or the reason that is furthest over its cut. And the trust factor."""
        X, thin, _ = self.day(d0)
        over = X / np.array(self.cut)
        names = list(REASONS)
        why = np.array([names[i] if o[i] > 1 else '' for o, i in zip(over, over.argmax(1))], dtype=object)
        why[thin] = 'thin'
        return why, np.array([self.trust.get(w, 1.0) for w in why])

    def planted(self, d0, n=3000):
        """Puts known problems into real histories and counts how many are caught, and how often a clean one is called odd."""
        g = np.random.default_rng(2027)
        X, thin, mid = self.day(d0)
        who = g.permutation(np.flatnonzero(~thin))[:n]
        H = [self.history(c, d0) for c in who]
        cut = np.array(self.cut)

        def caught(change, only=None):
            hit = []
            for h, c in zip(H, who):
                h = dict(h)
                change(h)
                x = self.score(h)
                x[2] = np.nan_to_num(max(0, x[2] - mid[c]) if np.isfinite(x[2]) else 0.0)
                hit.append((x > cut).any() if only is None else x[only] > cut[only])
            return round(float(np.mean(hit)), 3)

        def views(up, likes):
            def f(h):
                h['lv'], h['like'] = np.r_[h['lv'][:-2], h['lv'][-2:] + up], np.r_[h['like'][:-2], h['like'][-2:] * likes]
            return f

        def followers(up, seen=0.0):
            def f(h):
                if len(h['lf']) >= 16:
                    h['lf'] = np.r_[h['lf'][:-3], h['lf'][-3:] + up]
                    h['lw'] = np.r_[h['lw'][:-3], h['lw'][-3] + seen, h['lw'][-2:]]
            return f

        def subject(h):
            o = H[g.integers(len(H))]['g']
            if len(o) >= 10 and len(h['g']) >= 20:
                h['g'] = np.r_[h['g'][:-10], o[-10:]]

        jump = lambda lv: (lv[-2:].mean() - lv[:-2].mean()) / max(.25, lv[:-2].std())
        base = np.array([jump(h['lv']) for h in H])
        alarm = float(np.mean([self.score(h)[0] > cut[0] for h in H]))
        line = np.quantile(base, 1 - max(alarm, 1e-3))
        rule = lambda up: round(float(np.mean([jump(np.r_[h['lv'][:-2], h['lv'][-2:] + up]) > line for h in H])), 3)
        return {'creators': len(H), 'clean_called_odd': caught(lambda h: None),
                'views_bought_2.5x': {'caught': caught(views(.9, .4), 0), 'simple_jump_rule': rule(.9)}, 'views_bought_6x': {'caught': caught(views(1.8, .2), 0), 'simple_jump_rule': rule(1.8)},
                'honest_hit_4.5x_wrongly_called': {'auditor': caught(views(1.5, 1.0), 0), 'simple_jump_rule': rule(1.5)},
                'followers_bought_20_percent': caught(followers(np.log(1.2)), 1), 'followers_bought_50_percent': caught(followers(np.log(1.5)), 1), 'honest_followers_after_a_hit_wrongly_called': caught(followers(np.log(1.2), 1.5), 1),
                'likes_cut_to_a_fifth': caught(lambda h: h.update(like=h['like'] * .2), 2), 'hidden_likes_wrongly_called': caught(lambda h: h.update(like=h['like'] * np.nan), 2), 'no_likes_shown': round(float(np.mean([np.isfinite(h['like']).sum() < 8 for h in H])), 3), 'new_subject': caught(subject, 3)}
