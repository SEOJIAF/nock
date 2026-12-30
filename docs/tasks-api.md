# Tasks API

Tasks are rows in the company's `Workspace` object (`src/worker/tasks.ts`), next to its documents. Types are in `src/shared/types.ts`: `Task`, `TaskAsk`, `TaskStatus`, `Priority`, `Member`, plus `TASK_STATUSES`, `TASK_STATUS_LABEL`, `PRIORITIES`, `PRIORITY_LABEL` and `isClosed`.

All routes are under the company, like `/acme/api/tasks`. A task can be named by its id, `T-42` or `42`. Errors are plain text with a 400, 404 or 403 status.

| Route | Body | Answer |
| --- | --- | --- |
| `GET /api/tasks` | query: `status=todo,in_progress` · `priority=urgent,high` · `assignee=me\|ID\|Name\|none` · `label=bug` · `parent=T-1\|none` · `doc=ID` · `agent` · `q=words` · `trashed` | `Task[]`, column by column, then by `pos` |
| `GET /api/tasks/:ref` | | `Task` |
| `POST /api/tasks` | `TaskAsk` with `title` | `Task`, status 201. Lands at the bottom of its column, `todo` by default |
| `PATCH /api/tasks/:ref` | `TaskAsk`, only what changes | `Task`. A new `status` puts it at the bottom of that column. `trashed: true/false` trashes or restores it with its subtasks |
| `POST /api/tasks/:ref/move` | `{ status, before: ref \| null }` | `Task`, placed right above `before`, or at the bottom when null. Use this for drag and drop |
| `DELETE /api/tasks/:ref` | | `{ id }`. Gone for good; its subtasks stay, on their own |
| `GET /api/members` | | `Member[]` (`{ id, name }`), for every member, not only admins |

`TaskAsk`: `title`, `description`, `status` (backlog, todo, in_progress, done, canceled), `priority` (urgent, high, medium, low, none), `assignees` (ids, names or `"me"`; replaces the list), `agent` (meant for an agent), `labels` (replaces the list), `due` (`"2027-01-31"` or null), `doc` (id, address or title, or null), `parent` (a task, or null), `trashed`.

Limits: title 300 characters, description 10 000, 20 labels of 40 characters, 20 assignees. `doneAt` is set on entering done or canceled and cleared on leaving them.

**Live.** The Workspace socket (`/live/workspace/…`) sends `{"tasks": Task[]}` on connect and after every change: every task that is not trashed. `{"docs": …}` comes as its own message, as before.

**Agents.** `GET /tasks.md` (same filters) reads the board as Markdown; they write through the same `/api/tasks` routes with their key. MCP tools: `list_tasks`, `create_task`, `update_task` (with `before` it also places the task). `/agents.md` lists them.
