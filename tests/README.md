# Tests

One rule stands above the others: **unless you add or delete cards on purpose, nothing you do creates or loses one.** Most tests check it one way or another.

| Folder         | What runs                                                                     | What is replaced                | Command                    |
| -------------- | ----------------------------------------------------------------------------- | ------------------------------- | -------------------------- |
| `unit/`        | One module, in memory                                                         | Everything around it            | `npm run test:unit`        |
| `integration/` | The data layer of the page → HTTP → server → SQLite, in a temporary folder    | Other sites (EDHREC, Spellbook) | `npm run test:integration` |
| `e2e/`         | The page in Chrome, on the real server: clicks, dialogs, shortcuts, two pages | Other sites (Scryfall, EDHREC…) | `npm run test:e2e`         |
| `helpers/`     | Rows, server and browser shared by the tests                                  |                                 |                            |

`npm test` runs the first two, needs nothing installed and takes a few seconds: run it before every commit. `npm run test:all` adds the third. The browser is the installed Chrome, or the one given by `CHROME_PATH`. Every pull request runs them all.

## When something changes

- **A bug is fixed**: write first the test that fails because of it, at the lowest level that shows it. It stays forever.
- **An action changes cards or decks**: its logic goes in `collection.js` or `decklist.js`, not in `app.js`, and gets unit tests. Its dialog gets one test in `e2e/`, which checks what the server holds afterwards, not only what is shown.
- **A new way to write data**: `checkPatch` in `app/server.mjs` refuses what makes no sense, with a test in `integration/api.test.mjs`.
- **A text is added**: `unit/i18n.test.mjs` fails until it is translated. Never compare a value with a translated text.

For each feature, think of three kinds of cases:

- **Normal use**: what it is for.
- **Limits**: nothing, one, more than there are, the same card twice, on two rows or in two zones, cards shared by two decks, half a copy, the same file twice, the other language.
- **Failures**: the change is refused, others were waiting behind it, another device was faster, a site does not answer, the file is broken, Ctrl+Z comes at the wrong time.

## How to write one

- Name it after what is expected: `should keep the cards when the deck is deleted`.
- Arrange, act, assert, separated by empty lines, with as few comments as possible.
- Nothing left to chance: no fixed wait (`eventually` tries again until it holds), no real site, no dependence on the order of the tests. Random sequences come from `random(seed)`, and the message gives the seed that failed.
- Every test starts its own server in its own folder.
- A page test also fails when the page has an error, even if everything else is right.
