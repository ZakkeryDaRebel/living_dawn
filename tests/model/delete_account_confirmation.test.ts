import { deleteAccountPhrase, isValidDeleteConfirmation } from '../../supabase/functions/_shared/deleteAccountConfirmation'

describe('account deletion confirmation', () => {
  it('requires the complete phrase followed by the exact signed-in email', () => {
    expect(isValidDeleteConfirmation(`${deleteAccountPhrase} customer.talia@livingdawn.test`, 'customer.talia@livingdawn.test')).toBe(true)
    expect(isValidDeleteConfirmation(deleteAccountPhrase, 'customer.talia@livingdawn.test')).toBe(false)
    expect(isValidDeleteConfirmation(`${deleteAccountPhrase} someone-else@livingdawn.test`, 'customer.talia@livingdawn.test')).toBe(false)
    expect(isValidDeleteConfirmation(`${deleteAccountPhrase} CUSTOMER.TALIA@livingdawn.test`, 'customer.talia@livingdawn.test')).toBe(false)
    expect(isValidDeleteConfirmation(null, 'customer.talia@livingdawn.test')).toBe(false)
    expect(isValidDeleteConfirmation(`${deleteAccountPhrase} customer.talia@livingdawn.test`, undefined)).toBe(false)
  })
})
