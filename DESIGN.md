# Design: Cerberus "dark stage"

Theme scene: a judge on a laptop, or a 1080p screen recording, watching a product reveal; lit like an Apple product film, the vault is the product shot. Dark is chosen for that stage, not as a crypto default: no neon, no gradients on text.

## Colour (OKLCH, neutrals tinted toward graphite hue 255)
| Token | Value | Role |
|---|---|---|
| --stage | oklch(0.145 0.006 255) | page ground |
| --raised | oklch(0.185 0.007 255) | panels, cards |
| --raised-2 | oklch(0.225 0.008 255) | inset, hover, code |
| --line | oklch(0.32 0.008 255) | hairlines |
| --ink | oklch(0.965 0.004 255) | primary text |
| --ink-2 | oklch(0.78 0.008 255) | secondary text |
| --ink-3 | oklch(0.68 0.008 255) | tertiary / labels (≥4.5:1 on --raised) |
| --lamp | oklch(0.82 0.13 75) | brand accent: the vault's lamps, focus ring, links on hover. ≤10% of any screen |
| --earned | oklch(0.82 0.12 160) | EARNED status (always with the word) |
| --withheld | oklch(0.74 0.14 25) | WITHHELD / opened-on-spike status (always with the word) |
Strategy: Restrained. The vault and lamps carry colour; UI stays graphite.

## Type
Chosen by impeccable's procedure (brand words: guarded, machined, exact; object: the engraved maker's plate on a vault door). Reflex picks rejected: Inter, Geist (Next.js default), Space Grotesk. One committed family, two widths: **Archivo** (variable wdth 62–125, wght 100–900, next/font self-hosted). Headlines and verdict words at font-stretch 116%, body at 100%. **Martian Mono** at 87.5% width only for addresses, transaction ids and rule JSON.
Scale (fluid): display clamp(2.75rem, 6vw, 5.5rem)/1.02, -0.035em; h2 clamp(2rem, 3.6vw, 3.25rem)/1.08, -0.025em; h3 1.375rem/1.3; body 1.0625rem/1.6; small 0.875rem; label 0.8125rem. Sentence case everywhere, no all-caps labels.

## Shape and space
Radii 10 / 16 / 24 (concentric: inner = outer − padding). Buttons are pills. Spacing scale 4 8 12 16 24 32 48 72 112. Content width 72rem; prose ≤ 68ch.

## Components
- Primary button: --ink fill, --stage text, pill, 44px min height. Secondary: 1px --line border, --ink text. Hover lifts 1px; press scales 0.98.
- Panel: --raised, 1px --line, radius 16. Never nested inside another panel.
- Verdict: the largest text on its screen, weight 650, coloured by status AND worded.
- Labels (replay / staged): --ink-3, 0.8125rem, always in the same panel as the verdict.
- Hour strip: earned hours --earned, below --raised-2 lighter, untraded hatched.

## Motion
Ease out-quint cubic-bezier(0.22,1,0.36,1), 0.3–0.6 s for UI. The landing's 3D vault is scroll-driven inside its own sections; under prefers-reduced-motion it renders one still frame and nothing moves.
