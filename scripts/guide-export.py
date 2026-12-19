"""Generate small country guides in the countries worktree. Only GitHub downloads XMLTV."""
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
import gzip
import json
import re
import time
import xml.etree.ElementTree as ET
from urllib.request import urlopen

ROOT = Path('export')
NOW = int(time.time()) * 1000
START = NOW - 3600000
END = NOW + 9 * 3600000
BASE = 'https://dearbulut.github.io/iptv/epg/'


def stamp(value):
    if not value:
        return 0
    if '-' in value[:10]:
        return int(datetime.fromisoformat(value.replace('Z', '+00:00')).timestamp()*1000)
    parts = value.split()
    zone = parts[1] if len(parts) > 1 else '+0000'
    dt = datetime.strptime(parts[0].ljust(14, '0') + zone, '%Y%m%d%H%M%S%z')
    return int(dt.timestamp()*1000)


def xml_rows(stream, wanted):
    for _, node in ET.iterparse(stream):
        if node.tag != 'programme':
            continue
        key = node.get('channel')
        if key in wanted:
            try:
                a, b = stamp(node.get('start')), stamp(node.get('stop'))
                title = (node.findtext('title') or '').strip()
                if b > START and a < END and b > a and title:
                    yield key, [a, b, title, node.findtext('sub-title') or '', node.findtext('desc') or '']
            except (ValueError, OverflowError):
                pass
        node.clear()


def merge(primary, additions):
    # Prefer the Danish listings, adding Nexus only where the time slot is free.
    ordered = sorted(primary)
    extras = []
    for row in sorted(additions):
        if extras and extras[-1][1] > row[0]:
            continue
        if not any(other[1] > row[0] and other[0] < row[1] for other in ordered):
            extras.append(row)
    return sorted(ordered + extras)


def publish(code, rows):
    path = ROOT / ('epg-' + code + '.json')
    rows = {k:v for k,v in rows.items() if v}
    if path.exists():
        old = json.loads(path.read_text())
        for key, items in old['programsByChannel'].items():
            valid = [item for item in items if item[1] > START and item[0] < END]
            if valid:
                rows[key] = merge(rows.get(key, []), valid)
    count = sum(map(len, rows.values()))
    payload = dict(schemaVersion=2, updatedAt=NOW, until=END, programsByChannel=rows)
    raw = json.dumps(payload, ensure_ascii=False, separators=(',', ':'))
    path.write_text(raw)
    print(code, len(rows), 'channels', count, 'programmes', len(raw.encode()), 'bytes', flush=True)


def danish():
    data = json.loads(Path('data/epg.json').read_text())
    output = defaultdict(list)
    for key, items in data['programsByChannel'].items():
        for item in items:
            a, b = stamp(item['start']), stamp(item['stop'])
            if a < END and b > START:
                output[key].append([a,b,item['title'],item.get('subtitle',''),item.get('description','')])
    return output, list(data['programsByChannel'])


def generate(code):
    rows = defaultdict(list)
    ids = set()
    music = set()
    path = ROOT / (code+'.json')
    if path.exists():
        for ch in json.loads(path.read_text()):
            ids.add(ch['epgId'])
            if ch['group'] == 'music':
                music.add(ch['epgId'])
    if code == 'dk':
        rows, keys = danish()
        ids.update(k.split('@')[0] for k in keys)
        for path in Path('.tmp/channels/kategorier').glob('*/kanaler.txt'):
            for line in path.read_text().splitlines():
                fields = line.split('|')
                if len(fields) >= 4 and fields[3].strip():
                    key = fields[3].strip()
                    if code == 'dk' and key.split('@')[0].endswith('.dk'):
                        keys.append(key)
                        ids.add(key.split('@')[0])
    nexus = defaultdict(list)
    for shard in (['gb','uk'] if code == 'gb' else [code]):
        try:
            with urlopen(BASE + shard + '.xml.gz', timeout=35) as response:
                with gzip.GzipFile(fileobj=response) as stream:
                    for key, row in xml_rows(stream, ids):
                        nexus[key].append(row)
            break
        except (OSError, EOFError, ET.ParseError) as err:
            print(shard, str(err)[:110], flush=True)
    if code == 'dk':
        for key in set(keys):
            base = key.split('@')[0]
            rows[key] = merge(rows[key], nexus.get(base, []))
    else:
        for key, items in nexus.items():
            rows[key] = merge([], items)
    if code == 'us':
        publish('music', {key:rows[key] for key in music if key in rows})
    if code == 'dk':
        print('Danish Nexus matches:', len(nexus), flush=True)
    publish(code, rows)


if __name__ == '__main__':
    codes = json.loads((ROOT / 'countries.json').read_text())
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(generate, ['dk'] + codes))
