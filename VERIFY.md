# Checking the source

gridstart and gridnext are not on npm. You build them from this repository, so that what you run is what you have read. This page is
for whoever checks them, a person or an agent: what to run, what it shows, and what is left to read.

## Build

You need Git, Node 24, [Bun](https://bun.sh) 1.3.11 and TypeScript 5.9.3 (`tsc` on the PATH). There is **no `npm install`**: nothing is
downloaded, and the build uses no package.

```
git clone https://github.com/wmira/gridstart
cd gridstart
git checkout <the commit you checked>
npm run build
```

It makes `dist/gridstart` and `dist/gridnext`, with readable files and smaller ones in `min/`, and `dist/SHA256SUMS`. It prints the checksum
of that list. The same commit with the same versions of the tools gives the same files, byte for byte, so two people can compare that one
line. With other versions the build warns, and the files may differ. Windows and Linux
give the same ones too: every push builds on both, and [the runs](https://github.com/wmira/gridstart/actions) print the line.

To check later that nobody changed the files: `cd dist && sha256sum -c SHA256SUMS`.

## What the code can reach

`npm run test:source` reads the code that ships, `src` and `gridnext/src`, and fails if any of this changes. It needs only Node.

| | gridstart | gridnext |
|---|---|---|
| Dependencies | none | none |
| Running text as code | no | no |
| Network | only style sheets, and only if you set `loadThemeGoogleFonts` or `cssImports` | only its own worker script |
| Storage and cookies | no | no |
| Text as HTML | only what your own code returns, see below | no |
| Clipboard | when the user copies, cuts or pastes, or your page calls for it | the same |
| Files | downloads that the user or your page asks for | the same |

It looks for words in the source, so it is no proof against code that hides what it does. This is closer to one: `npm run test:package` installs
both in an empty project and runs them in Chrome on pages with this policy, and fails if the browser reports a single violation.

```
gridstart  default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self' 'nonce-…'; img-src data:
gridnext   default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self'; img-src 'none'
```

`connect-src` is not there, so no connection of any kind is allowed. Use the same policy on your page, and the browser holds the
grid to it, whatever a check of the source may have missed.

## What to read

- **Text as HTML, in gridstart.** A `cellRenderer` that returns a string has it put in as HTML, as in AG Grid. So do renderers in set filters
  and rich lists, details of rows, their `template`, and `icon` of a menu item. If such a string has data in it that others can change, escape it or
  return an element. Values without a renderer are always put in as text. `npm run test:source` prints each place.
- **The theme.** The default values in `src/theme.ts` are AG Grid Community's, under the MIT licence: [THIRD-PARTY.md](THIRD-PARTY.md). No code of AG Grid
  Enterprise is used, and none was read.
- **The rest of the repository** does not ship. `npm install` is only for the tests and the demo, and brings one package,
  `ag-grid-community`, to compare with. The demo page connects to Binance for live prices, and the grids do not.

## Tests

The [README](README.md#working-on-it) says how to run them. They run [on GitHub](https://github.com/wmira/gridstart/actions) on every push, in Chrome, and without the
comparison with AG Grid also in Firefox. [FREEZE.md](FREEZE.md) lists what each grid has, what it does not, and its known limits.
