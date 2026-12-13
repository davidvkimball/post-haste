// The two choreographed moments: the sacks sliding to their new places on a route change,
// and the 5 PM truck being loaded on the results screen. Built on Motion (motion.dev, MIT):
// the WAAPI-only mini animate, plus stagger and a critically damped spring (no bounce).
// Callers skip both under prefers-reduced-motion, where the state simply appears.
import { animate } from "motion/mini";
import { stagger, spring } from "motion";

const OUT = [0.16, 1, 0.3, 1] as const; // --out
const THROW = [0.55, 0, 0.85, 0.4] as const; // --throw: a parcel tossed onto the roof
const canAnimate = () => typeof Element !== "undefined" && typeof Element.prototype.animate === "function";

/** FLIP: a sack starts where it was and settles into its new pigeonhole. */
export function slideBag(el: HTMLElement, dx: number, dy: number, rush: boolean): void {
  if (!canAnimate()) return;
  el.style.zIndex = "5";
  const a = animate(
    el,
    { transform: [`translate(${dx}px, ${dy}px)`, "translate(0px, 0px)"] },
    { type: spring, visualDuration: rush ? 0.24 : 0.42, bounce: 0 },
  );
  a.finished.then(() => (el.style.zIndex = "")).catch(() => {});
}

/** Results: the van pulls in, parcels land on its roof, the cards come up, and the day
 *  sheet fills hour by hour, 70 ms apart, like a tally being written. */
export function loadTruck(screen: HTMLElement): void {
  if (!canAnimate()) return;
  const all = (sel: string) => [...screen.querySelectorAll<HTMLElement>(sel)];
  const van = screen.querySelector<HTMLElement>(".results-van:not([hidden])");
  try {
    if (van) {
      animate(van, { transform: ["translateX(-56px)", "translateX(0px)"], opacity: [0, 1] }, { duration: 0.42, ease: OUT });
      animate(all(".parcel"), { transform: ["translateY(-40px)", "translateY(0px)"], opacity: [0, 1] }, { duration: 0.26, ease: THROW, delay: stagger(0.07, { startDelay: 0.38 }) });
    }
    animate(all(".results-body .card"), { transform: ["translateY(14px)", "translateY(0px)"], opacity: [0, 1] }, { duration: 0.32, ease: OUT, delay: stagger(0.07, { startDelay: 0.1 }) });
    animate(all(".sheet-list .bar i"), { transform: ["scaleX(0)", "scaleX(1)"] }, { duration: 0.36, ease: OUT, delay: stagger(0.07, { startDelay: 0.34 }) });
  } catch {
    /* animation is decoration: the results are already on screen */
  }
}
