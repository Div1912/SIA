"""Turns results.json into the words and bars of the How we tested page. Every number comes from the file, wins and losses alike.

  python model/intel/summary.py results/final.json results/summary.json
"""
import json, sys

R = json.load(open(sys.argv[1], encoding='utf-8'))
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
             f"A typical single video lands {m['sia']} times off our expected number, and {m['last10']} times off the average of the last ten. Expected views allow for hits, so one video usually gets less."]
    if sure(new) != 'better':
        facts.append('For creators it had never seen, the gain is not proven.')
    return {'say': say, 'won': sure(a) == 'better', 'facts': facts,
            'lines': [line('Against the last ten', a), line('Against the last five', R['better_than_a5']), line('Creators it had never seen, last ten', new), line('Every creator, any size, last ten', R['everyone']['as_is_over_last10'])]}


def span():
    x = R['range']['inside']
    ok = .75 <= x <= .85
    return {'say': f"{'Yes' if ok else 'No'}. {100 * x:.0f} in 100 real results landed inside. We promised about 80.", 'won': ok, 'facts': [f"{100 * R['range']['too_low']:.0f} in 100 came in under it, and {100 * R['range']['too_high']:.0f} went over.", 'The range is wide on purpose. One video is hard to call.'], 'lines': []}


def plan():
    a = EVEN['sia_over_last10']
    b = CHEAP['sia_over_last10']
    won = a[1] > 1 and b[1] > 1
    lim = R['plans'].get('under_limit_over_rest_views_per_rupee')
    facts = [f"{EVEN['plans']} plans at each of two price rules. In the first, a price rises evenly with views. In the second, big names cost less per view.",
             f"The plans brought {100 * R['real_over_promised_after_the_cut']:.0f}% of the views we promise on screen."]
    if lim:
        facts.append(f"Creators under their Pay up to limit brought {lim[0]:.1f} times the views per rupee of those over it, {'whole range above 1' if lim[1] > 1 else 'but that is not proven'} ({lim[1]:.1f} to {lim[2]:.1f}).")
    say = 'Yes. They beat the most followed people and the best recent averages.' if won else 'They beat the most followed people. Against the best recent averages it is not proven.' if EVEN['sia_over_most_followed'][1] > 1 else 'Not proven.'
    return {'say': say, 'won': won, 'facts': facts, 'lines': [line('Against the last ten, even prices', a, True), line('Against the last ten, big names cheaper', b, True), line('Against the last five, even prices', EVEN['sia_over_last5'], True)]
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
    return {'say': 'Influencer Intel moves the money. The other two find real things, but have not earned a say on price.' if not R['trend_moves_money'] and not on else 'More than one agent has earned a say on price.', 'won': False, 'facts': facts,
            'lines': [line('This plan against one where the trend moves money' if not R['trend_moves_money'] else 'This plan against one without the trend', other, True), line('This plan against one without the auditor' if on else 'This plan against one where the auditor moves money', aud, True)]}


json.dump({'version': 1, 'state': 'final', 'note': 'Made by model/intel/summary.py from the final test. Not typed by hand.', 'checks': {'later': later(), 'range': span(), 'plan': plan(), 'agents': agents()}}, open(sys.argv[2], 'w', encoding='utf-8'), indent=2, ensure_ascii=False)
