import { Card, BlockButton, Hint } from './ui'
import { setupLinkUrl } from '../api/setupLink'
import { content, format, RichText } from '../content'

// Shows a setup link once, with ways to pass it on. The link is not stored anywhere in the app.
export default function SetupLinkPanel({ token, name, onDone }: { token: string; name: string; onDone(): void }) {
  const link = setupLinkUrl(token)
  const copy = content.admin.setupLink
  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(link)
    } catch {
      // The link stays visible to copy by hand.
    }
  }
  const share = () =>
    navigator.share({ title: content.site.app.name, text: format(copy.shareText, { name }), url: link }).catch(() => {})
  return (
    <>
      <Card>
        <Hint>
          <RichText text={copy.hint} values={{ name }} />
        </Hint>
        <p className="ui-link" data-testid="setup-link">
          {link}
        </p>
        <BlockButton fill="outline" onClick={copyToClipboard}>
          {copy.copyButton}
        </BlockButton>
        {typeof navigator.share === 'function' && (
          <BlockButton fill="outline" onClick={share}>
            {content.site.common.actions.share}
          </BlockButton>
        )}
      </Card>
      <BlockButton onClick={onDone}>{content.site.common.actions.done}</BlockButton>
    </>
  )
}
