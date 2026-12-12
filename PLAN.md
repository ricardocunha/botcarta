# Plan and status

Goal: publish an open source gallery of interactive diagrams that explain how AI bots work, starting with OpenBot and Grok Bot. Each diagram answers one question about a bot, and each node links to the source that proves it.

This file records what was planned, what was built, and where the build left the first plan.

## Status

| Unit | State | Where |
|---|---|---|
| Build: pinned Archify, cited-source gate, page cap | Done | `scripts/build.mjs`, `scripts/pinned.mjs` |
| Theme: OpenBot's neutral palette, contrast gate | Done | `themes/default.css`, `scripts/contrast.mjs` |
| Node designs: four icon designs and a picker | Done | `viewer/` |
| OpenBot diagrams: five, traced at commit `690d1fe` | Done | `diagrams/openbot/` |
| Grok Bot diagrams: three, from xAI's public pages | Done | `diagrams/grokbot/` |
| Site: index page, browser check | Done | `scripts/index-page.mjs`, `scripts/smoke.mjs` |
| Site: CI and GitHub Pages | Done, live at <https://ricardocunha.github.io/botcarta/> | `.github/workflows/pages.yml` |
| Contributor guide | Done | `CONTRIBUTING.md`, `docs/add-a-bot.md` |
| Grok Bot palette | Done | `themes/grokbot.css` |
| Links between diagrams | Not started | |

## Decisions and their evidence

- **The project is named Botcarta.** The folder's first name, Botify, belongs to an existing SEO company. The owner confirmed Botcarta on 2026-12-10.
- **It is published under its author's own GitHub account.** The owner chose this over an organization on 2026-12-12, because the gallery also introduces its author. The index and every diagram page name them. A diagram page is often the first page that a reader opens from a shared link.
- **Archify's footer is replaced.** It asked readers to star Archify and sent their reports to Archify's author. Archify has an option that removes it. The new footer still links to Archify, and sends reports to this repository.
- **Every page carries the Inter font.** The layout measures text, so the reader's own font changed it. Measured with the font: a build on macOS and the deployed build from Ubuntu place all 90 node icons at the same spot, with the same line breaks. The font adds 65 KB to each page. Inter is a little wider than the macOS system font: the smallest avatar on the Grok Bot channels page is 37 px, where it was 42 px.
- **Archify is the renderer, pinned to one commit, not forked.** It gives layout, edges, citations, click-to-read, and export. The build fetches it by commit with a shallow, sparse clone, which takes about 40 MB.
- **Nodes are redrawn in the page, after Archify renders.** The owner rejected recolored Archify boxes and asked for boxes drawn as OpenBot icons. Archify's export clones the live diagram, so what the page draws is also what it exports. Measured: the smoke check finds one icon per node in every exported SVG.
- **Four node designs ship, and Avatars is the default.** The owner compared four prototypes and chose this.
- **A click on a node shows its explanation and its source.** Archify keeps the explanation behind a second button, where an address is plain text. The gallery promises both on the first click, so `viewer/node-panel.js` puts them in the panel.
- **Grok Bot has its own colors.** With one palette for both, the two bots looked like one product. Three palettes were drawn: bright, deep, and gray. Bright with white eyes is the closest to the Bots on xAI's own page. White eyes reach 3 to 1 on every fill, and dark text on the same fills reaches 4.5 to 1, so the eyes have a color of their own.
- **Archify's preset menu is hidden.** The theme covers one preset. The other three would show the stock look that the owner rejected.
- **Citations use Archify's own fields.** A node cites `sources` against `meta.repository`, or an `https` page in its `explanation`. The first plan's `sources.json` was never needed.
- **The build fetches only the cited files.** Archify checks each cited line against git at the pinned commit. Measured: 3.3 MB for OpenBot's cited files, against 401 MB for a full clone.
- **Index previews come from the page's own export, in Chrome.** Archify's command-line export cannot see what the page draws. The build therefore needs Chrome.
- **A second reader checked every diagram claim against its source.** Their corrections are in the diagram commits.
- **Describe each product, do not copy it.** OpenBot's code is under PolyForm Noncommercial. The diagrams use this project's own words. The icons are this project's own drawings and take only colors from each product.

## Where the build left the first plan

- The first plan had six pull requests. The repository had no remote yet, so the work landed as commits on one branch, `gallery`.
- Archify is fetched at build time. The first plan used a git submodule.
- Output is flat, as in `dist/openbot-runtime.html`. Archify's link back to the index needs a file in the same folder.
- The OpenBot set has five diagrams, not four: runtime, channel chat, messaging connection, routine run, and workflow run. The message queue lifecycle became the routine run lifecycle, which the source documents more fully.
- The OpenBot commit is `690d1fe`, not `ba988c8`.

## Not proven

- The embedded font has Latin letters only. A label in another script falls back to the reader's font.
- The preview images on the index do not carry the font, which would add 65 KB to each. Their labels show in the reader's font, at a size that is too small to read.
- Node text can be as small as 7 px. Archify's own reading minimum is 7.5 px, and Archify itself draws 7 px sublabels in sequence diagrams.
- A workflow node is at least 160 px wide when Archify accepts that layout. The Grok Bot routine diagram is at Archify's limit: at 168 px its edges cross, and a longer sublabel on one node makes the build step down to 152 px, which makes the icons smaller.
- The 7 px text floor is in diagram units, not screen pixels. Archify's page draws a diagram smaller to fit the screen. The build declares a floor of 8 px for labels and sublabels on each page where Archify declared none. Archify keeps to a floor only while the window is wide enough, and it leaves its fine print out, such as the step number on a lifecycle state. Measured smallest node text on screen: 7.1 px at 1440 by 900, then 5.8 px at 1280 by 720 and 5.3 px at 1024 by 768. The last two are on the Grok Bot channels page, which declares Archify's own floor of 7.5 px. No check covers this.
- Wider workflow nodes make a wider diagram, so the page draws it smaller on a screen under 1920 px wide. At 1440 by 900 the Grok Bot routine page draws at 1.10 scale, where it drew at 1.30, and its smallest text is 8.4 px. The OpenBot workflow run page draws at 1.15, where it drew at 1.27, and its smallest text is 8.1 px. At 1024 by 768 the smallest text on those two pages is 5.8 px and 5.6 px.
- No check covers the size of an icon. The browser check fails when nodes of one height disagree on where the icon sits. It passes a page where every icon is small.
- Archify's guide, opened with `?`, still calls the `S` key "Style". Here the key steps through the node designs.
- One node, "Phone and browser clients", states a fact that it does not cite, because Archify allows three sources for each node.
- Grok Bot is closed source. Its diagrams are only as correct as xAI's public pages.

## Decisions for the owner

- **Chrome at build time.** The build starts Chrome to make the index previews and the pictures for shared links, so a computer without Chrome cannot build. Dropping both would remove that need.
