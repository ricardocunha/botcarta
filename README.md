# Botcarta

Interactive diagrams that explain how AI bots work. Click a node to read what it does and to open the source that proves it.

**[Open the gallery](https://ricardocunha.github.io/botcarta/)**

The gallery starts with two bots:

- [OpenBot](https://openbot.run), traced from its source code at one pinned commit.
- [Grok Bot](https://grok.com/news/introducing-grok-bot), drawn from xAI's public pages.

Botcarta is made by [Ricardo Cunha](https://ricardocunha.dev), a principal architect who builds AI products and the platforms that run them. More of that work is on [GitHub](https://github.com/ricardocunha) and [LinkedIn](https://www.linkedin.com/in/ricardopereiradacunha).

Botcarta is an independent project. It is not affiliated with or endorsed by the makers of the products it describes.

## Build the gallery

You need Node.js 22 or later, git, and Chrome or Chromium.

```sh
npm run build
```

The build writes `dist/`. Open `dist/index.html` in a browser.

The first build downloads two things into `vendor/`:

- [Archify](https://github.com/tt-a1i/archify), the diagram renderer, at the commit pinned in `package.json`.
- The files that the diagrams cite from each bot's repository, at the commit each diagram pins.

The build opens each page in Chrome to make the preview images for the index. If Chrome is not installed in a standard place, set `ARCHIFY_CHROME` to its executable.

## Check the gallery

```sh
npm test
npm run smoke
```

`npm test` checks the build rules. `npm run smoke` opens every built page in Chrome. For each node design it checks that every label stays inside its node and clear of its icon. It also switches the theme, exports the diagram, changes the node design, and clicks a node.

## How it works

- Each diagram is one JSON file in `diagrams/<bot>/`, in Archify's diagram format. The file name ends with the diagram type, as in `runtime.architecture.json`.
- Every node cites its evidence. A node cites lines in a repository at a pinned commit, or it names a public page. The build stops when a node cites nothing. Archify stops the build when a cited line does not exist at the pinned commit.
- Archify lays out each page and draws the edges. The script in `viewer/` then redraws every node as an icon.
- Every page carries the Inter font for its node labels, so a diagram has the same layout on every computer.
- Each page has its own title and picture for a shared link. Their addresses start with `homepage` in `package.json`.
- `themes/default.css` sets the colors for dark and light. A bot can have its own, as Grok Bot has in `themes/grokbot.css`. The build stops when a text color is too faint to read against its background.

To add a bot or a diagram, read [Add a bot](docs/add-a-bot.md).

## Node designs

A reader picks how nodes are drawn from the **Nodes** menu on each page, or presses `S` to step through the designs. The choice carries over to the next diagram.

| Design | What a node looks like |
|---|---|
| Avatars | A silhouette for each node type, with two eyes, next to the label. This is the default. |
| Icons | A square color tile with two eyes, as tall as the node. |
| Tiles | The whole node in the color of its type, with two eyes. |
| Cards | A small color tile with two eyes inside a plain card. |

The eyes show a node's state. A success looks happy, a failure has crossed eyes, a waiting state looks sleepy, and a stopped state has its eyes closed.

The icon sits beside the label in a wide node. In a narrow or tall node, such as a participant in a sequence diagram, it sits above the label.

To open a page in one design, add `?nodes=avatar`, `?nodes=icon`, `?nodes=tile`, or `?nodes=card` to its address.

## Licenses

- The scripts are under Apache-2.0. See [LICENSE](LICENSE).
- The diagrams in `diagrams/` are under CC BY 4.0. See [diagrams/LICENSE](diagrams/LICENSE).
- Each built page contains Archify's viewer, which keeps its own licenses. The build copies them to `dist/licenses/archify/`.
- The Inter font in `fonts/` is under the SIL Open Font License. See [fonts/OFL.txt](fonts/OFL.txt).

The diagrams describe each product in this project's own words. The node icons are drawn for this project. They take a two-eyed style and a range of colors from each product, so that the diagrams look at home next to it. They are not the logo or artwork of OpenBot or xAI. This repository contains no code, documentation text, or logos from the products it describes.
