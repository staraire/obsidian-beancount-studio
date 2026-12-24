# Reports & annual posters

Run **Export report or annual poster**. The modal has two tabs.

## Financial report (A4 document)

- Self-contained HTML with inline SVG charts and automated insights
- **Privacy masking** hides amounts but keeps proportions
- **PDF** export on desktop (Electron `printToPDF`, with headless Edge / Chrome fallback)
- Saved to `<LedgerRoot>/reports/`

## Annual spending poster (long image)

Pick a **year**, then choose one of four styles. A **live preview** updates as you switch, then export:

![Editorial Paper annual poster preview](../assets/poster-en.png)

| Style | Look |
| --- | --- |
| **Editorial Paper** | Warm paper, data-journalism story with a 365-day sunburst |
| **Neon Vinyl** | Dark “Wrapped”-style replay with brand footprints and late-night memories |
| **Thermal Receipt** | Monospace retro receipt with torn edges and a barcode |
| **Sunny Bento** | Bright wealth yearbook with savings-rate gauge and income-vs-expense chart |

Each style tells a different story — content is not just a recolored template.

### Export options

- **Export poster HTML** — works everywhere, including Mobile
- **Export HD PNG** — true 2x Retina PNG (**desktop only**)
- **Privacy masking** — hides all amounts

Output goes to `reports/<year>-poster-<style>.png|html`.

## Language

Reports and posters follow the plugin language (Settings → General & Alerts → Language). The English output contains no Chinese text.
