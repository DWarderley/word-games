"""Add one to the game's version number.

Changes APP_VERSION in js/app.js (shown bottom-left in the game) and VERSION in sw.js
(the offline cache name, which makes phones download the update) together.
Usage: python3 tools/bump_version.py
"""
import os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP, SW = os.path.join(ROOT, 'js', 'app.js'), os.path.join(ROOT, 'sw.js')

app = open(APP).read()
n = int(re.search(r'const APP_VERSION = (\d+);', app).group(1)) + 1
app = re.sub(r'const APP_VERSION = \d+;', f'const APP_VERSION = {n};', app, count=1)
sw = re.sub(r"const VERSION = 'dig-v\d+';", f"const VERSION = 'dig-v{n}';", open(SW).read(), count=1)
open(APP, 'w').write(app)
open(SW, 'w').write(sw)
print(f'Version is now {n}')
