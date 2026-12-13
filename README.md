# Post Haste

A mail-sorting arcade game for the browser. Read the district on each letter and send it to the right bag before the 5 PM truck pulls out. The day gets harder by the hour: unstamped mail goes back to the sender, the bags swap places at noon, forwarded mail follows the handwriting, and express letters pay double but won't wait.

![Post Haste cover](docs/cover.png)

## Play

- **Start shift:** one working day, 9 AM to 5 PM, about 90 seconds.
- **Daily route:** the same mail and the same bag moves for everyone today.
- **Versus:** two sorters at one keyboard, the same mailbag at the same moment (player 1 WASD, player 2 arrows).

| Key | Action |
| --- | --- |
| Left / Up / Right (or A / W / D) | Send the letter to the bag on that side |
| Down (or S) | Return to sender (no stamp) |
| P or Esc | Pause; Esc again clocks out |

On a phone, tap a bag or swipe the letter toward it.

### The day

| Time | New mail |
| --- | --- |
| 9 AM | Plain letters: match the district (Harbor ●, Market ■, Hill ▲) |
| 10 AM | No stamp: press down to return it |
| Noon | Route change: the bags swap places every hour |
| 1 PM | Forwarded: the district is crossed out, sort to the handwritten one |
| 2 PM | Express: striped border, double points, less time |

Fast sorts earn a speed bonus, and streaks raise the multiplier up to x4. A wrong bag or a letter left too long is a complaint; five sends you home early, but every 10 letters in a row brings a thank-you note that clears one. The results screen shows a day sheet of letters per hour and the points to your next rank.

| | |
| --- | --- |
| ![Sorting at 2 PM](docs/shot-play.png) | ![Versus](docs/shot-versus.png) |
| ![Results and day sheet](docs/shot-results.png) | ![Phone](docs/shot-phone.png) |

## Run it

Requires Node 22+ and pnpm.

```sh
pnpm install
pnpm dev        # http://localhost:4321
pnpm test       # rule tests, scripted full shifts, page tests, type check, build
pnpm build      # static site in dist/
```

`dist/` is a single static page with relative links and an inlined script, so it runs from any folder, subpath or sandboxed iframe. Deploy it to any static host.

## How it's built

- `src/game.ts`: the rules, with no DOM. Letters are generated from the seed and their index, so two players on the same seed get identical mail and bag layouts at the same time of day.
- `src/scripts/play.ts`: screens, input (keys, taps, swipes), animation.
- `src/audio.ts`: every sound is synthesized with Web Audio; there are no audio files.
- `test/`: rule tests and scripted shifts (a perfect sorter, a careless one, an idle one), page tests in happy-dom, and a full shift through the real page to the results screen.
- `scripts/shots.sh`: screenshots of the production build (`?shot=play&t=62000` freezes a desk at 2:12 PM).

## Credits

Design and direction: David V. Kimball. Code written with Claude Code (AI coding assistant), directed by David.
Font: Fredoka, SIL Open Font License 1.1 (`public/fonts/Fredoka-OFL.txt`).

## License

MIT
