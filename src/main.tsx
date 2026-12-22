import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import { RouterProvider } from 'react-router'
import { router } from '@/app/routes'
import { initTheme } from '@/lib/theme'
import '@/styles/theme.css'
import { initApiSync } from '@/lib/api-sync'
import { STATIC_DEMO, initStaticDemo } from '@/lib/static-demo'
import { initCrossTabSync } from '@/lib/cross-tab-sync'

initTheme()
initCrossTabSync()

const root = document.getElementById('root')
if (root)
  (STATIC_DEMO ? initStaticDemo() : initApiSync()).then(() => createRoot(root).render(
    <StrictMode>
      <MotionConfig reducedMotion="user">
        <RouterProvider router={router} />
      </MotionConfig>
    </StrictMode>,
  )).catch((error) => { root.textContent = `${STATIC_DEMO ? 'Demo data unavailable' : 'API unavailable'}: ${error instanceof Error ? error.message : String(error)}` })
