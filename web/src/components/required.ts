import { content } from '../content'

// What a form says and does when Speichern is pressed with required fields empty.
export const requiredMessage = content.site.common.validation.required

// The errors are drawn by the next render: then scroll to the first visible invalid field.
// The focus stays where it is: moving it into the field would pop up the keyboard before the user has read the message.
export function showFirstInvalid(): void {
  setTimeout(() => {
    const field = [...document.querySelectorAll<HTMLElement>('[aria-invalid="true"]')].find((el) => !el.closest('[hidden]'))
    field?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
  }, 0)
}
