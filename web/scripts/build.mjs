import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dest = process.env.INVOICEBOX_OUTPUT_DIR ? path.resolve(process.env.INVOICEBOX_OUTPUT_DIR) : path.join(root, 'dist');
const modules = path.join(root, 'node_modules');
const version = (await readFile(path.join(root, 'VERSION'), 'utf8')).trim();
if (!/^\d{4}\.\d{2}\.\d{2}\.\d+$/.test(version)) throw new Error('无效的网页版版本号');
const baseline = await readFile(path.join(root, 'vendor/site-2026.11.05.1.js'));
const hash = createHash('sha256').update(baseline).digest('hex');
if (hash !== '0e3a116795ed38508ffadf9d344198a5b3b98febe9a845075cab81aec9bc2acd') {
  throw new Error('发布包校验失败，停止构建。请检查基线版本。');
}
let app = baseline.toString('utf8');
function replaceOnce(before, after) {
  const first = app.indexOf(before);
  if (first < 0 || app.indexOf(before, first + before.length) !== -1) {
    throw new Error(`无法安全定位构建补丁: ${before.slice(0, 90)}`);
  }
  app = app.slice(0, first) + after + app.slice(first + before.length);
}
function replaceExpected(before, after, count) {
  const found = app.split(before).length - 1;
  if (found !== count) throw new Error(`构建补丁数量不匹配: ${before.slice(0, 70)} (${found}/${count})`);
  app = app.split(before).join(after);
}
const start = app.indexOf('function gV(e){');
const end = app.indexOf('function _V(e){', start);
if (start < 0 || end < 0 || app.indexOf('function gV(e){', start + 1) !== -1) throw new Error('无法安全定位匹配函数');
app = app.slice(0, start) + 'function gV(e){return resolveAssociations(e)}' + app.slice(end);
replaceOnce('function _V(e){e=gV(e);', 'function _V(e){e=gV(selectInvoiceCopies(e,ibDuplicateChoices.value).active);');
replaceOnce('bd({setup(){let e=', 'const ibDuplicateChoices=Dn(new Map());bd({setup(){let e=');
replaceOnce('try{let e=``;for(let n=1;n<=Math.min(t.numPages,3);n++)', 'try{let e=``,numbers=new Set();for(let n=1;n<=Math.min(t.numPages,3);n++)');
replaceOnce('getTextContent(),i=[];for(let e of r.items.filter(e=>e.str))', 'getTextContent(),i=[];const number=positionedInvoiceNumber(r.items.filter(item=>item.str).map(item=>({text:item.str,x:item.transform[4],y:item.transform[5],w:item.width,h:item.height})));if(number)numbers.add(number);for(let e of r.items.filter(e=>e.str))');
replaceOnce('if(e.trim().length>=30)return e;', 'const number=numbers.size===1?[...numbers][0]:``;if(e.trim().length>=30)return {text:e,number};');
replaceOnce('viewport:r}).promise,e+`\n`+await DV(i)}finally', 'viewport:r}).promise,{text:e+`\n`+await DV(i),number}}finally');
replaceOnce('return{text:i,objects:a}}async function AV', 'let number=positionedInvoiceNumber(a);if(!number){try{number=await readOfdQrNumber(t,r,decodeQr)}catch{}}return{text:i,objects:a,number}}async function AV');
replaceOnce('let n=``,r=null;try{if(t===`pdf`)n=await OV(e);else if(t===`ofd`){let t=await kV(e);n=t.text,r=kg(t.objects)}', 'let n=``,r=null,number=``;try{if(t===`pdf`){const parsed=await OV(e);n=parsed.text;number=parsed.number}else if(t===`ofd`){let t=await kV(e);n=t.text;r=kg(t.objects);number=t.number}');
replaceOnce('invoice_number:n.match(', 'invoice_number:number||n.match(');
// The production shortcut used MediaBox for ordinary invoices. Some providers
// place a landscape CropBox on a portrait MediaBox, causing a false 90° turn.
replaceOnce('if(hV(t)!==`expense`||t.category!==`机票`&&t.category!==`住宿`)return(await e.embedPdf(n,n.getPageIndices())).map(e=>({width:e.width,height:e.height,draw:(t,n)=>t.drawPage(e,n)}));', '');
replaceOnce('let a=r.map(e=>{let t=e.getCropBox(),n=e.getMediaBox(),r=Math.max(t.x,n.x),i=Math.max(t.y,n.y),a=Math.min(t.x+t.width,n.x+n.width),o=Math.min(t.y+t.height,n.y+n.height);return a>r&&o>i?{left:r,bottom:i,right:a,top:o}:{left:n.x,bottom:n.y,right:n.x+n.width,top:n.y+n.height}});', 'let a=r.map(visiblePageBox);');
replaceOnce('return(await e.embedPages(r,a)).map((e,t)=>{let n=(r[t].getRotation().angle%360+360)%360,i=n===90||n===270;return{width:i?e.height:e.width,height:i?e.width:e.height,sourceWidth:e.width,sourceHeight:e.height,rotation:n,draw:(t,n)=>t.drawPage(e,n)}})', 'return(await e.embedPages(r,a)).map((e,t)=>embeddedPageGeometry(e,r[t]))');
replaceOnce('async function MV(e,t,n=1200,r=`png`){', 'async function MV(e,t,n=1200,r=`png`,ibOptions={}){');
const ofdStart = app.indexOf('if(a===`ofd`){let t=await xB(i);', app.indexOf('async function MV('));
const ofdEnd = app.indexOf('return[await NV(e,i,a===`jpg`||a===`jpeg`)]}', ofdStart);
if (ofdStart < 0 || ofdEnd < 0) throw new Error('无法安全定位 OFD 渲染入口');
app = app.slice(0, ofdStart) + `if(a===\`ofd\`){
  const record=t, doc=await xB(i), pageCount=TB(doc), output=[];
  if(!pageCount)throw Error(\`OFD 文件没有可打印页面\`);
  for(let pageIndex=0;pageIndex<pageCount;pageIndex++){
    let pageDpi=n;
    if(ibOptions.adaptive)try{
      const page=doc.document.pages.page[pageIndex], xml=Kz(await doc.readFile(_B(doc.node.docBody.docRoot,page.baseLoc))), box=Qz.from(xml.area.physicalBox);
      const special=hV(record)===\`expense\`&&xV.has(record.category);
      pageDpi=sourceDpiForPrint(box.width,box.height,n,{special,preferPortrait:record.category===\`机票\`||record.category===\`住宿\`});
    }catch(error){console.warn(\`无法计算 OFD 页面尺寸，使用默认精度\`)}
    const key=record.hash?record.hash+':'+pageIndex+':'+pageDpi+':'+r:'';
    let blob=key?ofdBlobCache.get(key):undefined;
    if(!blob){
      const canvas=document.createElement(\`canvas\`);
      const render=async dpi=>{canvas.width=canvas.height=0;await wB(doc,pageIndex,canvas,{dpi});return await ofdCanvasBlob(canvas,r)};
      let fallback=false;
      try{
        blob=await render(pageDpi);
        if(!blob&&pageDpi>600){fallback=true;console.warn(\`OFD 页面生成失败，回退到 600 DPI\`);blob=await render(600)}
        if(!blob)throw Error(\`OFD 页面生成失败，请重试\`);
        if(key&&!fallback)ofdBlobCache.set(key,blob);
      }finally{canvas.width=canvas.height=0}
    }
    output.push(await NV(e,blob,r===\`jpeg\`));
  }
  return output;
}` + app.slice(ofdEnd);
replaceOnce('let o=await oT.create(),s=[];', 'let o=await oT.create(),s=[];let overlayEl=document.querySelector(`#print-overlay`);overlayEl?.style.setProperty(`--ib-print-progress`,`0.15`);if(r.report){let p=overlayEl?.querySelector(`span`);p&&(p.textContent=`正在生成报销单…`);await appendReport(o,r.report,{render:LV.default,duplex:sx.Simplex,printScaling:ox.None});overlayEl?.style.setProperty(`--ib-print-progress`,`0.3`)}');
replaceOnce('let d=l.groups.map(e=>[e.primary,...e.attachments]);', 'let ibProcessed=0,d=l.groups.map(e=>[e.primary,...e.attachments]);');
replaceOnce('for(let n of e){let e=await MV(o,n,i,a);', 'let ibTotal=Math.max(1,d.reduce((s,g)=>s+g.length,0));for(let n of e){if(r.report){let p=overlayEl?.querySelector(`span`);p&&(p.textContent=`正在生成 PDF（${++ibProcessed}/${ibTotal}）`);overlayEl?.style.setProperty(`--ib-print-progress`,String((0.3+0.68*(ibProcessed/ibTotal)).toFixed(3)))}let e=await MV(o,n,i,a,{adaptive:r.adaptiveOfd===!0});');
replaceOnce('滴滴|享道', '滴滴|嘀嘀|首汽|高德打车|运输服务\\*?客运服务|享道');
replaceOnce('function yV(e){', 'function ibOriginalIssues(e){');
replaceOnce('Dk.workerSrc=uj;', `function yV(e){
  const issues=ibOriginalIssues(e), bundle=_V(e);
  for(const group of selectInvoiceCopies(e,ibDuplicateChoices.value).groups){
    if(group.state==='pending') issues.unshift({kind:'cross_format_pending',ids:[group.primary.id],message:group.primary.display_name+' 与另一种格式的文件疑似为同一张发票。请返回整理，确认计一笔还是两笔。',key:group.key});
  }
  for(const {primary,attachments} of bundle.groups){
    for(const item of attachments){
      if(item.association_warning) issues.push({kind:'association_conflict',ids:[item.id],message:(item.display_name||'附件')+'的手动关联存在'+item.association_warning+'，请核对原件。',key:JSON.stringify(['association_conflict',item.id,primary.id,item.association_warning,item.amount,primary.amount])});
    }
  }
  return issues;
}Dk.workerSrc=uj;`);
replaceOnce('id:a,display_name:e.name,name:a.slice', 'id:a,original_name:e.name,display_name:suggestedDisplayName(n,e.name,i.map(row=>row.display_name)),name:a.slice');
replaceOnce('return await Rg(o),zV(RV(o))}if(n===`/api/update`)', 'o.auto_display_name=o.display_name;return await Rg(o),zV(RV(o))}if(n===`/api/update`)');
replaceOnce('if(hV(n)===`expense`)n.parent_id=``;', 'n=refreshAutoName(e,n,i.filter(row=>row.id!==e.id).map(row=>row.display_name));if(hV(n)===`expense`)n.parent_id=``;');
replaceOnce('[`display_name`,`category`,`amount`,`document_role`,`parent_id`,`invoice_number`,`amount_confirmed`]', '[`display_name`,`category`,`amount`,`document_role`,`parent_id`,`association_origin`,`invoice_number`,`amount_confirmed`]');
replaceOnce('n=refreshAutoName(e,n,i.filter(row=>row.id!==e.id).map(row=>row.display_name));if(hV(n)===`expense`)n.parent_id=``;', 'n=refreshAutoName(e,n,i.filter(row=>row.id!==e.id).map(row=>row.display_name));if(hV(e)!==hV(n)){n.parent_id=``;n.association_origin=`auto`}if(hV(n)===`expense`)n.parent_id=``;');
replaceOnce('await Rg({...t,parent_id:``});return await Rg(n)', 'await Rg({...t,parent_id:``,association_origin:`auto`});return await Rg(n)');
replaceOnce('await Rg({...e,parent_id:``});return zV({ok:!0})', 'await Rg({...e,parent_id:``,association_origin:`auto`});return zV({ok:!0})');
replaceOnce('if(n===`/api/delete`){await zg(r.id);', 'if(n===`/api/delete`){let entry=i.find(e=>e.id===r.id);entry?.hash&&ofdBlobCache.deletePrefix(entry.hash+`:`);await zg(r.id);');
replaceOnce('if(n===`/api/clear`){VV++', 'if(n===`/api/clear`){ofdBlobCache.clear();clearReportCache();VV++');
replaceOnce('M=rl(()=>j.value.every(e=>E.value.includes(e.key)))', 'M=rl(()=>j.value.every(e=>e.kind!==`cross_format_pending`&&E.value.includes(e.key)))');
replaceOnce('n===`/api/render_pages`?{dpi:300}:{dpi:1200,imageFormat:`jpeg`}', 'n===`/api/render_pages`?{dpi:300}:{dpi:Number(r.ofd_dpi)===1200?1200:600,imageFormat:`jpeg`,adaptiveOfd:!0,report:document.querySelector(`.report-paper`)}');
const reportStart = app.indexOf('async function UV(');
const downloadStart = app.indexOf('async function WV(', reportStart);
if(reportStart < 0 || downloadStart < 0)throw new Error('无法安全定位 PDF 报销单拼接入口');
app = app.slice(0,reportStart) + app.slice(downloadStart);
replaceOnce('async function WV(e,t){try{let n=URL.createObjectURL(await UV(e,t)),r=document.createElement(`a`);r.href=n,r.download=`发票与报销单.pdf`,r.click(),setTimeout(()=>URL.revokeObjectURL(n),6e4)}finally{URL.revokeObjectURL(e)}}', 'async function WV(e){try{let r=document.createElement(`a`);r.href=e,r.download=`发票与报销单.pdf`,r.click(),setTimeout(()=>URL.revokeObjectURL(e),6e4)}catch(error){URL.revokeObjectURL(e);throw error}}');
replaceOnce('r=n.url;let a=await UV(r,document.querySelector(`.report-paper`));if(e.closed)return;let o=URL.createObjectURL(a);e.location.replace(o);', 'r=n.url;if(e.closed)return;let o=r;e.location.replace(o);r=void 0;');
replaceOnce('let e=window.open(``,`_blank`);if(!e){GV(`请允许弹出窗口后重试`,`err`);return}e.opener=null;', 'let e=window.open(``,`_blank`);if(!e){GV(`请允许弹出窗口后重试`,`err`);return}try{e.document.open(),e.document.write(`<!doctype html><meta charset="utf-8"><title>正在准备打印…</title><style>body{margin:0;height:100vh;display:grid;place-items:center;font:14px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",sans-serif;background:#f4f6fb;color:#202b43}@media(prefers-color-scheme:dark){body{background:#11151d;color:#eef2fa}}.box{text-align:center}.spin{width:28px;height:28px;margin:0 auto 12px;border:2.5px solid rgba(120,140,180,.28);border-top-color:#4764e7;border-radius:50%;animation:s .8s linear infinite}@keyframes s{to{transform:rotate(360deg)}}</style><div class="box"><div class="spin"></div><div>正在生成高清打印文件，请稍候…</div></div>`),e.document.close()}catch{}e.opener=null;');
replaceOnce('e.addEventListener&&e.addEventListener(`load`,c,{once:!0}),setTimeout(c,1e3);', 'e.addEventListener&&e.addEventListener(`load`,()=>setTimeout(c,250),{once:!0}),setTimeout(c,1400);');
replaceOnce('GV(`已打开打印窗口`,`ok`)', 'overlayEl?.style.setProperty(`--ib-print-progress`,`1`);GV(`已打开打印窗口（若 TUN/VPN 导致连不上打印机，请点下载后用系统打印）`,`ok`)');
replaceExpected('JSON.stringify({ids:O.value.map(e=>e.id),duplicate_special:m.value})', 'JSON.stringify({ids:O.value.map(e=>e.id),duplicate_special:m.value,ofd_dpi:ibOfdDpi.value})', 3);
replaceOnce('let z=rl(()=>{let e=[...O.value];', 'let z=rl(()=>{let e=[...k.value.ordered];');
replaceOnce('fe=e=>s.value=e,pe=e=>{if(s.value===e)return;let t=n.value.findIndex(e=>e.id===s.value),r=n.value.findIndex(t=>t.id===e);if(t<0||r<0)return;let i=n.value[t];n.value.splice(t,1),n.value.splice(r,0,i)},me=()=>{s.value=-1,R()}', 'fe=(id,event)=>{s.value=id;ibDragHover.value="";if(event?.dataTransfer){event.dataTransfer.effectAllowed="move";event.dataTransfer.setData("text/plain",id)}},pe=id=>{ibDragHover.value=id},me=()=>{s.value=-1;ibDragHover.value=""}');
replaceOnce('A=rl(()=>vV(n.value))', 'A=rl(()=>vV(selectInvoiceCopies(n.value,ibDuplicateChoices.value).active))');
replaceOnce('if(!n.value.length){o.value=[],S.value={};return}', 'if(!n.value.length){o.value=[],S.value={},document.getElementById(`loading`)?.classList.remove(`is-visible`);return}');
replaceOnce('se=e=>{if(!(!n.value.length||a.value||i.value)){if(T.value=e,j.value.length){C.value=!0;return}return e===`print`?ae():oe()}}', 'se=async e=>{if(!(!n.value.length||a.value||i.value)){let aeEl=document.activeElement;if(aeEl&&(aeEl.classList?.contains(`money-input`)||aeEl.classList?.contains(`name-input`))){aeEl.blur();await wr()}await ibPendingCommit;await B;if(T.value=e,j.value.length){C.value=!0;return}return e===`print`?ae():oe()}}');
replaceOnce('return Ha(()=>{N(),document.addEventListener', `let ibOfdDpi=Dn(600),ibDragHover=Dn(''),ibAssociationOpen=Dn(''),ibViewDir=Dn('forward'),ibPingedId=Dn(''),ibPingedPage=Dn(-1),ibRecentIds=Dn([]),ibPrevAmounts=new Map(),ibPendingCommit=Promise.resolve(),ibUnbindMotion=[];let ibCardTransitionName=rl(()=>(O.value.length<=40&&!l.value&&!u.value)?'ib-card':'ib-card-lite'),ibRememberAmount=item=>ibPrevAmounts.set(item.id,item.amount),ibDropIntent=item=>(!s.value||s.value===-1||ibDragHover.value!==item.id||s.value===item.id)?'':classifyDropIntent(n.value.find(row=>row.id===s.value),item,hV),ibDragLeaveCard=(id,event)=>{if(!event?.currentTarget?.contains(event.relatedTarget)&&ibDragHover.value===id)ibDragHover.value=''},ibDragLeaveList=event=>{if(!event?.currentTarget?.contains(event.relatedTarget))ibDragHover.value=''},ibDragOverList=event=>{if(event?.target===event?.currentTarget)ibDragHover.value=''},ibCommitAmount=(item,event)=>{let raw=String(item.amount??'').trim(),val=Number(raw);if(raw===''||!Number.isFinite(val)||val<0){pulseClass(event?.target?.closest('.money-field')||event?.target,'is-shaking',280);GV('请输入有效金额（非负数字）','err');if(ibPrevAmounts.has(item.id))item.amount=ibPrevAmounts.get(item.id);return Promise.resolve(!1)}item.amount=val;let p=te(item,!0).then(N);ibPendingCommit=p;return p},ibToggleAssociation=id=>{ibAssociationOpen.value=ibAssociationOpen.value===id?'':id},ibSetAssociation=async(item,parent)=>{try{await te({...item,parent_id:parent,association_origin:parent?'manual':'rejected'});await N()}catch(error){console.error(error)}},ibConfirmAssociation=async item=>ibSetAssociation(item,item.parent_id),ibRetryAssociation=async item=>{try{await te({...item,parent_id:'',association_origin:'auto'});await N()}catch(error){console.error(error)}},ibDropOnCard=async targetId=>{let plan=planCardDrop(n.value,s.value,targetId);s.value=-1;ibDragHover.value='';if(!plan)return;n.value=plan.records;if(d.value!=='default')d.value='default';ibPingedId.value=plan.attachmentId||targetId;setTimeout(()=>{if(ibPingedId.value===(plan.attachmentId||targetId))ibPingedId.value=''},1100);try{if(plan.attachmentId){let idx=n.value.findIndex(item=>item.id===plan.attachmentId),updated={...n.value[idx],parent_id:plan.expenseId,association_origin:'manual'};n.value.splice(idx,1,updated);await te(updated)}await R();await N()}catch(error){console.error(error);await N()}};return Ha(()=>{ibUnbindMotion.push(bindSegmentedThumb(document.querySelector('.seg-ctrl')),bindWorkspacePaperScale(document.querySelector('.workspace'))),N(),document.addEventListener`);
replaceOnce('Ka(()=>{document.removeEventListener(`pointerdown`,U),document.removeEventListener(`keydown`,ge)})', 'Ka(()=>{ibUnbindMotion.forEach(fn=>fn&&fn()),ibUnbindMotion=[],document.removeEventListener(`pointerdown`,U),document.removeEventListener(`keydown`,ge)})');
replaceOnce('function GV(e,t=`warn`){let n=document.getElementById(`toastBox`),r=document.createElement(`div`);r.className=`toast toast-`+t,r.textContent=e,n.appendChild(r),setTimeout(()=>r.remove(),3e3)}', 'function GV(e,t=`warn`){return showMotionToast(e,t)}');
replaceOnce('document.getElementById(`loading`).style.display=`block`;try{', 'document.getElementById(`loading`)?.classList.add(`is-visible`);try{');
replaceOnce('e===L&&(document.getElementById(`loading`).style.display=`none`)', 'e===L&&(document.getElementById(`loading`)?.classList.remove(`is-visible`))');
replaceOnce('let t=document.getElementById(`print-overlay`);t.querySelector(`span`).innerText=`正在生成高清打印 PDF...`,t.style.display=`flex`;', 'let t=document.getElementById(`print-overlay`);t.querySelector(`span`).innerText=`正在生成高清打印 PDF...`,t.classList.add(`is-visible`);');
replaceOnce('finally{r&&URL.revokeObjectURL(r),t.style.display=`none`,i.value=!1}', 'finally{r&&URL.revokeObjectURL(r),t.classList.remove(`is-visible`),i.value=!1}');
replaceOnce('let e=document.getElementById(`print-overlay`);e.querySelector(`span`).innerText=`正在生成 PDF...`,e.style.display=`flex`;', 'let e=document.getElementById(`print-overlay`);e.querySelector(`span`).innerText=`正在生成 PDF...`,e.classList.add(`is-visible`);');
replaceOnce('finally{e.style.display=`none`,i.value=!1}', 'finally{e.classList.remove(`is-visible`),i.value=!1}');
replaceOnce('n.value.push(await i.json()),t++', 'let added=await i.json();n.value.push(added),ibRecentIds.value=[...ibRecentIds.value,added.id],setTimeout(()=>{ibRecentIds.value=ibRecentIds.value.filter(x=>x!==added.id)},1200),t++');
replaceOnce('let ee=e=>{r.value=e,e===`preview`&&R()}', 'let ee=e=>{if(r.value!==e)ibViewDir.value=e===`report`?`forward`:`backward`;r.value=e,e===`preview`&&R()}');
replaceOnce('let n=t?.querySelector(`details`);n&&(n.open=!0),ue(D.value)}', 'let n=t?.querySelector(`details`);n&&(n.open=!0),ibPingedId.value=D.value,setTimeout(()=>{if(ibPingedId.value===D.value)ibPingedId.value=``},1400),ue(D.value)}');
replaceOnce('let n=document.getElementById(`page-`+t);n&&n.scrollIntoView', 'ibPingedPage.value=t,setTimeout(()=>{if(ibPingedPage.value===t)ibPingedPage.value=-1},1400);let n=document.getElementById(`page-`+t);n&&n.scrollIntoView');
replaceOnce('button:not(:disabled), input:not(:disabled)', 'button:not(:disabled), input:not(:disabled), select:not(:disabled)');
replaceOnce('issues:j,documentRole:hV,changeCategory:V', 'issues:j,documentRole:hV,ofdDpi:ibOfdDpi,reloadInvoices:N,setAssociation:ibSetAssociation,confirmAssociation:ibConfirmAssociation,retryAssociation:ibRetryAssociation,associationOpen:ibAssociationOpen,toggleAssociation:ibToggleAssociation,dragHover:ibDragHover,dropOnCard:ibDropOnCard,dropIntent:ibDropIntent,dragLeaveCard:ibDragLeaveCard,dragLeaveList:ibDragLeaveList,dragOverList:ibDragOverList,onCardBeforeLeave:onCardBeforeLeave,cardTransitionName:ibCardTransitionName,rememberAmount:ibRememberAmount,commitAmount:ibCommitAmount,viewDirection:ibViewDir,pingedId:ibPingedId,pingedPage:ibPingedPage,recentAddedIds:ibRecentIds,changeCategory:V');
replaceOnce('issues:j,documentRole:hV,ofdDpi:', 'issues:j,invoiceCopies:rl(()=>selectInvoiceCopies(O.value,ibDuplicateChoices.value).groups),chooseInvoiceCopies:async(key,choice)=>{if(a.value||i.value)return;ibDuplicateChoices.value.set(key,choice);await R()},documentRole:hV,ofdDpi:');
replaceOnce('let e=`2026.11.05.1`,t=document.querySelector', 'let e=' + JSON.stringify(version) + ',t=document.querySelector');
replaceOnce('.mount(`#app`)', '.directive(`roll`,rollNumberDirective).mount(`#app`)');
// Legacy database cleanup must never block the in-memory invoice session.
replaceOnce("var Fg=new Map,Ig=new Promise((e,t)=>{let n=indexedDB.deleteDatabase(`invoicebox-cloud-v1`);n.onsuccess=()=>e(),n.onerror=()=>t(n.error)});", "var Fg=new Map;try{indexedDB.deleteDatabase(`invoicebox-cloud-v1`)}catch{}");
replaceOnce("return await Ig,structuredClone([...Fg.values()])", "return structuredClone([...Fg.values()])");
replaceOnce("return await Ig,Fg.set", "return Fg.set");
replaceOnce("await Ig,Fg.delete(e)", "Fg.delete(e)");
// Keep the original when OCR fails, and keep the file picker available.
replaceOnce("async function EV(){return CV||=(0,mV.createWorker)([`chi_sim`,`eng`],1,{workerPath:`/ocr/worker.min.js`,corePath:`/ocr/core`,langPath:`/ocr/lang`,workerBlobURL:!1}).catch(e=>{throw CV=void 0,e}),CV}async function DV(e){return(await(await EV()).recognize(e)).data.text||``}", `let ibOcrFailedInBatch = false;
function EV() {
  if (CV) return CV;
  let rejectInitialization;
  // Tesseract reports some initialization failures only through errorHandler.
  const workerError = new Promise((_, reject) => { rejectInitialization = reject; });
  const start = (0, mV.createWorker)(['chi_sim', 'eng'], 1, {
    workerPath: '/ocr/worker.min.js',
    corePath: '/ocr/core',
    langPath: '/ocr/lang',
    workerBlobURL: false,
    errorHandler: rejectInitialization
  });
  CV = Promise.race([start, workerError]).catch(error => {
    CV = undefined;
    throw error;
  });
  return CV;
}
async function DV(file) {
  if (ibOcrFailedInBatch) throw Error('本批次的自动识别暂不可用');
  let worker, timeout, expired = false;
  const recognize = async () => {
    const ready = await EV();
    if (expired) return '';
    worker = ready;
    return (await worker.recognize(file)).data.text || '';
  };
  const deadline = new Promise((_, reject) => {
    timeout = setTimeout(() => {
      expired = true;
      reject(Error('自动识别超时'));
    }, 30000);
  });
  try {
    return await Promise.race([recognize(), deadline]);
  } catch (error) {
    ibOcrFailedInBatch = true;
    if (worker) {
      CV = undefined;
      void worker.terminate().catch(console.warn);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}`);
replaceOnce("catch(e){if(t===`ofd`)throw Error(`OFD 文件无法读取，可能下载不完整，请重新下载`);console.warn(`识别失败，可手动整理`,e)}", "catch(error){if(t===`ofd`)throw Error(`OFD 文件无法读取，可能下载不完整，请重新下载`);console.warn(`识别失败，可手动整理`,error);GV(`未能自动识别：`+e.name+`，请核对金额和类别`,`warn`)}");
replaceOnce("if(i.some(e=>e.hash===t))return zV({code:`DUPLICATE`},409);", "const duplicate=i.find(item=>item.hash===t);if(duplicate)return zV({code:`DUPLICATE`,existing_name:duplicate.original_name||duplicate.file.name},409);");
replaceOnce("n.value=(await e.json()).invoices,R()", "if(!e.ok)throw Error((await e.json()).error);n.value=(await e.json()).invoices,R().catch(()=>{})");
replaceOnce("a.value=!0;let t=0,r=Array.from(e);for(let e of r){", "let t=0,r=Array.from(e);if(!r.length)return;a.value=!0;ibOcrFailedInBatch=false;try{for(let e of r){");
replaceOnce("GV(`已跳过重复文件：`+e.name,`warn`)", "GV(`内容相同，已跳过「`+e.name+`」，保留「`+t.existing_name+`」`,`warn`)");
// Synchronize the visible list only after the in-memory clear succeeds.
replaceOnce("t>0&&GV(`已添加 `+t+` 份单据`,`ok`),a.value=!1,await N()}", "t>0&&GV(`已添加 `+t+` 份单据`,`ok`);await N()}finally{a.value=!1}}");
replaceOnce("for(let e of i)await zg(e.id);return zV({ok:!0})", "Fg.clear();return zV({ok:!0})");
replaceOnce("else f.value===`clear`&&(await HV(`/api/clear`,{method:`POST`}),n.value=[],o.value=[]);f.value=null,p.value=null}", "else if(f.value===`clear`){const result=await HV(`/api/clear`,{method:`POST`});if(!result.ok){GV(`清空失败，请重试`,`err`);return}await N()}f.value=null,p.value=null}");
app = `import { resolveAssociations } from './matching.js';\nimport { selectInvoiceCopies } from './duplicate-invoices.js';\nimport { positionedInvoiceNumber } from './invoice-number.js';\nimport { readOfdQrNumber } from './ofd-invoice-qr.js';\nimport decodeQr from './jsqr.js';\nimport { suggestedDisplayName, refreshAutoName } from './auto-name.js';\nimport { planCardDrop } from './drag-association.js';\nimport { visiblePageBox, embeddedPageGeometry } from './pdf-page.js';\nimport { sourceDpiForPrint, ofdBlobCache, ofdCanvasBlob } from './ofd-output.js';\nimport { appendReport, clearReportCache } from './report-pdf.js';\nimport { classifyDropIntent, rollNumberDirective, onCardBeforeLeave, bindSegmentedThumb, bindWorkspacePaperScale, pulseClass, showMotionToast } from './motion.js';\nwindow.addEventListener('pagehide',()=>ofdBlobCache.clear());\n` + app;

await mkdir(path.join(dest, 'assets'), { recursive: true });
await cp(path.join(root, 'public'), dest, { recursive: true });
await cp(path.join(root, 'index.html'), path.join(dest, 'index.html'));
await cp(path.join(root, 'src/matching.js'), path.join(dest, 'assets/matching.js'));
await cp(path.join(root, 'src/auto-name.js'), path.join(dest, 'assets/auto-name.js'));
await cp(path.join(root, 'src/invoice-number.js'), path.join(dest, 'assets/invoice-number.js'));
await cp(path.join(root, 'src/duplicate-invoices.js'), path.join(dest, 'assets/duplicate-invoices.js'));
await cp(path.join(root, 'src/ofd-invoice-qr.js'), path.join(dest, 'assets/ofd-invoice-qr.js'));
const qrSource = await readFile(path.join(modules, 'jsqr/dist/jsQR.js'), 'utf8');
await writeFile(path.join(dest, 'assets/jsqr.js'), 'const module={exports:{}}; const exports=module.exports;\n' + qrSource + '\nexport default module.exports;\n');
await mkdir(path.join(dest, 'licenses'), { recursive: true });
await cp(path.join(modules, 'jsqr/LICENSE'), path.join(dest, 'licenses/jsqr.txt'));
await cp(path.join(root, 'src/drag-association.js'), path.join(dest, 'assets/drag-association.js'));
await cp(path.join(root, 'src/pdf-page.js'), path.join(dest, 'assets/pdf-page.js'));
await cp(path.join(root, 'src/ofd-output.js'), path.join(dest, 'assets/ofd-output.js'));
await cp(path.join(root, 'src/report-pdf.js'), path.join(dest, 'assets/report-pdf.js'));
await cp(path.join(root, 'src/association.css'), path.join(dest, 'assets/association.css'));
await cp(path.join(root, 'src/motion.css'), path.join(dest, 'assets/motion.css'));
await cp(path.join(root, 'src/motion.js'), path.join(dest, 'assets/motion.js'));
await writeFile(path.join(dest, 'assets/app.js'), app);
for (const part of ['cmaps', 'standard_fonts']) {
  await cp(path.join(modules, 'pdfjs-dist', part), path.join(dest, 'pdfjs', part), { recursive: true });
}
await mkdir(path.join(dest, 'ocr/core'), { recursive: true });
await mkdir(path.join(dest, 'ocr/lang'), { recursive: true });
await cp(path.join(modules, 'tesseract.js/dist/worker.min.js'), path.join(dest, 'ocr/worker.min.js'));
for (const name of await readdir(path.join(modules, 'tesseract.js-core'))) {
  if (name.endsWith('.wasm.js')) await cp(path.join(modules, 'tesseract.js-core', name), path.join(dest, 'ocr/core', name));
}
for (const lang of ['chi_sim', 'eng']) {
  await cp(path.join(modules, '@tesseract.js-data', lang, '4.0.0_best_int', `${lang}.traineddata.gz`), path.join(dest, 'ocr/lang', `${lang}.traineddata.gz`));
}
await mkdir(path.join(dest, 'licenses'), { recursive: true });
await cp(path.join(modules, 'pdfjs-dist/LICENSE'), path.join(dest, 'licenses/pdfjs-dist-LICENSE.txt'));
await cp(path.join(modules, 'tesseract.js/LICENSE.md'), path.join(dest, 'licenses/tesseract.js-LICENSE.txt'));
await cp(path.join(modules, 'tesseract.js-core/LICENSE'), path.join(dest, 'licenses/tesseract.js-core-LICENSE.txt'));
console.log(`本地网站已构建至 ${dest}`);
