import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=path.resolve(fileURLToPath(new URL('./',import.meta.url))),runDir=path.resolve(root,'..','project-booking-qa',new Date().toISOString().replace(/[:.]/g,'-'));
mkdirSync(runDir,{recursive:true});
const chromePath=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/google-chrome','/usr/bin/chromium'].filter(Boolean).find(existsSync);assert.ok(chromePath,'owned headless Chrome required');
let origin,browser,cdp,checks=0;const screenshots=[],blocked=[],networkApi=[],mediaRequests=[],interceptionErrors=[],sleep=ms=>new Promise(r=>setTimeout(r,ms));
const check=(v,label)=>{assert.ok(v,label);checks++;};
const bookingReceiptStorageKey = 'chicagoshots-project-receipt-v1';
const bookingApiPath = '/api/public/chicagoshots/booking-form';
function fixtureField(id, type, label, role, required = false, options = []) {
  return { id, type, label, role, required, visible: true, help: '', placeholder: '', options };
}
const fixtureForm = {formId:'f'.repeat(43),version:1,digest:'d'.repeat(64),enabled:true,title:'Tell us about your project',intro:'Share the work, timing and details that matter.',submitLabel:'Send project request',successMessage:'Your project request is saved. The project is not yet confirmed.',fields:[fixtureField('project_type','select','What are we creating?','projectType',true,['Wedding or milestone','Sports or athlete','Brand or business content','Other production']),fixtureField('brief','textarea','Describe exactly what you need','brief',true),fixtureField('goals','textarea','Goals'),fixtureField('deliverables','multiselect','Deliverables','deliverables',false,['Film','Photos','Social clips']),fixtureField('date_start','date','First project date','dateStart'),fixtureField('date_end','date','Last project date','dateEnd'),fixtureField('time_start','time','Approximate start','timeStart'),fixtureField('location','text','Location','location'),fixtureField('references','url','Reference link','reference'),fixtureField('name','text','Your name','name',true),fixtureField('email','email','Project email','email',true),fixtureField('phone','phone','Phone','phone')]};
fixtureForm.fields.find(field => field.id === 'brief').help = 'Describe what needs to be filmed.';
fixtureForm.fields.find(field => field.id === 'references').help = 'Use a public or shareable link.';

const bootstrap=`
window.projectQA={mode:new URLSearchParams(location.search).get('qa')==='hold'?'hold':'ready',send:'success',receipt:'received',calls:[],tracks:[],ready:false,clockOffset:0};
const fixtureClock=Date.now.bind(Date);
Date.now=()=>fixtureClock()+projectQA.clockOffset;
const f=${fixtureField.toString()};
projectQA.schema=${JSON.stringify(fixtureForm)};
if (document.referrer.startsWith(location.origin + '/sports/')) projectQA.schema.fields.push(f('team_name', 'text', 'Team name published by the owner', undefined, true));
projectQA.fetcher=async(url,options={})=>{
const q=projectQA,u=new URL(url),method=options.method||'GET',api='${bookingApiPath}',post=method==='POST';
const receipt=post&&u.pathname===api+'/receipt',submission=post&&u.pathname===api+'/submissions';
if(u.origin!=='https://app.phantomforce.online'||!(receipt||submission||method==='GET'&&u.pathname===api))throw Error('Unexpected fixture endpoint: '+url);
q.calls.push({url,method,body:options.body?JSON.parse(options.body):null,at:Date.now()});
if(receipt){if(q.receipt==='error')return new Response('Unavailable',{status:503});return Response.json({ok:true,received:q.receipt==='received'});}
if(submission)q.storageAtSubmission=sessionStorage.getItem('${bookingReceiptStorageKey}');
if(!post){if(q.mode==='error')return new Response('Unavailable',{status:503});if(q.mode==='hold')return new Promise((resolve,reject)=>{q.release=()=>resolve(new Response(JSON.stringify({ok:true,form:q.schema})));options.signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true})});return new Response(JSON.stringify({ok:true,form:{...q.schema,enabled:q.mode!=='paused'}}));}
if(q.send==='timeout')throw Error('Synthetic lost response');if(q.send==='held')return new Promise(resolve=>{q.finish=()=>resolve(new Response(JSON.stringify({ok:true,received:true,submission:{id:'s'.repeat(43),status:'requested',createdAt:'2026-12-07T10:00:00.000Z',formVersion:JSON.parse(options.body).formVersion},message:q.schema.successMessage,replayed:false}))) });
if(q.send==='expired')return new Response(JSON.stringify({ok:false,code:'PROJECT_BOOKING_EXPIRED',error:'Refresh this form before sending a new project request.'}),{status:409});
if(q.send==='input')return new Response(JSON.stringify({ok:false,code:'PROJECT_BOOKING_INPUT',error:'Check the form fields.'}),{status:400});
if(['conflict','view'].includes(q.send))return new Response(JSON.stringify({ok:false,code:q.send==='conflict'?'PROJECT_BOOKING_CONFLICT':'PROJECT_BOOKING_VIEW_CHANGED',error:'Changed'}),{status:409});
return new Response(JSON.stringify({ok:true,received:true,submission:{id:'s'.repeat(43),status:'requested',createdAt:'2026-12-07T10:00:00.000Z',formVersion:JSON.parse(options.body).formVersion},message:q.schema.successMessage,replayed:q.send==='replayed'}));};
window.fetch=projectQA.fetcher;
`;
const elginFilmPath = '/assets/sports-films/elgin-steelers-playoffs.mp4';
const elginWatchPath = '/sports/elgin-steelers-playoffs/';
const footballCoveragePath = '/sports/football-coverage/';
const basketballCoveragePath = '/sports/basketball-coverage/';
const publicSite = 'https://chicagoshots.com';
const publicApi = 'https://app.phantomforce.online';
const measurementApiPath = '/api/public/chicagoshots/website-events';
const requestPath = '/request/';
const basketballEvents = [], basketballSubmissions = [];
let useBasketballOrigin = false;
function serveElginFilm(request, response) {
  const file = path.resolve(root, '.' + elginFilmPath);
  const { size } = statSync(file);
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range || '');
  const start = range ? Number(range[1]) : 0;
  const end = range && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (start > end) {
    response.writeHead(416, { 'content-range': 'bytes */' + size }).end();
    return;
  }
  const headers = { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': end - start + 1 };
  if (range) headers['content-range'] = 'bytes ' + start + '-' + end + '/' + size;
  response.writeHead(range ? 206 : 200, headers);
  const stream = createReadStream(file, { start, end });
  stream.on('error', (error) => response.destroy(error));
  response.on('close', () => stream.destroy());
  stream.pipe(response);
}
const server=createServer((request,response)=>{const u=new URL(request.url,origin);
if(u.pathname===elginFilmPath&&request.method==='GET')return serveElginFilm(request,response);
const name=u.pathname.endsWith('/')?u.pathname+'index.html':u.pathname,target=path.resolve(root,'.'+decodeURIComponent(name));if(!target.startsWith(root+path.sep)||!['.html','.js','.css','.jpg','.webp','.png','.svg','.woff2'].includes(path.extname(target)))return void response.writeHead(404).end();try{if(!statSync(target).isFile())throw Error();let data=readFileSync(target);if(['/',requestPath].some(route=>name===route+'index.html')&&request.headers['x-booking-fixture']!=='basketball-production-origin'){let html=data.toString('utf8').replace('<head>','<head><script>'+bootstrap+'</script>');html=html.replace(/<script type="module" src="[./]*project-booking\.js[^\"]*"><\/script>/,`<script type="module">import {mountProjectBooking,projectBookingController} from '/project-booking.js';projectBookingController.destroy();projectQA.calls=[];projectQA.mount=(live=true)=>mountProjectBooking({windowObject:{location:{origin:live?'https://chicagoshots.com':'http://localhost',search:location.search,hash:location.hash,pathname:location.pathname},get sessionStorage(){return window.sessionStorage;},ChicagoShotsMeasurement:{attributionFields:()=>({campaign_tag:'pf_campaign_123',utm_source:'instagram',landing_url:'https://chicagoshots.com/'}),track:event=>projectQA.tracks.push(event)}},fetcher:projectQA.fetcher});projectQA.controller=projectQA.mount();projectQA.ready=true;</script>`);data=Buffer.from(html);}response.writeHead(200,{'content-type':{'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.jpg':'image/jpeg','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'}[path.extname(target)],'cache-control':'no-store'});response.end(data);}catch{response.writeHead(404).end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;
function connect(url){const socket=new WebSocket(url),calls=new Map(),handlers=new Map(),errors=[];let seq=0;const opened=new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});socket.addEventListener('message',event=>{const m=JSON.parse(String(event.data));if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);if(m.method)handlers.get(m.method)?.(m.params);const call=calls.get(m.id);if(!call)return;calls.delete(m.id);clearTimeout(call.timer);m.error?call.reject(Object.assign(Error(m.error.message),{code:m.error.code})):call.resolve(m.result);});return{errors,on:(name,fn)=>handlers.set(name,fn),close:()=>socket.close(),async send(method,params={}){await opened;const id=++seq;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{calls.delete(id);reject(Error('CDP timeout '+method));},20000);calls.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params}));});}};}
async function evaluate(expression){const r=await cdp.send('Runtime.evaluate',{expression:'{'+expression+'}',awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result?.value;}
async function waitFor(expression,label){for(let i=0;i<100;i++){if(await evaluate(expression).catch(()=>false))return;await sleep(50);}throw Error(label+(cdp?.errors?.length?': '+cdp.errors.join('; '):''));}
async function navigate(width,search='',height=width<500?844:1000,route='/'){await cdp.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<500});await cdp.send('Page.navigate',{url:origin+route+search});await waitFor('projectQA?.ready&&document.querySelector("#project-booking-name")&&!document.querySelector(".form-submit").disabled','project form mounted');}
async function clickPoint({x,y}) {
  const position={x,y,button:'left',clickCount:1};
  await cdp.send('Input.dispatchMouseEvent',{type:'mousePressed',...position});
  await cdp.send('Input.dispatchMouseEvent',{type:'mouseReleased',...position});
}

async function anchorPoint(selector, scroll = false) {
  return evaluate(`(() => {
    const link = document.querySelector(${JSON.stringify(selector)});
    if (${scroll}) link.scrollIntoView({ block: 'center', behavior: 'instant' });
    const { left, right, top, bottom, width, height } = link.getBoundingClientRect();
    const x = left + width / 2;
    const y = top + height / 2;
    return { x, y, left, right, top, bottom, height, label: link.textContent.trim(),
      href: link.pathname + link.search + link.hash, hit: link.contains(document.elementFromPoint(x, y)) };
  })()`);
}

async function quoteLink(selector, width, height, coverage, { label, scroll = false } = {}) {
  const point = await anchorPoint(selector, scroll);
  const expected = requestPath + '?project=sports' + (coverage ? '&coverage=' + coverage : '') + '#contact';
  check(point.href === expected && (!label || point.label === label) && point.hit && point.height >= 44 &&
    point.left >= 0 && point.right <= width && point.top >= 0 && point.bottom <= height,
    'Booking action is native, visible and clickable at ' + width + '×' + height + ': ' + JSON.stringify(point));
  return point;
}

async function followQuoteLink(point, coverage) {
  await clickPoint(point);
  await waitFor('location.pathname + location.search + location.hash === ' + JSON.stringify(point.href) +
    '&&window.projectQA?.ready&&document.querySelector("#project-booking-project_type")?.value==="Sports or athlete"'+
    '&&!document.querySelector(".form-submit")?.disabled', 'Quote link opens the existing Sports booking form in the expected mode');
  const form = await coverageFormState();
  const guidance = coverage === 'multi-date' ? 'nonconsecutive dates' : 'which game and venue';
  check(form.value === '' && form.firstDate === '' && form.lastDate === '' &&
    (coverage ? form.guidance.includes(guidance) && form.optionalLastDate === (coverage === 'single-game') : form.guidance === '') &&
    await evaluate('projectQA.calls.length===1&&projectQA.calls[0].method==="GET"'),
    'The Sports booking form starts with the intended date layout, while opening it only reads the schema');
}

async function verifyProofQuoteLinks(width, height) {
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 500 });
  const samples = [
    { anchor: '#ehs-holiday-2025-film', label: 'Request tournament coverage', coverage: 'multi-date', activateAt: 320 },
    { anchor: '#hawks-film', label: 'Request league coverage', coverage: 'multi-date', activateAt: 1440 },
    { anchor: '#elgin-steelers-playoffs-film', label: 'Request game coverage', coverage: 'single-game', activateAt: 390 },
  ];
  for (const { anchor, label, coverage, activateAt } of samples) {
    const selector = anchor + ' a[data-sports-film-inquiry]';
    await cdp.send('Page.navigate', { url: origin + '/sports/' + anchor });
    await waitFor('location.pathname==="/sports/"&&location.hash===' + JSON.stringify(anchor) +
      '&&document.querySelector('+JSON.stringify(selector)+')', 'The original film anchor contains a contextual quote link');
    await evaluate('document.fonts.ready.then(() => true)');
    const point = await quoteLink(selector, width, height, coverage, { label });
    if (width !== activateAt) continue;
    await followQuoteLink(point, coverage);
    await fill();
    await evaluate('document.querySelector("#project-booking-team_name").value="Fixture team"');
    await submit();
    await waitFor('document.querySelector("[data-form-status]").textContent.includes("saved")',
      'The explicit sample quote route sends one synthetic booking request');
    const requests = await evaluate(postsExpression);
    check(requests.length === 1 && requests[0].body.sportsCoverage === coverage &&
      requests[0].body.answers.project_type === 'Sports or athlete' &&
      !Object.hasOwn(requests[0].body.answers, 'date_start') && !Object.hasOwn(requests[0].body.answers, 'date_end'),
      'Sample quote preserves the visitor’s selected path independently of optional dates');
  }

  await cdp.send('Page.navigate', { url: origin + '/sports/#request-coverage' });
  await waitFor('location.pathname==="/sports/"&&location.hash==="#request-coverage"&&document.querySelector("#request-coverage [data-sports-quote]")',
    'Sports footer has a direct quote options anchor');
  await evaluate('document.fonts.ready.then(() => true)');
  await quoteLink('#request-coverage a[data-sports-quote="single-game"]', width, height, 'single-game', { scroll: true });
  const series = await quoteLink('#request-coverage #league-tournament-coverage a[data-sports-quote="multi-date"]',
    width, height, 'multi-date', { scroll: true });
  if (width === 320 || width === 1440) await saveShot('sports-quote-footer-' + width);
  if (width === 390) await followQuoteLink(series, 'multi-date');
}

async function verifyHomeSportsQuote() {
  await navigate(390);
  const point = await quoteLink('.cover-scroll-rail a[data-home-sports-quote]', 390, 844, null, { label: 'Request sports coverage' });
  await followQuoteLink(point, null);
}

async function verifySportsCoverageOffers(width, height) {
  const routes = [
    {
      path: basketballCoveragePath,
      sport: 'basketball',
      coverage: width === 390 ? 'single-game' : 'multi-date',
    },
    {
      path: footballCoveragePath,
      sport: 'football',
      coverage: width === 390 ? 'multi-date' : 'single-game',
    },
  ];
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 500 });
  for (const { path: offerPath, sport, coverage } of routes) {
    const offerLink = `.sports-opening a[href$="${sport}-coverage/"]`;
    await cdp.send('Page.navigate', { url: origin + '/sports/' });
    await waitFor(`location.pathname === '/sports/' && document.readyState === 'complete' &&
      document.querySelector(${JSON.stringify(offerLink)})`, 'The Sports hero contains the structure for ' + sport + ' coverage');
    await evaluate('document.fonts.ready.then(() => true)');
    const point = await anchorPoint(offerLink);
    check(await evaluate(`scrollY === 0 && innerWidth === ${width} && innerHeight === ${height}`) &&
      point.href === offerPath && new RegExp(sport, 'i').test(point.label) && point.hit && point.height >= 44 &&
      point.left >= 0 && point.right <= width && point.top >= 0 && point.bottom <= height,
    'The ' + sport + ' coverage link can be clicked without scrolling at ' + width + '×' + height + ': ' + JSON.stringify(point));
    if (sport === 'basketball') await saveShot('sports-offer-entry-' + width);

    await clickPoint(point);
    const requestLink = `main a[data-${sport}-request="${coverage}"]`;
    await waitFor(`location.pathname === ${JSON.stringify(offerPath)} && document.readyState === 'complete' &&
      document.querySelector(${JSON.stringify(requestLink)})`, 'The Sports hero opens the ' + sport + ' coverage page');
    await evaluate('document.fonts.ready.then(() => true)');
    const request = await quoteLink(requestLink, width, height, coverage, { scroll: true });
    await followQuoteLink(request, coverage);
  }
}

async function verifyPortfolioSportsOffers(width, height) {
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 500 });
  for (const [offerPath, label] of [[basketballCoveragePath, 'Basketball coverage'], [footballCoveragePath, 'Football coverage']]) {
    const selector = '#sports a[href$="' + offerPath.slice('/sports/'.length) + '"]';
    await cdp.send('Page.navigate', { url: origin + '/portfolio/#sports' });
    await waitFor('location.pathname==="/portfolio/"&&location.hash==="#sports"&&document.querySelector(' +
      JSON.stringify(selector) + ')', 'The Portfolio Sports section links directly to ' + label);
    await evaluate('document.fonts.ready.then(() => true)');
    const point = await anchorPoint(selector, true);
    check(point.href === offerPath && point.label === label && point.hit &&
      point.left >= 0 && point.right <= width && point.top >= 0 && point.bottom <= height,
    'The ' + label + ' portfolio link is visible and clickable on the Sports section');
    await clickPoint(point);
    await waitFor('location.pathname===' + JSON.stringify(offerPath) + '&&document.querySelector("main h1")',
      'The native Portfolio link opens ' + label);
  }
}

async function verifyFootballCoverage(width, height) {
  const multiDate = '.football-hero a[data-football-request="multi-date"]';
  const singleGame = '.football-hero a[data-football-request="single-game"]';
  const direct = origin + footballCoveragePath + '?utm_source=email&utm_campaign=team_coverage';
  const open = async () => {
    const mediaBefore = mediaRequests.length;
    await cdp.send('Page.navigate', { url: direct });
    await waitFor('location.pathname===' + JSON.stringify(footballCoveragePath) +
      '&&document.readyState==="complete"&&document.querySelector(' + JSON.stringify(multiDate) + ')' +
      '&&document.querySelector(' + JSON.stringify(singleGame) + ')',
    'The canonical Football coverage page opens directly');
    await evaluate('document.fonts.ready.then(() => true)');
    return mediaBefore;
  };
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 500 });
  const mediaBefore = await open();
  assert.equal(await evaluate('document.querySelector("[rel=canonical]")?.href'), 'https://chicagoshots.com' + footballCoveragePath);
  checks++;
  const oneGame = await quoteLink(singleGame, width, height, 'single-game');
  const league = await quoteLink(multiDate, width, height, 'multi-date');
  check(await evaluate('scrollY===0') && /one[- ]game/i.test(oneGame.label) && /dates?|league|tournament/i.test(league.label),
    'Both football quote choices explain the scope and are clickable in the initial viewport');
  check(mediaRequests.length === mediaBefore, 'Opening the Football coverage page does not load video');
  await saveShot('football-coverage-' + width);

  if (width === 390) {
    await followQuoteLink(league, 'multi-date');
    const initial = await coverageFormState();
    check(!initial.optionalReference && !initial.optionalDeliverables && !initial.referenceRequired,
      'The league handoff exposes optional schedule and output choices');
    await fill();
    await evaluate('document.querySelector("#project-booking-team_name").value="Fixture tournament";' +
      'document.querySelector("#project-booking-references").value=' + JSON.stringify(fixtureScheduleLink) + ';' +
      'document.querySelector("#project-booking-deliverables-2").click()');
    await submit();
    await waitFor('document.querySelector("[data-form-status]").textContent.includes("saved")',
      'A tournament buyer can send the synthetic coverage request with dates still undecided');
    const requests = await evaluate(postsExpression);
    check(requests.length === 1 && requests[0].body.sportsCoverage === 'multi-date' &&
      requests[0].body.answers.references === fixtureScheduleLink &&
      requests[0].body.answers.deliverables?.join() === 'Social clips' &&
      !Object.hasOwn(requests[0].body.answers, 'date_start') && !Object.hasOwn(requests[0].body.answers, 'date_end'),
    'The existing form preserves the league booking choice, schedule link and selected output in one receipt');
  } else {
    await followQuoteLink(oneGame, 'single-game');
    const initial = await coverageFormState();
    check(initial.optionalReference && initial.optionalDeliverables, 'The one-game choice opens the compact form');
  }

  const mediaBeforeProof = await open();
  const proof = await anchorPoint('main a[href$="/elgin-steelers-playoffs/"]', true);
  check(proof.hit && proof.href === elginWatchPath && mediaRequests.length === mediaBeforeProof,
    'Existing Elgin proof is a clickable link that leaves its media unloaded before activation');
  await clickPoint(proof);
  await waitFor('location.pathname===' + JSON.stringify(elginWatchPath) + '&&document.querySelector("#elgin-playoffs-video")',
    'The proof link opens the existing Elgin watch page');
}

async function verifyBasketballCoverage(width, height) {
  const primary = '.basketball-hero a[data-basketball-request="single-game"]';
  const secondary = '.basketball-hero a[data-basketball-request="multi-date"]';
  const campaign = 'qa_basketball_' + width;
  const canonical = publicSite + basketballCoveragePath;
  const before = { events: basketballEvents.length, submissions: basketballSubmissions.length, media: mediaRequests.length };
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 500 });
  await cdp.send('Page.navigate', { url: canonical + '?utm_source=email&utm_campaign=' + campaign + '&utm_content=gq-media-reel-1' });
  const basketballPage = 'location.origin===' + JSON.stringify(publicSite) + '&&location.pathname===' + JSON.stringify(basketballCoveragePath);
  await waitFor(basketballPage + '&&document.readyState==="complete"&&document.querySelector(' + JSON.stringify(primary) + ')',
    'The Basketball coverage page opens directly under the public origin fixture');
  await evaluate('document.fonts.ready.then(() => true)');
  await waitFor('document.querySelector(".basketball-hero-image")?.naturalWidth>0', 'A responsive action photo loads');
  check(await evaluate('document.querySelector("[rel=canonical]")?.href === ' + JSON.stringify(canonical) +
    '&&document.documentElement.scrollWidth<=innerWidth+1' +
    '&&document.querySelector(".basketball-hero-image").currentSrc.includes("/assets/sports-photos/basketball-action-v2-")'), 'Basketball coverage has the exact public URL and no horizontal overflow at ' + width);
  check(await evaluate(`(() => {
    const video = document.querySelector('main video');
    return video?.controls && video.playsInline && video.preload === 'none' && video.paused && !video.autoplay &&
      video.poster.endsWith('/assets/sports-films/ehs-holiday-2025.webp') &&
      video.querySelector('source')?.src.endsWith('/assets/sports-films/ehs-holiday-2025.mp4');
  })()`) && mediaRequests.length === before.media, 'Basketball proof retains native playback controls without downloading video on arrival');
  await quoteLink(primary, width, height, 'single-game');
  await saveShot('basketball-coverage-' + width);
  const league = await quoteLink(secondary, width, height, 'multi-date', { scroll: true });
  const coverage = width === 390 ? 'multi-date' : 'single-game';
  const action = width === 390 ? league : await quoteLink(primary, width, height, coverage, { scroll: true });
  await clickPoint(action);
  await waitFor('location.origin===' + JSON.stringify(publicSite) + '&&location.pathname+location.search+location.hash===' + JSON.stringify(action.href) +
    '&&document.querySelector("#project-booking-project_type")?.value==="Sports or athlete"&&!document.querySelector(".form-submit")?.disabled',
    'Basketball quote opens the existing Sports form with the selected game scope');
  await waitFor('document.readyState==="complete"', 'The dedicated booking document has completed its initial load');
  const unrelatedResources = await evaluate(`performance.getEntriesByType('resource').map(resource => new URL(resource.name))
    .filter(url => /fonts\\.g(?:oogleapis|static)\\.com$/u.test(url.hostname) ||
      /\\.(?:mp4|webm|mp3|woff2?|ttf)$/iu.test(url.pathname) ||
      /\\/(?:cinema|studio-cover|hero-stage|work-library)\\.js$/u.test(url.pathname) ||
      /\\/assets\\/(?:wedding-feature|studio-reel|project-posters|sports-photos|sports-films|portraits)\\//u.test(url.pathname))
    .map(url => url.pathname)`);
  assert.deepEqual(unrelatedResources, [], 'The quote route skips homepage movies, imagery, fonts and interactive bundles'); checks++;
  check(mediaRequests.length === before.media, 'No homepage video request was initiated on the quote route');

  const form = await coverageFormState();
  check(!form.value && !form.firstDate && !form.lastDate &&
    form.guidance.includes(coverage === 'multi-date' ? 'nonconsecutive dates' : 'which game and venue') &&
    form.optionalLastDate === (coverage === 'single-game') && basketballSubmissions.length === before.submissions,
    'The form starts in the correct mode with blank answers and opening it never submits');
  const activity = basketballEvents.slice(before.events).filter(event => event.page === basketballCoveragePath.slice(0, -1));
  assert.deepEqual(activity.map(event => [event.event, event.source, event.campaign]),
    [['page_view', 'email', campaign], ['cta_click', 'email', campaign]],
    'The public-origin measurement keeps the exact basketball path and campaign for page and click'); checks++;
  check(activity[0].session === activity[1].session && !Object.hasOwn(activity[0], 'sports_opening_available'),
    'Basketball measurement retains the session without claiming a home-page opening');
  await fill();
  await evaluate(`document.querySelector('#project-booking-name').dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('[data-project-booking]').requestSubmit()`);
  await waitFor('document.querySelector("[data-form-status]")?.textContent.includes("request is saved")',
    'Only the explicit basketball quote sends the synthetic request and receives a receipt');
  const sent = basketballSubmissions.slice(before.submissions);
  check(sent.length === 1 && sent[0].sportsCoverage === coverage && sent[0].answers.project_type === 'Sports or athlete' &&
    !Object.hasOwn(sent[0].answers, 'date_start') && !Object.hasOwn(sent[0].answers, 'date_end'),
    'The receipt relates to one request with the chosen scope and no invented dates');
  assert.deepEqual(sent[0].attribution, { utmSource: 'email', utmCampaign: campaign, utmContent: 'gq-media-reel-1', landingUrl: canonical },
    'The durable form submission carries the exact basketball landing across the navigation'); checks++;
  const quoteEvents = () => basketballEvents.slice(before.events).filter(event => event.page === '/request');
  for (let i = 0; i < 100 && !quoteEvents().some(event => event.event === 'inquiry_submit'); i++) await sleep(25);
  assert.deepEqual(quoteEvents().map(event => [event.event, event.source, event.campaign, event.session]), [
    ['page_view', 'email', campaign, activity[0].session],
    ['inquiry_start', 'email', campaign, activity[0].session],
    ['inquiry_submit', 'email', campaign, activity[0].session],
  ], 'The dedicated quote route records the same visit and source through its confirmed inquiry'); checks++;
}

async function fulfillBasketballFixture(event) {
  const { request, requestId } = event;
  const url = new URL(request.url);
  const fulfill = (responseCode, headers, body = '') => cdp.send('Fetch.fulfillRequest', {
    requestId, responseCode, responseHeaders: Object.entries(headers).map(([name, value]) => ({ name, value })),
    body: Buffer.from(body).toString('base64'),
  });
  if (url.origin === publicSite && request.method === 'GET') {
    const local = await fetch(origin + url.pathname + url.search, { headers: { 'x-booking-fixture': 'basketball-production-origin' } });
    return fulfill(local.status, Object.fromEntries(local.headers.entries()), await local.arrayBuffer());
  }
  const cors = { 'access-control-allow-origin': publicSite, 'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type', 'cache-control': 'no-store', 'content-type': 'application/json' };
  if (request.method === 'OPTIONS') return fulfill(204, cors);
  if (url.pathname === measurementApiPath && request.method === 'POST') {
    basketballEvents.push(JSON.parse(request.postData));
    return fulfill(204, cors);
  }
  if (url.pathname === bookingApiPath && request.method === 'GET') {
    return fulfill(200, cors, JSON.stringify({ ok: true, form: fixtureForm }));
  }
  if (url.pathname === bookingApiPath + '/submissions' && request.method === 'POST') {
    basketballSubmissions.push(JSON.parse(request.postData));
    return fulfill(200, cors, JSON.stringify({ ok: true, received: true,
      submission: { id: 's'.repeat(43), status: 'requested', createdAt: '2026-12-07T10:00:00.000Z', formVersion: fixtureForm.version },
      message: fixtureForm.successMessage, replayed: false }));
  }
  throw new Error('Unexpected request in the isolated basketball fixture');
}

async function verifyDirectQuote() {
  await navigate(390, '?project=sports&coverage=single-game#contact', 844, requestPath);
  const sports = await coverageFormState();
  check(await evaluate('location.pathname==='+JSON.stringify(requestPath)+'&&location.hash==="#contact"&&' +
    'document.querySelector("#project-booking-project_type")?.value==="Sports or athlete"&&' +
    'document.querySelector("meta[name=robots]")?.content.includes("noindex")') &&
    sports.optionalLastDate && sports.guidance.includes('which game and venue'),
    'A bookmarked quote opens directly with the expected Sports one-game form');
  await evaluate(`projectQA.controller.destroy(); projectQA.mode = 'error'; projectQA.controller = projectQA.mount()`);
  await waitFor('document.querySelector(".booking-schema-status")?.textContent.includes("couldn’t load")',
    'A request schema failure appears on the quote page');
  check(await evaluate(`document.querySelector('.form-submit').disabled &&
    [...document.querySelectorAll('a[href="mailto:booking@chicagoshots.com"]')].some(link => link.getClientRects().length) &&
    projectQA.calls.every(call => call.method === 'GET')`),
    'The email fallback stays visible with Send disabled if the schema cannot load');
}

async function verifyElginWatch(width, height) {
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 500 });
  await cdp.send('Page.navigate', { url: origin + '/sports/' });
  await waitFor('location.pathname==="/sports/"&&!location.hash&&document.querySelector(".sports-opening-actions")',
    'Sports page with proof links loaded');
  await evaluate('document.fonts.ready.then(() => true)');
  const shortcuts = await evaluate(`(() => {
    const nav = document.querySelector('.sports-opening-actions');
    const links = Array.from(nav.querySelectorAll('a'), (link) => {
      const { left, right, top, bottom, width, height } = link.getBoundingClientRect();
      const hit = link.contains(document.elementFromPoint(left + width / 2, top + height / 2));
      return { destination: link.hash, top, bottom, left, right, height, hit, hasTarget: Boolean(document.querySelector(link.hash)) };
    });
    return { links, photoTop: document.querySelector('.sports-opening-photo').getBoundingClientRect().top,
      bookingBottom: document.querySelector('.sports-coverage-options').getBoundingClientRect().bottom };
  })()`);
  assert.deepEqual(shortcuts.links.map(({ destination }) => destination), ['#sports-films', '#gridiron-queens-media', '#sports-reels', '#sports-photos']);
  check(shortcuts.links.every(({ top, bottom, left, right, height: linkHeight, hit, hasTarget }) =>
    hasTarget && hit && top >= shortcuts.bookingBottom && bottom <= height && left >= 0 && right <= width && linkHeight >= 44 &&
      (width > 690 || bottom <= shortcuts.photoTop)), 'All proof shortcuts are clickable in the first viewport and above the mobile photograph: ' + JSON.stringify(shortcuts));

  const films = await anchorPoint('.sports-opening-actions a[href="#sports-films"]');
  await clickPoint(films);
  await waitFor('location.hash==="#sports-films"&&document.querySelector("#sports-films-heading").getBoundingClientRect().top>=0&&document.querySelector("#sports-films-heading").getBoundingClientRect().top<innerHeight',
    'Native Films shortcut lands on the portfolio work');
  const oldCard = await evaluate(`(() => {
    const card = document.querySelector('#elgin-steelers-playoffs-film');
    const inlineVideo = card.querySelector('video source');
    return { file: new URL(inlineVideo.src).pathname, player: inlineVideo.parentElement.controls || !card.querySelector('[data-film-start]').hidden,
      directFile: new URL(card.querySelector('[data-film-source]').href).pathname,
      inquiry: card.querySelector('[data-sports-film-inquiry]').pathname +
        card.querySelector('[data-sports-film-inquiry]').search + card.querySelector('[data-sports-film-inquiry]').hash };
  })()`);
  check(oldCard.file === elginFilmPath && oldCard.directFile === elginFilmPath && oldCard.player && oldCard.inquiry === requestPath + '?project=sports&coverage=single-game#contact',
    'Original Elgin film anchor, inline viewer and direct MP4 remain available alongside the focused quote link: ' + JSON.stringify(oldCard));
  const watchLink = await anchorPoint('[data-elgin-watch-link]', true);
  check(watchLink.href === elginWatchPath && watchLink.hit, 'Elgin card exposes the dedicated watch page as a normal link');
  await clickPoint(watchLink);
  await waitFor('location.pathname===' + JSON.stringify(elginWatchPath) + '&&document.querySelector("#elgin-playoffs-video")',
    'Elgin card opens the dedicated watch page');
  await evaluate('document.fonts.ready.then(() => true)');
  const watch = await evaluate(`(() => {
    const video = document.querySelector('#elgin-playoffs-video');
    const rect = video.getBoundingClientRect();
    const data = JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent);
    return { title: document.querySelector('h1').textContent, canonical: document.querySelector('[rel=canonical]').href,
      socialUrl: document.querySelector('[property="og:url"]').content, data,
      media: new URL(video.querySelector('source').src).pathname, poster: new URL(video.poster).pathname,
      paused: video.paused && video.currentTime === 0, autoplay: video.autoplay, preload: video.preload,
      nativeControls: video.controls && video.playsInline,
      left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom,
      width: rect.width, height: rect.height, documentWidth: document.documentElement.scrollWidth };
  })()`);
  const canonical = 'https://chicagoshots.com' + elginWatchPath;
  check(watch.title === 'Elgin Steelers Playoffs' && watch.canonical === canonical && watch.socialUrl === canonical &&
    watch.data['@type'] === 'VideoObject' && watch.data.name === watch.title && watch.data.url === canonical &&
    watch.data.duration === 'PT1M2S' && watch.data.uploadDate === '2026-12-09T15:08:11Z' &&
    watch.data.contentUrl === 'https://chicagoshots.com' + watch.media && watch.data.thumbnailUrl === 'https://chicagoshots.com' + watch.poster,
    'Canonical and share metadata describe the same playable film and existing asset');
  check(watch.media === elginFilmPath && watch.poster === elginFilmPath.replace('.mp4', '.webp') &&
    watch.nativeControls && watch.paused && !watch.autoplay && watch.preload === 'none',
    'The existing film and poster start paused with native controls');
  check(watch.left >= 0 && watch.right <= width && watch.top >= 0 && watch.bottom <= height && watch.documentWidth <= width &&
    Math.abs(watch.width / watch.height - 16 / 9) < .01,
    'The main film is fully visible in the first viewport, contained and at its native aspect ratio');
  const initialInquiry = await anchorPoint('[data-elgin-film-inquiry]');
  check(initialInquiry.hit && initialInquiry.left >= 0 && initialInquiry.right <= width &&
    initialInquiry.top >= 0 && initialInquiry.bottom <= height,
    'The booking button fits completely in the initial watch viewport');
  await saveShot('elgin-watch-' + width);

  if (width === 390) {
    const playback = await cdp.send('Runtime.evaluate', {
      expression: 'document.querySelector("#elgin-playoffs-video").play().then(() => true)',
      awaitPromise: true, returnByValue: true, userGesture: true
    });
    check(playback.result?.value === true, 'The native player starts when activated');
    await waitFor('(()=>{const video=document.querySelector("#elgin-playoffs-video");return video.currentTime>0&&video.videoWidth===1920&&video.videoHeight===1080&&Math.abs(video.duration-62.4)<.1})()',
      'The native player decodes the exact Elgin film');
    await evaluate('document.querySelector("#elgin-playoffs-video").pause()');
    const back = await anchorPoint('.sports-nav a');
    check(back.hit && back.href === '/sports/', 'Back to Sports remains visible while watching');
    await clickPoint(back);
    await waitFor('location.pathname==="/sports/"&&document.querySelector("#sports-heading")', 'Back link opens Sports normally');
    await cdp.send('Page.navigate', { url: origin + elginWatchPath });
    await waitFor('location.pathname===' + JSON.stringify(elginWatchPath) +
      '&&document.readyState==="complete"&&document.querySelector("[data-elgin-film-inquiry]")',
      'Direct canonical watch path opens without a previous page');
    await evaluate('document.fonts.ready.then(() => true)');
  }

  const inquiry = await quoteLink('[data-elgin-film-inquiry]', width, height, 'single-game');
  await followQuoteLink(inquiry, 'single-game');
}

async function sportsBookingFromOpening(width,height) {
  await navigate(width,'',height);
  await evaluate('document.fonts.ready.then(() => true)');
  const opening=await evaluate(`(() => {
    const controls=[...document.querySelectorAll('.cover-scroll-rail a')].map(link=>{
      const {left,right,top,bottom,width,height}=link.getBoundingClientRect();
      const x=left+width/2,y=top+height/2;
      return {href:link.getAttribute('href'),destination:link.pathname+link.search+link.hash,label:link.getAttribute('aria-label')||link.textContent.trim(),
        left,right,top,bottom,x,y,hit:link.contains(document.elementFromPoint(x,y))};
    });
    return {controls,scrollY,viewport:{width:innerWidth,height:innerHeight}};
  })()`);
  const [quote,scroll,sports]=opening.controls;
  check(opening.controls.length===3&&quote.destination===requestPath+'?project=sports#contact'&&quote.label==='Request sports coverage'&&
    scroll.href==='#main'&&scroll.label==='Scroll down to the studio',
    'The first-screen rail offers a direct generic Sports quote and preserves the scroll arrow');
  check(sports.href==='sports/'&&sports.label==='Sports portfolio',
    'The first-screen portfolio shortcut retains its canonical relative address');
  const separated = opening.controls.every((control,index)=>opening.controls.slice(index+1).every(other=>
    control.right<=other.left||other.right<=control.left||control.bottom<=other.top||other.bottom<=control.top));
  check(opening.scrollY===0&&opening.viewport.width===width&&opening.viewport.height===height&&
    opening.controls.every(control=>control.hit&&control.left>=0&&control.right<=width&&control.top>=0&&control.bottom<=height)&&separated,
    'All three opening rail actions fit without overlap and are clickable at '+width+' × '+height+' '+JSON.stringify(opening));
  if(width===320)await saveShot('home-sports-320x640');
  await clickPoint(sports);
  await waitFor('location.pathname==="/sports/"&&!location.search&&!location.hash&&document.querySelector("#sports-heading")',
    'one click opens the Sports landing page');
  await evaluate('document.fonts.ready.then(() => true)');
  const booking=await evaluate(`(() => {
    const link=document.querySelector('.sports-nav a[href*="?project=sports"]');
    const bounds=link.getBoundingClientRect();
    const x=bounds.left+bounds.width/2,y=bounds.top+bounds.height/2;
    return {href:new URL(link.href).pathname+new URL(link.href).search+new URL(link.href).hash,
      hit:link.contains(document.elementFromPoint(x,y)),x,y};
  })()`);
  check(booking.hit&&booking.href===requestPath+'?project=sports#contact','the Sports header CTA opens the focused quote with the service preselected');
  await clickPoint(booking);
  await waitFor('location.pathname===' + JSON.stringify(requestPath) +
    '&&location.search==="?project=sports"&&location.hash==="#contact"&&window.projectQA?.ready&&document.querySelector("#project-booking-name")&&!document.querySelector(".form-submit").disabled',
    'clicking the Sports booking CTA opens the focused form');
  check(await evaluate('projectQA.calls.some(call=>call.method==="GET")&&projectQA.calls.every(call=>call.method==="GET")'),
    'following the homepage Sports coverage path only reads the booking schema');
}

async function openSportsChoice(width,height,coverage) {
  await cdp.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<500});
  await cdp.send('Page.navigate',{url:origin+'/sports/'});
  await waitFor('location.pathname==="/sports/"&&document.querySelector(".sports-coverage-options")','Sports coverage choices loaded');
  await evaluate('document.fonts.ready.then(()=>true)');
  const opening=await evaluate(`(() => {
    const group=document.querySelector('.sports-coverage-options');
    const links=[...group.querySelectorAll('a')].map(link=>{
      const {left,right,top,bottom,width,height}=link.getBoundingClientRect();
      const x=left+width/2,y=top+height/2;
      return {label:link.textContent.trim(),path:link.pathname,project:new URL(link.href).searchParams.get('project'),
        coverage:new URL(link.href).searchParams.get('coverage'),hash:link.hash,hit:link.contains(document.elementFromPoint(x,y)),
        left,right,top,bottom,height,x,y};
    });
    return {label:group.getAttribute('aria-label'),width:innerWidth,height:innerHeight,scrollY,links};
  })()`);
  assert.deepEqual(opening.links.map(({label,coverage})=>[label,coverage]),[['One game','single-game'],['League or tournament','multi-date']]); checks++;
  check(opening.label==='Choose sports coverage'&&opening.scrollY===0&&opening.width===width&&opening.height===height&&
    opening.links.every(link=>link.path===requestPath&&link.project==='sports'&&link.hash==='#contact'&&link.hit&&link.height>=44&&
      link.left>=0&&link.right<=width&&link.top>=0&&link.bottom<=height),
    'Both Sports links are fully visible and clickable on the first screen '+JSON.stringify(opening));
  if(width===320)await saveShot('sports-coverage-320x640');
  await clickPoint(opening.links.find(link=>link.coverage===coverage));
  await waitFor('location.pathname==='+JSON.stringify(requestPath)+'&&location.search==="?project=sports&coverage='+coverage+'"&&location.hash==="#contact"&&window.projectQA?.ready&&'+
    'document.querySelector("#project-booking-project_type")?.value==="Sports or athlete"&&!document.querySelector(".form-submit")?.disabled',
    'Opening this coverage option keeps the Sports selection on the same published form');
  check(await evaluate('projectQA.calls.some(call=>call.method==="GET")&&projectQA.calls.every(call=>call.method==="GET")'),
    'Opening coverage choices only reads the booking schema');
}

async function coverageFormState() {
  return evaluate(`(() => {
    const brief=document.querySelector('#project-booking-brief');
    const start=document.querySelector('#project-booking-date_start');
    const end=document.querySelector('#project-booking-date_end');
    const details=document.querySelector('details.inquiry-extras');
    const help=document.querySelector('#project-booking-brief-help');
    const guidance=document.querySelector('#project-booking-brief-coverage-help');
    const reference=document.querySelector('#project-booking-references');
    const referenceGuidance=document.querySelector('#project-booking-references-coverage-help');
    const deliverables=document.querySelector('#project-booking-deliverables-0')?.closest('fieldset');
    const location=document.querySelector('#project-booking-location');
    const follows=(first,second)=>Boolean(first&&second&&(first.compareDocumentPosition(second)&Node.DOCUMENT_POSITION_FOLLOWING));
    const firstRect=start.getBoundingClientRect(), lastRect=end?.getBoundingClientRect();
    return { value:brief.value,required:brief.required,help:help?.textContent,
      label:document.getElementById(brief.getAttribute('aria-labelledby'))?.textContent,
      datesAligned:lastRect?Math.abs(firstRect.top-lastRect.top)<1&&firstRect.right<lastRect.left:false,
      guidance:guidance&&!guidance.hidden?guidance.textContent:'',
      describedBy:brief.getAttribute('aria-describedby')?.split(' ')||[],
      firstDate:start.value,lastDate:end?.value??null, dateEndRequired:end?.required??null,
      optionalLastDate:details?.contains(end)??false, optionalOpen:details?.open??false,
      datesTogether:start.parentElement.nextElementSibling===end?.parentElement,
      referenceValue:reference?.value, referenceType:reference?.type, referenceRequired:reference?.required,
      referenceLabel:reference?.closest('label')?.querySelector('span')?.textContent,
      referenceDescribedBy:reference?.getAttribute('aria-describedby')?.split(' ')||[],
      referenceGuidance:referenceGuidance&&!referenceGuidance.hidden?referenceGuidance.textContent:'',
      deliverablesLabel:deliverables?.querySelector('legend')?.textContent,
      selectedDeliverables:[...(deliverables?.querySelectorAll('input:checked')||[])].map(input=>input.value),
      optionalReference:details?.contains(reference)??false, optionalDeliverables:details?.contains(deliverables)??false,
      scheduleThenDeliverables:follows(end,reference)&&follows(location,reference)&&follows(reference,deliverables),
      referenceInputs:document.querySelectorAll('[name="answer_references"]').length,
    };
  })()`);
}

async function fill(){await evaluate(`for(const[id,value]of Object.entries({project_type:'Sports or athlete',brief:'Capture the full game, key plays and edited photos.',name:'Fixture Client',email:'fixture@example.invalid'})){const e=document.getElementById('project-booking-'+id);e.value=value;e.dispatchEvent(new Event('input',{bubbles:true}));}`);}
async function submit(mode='success'){await evaluate(`projectQA.send=${JSON.stringify(mode)};document.querySelector('[data-project-booking]').requestSubmit()`);}
const fixtureScheduleLink = 'https://fixture.example.invalid/league-schedule';
const expiryForm = '[data-project-booking]';
const postsExpression = 'projectQA.calls.filter(call=>call.method==="POST")';
const currentSubmit = 'document.querySelector(".form-submit")';
const expiryRefreshControl = '(Array.from(document.querySelectorAll("[data-project-booking] button")).find(button=>!button.hidden&&button.textContent.trim()==="Refresh the form"))';
const anyRefreshControl = '(Array.from(document.querySelectorAll("[data-project-booking] button")).find(button=>!button.hidden&&["Refresh the form","Retry loading the form"].includes(button.textContent.trim())))';

async function pressBookingKey(key, code, windowsVirtualKeyCode, text) {
  const input = { key, code, windowsVirtualKeyCode };
  await cdp.send('Input.dispatchKeyEvent', { ...input, type: 'keyDown', ...(text ? { text } : {}) });
  await cdp.send('Input.dispatchKeyEvent', { ...input, type: 'keyUp' });
}

async function enterBookingButton() {
  await pressBookingKey('Enter', 'Enter', 13, '\r');
}

async function fillExpiringSportsRequest() {
  await fill();
  await evaluate(`const fields = {
    team_name: 'Fixture league',
    date_start: '2027-01-10',
    date_end: '2027-03-14',
    location: 'Fixture park',
    references: ${JSON.stringify(fixtureScheduleLink)}
  };
  const form = document.querySelector(${JSON.stringify(expiryForm)});
  for (const [id,value] of Object.entries(fields)) {
    const input = form.querySelector('#project-booking-' + id);
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  form.querySelector('.booking-optional-details').open = true;
  form.querySelector('#project-booking-deliverables-0').click();`);
}

async function auditExpiredBooking(width, height, lostFirstResponse) {
  await openSportsChoice(width, height, 'multi-date');
  await fillExpiringSportsRequest();

  const confirmOriginal = currentSubmit + '.textContent==="Check original request"&&!'+currentSubmit+'.disabled';
  if (lostFirstResponse) {
    await submit('timeout');
    await waitFor(confirmOriginal, 'Lost initial response keeps the original request');
  }
  await evaluate('projectQA.clockOffset=25*60*60*1000');
  if (lostFirstResponse) {
    await submit('timeout');
    await waitFor(postsExpression+'.length===2&&'+confirmOriginal, 'An older uncertain request still checks the exact original');
    const unresolved = await evaluate(postsExpression);
    assert.deepEqual(unresolved[1].body, unresolved[0].body); checks++;
    check(unresolved[1].at-unresolved[1].body.startedAt > 86400000 && await evaluate('!'+expiryRefreshControl),
      'A second lost response after a day does not ask the visitor to start a new request');
  }

  await evaluate('projectQA.send="expired";'+currentSubmit+'.focus()');
  await enterBookingButton();
  await waitFor('Boolean('+expiryRefreshControl+')&&'+currentSubmit+'.disabled',
    'Definitive expiry disables Send and offers Refresh the form');
  check(await evaluate('document.activeElement==='+expiryRefreshControl),
    'Submitting by keyboard puts focus on the expired form recovery action');
  const expired = await evaluate(postsExpression);
  check(expired.length===(lostFirstResponse?3:1)&&expired.at(-1).at-expired.at(-1).body.startedAt>86400000,
    'The authoritative expiry response came from the old attempt');
  if (lostFirstResponse) {
    assert.deepEqual(expired.map(call=>call.body), Array(3).fill(expired[0].body)); checks++;
  }
  const original = expired[0].body;
  const entered = await coverageFormState();
  check(entered.value===original.answers.brief&&entered.firstDate===original.answers.date_start&&
    entered.lastDate===original.answers.date_end&&entered.referenceValue===fixtureScheduleLink&&
    original.answers.references===fixtureScheduleLink&&entered.selectedDeliverables.join()==='Film'&&
    original.answers.deliverables?.join()==='Film'&&entered.optionalOpen&&!await evaluate('projectQA.tracks.length'),
    'Expiry retains the schedule link and deliverable with the other entered answers and counts no conversion');
  if (lostFirstResponse) {
    await evaluate('projectQA.mode="paused"');
    await enterBookingButton();
    await waitFor('document.querySelector(".booking-schema-status").textContent.includes("paused")&&document.activeElement==='+anyRefreshControl,
      'A paused schema refresh returns focus to its recovery action');
    await evaluate('projectQA.mode="error"');
    await enterBookingButton();
    await waitFor('document.querySelector(".booking-schema-status").textContent.includes("couldn’t load")&&Boolean('+anyRefreshControl+')',
      'An unavailable refresh keeps a visible retry');
    const unchanged = await coverageFormState();
    check(unchanged.value===entered.value&&unchanged.firstDate===entered.firstDate&&unchanged.lastDate===entered.lastDate&&
      unchanged.referenceValue===entered.referenceValue&&unchanged.selectedDeliverables.join()===entered.selectedDeliverables.join()&&
      await evaluate(postsExpression+'.length===3&&'+currentSubmit+'.disabled&&document.activeElement==='+anyRefreshControl),
      'Failed schema read keeps the draft and focus on Retry without posting');
  }

  await evaluate(`projectQA.mode = 'hold';
    projectQA.schema = { ...projectQA.schema, version: 2, digest: 'e'.repeat(64),
      fields: [...projectQA.schema.fields, {
        id: 'league_followup', type: 'text', label: 'Optional league notes', help: '', placeholder: '',
        required: false, visible: true, options: []
      }] };`);
  await enterBookingButton();
  await waitFor('typeof projectQA.release==="function"&&'+currentSubmit+'.disabled', 'An explicit refresh starts one schema read');
  check(await evaluate(postsExpression+'.length==='+expired.length), 'Loading the new schema sends no pending or replacement request');
  check(await evaluate('document.querySelector(".booking-schema-status").getAttribute("role")==="status"&&document.querySelector(".booking-schema-status").textContent.includes("Loading")'),
    'Recovery announces the pending form read through the status region');
  const revisedBrief = 'Film the revised playoff schedule and deliver a recap.';
  const revisedSchedule = fixtureScheduleLink + '-revised';
  const expectedAnswers = { ...original.answers };
  if (lostFirstResponse) {
    await evaluate('document.querySelector("#project-booking-deliverables-0").focus()');
    await pressBookingKey(' ', 'Space', 32, ' ');
    await evaluate('document.querySelector("#project-booking-location").focus();document.activeElement.select()');
    await pressBookingKey('Backspace', 'Backspace', 8);
    await evaluate('document.querySelector("#project-booking-references").focus();document.activeElement.select()');
    await cdp.send('Input.insertText', { text: revisedSchedule });
    await evaluate('document.querySelector("#project-booking-brief").focus();document.activeElement.select()');
    await cdp.send('Input.insertText', { text: revisedBrief });
    check(await evaluate('document.activeElement.value==='+JSON.stringify(revisedBrief)+
      '&&!document.querySelector("#project-booking-deliverables-0").checked&&document.querySelector("#project-booking-location").value===""'),
      'Keyboard edits and clears have been applied while the refresh remains held');
    expectedAnswers.brief = revisedBrief;
    expectedAnswers.references = revisedSchedule;
    delete expectedAnswers.deliverables;
    delete expectedAnswers.location;
  }
  await evaluate('projectQA.refreshedAt=Date.now();projectQA.release()');
  await waitFor('document.querySelector("#project-booking-league_followup")', 'Refresh displays the current published form');
  check(await evaluate(currentSubmit+'.disabled&&'+postsExpression+'.length==='+expired.length),
    'The refreshed form keeps Send disabled during the minimum entry window');
  await waitFor('!'+currentSubmit+'.disabled&&'+currentSubmit+'.textContent==="Send project request"',
    'After the minimum entry window the visitor can explicitly send again');
  const retained = await coverageFormState();
  check(retained.value===expectedAnswers.brief&&retained.firstDate===entered.firstDate&&retained.lastDate===entered.lastDate&&
    retained.optionalOpen&&retained.guidance.includes('nonconsecutive dates')&&retained.referenceValue===expectedAnswers.references&&
    !retained.optionalReference&&!retained.optionalDeliverables&&
    await evaluate('document.querySelector("#project-booking-deliverables-0").checked==='+!lostFirstResponse+
      '&&document.querySelector("#project-booking-location").value==='+JSON.stringify(expectedAnswers.location ?? '')+
      '&&'+postsExpression+'.length==='+expired.length),
    'Refreshed form preserves the latest compatible edits, clears, dates, and coverage without submitting');
  const focusTarget = lostFirstResponse ? '#project-booking-brief' : '.booking-form-heading';
  check(await evaluate('document.activeElement.matches('+JSON.stringify(focusTarget)+')'),
    lostFirstResponse ? 'The editor retains focus on the recreated Brief field' : 'Keyboard recovery moves focus to the refreshed form heading');
  await submit();
  await waitFor('document.querySelector("[data-form-status]").textContent.includes("saved")&&projectQA.tracks.length===1',
    'Explicit Send accepts the newly valid request');
  const requests = await evaluate(postsExpression);
  const fresh = requests.at(-1);
  check(requests.length===expired.length+1&&fresh.body.idempotencyKey!==original.idempotencyKey&&
    fresh.body.formVersion===2&&fresh.body.formDigest==='e'.repeat(64)&&fresh.body.sportsCoverage==='multi-date'&&
    fresh.body.startedAt>original.startedAt+86400000&&fresh.at-fresh.body.startedAt>=1500,
    'Explicit Send uses a fresh eligible timer, current schema, and exactly one new request key');
  assert.deepEqual(fresh.body.answers, expectedAnswers); checks++;
  assert.deepEqual(fresh.body.attribution, original.attribution); checks++;
}

async function auditDeliveredReplay() {
  await openSportsChoice(390, 844, 'multi-date');
  await fillExpiringSportsRequest();
  await submit('view');
  await waitFor(currentSubmit+'.textContent==="Check original request"', 'A held receipt is unconfirmed');
  await evaluate('projectQA.clockOffset=25*60*60*1000');
  await submit('replayed');
  await waitFor('document.querySelector("[data-form-status]").textContent.includes("saved")&&projectQA.tracks.length===1',
    'A previously delivered request can still return its receipt after the draft window');
  const delivered = await evaluate(postsExpression);
  check(delivered.length===2&&delivered[1].at-delivered[1].body.startedAt>86400000&&await evaluate('!'+expiryRefreshControl),
    'Delivered original is acknowledged with no new request and no expiry prompt');
  assert.deepEqual(delivered[1].body, delivered[0].body); checks++;
}

const priorReceiptPanel = '[data-booking-previous-request]';
const priorReceiptCheck = '[data-booking-receipt-check]';
const priorReceiptStart = '[data-booking-receipt-start-new]';
const storageExpression = 'sessionStorage.getItem(' + JSON.stringify(bookingReceiptStorageKey) + ')';

function receiptControl(selector) {
  return 'document.querySelector(' + JSON.stringify(selector) + ')';
}

function visibleReceiptControl(selector) {
  return 'Boolean(' + receiptControl(selector) + '?.getClientRects().length)';
}

async function reloadBookingDocument(condition, description) {
  await evaluate('window.previousBookingDocument=true');
  await cdp.send('Page.reload', { ignoreCache: true });
  await waitFor('!window.previousBookingDocument&&window.projectQA?.ready&&' + condition, description);
}

async function auditRequestReceiptRecovery(width, wasReceived) {
  await navigate(width, '?project=sports&coverage=multi-date&qa=receipt-' + width + '#contact', undefined, wasReceived ? requestPath : '/');
  await fill();
  await evaluate('document.querySelector("#project-booking-references").value=' + JSON.stringify(fixtureScheduleLink));
  await submit('timeout');
  await waitFor(currentSubmit + '.textContent==="Check original request"', 'The original live send lost its receipt');

  const { original, stored } = await evaluate('({ original: ' + postsExpression + '[0], stored: projectQA.storageAtSubmission })');
  const saved = JSON.parse(stored);
  assert.deepEqual(Object.keys(saved).sort(), ['idempotencyKey', 'savedAt']); checks++;
  check(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(saved.idempotencyKey) &&
    saved.idempotencyKey === original.body.idempotencyKey && Number.isSafeInteger(saved.savedAt) &&
    Math.abs(original.at - saved.savedAt) < 5000,
    'The submit saw only a canonical random receipt handle and current local timestamp in session storage');
  check(stored === await evaluate(storageExpression) && await evaluate('projectQA.tracks.length===0'),
    'The lost response kept the handle and emitted no confirmation event');

  const checkButton = receiptControl(priorReceiptCheck);
  await reloadBookingDocument(visibleReceiptControl(priorReceiptPanel) + '&&' +
    visibleReceiptControl(priorReceiptCheck) + '&&' + currentSubmit + '.disabled',
    'Reload offers a receipt check and disables ordinary Send');
  const reloaded = await evaluate('({' +
    'brief: document.querySelector("#project-booking-brief")?.value,' +
    'name: document.querySelector("#project-booking-name")?.value,' +
    'email: document.querySelector("#project-booking-email")?.value,' +
    'schedule: document.querySelector("#project-booking-references")?.value,' +
    'restored:' + storageExpression + ',calls:projectQA.calls,tracks:projectQA.tracks})');
  check(reloaded.brief === '' && reloaded.name === '' && reloaded.email === '' && reloaded.schedule === '' &&
    reloaded.restored === stored, 'A same-tab reload restores the opaque handle without restoring entered details');
  check(reloaded.calls.length === 1 && reloaded.calls[0].method === 'GET' && reloaded.tracks.length === 0,
    'A reload alone reads the schema without a receipt lookup, new submission or conversion');

  await fill();
  await evaluate('document.querySelector(' + JSON.stringify(expiryForm) + ').requestSubmit()');
  check(await evaluate(postsExpression + '.length===0&&projectQA.tracks.length===0'),
    'An ordinary submit event is blocked while the previous request is unresolved');

  await evaluate('projectQA.receipt=' + JSON.stringify(wasReceived ? 'error' : 'missing') + ';' + checkButton + '.focus()');
  await enterBookingButton();
  await waitFor(postsExpression + '.length===1&&!' + checkButton + '.disabled', 'The explicit lookup returns and releases the control');
  const assertReceiptOnly = call => {
    assert.equal(new URL(call.url).pathname, bookingApiPath + '/receipt'); checks++;
    assert.deepEqual(call.body, { idempotencyKey: saved.idempotencyKey }); checks++;
  };
  assertReceiptOnly(await evaluate(postsExpression + '[0]'));
  check(await evaluate(storageExpression) === stored && await evaluate(currentSubmit + '.disabled&&projectQA.tracks.length===0'),
    'An unresolved receipt keeps the same handle and ordinary Send disabled, without a conversion');

  if (wasReceived) {
    check(!await evaluate(visibleReceiptControl(priorReceiptStart)), 'Transient lookup failure never offers to start a new request');
    await evaluate('projectQA.receipt="received";' + checkButton + '.focus()');
    await enterBookingButton();
    await waitFor(storageExpression + '===null&&' + visibleReceiptControl(priorReceiptStart), 'Receipt confirmation clears the handle');
    assertReceiptOnly(await evaluate(postsExpression + '[1]'));
    check(await evaluate(postsExpression + '.length===2&&projectQA.tracks.length===0&&' + currentSubmit + '.disabled') &&
      !await evaluate(visibleReceiptControl(priorReceiptCheck)) &&
      await evaluate(receiptControl(priorReceiptPanel) + '.querySelector("[role=status]").textContent.includes("received your previous request")'),
      'Confirming the original request leaves only the deliberate start action without a new request or conversion');
  } else {
    await waitFor(visibleReceiptControl(priorReceiptStart), 'A missing receipt offers a deliberate new request');
    check(await evaluate(visibleReceiptControl(priorReceiptCheck)), 'A missing receipt can still be checked again');
  }

  const callsBeforeStart = wasReceived ? 2 : 1;
  await evaluate(receiptControl(priorReceiptStart) + '.focus()');
  await enterBookingButton();
  await waitFor(storageExpression + '===null&&!' + currentSubmit + '.disabled', 'Starting new unlocks the ordinary form');
  check(await evaluate(postsExpression + '.length===' + callsBeforeStart +
    '&&projectQA.tracks.length===0&&document.querySelector("#project-booking-brief").value.includes("full game")'),
    'Starting new keeps current edits without submitting or tracking anything');
  if (wasReceived) return;

  await fill();
  await submit();
  await waitFor('projectQA.tracks.length===1&&' + storageExpression + '===null', 'A separately submitted request confirms normally');
  const newCalls = await evaluate(postsExpression);
  check(newCalls.length === 2 && new URL(newCalls[1].url).pathname === bookingApiPath + '/submissions' &&
    newCalls[1].body.idempotencyKey !== saved.idempotencyKey && newCalls[1].body.sportsCoverage === 'multi-date',
    'Only the later explicit Send creates one different request through the original coverage path');
}

async function auditExpiredReceiptHandle() {
  const key = JSON.stringify(bookingReceiptStorageKey);
  await evaluate('sessionStorage.setItem(' + key + ',JSON.stringify({idempotencyKey:crypto.randomUUID(),savedAt:Date.now()-86400001}))');
  await reloadBookingDocument(storageExpression + '===null&&!' + currentSubmit + '.disabled',
    'An expired saved receipt handle is discarded');
  check(!await evaluate(visibleReceiptControl(priorReceiptPanel)) &&
    await evaluate('projectQA.calls.length===1&&projectQA.calls[0].method==="GET"&&projectQA.tracks.length===0'),
    'An expired handle neither locks the form nor triggers lookup, submission or conversion');
}

async function shot(label,at='[data-project-booking]'){await evaluate(`document.querySelector(${JSON.stringify(at)}).scrollIntoView({block:'start',behavior:'instant'})`);const geometry=await evaluate(`({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,controls:[...document.querySelectorAll('[data-project-booking] input:not([name=website]),[data-project-booking] select,[data-project-booking] textarea,[data-project-booking] button')].filter(e=>e.getClientRects().length&&e.type!=='checkbox').map(e=>{let r=e.getBoundingClientRect();return{left:r.left,right:r.right,height:r.height}})})`);check(geometry.scrollWidth<=geometry.width+1,label+' no overflow');for(const c of geometry.controls)check(c.left>=-1&&c.right<=geometry.width+1&&c.height>=40,label+' usable control');await saveShot(label);}
async function saveShot(label){const image=await cdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});const name=path.join(runDir,label+'.png');writeFileSync(name,Buffer.from(image.data,'base64'));screenshots.push(name);}
try{
 const profile=path.join(runDir,'browser-profile');mkdirSync(profile,{recursive:true});browser=spawn(chromePath,['--headless=new','--remote-debugging-port=0','--remote-allow-origins=*','--user-data-dir='+profile,'--disable-gpu','--disable-extensions','--disable-background-networking','--disable-component-update','--no-first-run','--no-default-browser-check','about:blank'],{windowsHide:true,stdio:'ignore'});const portFile=path.join(profile,'DevToolsActivePort');for(let i=0;i<100&&!existsSync(portFile);i++)await sleep(100);check(existsSync(portFile),'owned Chrome started');const debug='http://127.0.0.1:'+readFileSync(portFile,'utf8').split('\n')[0],target=await fetch(debug+'/json/new?about:blank',{method:'PUT'}).then(r=>r.json());cdp=connect(target.webSocketDebuggerUrl);await cdp.send('Page.enable');await cdp.send('Page.bringToFront');await cdp.send('Runtime.enable');await cdp.send('Fetch.enable',{patterns:[{urlPattern:'*'}]});await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 cdp.on('Fetch.requestPaused', event => {
   const { request, requestId } = event;
   const url = new URL(request.url);
   const reportError = error => {
     if (!(error.code === -32602 && error.message === 'Invalid InterceptionId.')) interceptionErrors.push(error.message);
   };
   if (/\.(?:mp4|webm)(?:[?#]|$)/iu.test(request.url)) mediaRequests.push(request.url);
   const basketballApi = url.origin === publicApi && [measurementApiPath, bookingApiPath, bookingApiPath + '/submissions'].includes(url.pathname) && !url.search;
   if (useBasketballOrigin && ((url.origin === publicSite && request.method === 'GET') || basketballApi)) {
     fulfillBasketballFixture(event).catch(error => {
       reportError(error);
       void cdp.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(reportError);
     });
     return;
   }
   const allowed = url.origin === origin || request.url === 'about:blank' || url.protocol === 'data:';
   if (!allowed) blocked.push(request.url);
   if (url.pathname.includes('/api/')) networkApi.push(request.url);
   const action = allowed ? 'Fetch.continueRequest' : 'Fetch.failRequest';
   void cdp.send(action, allowed ? { requestId } : { requestId, errorReason: 'BlockedByClient' }).catch(reportError);
 });
 if (process.argv.includes('--brand-copy-only')) {
   for (const [width, height] of [[390, 844], [1440, 1000]]) {
     await navigate(width, '', height);
     const route = await anchorPoint('.client-route-grid a[data-project-type="Brand or business content"]', true);
     await clickPoint(route);
     await waitFor('location.hash==="#contact"&&document.querySelector("#project-booking-project_type")?.value==="Brand or business content"',
       'the Brand service card selects the matching inquiry type');
     const brandCopy = await evaluate(`(() => {
       const form = document.querySelector('[data-project-booking]');
       const label = selector => form.querySelector(selector)?.closest('label')?.querySelector('span')?.textContent;
       return { selected: form.elements.answer_project_type.value,
         title: form.querySelector('.booking-form-heading h3')?.textContent,
         intro: form.querySelector('.booking-form-heading p')?.textContent,
         projectTypeLabel: label('#project-booking-project_type'),
         briefLabel: label('#project-booking-brief'),
         briefPlaceholder: form.elements.answer_brief.placeholder,
         briefHelp: form.querySelector('#project-booking-brief-help')?.textContent,
         goalsLabel: label('#project-booking-goals'),
         bookingNote: form.querySelector('[data-booking-note]')?.textContent,
         submitLabel: form.querySelector('.form-submit')?.textContent };
     })()`);
     assert.deepEqual(brandCopy, {
       selected: 'Brand or business content',
       title: 'Tell us what your business needs',
       intro: 'Share what you are trying to improve, what you are doing now, and when you need help. We will follow up with a clear next step.',
       projectTypeLabel: 'What kind of support do you need? *',
       briefLabel: 'What do you need help with? *',
       briefPlaceholder: 'What are you trying to promote or improve, and what are you doing now?',
       briefHelp: 'A short description is enough to start.',
       goalsLabel: 'What would progress look like?',
       bookingNote: 'Sending an inquiry does not book a project or start a monthly agreement.',
       submitLabel: 'Send inquiry',
     }, 'the Brand route renders the business-specific inquiry copy'); checks++;
     await evaluate(`const type=document.querySelector('#project-booking-project_type');type.value='Sports or athlete';type.dispatchEvent(new Event('change',{bubbles:true}));`);
     check(await evaluate(`document.querySelector('.booking-form-heading h3').textContent==='Tell us about your project'&&document.querySelector('#project-booking-brief').closest('label').querySelector('span').textContent==='Describe exactly what you need *'&&document.querySelector('[data-booking-note]').textContent==='Your request starts the booking process. Coverage is confirmed after we agree on the details.'`),
       'switching away from Brand restores the server-published generic copy');
     await evaluate(`const type=document.querySelector('#project-booking-project_type');type.value='Brand or business content';type.dispatchEvent(new Event('change',{bubbles:true}));`);
     check(await evaluate(`document.querySelector('.booking-form-heading h3').textContent==='Tell us what your business needs'`),
       'switching back to Brand reapplies the business inquiry copy');
     check(await evaluate('projectQA.calls.length === 1 && projectQA.calls[0].method === "GET"'),
       'opening and changing the form performs no submission');
     await saveShot('brand-inquiry-' + width);
     await navigate(width, '?project=sports-business#contact', height, '/request/');
     const sportsBusinessCopy = await evaluate(`(() => {
       const form = document.querySelector('[data-project-booking]');
       const label = selector => form.querySelector(selector)?.closest('label')?.querySelector('span')?.textContent;
       return { selected: form.elements.answer_project_type.value,
         title: form.querySelector('.booking-form-heading h3')?.textContent,
         intro: form.querySelector('.booking-form-heading p')?.textContent,
         briefLabel: label('#project-booking-brief'),
         briefPlaceholder: form.elements.answer_brief.placeholder,
         goalsPlaceholder: form.elements.answer_goals.placeholder,
         deliverablesVisible: Boolean(form.querySelector('[name="answer_deliverables"]')) };
     })()`);
     assert.deepEqual(sportsBusinessCopy, {
       selected: 'Brand or business content',
       title: 'Tell us what your sports business needs',
       intro: 'Tell us what you run, what you are trying to improve, how you currently measure it, and when you need help. We will follow up with a clear next step.',
       briefLabel: 'What is happening in your sports business right now? *',
       briefPlaceholder: 'Tell us whether you run a training facility, club, league, or team; what you are trying to improve; and what you currently do to bring in or keep members.',
       goalsPlaceholder: 'For example, trial bookings, member sign-ups, renewals, sponsor interest, or a measure you already track.',
       deliverablesVisible: false,
     }, 'the sports-business route identifies the organization and recurring challenge without leading with a deliverables menu'); checks++;
     await saveShot('sports-business-inquiry-' + width);
     await cdp.send('Page.navigate', { url: origin + '/sports/' });
     await waitFor('location.pathname==="/sports/"&&document.querySelector(".sports-business-option a[href*=\\"sports-business\\"]")',
       'sports organizations have a distinct inquiry path from game coverage');
     check(await evaluate('document.querySelectorAll(".sports-booking-option").length === 3&&document.querySelector(".sports-business-prompt a")?.href.endsWith("/request/?project=sports-business#contact")'),
       'the hero and coverage options lead sports businesses to a separate inquiry route');
     await saveShot('sports-business-hero-' + width);
     await evaluate('document.querySelector(".sports-business-option").scrollIntoView({block:"center"})');
     await sleep(100);
     await saveShot('sports-business-cta-' + width);
   }
 } else {
 for (const width of [390, 1440]) {
   await cdp.send('Emulation.setDeviceMetricsOverride', { width, height: width < 500 ? 844 : 1000, deviceScaleFactor: 1, mobile: width < 500 });
   await cdp.send('Page.navigate', { url: origin + '/sports/' });
   await waitFor('location.pathname === "/sports/" && !location.hash && document.querySelector("#sports-heading")', 'Sports landing page loaded');
   await evaluate('document.fonts.ready.then(() => true)');
   const headingLayout = await evaluate(`(() => {
     const heading = document.querySelector('#sports-heading');
     const copy = heading.parentElement.getBoundingClientRect();
     const range = document.createRange(); range.selectNodeContents(heading);
     const lines = [...range.getClientRects()].map(({ left, right }) => ({ left, right }));
     return { viewport: innerWidth, left: Math.max(0, copy.left), right: Math.min(innerWidth, copy.right), fontSize: getComputedStyle(heading).fontSize, lines };
   })()`);
   check(headingLayout.lines.length > 0 && headingLayout.lines.every(line => line.left >= headingLayout.left - 1 && line.right <= headingLayout.right + 1), 'every Sports heading text fragment fits inside its hero ' + JSON.stringify(headingLayout));
   await shot('sports-opening-' + width, '.sports-opening');
   await cdp.send('Page.navigate', { url: origin + '/sports/#elgin-steelers-playoffs-film' });
   await waitFor('location.pathname === "/sports/" && document.querySelector("#elgin-steelers-playoffs-film")', 'Elgin film opened from its public link');
   const linkSelector = '#elgin-steelers-playoffs-film a[data-sports-film-inquiry]';
   check(await evaluate('document.querySelectorAll(' + JSON.stringify(linkSelector) + ').length === 1'), 'one inquiry link next to the Elgin film');
   const elginInquiry = await quoteLink(linkSelector, width, width < 500 ? 844 : 1000, 'single-game', { label: 'Request game coverage' });
   await followQuoteLink(elginInquiry, 'single-game');
   const compact = await evaluate(`(() => {
     const form = document.querySelector('[data-project-booking]');
     const details = form.querySelector('details.inquiry-extras');
     const inputs = [...form.querySelectorAll('[name^="answer_"]')];
     return { closed: details?.open === false,
       primary: inputs.filter(input => !details?.contains(input)).map(input => input.name),
       required: inputs.filter(input => input.required).map(input => ({ name: input.name, collapsed: details?.contains(input), rendered: input.getClientRects().length > 0 })),
       details: inputs.filter(input => details?.contains(input)).map(input => input.name),
       dateAndLocation: ['date_start', 'location'].every(id => { const input = document.getElementById('project-booking-' + id); return input?.getClientRects().length > 0 && !input.required; })
     };
   })()`);
   const requiredAnswers = ['answer_project_type', 'answer_brief', 'answer_name', 'answer_email', 'answer_team_name'];
   check(compact.closed, 'additional sports details start closed');
   assert.deepEqual([...compact.required.map(input => input.name)].sort(), [...requiredAnswers].sort(), 'all published required questions remain required'); checks++;
   check(compact.required.every(input => !input.collapsed && input.rendered), 'all required sports questions, including the owner question, are visible');
   assert.deepEqual([...compact.primary.slice(0, requiredAnswers.length)].sort(), [...requiredAnswers].sort(), 'published required questions come first'); checks++;
   check(compact.dateAndLocation, 'first date and location stay visible and optional');
   assert.deepEqual([...new Set(compact.details)].sort(), ['answer_date_end', 'answer_deliverables', 'answer_goals', 'answer_phone', 'answer_references', 'answer_time_start'], 'all other optional questions stay in the disclosure'); checks++;
   await shot('elgin-booking-' + width);
   await evaluate(`document.querySelector('[data-project-booking] details.inquiry-extras summary').click()`);
   check(await evaluate(`(() => { const details = document.querySelector('[data-project-booking] details.inquiry-extras'); return details.open && [...details.querySelectorAll('[name^="answer_"]')].every(input => input.getClientRects().length > 0 && !input.disabled); })()`), 'opening the disclosure restores access to every optional field');
   check(await evaluate('projectQA.calls.every(call => call.method === "GET")'), 'reviewing optional details does not submit');
 }
 for (const [width, height] of [[320, 640], [390, 844], [1440, 1000]]) await verifyProofQuoteLinks(width, height);
 await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
 for (const [width, height] of [[390, 844], [1440, 1000]]) await verifySportsCoverageOffers(width, height);
 for (const [width, height] of [[390, 844], [1440, 1000]]) await verifyPortfolioSportsOffers(width, height);
 await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
 await verifyHomeSportsQuote();
 await verifyDirectQuote();
 for (const [width, height] of [[320, 640], [390, 844], [1440, 1000]]) await verifyFootballCoverage(width, height);
 useBasketballOrigin = true;
 for (const [width, height] of [[320, 640], [390, 844], [1440, 1000]]) await verifyBasketballCoverage(width, height);
 await cdp.send('Page.navigate', {url: origin + '/sports/'});
 await waitFor('location.origin===' + JSON.stringify(origin) + '&&document.readyState==="complete"', 'The isolated live-origin scenarios are finished');
 useBasketballOrigin = false;
 for (const [width, height] of [[320, 640], [390, 844], [1440, 1000]]) await verifyElginWatch(width, height);
 await openSportsChoice(320,640,'single-game');
 const singleGame=await coverageFormState();
 check(singleGame.value===''&&singleGame.required&&singleGame.firstDate===''&&singleGame.lastDate===''&&
   singleGame.optionalLastDate&&singleGame.optionalReference&&singleGame.optionalDeliverables&&singleGame.referenceGuidance===''&&
   !singleGame.optionalOpen&&!singleGame.dateEndRequired&&singleGame.guidance.includes('which game and venue'),
   'One game keeps the compact form, with an empty required brief and dates unfilled');
 await fill();
 await evaluate('document.querySelector("#project-booking-team_name").value="Fixture team"');
 await submit();
 await waitFor('document.querySelector("[data-form-status]").textContent.includes("saved")',
   'The one-game test request is acknowledged without dates');
 const oneGameRequest=await evaluate('projectQA.calls.find(call=>call.method==="POST").body');
 check(oneGameRequest.sportsCoverage==='single-game'&&oneGameRequest.answers.project_type==='Sports or athlete'&&
   !Object.hasOwn(oneGameRequest.answers,'sportsCoverage')&&!Object.hasOwn(oneGameRequest.answers,'date_start'),
   'The one-game choice is separate request metadata even before the customer knows a date');
 check(!Object.hasOwn(oneGameRequest.answers,'references')&&!Object.hasOwn(oneGameRequest.answers,'deliverables'),
   'One-game bookings can leave the schedule link and deliverables blank');

 await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
 const contactAligned='(() => { const top=document.querySelector("#contact")?.getBoundingClientRect().top; return top>=-4&&top<Math.min(200,innerHeight/2); })()';
 for (const coverage of ['single-game','multi-date']) {
   await openSportsChoice(1440,1000,coverage);
   await waitFor(contactAligned+'&&location.hash==="#contact"&&!matchMedia("(prefers-reduced-motion: reduce)").matches',
     'Full-motion desktop begins at the dedicated booking section');
   check(await evaluate('location.search==="?project=sports&coverage='+coverage+'"&&projectQA.calls.every(call=>call.method==="GET")'),
     'The dedicated booking page retains the exact scope and reads the current schema');
 }
 await evaluate('history.back()');
 await waitFor('location.pathname==="/sports/"&&document.querySelector(".sports-nav .sports-book")',
   'Browser Back returns to Sports after visiting the form');
 const genericSportsLink=await quoteLink('.sports-nav .sports-book',1440,1000,null);
 await followQuoteLink(genericSportsLink,null);
 const genericSports=await coverageFormState();
 check(genericSports.guidance===''&&genericSports.referenceGuidance===''&&genericSports.optionalReference&&genericSports.optionalDeliverables&&
   await evaluate('projectQA.calls.every(call=>call.method==="GET")'),
   'The generic link keeps schedule and deliverables in optional details and performs no writes');
 await navigate(1440,'?project=sports#contact',1000);
 await waitFor('location.pathname==="/"&&location.search==="?project=sports"&&location.hash==="#contact"&&'+
   'document.querySelector("#project-booking-project_type")?.value==="Sports or athlete"&&'+contactAligned,
   'A direct legacy Sports link still reaches the home form in full motion');
 check(await evaluate('getComputedStyle(document.documentElement).scrollBehavior==="auto"'),
   'The legacy booking jump still skips the smooth scroll through the film stage');
 await evaluate('location.hash="#main"');
 await waitFor('location.hash==="#main"&&getComputedStyle(document.documentElement).scrollBehavior==="smooth"',
   'Other home anchors retain smooth scrolling in full motion');
 await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});

 await openSportsChoice(1440,1000,'multi-date');
 const multiDate=await coverageFormState();
 check(multiDate.value===''&&multiDate.required&&multiDate.firstDate===''&&multiDate.lastDate===''&&
   !multiDate.optionalLastDate&&!multiDate.optionalOpen&&!multiDate.dateEndRequired&&multiDate.datesTogether&&multiDate.datesAligned&&
   multiDate.guidance.includes('nonconsecutive dates')&&multiDate.guidance.includes('one game')&&multiDate.guidance.includes('dates are still being set'),
   'The league path keeps optional first and last dates together and explains nonconsecutive coverage');
 check(multiDate.label==='Describe exactly what you need *'&&multiDate.help==='Describe what needs to be filmed.'&&
   multiDate.describedBy.includes('project-booking-brief-help')&&multiDate.describedBy.includes('project-booking-brief-coverage-help'),
   'The brief associates both the published help and coverage guidance without overwriting either');
 check(!multiDate.optionalReference&&!multiDate.optionalDeliverables&&multiDate.scheduleThenDeliverables&&
   multiDate.referenceInputs===1&&!multiDate.referenceRequired&&multiDate.referenceType==='url'&&
   multiDate.referenceLabel==='Reference link'&&multiDate.deliverablesLabel==='Deliverables'&&multiDate.selectedDeliverables.length===0,
   'The paired dates and venue lead into the single published optional schedule and deliverable questions');
 check(multiDate.referenceGuidance==='Share a league or tournament schedule link if available.'&&
   multiDate.referenceDescribedBy.includes('project-booking-references-help')&&
   multiDate.referenceDescribedBy.includes('project-booking-references-coverage-help'),
   'Schedule guidance augments the owner’s question help for explicit league booking only');
 await shot('multi-date-booking-1440');
 await fill();
 await evaluate(`document.querySelector('#project-booking-team_name').value='Fixture league';
   document.querySelector('#project-booking-date_start').value='2027-01-10';
   document.querySelector('#project-booking-date_end').value='2027-03-14';
   document.querySelector('#project-booking-references').value=${JSON.stringify(fixtureScheduleLink)};
   document.querySelector('#project-booking-deliverables-0').click();
   document.querySelector('#project-booking-deliverables-2').click();
   const type=document.querySelector('#project-booking-project_type');
   type.value='Wedding or milestone';type.dispatchEvent(new Event('change',{bubbles:true}));`);
 const nonSportsAfterEdit=await coverageFormState();
 check(nonSportsAfterEdit.guidance===''&&nonSportsAfterEdit.describedBy.length===1&&
   nonSportsAfterEdit.referenceGuidance===''&&nonSportsAfterEdit.referenceDescribedBy.join()==='project-booking-references-help'&&
   nonSportsAfterEdit.value.includes('Capture the full game')&&nonSportsAfterEdit.firstDate==='2027-01-10'&&
   nonSportsAfterEdit.lastDate==='2027-03-14'&&nonSportsAfterEdit.referenceValue===fixtureScheduleLink,
   'Changing project type removes league guidance while preserving the entered dates, brief and schedule');
 assert.deepEqual(nonSportsAfterEdit.selectedDeliverables,['Film','Social clips']); checks++;
 await evaluate(`const type=document.querySelector('#project-booking-project_type');
   type.value='Sports or athlete';type.dispatchEvent(new Event('change',{bubbles:true}));`);
 const backToSports=await coverageFormState();
 check(backToSports.datesTogether&&backToSports.value===nonSportsAfterEdit.value&&backToSports.lastDate===nonSportsAfterEdit.lastDate&&
   backToSports.referenceValue===fixtureScheduleLink&&backToSports.selectedDeliverables.join()===nonSportsAfterEdit.selectedDeliverables.join()&&
   !backToSports.optionalReference&&!backToSports.optionalDeliverables&&backToSports.referenceGuidance===multiDate.referenceGuidance,
   'Returning to Sports restores the selected league layout without resetting edited answers');
 await evaluate(`document.querySelector('#project-booking-date_end').value='2027-01-01';`);
 await submit();
 check(await evaluate('projectQA.calls.every(call=>call.method==="GET")'),'An end date before the first date remains invalid');
 await evaluate(`const end=document.querySelector('#project-booking-date_end');
   end.value='2027-03-14';end.dispatchEvent(new Event('input',{bubbles:true}));`);
 await submit();
 await waitFor('document.querySelector("[data-form-status]").textContent.includes("request is saved")','Multi-date synthetic form gets its normal receipt');
 const leagueRequest=await evaluate('projectQA.calls.find(call=>call.method==="POST").body');
 assert.deepEqual(Object.keys(leagueRequest).sort(),['answers','attribution','formDigest','formId','formVersion','idempotencyKey','sportsCoverage','startedAt','website']); checks++;
 check(leagueRequest.sportsCoverage==='multi-date','The explicit multi-date request carries the chosen coverage alongside its actual dates');
 assert.deepEqual(leagueRequest.answers,{project_type:'Sports or athlete',brief:nonSportsAfterEdit.value,
   date_start:'2027-01-10',date_end:'2027-03-14',name:'Fixture Client',email:'fixture@example.invalid',team_name:'Fixture league',
   references:fixtureScheduleLink,deliverables:['Film','Social clips']}); checks++;
 assert.deepEqual(leagueRequest.attribution,{campaignTag:'pf_campaign_123',utmSource:'instagram',landingUrl:'https://chicagoshots.com/'}); checks++;

 await openSportsChoice(390,844,'multi-date');
 await shot('multi-date-booking-390');
 await fill();
 await evaluate('document.querySelector("#project-booking-team_name").value="Fixture league"');
 await submit('timeout');
 await waitFor('document.querySelector(".form-submit").textContent==="Check original request"',
   'An uncertain multi-date request keeps its original attempt');
 const noDatesRequest=await evaluate('projectQA.calls.find(call=>call.method==="POST").body');
 check(noDatesRequest.sportsCoverage==='multi-date'&&
   !Object.hasOwn(noDatesRequest.answers,'date_start')&&!Object.hasOwn(noDatesRequest.answers,'date_end')&&
   !Object.hasOwn(noDatesRequest.answers,'references')&&!Object.hasOwn(noDatesRequest.answers,'deliverables'),
   'A league request preserves its coverage choice even with no dates, schedule link or deliverables');
 await evaluate(`const projectType=document.querySelector('#project-booking-project_type');
   projectType.value='Wedding or milestone';projectType.dispatchEvent(new Event('change',{bubbles:true}));`);
 await submit();
 await waitFor('document.querySelector("[data-form-status]").textContent.includes("newer edits")',
   'Checking receipt keeps the newer non-Sports project edit');
 const exactRetries=await evaluate('projectQA.calls.filter(call=>call.method==="POST").map(call=>call.body)');
 assert.deepEqual(exactRetries,[noDatesRequest,noDatesRequest]); checks++;
 check(await evaluate('projectQA.tracks.length===1'),
   'Exact retry acknowledges the original request once and adds no separate conversion');
 await submit();
 await waitFor('projectQA.calls.filter(call=>call.method==="POST").length===3&&projectQA.tracks.length===2',
   'Sending the edited wedding requires its own explicit submission');
 const changedProject=await evaluate('projectQA.calls.filter(call=>call.method==="POST").at(-1).body');
 check(changedProject.answers.project_type==='Wedding or milestone'&&
   !Object.hasOwn(changedProject,'sportsCoverage')&&changedProject.idempotencyKey!==noDatesRequest.idempotencyKey,
   'The new non-Sports request omits coverage from its old Sports link');

 for(const query of ['?project=sports&coverage=unknown','?project=sports&coverage=single-game&coverage=multi-date',
   '?project=sports&project=wedding&coverage=multi-date','?project=wedding&coverage=multi-date']){
   await navigate(390,query+'#contact');
   check((await coverageFormState()).guidance===''&&await evaluate('projectQA.calls.every(call=>call.method==="GET")'),
     'Unknown, ambiguous and non-Sports links leave the form neutral without doing any writes');
   await fill();
   await submit();
   await waitFor('projectQA.calls.filter(call=>call.method==="POST").length===1&&projectQA.tracks.length===1',
     'The neutral test request remains usable');
   check(await evaluate('!Object.hasOwn(projectQA.calls.find(call=>call.method==="POST").body,"sportsCoverage")'),
     'Invalid coverage links never add request metadata, even when the customer selects Sports');
 }

 await cdp.send('Page.navigate',{url:origin+'/?qa=hold&project=sports&coverage=multi-date#contact'});
 await waitFor('window.projectQA?.ready&&projectQA.release','Optional dates use the currently published fields');
 await evaluate(`projectQA.schema.fields=projectQA.schema.fields.filter(field=>field.role!=='dateEnd').map(field=>
   field.role==='reference' ? {...field,type:'textarea',label:'References, examples or useful links'} : field);
   projectQA.release();`);
 await waitFor('!document.querySelector(".form-submit").disabled','Form loads without a published last date');
 const noLastDate=await coverageFormState();
 check(noLastDate.lastDate===null&&noLastDate.guidance.includes('nonconsecutive dates')&&
   noLastDate.referenceType==='textarea'&&noLastDate.referenceLabel==='References, examples or useful links'&&
   !noLastDate.optionalReference&&noLastDate.referenceGuidance===multiDate.referenceGuidance,
   'The live-like textarea stays optional and promoted without inventing a removed date field');
 check(await evaluate('document.querySelector("#project-booking-references").rows===2'),
   'The existing multiline field uses two visible rows in league booking');
 await fill();
 const scheduleWithNotes = fixtureScheduleLink+'\nPool assignments and finals schedule';
 await evaluate('document.querySelector("#project-booking-references").value='+JSON.stringify(scheduleWithNotes));
 await submit();
 await waitFor(postsExpression+'.length===1&&projectQA.tracks.length===1','The live-like reference textarea can be submitted');
 const textareaRequest=await evaluate(postsExpression+'.at(-1).body');
 check(textareaRequest.answers.references===scheduleWithNotes&&textareaRequest.sportsCoverage==='multi-date'&&
   !Object.hasOwn(textareaRequest.answers,'deliverables')&&!Object.hasOwn(textareaRequest.answers,'date_end'),
   'The existing reference slot preserves both lines without sending empty or removed optional fields');

 await navigate(390, '?project=wedding#contact');
 check(await evaluate('document.querySelector("#project-booking-project_type").value === "Wedding or milestone" && document.querySelector("[data-project-booking] details.inquiry-extras")?.open === false'), 'wedding booking keeps its selection and collapses optional details');
 const weddingOrder = await evaluate(`[...new Set([...document.querySelectorAll('[data-project-booking] [name^="answer_"]')].map(input => input.name))]`);
 assert.deepEqual(weddingOrder, ['answer_project_type', 'answer_brief', 'answer_name', 'answer_email', 'answer_goals', 'answer_deliverables', 'answer_date_start', 'answer_date_end', 'answer_time_start', 'answer_location', 'answer_references', 'answer_phone'], 'wedding required questions precede optional questions, preserving order within each group'); checks++;

 await navigate(390, '?project=brand#contact', 844, requestPath);
 const brandPrimary = await evaluate(`(() => {
   const form = document.querySelector('[data-project-booking]');
   const details = form.querySelector('details.booking-optional-details');
   const fields = [...form.querySelectorAll('[name^="answer_"]')];
   return { selected: form.elements.answer_project_type.value, closed: details?.open === false,
      title: form.querySelector('.booking-form-heading h3')?.textContent,
      intro: form.querySelector('.booking-form-heading p')?.textContent,
      projectTypeLabel: form.elements.answer_project_type.closest('label')?.querySelector('span')?.textContent,
      briefLabel: form.elements.answer_brief.closest('label')?.querySelector('span')?.textContent,
      briefPlaceholder: form.elements.answer_brief.placeholder,
      goalsLabel: form.elements.answer_goals.closest('label')?.querySelector('span')?.textContent,
      submitLabel: form.querySelector('.form-submit')?.textContent,
     primary: fields.filter(field => !details?.contains(field)).map(field => field.name),
     hiddenRequired: fields.some(field => field.required && details?.contains(field)) };
 })()`);
 assert.deepEqual(brandPrimary, {
   selected: 'Brand or business content', closed: true,
   title: 'Tell us what your business needs',
   intro: 'Share what you are trying to improve, what you are doing now, and when you need help. We will follow up with a clear next step.',
   projectTypeLabel: 'What kind of support do you need? *',
   briefLabel: 'What do you need help with? *',
   briefPlaceholder: 'What are you trying to promote or improve, and what are you doing now?',
   goalsLabel: 'What would progress look like?',
   submitLabel: 'Send inquiry',
   primary: ['answer_project_type', 'answer_brief', 'answer_name', 'answer_email'], hiddenRequired: false,
 }, 'the focused Brand request presents all required questions and leaves optional details collapsed'); checks++;
 await evaluate(`const type=document.querySelector('#project-booking-project_type');type.value='Sports or athlete';type.dispatchEvent(new Event('change',{bubbles:true}));`);
 check(await evaluate(`document.querySelector('.booking-form-heading h3').textContent==='Tell us about your project'&&document.querySelector('#project-booking-brief').closest('label').querySelector('span').textContent==='Describe exactly what you need *'`),
   'Changing away from Brand restores the owner-published copy');
 await evaluate(`const type=document.querySelector('#project-booking-project_type');type.value='Brand or business content';type.dispatchEvent(new Event('change',{bubbles:true}));`);
 check(await evaluate(`document.querySelector('.booking-form-heading h3').textContent==='Tell us what your business needs'`),
   'Changing back to Brand restores the business inquiry copy');
 await evaluate(`
   const form = document.querySelector('[data-project-booking]');
   form.elements.answer_brief.value = 'Film the new collection and deliver a short product edit.';
   form.elements.answer_name.value = 'Fixture buyer';
   form.elements.answer_email.value = 'fixture@example.invalid';
   const details = form.querySelector('details.booking-optional-details');
   details.open = true;
   form.elements.answer_references.value = 'broken link';
   details.open = false;
 `);
 await submit();
 check(await evaluate('document.querySelector("details.booking-optional-details").open && document.activeElement.id === "project-booking-references" && '+postsExpression+'.length===0'),
   'an invalid optional answer reveals and focuses its own control before any send');
 await evaluate(`
   const form = document.querySelector('[data-project-booking]');
   form.elements.answer_references.value = 'https://example.invalid/brand-reference';
   form.elements.answer_references.dispatchEvent(new Event('input', { bubbles: true }));
   form.querySelector('details.booking-optional-details').open = false;
 `);
 await submit();
 await waitFor(postsExpression+'.length === 1 && projectQA.tracks.length === 1', 'a valid collapsed Brand answer can be submitted');
 const brandRequest = await evaluate(postsExpression+'[0].body');
 assert.deepEqual(brandRequest.answers, {
   project_type: 'Brand or business content', brief: 'Film the new collection and deliver a short product edit.',
   name: 'Fixture buyer', email: 'fixture@example.invalid', references: 'https://example.invalid/brand-reference',
 }, 'the disclosure keeps entered answers and omits the untouched optional questions'); checks++;
 check(!Object.hasOwn(brandRequest, 'sportsCoverage'), 'the Brand request remains outside the Sports coverage workflow');

 for(const [width,height] of [[320,640],[390,844],[1440,1000]]){await sportsBookingFromOpening(width,height);check(await evaluate('document.querySelectorAll("form").length===1&&!document.querySelector("dialog.quick-booking")'),'one form no call modal');check(await evaluate('document.querySelector("#project-booking-project_type").value==="Sports or athlete"'),'sports semantic preselection');await shot('form-'+width);await submit();check(await evaluate('projectQA.calls.filter(c=>c.method==="POST").length===0'),'required answers block send');await fill();await evaluate(`document.querySelector('#project-booking-team_name').value='Fixture team';document.querySelector('[data-project-booking] details.inquiry-extras summary').click();document.querySelector('#project-booking-deliverables-0').click();document.querySelector('#project-booking-deliverables-1').click()`);await submit();await waitFor('document.querySelector("[data-form-status]").textContent.includes("request is saved")','real receipt acknowledgment');const payload=await evaluate('projectQA.calls.find(c=>c.method==="POST").body');check(payload.answers.deliverables.length===2&&payload.answers.project_type==='Sports or athlete','typed multiselect and service delivered');check(!Object.hasOwn(payload,'sportsCoverage'),'ordinary Sports booking does not infer a coverage choice');check(payload.attribution.campaignTag==='pf_campaign_123'&&payload.attribution.utmSource==='instagram','campaign identity retained');check(await evaluate('document.querySelector("#project-booking-brief").value===""&&projectQA.tracks.length===1'),'only acknowledged request clears answers and tracks');check(await evaluate('!projectQA.calls.some(c=>c.url.includes("/inquiries")||c.url.includes("quick-booking"))'),'no legacy or call double send');await shot('received-'+width,'[data-form-status]');}
 for(const failure of['timeout','view']){await navigate(390);await fill();await submit(failure);await waitFor('document.querySelector(".form-submit").textContent==="Check original request"','unknown outcome stays original');const original=await evaluate('projectQA.calls.find(c=>c.method==="POST").body');await evaluate(`document.querySelector('#project-booking-brief').value='Newer edit that must stay local while original is checked'`);await submit();await waitFor('document.querySelector("[data-form-status]").textContent.includes("newer edits")','exact retry preserves newer edits');assert.deepEqual(await evaluate('projectQA.calls.filter(c=>c.method==="POST").map(c=>c.body)'),[original,original]);checks++;check(await evaluate('document.querySelector("#project-booking-brief").value.startsWith("Newer edit")'),'newer edits retained');}
 await navigate(390);await fill();await evaluate(`document.querySelector('[data-show-project="wedding"]').click()`);await waitFor('document.querySelector("[data-stage-screen]").open','real cinema opened');await evaluate(`document.querySelector('[data-cinema-inquiry]').click()`);await waitFor('!document.querySelector("[data-stage-screen]").open','film handoff closes cinema');check(await evaluate('document.querySelector("#project-booking-project_type").value==="Wedding or milestone"&&document.querySelector("#project-booking-brief").value.includes("full game")&&document.activeElement.id==="contact"'),'film handoff preserves brief and semantic selection without reload');
 await auditExpiredBooking(390,844,true);
 await auditExpiredBooking(1440,1000,false);
 await auditDeliveredReplay();
 await auditRequestReceiptRecovery(390,true);
 await auditRequestReceiptRecovery(1440,false);
 await auditExpiredReceiptHandle();
 await navigate(390);await fill();await submit('input');await waitFor('document.querySelector("[data-form-status]").textContent.includes("Check your answers")','preclaim validation editable');check(await evaluate('!document.querySelector("#project-booking-brief").disabled&&document.querySelector("#project-booking-brief").value.includes("full game")'),'invalid submission keeps answers');
 await navigate(390);await fill();await submit('conflict');await waitFor('document.querySelector(".form-submit").disabled&&[...document.querySelectorAll("button")].some(e=>e.textContent==="Review updated questions")','stale schema requires explicit review');await evaluate(`projectQA.schema.version=2;projectQA.schema.digest='e'.repeat(64);projectQA.schema.fields.unshift({id:'approval',type:'checkbox',label:'Owner custom approval',help:'A required published question',placeholder:'',required:true,visible:true,options:[]});[...document.querySelectorAll('button')].find(e=>e.textContent==='Review updated questions').click()`);await waitFor('document.querySelector("#project-booking-approval")&&!document.querySelector(".form-submit").disabled','owner custom field loaded');check(await evaluate('document.querySelector("#project-booking-brief").value.includes("full game")'),'schema refresh preserves common answers');await submit();check(await evaluate('projectQA.calls.filter(c=>c.method==="POST").length===1'),'required owner question cannot be bypassed');await evaluate(`document.querySelector('#project-booking-approval').click()`);await submit();await waitFor('projectQA.calls.filter(c=>c.method==="POST").length===2&&document.querySelector("[data-form-status]").textContent.includes("saved")','custom answer submitted');check(await evaluate('projectQA.calls.filter(c=>c.method==="POST")[1].body.answers.approval===true'),'typed owner answer');
 await navigate(390);await evaluate(`projectQA.controller.destroy();projectQA.mode='error';projectQA.controller=projectQA.mount()`);await waitFor('document.querySelector(".booking-schema-status").textContent.includes("couldn’t load")','config error visible');check(await evaluate('document.querySelector(".form-submit").disabled'),'schema failure cannot use legacy endpoint');await evaluate(`projectQA.mode='ready';[...document.querySelectorAll('button')].find(e=>e.textContent==='Retry loading the form').click()`);await waitFor('!document.querySelector(".form-submit").disabled','explicit config recovery');
 await evaluate(`projectQA.controller.destroy();projectQA.mode='paused';projectQA.controller=projectQA.mount()`);await waitFor('document.querySelector(".booking-schema-status").textContent.includes("paused")','paused form honest');check(await evaluate('document.querySelector(".form-submit").disabled'),'paused cannot submit');
 await cdp.send('Page.navigate',{url:origin+'/?qa=hold'});await waitFor('projectQA?.ready&&projectQA.release','held initial schema pending');await evaluate(`document.querySelector('[name=message]').value='Typed during form loading';document.querySelector('[name=message]').focus();projectQA.schema.fields=projectQA.schema.fields.filter(f=>f.role!=='projectType');projectQA.release()`);await waitFor('!document.querySelector(".form-submit").disabled','held schema resolution');check(await evaluate('document.querySelector("#project-booking-brief").value==="Typed during form loading"&&document.activeElement.id==="project-booking-brief"'),'held hydration preserves current text and focus');await evaluate(`document.querySelector('[data-project-booking]').dispatchEvent(new CustomEvent('chicagoshots:project-select',{detail:{projectType:'Sports or athlete'}}))`);check(await evaluate('!document.querySelector("#project-booking-project_type")'),'owner removed service remains safe');await evaluate(`document.querySelector('[data-show-project="wedding"]').click()`);await waitFor('document.querySelector("[data-stage-screen]").open','cinema opens without service field');await evaluate(`document.querySelector('[data-cinema-inquiry]').click()`);await waitFor('!document.querySelector("[data-stage-screen]").open','missing service field still routes to form');check(await evaluate('document.querySelector("#project-booking-brief").value==="Typed during form loading"'),'owner removed field cannot make film CTA reload and lose brief');
 await navigate(390);await fill();await evaluate(`projectQA.controller.destroy();projectQA.mode='ready';projectQA.controller=projectQA.mount(false)`);await waitFor('!document.querySelector(".form-submit").disabled','local preview ready');await fill();await submit();await waitFor('document.querySelector("[data-form-status]").textContent.includes("not sent")','local preview truthful');check(await evaluate('projectQA.calls.filter(c=>c.method==="POST").length===0'),'local preview never submits');
 check(networkApi.length===0,'no real API request left fixture');check(blocked.every(u=>/^https:\/\/fonts\.(?:googleapis|gstatic)\.com\//.test(u)),'all outside requests blocked');assert.deepEqual(cdp.errors,[]);checks++;assert.deepEqual(interceptionErrors,[]);checks++;
 }
 const summary={ok:true,suite:'project-booking-browser',checks,viewports:process.argv.includes('--brand-copy-only')?[390,1440]:[320,390,1440],noRealSubmissions:true,screenshots,artifacts:runDir};writeFileSync(path.join(runDir,'summary.json'),JSON.stringify(summary,null,2));console.log(JSON.stringify(summary));
}finally{cdp?.close();browser?.kill();await new Promise(r=>server.close(r));}
