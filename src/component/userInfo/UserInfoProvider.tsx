import { useCallback, useMemo, useState, type PropsWithChildren } from 'react'
import { emptyUserInfo, type UserInfo } from '../../model/types'
import { SupabaseConnectionContext, UserInfoActionsContext, UserInfoContext } from './UserInfoContexts'

export function UserInfoProvider({ children }: PropsWithChildren) {
  const [userInfo, setUserInfo] = useState<UserInfo>(emptyUserInfo)
  const [isSupabaseConfigured, setIsSupabaseConfigured] = useState(false)

  const updateUserInfo = useCallback((nextUserInfo: UserInfo) => setUserInfo(nextUserInfo), [])
  const clearUserInfo = useCallback(() => setUserInfo(emptyUserInfo), [])
  const setSupabaseConnection = useCallback((configured: boolean) => setIsSupabaseConfigured(configured), [])

  const actions = useMemo(() => ({ updateUserInfo, clearUserInfo, setSupabaseConnection }), [
    updateUserInfo, clearUserInfo, setSupabaseConnection,
  ])

  return (
    <UserInfoContext.Provider value={userInfo}>
      <UserInfoActionsContext.Provider value={actions}>
        <SupabaseConnectionContext.Provider value={isSupabaseConfigured}>
          {children}
        </SupabaseConnectionContext.Provider>
      </UserInfoActionsContext.Provider>
    </UserInfoContext.Provider>
  )
}
