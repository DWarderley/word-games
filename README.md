# Dig & Read

A phonics game for pre-schoolers (UK English) that moves from letter sounds to blending them into words.
It follows systematic synthetic phonics, the approach used in English primary schools.

## The games (play in this order)

1. **Find the sound**: Dig says a pure sound ("sss") and he taps the matching letter.
2. **Digger talk**: Dig "robot-talks" a word (c…a…t) while the letters appear, and he picks the picture. This is blending by ear, linked to letters.
3. **Drive the word**: he taps the sound buttons under each letter, then drives the digger along the road under the word. The sounds play in order, then the word is revealed. This is reading, or blending.
4. **Build it**: he sees a picture, hears the word, and taps the letters in order. This is segmenting, the first step towards spelling.
5. **Big and little**: he matches capital letters to small ones, and finds capitals by their sound.
6. **Which one?**: he sees a written word (no picture). Three vehicles each say a word when tapped. He picks the one that says the written word, then taps the green tick. The other two words look and sound close (cat: cap, hat), so he has to read every letter. Tapping a letter of the word says its sound.

Every 5 answers earns a vehicle for his garage. Mistakes are never punished: the letter he tapped is sounded out and he tries again.

## Race track (levels)

The game opens on a winding 3D race track. Each disc on the track is a level, and he unlocks them in order. Tapping a disc opens a pop-up that says what the level teaches, with **Play** and **Not now**. Tapping a letter in the pop-up plays its sound.

- **Groups:** each letter set from `content.json` is a group of about 10 levels: new sounds (two levels) → find the sound → Digger talk (hearing blends) → read words → **which one?** (pick the vehicle that says the written word) → tricky words → build words → **big and little letters** (matching capitals to small letters, and finding capitals by their sound) → review of older sounds → sentences → **big race** (a checkpoint that mixes everything).
- **Spacing:** in every level the group's new sounds and words come up three times as often, but older ones are mixed in so they stay fresh. Anything he has missed before comes up more often.
- **Stars:** at the end of a level he gets 3 stars for one slip or fewer, 2 for up to three, and otherwise 1.
- **Vehicles:** only the first finish of a level wins a vehicle for the garage. Replays can improve the stars.
- **Wrong answers:** Dig shows the right answer, then moves to a different question that doesn't fill a dot, so mashing buttons never gets him through. In Build it, a wrong tile gets a hint and the word doesn't count. Replaying the word in Build it says only the word, never its sounds.
- **Free play:** all six games, using the letter sets ticked on the grown-ups screen.
- **Skipping ahead:** on the grown-ups screen, "Start him further along" opens every level before a group.
- **Content:** sentences and tricky words live in `content.json` (`sentences`, `tricky`). Sentence words are in `words` with no picture, so they show up in the recorder. The levels are built from these lists by `buildLevels()` in `js/app.js`.
- **Map scene:** `js/map3d.js`.

## Garage

Every round he finishes wins the next vehicle, out of 64. They park in a 3D garage: drag up and down to drive along it, and tap a vehicle to make it hop, spin and beep. The reward screen shows the new vehicle driving in.

- **52 vehicles** come from the downloaded Unity packs (MetroFleet, Low Poly Cars, Low Poly Sci-fi Vehicles, 10 Tanks and Race Car Package). They are converted to compressed files in `models/vehicles/`, about 3 MB in total.
- **12 vehicles** are hand-made in `js/vehicles3d.js`, for things the packs don't have: Dig the digger, tractor, dumper and so on.
- **The order he wins them** is the `vehicles` list in `content.json`.
- **Garage props** come from the Low Poly Garage Props Pack, in `models/garage-props.glb`.
- **Preview:** the grown-ups screen has a switch that shows every vehicle without changing his progress.
- **Conversion:** `tools/convert-models/` keeps a record of how the FBX files were converted. The conversion runs in headless Chrome with three.js, then gltfpack compresses the result. It needs `npm i three puppeteer-core gltfpack`, and its paths point at a temporary folder, so it needs adjusting before reuse.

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

## Recording your own voice

1. Start the recorder: `python3 tools/recorder/server.py`
2. Open http://localhost:8766 in Chrome or Safari on the Mac and allow the microphone.
3. Each clip shows what to say and how. Press Space to record and Space to stop. It plays back automatically. Press Enter to accept, or Space to record it again.
   - **In context** (C) plays the clip the way the game uses it. For a word, that's its letter sounds and then the word.
4. Accepted clips go straight into `audio/` for the game. Master copies are kept in `tools/recordings/`, which isn't uploaded to GitHub.
5. Bump `VERSION` in `sw.js`, then commit and push.

## Changing things

- **Words, letter sets, phrases and vehicles** are in `content.json`.
- **Audio** comes from `tools/build_audio.py`. Run `python3 tools/build_audio.py` after editing `content.json`.
  - Letter sounds use eSpeak NG (`brew install espeak-ng`) with phoneme input, so they are pure sounds.
  - Words and phrases use the macOS UK voice "Daniel".
- **Updating the version on the phone:** bump `VERSION` in `sw.js` when you change anything, so phones pick up the new files.
