#!/usr/bin/env python3
"""
ASTRIX PARADOX: Auto Clips Builder
Fetches YouTube playlists via YouTube Data API v3
Rewrites only the clips and Shorts blocks in pages/clips.html (between their markers)
"""

import os, sys, json, re, urllib.error, urllib.request, urllib.parse
from html import escape, unescape
from datetime import datetime

# ── CONFIG ──────────────────────────────────────────────────
API_KEY = os.environ.get('YOUTUBE_API_KEY', '')

PLAYLISTS = [
   # {'game': 'stream-clips',      'label': 'Stream Clips',      'id': 'PLYwP61l5jB7T4PdLZAenCjMrVrD-hhd_I'},
    {'game': 'path-of-exile-2',   'label': 'Path of Exile 2',   'id': 'PLULWnyQb6oHQ'},
    {'game': 'crimson-desert',    'label': 'Crimson Desert',    'id': 'PLYwP61l5jB7RKcMiDhH34xc1JpZg3xrGi'},
    {'game': 'black-myth-wukong', 'label': 'Black Myth: Wukong', 'id': 'PLYwP61l5jB7RlDQMOa7ibloAxJMT4gbkV'},
    {'game': 'god-of-war',        'label': 'God of War',        'id': 'PLYwP61l5jB7RCG1LA_4ZZWqCMdtHhgP7l'},
    {'game': 'destiny',           'label': 'Destiny',           'id': 'PLYwP61l5jB7S2nt10JFHXRKblkEQ_kEy3'},
    # Add more as content grows:
    # {'game': 'warframe',        'label': 'Warframe',        'id': 'PLxxxxxxx'},
    # {'game': 'borderlands',     'label': 'Borderlands',     'id': 'PLxxxxxxx'},
    # {'game': 'destiny-2',       'label': 'Destiny 2',       'id': 'PLxxxxxxx'},
]

# YouTube keeps its own list of the Shorts on a channel: "UUSH" plus the channel ID without
# its "UC". New Shorts land in it by themselves, so there is no playlist to look after, and
# a short landscape guide is never mistaken for a Short.
SHORTS_PLAYLIST = 'UUSHrKaDvstd-YzsD0ZQ6ldFrw'

# ── FALLBACK ART ─────────────────────────────────────────────
# When YouTube has no thumbnail, a card shows the game's existing site image.
# Only images already on the site are listed; no new game art is added here.
# A game with no image falls back to the neutral ASTRIX PARADOX share image.
FALLBACK_IMAGES = {
    'crimson-desert':    '../img/games/crimsondesert.jpg',
    'black-myth-wukong': '../img/games/black-myth-wukong.png',
    'god-of-war':        '../img/games/god-of-war.jpg',
    'destiny':           '../img/games/destiny2.jpg',
    'path-of-exile-2':   '../img/games/path-of-exile-2.webp',
    'warframe':          '../img/games/warframe.jpg',
}
NEUTRAL_FALLBACK = '../img/share/astrix-paradox-share-1200x630.jpg'

def fallback_for(game_key):
    return FALLBACK_IMAGES.get(game_key, NEUTRAL_FALLBACK)

# Visible copy has no en or em dashes (house style). YouTube titles keep their words;
# a dash between words becomes a plain hyphen.
def clean_text(text):
    return text.replace('\u2014', '-').replace('\u2013', '-')

# ── TYPE DETECTION ───────────────────────────────────────────
# Order matters: first match wins
TYPE_RULES = [
    ('boss',      ['boss', 'boss kill', 'killed', 'defeated', 'slain', 'fight']),
    ('guide',     ['guide', 'how to', 'how-to', 'tutorial', 'tips', 'explained']),
    ('build',     ['build', 'setup', 'loadout', 'gear', 'equipment', 'spec', 'patch']),
    ('pve',       ['pve', 'dungeon', 'raid', 'camp', 'expansion', 'quest', 'mission', 'request']),
    ('puzzle',    ['puzzle', 'riddle', 'secret', 'hidden', 'mystery', 'cipher']),
    ('challenge', ['challenge', 'challenged', 'hardcore', 'no death', 'speedrun']),
    ('funny',     ['funny', 'fail', 'lol', 'oops', 'gone wrong', 'cursed', 'chaos']),
    ('missions',  ['story', 'adventure', 'campaign', 'chapter', 'episode', 'journey', 'narrative', 'cutscene', 'dialogue', 'lore']),
    ('highlight', []),  # catch-all default
]

BADGE_LABELS = {
    'boss':      'Boss',
    'guide':     'Guide',
    'build':     'Build',
    'pve':       'PvE',
    'puzzle':    'Puzzle',
    'challenge': 'Challenge',
    'funny':     'Funny',
    'missions':  'Missions',
    'highlight': 'Highlight',
}

def detect_type(title):
    # First: check for explicit |Tag| bracket in title; this always wins
    bracket = re.search(r'\|([^\|]+)\|', title)
    if bracket:
        tag = bracket.group(1).strip().lower()
        tag_map = {
            'boss':      'boss',
            'boss kill': 'boss',
            'guide':     'guide',
            'build':     'build',
            'pve':       'pve',
            'pvp':       'pvp',
            'puzzle':    'puzzle',
            'challenge': 'challenge',
            'funny':     'funny',
            'missions':  'missions',
            'highlight': 'highlight',
            'clip':      'highlight',
        }
        if tag in tag_map:
            return tag_map[tag]

    # Fallback: keyword detection from title
    title_lower = title.lower()
    for type_key, keywords in TYPE_RULES:
        if not keywords:  # catch-all
            return type_key
        if any(kw in title_lower for kw in keywords):
            return type_key
    return 'highlight'

def format_duration(iso):
    """Convert PT4M15S → 4:15"""
    m = re.search(r'PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?', iso or '')
    if not m:
        return '0:00'
    h, mn, s = (int(x or 0) for x in m.groups())
    if h:
        return f'{h}:{mn:02d}:{s:02d}'
    return f'{mn}:{s:02d}'

def format_date(iso):
    """Convert 2026-04-04T... → Apr 04, 2026"""
    try:
        dt = datetime.strptime(iso[:10], '%Y-%m-%d')
        return dt.strftime('%b %d, %Y')
    except:
        return iso[:10]

def api_get(url):
    with urllib.request.urlopen(url, timeout=15) as r:
        return json.loads(r.read())

def fetch_playlist(playlist_id):
    """Fetch all videos from a playlist."""
    videos, page_token = [], None
    while True:
        params = {
            'part': 'snippet',
            'playlistId': playlist_id,
            'maxResults': 50,
            'key': API_KEY,
        }
        if page_token:
            params['pageToken'] = page_token
        url = 'https://www.googleapis.com/youtube/v3/playlistItems?' + urllib.parse.urlencode(params)
        data = api_get(url)
        for item in data.get('items', []):
            sn = item['snippet']
            vid_id = sn['resourceId']['videoId']
            videos.append({
                'id':        vid_id,
                'title':     sn['title'],
                'published': sn['publishedAt'],
            })
        page_token = data.get('nextPageToken')
        if not page_token:
            break
    return videos

def fetch_durations(video_ids):
    """Fetch durations for a list of video IDs."""
    durations = {}
    for i in range(0, len(video_ids), 50):
        chunk = video_ids[i:i+50]
        params = {
            'part': 'contentDetails',
            'id':   ','.join(chunk),
            'key':  API_KEY,
        }
        url = 'https://www.googleapis.com/youtube/v3/videos?' + urllib.parse.urlencode(params)
        data = api_get(url)
        for item in data.get('items', []):
            durations[item['id']] = item['contentDetails']['duration']
    return durations

# YouTube keeps private and deleted videos in a playlist with a stand-in title. They
# cannot be played, so they never become cards.
UNAVAILABLE = {'private video', 'deleted video'}

def is_unavailable(title):
    return title.strip().lower() in UNAVAILABLE

def display_title(title, game_label):
    """The title as a viewer reads it: the |Tag| that sorts the clip into a type and a
    leading "Game -" that repeats the section name are dropped. Running it twice
    changes nothing."""
    title = re.sub(r'^\s*\|[^|]+\|\s*', '', clean_text(title))
    title = re.sub(r'^[\s|-]+', '', title)
    title = re.sub(r'^' + re.escape(game_label) + r'\s*[-:|]\s+', '', title)
    return re.sub(r'\s{2,}', ' ', title).strip()

def card_html(c):
    """One clip card. The thumbnail is a button that opens the player; the game and type
    sit under the picture so they never cover the art. No inline handlers: the page's
    own script listens for clicks and image fallbacks."""
    vid_id, label = c['id'], c['label']
    title = display_title(c['title'], label)
    type_label = BADGE_LABELS.get(c['type'], 'Highlight')
    attr = lambda text: escape(text, quote=True)
    thumb = f'https://img.youtube.com/vi/{vid_id}/maxresdefault.jpg'
    fallbacks = f'https://img.youtube.com/vi/{vid_id}/hqdefault.jpg|{fallback_for(c["game"])}'
    return f'''
      <div class="clip-card" data-game="{c['game']}" data-type="{c['type']}">
        <button class="clip-thumb" type="button" data-clip="{vid_id}" data-label="{attr(title)}" data-source="{attr(label)} | {type_label}" aria-label="Play {attr(title)}">
          <img src="{thumb}" data-fallback="{fallbacks}" alt="" width="1280" height="720" loading="lazy" decoding="async">
          <span class="clip-play" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg></span>
          <span class="clip-duration">{c['duration']}</span>
        </button>
        <div class="clip-body">
          <p class="clip-title">{escape(title, quote=False)}</p>
          <div class="clip-meta">
            <span class="clip-type">{type_label}</span>
            <span class="clip-date">{c['date']}</span>
            <a class="clip-link" href="https://www.youtube.com/watch?v={vid_id}" target="_blank" rel="noopener">Watch on YouTube</a>
          </div>
        </div>
      </div>'''

def build_card(video, game_key, game_label):
    title = video['title']
    return card_html({'id': video['id'], 'title': title, 'label': game_label, 'game': game_key,
                      'type': detect_type(title), 'date': format_date(video['published']),
                      'duration': video['duration']})

def game_of(title):
    """A Short's game, read from its title. The longest name wins; a game that is not in
    PLAYLISTS still shows its Short, without a game name."""
    for pl in sorted(PLAYLISTS, key=lambda pl: -len(pl['label'])):
        if pl['label'].lower() in clean_text(title).lower():
            return pl['game'], pl['label']
    return 'other', ''

def short_html(c):
    """One Short: an upright picture that opens the same player, with its words underneath."""
    vid_id, label = c['id'], c['label']
    title = display_title(c['title'], label or 'ASTRIX PARADOX')
    attr = lambda text: escape(text, quote=True)
    source = f'{label} | Short' if label else 'Short'
    fallbacks = f'https://img.youtube.com/vi/{vid_id}/hqdefault.jpg|{fallback_for(c["game"])}'
    game = f'\n          <span class="short-game">{escape(label, quote=False)}</span>' if label else ''
    return f'''
      <div class="short-card" data-game="{c['game']}" data-type="{c['type']}">
        <button class="clip-thumb short-thumb" type="button" data-clip="{vid_id}" data-short="true" data-label="{attr(title)}" data-source="{attr(source)}" aria-label="Play Short: {attr(title)}">
          <img src="https://img.youtube.com/vi/{vid_id}/oar2.jpg" data-fallback="{fallbacks}" alt="" width="1080" height="1920" loading="lazy" decoding="async">
          <span class="clip-play" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg></span>
          <span class="clip-duration">{c['duration']}</span>
        </button>
        <div class="short-body">
          <p class="short-title">{escape(title, quote=False)}</p>{game}
          <span class="short-date">{c['date']}</span>
          <a class="clip-link short-link" href="https://www.youtube.com/shorts/{vid_id}" target="_blank" rel="noopener">On YouTube</a>
        </div>
      </div>'''

def _first(pattern, text, default=''):
    m = re.search(pattern, text, re.S)
    return m.group(1) if m else default

def tidy_card(card, game_key, game_label):
    """Bring a card kept from an earlier run up to the current markup by reading its
    clip data back out and rendering it again. Works on the older card format too,
    and a card already in the current format comes out byte-identical."""
    vid_id = _first(r'data-clip="([^"]+)"', card) or _first(r"openClip\('([^']+)'", card)
    title = unescape(_first(r'<(?:p|div) class="clip-title">(.*?)</(?:p|div)>', card))
    return card_html({'id': vid_id, 'title': title, 'label': game_label, 'game': game_key,
                      'type': _first(r'data-type="([^"]+)"', card, 'highlight'),
                      'date': _first(r'<span class="clip-date">(.*?)</span>', card),
                      'duration': _first(r'<span class="clip-duration">(.*?)</span>', card)
                                  or _first(r'<div class="clip-duration">(.*?)</div>', card)})

def build_sections_html(sections):
    html = []
    for sec in sections:
        game  = sec['game']
        label = sec['label']
        section_cards = '\n'.join(tidy_card(card, game, label) for card in sec['cards'])
        html.append(f'''
      <div class="game-section" data-section="{game}">
        <div class="game-section-header">
          <div class="game-section-line"></div>
          <span class="game-section-label">{label}</span>
          <div class="game-section-line"></div>
        </div>
        <div class="clips-grid">
{section_cards}
        </div>
      </div>''')
    return '\n'.join(html)

# ── PAGE BLOCKS ──────────────────────────────────────────────
# pages/clips.html is the source of truth for layout and styling.
# This script only replaces the text between these markers.
CARDS_START = '<!-- CLIPS:START -->'
CARDS_END   = '<!-- CLIPS:END -->'
COUNT_START = '<!-- CLIPS-COUNT:START -->'
COUNT_END   = '<!-- CLIPS-COUNT:END -->'
GAMES_START = '<!-- CLIPS-GAMES:START -->'
GAMES_END   = '<!-- CLIPS-GAMES:END -->'
SHORTS_START = '<!-- SHORTS:START -->'
SHORTS_END   = '<!-- SHORTS:END -->'
PAGE = os.path.join(os.path.dirname(__file__), '..', 'pages', 'clips.html')

def fail(message):
    print(f'ERROR: {message}', file=sys.stderr)
    sys.exit(1)

def block(text, start, end):
    """Return (before, inside, after) for one marker pair, or stop."""
    if text.count(start) != 1 or text.count(end) != 1:
        fail(f'{start} and {end} must each appear once in clips.html. Nothing was written.')
    head, rest = text.split(start, 1)
    inside, tail = rest.split(end, 1)
    if end in head:
        fail(f'{end} comes before {start} in clips.html. Nothing was written.')
    return head, inside, tail

def replace_block(text, start, end, content):
    head, _, tail = block(text, start, end)
    return head + start + content + end + tail

def existing_sections(text):
    """Read the cards already between the markers, so the block can be rebuilt
    without the YouTube API. The clip data stays as it is."""
    _, inside, _ = block(text, CARDS_START, CARDS_END)
    labels = {pl['game']: pl['label'] for pl in PLAYLISTS}
    section_mark = '\n      <div class="game-section" data-section="'
    card_mark = '\n      <div class="clip-card'
    card_close = '\n      </div>'
    # A card ends with its own closing tag; the grid and section close right after the last one.
    grid_end = card_close + '\n        </div>\n      </div>'
    sections = []
    for chunk in inside.split(section_mark)[1:]:
        game = chunk.split('"', 1)[0]
        label_html = chunk.split('<span class="game-section-label">', 1)[1].split('</span>', 1)[0]
        grid = chunk.split('<div class="clips-grid">\n', 1)[1]
        cards = []
        for piece in grid.split(card_mark)[1:]:
            # Drop the newline build_sections_html puts between cards, so reruns stay identical.
            card = card_mark + piece.rstrip('\n')
            end = card.find(grid_end)
            if end >= 0:
                card = card[:end + len(card_close)]
            title = _first(r'<(?:p|div) class="clip-title">(.*?)</(?:p|div)>', card)
            if not is_unavailable(unescape(title)):
                cards.append(card)
        sections.append({'game': game, 'label': labels.get(game, label_html), 'cards': cards})
    return sections

def existing_shorts(text):
    """Read the Shorts already on the page, so a run that cannot reach the list keeps them."""
    _, inside, _ = block(text, SHORTS_START, SHORTS_END)
    labels = {pl['game']: pl['label'] for pl in PLAYLISTS}
    shorts = []
    for card in inside.split('\n      <div class="short-card"')[1:]:
        game = _first(r'data-game="([^"]+)"', card, 'other')
        shorts.append({'id': _first(r'data-clip="([^"]+)"', card), 'game': game,
                       'type': _first(r'data-type="([^"]+)"', card, 'highlight'),
                       'label': labels.get(game, unescape(_first(r'<span class="short-game">(.*?)</span>', card))),
                       'title': unescape(_first(r'<p class="short-title">(.*?)</p>', card)),
                       'date': _first(r'<span class="short-date">(.*?)</span>', card),
                       'duration': _first(r'<span class="clip-duration">(.*?)</span>', card)})
    return shorts

def build_shorts_html(shorts):
    """The whole Shorts block, or nothing at all when there are no Shorts."""
    if not shorts:
        return ''
    cards = '\n'.join(short_html(short) for short in shorts)
    return f'''
      <aside class="shorts" id="shorts" aria-labelledby="shortsTitle">
        <div class="game-section-header">
          <div class="game-section-line"></div>
          <span class="game-section-label" id="shortsTitle" role="heading" aria-level="2">Shorts</span>
          <div class="game-section-line"></div>
        </div>
        <div class="shorts-grid">
{cards}
        </div>
      </aside>'''

def build_game_chips(text):
    """One Game chip per playlist in PLAYLISTS, plus All, using the chip classes the
    page's own All chip carries, so the chip look stays in clips.html."""
    _, inside, _ = block(text, GAMES_START, GAMES_END)
    match = re.search(r'<button class="([^"]*)" data-game="all"', inside)
    if not match:
        fail(f'The All chip is missing between {GAMES_START} and {GAMES_END}. Nothing was written.')
    classes = ' '.join(name for name in match.group(1).split() if name != 'active')
    chips = [f'<button class="{classes} active" data-game="all" aria-pressed="true">All</button>']
    for pl in PLAYLISTS:
        chips.append(f'<button class="{classes}" data-game="{pl["game"]}" aria-pressed="false">{escape(pl["label"], quote=False)}</button>')
    return ''.join('\n        ' + chip for chip in chips) + '\n        '

def write_blocks(page, text, sections, shorts):
    # A Short that was also added to a game's playlist shows once, with the Shorts.
    short_ids = {short['id'] for short in shorts}
    sections = [{**sec, 'cards': [card for card in sec['cards']
                                  if _first(r'data-clip="([^"]+)"', card) not in short_ids]} for sec in sections]
    sections = [sec for sec in sections if sec['cards']]
    total = sum(len(sec['cards']) for sec in sections) + len(shorts)
    # Check every marker pair before changing anything.
    for start, end in ((CARDS_START, CARDS_END), (COUNT_START, COUNT_END), (GAMES_START, GAMES_END), (SHORTS_START, SHORTS_END)):
        block(text, start, end)
    games = build_game_chips(text)
    text = replace_block(text, CARDS_START, CARDS_END, build_sections_html(sections) + '\n    ')
    text = replace_block(text, SHORTS_START, SHORTS_END, build_shorts_html(shorts) + '\n    ')
    text = replace_block(text, COUNT_START, COUNT_END, str(total))
    text = replace_block(text, GAMES_START, GAMES_END, games)
    with open(page, 'w', encoding='utf-8', newline='') as f:
        f.write(text)
    return total

def fetch_sections(existing):
    print('Fetching playlists...')
    kept = {sec['game']: sec['cards'] for sec in existing}
    sections = []
    for pl in PLAYLISTS:
        print(f'  > {pl["label"]}')
        videos = [v for v in fetch_playlist(pl['id']) if not is_unavailable(v['title'])]
        if not videos:
            # An empty playlist on this run keeps the cards already on the page.
            if kept.get(pl['game']):
                print(f'    empty this run, keeping its {len(kept[pl["game"]])} clips on the page')
                sections.append({'game': pl['game'], 'label': pl['label'], 'cards': kept[pl['game']]})
            continue
        video_ids = [v['id'] for v in videos]
        durations = fetch_durations(video_ids)
        for v in videos:
            v['duration'] = format_duration(durations.get(v['id'], ''))
        videos.sort(key=lambda v: v['published'], reverse=True)
        cards = [build_card(v, pl['game'], pl['label']) for v in videos]
        sections.append({'game': pl['game'], 'label': pl['label'], 'cards': cards})
    return sections

def fetch_shorts(existing):
    print('  > Shorts')
    try:
        videos = [v for v in fetch_playlist(SHORTS_PLAYLIST) if not is_unavailable(v['title'])]
        durations = fetch_durations([v['id'] for v in videos]) if videos else {}
    except (urllib.error.URLError, TimeoutError) as error:
        # Shorts never stop the guides from updating.
        print(f'    could not read the Shorts list ({getattr(error, "code", error.__class__.__name__)}), keeping the {len(existing)} on the page')
        return existing
    if not videos:
        print(f'    empty this run, keeping the {len(existing)} on the page')
        return existing
    videos.sort(key=lambda v: v['published'], reverse=True)
    shorts = []
    for v in videos:
        game, label = game_of(v['title'])
        shorts.append({'id': v['id'], 'game': game, 'label': label, 'title': v['title'], 'type': detect_type(v['title']),
                       'date': format_date(v['published']), 'duration': format_duration(durations.get(v['id'], ''))})
    return shorts

def main():
    page = PAGE
    if '--page' in sys.argv:
        page = sys.argv[sys.argv.index('--page') + 1]
    with open(page, encoding='utf-8', newline='') as f:
        text = f.read()
    existing = existing_sections(text)
    shorts = existing_shorts(text)
    if '--reuse-cards' in sys.argv:
        # Rebuild the blocks from the clips already on the page.
        sections = existing
    else:
        if not API_KEY:
            fail('YOUTUBE_API_KEY is not set. Nothing was written.')
        sections = fetch_sections(existing)
        shorts = fetch_shorts(shorts)
    if not any(sec['cards'] for sec in sections):
        fail('No clips found. Nothing was written.')
    total = write_blocks(page, text, sections, shorts)
    print(f'Done: {total} clips written to the clips block, {len(shorts)} of them Shorts')

if __name__ == '__main__':
    main()
