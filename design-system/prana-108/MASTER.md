# PRANA-108 Design System — Master Specification (`MASTER.md`)

> Single source of truth synthesizing ELAYA two-layer Figma variable discipline, `taste-design` anti-slop rules, `ui-ux-pro-max` ergonomics, and GSAP / 3D spatial motion physics for NH-16 Golden-Hour Emergency Care.

---

## 1. Visual Theme & Atmosphere

PRANA-108 serves two high-stakes human contexts simultaneously:
1. **Bystander Field Aid (`/responder`)**: Daylight-legible, zero-panic calm under physical stress.
2. **108 Dispatch & Trauma ER (`/dispatch`, `/hospital`, `/eval`)**: Low-glare, sustained-focus command ergonomics free of harsh `#000000` OLED contrast fatigue or generic neon-dark SaaS glows.

All surfaces use **mid-tone layered pastel surfaces** (warm mineral topography for field/daylight views; twilight dusk indigo-plum glass for 24/7 command ops) paired with tactile 3D depth, hairline separators, and restrained semantic accents (< 80% saturation).

### Unified Kinetic Cartography Architecture (All 5 Routes)
All 5 routes (`/`, `/responder`, `/dispatch`, `/hospital`, `/eval`) are unified under the **Kinetic Cartography** design system:
- **Canvas Ground:** Warm sage-sand topographic mesh (`#C9D1CE` -> `#B9C5C2` -> `#D2CEC6`) with animated NH-16 contour backdrop (`CartographyBackdrop`) and fixed mineral grain (`0.035`).
- **Elevated Parchment Surfaces:** Smoked frosted parchment (`rgba(242, 240, 234, 0.88)` / `#F2F0EA`), stone-recessed tracks (`#D5DDD9`), crisp `1px` structural hairlines (`rgba(27, 35, 33, 0.12)`).
- **Typography:** `Outfit` (Display & UI) + `JetBrains Mono` (`tabular-nums` for G-forces, ETAs, coordinates, matrix counts).
- **Semantic Palette:** Pine Ink (`#1B2321`), Secondary Slate (`#4A5854`), Terracotta Coral (`#C96452` = Critical/Crash/False Positive), Deep Sage (`#447A68` = Trauma-Ready/Cleared/Diagonal Hit), Warm Ochre (`#B8843E` = Referral Risk/Warning), Storm Teal (`#3B6E82` = Active 108 Unit).
- **3D Pure CSS & GSAP Specs:** MapLibre GL JS with WebGL2 pre-check + 2D SVG NH-16 corridor fallback (`CorridorFallbackMap`); `/eval` features a large **Pop-Out 3D Extruded Column Stage** and a **Physical Z-Depth Confusion Grid** built purely with CSS `preserve-3d` (zero WebGL2).

---

## 2. Two-Layer Color Architecture

### Layer 1: `Core Colors` (Raw Palettes)

#### Palette Set 1 — Kinetic Cartography (Topographic Mineral)
- `Mineral/300`: `#C9D1CE` (Sage-Sand Topographic Ground)
- `Mineral/350`: `#B9C5C2` (Mid Contour)
- `Mineral/200`: `#D2CEC6` (Warm Sand Drift)
- `Parchment/100`: `rgba(242, 240, 234, 0.74)` (Smoked Frosted Parchment)
- `Terracotta/500`: `#C96452` (Crash / Alert)
- `Sage/600`: `#447A68` (Trauma Ready / Cleared)
- `Ochre/500`: `#B8843E` (Referral Risk / Warning)
- `Teal/600`: `#3B6E82` (Active 108 Unit)
- `PineInk/900`: `#1B2321` (Primary Ink)

#### Palette Set 2 — Swiss Trauma Editorial (Sandstone & Clay)
- `Sandstone/250`: `#DDD3C8` -> `#D1C4B7` (Warm Paper Ground)
- `Clay/300`: `#D6B4AA` (Dusty Blush Clay)
- `Eucalyptus/300`: `#9BB5A6` (Muted Eucalyptus)
- `Sienna/600`: `#B8533E` (Burnt Sienna Alert)
- `ForestSage/700`: `#3F7059` (Forest Sage Ready)
- `Espresso/900`: `#241E1A` (Primary Ink)

#### Palette Set 3 — Twilight Pastel Telemetry (Mid-Tone Dusk Glass)
- `DuskIndigo/700`: `#3A3F58` -> `#484D6B` -> `#364454` (Mid-Tone Dusk Canvas — never pure black)
- `LavenderGlass/600`: `rgba(74, 81, 110, 0.56)` (Frosted Lavender-Slate)
- `DustyRose/400`: `#E08E93` (Crash Alert)
- `Apricot/400`: `#E4B082` (Referral Warning)
- `Mint/400`: `#8AD1B3` (Trauma Ready)
- `Periwinkle/400`: `#A6B8F0` (Active 108 Unit)
- `Chalk/100`: `#F2EFF7` (Primary Ink)

### Layer 2: `Color System` (Semantic Alias Mapping)

| Semantic Token | Cartography (V1) | Editorial (V2) | Twilight (V3) | Role |
|---|---|---|---|---|
| `Surface/Canvas` | `Mineral/300` | `Sandstone/250` | `DuskIndigo/700` | Page background mesh |
| `Surface/Elevated` | `Parchment/100` | `Clay/300` | `LavenderGlass/600` | Interactive panels / layers |
| `Text/Primary` | `PineInk/900` | `Espresso/900` | `Chalk/100` | Headings & primary copy (>= 4.5:1) |
| `Border/Hairline` | `PineInk/900 @ 12%` | `Espresso/900 @ 16%` | `Chalk/100 @ 14%` | Crisp structural dividers |
| `Status/Critical` | `Terracotta/500` | `Sienna/600` | `DustyRose/400` | Crash / Urgent ER alert |
| `Status/Warning` | `Ochre/500` | `Clay/300` | `Apricot/400` | Referral trap / Pothole flag |
| `Status/Ready` | `Sage/600` | `ForestSage/700` | `Mint/400` | CT/Blood/OT confirmed |
| `Status/Unit108` | `Teal/600` | `ForestSage/700` | `Periwinkle/400` | Active 108 ambulance |

---

## 3. Spacing, Radius & Typography Scales

### Spacing Scale (`spacing/*`)
Strict Tailwind steps: `0, 2, 4, 8, 12, 16, 24, 32, 40, 48, 64, 80, 96` px. No arbitrary intermediate steps.

### Nested Radius Rule
Whenever an inner surface sits inside a parent container with padding `< 32px`:
$$\text{radius}_{\text{inner}} = \max(2,\ \text{radius}_{\text{outer}} - \text{padding})$$
Example: `24px` outer bezel with `6px` tray padding yields `18px` inner core radius.

### Typography Scale & Font Pairings
- **Variant 1 (Cartography):** `Outfit` (Display/UI) + `JetBrains Mono` (`tabular-nums`)
- **Variant 2 (Swiss Editorial):** `Fraunces` (Editorial Display) + `Plus Jakarta Sans` (UI) + `JetBrains Mono`
- **Variant 3 (Twilight Telemetry):** `Syne` (Command Display) + `Figtree` (Body/UI) + `JetBrains Mono`
- **Banned Fonts:** `Inter`, `Roboto`, `Arial`, `Helvetica`, `Times New Roman`, `Georgia`.
- **Scale Steps:** `12, 14, 16, 18, 20, 24, 30, 36, 48, 60, 72` px. All telemetry numbers (G-force, ETA, GPS, byte counts) MUST set `font-variant-numeric: tabular-nums`.

---

## 4. Component States (5 Mandatory States)

Every interactive control (buttons, layer toggles, incident rows, hospital nodes) implements:
1. **Default** — calm semantic surface, crisp 1px hairline or machined bezel.
2. **Hover** — directional lift / 3D GSAP `quickTo` tilt or tactile sheen (`transform` + `opacity` only).
3. **Pressed / Active** — tactile mechanical depression (`scale(0.97)` or `translateY(1px)`).
4. **Focus-Visible** — high-contrast 2px ring (`>= 3:1` against adjacent surface), never suppressed.
5. **Disabled** — `opacity: 0.45`, `cursor: not-allowed`, motion suppressed.

Data surfaces additionally define **Loading** (dimension-matched skeleton), **Empty** (actionable corridor guidance), and **Error** (inline recovery action).

---

## 5. GSAP & 3D Spatial Motion Specification

- **Curves:** Custom easing `cubic-bezier(0.32, 0.72, 0, 1)` or GSAP `power3.out` (`0.45s`–`0.75s`). Never `linear` or generic `ease-in-out` for UI choreography.
- **GPU Compositor Rule:** Animate ONLY `transform` (`translate3d`, `rotateX`, `rotateY`, `scale`) and `opacity`. Never animate `top`, `left`, `width`, or `height`.
- **Pointer 3D Physics:** Use `gsap.quickTo(el, "rotateX", { duration: 0.45, ease: "power3.out" })` inside `perspective(1200px)` containers.
- **Reduced Motion (`prefers-reduced-motion: reduce`):** Immediately snap transforms to neutral `0deg` / `0px` and disable continuous pulse/orbital motion.

---

## 6. Explicit Anti-Patterns (Strictly Banned)

1. **No AI Bento Clones:** Never ship 3 themes that share the exact same rounded-box bento grid. Each option must own a distinct spatial architecture.
2. **No Eyebrow Pill Spam:** Never prefix every card with `01 · TOKENS` or `OPTION X · DESIGN DIRECTION` pills.
3. **No Giant Empty Swatch/Type Specimen Boxes:** Apply palettes and fonts directly to authentic PRANA-108 workflows; keep token inspection compact.
4. **No Emojis as Icons:** Use crisp 1.5px stroke Phosphor / bespoke SVG technical glyphs only.
5. **No Pure `#000000` or Stark `#FFFFFF`:** All grounds and surfaces remain rich mid-tone pastels or warm minerals.
6. **No Neon Purple/Cyan SaaS Glows:** Keep accent saturation under 80%.
