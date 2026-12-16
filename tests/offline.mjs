import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'

const executablePath=process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'
const browser=await chromium.launch({executablePath,headless:true,args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage({viewport:{width:1024,height:650}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,400))})
  page.on('request',req=>{if(/^https?:/.test(req.url()))errors.push('Unexpected request '+req.url())})
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/Vesperfall.html')).href)
  await page.waitForSelector('#location h1:not(:empty)')
  assert.equal(await page.locator('#location h1').textContent(),'The Astral Nave')
  assert.ok(await page.evaluate(()=>getComputedStyle(document.querySelector('.portrait .art')).backgroundImage.includes('blob:')))
  await page.keyboard.press('i')
  await page.locator('[data-choice="2"]').click()
  await page.locator('[data-action="equip"]').click()
  await page.waitForFunction(()=>document.querySelector('#condition h3').textContent==='Amethyst Veil')
  await page.keyboard.press('m')
  await page.waitForSelector('#large')
  await page.keyboard.press('Escape')
  await page.keyboard.press('p')
  assert.equal(await page.locator('#sound').getAttribute('aria-pressed'),'true')
  await page.keyboard.press('q')
  await page.waitForFunction(()=>document.querySelector('[data-action="skill1"] b').textContent.length>0)
  assert.deepEqual(errors,[])
  console.log('Offline Chrome smoke test passed')
}finally{
  await browser.close()
}
