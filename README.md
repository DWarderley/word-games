# Dig & Read

A phonics game for pre-schoolers (UK English) that moves from letter sounds to blending them into words.
It follows systematic synthetic phonics, the approach used in English primary schools.

## The four games (play in this order)

1. **Find the sound**: Dig says a pure sound ("sss") and he taps the matching letter.
2. **Digger talk**: Dig "robot-talks" a word (c…a…t) while the letters appear, and he picks the picture. This is blending by ear, linked to letters.
3. **Drive the word**: he taps the sound buttons under each letter, then drives the digger along the road under the word. The sounds play in order, then the word is revealed. This is reading, or blending.
4. **Build it**: he sees a picture, hears the word, and taps the letters in order. This is segmenting, the first step towards spelling.

Every 5 answers earns a vehicle for his garage. Mistakes are never punished: the letter he tapped is sounded out and he tries again.

## Grown-ups screen

Press and hold the ⚙️ on the home screen for 1.5 seconds. From there you can:

- choose which letter sets are in play
- see which sounds he finds hard (they come up more often automatically)
- hear every sound
- reset progress

## Getting it on the iPhone

The game is a static website. It needs to be served over **HTTPS** to work offline and run full screen from the home screen.
Host the folder anywhere that serves static files, such as Netlify Drop, GitHub Pages or Cloudflare Pages.
On the iPhone, open the address in **Safari**, tap **Share → Add to Home Screen**, and open it from the icon.
The first launch downloads everything (about 1 MB), and after that it works offline.

To try it on this Mac: `python3 -m http.server 8765`, then open http://127.0.0.1:8765.

## Changing things

- **Words, letter sets, phrases and vehicles** are in `content.json`.
- **Audio** comes from `tools/build_audio.py`. Run `python3 tools/build_audio.py` after editing `content.json`.
  - Letter sounds use eSpeak NG (`brew install espeak-ng`) with phoneme input, so they are pure sounds.
  - Words and phrases use the macOS UK voice "Daniel".
- **Updating the version on the phone:** bump `VERSION` in `sw.js` when you change anything, so phones pick up the new files.
