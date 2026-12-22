import Page from '../components/Page'
import { BlockButton, Hint } from '../components/ui'
import { content } from '../content'
import { paths } from '../routes'

const copy = content.site.notFound

// Any address the app does not know: an old bookmark or a mistyped link.
export default function NotFoundPage() {
  return (
    <Page title={copy.title}>
      <Hint>{copy.hint}</Hint>
      <BlockButton routerLink={paths.start}>{copy.toStart}</BlockButton>
    </Page>
  )
}
