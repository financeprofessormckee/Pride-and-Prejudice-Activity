# Accessibility Conformance Report

**Product:** Principal & Prejudice: The Austen Annuity App (interactive teaching webtool)
**Version / location:** this repository (`index.html`, `styles.css`, `app.js`, `assets/`)
**Report date:** 2026-12-08 (Spring 2027 release; first audit 2026-07-09)
**Evaluator:** Eric McKee, Paul and Virginia Engler College of Business, West Texas A&M University
**Standards evaluated:**
- **WCAG 2.2 Level AA** (primary — per IT directive to audit against 2.2, not only 2.1)
- **WCAG 2.1 Level AA** (backward-compatibility, incl. **4.1.1 Parsing**, as required by the publishing journal)

**Evaluation methods:**
- Manual source-code review of all HTML/CSS/JS against the W3C WCAG 2.1 and WCAG 2.2 Recommendations.
- Keyboard-only walkthrough (tab order, focus visibility, slider operation via arrow keys).
- Programmatic contrast-ratio calculation (WCAG relative-luminance formula) for every text/background and non-text/background pair, in both the light and the dark theme.
- Reflow check at 375 CSS px and the two-column layout at 1280 CSS px.
- Screen-reader semantics review of the rendered accessibility tree (landmarks, roles, names, live regions, `aria-valuetext`, canvas text alternative).

**Conformance result:** The webtool **conforms to WCAG 2.2 Level AA** and, for the journal's requirement, **conforms to WCAG 2.1 Level AA** (including 4.1.1 Parsing).

Status values: **Supports** = meets the criterion · **Partially Supports** = meets with minor exceptions · **Does Not Support** = fails · **Not Applicable** = no relevant content.

---

## Table 1 — WCAG 2.1 Level A & AA criteria relevant to this tool

| SC | Name | Level | Status | Notes |
|----|------|-------|--------|-------|
| 1.1.1 | Non-text Content | A | Supports | University seal has descriptive `alt`; the Hugh Thomson illustration has `alt` describing the scene (the Bennets back to back, he reading, she looking away) and a visible credit caption; the Chart.js `<canvas>` carries `role="img"` and a data-driven `aria-label` updated on every render (`app.js`), which also describes any saved Scenario A/B lines; the comparison table gives the same figures as text; decorative `◆` ornament dividers are marked `aria-hidden="true"`. |
| 1.3.1 | Info and Relationships | A | Supports | Semantic landmarks (`header[role=banner]`, `main`, `footer`→contentinfo); logical `h1→h2→h3` heading order; every control has a `<label for>`; each control's one-line hint is tied to it with `aria-describedby`; the comparison is a `<table>` with `<caption>` and `scope` headers; currency choices grouped in `<fieldset>`/`<legend>`; sliders link display text via `aria-describedby`. |
| 1.3.5 | Identify Input Purpose | AA | Not Applicable | No fields collect personal user information (autocomplete-relevant data). |
| 1.4.1 | Use of Color | A | Supports | Challenge-tier feedback distinguished by a left border and text label ("Exceptional/Good/Modest/Insufficient"), not color alone. Chart lines differ by dash pattern (solid, long dash, short dash) as well as color, with a legend; the theme toggle shows its state with a check mark and `aria-pressed`. |
| 1.4.3 | Contrast (Minimum) | AA | Supports | All text pairs computed ≥ 4.5:1 in both themes. Lowest measured (light): `#7a6040` on `#f5efe0` = **5.12:1** (epigraph source, footer); lowest (dark): `#b8a67f` on `#252019` = **6.77:1**; button text `#f5efe0` on `#2d5a3d` = **6.93:1**; body text = 13.35:1. See Appendix A. |
| 1.4.4 | Resize Text | AA | Supports | Fully fluid layout; `rem`/`%` sizing; `input[type=range]` is `max-width:100%`. No loss of content when zoomed to 200%. |
| 1.4.10 | Reflow | AA | Supports | Single column below 1000 CSS px, two columns above; no horizontal page scroll at 375 CSS px (measured `scrollWidth` = viewport). The nine-column comparison table scrolls inside its own keyboard-focusable region, which the data-table exception to 1.4.10 allows. |
| 1.4.11 | Non-text Contrast | AA | Supports | `<select>`, number box and secondary-button boundary `#7a6a45` on card = **5.07:1** (dark `#a8966d` = **5.58:1**); chart lines ≥ 6.95:1 on the card in both themes; focus ring `#2d5a3d` and slider `accent-color` exceed 3:1 against adjacent colors. |
| 2.1.1 | Keyboard | A | Supports | All controls are native (`input[type=range]`, `input[type=number]`, `select`, `radio`, `button`, `details/summary`) and fully keyboard-operable; no custom key traps. |
| 2.1.2 | No Keyboard Trap | A | Supports | Standard tab order; nothing captures focus. |
| 2.4.1 | Bypass Blocks | A | Supports | ARIA landmarks present **and** a "Skip to main content" link (first focusable element, revealed on focus) targets `#main`. |
| 2.4.3 | Focus Order | A | Supports | DOM order is meaningful: skip link → theme toggle → case assumptions → controls → reset → compare buttons → table region → copy. Results and chart hold no focusable elements. |
| 2.4.6 | Headings and Labels | AA | Supports | Descriptive headings and control labels throughout. |
| 2.4.7 | Focus Visible | AA | Supports | `:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px }` on all interactive elements: `#2d5a3d` (light, 6.93:1 on page) and `#8cc49c` (dark, 8.91:1). |
| 3.1.1 | Language of Page | A | Supports | `<html lang="en">`. |
| 3.2.1 / 3.2.2 | On Focus / On Input | A | Supports | No context changes on focus or input; changing a control only updates results in place. |
| 3.3.1 / 3.3.2 | Error Identification / Labels or Instructions | A | Supports | Number boxes show the allowed range in visible text. An out-of-range entry sets `aria-invalid="true"` and shows a text error, referenced by `aria-describedby`, that states the range ("Enter a whole amount between $17,500 and $35,000."). While that error shows, the contribution box's range hint is hidden so the range is shown and announced once. On leaving the box the value is clamped and the message says which value is used. |
| 4.1.1 | Parsing | A | Supports | Valid HTML5, unique `id`s, well-formed nesting. Per the W3C 2.1 erratum this SC "should be considered as always satisfied for any content using HTML or XML." Retained here because the publishing journal cites WCAG 2.1. |
| 4.1.2 | Name, Role, Value | A | Supports | Native controls expose name/role/value; number boxes are named "Annual contribution, exact amount" and "Years saving, exact number" (contain the visible label, 2.5.3); the dark-mode button is a toggle with `aria-pressed`; sliders additionally set `aria-valuetext` to human-readable amounts (e.g. "$17,500 per year (10.0% of income)"). |
| 4.1.3 | Status Messages | AA | Supports | The results figures sit in an `aria-live="polite" aria-atomic="true"` region, announcing fund balance, contributed and interest amounts, per-dependent income, tier and the shortfall line without moving focus. Saving, clearing, resetting and the currency-change notice go to a `role="status"` element. |

---

## Table 2 — New in WCAG 2.2 (delta over 2.1)

| SC | Name | Level | Status | Notes |
|----|------|-------|--------|-------|
| 2.4.11 | Focus Not Obscured (Minimum) | AA | Supports | On wide screens the results column is `position: sticky`, but it occupies its own grid column and never overlaps the controls; no fixed headers or overlays. A focused element is never hidden by author content. |
| 2.4.12 | Focus Not Obscured (Enhanced) | AAA | Supports | (Beyond AA target) — same basis as 2.4.11. |
| 2.4.13 | Focus Appearance | AAA | Supports | (Beyond AA target) — 3px solid ring with 2px offset around the whole control. |
| 2.5.7 | Dragging Movements | AA | Supports | The only draggable controls are range sliders. Each has a paired number box for typing the value, and the sliders also work with arrow keys and click-on-track. |
| 2.5.8 | Target Size (Minimum) | AA | Supports | All author buttons have `min-height: 40px` (Copy, Save A/B, Clear, Reset, Dark mode); number boxes ≥ 28px tall; the "Why only 4% or 5%?" summary ≥ 24px tall (all ≥24×24). Native range/select/radio controls fall under the user-agent-control exception and are not resized by author CSS. |
| 3.2.6 | Consistent Help | A | Not Applicable | Single-page tool with no help/contact mechanism to keep consistent across pages. |
| 3.3.7 | Redundant Entry | A | Not Applicable | No multi-step process; no information is entered more than once. |
| 3.3.8 | Accessible Authentication (Minimum) | AA | Not Applicable | No login or authentication of any kind. |
| 3.3.9 | Accessible Authentication (Enhanced) | AAA | Not Applicable | No authentication. |
| 4.1.1 | Parsing | — | *Removed in 2.2* | Removed from WCAG 2.2. Still evaluated above for the journal's 2.1 requirement (Supports). |

---

## Remediation applied in this audit

The tool was already substantially conformant. The 2.2 re-audit added:

1. **Skip link (2.4.1).** Added a "Skip to main content" anchor as the first focusable element (`index.html`), with `id="main"` on `<main>` and a focus-revealed style in `styles.css`.
2. **Decorative ornaments (1.1.1).** Added `aria-hidden="true"` to the two `◆` glyph dividers so screen readers no longer announce them as content.
3. **Target size (2.5.8).** Verified the Copy button at 154×36 CSS px; confirmed native controls rely on the user-agent-control exception. No change required.
4. **Contrast (1.4.3 / 1.4.11).** Computed all pairs; every one meets AA. No color changes required.

No changes were made to the tool's financial calculations, layout, or institutional branding.

---

## Spring 2027 update (2026-12-08)

Changes from student feedback, each checked against the criteria above:

1. **Scenario A/B comparison.** Saved scenarios appear as dashed chart lines, in a captioned table and in the copied summary.
2. **Number boxes** beside the contribution and years sliders, with range text and error messages.
3. **Clearer instructions.** A "Your scenario" section with numbered steps, a hint under each control and a "Why only 4% or 5%?" disclosure.
4. **Results breakdown and shortfall line** (contributed, from interest, what it would take to reach the target), inside the existing live region.
5. **Reset button** and a **dark theme** (follows the device setting; a toggle button stores the choice in `localStorage`). Every color pair was measured in both themes; see Appendix B.
6. **Two-column layout** at 1000 CSS px and wider.
7. **Header illustration** (public repository issue #4): Hugh Thomson's "Mr. and Mrs. Bennet" (1894, public domain) with descriptive `alt` and a credit caption (`#7a6040` on `#f5efe0`, 5.12:1; dark 7.47:1).
8. Chart.js pinned to version 4.5.0; chart animation turned off so the chart redraws as the slider moves.

The financial model (`futureValueAnnual`, `balanceSeriesByYear`, `getChallengeTier`) is unchanged; the 50 assertions of the proposed model tests (public repository PR #7) pass against this version.

## ADA statement

The U.S. Department of Justice's April 2024 final rule under **ADA Title II** adopts **WCAG 2.1 Level AA** as the technical standard for web content of state and local government entities. This webtool meets WCAG 2.1 Level AA and the current **WCAG 2.2 Level AA** superset, and therefore satisfies that technical standard. This report may be retained as the accessibility compliance record for the tool.

## Appendix A — Light theme contrast ratios (AA threshold 4.5:1 text, 3:1 non-text)

| Element | Foreground | Background | Ratio | Result |
|---------|-----------|-----------|-------|--------|
| Body text | `#2c2416` | `#f5efe0` | 13.35 | Pass |
| Intro paragraph | `#3a2e1c` | `#f5efe0` | 11.53 | Pass |
| `.small` note (on card) | `#5a4a30` | `#fdfaf4` | 8.20 | Pass |
| Epigraph | `#5a4a30` | `#f5efe0` | 7.45 | Pass |
| Copy button text | `#f5efe0` | `#2d5a3d` | 6.93 | Pass |
| `.input-sub` | `#7a6040` | `#fdfaf4` | 5.64 | Pass |
| Epigraph source | `#7a6040` | `#f5efe0` | 5.12 | Pass |
| Footer (11px) | `#7a6040` | `#f5efe0` | 5.12 | Pass |
| Error text | `#8b2020` | `#fdfaf4` | 8.67 | Pass |
| Secondary button text | `#2d5a3d` | `#fdfaf4` | 7.63 | Pass |
| Chart lines: current / A / B (non-text) | `#2d5a3d` / `#8b2020` / `#1f4e8c` | `#fdfaf4` | 7.63 / 8.67 / 7.98 | Pass (≥3:1) |
| Challenge-insufficient text | `#5a0e0e` | `#f5e8e8` | 11.70 | Pass |
| Challenge-exceptional text | `#1e3d28` | `#eaf2ea` | 10.49 | Pass |
| Challenge-good text | `#3a4418` | `#f2f0e0` | 9.07 | Pass |
| Challenge-modest text | `#5a3e00` | `#f9f0dc` | 8.72 | Pass |
| Select border (non-text) | `#7a6a45` | `#fdfaf4` | 5.07 | Pass (≥3:1) |

## Appendix B — Dark theme contrast ratios (measured 2026-12-08)

| Element | Foreground | Background | Ratio | Result |
|---------|-----------|-----------|-------|--------|
| Body text | `#ece2cc` | `#1b1711` | 13.86 | Pass |
| Text on card | `#ece2cc` | `#252019` | 12.56 | Pass |
| Hints, `.small` | `#cbbb98` | `#252019` | 8.54 | Pass |
| `.input-sub`, footer | `#b8a67f` | `#252019` | 6.77 | Pass |
| Secondary button text, links | `#8cc49c` | `#252019` | 8.07 | Pass |
| Primary button text | `#10200f` | `#8cc49c` | 8.49 | Pass |
| Error text | `#f0a0a0` | `#252019` | 7.88 | Pass |
| Challenge-exceptional text | `#d2eadb` | `#1d3124` | 10.90 | Pass |
| Challenge-good text | `#e4e8c2` | `#2b2e17` | 11.04 | Pass |
| Challenge-modest text | `#f2dcaa` | `#36290c` | 10.54 | Pass |
| Challenge-insufficient text | `#f4cfcf` | `#3a1a1a` | 10.93 | Pass |
| Control boundary (non-text) | `#a8966d` | `#252019` | 5.58 | Pass (≥3:1) |
| Focus ring (non-text) | `#8cc49c` | `#1b1711` | 8.91 | Pass (≥3:1) |
| Chart lines: current / A / B | `#8cc49c` / `#f08f8f` / `#8fb4ec` | `#252019` | 8.07 / 6.95 / 7.63 | Pass (≥3:1) |
