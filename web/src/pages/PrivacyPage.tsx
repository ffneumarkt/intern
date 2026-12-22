import LegalSection from '../components/LegalSection'
import Page from '../components/Page'
import { content, RichText } from '../content'
import { useResponsible } from '../legal/contact'
import { paths } from '../routes'

export default function PrivacyPage() {
  const copy = content.legal.privacy
  const values = useResponsible()
  return (
    <Page title={copy.title} back={paths.info}>
      <div className="legal-note">
        <strong>{copy.summaryTitle}</strong>
        <p>
          <RichText text={copy.summaryBody} values={values} />
        </p>
      </div>

      <p className="legal-intro">{copy.intro}</p>

      {copy.sections.map((section) => (
        <LegalSection key={section.title} title={section.title}>
          {section.paragraphs.map((paragraph, index) => (
            <p key={index}>
              <RichText text={paragraph} values={values} />
            </p>
          ))}
        </LegalSection>
      ))}
    </Page>
  )
}
