import { registerSW } from 'virtual:pwa-register'

/**
 * Register the service worker and keep the installed app on the latest build.
 *
 * `registerType: 'autoUpdate'` (vite.config.ts) already swaps in a new build
 * and reloads the page once one is found. What it did not do is look often
 * enough: the browser checks for a new service worker when the app is opened
 * from scratch, and an app added to an iPhone's home screen is almost never
 * opened from scratch. It is resumed, for days, on whatever build it first
 * loaded.
 *
 * That cost more than a missing feature. When members' private details moved
 * to their own document, an iPhone still running the build from before it read
 * the old place, found no emergency contact and no waivers, and sent its owner
 * back through setup and the waivers.
 *
 * So the app also checks whenever it comes back to the foreground. A reload
 * then happens as the member opens the app, not while they are partway through
 * a form — which is why this is not on a timer as well.
 */
export function keepAppUpToDate(): void {
  registerSW({
    immediate: true,
    onRegisteredSW(_url, registration) {
      if (!registration) return
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible' || !navigator.onLine) return
        registration.update().catch(() => {
          // Offline or the server blinked: the next return to the app tries again.
        })
      })
    },
  })
}
