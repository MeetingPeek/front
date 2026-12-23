const entryScript = 'script[type="module"][src]'

export function installRouteChunkRecovery(router) {
  const failedPreloads = new WeakSet()
  const loadedEntry = document.querySelector(entryScript)?.src
  const recoveryKey = 'meetingpeek:route-chunk-recovery'

  window.addEventListener('vite:preloadError', (event) => {
    if (event.payload instanceof Error) failedPreloads.add(event.payload)
  })

  router.onError(async (error, to, from) => {
    if (!loadedEntry || !failedPreloads.has(error)) return

    try {
      const target = router.resolve(to).href
      const response = await fetch(target, { cache: 'reload' })
      if (!response.ok) return

      const page = new DOMParser().parseFromString(await response.text(), 'text/html')
      const entryPath = page.querySelector(entryScript)?.getAttribute('src')
      if (!entryPath) return

      const deployedEntry = new URL(entryPath, response.url).href
      if (deployedEntry === loadedEntry) return
      if (router.currentRoute.value !== from) return
      if (sessionStorage.getItem(recoveryKey) === loadedEntry) return

      sessionStorage.setItem(recoveryKey, loadedEntry)
      window.location.replace(target)
    } catch {
      // Preserve the original navigation error if the deployment check fails.
    }
  })
}
