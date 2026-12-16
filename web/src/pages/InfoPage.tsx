import LegalItems from '../components/LegalItems'
import { List } from '@/components/ui/list'
import Page from '../components/Page'
import { Hint } from '../components/ui'
import { content, format } from '../content'
import { responsible } from '../legal/contact'

export default function InfoPage() {
  const copy = content.legal.info
  return (
    <Page title={copy.title}>
      <Hint>{format(copy.hint, { brigade: responsible.brigade })}</Hint>
      <List>
        <LegalItems />
      </List>
    </Page>
  )
}
