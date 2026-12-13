# Post Haste

A mail-sorting arcade game for the browser. Read the district on each letter and send it to the right bag before the 5 PM truck pulls out. The day gets harder by the hour: unstamped mail goes back to the sender, the bags start swapping places, forwarded mail follows the yellow sticker, express letters pay double but won't wait, and by 4 PM the bags move every 3 seconds.

**Play it:** https://post-haste-arcade.netlify.app

![Post Haste cover](docs/cover.png)

## Play

- **Start shift:** one working day, 9 AM to 5 PM, about 90 seconds.
- **Daily route:** the same mail and the same bag moves for everyone today.
- **Versus:** two sorters, the same mailbag at the same moment, best of three. One keyboard (player 1 WASD, player 2 arrows) or one phone (each player taps their own desk). A tug-of-war bar shows who leads.

| Key | Action |
| --- | --- |
| Left / Up / Right (or A / W / D) | Send the letter to the bag on that side |
| Down (or S) | Return to sender (no stamp) |
| P or Esc | Pause; Esc again clocks out |
| M | Sound on or off during a shift |

On a phone, tap a bag or swipe the letter toward it.

### The day

| Time | New mail |
| --- | --- |
| 9 AM | Plain letters: match the district (Harbor ●, Market ■, Hill ▲) |
| 10 AM | No stamp: press down to return it |
| 11 AM | Route change: the bags swap places every hour (a short pause lets you see where they went) |
| Noon | Forwarded: the district is crossed out, sort to the one on the yellow sticker |
| 1 PM | Express: black-and-yellow striped border, double points, less time |
| 2 PM to 5 PM | Rush hour: the bags also move inside the hour, every 6 s, then 4 s, then 3 s |

Fast sorts earn a speed bonus, and streaks raise the multiplier up to x4. A wrong bag or a letter left too long is a complaint; five sends you home early, but every 8 letters in a row brings a thank-you note that clears one. The results screen shows a day sheet of letters per hour and the points to your next rank.

| | |
| --- | --- |
| ![Route change](docs/shot-route.png) | ![Versus with the lead bar](docs/shot-versus.png) |
| ![Results and day sheet](docs/shot-results.png) | ![Versus winner, best of three](docs/versus-results.png) |
| ![Phone](docs/shot-phone.png) | ![Versus on a phone](docs/versus390.png) |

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

- `src/game.ts`: the rules, with no DOM. Letters are generated from the seed and their index, so two players on the same seed get the same mail order (district and addressee) and the same bag layouts at the same time of day. Stamps, forwarding and express depend on the hour a letter is dealt, so a faster player meets them on different letters.
- `src/scripts/play.ts`: screens, input (keys, taps, swipes), animation.
- `src/audio.ts`: every sound and the music loop (bass, woodblock, hi-hat, faster each hour) are synthesized with Web Audio; there are no audio files.
- `test/`: rule tests and scripted shifts (a perfect sorter, a careless one, an idle one), page tests in happy-dom, and a full shift through the real page to the results screen.
- `scripts/shots.mjs`: screenshots of the production build in headless Chromium with audio muted (`?shot=play&t=62000` freezes a desk at 2:12 PM); `--cover` also renders the cover and social image.
- `src/scripts/choreo.ts`: the route-change slide and the results-screen truck loading, built on Motion.

Third-party code, fonts and techniques are listed in [CREDITS.md](CREDITS.md).

## Credits

Design and direction: David V. Kimball. Code written with Claude Code (AI coding assistant), directed by David.
Fonts: Big Shoulders Stencil Display and Barlow, SIL Open Font License 1.1 (`public/fonts/*-OFL.txt`). Icons: Lucide (ISC), inlined in `src/icons.ts`.

## License

MIT
