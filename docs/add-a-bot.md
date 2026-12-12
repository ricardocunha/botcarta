# Add a bot

This guide adds one bot with one diagram. You need Node.js 22 or later, git, and Chrome.

## 1. Describe the bot

Create `diagrams/<bot>/bot.json`. Use lowercase letters, digits, and hyphens for `<bot>`.

```json
{
	"name": "Example Bot",
	"url": "https://example.com",
	"about": "One sentence, in your own words, that says what the bot is."
}
```

## 2. Write a diagram

Create `diagrams/<bot>/<slug>.<type>.json`. The build writes the page to `dist/<bot>-<slug>.html`.

`<type>` is one of `architecture`, `workflow`, `sequence`, `lifecycle`, or `dataflow`.

The file is an [Archify](https://github.com/tt-a1i/archify) diagram. After the first `npm run build`, the schemas are in `vendor/archify/archify/schemas/` and one example of each type is in `vendor/archify/archify/examples/`. If you work with a coding agent, install the Archify skill and ask the agent for the diagram.

Keep each diagram to one question, such as "what happens after a person posts in a channel?". Aim for 8 to 16 nodes.

Do not set `meta.visual_preset`, `meta.parentHref`, `meta.output`, or `meta.feedback_links`. The build sets them.

The page draws each node as an icon. A node's `type` picks the icon's color and its avatar shape. In a workflow or lifecycle diagram, a state such as success, failure, or waiting also sets the icon's eyes. So choose each `type` for what the node is, not for its color.

## 3. Cite every node

Each primary node needs evidence. The primary nodes are Architecture components, Workflow nodes, Data flow nodes, Sequence participants, and Lifecycle states. The build stops when one of them cites nothing.

If the bot's source is public, pin the repository and cite lines:

```json
{
	"meta": {
		"repository": {
			"url": "https://github.com/example/bot",
			"provider": "github",
			"link_mode": "web",
			"revision": "0123456789abcdef0123456789abcdef01234567"
		}
	},
	"components": [
		{
			"id": "scheduler",
			"type": "backend",
			"label": "Scheduler",
			"explanation": "Starts each routine when its time comes.",
			"sources": [{ "path": "src/scheduler.ts", "line": 40, "end_line": 72 }]
		}
	]
}
```

`revision` is the full 40-character commit. The build downloads the cited files at that commit, and Archify stops the build when a cited line does not exist.

If the bot's source is closed, end each node's `explanation` with the page that supports it:

```json
{
	"id": "cloud-computer",
	"type": "cloud",
	"label": "Cloud computer",
	"explanation": "Each bot works on its own hosted computer. Source: https://example.com/docs/computer"
}
```

Cite only pages that the bot's maker published. Press coverage is not evidence. Leave out a node that you cannot cite.

## 4. Write in your own words

- Do not copy sentences from the bot's documentation or code comments. Identifiers, file paths, and product terms are fine.
- Use the product's own term for each thing. If the product has a glossary, follow it.
- Do not set `brand` or `icon` on a node. This project uses product names as text and shows no logos, and the page draws its own icon for every node.

## 5. Build and check

```sh
npm run build
npm test
npm run smoke
```

Open `dist/index.html` and then your diagram. Look at it in dark and in light, and try each entry in the **Nodes** menu. Fix every clipped label, every overlap, and every edge label that sits on a node.

`npm run smoke` fails when a label does not fit its node in one of the node designs. Shorten the label or the sublabel, or give the node more room.

In a workflow diagram, the build makes every node at least 160 px wide, so that the icon fits beside the label. Archify rejects a layout whose edges cross or whose canvas is too wide to read. When it rejects this one, the build tries narrower nodes and prints the width it used and Archify's reason. The icons are then smaller, and some text may be too. To get the width back, shorten a label or a sublabel, or remove a column.

You can set `width` on a node yourself, and the build leaves that node alone. A wide node takes room from the others: when Archify rejects the layout because of it, the build narrows every other node. When Archify rejects the diagram as you wrote it, the build fails with Archify's message.

`npm run smoke` fails when some nodes of one height, under 100 px tall, carry the icon beside the label and others carry it above. The nodes it names are too narrow for their text. Shorten their text first. A larger `width` also works when Archify accepts it.

## 6. Link diagrams to each other

To let a reader open another diagram from a node, set the node's `href` to that diagram's page name:

```json
{ "id": "signal", "href": "example-bot-message-path.html" }
```

## Open a pull request

Send one bot or one diagram in each pull request. In the description, name the commit or the pages that you read.
