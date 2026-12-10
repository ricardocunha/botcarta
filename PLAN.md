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
| Site: CI and GitHub Pages | Written, never run | `.github/workflows/pages.yml` |
| Contributor guide | Done | `CONTRIBUTING.md`, `docs/add-a-bot.md` |
| Grok Bot palette | Not started | |
| Links between diagrams | Not started | |

## Decisions and their evidence

- **The project is named Botcarta.** The folder's first name, Botify, belongs to an existing SEO company. The owner confirmed Botcarta on 2026-12-10.
- **Archify is the renderer, pinned to one commit, not forked.** It gives layout, edges, citations, click-to-read, and export. The build fetches it by commit with a shallow, sparse clone, which takes about 40 MB.
- **Nodes are redrawn in the page, after Archify renders.** The owner rejected recolored Archify boxes and asked for boxes drawn as OpenBot icons. Archify's export clones the live diagram, so what the page draws is also what it exports. Measured: the smoke check finds one icon per node in every exported SVG.
- **Four node designs ship, and Avatars is the default.** The owner compared four prototypes and chose this.
- **Archify's preset menu is hidden.** The theme covers one preset. The other three would show the stock look that the owner rejected.
- **Citations use Archify's own fields.** A node cites `sources` against `meta.repository`, or an `https` page in its `explanation`. The first plan's `sources.json` was never needed.
- **The build fetches only the cited files.** Archify checks each cited line against git at the pinned commit. Measured: 3.3 MB for OpenBot's cited files, against 401 MB for a full clone.
- **Index previews come from the page's own export, in Chrome.** Archify's command-line export cannot see what the page draws. The build therefore needs Chrome.
- **A second reader checked every diagram claim against its source.** Their corrections are in the diagram commits.
- **Describe each product, do not copy it.** OpenBot's code is under PolyForm Noncommercial. The diagrams use this project's own words. The icons are this project's own drawings and take only OpenBot's colors.

## Where the build left the first plan

- The first plan had six pull requests. The repository has no remote, so the work landed as commits on one branch, `gallery`.
- Archify is fetched at build time. The first plan used a git submodule.
- Output is flat, as in `dist/openbot-runtime.html`. Archify's link back to the index needs a file in the same folder.
- The OpenBot set has five diagrams, not four: runtime, channel chat, messaging connection, routine run, and workflow run. The message queue lifecycle became the routine run lifecycle, which the source documents more fully.
- The OpenBot commit is `690d1fe`, not `ba988c8`.

## Not proven

- The Pages workflow has never run. Nothing here has been deployed.
- Node labels use the reader's system font, and the layout measures that font. The browser check passes on macOS with the system font, with Arial, and with Verdana. It has never run on Linux, where the workflow's runner has other fonts. With Verdana, which is wider, the smallest avatar on the OpenBot runtime page shrinks from 46 px to 35 px, and the smallest node text on the Grok Bot routine page from 8 px to 7.1 px.
- Node text can be as small as 7 px. Archify's own reading minimum is 7.5 px, and Archify itself draws 7 px sublabels in sequence diagrams.
- A workflow node is at least 160 px wide when Archify accepts that layout. The Grok Bot routine diagram is at Archify's limit: at 168 px its edges cross, and a longer sublabel on one node makes the build step down to 152 px, where the smallest avatar is 35 px, not 38 px.
- The 7 px text floor is in diagram units, not screen pixels. Archify's page draws a diagram smaller to fit the screen. The build declares a floor of 8 px for labels and sublabels on each page where Archify declared none. Archify keeps to a floor only while the window is wide enough, and it leaves its fine print out, such as the step number on a lifecycle state. Measured smallest node text on screen: 7.1 px at 1440 by 900, where it was 5.7 px without the floor, then 5.8 px at 1280 by 720 and 5.3 px at 1024 by 768. The last two are on the Grok Bot channels page, which declares Archify's own floor of 7.5 px. No check covers this.
- Wider workflow nodes make a wider diagram, so the page draws it smaller on a screen under 1920 px wide. At 1440 by 900 the Grok Bot routine page draws at 1.10 scale, where it drew at 1.30, and its smallest text is 8.8 px, where it was 9.1 px. The OpenBot workflow run page draws at 1.15, where it drew at 1.27, and its smallest text is 8.1 px, where it was 8.9 px. At 1024 by 768 the smallest text on those two pages is 6.1 px and 5.6 px, where it was 6.3 px and 6.1 px.
- No check covers the size of an icon. The browser check fails when nodes of one height disagree on where the icon sits. It passes a page where every icon is small. A size check needs the same font on every computer, which is the font decision below.
- Archify's guide, opened with `?`, still calls the `S` key "Style". Here the key steps through the node designs.
- Exported SVG files name a system font for node labels, so their text can look different on another computer. PNG exports do not have this problem.
- One node, "Phone and browser clients", states a fact that it does not cite, because Archify allows three sources for each node.
- Grok Bot is closed source. Its diagrams are only as correct as xAI's public pages.

## Decisions for the owner

- **The first public deploy.** It needs a remote and the owner's approval.
- **How close the icons sit to OpenBot's mark.** The icons are original drawings in OpenBot's style. The owner decides whether that is the right distance.
- **Grok Bot's look.** Its pages use the same palette as OpenBot's today.
- **A font for node labels.** Shipping one font in every page, such as Inter, would make each diagram look the same on every computer. A throwaway prototype with Inter passed the browser check and added 65 KB to each page. It changes the look on macOS a little.
- **Chrome at build time.** The build starts Chrome to make the index previews, so a computer without Chrome cannot build. Dropping the previews would remove that need.
