# onTime

A small web app for everything to do with time. Two tools so far:

- **World time**: add cities or any IANA time zone, see a 24-hour timeline per zone colour-coded by working hours / awake / night, with the overlap where everyone is free outlined and listed as "best times to talk". Click the timeline or pick a time to see it in every zone. Working and "still OK" hours are configurable, and the first zone is your "home" zone (changeable). DST is handled by the browser's `Intl` data.
- **Workday planner**: plan around when you start *or* when you want to finish. Set working hours, lunch length and when it falls, number and length of short breaks, and whether lunch/breaks are paid. Shows start/finish, a schedule, and a live "right now" marker.

Settings are saved in `localStorage`. There's a 12/24-hour toggle in the header.

**Live:** https://mrpie95.github.io/onTime/ (every push to `main` is tested, built and deployed by `.github/workflows/deploy.yml`).

## Develop

```bash
npm install
npm run dev     # http://localhost:5173
npm test        # unit tests for the time-zone and workday logic
npm run build   # type-check + production build into dist/
```

Stack: Vite, React, TypeScript, Vitest. No backend.

## Layout

- `src/lib/tz.ts`: zone math, slot/overlap computation
- `src/lib/workday.ts`: workday schedule planner
- `src/tabs/`: the two tabs
