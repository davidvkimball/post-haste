# Credits

Post Haste is MIT licensed. It borrows these pieces, each under a license that allows it.

## Code

- **Motion** (https://motion.dev, https://github.com/motiondivision/motion), MIT License. `src/scripts/choreo.ts` uses the WAAPI-only `animate` from `motion/mini`, plus `stagger` and `spring`, for the sacks sliding to their new places on a route change (a critically damped spring, no bounce) and the results screen's truck loading: the van pulls in, parcels land on its roof, the cards come up, and the day sheet fills hour by hour. Both are skipped under `prefers-reduced-motion`. Bundled and tree-shaken into the one inlined script (about 6 KB gzipped).

## Techniques

- **Grainy Gradients**, Jimmy Chion, CSS-Tricks (https://css-tricks.com/grainy-gradients/). The SVG `feTurbulence` noise tile multiplied over the yellow enamel in `src/styles/main.css` follows this article. CSS-Tricks lets readers take its code and demos freely (https://css-tricks.com/license/). The tile itself was written for this game.

## Fonts

- **Big Shoulders Stencil Display** (Patric King, The Big Shoulders Project Authors), SIL Open Font License 1.1, from Google Fonts. Self-hosted in `public/fonts/`, license in `public/fonts/BigShouldersStencil-OFL.txt`.
- **Barlow** (Jeremy Tribby), SIL Open Font License 1.1, from Google Fonts. Self-hosted in `public/fonts/`, license in `public/fonts/Barlow-OFL.txt`.

## Icons

- **Lucide** (https://lucide.dev), ISC License. Inlined as SVG in `src/icons.ts`.
