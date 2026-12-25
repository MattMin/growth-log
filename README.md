# Growth Log

English | [中文](README_zh.md)

A web app for recording and tracking baby growth data, supporting height, weight, and head circumference records with visualization on WHO / CDC growth charts.

## Features

- **Baby Management** — Add multiple babies with name, birth date, gender; supports corrected age for premature babies and custom avatars
- **Growth Data Recording** — Record weight (kg), height (cm), head circumference (cm); supports editing and deleting
- **BMI** — View BMI in the overview, growth chart and record history. The app calculates it from height and weight in the same record, including existing records and CSV imports.
- **Growth Charts** — Chart.js-based charts overlaid with WHO / CDC percentile references (P1–P99); P3/P50/P97 labels on the right; X-axis auto-adapts to data range
- **Growth Standards** — WHO (weight 0–10y, length/height 0–18y, head circumference 0–5y) and CDC (weight and length/height 0–18y, head circumference 0–3y)
- **CSV Import/Export** — Bulk import historical data or export backups; format: `Date, Weight (kg), Height (cm), Head Circumference (cm)`
- **Import by ID** — Use a single-use share ID on a new device; supports shared-data mode and independent-copy mode
- **Dark / Light Mode** — Follows system preference or manual toggle
- **Supabase Cloud Sync** — Store data via Supabase for cross-platform sync; falls back to localStorage when not configured
- **Vercel Deployment** — One-click deploy to Vercel

## Measurements and CSV

Use YYYY-MM-DD from birth through the local current day. CSV also accepts YYYY/M/D and M/D/YYYY. Include Date and at least one measurement column. Supply positive numbers without units. Blank cells preserve existing values.

Complementary rows for a date merge. Unchanged records are skipped. Conflicting values or multiple stored records for a date require manual review. A changed preview requires confirmation again. Writes stop on the first failure. Check saved records before reselecting the file to retry.

## Growth references and verification

The [source manifest](scripts/growth-sources.json) pins files and SHA-256 hashes from [WHO Child Growth Standards](https://www.who.int/tools/child-growth-standards/standards), [WHO 2007](https://www.who.int/tools/growth-reference-data-for-5to19-years) and [CDC 2000](https://www.cdc.gov/growthcharts/cdc-data-files.htm). The app retains its 18-year cap.

Charts and lists use elapsed days divided by 30.4375. Calendar and corrected ages appear separately on the profile card. WHO uses daily and monthly LMS values through 60 months, then monthly values. CDC retains half-month knots and switches to child tables at 24 months. Both assume recumbent length before 24 months and standing height thereafter. Records do not store posture. We interpolate LMS parameters between knots and report no percentile outside the reference range.

BMI uses WHO references from birth through age 18 and CDC references from age 2 through age 18. At the two birthday boundaries, BMI uses the calendar birthday. Before age 2, the CDC view shows the child's BMI history without percentile lines in the focused chart. CDC uses the 2022 extended method above P95. BMI and its percentile are calculated when displayed, so there is no database migration. [WHO BMI standards](https://www.who.int/toolkits/child-growth-standards/standards/body-mass-index-for-age-bmi-for-age) · [WHO BMI reference for ages 5–19](https://www.who.int/tools/growth-reference-data-for-5to19-years/indicators/bmi-for-age/) · [CDC extended BMI data and method](https://www.cdc.gov/growthcharts/extended-bmi-data-files.htm)

Run `npm test` offline with Node.js 22.12+. Use Python 3.9+ with openpyxl and run `python3 scripts/generate-growth.py --check` to verify downloads, published percentile columns and the generated JSON. Omit `--check` to regenerate. Add `--cache DIR` to read local files named as in the manifest.

## Tech Stack

- **Framework**: Next.js 16 (App Router, TypeScript)
- **Styling**: Tailwind CSS v4
- **Charts**: Chart.js + react-chartjs-2
- **Data Parsing**: PapaParse
- **Cloud Storage**: Supabase
- **Deployment**: Vercel

## Quick Start

### Install Dependencies

```bash
npm install
```

### Local Development

```bash
npm run dev
```

Visit [http://localhost:3000](http://localhost:3000) to see the app.

### Build

```bash
npm run build
```

## Supabase Setup (Optional)

To enable cloud storage and cross-device sync, create a project on [Supabase](https://supabase.com/) and configure environment variables:

```bash
cp .env.local.example .env.local
```

Set the following variables:

- `NEXT_PUBLIC_SUPABASE_URL` — Project URL
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Anonymous key (anon key)

### Access and migration

Follow the [Supabase setup and migration guide](supabase/README.md). During maintenance, run [01-access.sql](supabase/01-access.sql), enable anonymous sign-ins, then follow the versioning rollout below. Bind each verified legacy owner with [02-bind-owner.sql](supabase/02-bind-owner.sql). A baby UUID can only restore existing access. A share ID allows one import within 24 hours. A recovery ID transfers ownership and must be kept private. Never restore the legacy open policies.

For cloud deployments follow the [versioning rollout](supabase/VERSIONING.md). Run 04 before deploying and 05 afterwards. Script 07 is optional and requires per-group review.

When Supabase is not configured, the app automatically uses browser localStorage.

## Project Structure

```
src/
├── app/                    # Next.js App Router pages
│   ├── dashboard/
│   │   ├── baby/[id]/      # Baby detail (charts / data list)
│   │   └── page.tsx        # Baby management list
│   ├── layout.tsx          # Root layout
│   └── page.tsx            # Landing page
├── components/             # UI components
│   ├── BabyCard.tsx        # Baby info card (swipe to edit/delete)
│   ├── BabyForm.tsx        # Add/edit baby form
│   ├── CsvImport.tsx       # CSV data import
│   ├── GrowthChart.tsx     # Growth chart
│   ├── GrowthRecordForm.tsx # Growth data form
│   ├── GrowthRecordList.tsx # Growth data list
│   ├── Header.tsx          # Header navigation
│   ├── ImportById.tsx      # Import baby by ID
│   └── ThemeToggle.tsx     # Theme toggle button
├── contexts/               # React Context
│   ├── DataContext.tsx     # Data layer (Supabase / localStorage)
│   └── ThemeContext.tsx    # Theme management
└── lib/                    # Utilities
    ├── cloudkit.ts         # CloudKit JS wrapper (deprecated)
    ├── growth-standards.ts # WHO & CDC growth standard data
    ├── local-storage.ts    # localStorage storage
    ├── supabase.ts         # Supabase client
    └── types.ts            # TypeScript type definitions
```

## Deploy to Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/MattMin/growth-log)

Or via CLI:

```bash
npx vercel
```

## License

MIT
