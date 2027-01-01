# Rosace

Desktop app for Windows and macOS to manage a Magic: The Gathering collection exported from [ManaBox](https://manabox.app) or [Moxfield](https://moxfield.com): browse cards as images, find where each one is stored, build decks from what you own, know what is left to buy, who borrowed what and how prices move. The interface is in English or French, following the system language unless one is chosen in the settings.

It used to be called Collection Magic: the data folder still carries that name.

## Install

Download the installer from the [latest release](../../releases/latest): `.exe` for Windows, `.dmg` for macOS (Intel and Apple Silicon).

The app is not signed with a paid certificate, so the system asks for confirmation the first time:

- **Windows**: "More info", then "Run anyway".
- **macOS**: open it once, then go to System Settings > Privacy & Security > "Open Anyway".

Later updates are installed from within the app.

## Import formats

| Source   | Locations         | Notes                                                                           |
| -------- | ----------------- | ------------------------------------------------------------------------------- |
| ManaBox  | Yes, from binders |                                                                                 |
| Moxfield | No                | Cards are identified by set code and collector number, then matched on Scryfall |

The format is detected from the column names. After an import, the list shows only the cards that came in, with their total value.

Importing a newer export of the same binders updates them. If some of their cards now sit elsewhere, for instance with a built deck, the app warns that they would be counted twice.

To add a format, describe it in `app/public/importers.js`.

## On a phone

Settings > "Open on my phone", or `Ctrl+K`, shows a QR code to scan with a phone on the same Wi-Fi. The code holds the access key: whoever scans it can change the collection. Access is cut off when the app closes.

## Search

Card searches accept the [Scryfall syntax](https://scryfall.com/docs/syntax), such as `t:elf mv<=2 -is:foil`, alongside plain words in French or English.

| Where                                                                     | Searched by                                                           |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Cards page, Deck tab, "Ma collection" when building a deck                | The app, on your cards. Keywords are listed in `app/public/search.js` |
| Adding a card to the collection, "Toutes les cartes" when building a deck | Scryfall, on every card. The whole syntax works                       |

In your collection, `is:foil` and `lang:` describe the copy you own. Keywords that rely on data only Scryfall has, such as `otag:` or `cube:`, are ignored with a message.

The color buttons show one color or another; a menu then combines them: all of them at once, exactly these, or what a deck of these colors can play. With "Multicolor" pressed, colors are always combined: multicolor, red and blue gives the cards that are both. Typed, these are `c>=ur`, `c=ur` and `id<=ur`.

`is:free` finds the cards that no assembled deck uses and nobody borrowed; `is:used` and `is:lent` find the others.

## Shortcuts

| Key                 | Action                                                                        |
| ------------------- | ----------------------------------------------------------------------------- |
| `Ctrl+K` or `Cmd+K` | Find a card, a deck, a location or an action, from any page                   |
| `/`                 | Search in the page, or anywhere on the pages that have no search of their own |
| `Ctrl+Z`            | Undo                                                                          |
| Arrows              | Move between cards in a grid, or to the next card's details                   |
| `Escape`            | Close the open window or menu                                                 |

## Decks

A deck is virtual, a plain list, until it is built: its cards are then stored together in a location. Construction rules (legality, color identity, copies, commanders) are in `app/public/decks.js`.

The "Suggestions" view of the Build tab (`app/public/suggest.js`) says what a deck lacks and which cards would help, owned ones first:

- Roles (ramp, card advantage, removal…) come from the [Tagger](https://tagger.scryfall.com) tags on Scryfall. Commander only.
- Themes, creature types or mechanics that keep coming back, are found in the text of the cards.
- Cards usually played with the commander, or with the cards already chosen, come from EDHREC (`app/edhrec.mjs`). It has no official API, so this may break: suggestions then rely on Scryfall alone. The name of the commander and of ten cards at most are sent, and it can be turned off.
- Combos that lack a single card come from [Commander Spellbook](https://commanderspellbook.com) (`app/spellbook.mjs`). The decklist is sent when the "Combos" view is opened.
- The details of a card show its printings: those owned with where they are, or all of them (Scryfall), by illustration, full art or borderless.
- The details of a card show the formats where it is legal, limited or banned, refreshed when they are more than a week old. They end with the cards often played with it and its combos. Opening them sends the name of this card to both sites.

When the list of an assembled deck changes, its "To move" tab says which cards to fetch and which ones to put away. Cards remember where they were before joining a deck, so they can go back there.

The Analysis tab counts the [Game Changers](https://scryfall.com/search?q=is%3Agamechanger) of a Commander deck, draws opening hands and lists the tokens to bring.

Without a commander, suggestions follow the colors of the cards chosen so far. Cards that are not legal in the deck can be shown too, with the reason in red.

## Shopping, loans and prices

- **Shopping** adds up what the decks are missing, with the cards noted by hand. By default one card serves several decks in turn; "One copy per deck" counts what it takes to keep them all assembled. Cards ticked as received join the collection, directly with the deck waiting for them.
- **Loans**: a lent card stays in the collection, but decks no longer count on it. The Locations page lists who has what.
- **Prices** are refreshed once a day when the app opens (this can be turned off in the settings). The value of the collection is noted each day, and Statistics shows its curve with the cards that moved most in about a month. Prices of single cards are kept for 40 days.

The rules are in `app/public/collection.js` and `app/public/insight.js`.

## Data

| System  | Folder                                                |
| ------- | ----------------------------------------------------- |
| Windows | `%APPDATA%\Collection Magic\data`                     |
| macOS   | `~/Library/Application Support/Collection Magic/data` |

`collection.db` is a SQLite database. `backups/` holds one copy per day of changes, for the last 14. Uninstalling the app does not delete this folder.

## Development

Requires Node 22.13 or later.

    npm ci
    npm run desktop      # the desktop app
    npm start            # in the browser, without Electron: http://localhost:4321
    npm run start:lan    # same, also reachable from the local network: prints a QR code
    npm test             # unit and integration tests, a few seconds
    npm run test:e2e     # the page itself, in Chrome

| Folder     | Purpose                                                                        |
| ---------- | ------------------------------------------------------------------------------ |
| `app/`     | The application: HTTP + SQLite server and UI. This is what an update replaces. |
| `desktop/` | The Electron shell: window, version selection, updates.                        |
| `scripts/` | Key generation, packaging and signing.                                         |
| `tests/`   | Tests, and [how they are organised](tests/README.md).                          |

The code is formatted with Prettier (`npx prettier --write .`).

### Translations

Texts are written in French in the code, inside `$t('…')`, or `pl(n, 'carte')` for a number and its noun. `app/public/lang/en.js` holds the English ones, by French text; `npm test` lists those that are missing or no longer used.

To add a language: copy that file, translate its values, then list it in `app/public/i18n.js`, in `STATIC_FILES` (`app/server.mjs`) and in `electronLanguages` (`electron-builder.yml`), and add its menu to `desktop/main.cjs`.

## Repository setup (once)

The repository must be **public**: the app reads releases without a GitHub account.

1. `npm run keys` creates `desktop/update-public-key.pem` (commit it) and `update-private-key.pem` (ignored by git).
2. Add the content of `update-private-key.pem` to the repository secrets (Settings > Secrets and variables > Actions) as `UPDATE_SIGNING_KEY`.
3. Store `update-private-key.pem` somewhere safe and delete the file. If it is lost, installed apps can no longer update themselves.

## Releasing

Merging a pull request into `main` releases a new version. Its labels choose the number:

| Label            | Version              |
| ---------------- | -------------------- |
| none             | Minor: 1.4.0 → 1.5.0 |
| `patch` or `bug` | Patch: 1.4.0 → 1.4.1 |
| `major`          | Major: 1.4.0 → 2.0.0 |
| `no-release`     | No release           |

Pull requests that do not change the app itself (documentation, tests, workflows) are not released. Neither are commits pushed directly to `main`. To release by hand:

    npm version minor          # or patch, or major: creates the commit and the tag
    git push --follow-tags

GitHub Actions runs the tests, builds the installers, signs the update and publishes the release. The macOS installer is added to the release when it is ready: if GitHub had no macOS runner available, open the run in the Actions tab and choose "Re-run failed jobs". Installed apps look for it each time they open, then every six hours, and offer it as a present to unwrap.

## How updates work

A release holds `update.json` (the `app/` folder and its version number) and `update.sig`, its Ed25519 signature. The app checks the signature against the public key it ships with before writing anything to disk. It refuses a version number that is lower than the current one, or different from the release. If the new version fails to start, the app rolls back to the previous one.

A change in `desktop/` or in the Electron version cannot go through this path. The app detects it and offers to download the installer instead.

---

Images, texts and prices: [Scryfall](https://scryfall.com). Unofficial fan project, not affiliated with Wizards of the Coast.
