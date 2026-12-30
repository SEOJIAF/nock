/** What an agent reads to work here. Short, because it is read every time. */
import { CALLOUTS, CHARTS, COLORS, HIGHLIGHTS, PRIORITIES, TASK_STATUSES } from '../shared/types'

export const FORMAT = `Documents are GitHub Markdown plus braces. Everything you see when you read is exactly what you can write.

**Pictures** \`![What it shows](/f/x.webp "Caption"){#home w=60 align=left}\`
  \`#home\` is its name, \`w\` percent of the page, \`align\` left or right (text flows beside it) or wide.
**Arrows** are links to a spot. The words and the spot get joined by a drawn line:
  \`Hold [the record button](#home@62,18 "Tap here") to talk.\`
  - \`#home@62,18\`: 62% from the left, 18% from the top of the picture called home.
  - \`#home@10,20,30,15\`: a box (left, top, width, height). \`#home\`: the whole picture.
  - \`#sales@Mar\` or \`#sales@Mar/Web\`: a bar or point in a chart. \`#flow@Queue\`: a node in a diagram. \`#prices@B3\`: a table cell.
  - The quoted label is optional: 1 to 4 words. After it, \`{color=blue}\`, \`{back}\` (points from the picture to the words), \`{shape=curve}\`.
  - Between two pictures, on a line of its own: \`::arrow home@62,18 -> settings@10,20 "Opens settings"\`
**Charts** Rows are the data. Types: ${CHARTS.join(', ')}. Options: stacked, sideways, unit.
\`\`\`\`
\`\`\`chart {#sales type=bar title="Sales by month" unit=€}
Month, Web, Mobile
Jan, 10, 4
Feb, 14, 8
\`\`\`
\`\`\`\`
**Diagrams** a \`\`\`mermaid {#flow} block.
**Callouts** \`> [!NOTE]\` and ${CALLOUTS.slice(1).map((c) => c.toUpperCase()).join(', ')}. Use QUESTION for what is undecided and DECISION for what is settled: the team sees open questions gathered in one place.
**Layout** \`:::columns\` holding \`:::column 40\` … \`:::\`, and \`:::toggle Title\` … \`:::\`.
**Text** \`==marked==\`, \`<u>underlined</u>\`, \`[words]{color=red}\`, \`{bg=yellow}\`, \`{size=lg}\`, \`{font=serif}\`; \`{align=center}\` at the end of a line. Colors: ${COLORS.join(', ')}. Highlights: ${HIGHLIGHTS.join(', ')}.
**Tables** GitHub tables; a line \`{#prices}\` right under one names it. **Tasks** \`- [ ]\`. **Other documents** \`[@Title](/d/ID)\`. **Embeds** \`::embed https://…\`. **Files** \`::file [Name.pdf](/f/…)\`.
\`[words]{note=ab12}\` marks where a note was left. Keep it around the words, or drop it once the note is done.`

export const CARE = `## Cleaning up someone's text

They wrote it fast and want it to read well, still in their voice.
1. Keep the language it is written in, every fact, number and name, and what they mean. Never invent: what is missing becomes a \`> [!QUESTION]\`.
2. Lead with the point. Short sentences, plain words, no filler. Headings that say something, and only where there is enough to head.
3. Give things the shape they have: steps as a numbered list, comparisons as a table, numbers over time as a chart, a process as a diagram.
4. Where words describe something visible in a picture, look at the picture with \`?grid\` and draw an arrow. A few good ones: about one to four per picture, short labels, none crossing the thing they point at.
5. Use color and size sparingly. One highlight per section is a lot.
6. Do the notes left for you, then finish each one. Send small edits, not the whole page. Look at the result once at the end.`

export const guide = (origin: string, key: string, company: string) => {
  const k = `?key=${key}`
  return `# Working in the documents of ${company}

The key goes on every address as \`${k}\`, or as \`Authorization: Bearer ${key}\`. Add \`&as=YourName\` so people see who changed what: your changes show as “YourName for” the person whose key this is. Everything you change can be taken back by the team with one click, so go ahead and edit.

| To | Do |
| --- | --- |
| See every document | \`GET /index.md\` |
| Read one | \`GET /d/ID.md\` · only part: \`&section=Heading\` · only headings: \`&outline\` |
| Find | \`GET /search?q=words\` |
| Change some text | \`PATCH /d/ID.md\` with \`{"edits":[{"old":"exact text","new":"new text"}],"why":"Shorter intro"}\` |
| Replace it all | \`PUT /d/ID.md\` with the Markdown as the body; add \`&version=…\` from the top of what you read |
| Make one | \`POST /d\` with Markdown as the body, starting with \`# Title\` · inside another: \`&parent=ID\` |
| Draw an arrow | \`POST /d/ID/arrow\` with \`{"from":"the record button","to":"home@62,18","label":"Tap here"}\`, or a list of them. Quote words or name a spot, either way round |
| Look at a picture | \`GET /f/x.webp\` · with a grid from 0 to 100 to read spots off: \`&grid\` |
| See the page as people do | \`GET /d/ID.png\` (takes a few seconds) |
| Add a picture or file | \`curl -F file=@shot.png "${origin}/f${k}"\` · from the web: \`POST /f\` with \`{"url":"https://…"}\` · answers with the Markdown to paste |
| Finish or answer a note | \`POST /d/ID/note/NOTE\` with \`{"done":true,"reply":"Shortened it"}\` |
| Leave a note for the team | \`POST /d/ID/note\` with \`{"quote":"exact words","text":"Is this still true?"}\` |
| See the tasks | \`GET /tasks.md\` · only some: \`&assignee=me\`, \`&status=todo,in_progress\`, \`&agent\` for the ones meant for you |
| Make a task | \`POST /api/tasks\` with \`{"title":"Write the pricing page","assignees":["me"],"priority":"high","due":"2027-01-31"}\` |
| Change one | \`PATCH /api/tasks/T-12\` with only what changes: \`{"status":"done"}\` · statuses: ${TASK_STATUSES.join(', ')} · priorities: ${PRIORITIES.join(', ')} |

Python's own \`urllib\` is turned away with a 403 before it gets here. Give it any other \`User-Agent\`, or use curl or requests.

The top of a document says its status. \`agreed\` is settled: build from it and don't change its meaning. \`draft\` and \`review\` can still move. \`outdated\` is kept for the record only.

Claude Code can have the same as tools: \`claude mcp add --transport http nock "${origin}/mcp${k}"\`

## The format

${FORMAT}

${CARE}
`
}
