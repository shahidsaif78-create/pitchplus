# 🏏 PitchPlus – Offline Cricket Scorer

A free, lightweight cricket scoring app that works **100% offline**: no internet, no account and no server needed.
It scores ball by ball, shows the live match status and picks the **Man of the Match automatically**.

It is a Progressive Web App (PWA): open it once and you can install it on your phone's home screen like a normal app.

## Features

- **Two modes on the home screen**: *New Match* (full team scoring) and *Individual Player* (your own record only)
- **Individual player record**: set up your profile once (name, RHB/LHB, bowling style), then add your batting (runs, balls, 4s, 6s, how out), bowling (overs, maidens, runs, wickets, wides, no-balls) and fielding after every game. Shows career stats: average, strike rate, highest score, 30s/50s/100s, best bowling, economy, 3W/5W, recent scores. Can fill a game automatically from a saved team match where you played, share your record, and back it up / restore it as a JSON file
- **Match setup**: team names, place/venue, date, day and time, overs, players per side (2–11), player names, toss and decision
- **Ball-by-ball scoring**: 0, 1, 2, 3, 4, 6, Wide, No-ball, Bye, Leg-bye
- **Wickets**: bowled, caught, LBW, run out (striker or non-striker, with runs completed), stumped, hit wicket, with fielder credit
- **Player styles**: batters as RHB/LHB; bowlers as right/left-arm and fast, fast-medium, medium-fast, medium, off-spin or leg-spin (left-arm spin shows as orthodox / wrist-spin). Asked the first time a player bats or bowls, editable by tapping the name
- **Automatic strike rotation** after odd runs and at the end of each over
- **Bowler rules**: the same bowler can't bowl two overs in a row, and there is a max-overs-per-bowler limit
- **Live match status**:
  - Score, overs, current run rate, partnership, this-over balls
  - 1st innings: projected score
  - 2nd innings: target, *"need X runs from Y balls"*, required run rate
  - Result: *"Team won by N runs / N wickets"* or *"Match tied"*
- **Full scorecard**: batting (R, B, 4s, 6s, SR, how out), extras, fall of wickets, yet to bat, bowling (O, M, R, W, Econ, wides, no-balls)
- **Automatic Man of the Match**: points-based system with a live "MoM race" during the match
- **Edit player names anytime**, even mid-match; all runs, wickets and catches move to the new name
- **Change bowler mid-over** (injury etc.); the rest of the over is credited to the new bowler
- **Unlimited Undo**: fix any mistake, even after the match ends
- **Auto-save**: refresh or close the app and the match continues from the same ball
- **Update notification**: a yellow bar appears in the app when a new version is published
- **2nd innings uses 1st-innings names**: players who bowled/fielded are listed first when choosing batters, and the 1st-innings batters come first when choosing bowlers
- **Cricket ground background**
- **Match history**: the last 50 matches are saved on the device
- **Share** the summary (WhatsApp etc.) and **export** the match as JSON

## Man of the Match – points system

| Category | Points |
|---|---|
| Batting | 1 per run, +1 per four, +2 per six |
| Milestones | +5 for 30, +10 for 50, +20 for 100 |
| Strike rate (min 10 balls) | bonus/penalty vs the match's average scoring rate (−10 to +15) |
| Duck | −5 |
| Bowling | 25 per wicket, +10 for 3 wickets, +15 more for 5 wickets |
| Maiden over | 12 each |
| Dot ball | 1 each |
| Economy (min 2 overs) | bonus/penalty vs the match run rate (−15 to +20) |
| Fielding | catch 8, stumping 10, run out 10 |
| Winning side | +5 |

The player with the most points is Man of the Match. To change the weights, edit `momTable()` in `engine.js`.

## Run it

No build step and no dependencies. It is plain HTML, CSS and JavaScript.

**Locally:** open `index.html` in a browser. Offline install needs `http(s)`, so for the full PWA run a local server:

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

**Free hosting on GitHub Pages:**

1. Push these files to a new GitHub repository.
2. Go to **Settings → Pages**.
3. Under *Source*, choose **Deploy from a branch**, then select `main` and `/ (root)`, then **Save**.
4. After about a minute the app is live at `https://<your-username>.github.io/<repo-name>/`.
5. Open that link on your phone, then use **⋮ → Install app / Add to Home screen**. After that it works without internet.

## Project structure

```
├── index.html      # page shell
├── style.css       # mobile-first dark theme
├── engine.js       # scoring engine (pure logic: replay, status, Man of the Match)
├── app.js          # user interface & storage
├── sw.js           # service worker (offline cache)
├── manifest.json   # PWA manifest
├── bg/ground.jpg   # cricket ground background
└── icons/          # app icons
```

### How the engine works

Each action (ball, bowler change, new batter, strike swap) is saved as an **event**.
The match state is rebuilt by replaying all events, which keeps scoring consistent and makes Undo simple.
`engine.js` has no DOM code, so you can test it in Node:

```js
const E = require('./engine.js');
const state = E.replay(match);
console.log(E.status(match, state), E.momTable(match, state)[0]);
```

> **Releasing an update:** after changing any file, increase `VERSION` in `sw.js` and `APP_VERSION` in `app.js` (e.g. `1.3.0` → `1.4.0`).
> Installed apps check for updates on open and show a yellow **"Update available"** bar; tapping **Update** reloads the new version without losing saved matches.

## License

MIT. Free to use, change and share.
