'use strict';
(() => {
const agencies=window.AGENCIES, key='ais-avis-gratuit-v1', $=id=>document.getElementById(id), page=document.body.dataset.page;
const agency=agencies.find(a=>a.id===page), fmt=new Intl.NumberFormat('fr-FR'), dec=n=>Number(n).toFixed(1).replace('.',','), dateFmt=new Intl.DateTimeFormat('fr-FR',{day:'2-digit',month:'short',year:'numeric'});
const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
const displayDate=s=>dateFmt.format(new Date(s+'T12:00:00'));
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T12:00:00Z'))&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s;
const validSnapshot=s=>s&&validDate(s.date)&&!!window.estimateReviews(s.count,s.rating)&&['initial','manual'].includes(s.source);
const sortDates=(a,b)=>a.date.localeCompare(b.date);
const makeId=()=>globalThis.crypto?.randomUUID?.()||`${Date.now()}-${Math.random().toString(36).slice(2)}`;
const initial=()=>({version:1,agencies:Object.fromEntries(agencies.map(a=>[a.id,{snapshots:[{date:window.SNAPSHOT_DATE,count:a.count,rating:a.rating,source:'initial'}],reviews:[]}]))});
function validate(raw){
 if(!raw||raw.version!==1||!raw.agencies||typeof raw.agencies!=='object')throw Error('Format de sauvegarde incompatible.');
 const clean={version:1,agencies:{}};
 for(const a of agencies){const entry=raw.agencies[a.id];if(!entry||!Array.isArray(entry.snapshots)||!Array.isArray(entry.reviews)||entry.snapshots.length>20000||entry.reviews.length>20000)throw Error('Données manquantes ou trop volumineuses : '+a.name);
  const dates=new Set(),ids=new Set();
  const snapshots=entry.snapshots.map(s=>{if(!validSnapshot(s)||dates.has(s.date))throw Error('Relevé invalide ou date en double : '+a.name);dates.add(s.date);return {date:s.date,count:s.count,rating:s.rating,source:s.source}}).sort(sortDates);
  const reviews=entry.reviews.map(r=>{if(!r||typeof r.id!=='string'||!r.id||r.id.length>120||ids.has(r.id)||!validDate(r.date)||!Number.isInteger(r.rating)||r.rating<1||r.rating>5||typeof r.author!=='string'||r.author.length>80||typeof r.text!=='string'||r.text.length>2000)throw Error('Avis invalide : '+a.name);ids.add(r.id);return {id:r.id,date:r.date,rating:r.rating,author:r.author,text:r.text}});
  clean.agencies[a.id]={snapshots,reviews};
 }return clean;
}
function msg(id,text,error=false){const e=$(id);if(!e)return;e.textContent=text;e.classList.toggle('error',error)}
// En mode partage, jamais d'ecriture locale de secours : une confirmation
// serveur est indispensable. La sauvegarde V3 est seulement lue pour migration.
let state=initial(), cloud=null, currentUser=null, online=false, hasData=false,
    revision=0, busy=false, configured=false, lastWriteError='', firstServer=false;
let adminAccess='none', authGeneration=0, loginPending=false;
const isAdmin=()=>!!currentUser && adminAccess==='allowed';
const canManage=()=>configured&&online&&isAdmin();
const canEdit=()=>canManage()&&hasData;
function refreshAccess(){
 const editor=canEdit(), admin=canManage();
 document.querySelectorAll('[data-edit]').forEach(e=>e.hidden=!editor);
 document.querySelectorAll('[data-admin]').forEach(e=>e.hidden=!admin);
 $('init-panel').hidden=!admin||hasData;
 $('login-toggle').hidden=!cloud||!!currentUser;
 $('login-toggle').disabled=loginPending;
 $('logout').hidden=!currentUser;
 $('export').disabled=!hasData;
 $('seed').disabled=busy;
 $('migration').disabled=busy;
 $('import').disabled=busy;
 if(agency){$('snapshot-form').querySelector('button[type="submit"]').disabled=busy;$('review-save').disabled=busy;}
 set('cloud-title',isAdmin()?'Espace responsable':currentUser?(adminAccess==='checking'?'Vérification des droits…':adminAccess==='error'?'Consultation · vérification indisponible':'Consultation · compte non autorisé'):'Consultation publique');
 if(!configured){set('cloud-status','Aperçu non connecté : chiffres initiaux indicatifs. Configurez Firebase pour activer la sauvegarde partagée.');}
 else if(!online){set('cloud-status',hasData?'Connexion interrompue ou en cours : dernier état reçu, modifications désactivées.':'Connexion en cours ou indisponible : aperçu non synchronisé.');}
 else if(!hasData){set('cloud-status','Base vide : les chiffres ci-dessous sont un aperçu indicatif, non publié.');}
 else{set('cloud-status','Données partagées · synchronisation active'+(isAdmin()?' · modifications autorisées':' · lecture seule')+'.');}
 $('cloud-status').classList.toggle('cloud-status-error',!configured||!online||!hasData);
}
function cloudData(raw,fromCache){
 try{
  if(raw){if(fromCache&&raw.revision<revision){online=false;refreshAccess();return;}if(!Number.isSafeInteger(raw.revision)||raw.revision<1)throw Error('Version de la base invalide.');state=validate(raw);revision=raw.revision;hasData=true;}
  else if(!fromCache){state=initial();revision=0;hasData=false;}
  online=!fromCache;render();
  if(!fromCache&&!firstServer){firstServer=true;if(agency)fillSnapshot();}
 }catch(err){online=false;refreshAccess();msg('global-msg','Données partagées invalides : '+err.message,true);}
}
async function commit(next){
 lastWriteError='';
 if(!canManage()||busy||!cloud){lastWriteError='Modification indisponible : connectez le compte responsable et vérifiez la connexion.';return false;}
 try{
  next=validate(next);
  for(const a of Object.values(next.agencies)){if(a.snapshots.length>3000||a.reviews.length>1000)throw Error('Limite de stockage atteinte. Exportez une sauvegarde et archivez les anciens éléments.');}
  if(new TextEncoder().encode(JSON.stringify(next)).length>650000)throw Error('Limite de sécurité de 650 ko atteinte. Exportez et archivez les anciens éléments.');
  busy=true;refreshAccess();const expected=revision;
  const savedRevision=await cloud.write(next,expected);
  if(savedRevision>=revision){state=next;revision=savedRevision;hasData=true;}
  render();return true;
 }catch(err){lastWriteError=err.message||'La base a refusé la modification.';msg('global-msg','Aucun enregistrement confirmé : '+lastWriteError,true);return false;}
 finally{busy=false;refreshAccess();}
}
function writeFailed(){return 'Modification non confirmée. '+lastWriteError;}
function clone(){return JSON.parse(JSON.stringify(state))}
const latest=id=>state.agencies[id].snapshots.at(-1), set=(id,v)=>{if($(id))$(id).textContent=v}, goal=s=>s?window.estimateReviews(s.count,s.rating):null, goalLabel=g=>!g?'—':g.done?'0':fmt.format(g.estimate);
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
function empty(parent,title,sub){const d=el('div',undefined,'empty');d.append(el('strong',title),el('span',sub));parent.append(d)}
function action(text,fn,cls='text-btn'){const b=el('button',text,cls);b.type='button';b.addEventListener('click',fn);return b}
function download(name,text,type){const u=URL.createObjectURL(new Blob([text],{type})),a=document.createElement('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1500)}
$('export').addEventListener('click',()=>{download('ais-sauvegarde-'+today()+'.json',JSON.stringify(state,null,2),'application/json');msg('global-msg','Sauvegarde des trois agences exportée.')});
$('import').addEventListener('click',()=>{if(canManage()&&!busy)$('import-file').click()});
$('import-file').addEventListener('change',async e=>{const f=e.target.files[0];if(!f)return;try{if(!canManage())throw Error('Compte responsable requis.');if(f.size>20*1024*1024)throw Error('Fichier trop volumineux (20 Mo maximum).');const imported=validate(JSON.parse(await f.text()));if(confirm('Remplacer TOUTES les données partagées des trois agences par cette sauvegarde ? Exportez la version actuelle avant si nécessaire.')){const ok=await commit(imported);if(ok&&agency)fillSnapshot();msg('global-msg',ok?'Sauvegarde importée et partagée avec tous les visiteurs.':writeFailed(),!ok)}}catch(err){msg('global-msg','Import refusé : '+err.message,true)}finally{e.target.value=''}});
let localMigration=null;
try{const raw=localStorage.getItem(key);if(raw)localMigration=validate(JSON.parse(raw));}catch(e){/* La migration JSON reste disponible. */}
$('migration').hidden=!localMigration;
$('migration').addEventListener('click',async()=>{if(!canManage()||hasData||!localMigration||!confirm('Publier les données locales de ce navigateur pour tous les visiteurs ?'))return;const ok=await commit(localMigration);if(ok&&agency)fillSnapshot();msg('account-msg',ok?'Données locales publiées.':writeFailed(),!ok)});
$('seed').addEventListener('click',async()=>{if(!canManage()||hasData||!confirm('Publier les chiffres initiaux indicatifs des trois agences ? Ils seront à vérifier sur Google.'))return;const ok=await commit(initial());if(ok&&agency)fillSnapshot();msg('account-msg',ok?'Base initialisée. Les visiteurs peuvent consulter les données.':writeFailed(),!ok)});
$('login-toggle').addEventListener('click',async()=>{
 if(!cloud||loginPending)return;
 loginPending=true;refreshAccess();msg('account-msg','');
 try{await cloud.login();}
 catch(err){
  const messages={
   'auth/popup-blocked':'Fenêtre Google bloquée. Autorisez les fenêtres contextuelles pour ce site et réessayez.',
   'auth/popup-closed-by-user':'Connexion annulée. Vous pouvez réessayer.',
   'auth/unauthorized-domain':'Domaine non autorisé : ajoutez le domaine GitHub Pages dans Firebase Authentication > Paramètres.',
   'auth/operation-not-allowed':'Activez le fournisseur Google dans Firebase Authentication.'
  };
  msg('account-msg',messages[err.code]||('Connexion Google impossible ('+(err.code||'erreur réseau')+'). Vérifiez la configuration Firebase.'),true);
 }finally{loginPending=false;refreshAccess();}
});
async function authChanged(user){
 const attempt=++authGeneration;
 currentUser=user;adminAccess=user?'checking':'none';refreshAccess();
 if(!user){msg('account-msg','');return;}
 msg('account-msg','Vérification de vos droits auprès de Firebase…');
 try{
  const allowed=await cloud.checkAdmin();
  if(attempt!==authGeneration)return;
  adminAccess=allowed?'allowed':'denied';refreshAccess();
  msg('account-msg',allowed?'Connexion Google réussie. Vous êtes autorisé à modifier les données.':'Ce compte Google ne possède pas de droits de modification.',!allowed);
 }catch(err){
  if(attempt!==authGeneration)return;
  adminAccess='error';refreshAccess();msg('account-msg','Impossible de vérifier les droits. Vérifiez le réseau, puis actualisez la page.',true);
 }
}
$('logout').addEventListener('click',async()=>{try{await cloud.logout();msg('account-msg','Déconnecté.');}catch(err){msg('account-msg','Déconnexion impossible.',true);}});
async function startCloud(){
 const cfg=window.AIS_FIREBASE||{};
 configured=!!(cfg.apiKey&&cfg.projectId&&cfg.authDomain&&cfg.appId);
 refreshAccess();
 if(!configured)return;
 if(location.protocol==='file:'){msg('global-msg','Ouvrez le site sur GitHub Pages ou via un serveur HTTP, pas directement depuis les fichiers.',true);return;}
 try{
  const module=await import('./cloud.mjs?v=5');
  cloud=module.connect(cfg,{auth:authChanged,data:cloudData,error:err=>{online=false;refreshAccess();msg('global-msg','Connexion Firebase impossible : '+(err.message||'vérifiez les règles et la configuration.'),true);}});
  refreshAccess();
 }catch(err){online=false;refreshAccess();msg('global-msg','Impossible de démarrer Firebase. Vérifiez la configuration, le réseau et le chargement du SDK.',true);}
}
let chartMode='rating', editReviewId=null;
function renderMetrics(){const list=state.agencies[page].snapshots,s=list.at(-1),previous=list.at(-2),g=goal(s);const notice=$('notice');notice.classList.toggle('confirmed',s?.source==='manual');
 if(!s){set('notice','Aucun relevé enregistré. Consultez la fiche Google puis saisissez les chiffres.');set('count','—');set('rating','—');set('stars','☆☆☆☆☆');set('goal','—');set('target','Objectif : —');set('range','');set('count-change','Aucun historique');set('rating-change','');return}
 set('notice',s.source==='initial'?'Relevé initial du '+displayDate(s.date)+' · à vérifier sur Google. Aucune synchronisation automatique.':'Dernier relevé manuel : '+displayDate(s.date)+' · les chiffres ne sont pas synchronisés avec Google.');
 set('count',fmt.format(s.count));set('rating',dec(s.rating));set('stars','★'.repeat(Math.round(s.rating))+'☆'.repeat(5-Math.round(s.rating)));set('goal',goalLabel(g));set('target',g.done?'Note maximale affichée atteinte':'Objectif : '+dec(g.target)+' / 5');set('range',g.done?'Aucun dixième supérieur.':`Estimation · fourchette ${fmt.format(g.min)} à ${fmt.format(g.max)}`);
 const sign=(n,d=false)=>`${n>0?'+':''}${d?dec(n):fmt.format(n)}`;set('count-change',previous?`${sign(s.count-previous.count)} avis depuis le ${displayDate(previous.date)}`:'Aucun relevé précédent');set('rating-change',previous?`${sign(Math.round((s.rating-previous.rating)*10)/10,true)} point depuis le précédent relevé`:'');
}
function fillSnapshot(s=latest(page)){const d=$('date');d.value=today();d.max=today();$('input-count').value=s?.count??'';$('input-rating').value=s?String(s.rating.toFixed(1)):'';preview()}
function preview(){const count=Number($('input-count').value),rating=Number($('input-rating').value),g=window.estimateReviews(count,rating);set('preview',!g?'Renseignez un nombre d’avis et une note compatibles.':g.done?'Note maximale affichée atteinte.':`Objectif ${dec(g.target)} / 5 : environ ${fmt.format(g.estimate)} avis 5 étoiles (de ${fmt.format(g.min)} à ${fmt.format(g.max)}).`)}
function renderHistory(){const body=$('history');body.replaceChildren();const snapshots=state.agencies[page].snapshots;for(const s of [...snapshots].reverse()){const tr=el('tr'),date=el('td',displayDate(s.date));if(s.source==='initial')date.append(el('span','à vérifier','table-tag'));const g=goal(s);tr.append(date,el('td',fmt.format(s.count)),el('td',dec(s.rating)),el('td',goalLabel(g)));const actions=el('td'), controls=el('div');controls.dataset.edit='';controls.hidden=!canEdit();controls.append(action('Modifier',()=>{fillSnapshot(s);$('date').value=s.date;preview();$('update').scrollIntoView();$('input-count').focus()}),action('Supprimer',async()=>{if(!canEdit()||busy)return;if(confirm('Supprimer le relevé du '+displayDate(s.date)+' ?')){const next=clone();next.agencies[page].snapshots=next.agencies[page].snapshots.filter(x=>x.date!==s.date);const ok=await commit(next);if(ok)fillSnapshot();msg('snapshot-msg',ok?'Relevé supprimé pour tous les utilisateurs.':writeFailed(),!ok)}},'text-btn danger'));actions.append(controls);tr.append(actions);body.append(tr)}if(!snapshots.length){const tr=el('tr'),td=el('td','Aucun relevé.');td.colSpan=5;tr.append(td);body.append(tr)}$('csv').disabled=!snapshots.length}
function renderChart(){const box=$('chart'),list=state.agencies[page].snapshots;box.replaceChildren();$('chart-rating').setAttribute('aria-pressed',String(chartMode==='rating'));$('chart-count').setAttribute('aria-pressed',String(chartMode==='count'));if(!list.length){empty(box,'Aucun relevé','Enregistrez un relevé pour afficher votre graphique.');set('chart-note','');return}
 const val=s=>s[chartMode], values=list.map(val),lo0=Math.min(...values),hi0=Math.max(...values);let lo,hi;if(chartMode==='rating'){lo=Math.max(1,Math.floor((lo0-.1)*10)/10);hi=Math.min(5,Math.ceil((hi0+.1)*10)/10);if(hi-lo<.1){lo=Math.max(1,hi-.2);hi=Math.min(5,lo+.2)}}else{const pad=Math.max(2,Math.ceil((hi0-lo0)*.15));lo=Math.max(0,lo0-pad);hi=hi0+pad}
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),W=Math.max(280,Math.min(760,box.clientWidth||760)),H=W<480?210:252,L=W<480?49:70,R=W<480?15:35,T=25,B=47;svg.setAttribute('viewBox',`0 0 ${W} ${H}`);svg.setAttribute('aria-hidden','true');const add=(tag,attrs,text)=>{const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(text!==undefined)n.textContent=text;svg.append(n);return n};
 const stamp=s=>Date.parse(s.date+'T12:00:00Z'),start=stamp(list[0]),end=stamp(list.at(-1)),x=s=>start===end?(L+W-R)/2:L+(stamp(s)-start)/(end-start)*(W-L-R),y=v=>T+(hi-v)/(hi-lo)*(H-T-B);const steps=chartMode==='rating'?Math.max(1,Math.min(4,Math.round((hi-lo)*10))):Math.max(1,Math.min(4,Math.round(hi-lo)));
 for(let i=0;i<=steps;i++){let v=hi-(hi-lo)*i/steps;v=chartMode==='rating'?Math.round(v*10)/10:Math.round(v);const yy=y(v);add('line',{x1:L,x2:W-R,y1:yy,y2:yy,class:'axis'});add('text',{x:L-10,y:yy+4,'text-anchor':'end'},chartMode==='rating'?dec(v):fmt.format(v))}
 if(list.length>1){const points=list.map(s=>`${x(s)},${y(val(s))}`).join(' ');add('polyline',{points,class:'line'})}
 const interval=Math.max(1,Math.ceil(list.length/40));list.forEach((s,i)=>{if(i%interval===0||i===list.length-1){const point=add('circle',{cx:x(s),cy:y(val(s)),r:5,class:'point'});const title=document.createElementNS(ns,'title');title.textContent=displayDate(s.date)+' : '+(chartMode==='rating'?dec(val(s)):fmt.format(val(s)));point.append(title)}});
 const indexes=list.length===1?[0]:[...new Set([0,Math.floor((list.length-1)/2),list.length-1])];indexes.forEach(i=>{const s=list[i],xx=x(s);if(i!==0&&i!==list.length-1&&(xx-x(list[0])<110||x(list.at(-1))-xx<110))return;add('text',{x:xx,y:H-19,'text-anchor':i===0&&list.length>1?'start':i===list.length-1&&list.length>1?'end':'middle'},displayDate(s.date))});const s=list.at(-1);add('text',{x:x(s),y:y(val(s))-11,class:'point-label','text-anchor':list.length>1?'end':'middle'},chartMode==='rating'?dec(val(s)):fmt.format(val(s)));box.append(svg);box.setAttribute('aria-label',`${chartMode==='rating'?'Note Google':'Nombre d’avis'} : ${list.length} relevé(s), dernière valeur ${val(s)}`);set('chart-note',list.length===1?'Un seul relevé : ajoutez une nouvelle date pour visualiser une évolution.':'Dates espacées proportionnellement au temps. Axe vertical adapté aux valeurs observées. Les valeurs sont détaillées dans le tableau ci-dessous.');
}
function resetReview(){editReviewId=null;$('review-form').reset();$('review-date').value=today();set('review-save','Ajouter l’avis');$('review-cancel').hidden=true}
function renderReviews(){const box=$('reviews-list');box.replaceChildren();const reviews=[...state.agencies[page].reviews].sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));if(!reviews.length){empty(box,'Aucun avis ajouté','Consultez les derniers avis sur Google puis ajoutez ceux que vous souhaitez suivre.');return}for(const r of reviews){const card=el('article',undefined,'review'),top=el('div',undefined,'review-top'),info=el('div');info.append(el('strong',r.author||'Auteur non renseigné'),el('p',displayDate(r.date),'muted tiny'));const stars=el('span','★'.repeat(r.rating)+'☆'.repeat(5-r.rating),'stars');stars.setAttribute('aria-label',`${r.rating} sur 5 étoiles`);top.append(info,stars);card.append(top);if(r.text)card.append(el('p',r.text,'review-text'));const buttons=el('div',undefined,'review-actions');buttons.dataset.edit='';buttons.hidden=!canEdit();buttons.append(action('Modifier',()=>{editReviewId=r.id;$('review-details').open=true;$('review-date').value=r.date;$('review-rating').value=String(r.rating);$('review-author').value=r.author;$('review-text').value=r.text;set('review-save','Enregistrer la modification');$('review-cancel').hidden=false;$('review-date').focus()}),action('Supprimer',async()=>{if(!canEdit()||busy)return;if(confirm('Supprimer cet avis du suivi partagé ?')){const next=clone();next.agencies[page].reviews=next.agencies[page].reviews.filter(x=>x.id!==r.id);const ok=await commit(next);if(ok&&editReviewId===r.id)resetReview();msg('review-msg',ok?'Avis supprimé pour tous les utilisateurs.':writeFailed(),!ok)}},'text-btn danger'));card.append(buttons);box.append(card)}}
function renderCompare(){const rows=agencies.map(a=>({a,s:latest(a.id)})),tracked=rows.filter(x=>x.s),best=tracked.length?Math.max(...tracked.map(x=>x.s.rating)):null,total=tracked.reduce((n,x)=>n+x.s.count,0);set('total-count',tracked.length?fmt.format(total):'—');set('total-note',`${tracked.length} agence(s) avec un relevé`);set('best-rating',best===null?'—':dec(best)+' / 5');set('best-name',tracked.filter(x=>x.s.rating===best).map(x=>x.a.short).join(', '));set('tracked',String(tracked.length));const table=$('compare-table');table.replaceChildren();const links=$('agency-links');links.replaceChildren();for(const {a,s} of rows){const tr=el('tr'),td=el('td'),link=el('a',a.short);link.href=a.page;td.append(link);const date=el('td',s?displayDate(s.date):'—');if(s?.source==='initial')date.append(el('span','à vérifier','table-tag'));const g=goal(s);tr.append(td,date,el('td',s?fmt.format(s.count):'—'),el('td',s?dec(s.rating):'—'),el('td',g?dec(g.target):'—'),el('td',goalLabel(g)));table.append(tr);const button=el('a','Consulter '+a.short,'btn secondary');button.href=a.page;links.append(button)}for(const [id,field,max] of [['compare-ratings','rating',5],['compare-counts','count',Math.max(1,...tracked.map(x=>x.s.count))]]){const box=$(id);box.replaceChildren();for(const {a,s} of rows){const wrapper=el('div'),label=el('div',undefined,'bar-label'),v=s?.[field];label.append(el('span',a.short),el('span',v===undefined?'—':field==='rating'?dec(v)+' / 5':fmt.format(v)));const track=el('div',undefined,'bar-track'),bar=el('div',undefined,'bar-fill');bar.style.width=(v===undefined?0:100*v/max)+'%';track.append(bar);wrapper.append(label,track);box.append(wrapper)}}}
function render(){if(agency){renderMetrics();renderHistory();renderChart();renderReviews()}else renderCompare();refreshAccess()}
if(agency){const select=$('input-rating');select.append(new Option('Choisir une note',''));for(let i=10;i<=50;i++)select.append(new Option(dec(i/10)+' / 5',(i/10).toFixed(1)));fillSnapshot();$('review-date').max=today();resetReview();
 $('input-count').addEventListener('input',preview);select.addEventListener('change',preview);
 $('snapshot-form').addEventListener('submit',async e=>{e.preventDefault();if(!canEdit()||busy)return;const s={date:$('date').value,count:Number($('input-count').value),rating:Number(select.value),source:'manual'};if(!validSnapshot(s)||s.date>today()){msg('snapshot-msg','Relevé invalide : vérifiez la date, le nombre d’avis et la note.',true);return}const old=state.agencies[page].snapshots.find(x=>x.date===s.date);if(old&&(old.count!==s.count||old.rating!==s.rating)&&!confirm('Remplacer le relevé existant du '+displayDate(s.date)+' ?'))return;const next=clone(),list=next.agencies[page].snapshots;next.agencies[page].snapshots=[...list.filter(x=>x.date!==s.date),s].sort(sortDates);const ok=await commit(next);msg('snapshot-msg',ok?'Relevé enregistré et partagé. Les indicateurs et graphiques ont été mis à jour.':writeFailed(),!ok)});
 window.addEventListener('resize',()=>renderChart());$('chart-rating').addEventListener('click',()=>{chartMode='rating';renderChart()});$('chart-count').addEventListener('click',()=>{chartMode='count';renderChart()});
 $('csv').addEventListener('click',()=>{const lines=['Date;Nombre d’avis;Note sur 5;Objectif;Avis 5 étoiles estimés;Minimum;Maximum;Source'];for(const s of state.agencies[page].snapshots){const g=goal(s);lines.push([s.date,s.count,dec(s.rating),dec(g.target),g.done?0:g.estimate,g.done?0:g.min,g.done?0:g.max,s.source==='manual'?'Relevé manuel':'Initial à vérifier'].join(';'))}download('ais-'+page+'-historique.csv','\uFEFF'+lines.join('\r\n'),'text/csv;charset=utf-8')});
 $('review-cancel').addEventListener('click',resetReview);
 $('review-form').addEventListener('submit',async e=>{e.preventDefault();if(!canEdit()||busy)return;const r={id:editReviewId||makeId(),date:$('review-date').value,rating:Number($('review-rating').value),author:$('review-author').value.trim(),text:$('review-text').value.trim()};if(!validDate(r.date)||r.date>today()||!Number.isInteger(r.rating)||r.rating<1||r.rating>5){msg('review-msg','Vérifiez la date et la note.',true);return}const next=clone(),list=next.agencies[page].reviews;next.agencies[page].reviews=[...list.filter(x=>x.id!==r.id),r];const ok=await commit(next);if(ok)resetReview();msg('review-msg',ok?'Avis enregistré et partagé.':writeFailed(),!ok)});
}
render();startCloud();
})();
