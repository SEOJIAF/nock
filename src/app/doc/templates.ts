/** Starting points, in the same Markdown agents write. */
export const TEMPLATES: { name: string; text: string }[] = [
  { name: 'Spec', text: `## What it is

One or two sentences anyone on the team would understand.

## Why now

## How it works

:::columns
:::column 55
1. First, the person…
2. Then…
3. At the end…
:::
:::column 45
Put a screenshot or a sketch here and point arrows at it.
:::
:::

## Not in this version

- 

> [!QUESTION]
> What do we still need to find out?

## Done when

- [ ] 
` },
  { name: 'Plan', text: `## Where we want to be

By when, and how we'll know we got there.

## Steps

| Step | Who | By |
| --- | --- | --- |
|  |  |  |
|  |  |  |

\`\`\`mermaid {#steps}
flowchart LR
  now[Now] --> first[First step] --> next[Next step] --> there[There]
\`\`\`

## What could go wrong

> [!WARNING]
> 

## First thing to do

- [ ] 
` },
  { name: 'Decision', text: `> [!DECISION]
> What we do, in one sentence.

## Why

## What else we looked at

| Option | Good | Bad |
| --- | --- | --- |
|  |  |  |
|  |  |  |

## When we'd change our minds
` },
  { name: 'Meeting', text: `**Who:** 

## What we said

- 

> [!DECISION]
> 

## Who does what

- [ ] 
` },
]
