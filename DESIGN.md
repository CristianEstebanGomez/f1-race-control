# F1 Race Control — Design System (`DESIGN.md`)

> Mode: **Operate** (Daylight Pit-Wall Engineering Sheet & Live Timing Console)
> Visual Identity intentionally contrasted against dark-mode financial/spatial/SRE tools in the portfolio (`CryptoPulse`, `DataAtlas`, `OpsRadar`).

## 1. Visual World & Palette

**Physical Scene:** Engineer on a sunlit motorsport pit-wall reading timing sheets, Pirelli tyre allocation boards, and distance-aligned telemetry traces under daylight ambient glare.

| Token | Value | Role |
| :--- | :--- | :--- |
| `--bg-canvas` | `#F4F3EF` | Warm magnesium racing paper page ground |
| `--bg-surface` | `#FFFFFF` | Primary timing towers, telemetry plots, strategy tables |
| `--bg-well` | `#EAE8E1` | Control strips, recessed selector wells, table headers |
| `--border-hairline` | `#D5D2C8` | 1px Swiss architectural dividers |
| `--border-strong` | `#A8A498` | Active focus & interactive control edges |
| `--text-primary` | `#111214` | Carbon ink primary text & headings |
| `--text-muted` | `#52524E` | Secondary metadata & units (>= 7:1 contrast on white) |
| `--accent-racing` | `#DC0000` | Pitwall vermilion (Driver A trace, live/pitwall CTAs) |
| `--accent-telemetry` | `#0F4C81` | Blueprint cobalt (Driver B trace comparison) |
| `--signal-purple` | `#7E22CE` | Session overall fastest sector / lap |
| `--signal-green` | `#15803D` | Personal best sector / Track Green status |
| `--signal-amber` | `#B45309` | Yellow flag / VSC / Safety Car signal |
| `--signal-red` | `#DC2626` | Red flag / heavy braking / critical penalty |

## 2. Typography

- **Display / Timing Headers:** `Barlow Condensed` (weights `600`, `700`; tracking `-0.015em`). Never uppercase micro-kickers above headings.
- **UI Body & Controls:** `Barlow` (`400`, `500`, `600`; `14px` base).
- **Tabular Measurements (`tabular-nums`):** `JetBrains Mono` reserved strictly for quantitative data: lap times (`1:31.408`), gaps (`+0.382s`), speeds (`328 km/h`), RPM, tyre age (`L19`).

## 3. Structural Rules & Craft Floor

- Asymmetric broadcast split (`38%` Timing Tower / `62%` Interactive Canvas Circuit Map + Gap Chart) instead of uniform card grids.
- Crisp `1px` architectural hairlines and full borders (no decorative gradients, no glassmorphism blur chrome, no left-edge accent stripes, no emoji icons).
- Respect `prefers-reduced-motion: reduce`, custom `::selection` in `#DC0000` with `#FFFFFF`, thin custom scrollbars tuned to `#EAE8E1` / `#A8A498`.
- Signature interaction: Live Canvas Circuit Map (`OpenF1` real `(x, y)` coordinates) with switchable Speed Heatmap / Brake Zone overlay and synchronized lap scrubber (`Play / Pause`, `1x / 5x / 15x`).
