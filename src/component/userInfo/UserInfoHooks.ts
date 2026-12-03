import { useContext } from 'react'
import { SupabaseConnectionContext, UserInfoActionsContext, UserInfoContext } from './UserInfoContexts'

export function useUserInfo() {
  return useContext(UserInfoContext)
}

export function useUserInfoActions() {
  return useContext(UserInfoActionsContext)
}

export function useSupabaseConnection() {
  return useContext(SupabaseConnectionContext)
}
