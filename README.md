<h1><img src="public/icon.svg" width="34" alt="" valign="middle"> Nock</h1>

**A home for a team's documents, where arrows are part of the text and AI agents can read and write everything.**

Write specs, plans and notes. Point an arrow from a sentence to the exact spot in a screenshot, a chart or a diagram. The arrow stays there when the page changes, and an agent sees it as one plain link.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/page-dark.webp">
  <img src="docs/page-light.webp" alt="A page called Orders screen. A red and a blue arrow run from words in the text to a late order and to a button in a screenshot.">
</picture>

## Draw an arrow

Select some words, drag the arrow out of the toolbar and drop it on the picture. Give it a label if you like. It finds its own way around the text.

![Selecting words, dragging an arrow onto a late order in a screenshot and naming it "Late ones"](docs/arrow.gif)

Arrows also reach a bar in a chart, a box in a diagram and a cell in a table.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/chart-dark.webp">
  <img src="docs/chart-light.webp" alt="A green arrow from the word April to the last bar of a chart, and a violet arrow from the word reminder to a box in a diagram.">
</picture>

## The same page, for an agent

Every page is also Markdown. This is the arrow, the picture and the chart from above:

````markdown
Late orders [stand out in red](#orders@83,35 "Late ones"), so they are the first thing people see.

![The list of orders](/f/orders.png){#orders frame}

```chart {#paid type=bar title="Days until an order is paid"}
Month, Before, After
Jan, 21, 19
Apr, 24, 8
```
````

An agent gets in with a key in the address, so any of them can do it:

```sh
curl "https://docs.example.com/index.md?key=KEY"     # every page
curl "https://docs.example.com/d/ID.md?key=KEY"      # one page
curl "https://docs.example.com/agents.md?key=KEY"    # how to edit, draw arrows and look at pictures
```

Claude Code can have the same as tools. The app writes this line for you under **Connect an agent**:

```sh
claude mcp add --transport http nock-acme https://docs.example.com/mcp --header "Authorization: Bearer KEY"
```

Then say "clean up the page about reminders". You see what changed, and one click takes back only what the agent did. What people wrote in the meantime stays.

![The history of a page: a long sentence struck out in red, the short one that replaced it in green](docs/history.webp)

## What else is in it

- **Writing together.** Everybody's cursor is on the page. Comments can go to a person or to an agent, which does the work and ticks them off.
- **Easy styling.** Color, highlight, size and typeface for any words, and a way to copy a look to other words. Tables, columns, callouts, templates, embeds and files.
- **Charts from pasted cells** and **diagrams from text**.
- **Pictures you just paste.** An agent can ask for one with a grid over it to find the right spot.
- **Decisions and open questions.** Everything nobody has answered yet is gathered in one list.
- **A sign on every page:** draft, in review, agreed or outdated. Agents build from agreed pages.
- **Tasks:** a board and a list, with people, priorities, due days, labels and subtasks. Drag a card, or press C anywhere for a new one.
- **Search, history, trash, dark mode, printing,** and a phone layout.

<table><tr>
<td width="66%"><img src="docs/people.webp" alt="Inviting somebody: a link that works once, for a week"></td>
<td width="34%"><img src="docs/phone.webp" alt="The same page on a phone, with its arrows"></td>
</tr></table>

## Accounts and companies

- **The admin** runs the site from a panel at `/admin`: invites people to start a company of their own or to join one of the admin's, starts more companies, and sees who is in each.
- **Anyone with an account** can start companies. Each has its own pages, files and people, and nobody outside can read them. That includes the admin, who sees names and people but no pages.
- **Owners and admins of a company** invite their team. One person can be in several companies and switch between them.
- **An agent key** belongs to one person in one company. It can read and change pages, and nothing else.

Invites are links that work once, for a week. You send them yourself: the site sends no emails.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/admin-dark.webp">
  <img src="docs/admin-light.webp" alt="The admin's panel: an invite form, everyone with an account and their companies, and the list of companies on the left">
</picture>

## Run it

```sh
npm install
printf 'ADMIN_EMAIL=you@example.com\nSETUP_KEY=at-least-twenty-characters\n' > .dev.vars
npm run dev
```

Open `http://localhost:5190/join/at-least-twenty-characters` and choose a password.

## Put it online

It is one Cloudflare Worker. Everything is kept in its own Durable Objects, so there is no database to set up.

```sh
npx cf auth login
echo 'NOCK_DOMAIN=docs.example.com' > .env     # a domain you have on Cloudflare
printf "ADMIN_EMAIL=you@example.com\nSETUP_KEY=$(openssl rand -hex 24)\n" > setup.local
npx cf deploy --secrets-file setup.local
```

Then open `https://docs.example.com/join/` followed by the `SETUP_KEY` from `setup.local`. The link works once. After that, `npm run deploy` is enough.

- Without `NOCK_DOMAIN` the site is at `nock.<your account>.workers.dev`. Keep `.env` for later deploys: without it the site leaves your domain.
- **Forgot the admin password?** Deploy once more with a new `SETUP_KEY` and open the new link.
- Right after the first deploy, give it about a minute.

## Change it

```sh
npm run check                                              # types and tests
BASE=http://localhost:5190 node tests/site/accounts.mjs    # accounts and companies, on an empty site
```

The second one needs a fresh local site: stop it, delete `.cloudflare/state`, start it again.

| Folder | What is in it |
| --- | --- |
| `src/shared` | The document model, Markdown in both directions, merging what an agent wrote into what people are writing |
| `src/worker` | Accounts and companies (`accounts.ts`, `gate.ts`), live editing, history, files, what agents read (`guide.ts`) and MCP |
| `src/app/doc` | The page: editor, arrows (`route.ts` decides how a line travels), toolbars, comments, history |
| `src/app/blocks` | Pictures, charts, diagrams, callouts, embeds |
| `src/app/shell` | List of pages, first page, search, people, settings, the admin's panel |

Rules worth knowing:

- **Everything has a Markdown form.** A new kind of block needs a line in `markdown/write.ts`, one in `markdown/read.ts`, a test that it survives the trip, and a sentence in `worker/guide.ts`.
- **An agent never overwrites a person.** Its text goes through `shared/merge.ts`, which changes only the blocks that differ. Undo goes through `shared/without.ts`.
- **Nothing is served without an account or a key,** except the app's own files under `/assets`, which hold no documents.
- **An arrow that points at something missing is reported to the agent,** not guessed.
- **Reading sets nothing off.** Tools of a picture, chart, diagram or embed come with a click. Smaller things wait until the pointer was moved there and stays (`src/app/lib/rest.ts`); passing by or scrolling doesn't count.

Made with React, Tiptap, Yjs, Hono, Tailwind and shadcn. The typefaces are Schibsted Grotesk and JetBrains Mono, both under the [SIL Open Font License](public/assets/OFL.txt).
