"""Build the offline LMS tables. Requires Python 3.9+ and openpyxl."""
import argparse
import csv
import hashlib
import io
import json
import math
from pathlib import Path
from statistics import NormalDist
from urllib.request import urlopen

import openpyxl

ROOT = Path(__file__).resolve().parents[1]
SOURCES = json.loads((ROOT / 'scripts/growth-sources.json').read_text())
OUTPUT = ROOT / 'src/lib/growth-lms.json'
parser = argparse.ArgumentParser()
parser.add_argument('--cache', type=Path, help='Read downloaded files by manifest filename')
parser.add_argument('--check', action='store_true')
args = parser.parse_args()


def source(name):
    spec = SOURCES[name]
    if args.cache:
        data = (args.cache / name).read_bytes()
    else:
        with urlopen(spec['url'], timeout=30) as response:
            data = response.read()
    if hashlib.sha256(data).hexdigest() != spec['sha256']:
        raise ValueError(f'Unexpected source content: {name}')
    return data


# Verify against independently published percentile columns before extracting LMS.
zs = {f'P{p}': NormalDist().inv_cdf(p / 100) for p in (1, 3, 15, 50, 85, 97, 99)}
checks = 0


def validate(row, name, tolerance):
    global checks
    lmbda, median, sigma = (float(row[k]) for k in 'LMS')
    for key, z in zs.items():
        if key not in row:
            continue
        ratio = (1 + lmbda * sigma * z) ** (1 / lmbda) if lmbda else math.exp(sigma * z)
        if abs(median * ratio - float(row[key])) > tolerance:
            raise ValueError(f'{name} {key} mismatch at median {median}')
        checks += 1
    return [lmbda, median, sigma]


def who(name, first, last):
    book = openpyxl.load_workbook(io.BytesIO(source(name + '.xlsx')), read_only=True, data_only=True)
    rows = book.active.values
    headers = next(rows)
    values = {r[0]: validate(dict(zip(headers, r)), name, 0.051 if first < 61 and last <= 60 else 0.001)
              for r in rows}
    book.close()
    if list(values) != list(range(first, last + 1)):
        raise ValueError(f'Unexpected ages in {name}')
    return values


def cdc(name):
    rows = csv.DictReader(io.StringIO(source(name + '.csv').decode('utf-8-sig')))
    result = {'boys': {}, 'girls': {}}
    for row in rows:
        if row['Sex'] == 'Sex':  # repeated header in lenageinf.csv
            continue
        sex = {'1': 'boys', '2': 'girls'}[row['Sex']]
        result[sex][float(row['Agemos'])] = validate(row, name, 0.0001)
    return result


tables = {'WHO': {}, 'CDC': {}}
for metric, short in [('weight', 'weight'), ('height', 'height'), ('headCircumference', 'head')]:
    infant = cdc({'weight': 'infant-weight', 'height': 'length', 'head': 'head'}[short])
    child = cdc(short) if short != 'head' else None
    for standard in tables.values():
        standard[metric] = {}
    for sex in ('boys', 'girls'):
        daily = who(f'daily-{short}-{sex}', 0, 1856)
        monthly = who(f'{short}-{sex}', 24 if short == 'height' else 0, 60)
        if short == 'height':
            length = who(f'length-{sex}', 0, 24)
            monthly = {**length, **monthly}
        if child:
            monthly.update(who(f'older-{short}-{sex}', 61, 120 if short == 'weight' else 228))
        # Retain exact month anchors and exact day observations through 60 months.
        points = {day / 30.4375: params for day, params in daily.items() if day / 30.4375 < 60}
        points.update(monthly)
        tables['WHO'][metric][sex] = [[age, *points[age]] for age in sorted(points) if age <= 216]

        points = infant[sex]
        if child:
            points = {age: params for age, params in points.items() if age < 24}
            points.update({age: params for age, params in child[sex].items() if age < 216})
            points[216] = [(a + b) / 2 for a, b in zip(child[sex][215.5], child[sex][216.5])]
        tables['CDC'][metric][sex] = [[age, *params] for age, params in sorted(points.items())]
        # Two entries at 24 represent the left and right limits, respectively.
        if short == 'height':
            left = [(a + b) / 2 for a, b in zip(infant[sex][23.5], infant[sex][24.5])]
            for key, params in [('WHO', length[24]), ('CDC', left)]:
                series = tables[key][metric][sex]
                index = next(i for i, row in enumerate(series) if row[0] == 24)
                series.insert(index, [24, *params])

content = json.dumps(tables, separators=(',', ':'), allow_nan=False).replace('],[', '],\n[') + '\n'
if args.check:
    if OUTPUT.read_text() != content:
        raise ValueError('Generated LMS data is stale')
else:
    OUTPUT.write_text(content)
print(f'{len(SOURCES)} sources verified, {checks} percentile checks passed')
