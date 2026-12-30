/** What a new company starts with: a page that shows how things work, and an example inside it. */
import type { Desk } from '../desk'
import type { Env } from '../env'
import example from './example.md?raw'
import guide from './guide.md?raw'

export async function welcome(env: Env, desk: Desk) {
  // The first company has its pages already.
  if ((await desk.docs()).length) return
  const picture = async (file: string, name: string) => (await desk.keep(await (await env.ASSETS.fetch(`${desk.origin}/assets/${file}`)).arrayBuffer(), name, 'image/png')).path
  const [app, orders] = await Promise.all([picture('welcome-app.png', 'app.png'), picture('welcome-orders.png', 'orders.png')])
  const page = await desk.create(guide.replaceAll('APP', app).replace('SPEC', 'Orders screen'))
  const inside = await desk.create(example.replace('ORDERS', orders), page.id)
  await desk.edit(page.id, [{ old: 'one page further in: Orders screen.', new: `one page further in: [@Orders screen](/d/${inside.id}).` }])
  await (await desk.page(page.id)).settle()
}
