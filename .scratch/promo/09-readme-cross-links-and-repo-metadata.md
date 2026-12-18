# docs: README version line, "Try it" link, "More from nightlightmare", homepage and topics

Design log Q4, Q37–Q39. Research `promotion.md` §0, §5.

## What to build

- README: replace line 19 ("v0.3 ships `frontstash/storage`, `frontstash/csv` and
  `frontstash/download`.") with a version-free line linking the demo:
  "**Try it:** [live demos](https://nightlightmare.github.io/frontstash/): a naive CSV next to a
  frontstash CSV in Excel, XLSX export, CSV import from Excel and 1C, and storage that survives
  private mode."
- README: `## More from nightlightmare` after `## Size`, before `## License`:
  ```md
  ## More from nightlightmare

  - [llmmend](https://github.com/nightlightmare/llmmend): repair JSON and parse streams from any LLM provider (TypeScript and Python)
  - [promisepilot](https://github.com/nightlightmare/promisepilot): retry, limiter, debounce, circuit breaker and fetch, AbortSignal-first, zero dependencies
  - [russkit](https://github.com/nightlightmare/russkit): Russian requisites, amounts in words, plurals, phones and name declension (TypeScript and Python)
  ```
  (English only: the README has no translations.)
- `package.json` `homepage`: `https://nightlightmare.github.io/frontstash/`.
- `docs/spec.md` §2 GitHub About: "🗄️ Store it, export it, download it: typed browser storage
  with TTL & migrations, CSV and XLSX that open correctly in Excel, one-line downloads."
- If 07 has merged: regenerate `llms.txt`/`llms-full.txt` (the cross-link section is stripped
  from `llms-full.txt`, the version line change is not).

## Acceptance criteria

- [ ] README renders on GitHub; all links absolute (npm does not resolve relative links).
- [ ] `pnpm format:check` and (if present) `pnpm check:docs` pass.
- [ ] No changeset: README and `package.json` `homepage` ship in the package and ride along with
      the next release; no version bump of their own.
- [ ] Needs: maintainer — after the site's first successful deploy (slice 01):
      `gh repo edit nightlightmare/frontstash --homepage https://nightlightmare.github.io/frontstash/ --description "Store it, export it, download it: typed browser storage with TTL & migrations, CSV and XLSX that open correctly in Excel, one-line downloads."`
- [ ] Needs: maintainer — topics (20, GitHub's maximum):
      `gh repo edit nightlightmare/frontstash --add-topic localstorage,sessionstorage,indexeddb,storage,ttl,typescript,csv,csv-export,csv-parser,csv-injection,excel,xlsx,export,download,file-download,bom,clipboard,zip,ssr,zero-dependency`

Dependencies: none (the "Try it" link and homepage go live with the first deploy, which happens at
the next release merge, the same release that publishes this README).
