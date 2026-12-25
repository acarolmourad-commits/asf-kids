'use strict';
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const origin='https://kids.asf.surf/';
const source=fs.readFileSync('index.html','utf8');
const fixtures=process.env.ASF_FIXTURES;
assert(fixtures,'missing pinned public shared style/script fixtures');
const assets=new Map([
 ['https://asf.surf/asf-standard.css?v=20261209',['text/css','asf-standard.css']],
 ['https://asf.surf/asf-standard.js?v=20261209',['application/javascript','asf-standard.js']],
 ['https://acarolmourad-commits.github.io/asf-app/asf-network.js',['application/javascript','asf-network.js']]
]);
const expected=[
 ['Minha filha não sabe nadar bem. Pode fazer aula de surf?', 'Não presuma que entrar na espuma com colete seja seguro.'],
 ['Qual a melhor idade para começar no surf infantil?', 'Não há uma idade universal que garanta prontidão.'],
 ['Como deixar a primeira experiência divertida?', 'Brinquem na areia sem competição'],
 ['Quanto custa uma aula de surf para crianças?', 'Peça orçamento diretamente à escola']
];
(async()=>{
 const browser=await chromium.launch({headless:true});
 try {
  for(const width of [360,1280]) {
   const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',javaScriptEnabled:true});
   let mainSeen=false; const used=new Set(),errors=[];
   await ctx.route('**/*',route=>{
    const url=route.request().url();
    if(url===origin){mainSeen=true;return route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:source});}
    if(assets.has(url)){const [contentType,file]=assets.get(url);used.add(file);return route.fulfill({status:200,contentType,body:fs.readFileSync(path.join(fixtures,file),'utf8')});}
    if(url==='https://previsao.asf.surf/?lang=en'){return route.fulfill({contentType:'text/html',body:'<title>FIXTURE ASF Forecast</title><h1>FIXTURE ASF Forecast</h1>'});}
    return route.abort();
   });
   const page=await ctx.newPage();page.on('pageerror',err=>errors.push(err.message));
   await page.goto(origin,{waitUntil:'load'});
   assert(mainSeen && used.size===3,'missing reviewed shared JS/CSS fixture');
   assert.equal(await page.locator('h1').count(),1);
   assert.equal(await page.locator('html').getAttribute('lang'),'pt-BR');
   assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'),origin);
   assert.equal(await page.locator('details.card.faq > summary').count(),4);
   assert.equal(await page.locator('[onclick]').count(),0,'inline click handlers must not be required');
   assert.equal(await page.locator('input,textarea,form').count(),0,'unexpected personal fields');
   assert(await page.locator('#at-t').innerText()!=='…','activity still loads');
   for(const [q,a] of expected){
    const summary=page.locator('details.card.faq > summary').filter({hasText:q});
    assert.equal(await summary.count(),1);
    const detail=summary.locator('..');
    const answer=detail.locator('.a p');
    assert.equal(await answer.isVisible(),false,'answer must initially be collapsed');
    await summary.focus();
    await page.keyboard.press('Enter');
    assert.equal(await answer.isVisible(),true,'Enter must expose answer');
    assert((await answer.innerText()).startsWith(a),'answer mismatch');
    assert(await summary.evaluate(el=>el===document.activeElement),'keyboard focus retained');
    assert(await summary.evaluate(el=>el.matches(':focus-visible')),'keyboard focus must be visibly selectable');
    const focusOutline=await summary.evaluate(el=>getComputedStyle(el).outlineStyle);
    assert.notEqual(focusOutline,'none','focus indicator style missing');
    await page.keyboard.press('Space');
    assert.equal(await answer.isVisible(),false,'Space must collapse answer');
   }
   const lang=page.locator('a[href="#english-guide"]');
   assert.equal(await lang.count(),1);
   await lang.focus(); await page.keyboard.press('Enter');
   assert.equal(new URL(page.url()).hash,'#english-guide');
   assert.equal(await page.locator('#english-guide:target').getAttribute('lang'),'en');
   const englishLink=page.locator('#english-guide a[href="https://previsao.asf.surf/?lang=en"]');
   assert.equal(await englishLink.count(),1);
   const geometry=await page.evaluate(()=>({vw:innerWidth,doc:document.documentElement.scrollWidth,body:document.body.scrollWidth}));
   assert(geometry.doc<=geometry.vw+1 && geometry.body<=geometry.vw+1,'horizontal overflow at '+width+'px');
   await englishLink.focus();
   await Promise.all([page.waitForURL('https://previsao.asf.surf/?lang=en',{waitUntil:'domcontentloaded'}),page.keyboard.press('Enter')]);
   assert.equal(await page.title(),'FIXTURE ASF Forecast');
   assert.deepEqual(errors,[]);
   await ctx.close();console.log('PASS isolated Kids: '+width+'px, 4 keyboard FAQs, activity, English anchor and intercepted link');
  }
  // Reading the safety information and native FAQ must not require JS.
  const ctx=await browser.newContext({viewport:{width:360,height:800},serviceWorkers:'block',javaScriptEnabled:false});
  await ctx.route('**/*',route=>{
   const u=route.request().url();return u===origin?route.fulfill({contentType:'text/html; charset=utf-8',body:source}):route.abort();
  });
  const page=await ctx.newPage();await page.goto(origin,{waitUntil:'domcontentloaded'});
  const summary=page.locator('details.card.faq > summary').first();
  await summary.click();
  assert((await page.locator('details.card.faq[open] .a p').first().innerText()).startsWith(expected[0][1]));
  await ctx.close();console.log('PASS no-JS native disclosure');
 } finally {await browser.close();}
})().catch(error=>{console.error('Kids isolated regression failed:',error.name,error.code||'');console.error(String(error.stack||'').split('\n').filter(line=>line.includes('isolated-kids.cjs')).slice(0,3).join('\n'));process.exitCode=1;});
