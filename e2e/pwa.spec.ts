import { expect, test } from '@playwright/test'

test('installs, precaches and reloads the production app offline', async ({ context, page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle(/Watchtower/)

  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  const registration = await page.evaluate(async () => {
    const active = (await navigator.serviceWorker.ready).active
    return active?.scriptURL ?? null
  })
  expect(registration).toContain('/sw.js')

  const precacheFailures = await page.evaluate(async () => {
    const response = await fetch('/sw.js')
    const source = await response.text()
    const urls = [...source.matchAll(/url:"([^"]+)"/g)].map((match) => match[1])
    return Promise.all(
      urls.map(async (url) => {
        const asset = await fetch(new URL(url, location.origin))
        return asset.ok ? null : url
      }),
    )
  })
  expect(precacheFailures.filter(Boolean)).toEqual([])

  await context.setOffline(true)
  await page.reload()
  await expect(page).toHaveTitle(/Watchtower/)
  await expect(page.locator('body')).toContainText('Watchtower')
})
