# Contributing

## Fix a wrong diagram

A diagram is wrong when a node says something that its cited source does not show. Open an issue that names the diagram, the node, and the source that shows the correct behavior. If you maintain one of the products, say so in the issue.

## Add a bot or a diagram

Follow [Add a bot](docs/add-a-bot.md).

## Update a diagram to a newer commit

1. Change `meta.repository.revision` in the diagram to the new 40-character commit.
2. Run `npm run build`. Archify lists each cited line range that no longer exists.
3. Read each cited file again at the new commit. Correct the line ranges, and correct the diagram where the behavior changed.

## Change the theme

Edit `themes/default.css`. It defines one block of color variables for dark and one for light.

- `--bg`, `--text`, and the other page colors are Archify's own variables.
- `--plate` and `--plate-border` color the card behind a node's label.
- Each node type has a fill, such as `--backend-fill`, that colors its icon, and a stroke, such as `--backend-stroke`, that must stay readable on the page.
- `--ink` and `--ink-muted` color any text that sits on a type color. `--eye` colors the eyes.

To give a bot its own colors, add `themes/<bot>.css` with the same two blocks. It comes after the default theme, so write only what differs. Leave `--bg` alone, because the index shows the bot's pages as previews on its own background. `npm run smoke` fails when a page has another one.

`npm run build` stops when a pair is too faint to read, and it prints the pair and the ratio.

Look at one architecture page and one sequence page in both themes before you send the change.

## Change how nodes are drawn

`viewer/node-designs.js` redraws every node after Archify has rendered the page. `viewer/node-designs.css` holds the few style rules that cannot be set on the elements themselves.

- `DESIGNS` lists the node designs. To add one, add an entry.
- `SHAPES` maps each node type to an avatar silhouette.
- `MOODS` maps a node's state to its eyes.

The page's own export copies only style rules whose selector starts with `svg`. A rule that an exported image needs must start with `svg`. A rule that an export must not carry, such as the blink, must start with `html`.

Run `npm run smoke` after every change. It tries each design on each page and fails when a label leaves its node or overlaps its icon. Then look at the result yourself in at least one architecture page, one sequence page, and one workflow page.

The layout measures text in Inter, which every page carries from `fonts/inter-latin.woff2`. The file has Latin letters only. A label in another script uses the reader's own font, and its layout can differ between computers.

Draw your own shapes. Do not copy a product's logo geometry or avatar artwork.

## Upgrade Archify

`package.json` pins Archify to one commit under `archify.commit`. Change the pin in a pull request that changes nothing else, then run `npm test`, `npm run build`, and `npm run smoke`.

An upgrade can break these parts, because they depend on Archify's page and not on a documented interface:

- The build and the smoke check drive Chrome through `bin/visual-check.mjs`, and they use the page's `Archify.exportMenu` and `Archify.layoutStability`.
- `viewer/node-designs.js` reads the markup of a node: the `g[data-node-id]` group, its body `rect`, its `semantic-sigil`, and its `text` elements. It also replaces `Archify.preset.cycle`, so that the `S` key steps through the node designs.
- `viewer/node-designs.css` hides Archify's preset menu.
- `viewer/node-panel.js` adds the explanation to the panel of a clicked node. It watches `#focus-id`, reads `Archify.explanations`, and calls `Archify.focus.reposition`.
- `viewer/footer.css` hides Archify's code analysis button and its request for a star.
- The build sets `meta.feedback_links` to `false`, which drops Archify's own footer. It puts the gallery's footer before the page's first script, and the font into `<style id="archify-fonts">`, which the page's export copies.
- The build reads the width that Archify gave each workflow node from the rendered page: the first `rect` after the node's `data-node-id`.
- The build adds `data-reader-min-text` to the diagram's `<svg>` tag where Archify set none. For a workflow it also copies `data-reader-fit` from the page of the diagram as written to the page with wider nodes. Archify's page reads both to decide how large it draws the diagram.

## Rules for all content

- Every node cites a source that a reader can open.
- Write in your own words. Do not copy text from a product's documentation or code.
- Use product names as text. Do not add logos.
