"""The second baseline of the brief: a language model guesses the same 200 videos from the same facts, ten to a request.

  python model/intel/guess.py data/model/guess_rows.json results/guess.json

The key comes from GROQ_API_KEY or app/.env.local. It is never printed or saved. Sent: ten rounded view counts, followers, topic and kind for each
of 200 videos, with new random codes and no names. Never sent: the real results. Saved: totals only, never a row.
"""
import json, os, sys, time, urllib.request
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
URL, MODEL = os.environ.get('MODEL_URL', 'https://api.groq.com/openai/v1/chat/completions'), 'openai/gpt-oss-120b'
ASK = '''You guess how many views YouTube videos will have about two months after they are posted.
For each code you get what was known before the video went up: its topic, its kind, and the creator's last ten videos, oldest first.
Give your best guess of the average result you would expect, so that large hits count.
Answer with one JSON object and nothing else, with every code and a whole number: {"V001": 12000, "V002": 3400}'''


def key():
    k = os.environ.get('GROQ_API_KEY')
    f = os.path.join(HERE, '..', '..', 'app', '.env.local')
    if not k and os.path.exists(f):
        k = next((x.split('=', 1)[1].strip().strip('"\'') for x in open(f, encoding='utf-8') if x.startswith('GROQ_API_KEY=')), None)
    return k or sys.exit('No key. Put GROQ_API_KEY in app/.env.local')


def ask(rows, k):
    body = dict(model=MODEL, temperature=0, max_completion_tokens=3000, reasoning_effort='low', response_format={'type': 'json_object'}, messages=[{'role': 'system', 'content': ASK}, {'role': 'user', 'content': json.dumps({r['code']: r['facts'] for r in rows})}])
    for n in range(6):
        try:
            q = urllib.request.Request(URL, json.dumps(body).encode(), {'authorization': 'Bearer ' + k, 'content-type': 'application/json', 'user-agent': 'sia-test'})
            a = json.loads(json.load(urllib.request.urlopen(q, timeout=90))['choices'][0]['message']['content'])
            return {r['code']: float(a[r['code']]) for r in rows if isinstance(a.get(r['code']), (int, float)) and a[r['code']] > 0}
        except Exception as e:
            print('waiting,', type(e).__name__, flush=True)
            time.sleep(20 * (n + 1))
    return {}


def miss(p, y):
    p = np.maximum(p, 1)
    return 2 * (y * np.log(y / p) - (y - p))


def main():
    rows, k, got = json.load(open(sys.argv[1], encoding='utf-8')), key(), {}
    for i in range(0, len(rows), 10):
        got.update(ask(rows[i:i + 10], k))
        print(f'{len(got)} of {len(rows)}', flush=True)
        time.sleep(float(os.environ.get('PAUSE', 8)))
    have = [r for r in rows if r['code'] in got]
    col = lambda n: np.array([r[n] for r in have], float)
    y, m = col('real'), {'sia': col('sia'), 'last5': col('last5'), 'last10': col('last10'), 'language model': np.array([got[r['code']] for r in have])}
    g = np.random.default_rng(1)
    pick = [g.integers(0, len(y), len(y)) for _ in range(2000)]

    def lower(a, b):
        A, B = miss(m[a], y), miss(m[b], y)
        z = [100 * (1 - A[i].sum() / B[i].sum()) for i in pick]
        return [round(float(x), 1) for x in (100 * (1 - A.sum() / B.sum()), *np.quantile(z, [.025, .975]))]
    R = dict(model=MODEL, videos=len(y), not_answered=len(rows) - len(y), prompt=ASK, sia_over_language_model=lower('sia', 'language model'), language_model_over_last10=lower('language model', 'last10'),
             typical_miss_times={n: round(float(np.exp(np.median(np.abs(np.log(y / np.maximum(p, 1)))))), 2) for n, p in m.items()})
    json.dump(R, open(sys.argv[2], 'w', encoding='utf-8'), indent=1)
    print({k: v for k, v in R.items() if k != 'prompt'})


main()
