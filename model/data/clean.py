"""Raw YouNiverse files in, small clean tables out. Needs only Python 3.8 or newer, nothing to install.

  python -I clean.py --raw data/raw --out data/clean

Reads straight from the .gz files and writes only inside --out. Two kinds of table come out:
  share/    codes and numbers only. No names, titles, links or video ids.
            Each file stays under 25 MB. The codes are random, and views are rounded to three figures.
  private/  titles, tags, the secret behind the codes, and the key from code to channel. Never leaves this computer and never goes into Git.
"""
import argparse, csv, gzip, hashlib, hmac, io, json, os, random, secrets, sys, time
from collections import Counter
from datetime import date, timedelta

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from words import INDIA, NOT_A_CREATOR, kind_of, topics_of  # noqa: E402

SPLIT = json.load(open(os.path.join(HERE, '..', 'splits.json'), encoding='utf-8'))
IN = SPLIT['who_is_in']
SINCE, UNTIL = SPLIT['history_from'], IN['counted_until']
RECENT = (date.fromisoformat(UNTIL) - timedelta(days=180)).isoformat()
ROWS_A_PART = 1_200_000
# Very active creators must still have a past before the test. So: everything from this day on, and at least the
# latest 300 known before the test. Who is in is settled on all videos.
KEEP_ALL_FROM, KEEP_LATEST = '2018-10-01', 300
WEEKS_FROM = '2018-07-01'
csv.field_size_limit(10 ** 9)


def whole(x):
    try:
        return max(0, int(float(x)))
    except (TypeError, ValueError, OverflowError):
        return None


def three(x):
    """184,267 becomes 184,000. Exact counts would point at a video."""
    if x is None or x < 1000:
        return '' if x is None else x
    p = 10 ** (len(str(x)) - 3)
    return round(x / p) * p


def our_secret(folder):
    """Made once on this computer. Without it nobody can turn a code back into a channel, even with the public files."""
    path = os.path.join(folder, 'secret.txt')
    if not os.path.exists(path):
        with open(path, 'w') as f:
            f.write(secrets.token_hex(32))
    return bytes.fromhex(open(path).read().strip())


def keep(rows):
    rows = sorted(rows)
    late = [r for r in rows if r[0] >= KEEP_ALL_FROM]
    before = [r for r in rows if r[0] < KEEP_ALL_FROM]
    known = sum(r[0] <= UNTIL for r in late)
    return before[len(before) - min(len(before), max(0, KEEP_LATEST - known)):] + late


def say(*a):
    print(time.strftime('%H:%M:%S'), *a, flush=True)


def table(path):
    with gzip.open(path, 'rt', encoding='utf-8', errors='replace', newline='') as f:
        yield from csv.DictReader(f, delimiter='\t', quoting=csv.QUOTE_NONE)


def writer(folder, name, head):
    f = io.TextIOWrapper(gzip.open(os.path.join(folder, name), 'wb', compresslevel=6), encoding='utf-8', newline='')
    w = csv.writer(f)
    w.writerow(head)
    return f, w


def why_out(days):
    """None when the creator is in. Only what was known by the last tune day is counted."""
    old = [d for d in days if SINCE <= d <= UNTIL]
    if len(old) < IN['videos_since_history_from']:
        return 'fewer than 40 videos'
    if (date.fromisoformat(max(old)) - date.fromisoformat(min(old))).days < 365:
        return 'less than 12 months'
    if sum(d >= RECENT for d in old) < IN['videos_in_last_180_days']:
        return 'quiet in the last 180 days'
    return None


def lines(path, note):
    """The first 3 GB were cut off on purpose, so the file may end in the middle of a line."""
    with gzip.open(path, 'rb') as f:
        try:
            for raw in f:
                yield raw
        except (EOFError, OSError) as e:
            note['metadata_ended_early'] = type(e).__name__


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--raw', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--most_lines', type=int, default=0, help='for a quick trial run')
    o = ap.parse_args()
    names = os.listdir(o.raw)
    one = lambda s: os.path.join(o.raw, next(n for n in names if n.startswith(s) and n.endswith('.gz')))
    share, private = os.path.join(o.out, 'share'), os.path.join(o.out, 'private')
    os.makedirs(share, exist_ok=True)
    os.makedirs(private, exist_ok=True)
    report, started = {'split': SPLIT['written'], 'trial': bool(o.most_lines)}, time.time()

    channels, out = {}, Counter()
    for r in table(one('df_channels_en')):
        cat = r['category_cc']
        if cat in IN['categories_out']:
            out['category'] += 1
        elif NOT_A_CREATOR.search(r['name_cc'] or ''):
            out['name looks like a company'] += 1
        else:
            channels[r['channel']] = (cat, (r['join_date'] or '')[:10], whole(r['subscribers_cc']), whole(r['videos_cc']), r['name_cc'])
    report['channels_possible'] = len(channels)
    say(len(channels), 'channels could be creators')

    head = ['code', 'date', 'read_days_later', 'seconds', 'views', 'likes', 'kind', 'topics']
    part = {'n': 1, 'rows': 0}
    part['f'], part['w'] = writer(share, 'videos_1.csv.gz', head)
    key = our_secret(private)
    tf, tw = writer(private, 'titles.csv.gz', ['code', 'date', 'video', 'title', 'tags'])
    creators, seen, codes = {}, set(), set()
    n = {'lines': 0, 'videos_kept': 0, 'bad_lines': 0, 'channels_met': 0, 'videos_twice': 0, 'no_views': 0}

    def close(ch, rows):
        reason = why_out([r[0] for r in rows])
        if reason:
            out[reason] += 1
            return
        # Keyed with our secret, so two runs agree here and nobody else can repeat it. A clash takes the next number.
        k = int(hmac.new(key, ch.encode(), hashlib.sha256).hexdigest(), 16) % 900_000 + 100_000
        while k in codes:
            k += 1
        codes.add(k)
        code = f'C{k}'
        mix, india, rows = Counter(), 0, keep(rows)
        if part['rows'] + len(rows) > ROWS_A_PART:  # one creator never spans two files
            part['f'].close()
            part.update(n=part['n'] + 1, rows=0)
            part['f'], part['w'] = writer(share, f"videos_{part['n']}.csv.gz", head)
        part['rows'] += len(rows)
        for day, vid, secs, v, li, read, title, tags in rows:
            tops, kind = topics_of(title, tags[:400]), kind_of(title)
            part['w'].writerow([code, day, read, secs, three(v), three(li), kind, '|'.join(tops)])
            tw.writerow([code, day, vid, title, tags[:400]])
            if day <= UNTIL:
                mix.update(tops[:1])
                india += bool(INDIA.search(title + ' ' + tags))
        known = max(1, sum(r[0] <= UNTIL for r in rows))
        creators[ch] = (code, len(rows), known, round(india / known, 2), mix)
        n['videos_kept'] += len(rows)

    now, rows, ids, candidate = None, [], set(), False
    for raw in lines(one('yt_metadata_en'), report):
        n['lines'] += 1
        if o.most_lines and n['lines'] > o.most_lines:
            break
        if n['lines'] % 1_000_000 == 0:
            say(f"{n['lines'] // 1_000_000} million lines, {len(creators)} creators in, {n['videos_kept']} videos")
        # Most lines belong to channels we skip, so look for the channel before reading the whole line.
        i = raw.find(b'"channel_id"')
        a = raw.find(b'"', i + 12) if i >= 0 else -1
        b = raw.find(b'"', a + 1) if a >= 0 else -1
        if b < 0:
            n['bad_lines'] += 1
            continue
        ch = raw[a + 1:b].decode('utf-8', 'replace')
        if ch != now:
            if candidate and rows:
                close(now, rows)
            n['channels_met'] += 1
            now, rows, ids = ch, [], set()
            candidate = ch in channels and ch not in seen
            seen.add(ch)
        if not candidate:
            continue
        try:
            d = json.loads(raw)
            day = str(d['upload_date'])[:10]
            date.fromisoformat(day)
        except (ValueError, KeyError, TypeError):
            n['bad_lines'] += 1
            continue
        if d.get('channel_id') != ch:  # the words "channel_id" stood in a title or description
            n['bad_lines'] += 1
            continue
        if day < SINCE:
            continue
        v = whole(d.get('view_count'))
        if v is None:
            n['no_views'] += 1
            continue
        vid = d.get('display_id')
        if vid in ids:
            n['videos_twice'] += 1
            continue
        ids.add(vid)
        try:
            read = (date.fromisoformat(str(d['crawl_date'])[:10]) - date.fromisoformat(day)).days
        except (ValueError, KeyError, TypeError):
            read = ''
        blank = lambda x: '' if x is None else x
        rows.append((day, str(vid), blank(whole(d.get('duration'))), v, whole(d.get('like_count')), read, str(d.get('title') or '').replace('\n', ' '), str(d.get('tags') or '').replace('\n', ' ')))
    # The last channel was cut off by the partial download, so it is left out on purpose.
    report['last_channel_left_out'] = bool(candidate and rows)
    part['f'].close()
    tf.close()
    n['bad_lines_share'] = round(n['bad_lines'] / max(1, n['lines']), 5)
    report.update(n, channels_left_out=dict(out), creators=len(creators))
    say(len(creators), 'creators in,', n['videos_kept'], 'videos')

    wf, ww = writer(share, 'weeks.csv.gz', ['code', 'date', 'followers', 'views', 'videos'])
    weeks, last = Counter(), {}
    for r in table(one('df_timeseries_en')):
        c = creators.get(r['channel'])
        if not c or r['datetime'][:10] < WEEKS_FROM:
            continue
        day = r['datetime'][:10]
        nums = [whole(r['subs']), whole(r['views']), whole(r['videos'])]
        ww.writerow([c[0], day] + [three(x) for x in nums[:2]] + ['' if nums[2] is None else nums[2]])
        weeks[c[0]] += 1
        if day <= UNTIL and nums[0] is not None and day >= last.get(c[0], ('', 0))[0]:
            last[c[0]] = (day, nums[0])
    wf.close()
    say(sum(weeks.values()), 'weekly rows')

    cf, cw = writer(share, 'creators.csv.gz', ['code', 'category', 'joined', 'followers', 'followers_on', 'videos', 'known_videos', 'weeks', 'india_share', 'topics'])
    kf, kw = writer(private, 'key.csv.gz', ['code', 'channel', 'name'])
    main_topic, thirty, fit, checks = Counter(), Counter(), [], []
    # By code, so the order says nothing about the order in the public files.
    for ch, (code, all_n, known, india, mix) in sorted(creators.items(), key=lambda x: x[1][0]):
        cat, joined, _, vids, nm = channels[ch]
        share_of = {k: round(v / known, 2) for k, v in mix.most_common(6) if v / known >= 0.05}
        day, f = last.get(code, ('', ''))
        cw.writerow([code, cat, joined[:4], three(f) if f != '' else '', day, all_n, known, weeks[code], india, '|'.join(f'{k}:{v}' for k, v in share_of.items())])
        kw.writerow([code, ch, nm])
        if share_of:
            main_topic[max(share_of, key=share_of.get)] += 1
        for k, v in share_of.items():
            thirty[k] += v >= 0.3
        if share_of.get('skincare', 0) + share_of.get('makeup', 0) >= 0.3 or share_of.get('student', 0) >= 0.3:
            fit.append(code)
        checks.append((code, ch, vids))
    cf.close()
    kf.close()

    # Sixty creators for the hand check, by main topic, for a person to look at.
    random.Random(SPLIT['seed']).shuffle(checks)
    sf, sw = writer(private, 'hand_check_60.csv.gz', ['code', 'link', 'our_topics', 'our_india_share', 'person_or_company', 'topic', 'indian_yes_no'])
    for code, ch, _ in checks[:60]:
        c = creators[ch]
        sw.writerow([code, f'https://www.youtube.com/channel/{ch}', ' '.join(k for k, _ in c[4].most_common(3)), c[3], '', '', ''])
    sf.close()
    report.update(
        weekly_rows=sum(weeks.values()), creators_with_26_weeks=sum(v >= 26 for v in weeks.values()),
        creators_by_main_topic=dict(main_topic.most_common()), creators_with_a_topic_in_30_percent=dict(thirty.most_common()),
        creators_over_300_videos=sum(c[1] > 300 for c in creators.values()), most_videos_from_one=max((c[1] for c in creators.values()), default=0), fit_sunscreen_for_students=len(fit),
        india_share_over_20=sum(c[3] >= 0.2 for c in creators.values()), minutes=round((time.time() - started) / 60, 1),
        sizes_mb={f'{d}/{x}': round(os.path.getsize(os.path.join(o.out, d, x)) / 1e6, 1) for d in ('share', 'private') for x in sorted(os.listdir(os.path.join(o.out, d)))},
    )
    report['checks'] = {'300_creators': len(creators) >= 300, '30_fit_sunscreen_for_students': len(fit) >= 30}
    with open(os.path.join(share, 'report.json'), 'w', encoding='utf-8') as f:
        json.dump(report, f, indent=1)
    print(json.dumps(report, indent=1))


if __name__ == '__main__':
    main()
