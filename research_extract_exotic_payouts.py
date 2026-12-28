"""Offline, read-only pilot: recover simple Equibase payouts from hashed source PDFs.
Usage: python research_extract_exotic_payouts.py archive.json output-directory charts.pdf ...
Requires Poppler pdftotext. Outputs separate vertical/horizontal JSON arrays and an audit.
Rejects ambiguous/multiple pools, partial wins, substitutions, and unmatched source pages.
"""
import argparse
import collections
import hashlib
import json
import pathlib
import re
import subprocess

TYPES = {"Trifecta": ("trifecta", 3), "Superfecta": ("superfecta", 4),
         "Daily Double": ("double", 2), **{f"Pick {n}": (f"pick{n}", n) for n in range(3, 7)}}
VERTICAL = {"trifecta", "superfecta"}
TYPE_PATTERN = "|".join(TYPES)
MONEY = r"[0-9][0-9,]*\.[0-9]{2}"
ROW = re.compile(r"\$(" + MONEY + r")\s+(" + TYPE_PATTERN +
                 r")\s+([0-9A-Z]+(?:-[0-9A-Z]+)+)(?:\s+\((\d+) correct\))?\s+(" +
                 MONEY + r")\s+[0-9][0-9,]*\s*$")
LABEL = re.compile(r"\$" + MONEY + r"\s+(?:Consolation\s+)?(" + TYPE_PATTERN + r"|Consolation)\b")

def official_index(archive):
    all_races = collections.defaultdict(list)
    for card in archive["records"]:
        for o in card.get("officials", {}).values():
            if isinstance(o, dict):
                all_races[(o.get("track"), o.get("date"), o.get("race"))].append(o)
    return all_races

def matched_officials(index, name, sha):
    matched = {}
    for key, versions in index.items():
        candidates = [o for o in versions if o.get("sourceRef") == name and o.get("sourceSha256") == sha]
        if not candidates:
            continue
        def signature(o):
            return (tuple(o.get("finish", [])), tuple(o.get("sourcePages", [])))
        # All archive versions must agree about official order and standard status.
        if any(o.get("verified") is not True or o.get("nonstandard") or not o.get("finish")
               for o in versions) or len({tuple(o["finish"]) for o in versions}) != 1:
            continue
        if len({signature(o) for o in candidates}) != 1:
            continue
        matched[key] = candidates[0]
    return matched

def payout_rows(pages):
    lines = []
    for page in pages:
        active = False
        for line in page.splitlines():
            if "Wager Type" in line and "Winning Numbers" in line and "Payoff" in line:
                active = True
                continue
            if active and not line.strip():
                active = False
            if active and LABEL.search(line):
                lines.append(line)
    return lines

def extract_card(pdf, index):
    sha = hashlib.sha256(pdf.read_bytes()).hexdigest()
    matched = matched_officials(index, pdf.name, sha)
    pages = subprocess.check_output(["pdftotext", "-layout", str(pdf), "-"], text=True).split("\f")
    vertical, horizontal = [], []
    rejected = collections.Counter()
    for (track, date, race), result in sorted(matched.items()):
        source_pages = result.get("sourcePages", [])
        if not source_pages or any(not isinstance(p, int) or not 1 <= p <= len(pages) for p in source_pages):
            rejected["bad source pages"] += 1
            continue
        rows = payout_rows([pages[p-1] for p in source_pages])
        counts = collections.Counter()
        for line in rows:
            label = LABEL.search(line).group(1)
            if label == "Consolation":
                counts["Daily Double"] += 1
            else:
                counts[label] += 1
        for line in rows:
            m = ROW.search(line)
            label = LABEL.search(line).group(1)
            if not m or counts[label] != 1:
                rejected["nonstandard or multiple payout rows"] += 1
                continue
            base, label, numbers, correct, payout = m.groups()
            kind, n = TYPES[label]
            finish = numbers.split("-")
            base, payout = (float(x.replace(",", "")) for x in (base, payout))
            if len(finish) != n or base <= 0 or payout <= 0 or (correct and int(correct) != n):
                rejected["invalid or partial payout"] += 1
                continue
            common = dict(track=track,date=date,type=kind,base=base,payout=payout,verified=True,
                          sourceRef=pdf.name,sourceSha256=sha,sourcePages=source_pages)
            if kind in VERTICAL:
                if finish != result["finish"][:n] or len(set(finish)) != n:
                    rejected["finish mismatch"] += 1
                    continue
                vertical.append(dict(common,race=race,finish=finish))
            else:
                start = race-n+1
                legs = [matched.get((track,date,i)) for i in range(start,race+1)]
                if start < 1 or not all(legs) or finish != [o["finish"][0] for o in legs]:
                    rejected["unverified or mismatched sequence"] += 1
                    continue
                horizontal.append(dict(common,startRace=start,endRace=race,winners=finish))
    audit = dict(file=pdf.name,matched_races=len(matched),vertical=dict(collections.Counter(r["type"] for r in vertical)),
                 horizontal=dict(collections.Counter(r["type"] for r in horizontal)),rejected=dict(rejected))
    return vertical,horizontal,audit

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("archive", type=pathlib.Path)
    p.add_argument("output", type=pathlib.Path)
    p.add_argument("charts", nargs="+", type=pathlib.Path)
    args = p.parse_args()
    index = official_index(json.loads(args.archive.read_text()))
    vertical,horizontal,audit=[],[],[]
    seen = set()
    for chart in args.charts:
        digest=hashlib.sha256(chart.read_bytes()).hexdigest()
        if digest in seen:
            continue
        seen.add(digest)
        v,h,a=extract_card(chart,index)
        vertical.extend(v); horizontal.extend(h); audit.append(a)
    args.output.mkdir(parents=True,exist_ok=True)
    for name,data in [("vertical-payouts",vertical),("horizontal-payouts",horizontal),("extraction-audit",audit)]:
        (args.output/(name+".json")).write_text(json.dumps(data,indent=2)+"\n")
    print(json.dumps(audit,indent=2))
if __name__ == "__main__":
    main()
