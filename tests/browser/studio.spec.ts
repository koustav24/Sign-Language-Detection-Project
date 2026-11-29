import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('bundled models recognize the samples and accessible controls work without camera access', async ({ page, context }) => {
  const external: string[] = []
  context.on('request', request => {
    if (request.url().startsWith('http') && !request.url().startsWith('http://127.0.0.1:4173/')) external.push(request.url())
  })
  await page.goto('/')
  await expect(page.getByTestId('detected-handshape')).toHaveText('Open palm')
  await expect(page.locator('.right-channel')).toContainText('21 landmarks')
  await expect(page.locator('.pose-channel')).toContainText('Out of frame')
  await expect(page.locator('.telemetry')).toContainText('— FPS')
  await page.getByRole('button', { name: 'Mirror view' }).click()
  await expect(page.getByRole('button', { name: 'Mirror view' })).toHaveAttribute('aria-pressed', 'false')
  await page.getByRole('button', { name: 'Bounds', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Bounds', exact: true })).toHaveAttribute('aria-pressed', 'false')
  await page.getByRole('button', { name: 'BSL', exact: true }).click()
  await expect(page.locator('.feed-caption')).toContainText('2 hands tracked')
  await expect(page.locator('.pose-channel')).toContainText('3 pose anchors')
  await page.getByRole('button', { name: 'Reference', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('British Sign Language')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'ISL', exact: true }).click()
  await page.getByRole('button', { name: 'Reference', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('Indian Sign Language')
  await page.getByRole('button', { name: 'Close drawer' }).click()
  const transcript = page.getByRole('textbox', {name:'Sentence transcript'})
  await transcript.fill('hello')
  await page.getByRole('button', {name:'Space', exact:true}).click()
  await expect(transcript).toHaveValue('hello ')
  await page.getByRole('button', {name:'Backspace', exact:true}).click()
  await expect(transcript).toHaveValue('hello')
  await page.getByRole('button', {name:'Voice and speed settings'}).click()
  await page.getByRole('combobox', { name: 'Speed', exact: true }).selectOption('1.5')
  await page.getByRole('button', {name:'Switch to light theme'}).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme','light')
  await page.setViewportSize({width:390,height:844})
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  expect(external).toEqual([])
})

test('a live MediaStream yields 30 ordered bimanual frames and survives language switching', async ({ page }) => {
  // A deterministic browser camera fixture exercises the production video and worker paths.
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async () => {
      const img = new Image()
      img.src = '/media/upper-body.jpg'
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth; canvas.height = img.naturalHeight
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img,0,0)
      const stream = canvas.captureStream(24)
      const timer = setInterval(() => {
        if (stream.getTracks()[0].readyState === 'ended') clearInterval(timer)
        else ctx.drawImage(img,0,0)
      }, 1000 / 24)
      return stream
    } })
  })
  await page.goto('/')
  await page.getByRole('button', {name:'Start camera'}).click()
  await expect(page.locator('.source-live')).toHaveText('Live camera')
  await expect(page.locator('.feed-caption')).toContainText('2 hands tracked')
  const track = await page.locator('video').evaluateHandle(video => (video.srcObject as MediaStream).getVideoTracks()[0])
  await page.getByRole('button', {name:'BSL',exact:true}).click()
  await expect(page.getByRole('button', {name:'BSL', exact:true})).toHaveAttribute('aria-pressed','true')
  await expect(page.locator('.pose-channel')).toContainText('3 pose anchors')
  expect(await track.evaluate(track => track.readyState)).toBe('live')
  await page.getByRole('button',{name:'Dataset',exact:true}).click()
  await page.getByLabel('Sign label').fill('test sign')
  await page.getByRole('button',{name:'Record sequence'}).click()
  // Software WebGL in CI can need over a second per frame for both models.
  await expect(page.locator('.clip-list')).toContainText('test sign', { timeout: 90_000 })
  const downloadEvent = page.waitForEvent('download')
  await page.getByRole('button',{name:'Export JSON'}).click()
  const download = await downloadEvent
  const data = JSON.parse(await readFile((await download.path())!, 'utf8'))
  expect(data.language).toBe('BSL')
  const frames = data.clips[0].frames
  expect(frames).toHaveLength(30)
  let last = -1
  for (const frame of frames) {
    expect(frame.features).toHaveLength(135)
    expect(frame.features.every(Number.isFinite)).toBe(true)
    expect(frame.present).toEqual([true,true,true,true,true])
    expect(frame.wristOffsets).toHaveLength(6)
    expect(frame.timeMs).toBeGreaterThan(last)
    last = frame.timeMs
  }
  await page.getByRole('button',{name:'Close drawer'}).click()
  await page.getByRole('button',{name:'Stop camera'}).click()
  expect(await track.evaluate(track => track.readyState)).toBe('ended')
  await expect(page.getByRole('button',{name:'Start camera'})).toBeVisible()
})

test('camera permission refusal leaves the sample usable', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {value:async () => { throw new DOMException('Permission denied','NotAllowedError') }})
  })
  await page.goto('/')
  await page.getByRole('button',{name:'Start camera'}).click()
  await expect(page.getByRole('alert')).toContainText('Camera access is blocked')
  await expect(page.getByTestId('detected-handshape')).toHaveText('Open palm')
  await page.getByRole('button',{name:'Dismiss camera message'}).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('button',{name:'Start camera'})).toBeEnabled()
})

test('canceling a pending camera request releases a stream granted after cancellation', async ({page}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: () => new Promise<MediaStream>(resolve => {
      document.addEventListener('grant-test-camera', () => {
        const stream = document.createElement('canvas').captureStream(1)
        const track = stream.getVideoTracks()[0]
        document.addEventListener('read-test-track', () => { document.body.dataset.trackState = track.readyState })
        resolve(stream)
      }, { once:true })
    }) })
  })
  await page.goto('/')
  await page.getByRole('button', {name:'Start camera'}).click()
  await page.getByRole('button', {name:'Cancel start'}).click()
  await page.evaluate(() => document.dispatchEvent(new Event('grant-test-camera')))
  await expect.poll(() => page.evaluate(() => {
    document.dispatchEvent(new Event('read-test-track'))
    return document.body.dataset.trackState
  })).toBe('ended')
  await expect(page.getByRole('button', {name:'Start camera'})).toBeVisible()
})

test('ASL photo traverses the worker and classifier without altering the transcript', async ({page}) => {
  await page.goto('/')
  await page.getByRole('combobox', {name:'Sample frame'}).selectOption('asl-a')
  await expect(page.locator('.feed-caption')).toContainText('1 hand tracked')
  await expect(page.getByTestId('recognized-letter')).toHaveText('A')
  await expect(page.getByRole('textbox', {name:'Sentence transcript'})).toHaveValue('')
  await page.getByRole('combobox', {name:'Sample frame'}).selectOption('open-palm')
  await expect(page.getByTestId('detected-handshape')).toHaveText('Open palm')
  await expect(page.getByTestId('recognized-letter')).toHaveText('—')
})
