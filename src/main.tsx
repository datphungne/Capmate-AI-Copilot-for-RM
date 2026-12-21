import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import { RouterProvider } from 'react-router'
import { router } from '@/app/routes'
import { initTheme } from '@/lib/theme'
import '@/styles/theme.css'
import { initApiSync } from '@/lib/api-sync'

initTheme()

const root = document.getElementById('root')
if (root)
  initApiSync().then(() => createRoot(root).render(
    <StrictMode>
      <MotionConfig reducedMotion="user">
        <RouterProvider router={router} />
      </MotionConfig>
    </StrictMode>,
  )).catch((error) => { root.textContent = `API unavailable: ${error instanceof Error ? error.message : String(error)}` })
