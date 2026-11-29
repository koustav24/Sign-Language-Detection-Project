import { expect, test } from '@playwright/test'

test('a failed model fetch identifies the file and retry reuses the other downloads', async ({ page }) => {
  const requests = new Map<string, number>()
  page.on('request', request => {
    const path = new URL(request.url()).pathname
    if (/\.(wasm|task)$/.test(path)) requests.set(path, (requests.get(path) ?? 0) + 1)
  })
  await page.route('**/models/pose_landmarker_lite.task', route => route.fulfill({status:503,body:'temporarily unavailable'}), {times:1})
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('pose model request returned HTTP 503')
  await page.getByRole('button', {name:'Retry tracker'}).click()
  await expect(page.getByTestId('detected-handshape')).toHaveText('Open palm')
  await page.getByRole('button', {name:'BSL',exact:true}).click()
  await expect(page.locator('.feed-caption')).toHaveText('2 hands tracked')
  expect(requests.get('/models/pose_landmarker_lite.task')).toBe(2)
  expect(requests.get('/models/gesture_recognizer.task')).toBe(1)
  expect([...requests.entries()].filter(([path]) => path.endsWith('.wasm')).map(([,count]) => count)).toEqual([1])
})

test('a slow first download outlives the former 45-second setup deadline', async ({ page }) => {
  let allowDownload!: () => void
  const gate = new Promise<void>(resolve => { allowDownload = resolve })
  await page.clock.install()
  await page.route('**/models/pose_landmarker_lite.task', async route => { await gate; await route.continue() })
  try {
    await page.goto('/')
    await expect(page.locator('.feed-caption')).toContainText('Loading tracking files')
    await page.clock.fastForward(46_000)
    await expect(page.getByRole('alert')).toHaveCount(0)
  } finally { allowDownload() }
  await expect(page.getByTestId('detected-handshape')).toHaveText('Open palm')
})
