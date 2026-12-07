#!/usr/bin/env python3
"""Voice recorder for Dig & Read.

Run:  python3 tools/recorder/server.py
Then open http://localhost:8766 in Chrome or Safari on this Mac.

Accepted clips are saved twice:
  tools/recordings/<folder>/<key>.wav   (master copy, kept on this Mac only)
  audio/<folder>/<key>.m4a              (what the game plays)
"""
import json, os, re, subprocess, tempfile
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
MASTERS = os.path.join(ROOT, 'tools', 'recordings')
FOLDERS = ('sounds', 'words', 'phrases')
PORT = 8766


def clip_key(qs):
    key = parse_qs(qs).get('key', [''])[0]
    m = re.fullmatch(r'(sounds|words|phrases)/([a-z0-9]+)', key)
    if not m:
        raise ValueError('bad key')
    return m.group(1), m.group(2)


class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=HERE, **kw)

    def log_message(self, fmt, *args):
        pass

    def send_json(self, obj, code=200):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        u = urlparse(self.path)
        if u.path == '/content.json':
            return self.send_file(os.path.join(ROOT, 'content.json'), 'application/json')
        if u.path == '/api/status':
            done = []
            for f in FOLDERS:
                d = os.path.join(MASTERS, f)
                if os.path.isdir(d):
                    done += [f'{f}/{n[:-4]}' for n in os.listdir(d) if n.endswith('.wav')]
            return self.send_json({'done': done})
        if u.path == '/api/clip':
            try:
                folder, name = clip_key(u.query)
            except ValueError:
                return self.send_json({'error': 'bad key'}, 400)
            p = os.path.join(MASTERS, folder, name + '.wav')
            if not os.path.exists(p):
                return self.send_json({'error': 'not found'}, 404)
            return self.send_file(p, 'audio/wav')
        if u.path.startswith('/audio/'):   # the game's current clips, for previews
            p = os.path.normpath(os.path.join(ROOT, u.path.lstrip('/')))
            if p.startswith(os.path.join(ROOT, 'audio') + os.sep) and os.path.isfile(p):
                return self.send_file(p, 'audio/mp4')
            return self.send_json({'error': 'not found'}, 404)
        return super().do_GET()

    def send_file(self, path, ctype):
        data = open(path, 'rb').read()
        self.send_response(200)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        u = urlparse(self.path)
        if u.path != '/api/save':
            return self.send_json({'error': 'not found'}, 404)
        try:
            folder, name = clip_key(u.query)
        except ValueError:
            return self.send_json({'error': 'bad key'}, 400)
        n = int(self.headers.get('Content-Length', 0))
        data = self.rfile.read(n)
        if data[:4] != b'RIFF' or data[8:12] != b'WAVE':
            return self.send_json({'error': 'not a wav'}, 400)
        os.makedirs(os.path.join(MASTERS, folder), exist_ok=True)
        os.makedirs(os.path.join(ROOT, 'audio', folder), exist_ok=True)
        master = os.path.join(MASTERS, folder, name + '.wav')
        out = os.path.join(ROOT, 'audio', folder, name + '.m4a')
        with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as t:
            t.write(data)
        try:
            # fixed output rate: headset mics record at 16/24 kHz, which AAC at high bitrates rejects
            subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac@44100', '-b', '64000', t.name, out],
                           check=True, capture_output=True)
            os.replace(t.name, master)
        except subprocess.CalledProcessError as e:
            os.unlink(t.name)
            return self.send_json({'error': e.stderr.decode()[:300]}, 500)
        print(f'saved {folder}/{name}')
        return self.send_json({'ok': True})


if __name__ == '__main__':
    print(f'Recorder running: open http://localhost:{PORT}  (Ctrl+C to stop)')
    ThreadingHTTPServer(('127.0.0.1', PORT), H).serve_forever()
