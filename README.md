# Dig & Read

A phonics game for pre-schoolers (UK English) that moves from letter sounds to blending them into words.
It follows systematic synthetic phonics, the approach used in English primary schools.

## The games (play in this order)

1. **Find the sound**: Dig says a pure sound ("sss") and he taps the matching letter.
2. **Digger talk**: Dig "robot-talks" a word (c…a…t) while the letters appear, and he picks the picture. This is blending by ear, linked to letters.
3. **Drive the word**: he taps the sound buttons under each letter, then drives the digger along the road under the word. The sounds play in order, then the word is revealed. This is reading, or blending.
4. **Build it**: he sees a picture, hears the word, and taps the letters in order. This is segmenting, the first step towards spelling.
5. **Big and little**: he matches capital letters to small ones, and finds capitals by their sound.
6. **Which one?**: he sees a written word (no picture). Three numbered speakers (1, 2, 3) each say a word when tapped. He picks the one that says the written word, then taps the green tick. The other two words look and sound close (cat: cap, hat), so he has to read every letter. Tapping a letter of the word says its sound.

### Thinking, not mashing

Mistakes are never told off, but mashing the buttons is slow and dull while careful play is quick and exciting:

- **Listen first:** the answers are dimmed and can't be tapped until Dig has finished asking.
- **A wrong answer gets a short lesson:** Dig says what he picked, then shows and says the right one. The same question comes back with just two choices, for him to get right himself. Only a right answer at the first try fills a dot.
- **Missed things come back** two questions later, and more often after that.
- **Two misses in a row:** Dig says "Let's slow down and listen carefully", and questions have two choices until he gets one right.
- **Turbo:** three right in a row fills the 🔥🔥🔥 meter at the top, and Dig zooms across with "Turbo boost!"
- **Drive the word** ends with "Which one did you read?": he picks the picture, so he has to blend the word himself. Digger talk and Drive the word use close words (cat, cap, hat), so he has to listen to or read every sound.
- **Stars and vehicles:** stars count first-try answers. A level's vehicle needs two stars. With one star, Dig says "So close!" and offers another go. The next level opens either way.
- A round that goes badly still ends after a while, so he's never stuck.

## Race track (levels)

The game opens on a winding 3D race track. Each disc on the track is a level, and he unlocks them in order. Tapping a disc opens a pop-up that says what the level teaches, with **Play** and **Not now**. Tapping a letter in the pop-up plays its sound.

- **Groups:** each letter set from `content.json` is a group of about 10 levels: new sounds (two levels) → find the sound → Digger talk (hearing blends) → read words → **which one?** (pick the speaker that says the written word) → tricky words → build words → **big and little letters** (matching capitals to small letters, and finding capitals by their sound) → review of older sounds → sentences → **big race** (a checkpoint that mixes everything).
- **Spacing:** in every level the group's new sounds and words come up three times as often, but older ones are mixed in so they stay fresh. Anything he has missed before comes up more often.
- **Stars:** at the end of a level he gets 3 stars for one first-try miss or fewer, 2 for up to three, and otherwise 1.
- **Vehicles:** a level wins a vehicle the first time he finishes it with two stars or more. Replays can improve the stars.
- **Wrong answers:** see "Thinking, not mashing" above. In Build it, a wrong tile gets a hint, and then he builds the same word again by himself. Replaying the word in Build it says only the word, never its sounds.
- **Free play:** all six games, using the letter sets ticked on the grown-ups screen.
- **Skipping ahead:** on the grown-ups screen, "Start him further along" opens every level before a group.
- **Content:** sentences and tricky words live in `content.json` (`sentences`, `tricky`). Sentence words are in `words` with no picture, so they show up in the recorder. The levels are built from these lists by `buildLevels()` in `js/app.js`.
- **Map scene:** `js/map3d.js`.

## Garage

Every round he finishes wins the next vehicle, out of 64. They park in a 3D garage: drag up and down to drive along it, and tap a vehicle to make it hop, spin and honk. The reward screen shows the new vehicle driving in, with a honk. Tapping Dig on the race track honks too.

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
5. Run `python3 tools/bump_version.py`, then commit and push.

## Changing things

- **Words, letter sets, phrases and vehicles** are in `content.json`.
- **Audio** comes from `tools/build_audio.py`. Run `python3 tools/build_audio.py` after editing `content.json`.
  - Letter sounds use eSpeak NG (`brew install espeak-ng`) with phoneme input, so they are pure sounds.
  - Words and phrases use the macOS UK voice "Daniel".
- **Words with no picture:** action words that a picture can't show clearly (sat, pat, nap, kid) and American picture words (cab, cap, tub) have no `pic`. He still reads and builds them. Build it plays the word from a 🔊 button instead of showing a picture, and group 1 (s a t p, where only "tap" has a picture) has no Digger talk or Drive the word level.
- **Horns:** three real car horn recordings from Freesound, in `audio/sfx/` and listed under `sfx` in `content.json` with their credits (two are CC0, one is CC BY 3.0, which needs the credit). They were trimmed to the honk, faded at the end and levelled to sit just under the voice. Each vehicle always uses the same one. To add another, put a trimmed `.m4a` in `audio/sfx/` and add it to that list.
- **Photos:** where an emoji would be unclear (hen, jet, net, jam, buzz, bug, cup, lip, mop), a word has `img` (a 320×320 JPEG in `images/words/`) and `credit` in `content.json`. The emoji stays as a fallback. The photos are from Wikimedia Commons under free licences (public domain, CC0, CC BY or CC BY-SA), and the grown-ups screen lists the credits that those licences require. Keep a credit with any new photo.
- **Version number:** the small number in the bottom-left corner (v12 and so on). Run `python3 tools/bump_version.py` whenever anything changes. It adds one to `APP_VERSION` in `js/app.js` and to `VERSION` in `sw.js`, and the new cache name makes phones download the new files. If the corner shows the new number on the phone, the update has arrived.
