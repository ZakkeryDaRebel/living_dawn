import { createContext } from 'react'
import { emptyUserInfo, type UserInfo } from '../../model/types'

export interface UserInfoActions {
  updateUserInfo(userInfo: UserInfo): void
  clearUserInfo(): void
  setSupabaseConnection(isConfigured: boolean): void
}

export const UserInfoContext = createContext<UserInfo>(emptyUserInfo)

export const UserInfoActionsContext = createContext<UserInfoActions>({
  updateUserInfo: () => undefined,
  clearUserInfo: () => undefined,
  setSupabaseConnection: () => undefined,
})

export const SupabaseConnectionContext = createContext(false)
