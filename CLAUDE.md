# TypeConverter

Read `docs/TECHNICAL.md` before changing code. It explains the engine, hosting, known issues and past decisions.

## Keep the technical guide current

Every revision or new feature updates `docs/TECHNICAL.md` in the same commit:

- Correct every section the change makes untrue, including the file map, thresholds, known issues and status.
- Add a line to its change log if the change affects how the app works.
- Update "Last checked against the code" only after checking the whole guide.

Describe the code as it is now. Planned work goes under Status or is marked as planned.

## Before merging

- Run `npm test` and `npm run build`. Cloudflare builds pull requests but does not run the tests, and every push to `main` deploys to the live site.
- Keep `src/engine` free of DOM and network code, because the desktop app will reuse it.
