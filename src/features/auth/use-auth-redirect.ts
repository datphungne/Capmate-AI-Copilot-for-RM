import { useState } from 'react'
import { landingFor } from '@/features/shell/nav-model'
import { useAuthStore } from '@/store/authStore'

/** Landing route for a user who is already signed in when the auth page mounts, otherwise null. */
export function useInitialLanding(): string | null {
  const [landing] = useState(() => {
    const user = useAuthStore.getState().user
    return user ? landingFor(user.role) : null
  })
  return landing
}
