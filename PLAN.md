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
- Exported SVG files name a system font for node labels, so their text can look different on another computer. PNG exports do not have this problem.
- One node, "Phone and browser clients", states a fact that it does not cite, because Archify allows three sources for each node.
- Grok Bot is closed source. Its diagrams are only as correct as xAI's public pages.

## Decisions for the owner

- **The name.** Botify is an existing SEO company. `botcarta` is a working name that the owner has not confirmed.
- **The first public deploy.** It needs a remote and the owner's approval.
- **How close the icons sit to OpenBot's mark.** The icons are original drawings in OpenBot's style. The owner decides whether that is the right distance.
- **Grok Bot's look.** Its pages use the same palette as OpenBot's today.
