import { readFile, writeFile, mkdir, copyFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { createHash } from 'node:crypto';

import {patchVelaSource} from './build/vela-patches.mjs';
import {serviceWorkerSource} from './build/service-worker.mjs';
const root = path.dirname(fileURLToPath(import.meta.url));
const source = path.join(root, 'prototype');
const vela = path.join(root, 'node_modules/@luxalgo/vela');
await mkdir(path.join(source, 'vendor'), {recursive:true});
await build({stdin:{contents:"export {argon2id} from 'hash-wasm';",resolveDir:root},bundle:true,format:'esm',minify:true,outfile:path.join(source,'vendor/argon2.js')});
await copyFile(path.join(root,'node_modules/hash-wasm/LICENSE'),path.join(source,'vendor/HASH-WASM-LICENSE.txt'));
for (const [from,to] of [['LICENSE','VELA-LICENSE.txt'],['NOTICE','VELA-NOTICE.txt']]) await copyFile(path.join(vela,from),path.join(source,'vendor',to));
await build({stdin:{contents:`import * as core from '@luxalgo/vela'; import * as plugin from '@luxalgo/vela/plugin'; import * as workspace from '@luxalgo/vela/workspace';
import {registerExtraDrawingTools,EXTRA_TOOL_CATALOG} from './prototype/vela-extra-tools.js';
import {registerContentTools,installContentTools,CONTENT_TOOL_CATALOG} from './prototype/vela-content-tools.js';
import {registerAnalysisTools,installAnalysisData,ANALYSIS_TOOL_CATALOG} from './prototype/vela-analysis-tools.js';
import {registerRangeAI,RANGE_AI_CATALOG} from './prototype/vela-range-ai.js';
import {registerAlertTool,ALERT_TOOL_CATALOG} from './prototype/vela-alert-tool.js';
import {registerCommunityIndicators} from './prototype/vela-community-indicators.js';
globalThis.Vela={...core,...plugin,...workspace}; registerExtraDrawingTools();registerContentTools();registerAnalysisTools();registerAlertTool();registerRangeAI();registerCommunityIndicators();
globalThis.VelaExtras={catalog:[...EXTRA_TOOL_CATALOG,...CONTENT_TOOL_CATALOG,...ANALYSIS_TOOL_CATALOG,...ALERT_TOOL_CATALOG,...RANGE_AI_CATALOG],remaining:[]};
globalThis.VelaContent={installContentTools};globalThis.VelaAnalysis={installAnalysisData};`,resolveDir:root,loader:'js'},plugins:[{name:'vela-interaction-fixes',setup(b){b.onLoad({filter:/chunk-TE7NAILP\.js$/},async a=>({contents:patchVelaSource(await readFile(a.path,'utf8')),loader:'js'}));}}],bundle:true,minify:true,format:'iife',target:'es2022',outfile:path.join(source,'vendor/vela.global.min.js'),legalComments:'inline'});
const locale = await readFile(path.join(vela,'dist/locales/zh-Hans.js'),'utf8');
await writeFile(path.join(source,'vendor/vela-zh-cn.js'),`(() => {\n${locale.replace(/export \{ zh_Hans_default2 as default \};/, 'globalThis.Vela.registerLocale(zhHans);')}\n})();`);
const catalog = JSON.parse(await readFile(path.join(root,'docs/dmcharts-drawing-catalog.json'),'utf8'));
await writeFile(path.join(source,'tool-catalog.js'),`// Verified against @luxalgo/vela 0.11.0; see docs/dmcharts-drawing-catalog.json.\nexport const TOOL_CATALOG = ${JSON.stringify(catalog.coreTools.map(({type,label,labelZh,group,groupZh})=>({type,label,labelZh,group,groupZh})))};\n`);
let html = await readFile(path.join(source,'index.html'),'utf8');
for (const name of ['style.css','layout.css','vela-host.css','vela-content-tools.css','settings.css','account.css']) {const css=await readFile(path.join(source,name),'utf8');html=html.replace(`<link rel="stylesheet" href="./${name}" />`,()=>`<style>${css}</style>`);}
for (const name of ['vela.global.min.js','vela-zh-cn.js']) {const js=await readFile(path.join(source,'vendor',name),'utf8');html=html.replace(`<script src="./vendor/${name}"></script>`,()=>`<script>${js.replace(/<\/script/gi,'<\\/script')}</script>`);}
const result=await build({entryPoints:[path.join(source,'account-bootstrap.js')],bundle:true,write:false,format:'esm',target:'es2022',external:['./mobile-native.js']});
html=html.replace('<script type="module" src="./account-bootstrap.js"></script>',()=>`<script type="module">${result.outputFiles[0].text.replace(/<\/script/gi,'<\\/script')}</script>`).replace('href="./" aria-label="观澜工作台"','href="#" aria-label="观澜工作台"');
const notice=await readFile(path.join(vela,'NOTICE'),'utf8');const license=await readFile(path.join(vela,'LICENSE'),'utf8');
html=html.replace('</body>',()=>`<!-- Bundled third-party license and attribution --><template id="vela-license">${license.replace(/&/g,'&amp;').replace(/</g,'&lt;')}</template><template id="vela-notice">${notice}</template></body>`);
const output=path.join(root,'Guanlan.html');await writeFile(output,html);console.log(`已生成：${output}`);

const offlineFiles=[];
async function collect(directory,prefix=''){for(const item of await readdir(directory,{withFileTypes:true})){const rel=`${prefix}${item.name}`;if(item.isDirectory())await collect(path.join(directory,item.name),`${rel}/`);else if(/\.(js|css|html|svg|png|webmanifest)$/.test(item.name)&&item.name!=='sw.js')offlineFiles.push(rel);}}
await collect(source);
const hash=createHash('sha256');for(const file of offlineFiles.sort())hash.update(await readFile(path.join(source,file)));
const cacheName=`guanlan-app-${hash.digest('hex').slice(0,16)}`;
await writeFile(path.join(source,'sw.js'),serviceWorkerSource(cacheName,offlineFiles.map(f=>'./'+f)));
