# How this works

This page shows what you can do here, using the things it talks about. Change it, break it or delete it. A finished example is one page further in: SPEC.

![The app with a page open: the list of pages on the left, the text in the middle, a small toolbar at the bottom](APP){#app frame}

Press [Arrow](#app@49.4,91.6,6.8,5.4 "Start here"), then click some words and a spot in a picture. Or select the words first and drag the arrow out of the toolbar that appears. [For an agent](#app@83.4,1,9.8,4.6){color=blue} gives you a message to paste into Claude Code. [Still open](#app@1,80.4,20.8,4.6){color=violet} collects every question, to-do and comment nobody has dealt with.

## Writing

Type `/` for anything you can add and `@` to link another page. Select words to change how they look: [color]{color=red}, ==highlight==, [size]{size=lg}, [typeface]{font=serif}, a link or a comment. Paste a picture anywhere, or drop one in. Click it to place, frame or replace it; its edges change its size.

| To | Press |
| --- | --- |
| Find a page | `Ctrl` `K` |
| Start a page | `Ctrl` `Alt` `N` |
| Draw an arrow | `Ctrl` `Alt` `A` |
| Comment on the selected words | `Ctrl` `Alt` `M` |
| Take a style, then use it elsewhere | `Ctrl` `Alt` `C`, then `V` |

## Arrows point at more than pictures

They reach a bar in a chart, a box in a diagram and a cell in a table, and they stay on it when the page changes. In this made-up week, [Thursday](#visits@Thu "The newsletter"){color=green} stands out.

```chart {#visits type=bar title="Visits per day, made up"}
Day, Visits
Mon, 120
Tue, 135
Wed, 128
Thu, 310
Fri, 170
```

Click a chart to change its numbers, or paste cells from a spreadsheet. A diagram is written as text, so an agent can draw one from your description.

```mermaid {#loop}
flowchart LR
  you[You write it down fast] --> agent[An agent cleans it up] --> look[You look at what changed] --> keep[Keep it]
  look --> undo[Undo it]
```

[Undo](#loop@undo) takes back only what the agent did. What people wrote in the meantime stays.

## Say what is settled

> [!DECISION]
> A decision stands out like this, so nobody has to ask again.

> [!QUESTION]
> An open question like this one also shows up on the first page. Who will answer it?

The sign at the top of a page says where it stands: draft, in review, agreed or outdated. Agents read it too. They build from agreed pages and leave their meaning alone.

## Working with an agent

- Open **Connect an agent** on the left and paste the line into Claude Code once. From then on you can just say "clean up the page about orders".
- To get one thing done, select the words, press the comment button and choose **Agent**. It finds the comment, does the work and ticks it off.
- Agents can look at pictures and point arrows at them, the same as you.

## Who can see this

Everyone in this company, and nobody else. Its owner and admins invite more people under **People** on the left. You can also start another company: the arrows next to the name at the top left switch between them.
