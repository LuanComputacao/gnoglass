/* exported LIQUID_MS, liquidFrame */

// Liquid Glass selection hop, shared by the palette (extension.js) and the
// preferences live preview (prefs.js).

var LIQUID_MS = 460;

// Damped spring 0→1 with ~13% overshoot: the jelly settle of Liquid Glass.
function _spring(p) {
    p = Math.min(Math.max(p, 0), 1);
    return 1 - Math.exp(-6 * p) * Math.cos(2.6 * Math.PI * p);
}

// Pill geometry at progress t ∈ [0, 1] when moving from `from` to `to`
// ({top, height}). The leading edge springs to the target while the trailing
// edge follows late, so the pill stretches (and thins) toward the target, then
// overshoots and wobbles (squashed and wider) as it settles.
function liquidFrame(t, from, to) {
    const down = to.top >= from.top;
    const lead = _spring(t / 0.65);
    const trail = _spring((t - 0.12) / 0.88);
    const fromBottom = from.top + from.height;
    const toBottom = to.top + to.height;
    const top = from.top + (to.top - from.top) * (down ? trail : lead);
    const bottom = fromBottom + (toBottom - fromBottom) * (down ? lead : trail);
    const height = Math.max(bottom - top, to.height * 0.6);
    const widthScale = Math.min(1.04, Math.max(0.88, 1 - 0.1 * (height / to.height - 1)));
    return {top, height, widthScale, lead};
}
