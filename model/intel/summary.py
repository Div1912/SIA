"""Turns results.json into the words and bars of the How we tested page. Every number comes from the file, wins and losses alike.

  python model/intel/summary.py results/final.json results/summary.json
"""
import json, os, sys

R = json.load(open(sys.argv[1], encoding='utf-8'))
GUESS = os.path.join(os.path.dirname(sys.argv[1]), 'guess.json')
G = json.load(open(GUESS, encoding='utf-8')) if os.path.exists(GUESS) else None
P = {k: v for k, v in R['plans'].items() if k.startswith('price power')}
EVEN, CHEAP = P['price power 1.0'], P['price power 0.75']


def line(label, v, ratio=False):
    a = [round(100 * (x - 1), 1) for x in v] if ratio else [round(x, 1) for x in v]
    return {'label': label, 'value': a[0], 'low': a[1], 'high': a[2], 'unit': '%'}


def sure(v, zero=0):
    return 'better' if v[1] > zero else 'worse' if v[2] < zero else 'level'


def later():
    a = R['better_than_a10']
    new = R['better_than_a10_unseen_creators']
    say = {'better': f'Yes. Its miss is {a[0]:.0f}% lower than the average of a creator’s last ten videos.', 'level': 'Level with the average of the last ten videos. Not a win.', 'worse': 'No. The plain average of the last ten videos did better.'}[sure(a)]
    m = R['typical_miss_times']
    facts = [f"On {R['videos']:,} videos by {R['creators']:,} creators of a size a plan can buy.",
             f"A typical single video lands {m['sia']} times off our expected number, {m['last5']} times off the last five and {m['last10']} times off the last ten.{' There the plain averages win. Ours is made for total views, where hits count, and one video usually gets less.' if m['sia'] > min(m['last5'], m['last10']) else ''}"]
    if sure(new) != 'better':
        facts.append('For creators it had never seen, the gain is not proven.')
    return {'say': say, 'won': sure(a) == 'better', 'facts': facts,
            'lines': [line('Against the last ten', a), line('Against the last five', R['better_than_a5']), line('Creators it had never seen, last ten', new), line('Every creator, any size, last ten', R['everyone']['as_is_over_last10'])] + ([line(f"A language model given the same facts, {G['videos']} videos", G['sia_over_language_model'])] if G else [])}


def span():
    x = R['range']['inside']
    ok = .75 <= x <= .85
    return {'say': f"{'Yes' if ok else 'No'}. {100 * x:.0f} in 100 real results landed inside. We promised about 80.", 'won': ok, 'facts': [f"{100 * R['range']['too_low']:.0f} in 100 came in under it, and {100 * R['range']['too_high']:.0f} went over.", 'The range is wide on purpose. One video is hard to call.'], 'split': [round(100 * R['range']['too_low']), 100 - round(100 * R['range']['too_low']) - round(100 * R['range']['too_high']), round(100 * R['range']['too_high'])], 'lines': []}


def plan():
    a = EVEN['sia_over_last10']
    b = CHEAP['sia_over_last10']
    won = a[1] > 1 and b[1] > 1
    lim = R['plans'].get('under_limit_over_rest_views_per_rupee')
    facts = [f"{EVEN['plans']} plans at each of two price rules. In the first, a price rises evenly with views. In the second, big names cost less per view.",
             f"The plans brought {100 * R['real_over_promised_after_the_cut']:.0f}% of the views they promised{', so the promise was too high' if R['real_over_promised_after_the_cut'] < .9 else ''}."] + ([f"Since the test, the app promises less: {100 * R['plans']['real_over_promised']:.0f}% of the plain forecast, not {100 * R['haircut_used']:.0f}%. That new cut has not met a test of its own yet."] if R['real_over_promised_after_the_cut'] < .9 else [])
    if lim:
        facts.append(f"Creators under their Pay up to limit brought {lim[0]:.2f} times the views per rupee of those over it ({lim[1]:.2f} to {lim[2]:.2f}). {'The whole range is above 1.' if lim[1] > 1 else 'So we have not proven that one creator under the limit beats one over it. What held up is the whole plan.'}")
    five = [x['sia_over_last5'] for x in (EVEN, CHEAP)]
    say = f"Yes, against the most followed people and the average of the last ten. {'Against the last five too.' if all(x[1] > 1 for x in five) else 'Against the last five it is not proven.'}" if won else 'They beat the most followed people. Against the best recent averages it is not proven.' if EVEN['sia_over_most_followed'][1] > 1 else 'Not proven.'
    return {'say': say, 'won': won, 'facts': facts, 'lines': [line('Against the last ten, even prices', a, True), line('Against the last ten, big names cheaper', b, True), line('Against the last five, even prices', five[0], True), line('Against the last five, big names cheaper', five[1], True)]
            + [line('Against the most followed, even prices', EVEN['sia_over_most_followed'], True)]}


def agents():
    z = R['scout']['topics']
    k = next(x for x in z if x.startswith('right_in_top'))
    a = R['auditor_planted']
    other = EVEN['sia_over_trend_the_other_way']
    aud = EVEN['sia_over_auditor_the_other_way']
    on = R['auditor_moves_money']
    facts = [f"Trend Scout: of its ten fastest topics, {z[k]['scout']} were right, against {z[k]['last month repeats']} if last month repeats and {z['chance']} by chance. Over {z['weeks']} weeks.",
             f"Campaign Auditor: we hid bought views in real histories. It caught {100 * a['views_bought_2.5x']['caught']:.0f} in 100 small cases and {100 * a['views_bought_6x']['caught']:.0f} in 100 large ones, and wrongly called {100 * a['honest_hit_4.5x_wrongly_called']['auditor']:.0f} in 100 honest hits.",
             'An agent moves money only after plans or forecasts got better with it on earlier dates. The others tell you what to ask and change no price.']
    facts.append(f"In the final test the auditor made no clear difference either way: {100 * (aud[0] - 1):.0f}% ({100 * (aud[1] - 1):.0f}% to {100 * (aud[2] - 1):.0f}%).".replace('-', 'minus ')) if not on and aud[1] < 1 < aud[2] else None
    return {'say': 'Influencer Intel moves the money. The other two find real things, but have not earned a say on price.' if not R['trend_moves_money'] and not on else 'More than one agent has earned a say on price.', 'won': False, 'facts': facts,
            'lines': [line('This plan against one where the trend moves money' if not R['trend_moves_money'] else 'This plan against one without the trend', other, True), line('This plan against one without the auditor' if on else 'This plan against one where the auditor moves money', aud, True)]}


json.dump({'version': 1, 'state': 'final', 'note': 'Made by model/intel/summary.py from the final test. Not typed by hand.', 'checks': {'later': later(), 'range': span(), 'plan': plan(), 'agents': agents()}}, open(sys.argv[2], 'w', encoding='utf-8'), indent=2, ensure_ascii=False)
