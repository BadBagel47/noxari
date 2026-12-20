// F-081: flick to glide in Look around, with real (CDP) touch input. Simulated touch is not a phone test.
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
import assert from 'node:assert/strict';
const url=(process.env.APP_URL || 'http://127.0.0.1:4194/noxari/')+'?skyRenderer='+(process.env.RENDERER||'auto');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
const heading=async page=>Number((await page.locator('.horizon-heading').innerText()).match(/(\d+)°/)[1]);
const open=async(reduced=false)=>{
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:1});
 await page.emulateMedia({reducedMotion:reduced?'reduce':'no-preference'});
 await page.clock.setFixedTime(new Date('2026-01-15T22:00:00Z'));
 await page.addInitScript(()=>{window.__draws=0;const set=CanvasRenderingContext2D.prototype.setTransform;CanvasRenderingContext2D.prototype.setTransform=function(...a){if(this.canvas.closest('.horizon-view'))window.__draws++;return set.apply(this,a)}});
 await page.goto(url);await page.getByRole('button',{name:'Time and location',exact:true}).click();await page.getByRole('button',{name:'Now',exact:true}).click();await page.getByRole('button',{name:'Close panel'}).click();await page.waitForTimeout(500);
 const cdp=await page.context().newCDPSession(page);return {page,cdp};
};
// Moves the finger by `dx` px per step, one step per `ms`, then optionally rests before lifting.
const swipe=async(cdp,{steps=8,dx=-30,ms=16,rest=0,x=300,y=400})=>{
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
 for(let i=1;i<=steps;i++){await new Promise(r=>setTimeout(r,ms));await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx*i,y,id:1}]});}
 if(rest)await new Promise(r=>setTimeout(r,rest));
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
};
const diff=(a,b)=>{const d=Math.abs(a-b)%360;return Math.min(d,360-d)};
try{
 {const {page,cdp}=await open();const before=await heading(page);await swipe(cdp,{});const released=await heading(page);await page.waitForTimeout(1600);const after=await heading(page);
  assert(diff(after,released)>=5,`flick should glide on (${before} → ${released} → ${after})`);
  await page.waitForTimeout(1200);const draws=await page.evaluate(()=>window.__draws);await page.waitForTimeout(1000);const rate=await page.evaluate(()=>window.__draws)-draws;assert(rate<=6,`no continuous frames once the glide has ended (${rate}/s; live time and satellites redraw a few times a second)`);
  console.log('PASS flick glides and stops',{before,released,after});await page.close();}
 {const {page,cdp}=await open();await swipe(cdp,{rest:150});await page.waitForTimeout(100);const released=await heading(page);await page.waitForTimeout(1000);{const later=await heading(page);assert(diff(later,released)<=1,`drag, rest and release must not glide (${released} → ${later})`);};console.log('PASS drag, rest, release stays');await page.close();}
 {const {page,cdp}=await open();await swipe(cdp,{steps:10,dx:-2,ms:16});await page.waitForTimeout(100);const released=await heading(page);await page.waitForTimeout(800);{const later=await heading(page);assert(diff(later,released)<=1,`slow drag must not glide (${released} → ${later})`);};console.log('PASS slow drag stays');await page.close();}
 {const {page,cdp}=await open();await swipe(cdp,{});await page.waitForTimeout(120);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:200,y:300,id:2}]});const held=await heading(page);await page.waitForTimeout(500);const still=await heading(page);await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert(diff(still,held)<=1,`a touch stops the glide (${held} → ${still})`);assert.equal(await page.locator('.object-preview').count(),0,'stopping touch selects nothing');console.log('PASS touch stops the glide');await page.close();}
 {const {page,cdp}=await open(true);await swipe(cdp,{});await page.waitForTimeout(100);const released=await heading(page);await page.waitForTimeout(800);{const later=await heading(page);assert(diff(later,released)<=1,`reduced motion: no glide (${released} → ${later})`);};console.log('PASS reduced motion: no glide');await page.close();}
}finally{await browser.close();}
