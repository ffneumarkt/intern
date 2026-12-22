import LegalSection from '../components/LegalSection'
import Page from '../components/Page'
import { content, RichText } from '../content'
import { phoneLink, useResponsible } from '../legal/contact'
import { paths } from '../routes'

export default function ImprintPage() {
  const copy = content.legal.imprint
  const r = useResponsible()
  const values = { ...r, phoneHref: phoneLink(r.phone) }
  return (
    <Page title={copy.title} back={paths.info}>
      <LegalSection title={copy.responsibleTitle}>
        <p>
          {r.name}
          <br />
          {r.role}
        </p>
        <p>
          {r.brigade}
          <br />
          {r.street}
          <br />
          {r.postalCode} {r.town}
        </p>
      </LegalSection>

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
