#!/usr/bin/env python3
"""Generate all game audio from content.json.

- Pure letter sounds: eSpeak NG (en-gb) phoneme input -> audio/sounds/<id>.m4a
- Whole words and phrases: macOS `say` with the UK voice Daniel -> audio/words, audio/phrases

Every clip is trimmed of leading/trailing silence and peak-normalised so the
volume is even. Needs: espeak-ng (brew install espeak-ng), macOS say + afconvert.

Clips you've recorded with tools/recorder are skipped.

Usage: python3 tools/build_audio.py [--only sounds|words|phrases] [--voice Daniel]
"""
import argparse, json, os, struct, subprocess, tempfile, wave

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def run(*cmd):
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def trim_normalise(src, dst, threshold=500, pad_ms=30, peak=0.9):
    w = wave.open(src)
    ch, sw, sr, n = w.getnchannels(), w.getsampwidth(), w.getframerate(), w.getnframes()
    assert sw == 2 and ch == 1, (src, ch, sw)
    data = list(struct.unpack('<%dh' % n, w.readframes(n)))
    w.close()
    loud = [i for i, x in enumerate(data) if abs(x) > threshold]
    if not loud:
        raise SystemExit(f'Silent clip: {src}')
    pad = sr * pad_ms // 1000
    data = data[max(0, loud[0] - pad): loud[-1] + pad]
    m = max(abs(x) for x in data)
    k = peak * 32767 / m
    data = [max(-32768, min(32767, int(x * k))) for x in data]
    # 8 ms fade in/out to avoid clicks
    f = sr * 8 // 1000
    for i in range(min(f, len(data) // 2)):
        data[i] = int(data[i] * i / f)
        data[-1 - i] = int(data[-1 - i] * i / f)
    o = wave.open(dst, 'w')
    o.setnchannels(1); o.setsampwidth(2); o.setframerate(sr)
    o.writeframes(struct.pack('<%dh' % len(data), *data))
    o.close()


def to_m4a(wav, out):
    os.makedirs(os.path.dirname(out), exist_ok=True)
    run('afconvert', '-f', 'm4af', '-d', 'aac', '-b', '64000', wav, out)


def recorded(folder, key):
    """True if there's a voice recording for this clip; the generator never overwrites those."""
    return os.path.exists(os.path.join(ROOT, 'tools', 'recordings', folder, key + '.wav'))


def make_sound(tmp, sid, spec):
    if recorded('sounds', sid):
        return
    raw = os.path.join(tmp, f's_{sid}.wav')
    run('espeak-ng', '-v', 'en-gb', '-s', str(spec.get('speed', 110)), '-a', '180',
        '-w', raw, f'[[{spec["ph"]}]]')
    clean = os.path.join(tmp, f's_{sid}_c.wav')
    trim_normalise(raw, clean, threshold=300)
    to_m4a(clean, os.path.join(ROOT, 'audio', 'sounds', f'{sid}.m4a'))


def make_said(tmp, folder, key, text, voice, rate):
    if recorded(folder, key):
        return
    aiff = os.path.join(tmp, f'{folder}_{key}.aiff')
    run('say', '-v', voice, '-r', str(rate), '-o', aiff, text)
    raw = aiff[:-5] + '.wav'
    run('afconvert', '-f', 'WAVE', '-d', 'LEI16@22050', '-c', '1', aiff, raw)
    clean = raw[:-4] + '_c.wav'
    trim_normalise(raw, clean)
    to_m4a(clean, os.path.join(ROOT, 'audio', folder, f'{key}.m4a'))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', choices=['sounds', 'words', 'phrases'])
    ap.add_argument('--voice', default='Daniel')
    a = ap.parse_args()
    c = json.load(open(os.path.join(ROOT, 'content.json')))
    with tempfile.TemporaryDirectory() as tmp:
        if a.only in (None, 'sounds'):
            for sid, spec in c['sounds'].items():
                make_sound(tmp, sid, spec)
            print(f'{len(c["sounds"])} sounds')
        if a.only in (None, 'words'):
            for wd in c['words']:
                make_said(tmp, 'words', wd['w'], wd['w'], a.voice, 150)
            print(f'{len(c["words"])} words')
        if a.only in (None, 'phrases'):
            for k, t in c['phrases'].items():
                make_said(tmp, 'phrases', k, t, a.voice, 165)
            print(f'{len(c["phrases"])} phrases')


if __name__ == '__main__':
    main()
