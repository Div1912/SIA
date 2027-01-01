"""The same planner as the app, in numpy: 4 to 8 creators, 1 to 3 videos each, at most 35% of the money on one."""
import numpy as np
from table import SET

STEP = 500
LOW, HIGH = SET['creators']
NONE = -1e15


def grid(price, value, most, budget):
    """D[k, b]: most views from exactly k creators for at most b steps of money."""
    S = budget // STEP
    D = np.full((HIGH + 1, S + 1), NONE)
    D[0] = 0
    took = np.zeros((len(price), HIGH + 1, S + 1), np.int8)
    cap = SET['share'] * budget + 1e-6
    for i in range(len(price)):
        old = D[:-1].copy()
        for n in range(1, most[i] + 1):
            w = int(np.ceil(n * price[i] / STEP))
            if n * price[i] > cap or w > S or value[i] <= 0:
                break
            x = old[:, :S + 1 - w] + n * value[i]
            better = x > D[1:, w:] + 1e-9
            D[1:, w:][better] = x[better]
            took[i, 1:, w:][better] = n
    return D, took


def solve(price, value, most, budget=None):
    """Videos per creator, all zero when no plan fits."""
    budget = budget or SET['budget']
    keep = np.flatnonzero((value > 0) & (price <= SET['share'] * budget))
    # Creators who are neither cheap for their views nor big can never be picked, so leave them out early.
    if len(keep) > 90:
        keep = np.union1d(keep[np.argsort(-value[keep] / price[keep])[:60]], keep[np.argsort(-value[keep])[:40]])
    out = np.zeros(len(price), int)
    if len(keep) < LOW:
        return out
    D, took = grid(price[keep], value[keep], most[keep], budget)
    b = D.shape[1] - 1
    k = LOW + int(np.argmax(D[LOW:, b]))
    if D[k, b] < 0:
        return out
    for j in range(len(keep) - 1, -1, -1):
        n = took[j, k, b]
        if n:
            out[keep[j]] = n
            b -= int(np.ceil(n * price[keep[j]] / STEP))
            k -= 1
            if not k:
                break
    return out


def most_followed(price, followers, budget=None):
    """One video each from the most followed people the money allows."""
    budget = budget or SET['budget']
    out, left = np.zeros(len(price), int), budget
    for i in np.argsort(-followers):
        if price[i] <= min(left, SET['share'] * budget):
            out[i] = 1
            left -= price[i]
            if out.sum() == HIGH:
                break
    return out


def limits(price, value, most, who, budget=None):
    """"Pay up to" for one video from each creator in who: the highest price at which the best plan with them is still as good."""
    budget = budget or SET['budget']
    S = budget // STEP
    out = np.zeros(len(who))
    for j, i in enumerate(who):
        others = np.arange(len(price)) != i
        D, _ = grid(price[others], value[others], most[others], budget)
        best = D[LOW:, S].max()
        withher = D[LOW - 1:HIGH].max(0) + value[i]
        w = np.flatnonzero(withher[::-1] >= best - 1e-9)
        out[j] = min(w.max() * STEP, SET['share'] * budget) if len(w) and best > 0 else 0
    return out
