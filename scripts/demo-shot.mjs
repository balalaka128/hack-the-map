import {launchPhoneWebKit} from './phone-webkit.mjs';
const [url,out]=process.argv.slice(2);
const browser=await launchPhoneWebKit();
const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});
const pg=await ctx.newPage();
await pg.goto(url,{waitUntil:'load'});await pg.waitForTimeout(3000);
await pg.screenshot({path:out});
console.log(JSON.stringify(await pg.evaluate(()=>['#app > header','header','main','#map','.dm','#tabbar','.map-chips','#week-button','.nearby-button','.sm-entry','#toolbar','.toolbar'].map(s=>{const e=document.querySelector(s);if(!e)return null;const b=e.getBoundingClientRect();return [s,Math.round(b.top),Math.round(b.height)]}).filter(Boolean))));
await browser.close();
