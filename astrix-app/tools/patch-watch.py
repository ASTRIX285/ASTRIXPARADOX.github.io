#!/usr/bin/env python3
"""Patch Watch: review new Destiny 2 patch notes against the data The Forge uses.

The job reads the official Bungie news feed, keeps the articles whose title
starts with "Destiny 2 Update", splits each body into sections and bullet
lines, and grades every line against the names in our curated data:

- ACTION: names something we track and changes its balance.
- CHECK: names something we track and is a bug fix, or names it without a
  clear balance word. Someone should glance at it.
- NOT TRACKED: a balance change to something we do not hold (coverage gap).
- INFO: everything else. Counted, never stored.

Patch Watch only reports. It never edits curated data. Every file it writes
lives under astrix-app/data/patch-watch/ (or outside the repo, for issue
bodies), and write_output() refuses any other path. validate-patch-watch.mjs
checks both.

Usage:
  python3 astrix-app/tools/patch-watch.py                    daily run
  python3 astrix-app/tools/patch-watch.py --backfill-from 9.7.0
  python3 astrix-app/tools/patch-watch.py --record-issue 9.7.0.2 <issue url>

On any API failure the script prints a PATCH_WATCH_ERROR line, writes nothing
and exits 2, so the state file is unchanged and the next run retries.
"""

from __future__ import annotations

import argparse
import datetime as dt
import html
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

DEFAULT_ROOT = Path(__file__).resolve().parents[2]
API_ROOT = "https://www.bungie.net/Platform"
FEED_PATH = "/Content/Rss/NewsArticles/{token}/"
# includebody=true is the query parameter that makes the news feed return each
# article body in HtmlContent (checked with a live call, 12 Dec 2026).
BODY_PARAM = "includebody"
USER_AGENT = "ASTRIX-Paradox-Patch-Watch/1.0"
TITLE_PREFIX = "Destiny 2 Update"
REPO_URL = "https://github.com/ASTRIX285/ASTRIXPARADOX.github.io"
SCHEMA_VERSION = 1
DAILY_PAGE_LIMIT = 3
BACKFILL_PAGE_LIMIT = 60
MAX_ATTEMPTS = 4
ISSUE_BODY_LIMIT = 60000
SUMMARY_SECTIONS = 6  # areas per patch in latest.json, for Guardian Home

GRADES = ("ACTION", "CHECK", "NOT TRACKED", "INFO")
COUNT_KEYS = {"ACTION": "action", "CHECK": "check", "NOT TRACKED": "notTracked", "INFO": "info"}

SECTIONS = (
    ("Armor Set Bonuses", re.compile(r"set bonus|armou?r sets?\b", re.I)),
    ("Exotic Weapons", re.compile(r"exotic weapons?", re.I)),
    ("Armor", re.compile(r"armou?r|exotic armou?r", re.I)),
    ("Weapons", re.compile(r"weapons?|archetypes?|perks?", re.I)),
    ("Abilities", re.compile(r"abilit|subclass|aspects?|fragments?|supers?|grenades?|melee|class abilit|titan|hunter|warlock|prismatic|solar|arc|void|stasis|strand", re.I)),
    ("Artifacts", re.compile(r"artifacts?", re.I)),
    ("Mods", re.compile(r"\bmods?\b", re.I)),
    ("Activities", re.compile(r"activit|raids?|dungeons?|strikes?|crucible|gambit|nightfall|grandmaster|portal|missions?|quests?|seasonal|events?", re.I)),
)

BUG_FIX = re.compile(
    r"^\s*(fixed|resolved)\b|\bfixed (an|a|the) (issue|bug)|\bnow (properly|correctly)\b|\bhas been fixed\b",
    re.I,
)
BALANCE_WORDS = re.compile(
    r"\b(rework(ed|s)?|increas(e|ed|es|ing)|reduc(e|ed|es|ing)|decreas(e|ed|es|ing)|lower(ed|s)?|raised?|"
    r"adjust(ed|s)?|chang(e|ed|es)|now|no longer)\b",
    re.I,
)
STRONG_BALANCE = re.compile(r"\b(rework(ed|s)?|increased|reduced|decreased|lowered|raised)\b|\d\s*%", re.I)
NUMBER_CHANGE = re.compile(r"\d[\d.,]*\s*%?\s*(?:to|->|→|>)\s*\d|\bfrom\s+[\d.,]+\s*%?\s+to\b", re.I)

# Words that are names in our data but are also everyday patch note words.
# They are classes, elements and roles, never a component on their own.
NAME_STOPLIST = {
    "titan", "hunter", "warlock", "solar", "arc", "void", "stasis", "strand", "prismatic", "kinetic",
    "raid", "dungeon", "crucible", "gambit", "strike", "control", "support", "survival", "unknown",
    # Subclass names: patch notes use them as headings, and Revenant is also an Episode.
    "striker", "sunbreaker", "sentinel", "behemoth", "berserker", "gunslinger", "arcstrider", "nightstalker",
    "revenant", "threadrunner", "dawnblade", "stormcaller", "voidwalker", "shadebinder", "broodweaver",
}
BUILD_NAME_KEYS = {
    "aspects", "fragments", "super", "classAbility", "movement", "melee", "grenade", "perks", "mods",
    "helmet", "arms", "chest", "legs", "classItem", "setBonuses", "exoticArmor", "exoticWeapon", "weapons",
    "kinetic", "energy", "power", "primary", "special", "heavy", "artifact",
}


class PatchWatchError(RuntimeError):
    pass


# ---------------------------------------------------------------- paths and output

class Paths:
    def __init__(self, root: Path) -> None:
        self.root = root.resolve()
        self.data = self.root / "astrix-app" / "data"
        self.out = self.data / "patch-watch"
        self.reports = self.out / "reports"
        self.state = self.out / "state.json"
        self.latest = self.out / "latest.json"
        self.aliases = self.out / "aliases.json"


def write_output(paths: Paths, target: Path, text: str, outside_only: bool = False) -> None:
    """The only place this script writes a file.

    Inside the repo it may write under astrix-app/data/patch-watch/ only.
    Anything else in the repo (curated data, pages, tools) is refused.
    Raw feed pages (outside_only) may never be written inside the repo.
    """
    target = target.resolve()
    inside_repo = target == paths.root or paths.root in target.parents
    if inside_repo and outside_only:
        raise PatchWatchError(f"refused to write {target}: raw Bungie feed pages stay outside the repo")
    if inside_repo and paths.out.resolve() not in target.parents:
        raise PatchWatchError(f"refused to write {target}: Patch Watch only writes under {paths.out}")
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(text, encoding="utf-8", newline="\n")


def dump_json(data: Any) -> str:
    return json.dumps(data, indent=2, ensure_ascii=False) + "\n"


def read_json(path: Path, fallback: Any = None) -> Any:
    if not path.exists():
        if fallback is not None:
            return fallback
        raise PatchWatchError(f"missing data file {path}")
    return json.loads(path.read_text(encoding="utf-8"))


def github_output(name: str, value: object) -> None:
    target = os.environ.get("GITHUB_OUTPUT")
    if not target:
        return
    with open(target, "a", encoding="utf-8") as handle:
        handle.write(f"{name}={value}\n")


# ---------------------------------------------------------------- Bungie news feed

def fetch_page(token: str, api_key: str) -> dict[str, Any]:
    url = f"{API_ROOT}{FEED_PATH.format(token=token)}?{BODY_PARAM}=true"
    headers = {"User-Agent": USER_AGENT, "X-API-Key": api_key, "Accept": "application/json"}
    last_error = "no attempt made"
    for attempt in range(1, MAX_ATTEMPTS + 1):
        try:
            request = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(request, timeout=60) as response:
                payload = json.loads(response.read().decode("utf-8"))
        except urllib.error.HTTPError as error:
            last_error = f"HTTP {error.code} on page {token}"
            if error.code in (429, 500, 502, 503, 504) and attempt < MAX_ATTEMPTS:
                time.sleep(min(30, 2 ** attempt))
                continue
            raise PatchWatchError(last_error) from None
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
            last_error = f"{type(error).__name__} on page {token}: {error}"
            if attempt < MAX_ATTEMPTS:
                time.sleep(min(30, 2 ** attempt))
                continue
            raise PatchWatchError(last_error) from None
        code = payload.get("ErrorCode")
        throttle = payload.get("ThrottleSeconds") or 0
        if code == 1 and isinstance(payload.get("Response"), dict):
            if throttle:
                time.sleep(min(30, throttle))
            return payload["Response"]
        last_error = f"Bungie ErrorCode {code} ({payload.get('ErrorStatus')}) on page {token}"
        if (throttle or code in (5, 35, 36, 37, 51)) and attempt < MAX_ATTEMPTS:
            time.sleep(min(30, max(throttle, 2 ** attempt)))
            continue
        raise PatchWatchError(last_error)
    raise PatchWatchError(last_error)


def load_cached_page(cache: Path, token: str) -> dict[str, Any] | None:
    path = cache / f"page-{token}.json"
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    return None


def version_of(title: str) -> str | None:
    match = re.match(re.escape(TITLE_PREFIX) + r"\s+v?([0-9]+(?:\.[0-9]+)+)", title.strip(), re.I)
    return match.group(1) if match else None


def version_key(version: str) -> tuple[int, ...]:
    return tuple(int(part) for part in re.findall(r"\d+", version))


def collect_articles(paths: Paths, args: argparse.Namespace, seen: set[str]) -> list[dict[str, Any]]:
    """Read the feed until we have every Update article we need."""
    offline = Path(args.offline) if args.offline else None
    cache = Path(args.feed_cache) if args.feed_cache else None
    api_key = os.environ.get("BUNGIE_API_KEY", "").strip()
    if not offline and not api_key:
        raise PatchWatchError("BUNGIE_API_KEY is not set, so the Bungie news feed cannot be read")
    backfill = version_key(args.backfill_from) if args.backfill_from else None
    limit = BACKFILL_PAGE_LIMIT if backfill else DAILY_PAGE_LIMIT
    token = "0"
    found: list[dict[str, Any]] = []
    pages = 0
    while token is not None and pages < limit:
        if offline:
            page = load_cached_page(offline, token)
            if page is None:
                break
        else:
            page = fetch_page(token, api_key)
            if cache:
                write_output(paths, cache / f"page-{token}.json", json.dumps(page), outside_only=True)
            time.sleep(0.4)
        pages += 1
        stop = False
        for article in page.get("NewsArticles") or []:
            title = str(article.get("Title") or "")
            if not title.startswith(TITLE_PREFIX):
                continue
            article_id = str(article.get("UniqueIdentifier") or article.get("Link") or title)
            version = version_of(title)
            if backfill:
                if version and version_key(version) < backfill:
                    stop = True
                    continue
            elif article_id in seen:
                stop = True
                continue
            found.append(article)
        if stop:
            break
        next_token = page.get("NextPaginationToken")
        token = str(next_token) if next_token not in (None, "", page.get("CurrentPaginationToken")) else None
    print(f"PATCH_WATCH_FEED pages={pages} updateArticles={len(found)}")
    return found


# ---------------------------------------------------------------- patch note parsing

class NoteParser(HTMLParser):
    """Turn an article body into (section path, parent lines, line) records."""

    HEADINGS = {"h1", "h2", "h3", "h4", "h5", "h6"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.headings: list[tuple[int, str]] = []
        self.li_stack: list[list[str]] = []
        self.capture: list[str] | None = None
        self.capture_tag: str | None = None
        self.para: list[str] | None = None
        self.para_bold = 0
        self.para_text_outside_bold = False
        self.bold_depth = 0
        self.records: list[dict[str, Any] | None] = []
        self.li_position: list[int] = []
        self.li_children: list[bool] = []

    # A heading or a short paragraph set entirely in bold starts a new section.
    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in self.HEADINGS:
            self.capture, self.capture_tag = [], tag
        elif tag == "li":
            if self.li_children:
                self.li_children[-1] = True
            self.li_children.append(False)
            self.li_stack.append([])
            # Reserve the record slot now so a parent line comes before its children.
            self.li_position.append(len(self.records))
            self.records.append(None)
        elif tag in ("ul", "ol") and self.li_stack:
            pass
        elif tag == "p" and not self.li_stack:
            self.para, self.para_text_outside_bold = [], False
        elif tag in ("b", "strong"):
            self.bold_depth += 1
        elif tag == "br":
            self.handle_data(" ")

    def handle_endtag(self, tag: str) -> None:
        if tag in self.HEADINGS and self.capture is not None:
            text = clean(" ".join(self.capture))
            if text:
                self.set_heading(int(tag[1]), text)
            self.capture, self.capture_tag = None, None
        elif tag == "li" and self.li_stack:
            parts = self.li_stack.pop()
            has_children = self.li_children.pop() if self.li_children else False
            own = clean(" ".join(part for part in parts if not part.startswith("\u0000")))
            if own:
                # A parent bullet is a line of its own and context for its children.
                self.emit(own, position=self.li_position.pop() if self.li_position else None, has_children=has_children)
            elif self.li_position:
                self.li_position.pop()
        elif tag == "p" and self.para is not None:
            text = clean(" ".join(self.para))
            if text:
                if not self.para_text_outside_bold and len(text) <= 70:
                    self.set_heading(7, text)
                else:
                    self.emit(text)
            self.para = None
        elif tag in ("b", "strong"):
            self.bold_depth = max(0, self.bold_depth - 1)

    def handle_data(self, data: str) -> None:
        if self.capture is not None:
            self.capture.append(data)
        elif self.li_stack:
            self.li_stack[-1].append(data)
        elif self.para is not None:
            self.para.append(data)
            if data.strip() and self.bold_depth == 0:
                self.para_text_outside_bold = True

    def set_heading(self, level: int, text: str) -> None:
        self.headings = [(lvl, txt) for lvl, txt in self.headings if lvl < level]
        self.headings.append((level, text))

    def parents(self) -> list[str]:
        result = []
        for parts in self.li_stack:
            own = clean(" ".join(part for part in parts if not part.startswith("\u0000")))
            if own:
                result.append(own)
        return result

    def emit(self, text: str, position: int | None = None, has_children: bool = False) -> None:
        record = {
            "headings": [txt for _, txt in self.headings],
            "parents": self.parents(),
            "text": text,
            "hasChildren": has_children,
        }
        if position is None:
            self.records.append(record)
        else:
            self.records[position] = record


def clean(text: str) -> str:
    text = html.unescape(text).replace(" ", " ")
    text = text.replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"')
    return re.sub(r"\s+", " ", text).strip()


def section_of(headings: list[str]) -> str:
    for heading in reversed(headings):
        for name, pattern in SECTIONS:
            if pattern.search(heading):
                return name
    return "General"


def parse_body(body: str) -> list[dict[str, Any]]:
    parser = NoteParser()
    parser.feed(body)
    parser.close()
    lines = []
    for record in parser.records:
        if record is None:
            continue
        record["section"] = section_of(record["headings"])
        lines.append(record)
    return lines


# ---------------------------------------------------------------- name index

def norm(text: str) -> str:
    # Apostrophes are dropped on both sides, so Bungie's "Stack 'Em 'Up" still
    # matches our "Stack 'Em Up".
    text = re.sub(r"['’‘`]", "", text)
    return re.sub(r"\s+", " ", text).strip().lower()


class NameIndex:
    def __init__(self) -> None:
        self.targets: dict[str, list[dict[str, Any]]] = {}
        self.display: dict[str, str] = {}
        self.requires: dict[str, re.Pattern[str]] = {}

    def add(self, name: Any, file: str, json_path: str, current: Any) -> None:
        if not isinstance(name, str):
            return
        key = norm(name)
        if len(key) < 3 or key in NAME_STOPLIST or not re.search(r"[a-z]", key):
            return
        entry = {"name": name.strip(), "file": file, "jsonPath": json_path, "currentText": current_text(current)}
        bucket = self.targets.setdefault(key, [])
        if not any(t["file"] == file and t["jsonPath"] == json_path for t in bucket):
            bucket.append(entry)
        self.display.setdefault(key, name.strip())

    def alias(self, bungie_name: str, our_name: str, requires: str = "") -> None:
        """Point a Bungie name at every entry we hold under our name.

        For a set this includes its two-piece and four-piece perks.
        requires, when set, is a pattern the line must also contain.
        """
        bases = {t["file"] + "|" + t["jsonPath"].split(".")[0] for t in self.targets.get(norm(our_name), [])}
        if not bases:
            return
        key = norm(bungie_name)
        bucket = self.targets.setdefault(key, [])
        for targets in list(self.targets.values()):
            for target in targets:
                if target["file"] + "|" + target["jsonPath"].split(".")[0] in bases and not any(
                        t["file"] == target["file"] and t["jsonPath"] == target["jsonPath"] for t in bucket):
                    bucket.append(dict(target, alias=bungie_name))
        self.display.setdefault(key, bungie_name)
        if requires:
            self.requires[key] = re.compile(requires, re.I)

    def patterns(self) -> list[tuple[str, re.Pattern[str]]]:
        keys = sorted(self.targets, key=len, reverse=True)
        return [(key, re.compile(r"(?<![a-z0-9-])" + re.escape(key) + r"s?(?![a-z0-9-])")) for key in keys]


def current_text(value: Any) -> str:
    if isinstance(value, str):
        return value
    if isinstance(value, list):
        return " ".join(str(v) for v in value if isinstance(v, (str, int, float)))
    if value is None:
        return ""
    return json.dumps(value, ensure_ascii=False)


def build_index(paths: Paths) -> NameIndex:
    data = paths.data
    index = NameIndex()

    armor = read_json(data / "armor-3-components.json")
    file = "astrix-app/data/armor-3-components.json"
    for i, comp in enumerate(armor.get("components") or []):
        base = f"components[{i}]"
        index.add(comp.get("name"), file, f"{base}.effect", comp.get("effect"))
        bonus = comp.get("setBonus") or {}
        for piece in ("twoPiece", "fourPiece"):
            perk = bonus.get(piece) or {}
            index.add(perk.get("name"), file, f"{base}.setBonus.{piece}.effect", perk.get("effect"))

    game = read_json(data / "game-components.json")
    file = "astrix-app/data/game-components.json"
    for i, comp in enumerate(game.get("components") or []):
        curated = comp.get("curated") or {}
        current = curated.get("effects") or comp.get("officialDescription")
        path = f"components[{i}].curated.effects" if curated.get("effects") else f"components[{i}].officialDescription"
        index.add(comp.get("name"), file, path, current)
    for i, artifact in enumerate(game.get("artifacts") or []):
        index.add(artifact.get("name"), file, f"artifacts[{i}]", artifact.get("name"))

    identities = read_json(data / "paradox-forge" / "beta" / "beta-component-identities.json")
    file = "astrix-app/data/paradox-forge/beta/beta-component-identities.json"
    for i, ident in enumerate(identities.get("identities") or []):
        index.add(ident.get("name"), file, f"identities[{i}].officialDescription", ident.get("officialDescription"))

    builds = read_json(data / "armor-3-builds.json")
    file = "astrix-app/data/armor-3-builds.json"
    for i, build in enumerate(builds.get("builds") or []):
        walk_build(index, file, build, f"builds[{i}]", False)

    counters = read_json(data / "counter-rules.json")
    file = "astrix-app/data/counter-rules.json"
    for i, rule in enumerate(counters.get("rules") or []):
        index.add(rule.get("subject"), file, f"rules[{i}].subject", rule.get("subject"))
        for j, counter in enumerate(rule.get("counters") or []):
            value = counter.get("value")
            if isinstance(value, str):
                for piece in re.split(r"\s*/\s*|\s+or\s+|\s*\(", value):
                    piece = piece.strip(" )")
                    if piece and len(piece.split()) <= 5:
                        index.add(piece, file, f"rules[{i}].counters[{j}].value", value)

    weapons = read_json(data / "weapon-information.curated.json")
    file = "astrix-app/data/weapon-information.curated.json"
    entries = weapons.get("weapons") or []
    if isinstance(entries, dict):
        entries = list(entries.values())
    for i, weapon in enumerate(entries):
        if isinstance(weapon, dict):
            index.add(weapon.get("name"), file, f"weapons[{i}]", weapon.get("effect") or weapon.get("notes") or weapon.get("name"))

    artifact = read_json(data / "paradox-forge" / "beta" / "beta-current-artifact.json")
    file = "astrix-app/data/paradox-forge/beta/beta-current-artifact.json"
    for i, perk in enumerate(artifact.get("perks") or []):
        index.add(perk.get("name"), file, f"perks[{i}].description", perk.get("description"))

    aliases = read_json(paths.aliases, {"aliases": []})
    for alias in aliases.get("aliases") or []:
        index.alias(str(alias.get("bungieName") or ""), str(alias.get("ourName") or ""), str(alias.get("requires") or ""))
    return index


def walk_build(index: NameIndex, file: str, node: Any, path: str, named: bool) -> None:
    if isinstance(node, dict):
        for key, value in node.items():
            child = f"{path}.{key}"
            if key == "name" and named:
                index.add(value, file, child, value)
            elif key in BUILD_NAME_KEYS:
                if isinstance(value, str):
                    index.add(value, file, child, value)
                else:
                    walk_build(index, file, value, child, True)
            elif isinstance(value, (dict, list)) and key not in ("sources", "reviewNotes", "role", "activityTags", "difficultyTags", "armor3"):
                walk_build(index, file, value, child, named)
            elif key == "armor3" and isinstance(value, dict):
                walk_build(index, file, value.get("setBonuses") or [], f"{child}.setBonuses", True)
    elif isinstance(node, list):
        for i, value in enumerate(node):
            child = f"{path}[{i}]"
            if isinstance(value, str) and named:
                index.add(value, file, child, value)
            else:
                walk_build(index, file, value, child, named)


# ---------------------------------------------------------------- grading

def grade_line(line: dict[str, Any], patterns: list[tuple[str, re.Pattern[str]]], index: NameIndex) -> dict[str, Any]:
    text = line["text"]
    context = line["parents"] + line["headings"]
    haystack = norm(" | ".join(context + [text]))
    matched: list[str] = []
    taken: list[tuple[int, int]] = []
    for key, pattern in patterns:
        need = index.requires.get(key)
        if need and not need.search(haystack):
            continue
        for hit in pattern.finditer(haystack):
            span = hit.span()
            if any(span[0] < end and start < span[1] for start, end in taken):
                continue
            taken.append(span)
            if key not in matched:
                matched.append(key)
    # A sub-bullet under a bug fix is part of that fix, unless it changes a number itself
    # ("Additionally reduced the scorch ... from 30 to 20").
    own_fix = bool(BUG_FIX.search(text))
    parent_fix = any(BUG_FIX.search(parent) for parent in line["parents"])
    is_fix = own_fix or (parent_fix and not STRONG_BALANCE.search(text))
    is_balance = bool(BALANCE_WORDS.search(text) or NUMBER_CHANGE.search(text))
    if matched:
        if is_fix:
            grade = "CHECK"
        elif is_balance:
            grade = "ACTION"
        elif line.get("hasChildren"):
            grade = "INFO"  # a label such as "Heat Rises (Aspect)"; its sub-bullets carry the change
        else:
            grade = "CHECK"
    elif is_balance and not is_fix:
        grade = "NOT TRACKED"
    else:
        grade = "INFO"
    full = " > ".join(line["parents"] + [text])
    return {
        "grade": grade,
        "section": line["section"],
        "heading": line["headings"][-1] if line["headings"] else "",
        "line": full,
        "matches": [match_entry(t, index.display.get(key, key), grade) for key in matched for t in index.targets[key]],
    }


def match_entry(target: dict[str, Any], matched_name: str, grade: str) -> dict[str, Any]:
    entry = {"name": target["name"], "matchedName": matched_name, "file": target["file"], "jsonPath": target["jsonPath"]}
    if target.get("alias"):
        entry["alias"] = target["alias"]
    if grade == "ACTION":
        # Our current text sits beside the patch line only where a change is needed.
        entry["currentText"] = target["currentText"]
    return entry


def build_report(article: dict[str, Any], index: NameIndex, reviewed: str | None, now: str) -> dict[str, Any]:
    title = str(article.get("Title") or "")
    version = version_of(title) or f"unknown-{article.get('UniqueIdentifier')}"
    body = article.get("HtmlContent") or ""
    items: list[dict[str, Any]] = []
    sections: dict[str, int] = {}
    counts = {COUNT_KEYS[g]: 0 for g in GRADES}
    needs_manual = not str(body).strip()
    if not needs_manual:
        patterns = index.patterns()
        for line in parse_body(str(body)):
            graded = grade_line(line, patterns, index)
            counts[COUNT_KEYS[graded["grade"]]] += 1
            if graded.get("section"):
                sections[graded["section"]] = sections.get(graded["section"], 0) + 1
            if graded["grade"] != "INFO":
                items.append(graded)
        if sum(counts.values()) == 0:
            needs_manual = True
    order = {g: n for n, g in enumerate(GRADES)}
    items.sort(key=lambda item: order[item["grade"]])
    return {
        "schemaVersion": SCHEMA_VERSION,
        "tool": "patch-watch",
        "version": version,
        "title": title,
        "articleId": str(article.get("UniqueIdentifier") or ""),
        "link": absolute_link(article.get("Link")),
        "publishedAt": str(article.get("PubDate") or ""),
        "generatedAt": now,
        "reviewedGameVersion": reviewed,
        "needsManualReview": needs_manual,
        "counts": counts,
        "sections": [{"name": name, "lines": n} for name, n in sections.items()],
        "items": items,
        "issue": {"title": issue_title(version), "needed": bool(counts["action"] or counts["check"]), "url": None},
    }


def absolute_link(link: Any) -> str:
    link = str(link or "")
    if link.startswith("/"):
        return "https://www.bungie.net" + link
    return link


def one_line(text: str) -> str:
    return re.sub(r"\s*\n\s*", " / ", text.strip())


def issue_title(version: str) -> str:
    return f"Patch Watch: Destiny 2 Update {version}"


def issue_body(report: dict[str, Any]) -> str:
    lines = [
        f"Patch Watch found changes in Destiny 2 Update {report['version']} that touch data The Forge uses.",
        "",
        f"Bungie article: {report['link'] or 'link unavailable'}",
        f"Our reviewed game version: {report['reviewedGameVersion'] or 'not set'}",
        "",
        "Patch Watch only reports. Change curated data by hand, with Bungie's patch notes as the source.",
    ]
    titles = {"ACTION": "ACTION: balance changes to things we track", "CHECK": "CHECK: bug fixes and mentions of things we track", "NOT TRACKED": "NOT TRACKED: balance changes to things we do not hold"}
    for grade in ("ACTION", "CHECK", "NOT TRACKED"):
        group = [item for item in report["items"] if item["grade"] == grade]
        if not group:
            continue
        lines += ["", f"## {titles[grade]} ({len(group)})", ""]
        for item in group:
            lines.append(f"- [ ] {item['section']}: {item['line']}")
            for match in item["matches"]:
                lines.append(f"  - `{match['file']}` `{match['jsonPath']}` ({match['name']})")
                if grade == "ACTION" and match.get("currentText"):
                    lines.append(f"    - Ours: {one_line(match['currentText'])}")
            if item["matches"] and grade == "ACTION":
                lines.append(f"  - Patch: {item['line']}")
    return fit_issue_body(lines, report)


def fit_issue_body(lines: list[str], report: dict[str, Any]) -> str:
    """Keep the body under GitHub's 65,536 character limit, ACTION items first."""
    body = "\n".join(lines) + "\n"
    if len(body) <= ISSUE_BODY_LIMIT:
        return body
    kept: list[str] = []
    size = 0
    for line in lines:
        if size + len(line) + 1 > ISSUE_BODY_LIMIT - 600:
            break
        kept.append(line)
        size += len(line) + 1
    shown = sum(1 for line in kept if line.startswith("- [ ]"))
    total = len(report["items"])
    kept += ["", f"This patch has {total} items and only the first {shown} fit in one issue.",
             f"The full list is in astrix-app/data/patch-watch/reports/{report['version']}.json and on the Patch Watch page."]
    return "\n".join(kept) + "\n"


# ---------------------------------------------------------------- main

def reviewed_version(paths: Paths) -> str | None:
    builds = read_json(paths.data / "armor-3-builds.json")
    sandbox = builds.get("sandbox") or {}
    return sandbox.get("gameVersion") or builds.get("gameVersion")


def report_sections(report: dict[str, Any]) -> list[dict[str, Any]]:
    """The areas a patch covers, most lines first, for Guardian Home. Reports from before 13 Dec 2026 have
    no sections list, so their areas come from the lines they list (every grade but INFO)."""
    sections = report.get("sections")
    if not isinstance(sections, list):
        counted: dict[str, int] = {}
        for item in report.get("items") or []:
            if item.get("section"):
                counted[item["section"]] = counted.get(item["section"], 0) + 1
        sections = [{"name": name, "lines": n} for name, n in counted.items()]
    ordered = sorted(sections, key=lambda section: -section["lines"])
    return ordered[:SUMMARY_SECTIONS]


def summary_entry(report: dict[str, Any]) -> dict[str, Any]:
    return {
        "version": report["version"],
        "title": report["title"],
        "date": report["publishedAt"],
        "link": report["link"],
        "counts": report["counts"],
        "sections": report_sections(report),
        "needsManualReview": report["needsManualReview"],
        "issue": report["issue"],
        "report": f"reports/{report['version']}.json",
    }


def write_latest(paths: Paths, reports: dict[str, dict[str, Any]], reviewed: str | None, now: str) -> None:
    ordered = sorted(reports.values(), key=lambda r: version_key(r["version"]) if r["version"][0].isdigit() else (0,), reverse=True)
    newest = ordered[0] if ordered else None
    latest = {
        "schemaVersion": SCHEMA_VERSION,
        "tool": "patch-watch",
        "version": newest["version"] if newest else None,
        "date": newest["publishedAt"] if newest else None,
        "counts": newest["counts"] if newest else {COUNT_KEYS[g]: 0 for g in GRADES},
        "reviewedGameVersion": reviewed,
        "behind": bool(newest and reviewed and version_key(newest["version"]) > version_key(reviewed)),
        "updatedAt": now,
        "patches": [summary_entry(r) for r in ordered],
    }
    write_output(paths, paths.latest, dump_json(latest))


def load_reports(paths: Paths) -> dict[str, dict[str, Any]]:
    reports = {}
    if paths.reports.exists():
        for file in sorted(paths.reports.glob("*.json")):
            report = json.loads(file.read_text(encoding="utf-8"))
            reports[report["version"]] = report
    return reports


def record_issue(paths: Paths, version: str, url: str) -> int:
    target = paths.reports / f"{version}.json"
    report = read_json(target)
    report["issue"]["url"] = url
    write_output(paths, target, dump_json(report))
    reports = load_reports(paths)
    latest = read_json(paths.latest)
    write_latest(paths, reports, latest.get("reviewedGameVersion"), latest.get("updatedAt") or "")
    print(f"PATCH_WATCH_ISSUE version={version} url={url}")
    return 0


def run(args: argparse.Namespace) -> int:
    paths = Paths(Path(args.root) if args.root else DEFAULT_ROOT)
    if args.record_issue:
        return record_issue(paths, args.record_issue[0], args.record_issue[1])

    state = read_json(paths.state, {"schemaVersion": SCHEMA_VERSION, "processed": []})
    seen = {str(entry.get("articleId")) for entry in state.get("processed") or []}
    articles = collect_articles(paths, args, seen)  # raises before any write on failure
    index = build_index(paths)
    reviewed = reviewed_version(paths)
    now = args.now or dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")

    new_reports = []
    for article in articles:
        report = build_report(article, index, reviewed, now)
        new_reports.append(report)

    issues_out = Path(args.issues_out) if args.issues_out else None
    issue_files = []
    if not new_reports:
        print("PATCH_WATCH_RESULT no new Destiny 2 Update articles. Nothing written.")
        github_output("new_reports", 0)
        github_output("issues", 0)
        return 0

    reports = load_reports(paths)
    for report in new_reports:
        old = reports.get(report["version"])
        if old and old.get("issue", {}).get("url"):
            report["issue"]["url"] = old["issue"]["url"]
        reports[report["version"]] = report
        write_output(paths, paths.reports / f"{report['version']}.json", dump_json(report))
        c = report["counts"]
        print(f"PATCH_WATCH_REPORT version={report['version']} action={c['action']} check={c['check']} notTracked={c['notTracked']} info={c['info']} manualReview={str(report['needsManualReview']).lower()}")
        if (c["action"] or c["check"]) and issues_out:
            body = issue_body(report)
            issue = {"version": report["version"], "title": report["issue"]["title"], "body": body}
            target = issues_out / f"{report['version']}.json"
            write_output(paths, target, dump_json(issue))
            issue_files.append(str(target))

    processed = {str(entry.get("articleId")): entry for entry in state.get("processed") or []}
    for report in new_reports:
        processed[report["articleId"]] = {"articleId": report["articleId"], "version": report["version"], "processedAt": now}
    state = {
        "schemaVersion": SCHEMA_VERSION,
        "about": "Bungie news article IDs Patch Watch has already reviewed. Seen articles are skipped.",
        "processed": sorted(processed.values(), key=lambda e: version_key(e["version"]) if e["version"][0].isdigit() else (0,)),
    }
    write_latest(paths, reports, reviewed, now)
    write_output(paths, paths.state, dump_json(state))

    actions = sum(r["counts"]["action"] for r in new_reports)
    versions = " ".join(r["version"] for r in new_reports)
    github_output("new_reports", len(new_reports))
    github_output("versions", versions)
    github_output("action_count", actions)
    github_output("issues", len(issue_files))
    print(f"PATCH_WATCH_RESULT reports={len(new_reports)} action={actions} issues={len(issue_files)} versions={versions}")
    return 0


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--backfill-from", help="review every Update article from this version on, seen or not (for example 9.7.0)")
    parser.add_argument("--issues-out", help="folder outside the repo for would-be issue bodies (one JSON file per patch)")
    parser.add_argument("--feed-cache", help="save each raw feed page here (local review only, never commit it)")
    parser.add_argument("--offline", help="read feed pages from a folder made with --feed-cache instead of the API")
    parser.add_argument("--record-issue", nargs=2, metavar=("VERSION", "URL"), help="store the GitHub issue link on a report")
    parser.add_argument("--root", help="repo root (tests)")
    parser.add_argument("--now", help="fixed timestamp (tests)")
    return parser.parse_args(argv)


def main(argv: list[str]) -> int:
    args = parse_args(argv)
    try:
        return run(args)
    except PatchWatchError as error:
        print(f"PATCH_WATCH_ERROR {error}. Nothing was written, so the next run retries.", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
