import type { Accounts } from './accounts'
import type { Files } from './files'
import type { Page } from './page'
import type { Workspace } from './workspace'

export interface Env {
  Accounts: DurableObjectNamespace<Accounts>
  Workspace: DurableObjectNamespace<Workspace>
  Page: DurableObjectNamespace<Page>
  Files: DurableObjectNamespace<Files>
  ASSETS: Fetcher
  BROWSER: any
  IMAGES: any
  /** The admin of the whole site, who invites people to make accounts. */
  ADMIN_EMAIL: string
  /** Opens /join/SETUP_KEY once, where the admin chooses a password. A new value opens it once more. */
  SETUP_KEY: string
}
/** Who is asking: a person, or an agent working for one. */
/** `person`: the account it is, or works for. Empty where nobody in particular asks. */
export interface Who { name: string; agent: boolean; person?: string }
