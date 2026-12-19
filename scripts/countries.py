"""Publish compact IPTV Nexus lists for TV Guide without stream headers."""
import concurrent.futures
import json
from pathlib import Path
from urllib.request import urlopen
from urllib.parse import urlsplit

ROOT = Path('export')
ROOT.mkdir(exist_ok=True)
COUNTRIES = 'se no fi is de gb us ca fr es it nl be pl tr pt at ch au ie ua in jp br'.split()


def convert(channels):
    result = []
    for c in channels:
        if c.get('is_nsfw') or not c.get('name') or not c.get('id'):
            continue
        choices, regional = [], []
        for s in c.get('streams') or []:
            url = s.get('url') or ''
            status = (s.get('health') or {}).get('status')
            if s.get('referrer') or s.get('user_agent'):
                continue
            restricted = status in ('blocked', 'geo_blocked', 'geoblocked', 'regional') or s.get('geo_blocked') is True or c.get('availability') == 'regional'
            if status != 'online' and not restricted:
                continue
            if url.startswith('https://') and urlsplit(url).hostname and url not in choices:
                (regional if restricted else choices).append(url)
        geo = not choices and bool(regional)
        if geo:
            choices = regional
        if choices:
            result.append(dict(name=c['name'], epgId=c['id'], logo=c.get('logo') or '',
                               group=(c.get('categories') or ['other'])[0],
                               stream=choices[0], backups=choices[1:5], geo=geo))
    return result


def update(code):
    try:
        for key in (('gb', 'uk') if code == 'gb' else (code,)):
            url = 'https://dearbulut.github.io/iptv/api/v1/by-country/' + key + '.json'
            try:
                with urlopen(url, timeout=45) as response:
                    rows = convert(json.load(response))
                break
            except OSError:
                if key != 'gb':
                    raise
        if not rows:
            raise ValueError('empty')
        (ROOT / (code+'.json')).write_text(json.dumps(rows, ensure_ascii=False))
        print(code, len(rows))
    except Exception as error:
        print('Keeping previous list for', code, type(error).__name__)


if __name__ == '__main__':
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        list(pool.map(update, COUNTRIES + ['dk']))
    sources = {}
    for code in ('us', 'dk'):
        local = {}
        path = ROOT / (code+'.json')
        if path.exists():
            for row in json.loads(path.read_text()):
                if code == 'dk' or row['group'] == 'music':
                    local[row['epgId']] = [row['stream']] + row['backups']
        sources.update(local)
        (ROOT / (code+'-sources.json')).write_text(json.dumps(local))
    (ROOT / 'sources.json').write_text(json.dumps(sources))
    available = [code for code in COUNTRIES if (ROOT / (code+'.json')).exists()]
    if not available:
        raise RuntimeError('No valid countries')
    (ROOT / 'countries.json').write_text(json.dumps(available))
