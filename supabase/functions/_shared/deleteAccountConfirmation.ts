export const deleteAccountPhrase = 'I agree to delete my account'

export function isValidDeleteConfirmation(confirmation: unknown, email: string | undefined): boolean {
  return typeof confirmation === 'string'
    && typeof email === 'string'
    && confirmation === `${deleteAccountPhrase} ${email}`
}
