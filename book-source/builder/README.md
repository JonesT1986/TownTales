# Automatic town book builder (Dec 12, 2026)

Turns any town's TownTales page into a print-ready book, with no AI cost:
timeline entries become chapters by era (each with its source), then Sports, a family register (when a
family tree is chosen), the Roll of Remembrance, the town at a glance, Sources, About TownTales / About this
edition, and two Family Notes pages. Towns with a hand-written book (`book-source/<slug>/build.py`, e.g.
Wapella) keep their own text; the builder only adds the preview pages.

## Run it
- **On GitHub:** Actions → *Build town book* → Run workflow → town address (e.g. `delisle-sk`), optional
  family tree address. Results go to the private Supabase bucket `books` at `<slug>/r<revision>[-<family>]/`.
  Needs repository secrets `SUPABASE_URL` and `SUPABASE_SERVICE_KEY`.
- **Locally:** `pip install weasyprint pypdf pillow`, poppler (`pdftoppm`), Anton + Crimson Text fonts, then
  `python3 build_town.py delisle-sk` (with the two env vars) or `--data saved.json`.

## What comes out
- `book-paperback.pdf` (8.5×11) and `book-hardcover.pdf` (8.25×11), even page count.
- `preview/cover.jpg` and `preview/pNNN.jpg`: 80 DPI pages. Sample pages (title, contents, first chapter,
  first page of later chapters, the family section) carry a baked-in "TOWNTALES PREVIEW" watermark; every other
  page is blurred so it can't be read. The viewer adds the buyer's email and the date on top.
- `manifest.json`: pages, words, goal (64 pages) met or not, chapter start pages, which pages are samples,
  whether the town has a Main Street photo for the cover.

## Rules it follows (book-source/BOOK-RULES.md)
Source under every entry; memories labelled "Remembered by residents"; living people in a family tree shown by
first name only unless the buyer confirmed permission (`--allow-living`); Main Street photo on the cover when
the town has one (`town_goals.main_street_url`), otherwise a placeholder.

## Known limits
- Text comes straight from the timeline, so a book is only as long as the town's page. Delisle (one of the
  fullest Saskatchewan towns) makes 32 pages; the goal is 64.
- Photos are printed from their web address as-is (no 300 DPI check yet).
