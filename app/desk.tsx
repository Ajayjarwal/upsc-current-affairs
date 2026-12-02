'use client';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useTheme } from 'next-themes';
import { BookOpen, Search, Plus, Bookmark, ArrowUpRight, ArrowDownToLine, Upload, ChevronRight, ChevronLeft, X, SlidersHorizontal, CalendarDays, Globe2, Landmark, Leaf, FlaskConical, Mountain, History, Users, Shield, Scale, Layers3, Check, Pencil, Trash2, Bold, Italic, Underline, List, ListOrdered, Link2, Table2, Highlighter, PanelLeftClose, Sparkles, FileText, RefreshCw, Menu, AlertCircle, ImagePlus, ChevronDown, Moon, Sun, PanelLeftOpen, LayoutGrid, Wheat, FileDown } from 'lucide-react';
import { Article, SUBJECTS, PAPERS, articleSchema, blankArticle, today, formatNewsDate, isMonthOnly } from './model';
import { safeHtml, plainText } from './sanitize';
import { useModal } from './use-modal';
import { imageMarkup, prepareArticleImage } from './images';
import { blankExample, exampleSchema, EXAMPLE_PAPERS, EXAMPLE_TOPIC_SUGGESTIONS, exampleImportTemplate, exampleImportPrompt } from './example-model';
import ExamplesBank from './examples-bank';
import CompactExampleEditor from './compact-example-editor';
import ImportHistory from './import-history';
import PdfExport from './pdf-export';
import NoteHistory from './note-history';
import RecallDialog from './recall-dialog';
import { splitImport } from './import-batches';
type Collection = 'articles' | 'examples';

const subjectIcons:Record<string,typeof BookOpen>={Agriculture:Wheat,Economy:Layers3,'Environment & Ecology':Leaf,Ethics:Scale,Geography:Mountain,History,'Internal Security':Shield,'International Relations':Globe2,'Polity & Governance':Landmark,'Science & Technology':FlaskConical,'Society & Social Justice':Users};
const shortSubject=(s:string)=>s.replace(' & Governance','').replace(' & Ecology','').replace(' & Social Justice','');
const subjectColors:Record<string,string>={Agriculture:'green',Economy:'amber','Environment & Ecology':'green',Ethics:'rose',Geography:'green',History:'amber','Internal Security':'blue','International Relations':'blue','Polity & Governance':'purple','Science & Technology':'rose','Society & Social Justice':'purple'};
const colorFor=(s:string)=>subjectColors[s]||'gray';
const monthLabel=(d:string)=>new Date(d.slice(0,7)+'-01T12:00:00').toLocaleDateString('en-IN',{month:'long',year:'numeric'});
const download=(name:string,value:unknown)=>{const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
const example={schema:'upsc-desk/1',articles:[{id:'replace-with-unique-article-id',title:'Replace with the news headline',subjects:['Economy','Environment & Ecology'],tags:['Agriculture','MSP'],newsDate:today(),gsPaper:['GS III','Prelims'],summary:'A short, factual overview of the article.',contentHtml:'<h2>Why in news?</h2><p>Write the current development here.</p><h2>Key facts</h2><ul><li><strong>Key term:</strong> Explain it simply.</li></ul><h2>Background & syllabus connection</h2><p>Add relevant static concepts.</p><h2>Prelims pointers</h2><ul><li>Exam-relevant fact</li></ul><h2>Mains relevance</h2><p>Significance, challenges and way forward.</p>',sourceName:'Original publication',sourceUrl:'https://example.com/article',status:'Unread',bookmarked:false}]};
const prompt='Convert the news I provide into JSON for my UPSC Current Affairs Desk. Return only valid JSON, using this schema and the exact allowed subject and GS paper values. Put one or more subjects in a subjects array; an article can belong to multiple subjects. Use a unique stable id per article; preserve an existing id if supplied. Use the actual news date for newsDate (YYYY-MM-DD). If only the issue month is known, use YYYY-MM. Ask if neither is known. Do not invent facts, dates or source links. Keep explanations simple and concise. Use contentHtml with h2, p, strong, ul, li and tables. Include supplied images with img tags and their provided URLs; do not invent image links. Separate why in news, key facts, background/static syllabus connection, prelims pointers and mains relevance. Include original source link when available. Subjects: '+SUBJECTS.join(', ')+'. GS paper values: '+PAPERS.join(', ')+'. JSON example (replace all placeholder content):\n'+JSON.stringify(example,null,2);

type ApiResults={GET:{articles:Article[]};POST:{inserted:number;updatedAt?:string};PUT:{updatedAt:string};DELETE:{ok:boolean}};
async function requestApi<M extends keyof ApiResults='GET'>(collection:Collection,method:M='GET' as M,body?:unknown,signal?:AbortSignal):Promise<ApiResults[M]> {
 const raw=body as {articles?:Article[];article?:Article;expectedUpdatedAt?:string;import?:{sourceName:string};includeTimestamp?:boolean}|undefined;
 const payload=collection==='examples'&&raw?(method==='POST'?{examples:raw.articles,import:raw.import,includeTimestamp:raw.includeTimestamp}:method==='PUT'?{example:raw.article,expectedUpdatedAt:raw.expectedUpdatedAt}:body):body;
 const r=await fetch('/api/'+collection,{method,headers:{'X-Requested-With':'XMLHttpRequest',...(body?{'Content-Type':'application/json'}:{})},body:payload?JSON.stringify(payload):undefined,cache:'no-store',signal});
 if(r.status===401){window.location.assign('/login');throw new Error('Your session has expired. Please sign in again.');}
 const d=await r.json() as ApiResults[M]&{error?:string;examples?:Article[];articles?:Article[]};if(collection==='examples'&&method==='GET')d.articles=d.examples;if(!r.ok)throw new Error(d.error || 'Something went wrong. Please try again.');return d;
}

type Account={displayName:string;email:string;signOutUrl:string};
export default function Desk({account,collection='articles'}:{account:Account;collection?:Collection}) {
 const isExamples=collection==='examples';
 const papers=isExamples?EXAMPLE_PAPERS:PAPERS;
 const newEntry=isExamples?blankExample:blankArticle;
 const entryLabel=isExamples?'example':'note';
 function api<M extends keyof ApiResults='GET'>(method:M='GET' as M,body?:unknown){return requestApi(collection,method,body);}

 const {resolvedTheme,setTheme}=useTheme();
 const darkTheme=resolvedTheme==='dark';
 const [articles,setArticles]=useState<Article[]>([]),[loading,setLoading]=useState(true),[loadError,setLoadError]=useState('');
 const [selectedSubjects,setSelectedSubjects]=useState<string[]>([]);
 const [view,setView]=useState('all'),[search,setSearch]=useState(''),[tag,setTag]=useState(''),[month,setMonth]=useState(''),[year,setYear]=useState(''),[paper,setPaper]=useState(''),[status,setStatus]=useState(''),[sort,setSort]=useState('newest');
 const [filters,setFilters]=useState(false),[selected,setSelected]=useState<string|null>(null),[editor,setEditor]=useState<Article|null>(null),[importOpen,setImportOpen]=useState(false),[toast,setToast]=useState(''),[sidebarOpen,setSidebarOpen]=useState(false),[mobileReader,setMobileReader]=useState(false),[busy,setBusy]=useState(false);
 const [refreshError,setRefreshError]=useState('');
 const requestVersion=useRef(0);
 const [recallOpen,setRecallOpen]=useState(false);
 const [versionEntry,setVersionEntry]=useState<Article|null>(null);
 const [historyOpen,setHistoryOpen]=useState(false),[pdfOpen,setPdfOpen]=useState(false);
 const [discardAction,setDiscardAction]=useState<null|(()=>void)>(null);
 const searchRef=useRef<HTMLInputElement>(null),menuRef=useRef<HTMLButtonElement>(null),closeNavRef=useRef<HTMLButtonElement>(null);
 const [readerExpanded,setReaderExpanded]=useState(false);
 const [noteListHeight,setNoteListHeight]=useState(100);
 const [collectionLayout,setCollectionLayout]=useState<'notes'|'cards'>('notes');
 const [cardReader,setCardReader]=useState(false);
 const cardTitleRef=useRef<HTMLHeadingElement>(null),lastCardRef=useRef<HTMLButtonElement>(null);
 function backToCards(){setCardReader(false);setReaderExpanded(false);setMobileReader(false);requestAnimationFrame(()=>lastCardRef.current?.focus());}
 const expandRef=useRef<HTMLButtonElement>(null);
 useEffect(()=>{if(!sidebarOpen)return;const menu=menuRef.current;closeNavRef.current?.focus();const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();setSidebarOpen(false);}};document.addEventListener('keydown',key);return()=>{document.removeEventListener('keydown',key);menu?.focus();};},[sidebarOpen]);
 async function reload(background=false,signal?:AbortSignal) {
  const version=++requestVersion.current;
  try {
   const result=await requestApi(collection,'GET',undefined,signal);
   if(signal?.aborted||version!==requestVersion.current)return;
   setArticles(result.articles);
   setLoadError('');
   setRefreshError('');
  } catch(error) {
   if(signal?.aborted||version!==requestVersion.current)return;
   if(background)setRefreshError('The collection could not be refreshed. Retry to see the latest saved entries.');
   else setLoadError((error as Error).message);
  } finally {
   if(!signal?.aborted&&version===requestVersion.current)setLoading(false);
  }
 }
 const loadCollection=useEffectEvent((signal:AbortSignal)=>{void reload(false,signal);});
 useEffect(()=>{
  const controller=new AbortController();
  queueMicrotask(()=>{if(!controller.signal.aborted)loadCollection(controller.signal);});
  const key=(e:KeyboardEvent)=>{if((e.metaKey||e.ctrlKey)&&e.key==='k'){e.preventDefault();searchRef.current?.focus();}};
  document.addEventListener('keydown',key);
  return()=>{controller.abort();document.removeEventListener('keydown',key);};
 },[]);
 useEffect(()=>{
  if(!readerExpanded)return;
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!document.querySelector('[role="dialog"],[role="alertdialog"]')){e.preventDefault();setReaderExpanded(false);expandRef.current?.focus();}};
  document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key);
 },[readerExpanded]);
 useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(''),4500);return()=>clearTimeout(t);},[toast]);
 const tags=useMemo(()=>[...new Set(articles.flatMap(a=>a.tags))].sort(),[articles]);
 const years=useMemo(()=>[...new Set(articles.map(a=>a.newsDate.slice(0,4)))].sort().reverse(),[articles]);
 const filtered=useMemo(()=>articles.filter(a=>(!selectedSubjects.length||a.subjects.some(s=>selectedSubjects.includes(s)))&&(view!=='bookmarks'||a.bookmarked)&&(!tag||a.tags.includes(tag))&&(!month||a.newsDate.slice(5,7)===month)&&(!year||a.newsDate.startsWith(year))&&(!paper||a.gsPaper.includes(paper))&&(!status||a.status===status)&&(!search||[a.title,a.summary,plainText(a.contentHtml),...a.subjects,...a.tags].join(' ').toLowerCase().includes(search.toLowerCase()))).sort((a,b)=>sort==='title'?a.title.localeCompare(b.title):sort==='oldest'?a.newsDate.localeCompare(b.newsDate):b.newsDate.localeCompare(a.newsDate)),[articles,selectedSubjects,view,tag,month,year,paper,status,search,sort]);
 const active=filtered.find(a=>a.id===selected)||filtered[0]||null;
 const showingCard=cardReader&&!!active;
 const wideReader=readerExpanded&&!!active;
 const activeIndex=filtered.findIndex(entry=>entry.id===active?.id);
 const moveCard=useCallback((delta:number)=>{
  const next=filtered[activeIndex+delta];
  if(next)setSelected(next.id);
 },[activeIndex,filtered]);
 useEffect(()=>{
  if(collectionLayout==='cards'&&showingCard)cardTitleRef.current?.focus();
 },[collectionLayout,showingCard,active?.id]);
 useEffect(()=>{
  if(collectionLayout!=='cards'||!showingCard)return;
  function handleKey(event:KeyboardEvent){
   if(event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||
     document.querySelector('[role="dialog"],[role="alertdialog"]')||
     (event.target instanceof Element&&event.target.closest('input,textarea,select,[contenteditable="true"]')))return;
   if(event.key==='Escape'){event.preventDefault();backToCards();}
   if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();moveCard(event.key==='ArrowLeft'?-1:1);}
  }
  document.addEventListener('keydown',handleKey);
  return()=>document.removeEventListener('keydown',handleKey);
 },[collectionLayout,showingCard,moveCard]);
 const nFilters=selectedSubjects.length+[tag,month,year,paper,status].filter(Boolean).length;
 const reset=()=>{setSearch('');setTag('');setMonth('');setYear('');setPaper('');setStatus('');setSelectedSubjects([]);setView('all');};
 function applySavedEntry(entry:Article) {
  requestVersion.current++;
  setLoading(false);
  setArticles(previous=>previous.some(item=>item.id===entry.id)
   ?previous.map(item=>item.id===entry.id?entry:item):[entry,...previous]);
 }
 async function saveExisting(entry:Article) {
  const {updatedAt}=await api('PUT',{article:entry,expectedUpdatedAt:entry.updatedAt});
  applySavedEntry({...entry,updatedAt});
 }
 async function update(entry:Article) {
  setBusy(true);
  try{await saveExisting(entry);}catch(error){setToast((error as Error).message);}finally{setBusy(false);}
 }
 async function removeEntry(entry:Article|null) {
  if(!entry)return;
  setBusy(true);
  try {
   await api('DELETE',{id:entry.id});
   requestVersion.current++;
   setArticles(previous=>previous.filter(item=>item.id!==entry.id));
   setLoading(false);
   setDiscardAction(null);
   setMobileReader(false);
   setEditor(null);
   setToast(isExamples?'Example deleted.':'Note deleted.');
  } catch(error){setToast((error as Error).message);}finally{setBusy(false);}
 }
 async function save(entry:Article) {
  if(entry.updatedAt)await saveExisting(entry);
  else {
   const result=await api('POST',{articles:[entry],includeTimestamp:true});
   if(!result.inserted)throw new Error(isExamples?'This example ID already exists.':'This article ID already exists.');
   if(result.updatedAt)applySavedEntry({...entry,createdAt:result.updatedAt,updatedAt:result.updatedAt});
   else await reload(true);
  }
  setSelected(entry.id);
  reset();
  setEditor(null);
  setToast(isExamples?'Example saved to your collection.':'Note saved to your desk.');
 }
 const goSubject=(s:string)=>{setCardReader(false);setReaderExpanded(false);setSelectedSubjects(s==='All subjects'?[]:[s]);setView('all');setSidebarOpen(false);setMobileReader(false);};
 return <div className="app">
  <aside id="workspace-navigation" aria-hidden={!sidebarOpen} inert={!sidebarOpen} className={'sidebar '+(sidebarOpen?'sidebar-open':'')}>
   <Link className="brand" href="/" aria-label="Current Affairs home"><span className="brand-mark"><BookOpen size={23}/></span><span>Current Affairs<small>YOUR UPSC DESK</small></span></Link>
   <button ref={closeNavRef} className="sidebar-close icon-btn" onClick={()=>setSidebarOpen(false)} aria-label="Close navigation"><X size={20}/></button>
   <div className="workspace-label">PERSONAL WORKSPACE <span className="tiny-dot"/></div>
   <nav className="workspace-sections" aria-label="Workspace sections"><Link href="/" className={'nav-item '+(!isExamples?'active':'')} aria-current={!isExamples?'page':undefined}><BookOpen size={18}/><span>Current affairs</span></Link><Link href="/examples" className={'nav-item '+(isExamples?'active':'')} aria-current={isExamples?'page':undefined}><Sparkles size={18}/><span>Examples</span></Link></nav>
   <nav className="sidebar-actions" aria-label="Article actions"><button className="nav-item" onClick={()=>{setSidebarOpen(false);setEditor(newEntry());}} disabled={!!loadError||loading}><Plus size={18}/><span>{isExamples?'Add example':'Add news'}</span></button><button className="nav-item" onClick={()=>{setSidebarOpen(false);setImportOpen(true);}}><Upload size={18}/><span>Import JSON</span></button></nav>
   <nav aria-label="Collections"><button className={'nav-item '+(view==='all'&&!selectedSubjects.length?'active':'')} onClick={()=>goSubject('All subjects')}><Layers3 size={18}/><span>{isExamples?'All examples':'All current affairs'}</span><b>{articles.length}</b></button>
   <button className={'nav-item '+(view==='bookmarks'?'active':'')} onClick={()=>{setCardReader(false);setReaderExpanded(false);setView('bookmarks');setSelectedSubjects([]);setSidebarOpen(false);setMobileReader(false);}}><Bookmark size={18}/><span>Bookmarked</span><b>{articles.filter(a=>a.bookmarked).length}</b></button></nav>
   <div className="nav-caption">SUBJECTS <span>{SUBJECTS.length}</span></div>
   <nav aria-label="Subjects" className="subject-nav">{SUBJECTS.map(s=>{const Icon=subjectIcons[s]||BookOpen;return <button key={s} className={'nav-item '+(selectedSubjects.includes(s)?'active':'')} onClick={()=>goSubject(s)}><Icon size={17}/><span>{shortSubject(s)}</span><b>{articles.filter(a=>a.subjects.includes(s)).length||'–'}</b></button>;})}</nav>
   <div className="sidebar-bottom"><button className="nav-item theme-toggle" role="switch" aria-label="Dark theme" aria-checked={darkTheme} onClick={()=>setTheme(darkTheme?'light':'dark')}><Moon size={18}/><span>Dark theme</span><span className="theme-switch" aria-hidden="true"><i/></span></button><AccountMenu account={account} onPdf={()=>{setSidebarOpen(false);setPdfOpen(true);}} onHistory={()=>{setSidebarOpen(false);setHistoryOpen(true);}}/></div>
  </aside>
  <button className={'nav-scrim '+(sidebarOpen?'is-open':'')} aria-label="Close navigation" aria-hidden={!sidebarOpen} tabIndex={-1} onClick={()=>setSidebarOpen(false)}/>
  <main>
   <div className="page-content">
   <div className="page-heading"><div className="heading-copy"><div className="heading-title"><button ref={menuRef} className="icon-btn menu-btn" aria-label={sidebarOpen?"Close navigation":"Open navigation"} aria-expanded={sidebarOpen} aria-controls="workspace-navigation" onClick={()=>setSidebarOpen(open=>!open)}><Menu size={23}/></button><h1>{view==='bookmarks'?'Your bookmarks':(isExamples?'Examples':'Current affairs')}</h1><button className="page-theme-toggle" role="switch" aria-label="Dark theme" aria-checked={darkTheme} title={darkTheme?'Switch to light theme':'Switch to dark theme'} onClick={()=>setTheme(darkTheme?'light':'dark')}><span className="theme-icon-stack" aria-hidden="true"><Moon className="theme-icon-moon" size={19} strokeWidth={1.7}/><Sun className="theme-icon-sun" size={19} strokeWidth={1.7}/></span></button></div></div></div>
   <div className="collection-tools"><div className="collection-view-switch" role="group" aria-label="Collection view"><button className="button" aria-pressed={collectionLayout==='notes'} onClick={()=>{setCollectionLayout('notes');setCardReader(false);setReaderExpanded(false);setMobileReader(false);}}><BookOpen size={16}/> {isExamples?'List':'Notes'}</button><button className="button" aria-pressed={collectionLayout==='cards'} onClick={()=>{setCollectionLayout('cards');setCardReader(false);setReaderExpanded(false);setMobileReader(false);}}><LayoutGrid size={16}/> Cards</button></div><div className="search-box"><Search size={18}/><input ref={searchRef} value={search} onChange={e=>setSearch(e.target.value)} placeholder={isExamples?'Search examples, subjects or topic tags...':'Search headlines, notes or tags...'} aria-label={isExamples?'Search examples':'Search all article content'}/><kbd>⌘ K</kbd>{search&&<button className="icon-btn" aria-label="Clear search" onClick={()=>setSearch('')}><X size={15}/></button>}</div><button className={'button filter-btn '+(filters?'selected':'')} onClick={()=>setFilters(!filters)} aria-expanded={filters}><SlidersHorizontal size={16}/> Filters {nFilters>0&&<span className="counter">{nFilters}</span>}</button><button className="button secondary" disabled={loading||!!loadError||!articles.length} onClick={()=>setRecallOpen(true)}>Practise recall</button><button className="button export-btn" onClick={()=>{download((isExamples?'upsc-examples-':'upsc-current-affairs-')+today()+'.json',isExamples?{schema:'upsc-examples/1',exportedAt:new Date().toISOString(),examples:articles}:{schema:'upsc-desk/1',exportedAt:new Date().toISOString(),articles});setToast('Full collection exported.');}} disabled={loading||!!loadError} title={isExamples?'Export all examples, including examples outside the current filters':'Export all notes, including notes outside the current filters'}><ArrowDownToLine size={16}/><span>Export all</span></button></div>
   {filters&&<div className="filter-panel"><label>{isExamples?'Topic tag':'Tag'}<select value={tag} onChange={e=>setTag(e.target.value)}><option value="">All tags</option>{tags.map(t=><option key={t}>{t}</option>)}</select></label>{!isExamples&&<><label>{isExamples?'Added month':'Month'}<select value={month} onChange={e=>setMonth(e.target.value)}><option value="">All months</option>{Array.from({length:12},(_,i)=><option key={i} value={String(i+1).padStart(2,'0')}>{new Date(2025,i,1).toLocaleString('en',{month:'long'})}</option>)}</select></label><label>{isExamples?'Added year':'Year'}<select value={year} onChange={e=>setYear(e.target.value)}><option value="">All years</option>{years.map(y=><option key={y}>{y}</option>)}</select></label></>}<label>Paper<select value={paper} onChange={e=>setPaper(e.target.value)}><option value="">All papers</option>{papers.map(p=><option key={p}>{p}</option>)}</select></label>{!isExamples&&<label>Revision<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>{['Unread','Read','Revised'].map(s=><option key={s}>{s}</option>)}</select></label>}<button className="text-btn" onClick={reset}>Reset filters</button></div>}
   <fieldset className="subject-filter-checks"><legend>Subjects <span>Match any selected subject</span></legend><div className="subject-filter-options"><label className={!selectedSubjects.length?'is-selected':''}><input type="checkbox" checked={!selectedSubjects.length} onChange={()=>setSelectedSubjects([])}/><span>All subjects</span></label>{SUBJECTS.map(s=><label key={s} className={selectedSubjects.includes(s)?'is-selected':''}><input type="checkbox" checked={selectedSubjects.includes(s)} onChange={e=>{const checked=e.target.checked;setSelectedSubjects(current=>checked?[...current,s]:current.filter(value=>value!==s));}}/><span>{s}</span></label>)}</div></fieldset>
   <div className="collection-meta"><span><b>{selectedSubjects.length===1?shortSubject(selectedSubjects[0]):selectedSubjects.length>1?selectedSubjects.length+' subjects':(view==='bookmarks'?(isExamples?'Bookmarked examples':'Bookmarked notes'):(isExamples?'All examples':'All notes'))}</b><span className="count-label">{filtered.length} {filtered.length===1?entryLabel:(isExamples?'examples':'notes')}</span>{(nFilters>0||search)&&<button className="text-btn" onClick={reset}>Clear filters</button>}</span><label className="sort-label">Sort by <select aria-label={isExamples?'Sort examples':'Sort notes'} value={sort} onChange={e=>setSort(e.target.value)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="title">Title A–Z</option></select></label></div>
   {refreshError&&<div className="form-error" role="status">{refreshError} <button className="text-btn" onClick={()=>void reload(true)}>Retry refresh</button></div>}
   {loadError?<div className="error-state"><AlertCircle/><h2>We couldn&apos;t load your collection</h2><p>{loadError}</p><button className="button primary" onClick={()=>void reload()}><RefreshCw size={16}/> Try again</button></div>:
   isExamples?<ExamplesBank layout={collectionLayout==='cards'?'cards':'list'} key={JSON.stringify([collectionLayout,selectedSubjects,view,search,tag,month,year,paper,status,sort])} entries={filtered} loading={loading} busy={busy} hasEntries={!!articles.length} onEdit={setEditor} onBookmark={entry=>void update({...entry,bookmarked:!entry.bookmarked})} onNew={()=>setEditor(newEntry())} onImport={()=>setImportOpen(true)} onReset={reset}/>:
   collectionLayout==='cards'&&!showingCard?<section className="recall-collection" aria-label={isExamples?'Example cards':'Article cards'}>
    <div className="recall-intro"><div><h2>{isExamples?'Recall an example':'Recall the story'}</h2><p>{isExamples?'Recall the facts and where to use them, then open the example to check.':'Read a headline, recall the key points, then open the article to check.'}</p></div></div>
    {loading?<div className="list-message"><span className="spinner"/>Loading your collection…</div>:filtered.length?<div className="recall-grid">{filtered.map(a=><button key={a.id} ref={a.id===selected?lastCardRef:undefined} className="recall-card" onClick={()=>{setSelected(a.id);setCardReader(true);setReaderExpanded(true);setMobileReader(true);}}><h2>{a.title}</h2></button>)}</div>:<div className="empty-list"><span className="empty-icon"><LayoutGrid size={28}/></span><h2>{articles.length?'No matching cards':(isExamples?'Your examples will appear here':'Your headlines will appear here')}</h2><p>{articles.length?'Try a different search or clear your filters.':(isExamples?'Add or import an example to start recalling.':'Add or import an article to start recalling.')}</p><button className="button primary" onClick={()=>articles.length?reset():setEditor(newEntry())}>{articles.length?'Clear filters':(isExamples?'Add your first example':'Add your first note')}</button></div>}
   </section>:
   <div className={'reading-workspace '+(collectionLayout==='cards'?'recall-reader card-reading-workspace ':'')+(mobileReader?'show-reader ':'')+(wideReader?'reader-wide':'')}>
    <section id="news-notes" className="note-list" inert={wideReader} aria-hidden={wideReader} aria-label={isExamples?'Examples':'News notes'}><div className="note-list-content">
    <div className="note-list-size">
      <label htmlFor="notes-list-height">List height</label>
      <input id="notes-list-height" type="range" min={25} max={100} step={5} value={noteListHeight}
        aria-controls="notes-list-items" aria-valuetext={noteListHeight===100?'Fit to article':noteListHeight+' percent'}
        onChange={event=>setNoteListHeight(event.currentTarget.valueAsNumber)}/>
      {noteListHeight<100&&<button onClick={()=>setNoteListHeight(100)}>Fit to article</button>}
    </div>
    <div className="note-list-track"><div id="notes-list-items" className="note-list-items" style={{height:noteListHeight+'%'}}>{loading?<div className="list-message"><span className="spinner"/>Loading your collection…</div>:filtered.length?filtered.map(a=><button className={'note-card '+(a.id===active?.id?'selected':'')} key={a.id} onClick={()=>{setSelected(a.id);setMobileReader(true);}}><div className="note-card-top"><h2>{a.title}</h2>{!isExamples&&<time className="note-date" dateTime={a.newsDate}>{a.newsDate.length===7?formatNewsDate(a.newsDate):new Date(a.newsDate+'T12:00:00').toLocaleDateString('en-IN',{day:'numeric',month:'short'})}</time>}</div></button>):<div className="empty-list"><span className="empty-icon"><BookOpen size={28}/></span><h2>{articles.length?(isExamples?'No matching examples':'No matching notes'):'A fresh page, just for you.'}</h2><p>{articles.length?'Try a different search or clear your filters.':(isExamples?'Save real cases, initiatives and stories to use in your mains answers.':'Your news, ideas and exam connections will live here.')}</p><button className="button primary" onClick={()=>articles.length?reset():setEditor(newEntry())}>{articles.length?'Clear filters':<><Plus size={16}/>{isExamples?' Add your first example':' Add your first note'}</>}</button>{!articles.length&&<button className="text-btn" onClick={()=>setImportOpen(true)}>Or import from ChatGPT <ArrowUpRight size={14}/></button>}</div>}</div></div>
    <div className="list-footer"><span className="tiny-dot"/>{loading?'Connecting…':'Saved online · private to you'}</div>
    </div></section>
    <section id="article-reader" className="reader" aria-label={isExamples?'Example reader':'Article reader'}>
    {active?<><div className="reader-toolbar"><button className={'icon-btn reader-back '+(collectionLayout==='cards'?'recall-back':'')} onClick={()=>collectionLayout==='cards'?backToCards():(setReaderExpanded(false),setMobileReader(false))} aria-label={collectionLayout==='cards'?'Back to cards':'Back to notes'}><ChevronLeft size={18}/>{collectionLayout==='cards'&&<span>Back to cards</span>}</button><span className="reader-kicker">IN YOUR COLLECTION</span><div><button hidden={collectionLayout==='cards'} ref={expandRef} className="icon-btn expand-reader" aria-label={readerExpanded?'Show all notes':'Hide all notes'} title={readerExpanded?'Show all notes (Esc)':'Hide all notes to widen the reader'} aria-pressed={readerExpanded} aria-controls="news-notes" onClick={()=>setReaderExpanded(value=>!value)}>{readerExpanded?<PanelLeftOpen size={18}/>:<PanelLeftClose size={18}/>}</button><button className={'icon-btn '+(active.bookmarked?'bookmarked':'')} aria-label={active.bookmarked?'Remove bookmark':(isExamples?'Bookmark example':'Bookmark note')} onClick={()=>update({...active,bookmarked:!active.bookmarked})} disabled={busy}><Bookmark size={17} fill={active.bookmarked?'currentColor':'none'}/></button><button className="icon-btn" title="Version history" aria-label="Version history" onClick={()=>setVersionEntry(active)}><History size={17}/></button><button className="button edit-btn" onClick={()=>setEditor({...active})}><Pencil size={14}/>{isExamples?' Edit example':' Edit note'}</button><button className="icon-btn delete-btn" aria-label={isExamples?'Delete example':'Delete note'} onClick={()=>setDiscardAction(()=>()=>removeEntry(active))} disabled={busy}><Trash2 size={16}/></button></div></div>
     {collectionLayout==='cards'&&<nav className="recall-navigation card-reader-navigation" aria-label="Article navigation"><button className="button secondary" disabled={activeIndex<=0} onClick={()=>moveCard(-1)}><ChevronLeft size={16}/> Previous</button><button className="button secondary" disabled={activeIndex>=filtered.length-1} onClick={()=>moveCard(1)}>Next <ChevronRight size={16}/></button></nav>}
     <article className="article"><div className="article-labels">{active.subjects.map(s=><span key={s} className={'subject-badge '+colorFor(s)}>{s}</span>)}{active.gsPaper.map(p=><span key={p} className="paper-badge">{p}</span>)}</div><h2 ref={cardTitleRef} tabIndex={-1} className="article-title">{active.title}</h2>{active.summary&&<p className="article-summary">{active.summary}</p>}<div className="prose" dangerouslySetInnerHTML={{__html:safeHtml(active.contentHtml)}}/>
     {(active.sourceName||active.sourceUrl)&&<div className="source-box"><span>SOURCE</span>{active.sourceUrl?<a href={active.sourceUrl} target="_blank" rel="noopener noreferrer">{active.sourceName||new URL(active.sourceUrl).hostname}<ArrowUpRight size={15}/></a>:<p>{active.sourceName}</p>}</div>}
     <div className="article-tags">{active.tags.map(t=><button key={t} onClick={()=>{setCardReader(false);setTag(t);setFilters(true);setReaderExpanded(false);setMobileReader(false);}}>#{t}</button>)}<span className="date-tag">{monthLabel(active.newsDate)}</span></div>
     <div className="revision-row"><span><Check size={17}/> Revision status</span><select aria-label="Revision status" value={active.status} disabled={busy} onChange={e=>update({...active,status:e.target.value as Article['status']})}>{['Unread','Read','Revised'].map(s=><option key={s}>{s}</option>)}</select></div>{active.createdAt&&<div className="added-date">Added {formatNewsDate(active.createdAt.slice(0,10))}{active.updatedAt!==active.createdAt?' · Edited '+formatNewsDate(active.updatedAt!.slice(0,10)):''}</div>}
     </article></>:<Welcome isExamples={isExamples} onNew={()=>setEditor(newEntry())} onImport={()=>setImportOpen(true)}/>}
    </section>
   </div>}
   <section className="stats" aria-label="Collection overview"><div><span className="stat-icon"><FileText size={19}/></span><span><b>{articles.length.toString().padStart(2,'0')}</b><small>{isExamples?'Total examples':'Total notes'}</small></span></div><div><span className="stat-icon"><CalendarDays size={19}/></span><span><b>{articles.filter(a=>a.newsDate.startsWith(today().slice(0,7))).length.toString().padStart(2,'0')}</b><small>This month</small></span></div><div><span className="stat-icon"><Layers3 size={19}/></span><span><b>{new Set(articles.flatMap(a=>a.subjects)).size.toString().padStart(2,'0')}<em> / {SUBJECTS.length}</em></b><small>Subjects covered</small></span></div><div><span className="stat-icon"><Bookmark size={19}/></span><span><b>{articles.filter(a=>a.bookmarked).length.toString().padStart(2,'0')}</b><small>Bookmarked</small></span></div></section>
   <footer className="page-footer"><span>Built for clarity. Kept for revision.</span><span>YOUR PERSONAL KNOWLEDGE, CONNECTED.</span></footer>
   </div>
  </main>
  {recallOpen&&<RecallDialog entries={articles} isExamples={isExamples} initialSubjects={selectedSubjects} storageKey={(isExamples?'upsc-example-recall:':'upsc-article-recall:')+account.email} onClose={()=>setRecallOpen(false)} onSaveQuestion={async entry=>{await saveExisting(entry);setToast('Recall question saved.');}}/>}
  {editor&&(isExamples?<CompactExampleEditor entry={editor} onHistory={()=>setVersionEntry(editor)} onSave={save} onClose={()=>setEditor(null)} onRemove={()=>setDiscardAction(()=>()=>removeEntry(editor))}/>:<Editor article={editor} onHistory={()=>setVersionEntry(editor)} onSave={save} onClose={()=>setEditor(null)}/>)}
  {importOpen&&<ImportModal isExamples={isExamples} existing={articles} onClose={()=>setImportOpen(false)}
    onImport={async(entries,sourceName)=>(await api('POST',{articles:entries,import:{sourceName}})).inserted}
    onComplete={async(inserted,skipped,firstId)=>{
     await reload(true);
     setImportOpen(false);
     reset();
     setSelected(firstId);
     setToast(inserted+(isExamples?' examples imported. ':' notes imported. ')+skipped+' existing IDs skipped.');
    }}
    onPartialClose={()=>{void reload(true);setImportOpen(false);}}/>}
  {versionEntry&&<NoteHistory entry={versionEntry} collection={collection} onClose={()=>setVersionEntry(null)} onRestored={async saved=>{applySavedEntry(saved);setEditor(null);setVersionEntry(null);setToast("Saved version restored.");}}/>}
  {pdfOpen&&<PdfExport initialCollection={collection} onClose={()=>setPdfOpen(false)}/>}
  {historyOpen&&<ImportHistory onClose={()=>setHistoryOpen(false)} onChange={()=>reload(true)}/>}
  {discardAction&&<DeleteEntryDialog isExamples={isExamples} busy={busy} onCancel={()=>setDiscardAction(null)} onDelete={discardAction}/>}
  {toast&&<div className="toast" role="status"><span>{toast}</span><button className="icon-btn" aria-label="Dismiss notification" onClick={()=>setToast('')}><X size={16}/></button></div>}
 </div>;
}


function AccountMenu({account,onHistory,onPdf}:{account:Account;onHistory:()=>void;onPdf:()=>void}) {
 const [open,setOpen]=useState(false);
 const root=useRef<HTMLDivElement>(null),button=useRef<HTMLButtonElement>(null);
 useEffect(()=>{if(!open)return;const outside=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))setOpen(false);};const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setOpen(false);button.current?.focus();}};document.addEventListener('pointerdown',outside);document.addEventListener('keydown',key,true);return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key,true);};},[open]);
 return <div className="account-control sidebar-account" ref={root}><button ref={button} className="account-button" aria-label="My account" aria-expanded={open} aria-controls="account-details" onClick={()=>setOpen(value=>!value)}><span className="avatar small">A</span><span>My account</span><ChevronDown size={13}/></button>{open&&<div className="account-details" id="account-details"><small>SIGNED IN</small><strong>{account.displayName}</strong><span>{account.email}</span><button className="account-history-button" onClick={()=>{setOpen(false);onHistory();}}><History size={16}/> Import history</button><button className="account-history-button" onClick={()=>{setOpen(false);onPdf();}}><FileDown size={16}/> Export to PDF</button><a href={account.signOutUrl}>Sign out <ArrowUpRight size={14}/></a></div>}</div>;
}

function Welcome({onNew,onImport,isExamples=false}:{onNew:()=>void;onImport:()=>void;isExamples?:boolean}) {
 if(isExamples)return <div className="welcome-article"><span className="eyebrow">YOUR MAINS EXAMPLE BANK</span><h2>Small examples.<br/><em>Lasting impact.</em></h2><p className="welcome-intro">Keep cases, initiatives and real stories ready for your answers. Choose subjects, GS papers and precise topic tags, then find the right example when you need it.</p><div className="welcome-callout"><Sparkles size={20}/><div><b>Bring an example from ChatGPT</b><p>The example import prompt suggests relevant tags from the material you provide. Review them before saving.</p><button className="text-btn" onClick={onImport}>Import examples <ArrowUpRight size={15}/></button></div></div><button className="button primary" style={{marginTop:24}} onClick={onNew}><Plus size={16}/> Add your first example</button></div>;

 return <><div className="reader-toolbar"><span className="reader-kicker"><Sparkles size={14}/> A DESK THAT GROWS WITH YOU</span><span className="guide-label">QUICK START</span></div><div className="welcome-article"><span className="welcome-number">01 / YOUR KNOWLEDGE, ORGANISED</span><h2>Today’s news.<br/><em>Tomorrow’s answers.</em></h2><p className="welcome-intro">Make sense of the headlines. Build a collection that connects current events to the UPSC syllabus.</p><div className="welcome-rule"/><div className="guide-step"><span>01</span><div><h3>Capture what matters</h3><p>Add a headline, source and news date. Write freely or use the built-in UPSC note structure.</p></div><FileText size={20}/></div><div className="guide-step"><span>02</span><div><h3>Find the connections</h3><p>Choose one or more subjects, add tags and link GS papers. Month and year labels take care of themselves.</p></div><Layers3 size={20}/></div><div className="guide-step"><span>03</span><div><h3>Return with purpose</h3><p>Search your collection, bookmark key notes and track what you’ve read and revised.</p></div><Bookmark size={20}/></div><div className="welcome-callout"><Sparkles size={19}/><div><b>Already taking notes with ChatGPT?</b><p>Import a single article or a batch of notes. Review them before adding to your collection.</p><button className="text-btn" onClick={onImport}>See the import format <ArrowUpRight size={15}/></button></div></div><button className="text-btn welcome-new" onClick={onNew}>Start with a blank note <ChevronRight size={15}/></button></div></>;
}

function Editor({article,onSave,onClose,onHistory,isExamples=false}:{onHistory:()=>void;article:Article;onSave:(a:Article)=>Promise<void>;onClose:()=>void;isExamples?:boolean}) {
 const papers=isExamples?EXAMPLE_PAPERS:PAPERS;
 const [a,setA]=useState<Article>({...article}),[tags,setTags]=useState(article.tags.join(', ')),[error,setError]=useState(''),[saving,setSaving]=useState(false),[dirty,setDirty]=useState(false),[askClose,setAskClose]=useState(false),[linkOpen,setLinkOpen]=useState(false),[url,setUrl]=useState(''),[imageOpen,setImageOpen]=useState(false),[imageUrl,setImageUrl]=useState(''),[imageDescription,setImageDescription]=useState(''),[imageBusy,setImageBusy]=useState(false);
 const [monthOnly,setMonthOnly]=useState(()=>isMonthOnly(article.newsDate));
 const content=useRef<HTMLDivElement>(null),selection=useRef<Range|null>(null),imageInput=useRef<HTMLInputElement>(null);
 useEffect(()=>{if(content.current)content.current.innerHTML=safeHtml(article.contentHtml);},[article.contentHtml]);
 useEffect(()=>{const old=document.body.style.overflow;document.body.style.overflow='hidden';const warn=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>{document.body.style.overflow=old;window.removeEventListener('beforeunload',warn);};},[dirty]);
 const change=(key:keyof Article,value:unknown)=>{setA(s=>({...s,[key]:value}));setDirty(true);};
 function command(cmd:string,value?:string){content.current?.focus();document.execCommand(cmd,false,value);setDirty(true);}

 function rememberImagePosition(){const range=window.getSelection();selection.current=range?.rangeCount&&content.current?.contains(range.getRangeAt(0).commonAncestorContainer)?range.getRangeAt(0).cloneRange():null;}
 function insertArticleImage(source:string,description=imageDescription){
  const html=imageMarkup(source,description),root=content.current;
  if(!root)return;
  if(root.innerHTML.length+html.length>1_500_000)throw new Error('This article has too many images. Remove an image or use an image URL.');
  root.focus();const browserSelection=window.getSelection();const range=selection.current;
  browserSelection?.removeAllRanges();
  if(range&&root.contains(range.commonAncestorContainer))browserSelection?.addRange(range);
  else{const end=document.createRange();end.selectNodeContents(root);end.collapse(false);browserSelection?.addRange(end);}
  command('insertHTML',html);rememberImagePosition();setError('');setImageOpen(false);setImageUrl('');setImageDescription('');
 }
 async function addImageFile(file:File){setImageBusy(true);setError('');try{insertArticleImage(await prepareArticleImage(file),imageDescription||file.name.replace(/\.[^.]+$/,''));}catch(e){setError((e as Error).message);}finally{setImageBusy(false);if(imageInput.current)imageInput.current.value='';}}
 async function submit(e:React.FormEvent){e.preventDefault();if(imageBusy)return;setError('');setSaving(true);try {const next={...a,tags:[...new Set(tags.split(',').map(t=>t.trim()).filter(Boolean))],contentHtml:safeHtml(content.current?.innerHTML||'')};if(!plainText(next.contentHtml).trim()&&!next.contentHtml.includes('<img '))throw new Error('Add some note content before saving.');const parsed=(isExamples?exampleSchema:articleSchema).safeParse(next);if(!parsed.success)throw new Error(parsed.error.issues.map(i=>i.path.join('.')+': '+i.message).join('; '));await onSave({...parsed.data,createdAt:a.createdAt,updatedAt:a.updatedAt});}catch(e){setError((e as Error).message);}finally{setSaving(false);}}
 const close=()=>{if(imageBusy)return;if(dirty)setAskClose(true);else onClose();};
 const dialogRef=useModal(()=>{if(!saving)close();});
 return <div className="overlay editor-overlay"><section ref={dialogRef} className="editor-dialog" role="dialog" aria-modal="true" aria-labelledby="editor-title"><div className="modal-header"><div><span className="eyebrow">MAKE THE CONNECTIONS</span><h2 id="editor-title">{isExamples?(article.updatedAt?'Edit example':'Add an example'):(article.updatedAt?'Edit your note':'Add to your desk')}</h2></div><button className="icon-btn" aria-label="Close editor" disabled={saving} onClick={close}><X size={21}/></button></div><form onSubmit={submit}><div className="editor-scroll">{article.updatedAt&&<button type="button" className="text-btn note-history-button" onClick={onHistory}><History size={15}/> Version history</button>}<label className="field">{isExamples?'Example title':'Headline'}<input autoFocus required maxLength={300} placeholder={isExamples?'What does this example illustrate?':'What is the news about?'} value={a.title} onChange={e=>change('title',e.target.value)}/></label><fieldset className="paper-choices subject-choices"><legend>Subjects <small>Select one or more</small></legend>{SUBJECTS.map(s=><label key={s}><input type="checkbox" checked={a.subjects.includes(s)} onChange={e=>change('subjects',e.target.checked?[...a.subjects,s]:a.subjects.filter(value=>value!==s))}/>{s}</label>)}</fieldset>{!isExamples&&<div className="field-grid"><label className="field">Date precision<select value={monthOnly?'month':'day'} onChange={e=>{const useMonth=e.target.value==='month';setMonthOnly(useMonth);change('newsDate',useMonth?a.newsDate.slice(0,7):'');}}><option value="day">Exact date</option><option value="month">Month and year only</option></select></label><label className="field">{monthOnly?'Issue month':'News date'}{monthOnly?<input type="text" required pattern="[0-9]{4}-(0[1-9]|1[0-2])" maxLength={7} placeholder="YYYY-MM" value={a.newsDate} onChange={e=>change('newsDate',e.target.value)}/>:<input type="date" required value={a.newsDate} onChange={e=>change('newsDate',e.target.value)}/>}</label></div>}<label className="field">{isExamples?'Topic tags':'Tags'} <small>Separate with commas</small><input placeholder={isExamples?'Water & sanitation, Poverty, Local governance':'Agriculture, MSP, Farmers'} value={tags} onChange={e=>{setTags(e.target.value);setDirty(true);}}/></label>{isExamples&&<div className="example-tag-suggestions"><span>Quick tags</span>{EXAMPLE_TOPIC_SUGGESTIONS.map(t=><button type="button" key={t} className="button secondary" aria-pressed={tags.split(',').map(v=>v.trim()).includes(t)} onClick={()=>{const existing=tags.split(',').map(v=>v.trim()).filter(Boolean);setTags((existing.includes(t)?existing.filter(v=>v!==t):[...existing,t]).join(', '));setDirty(true);}}>{t}</button>)}</div>}<fieldset className="paper-choices"><legend>{isExamples?'GS paper · choose one or more':'UPSC paper'}</legend>{papers.map(p=><label key={p}><input type="checkbox" checked={a.gsPaper.includes(p)} onChange={e=>change('gsPaper',e.target.checked?[...a.gsPaper,p]:a.gsPaper.filter(s=>s!==p))}/>{p}</label>)}</fieldset><label className="field">Short overview <small>{isExamples?'Optional · shown above your example':'Optional · shown above your article notes'}</small><textarea rows={2} maxLength={2000} placeholder={isExamples?'The example in one or two sentences.':'The main development in a sentence or two.'} value={a.summary} onChange={e=>change('summary',e.target.value)}/></label>
 <div className="field"><span>Notes</span><div className="rich-editor"><div className="format-toolbar"><button type="button" title="Bold" aria-label="Bold" onMouseDown={e=>e.preventDefault()} onClick={()=>command('bold')}><Bold size={16}/></button><button type="button" title="Italic" aria-label="Italic" onMouseDown={e=>e.preventDefault()} onClick={()=>command('italic')}><Italic size={16}/></button><button type="button" title="Underline" aria-label="Underline" onMouseDown={e=>e.preventDefault()} onClick={()=>command('underline')}><Underline size={16}/></button><span className="toolbar-divider"/><select aria-label="Text style" defaultValue="p" onChange={e=>command('formatBlock',e.target.value)}><option value="p">Normal text</option><option value="h2">Heading 2</option><option value="h3">Heading 3</option><option value="blockquote">Quote</option></select><span className="toolbar-divider"/><button type="button" aria-label="Bullet list" title="Bullet list" onMouseDown={e=>e.preventDefault()} onClick={()=>command('insertUnorderedList')}><List size={17}/></button><button type="button" aria-label="Numbered list" title="Numbered list" onMouseDown={e=>e.preventDefault()} onClick={()=>command('insertOrderedList')}><ListOrdered size={17}/></button><label title="Text colour" className="color-tool">A<input aria-label="Text colour" type="color" defaultValue="#2e6653" onMouseDown={()=>{const s=window.getSelection();if(s?.rangeCount)selection.current=s.getRangeAt(0).cloneRange();}} onChange={e=>{if(selection.current){const s=window.getSelection();s?.removeAllRanges();s?.addRange(selection.current);}command('foreColor',e.target.value);}}/></label><button type="button" title="Highlight" aria-label="Highlight selected text" onMouseDown={e=>e.preventDefault()} onClick={()=>command('hiliteColor','#fff1ac')}><Highlighter size={16}/></button><button type="button" title="Insert link" aria-label="Insert link" onMouseDown={e=>e.preventDefault()} onClick={()=>{const s=window.getSelection();if(s?.rangeCount)selection.current=s.getRangeAt(0).cloneRange();setLinkOpen(!linkOpen);}}><Link2 size={16}/></button><button type="button" title="Insert image" aria-label="Insert image" disabled={imageBusy} onMouseDown={e=>e.preventDefault()} onClick={()=>{rememberImagePosition();setImageOpen(value=>!value);}}><ImagePlus size={17}/></button><button type="button" title="Insert table" aria-label="Insert two column table" onMouseDown={e=>e.preventDefault()} onClick={()=>command('insertHTML','<table><tbody><tr><th>Heading</th><th>Heading</th></tr><tr><td>Detail</td><td>Detail</td></tr><tr><td>Detail</td><td>Detail</td></tr></tbody></table><p><br></p>')}><Table2 size={16}/></button></div>{linkOpen&&<div className="link-field"><input type="url" placeholder="https://..." aria-label="Link URL" value={url} onChange={e=>setUrl(e.target.value)}/><button type="button" className="button secondary" onClick={()=>{if(!/^https?:\/\//i.test(url)){setError('Use a full http or https link.');return;}content.current?.focus();if(selection.current){const s=window.getSelection();s?.removeAllRanges();s?.addRange(selection.current);}command('createLink',url);setLinkOpen(false);setUrl('');}}>Insert</button></div>}{imageOpen&&<div className="image-tools"><div className="image-upload"><button type="button" className="button secondary" disabled={imageBusy} onClick={()=>imageInput.current?.click()}><Upload size={15}/>{imageBusy?'Preparing image…':'Upload image'}</button><small>PNG, JPG or WebP · up to 10 MB · compressed automatically</small></div><label className="field">Image URL<input type="url" aria-label="Image URL" placeholder="https://example.com/image.jpg" value={imageUrl} onChange={e=>setImageUrl(e.target.value)}/></label><label className="field">Image description / caption <small>Optional</small><input maxLength={500} aria-label="Image description" placeholder="Describe the image" value={imageDescription} onChange={e=>setImageDescription(e.target.value)}/></label><button type="button" className="button secondary" disabled={imageBusy||!imageUrl.trim()} onClick={()=>{try{insertArticleImage(imageUrl);}catch(e){setError((e as Error).message);}}}>Insert image from URL</button></div>}<input hidden ref={imageInput} type="file" accept="image/png,image/jpeg,image/webp" aria-label="Upload article image" onChange={e=>{const file=e.target.files?.[0];if(file)void addImageFile(file);}}/><div ref={content} contentEditable suppressContentEditableWarning className="prose editable" role="textbox" aria-label={isExamples?'Rich example notes':'Rich article notes'} aria-multiline="true" onInput={()=>setDirty(true)} onPaste={e=>{e.preventDefault();const file=Array.from(e.clipboardData.files).find(file=>file.type.startsWith('image/'));if(file){rememberImagePosition();void addImageFile(file);return;}const html=e.clipboardData.getData('text/html');if(html)command('insertHTML',safeHtml(html));else command('insertText',e.clipboardData.getData('text/plain'));}}/></div></div>
 <div className="field-grid"><label className="field">Source name <small>Optional</small><input maxLength={150} placeholder="The Hindu, PIB, RBI..." value={a.sourceName} onChange={e=>change('sourceName',e.target.value)}/></label><label className="field">Original source URL <small>Optional</small><input type="url" placeholder="https://..." value={a.sourceUrl} onChange={e=>change('sourceUrl',e.target.value)}/></label></div><div className="field-grid"><label className="field">Revision status<select value={a.status} onChange={e=>change('status',e.target.value)}>{['Unread','Read','Revised'].map(s=><option key={s}>{s}</option>)}</select></label><label className="bookmark-check"><input type="checkbox" checked={a.bookmarked} onChange={e=>change('bookmarked',e.target.checked)}/><Bookmark size={16}/> {isExamples?'Bookmark this example':'Bookmark this note'}</label></div>{error&&<div className="form-error" role="alert">{error}</div>}</div><div className="editor-footer"><span>{dirty?'Unsaved changes':'Ready when you are'} · Your personal collection</span><div><button type="button" className="button secondary" onClick={close} disabled={saving}>Cancel</button><button type="submit" className="button primary" disabled={saving||imageBusy}>{saving?<><span className="spinner"/> Saving…</>:<><Check size={16}/>{isExamples?' Save example':' Save note'}</>}</button></div></div></form></section>{askClose&&<div className="overlay nested"><section role="alertdialog" aria-modal="true" className="confirm-dialog" aria-labelledby="discard-title"><h2 id="discard-title">Discard your changes?</h2><p>Your unsaved changes will be lost.</p><div className="modal-actions"><button className="button secondary" onClick={()=>setAskClose(false)}>Keep editing</button><button className="button danger" onClick={onClose}>Discard changes</button></div></section></div>}</div>;
}

function DeleteEntryDialog({isExamples,busy,onCancel,onDelete}:{isExamples:boolean;busy:boolean;onCancel:()=>void;onDelete:()=>void}) {
 const ref=useModal(()=>{if(!busy)onCancel();});
 return <div className="overlay"><section ref={ref} role="alertdialog" aria-modal="true" aria-labelledby="delete-title" className="confirm-dialog"><h2 id="delete-title">{isExamples?'Delete this example?':'Delete this note?'}</h2><p>This removes the entry from your collection. Export a backup first if you want to keep a copy.</p><div className="modal-actions"><button className="button secondary" disabled={busy} onClick={onCancel}>{isExamples?'Keep example':'Keep note'}</button><button className="button danger" disabled={busy} onClick={onDelete}>{busy?'Deleting…':(isExamples?'Delete example':'Delete note')}</button></div></section></div>;
}

function ImportModal({existing,onImport,onComplete,onPartialClose,onClose,isExamples=false}:{
 existing:Article[];onImport:(entries:Article[],sourceName:string)=>Promise<number>;
 onComplete:(inserted:number,skipped:number,firstId:string|null)=>Promise<void>;
 onPartialClose:()=>void;onClose:()=>void;isExamples?:boolean;
}) {
 const template=isExamples?exampleImportTemplate:example;
 const importPrompt=isExamples?exampleImportPrompt+SUBJECTS.join(', ')+'. JSON example (replace placeholder content):\n'+JSON.stringify(template,null,2):prompt;
 const noun=isExamples?'examples':'notes';

 const [sourceName,setSourceName]=useState('Pasted JSON');
 const [raw,setRaw]=useState(''),[review,setReview]=useState<Article[]|null>(null),[error,setError]=useState(''),[saving,setSaving]=useState(false),[showPrompt,setShowPrompt]=useState(false),[copied,setCopied]=useState(false),[previewId,setPreviewId]=useState<string|null>(null);
 const input=useRef<HTMLInputElement>(null);
 const [progress,setProgress]=useState({processed:0,inserted:0});
 const [attempted,setAttempted]=useState(false);
 const [importedIds]=useState(()=>new Set(existing.map(entry=>entry.id)));
 const close=()=>{if(saving)return;if(attempted)onPartialClose();else onClose();};
 const dialogRef=useModal(close);
 const ids=importedIds,fresh=review?.filter(a=>!ids.has(a.id))||[],preview=review?.find(a=>a.id===previewId)||review?.[0];
 useEffect(()=>{const old=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=old;};},[]);
 function validate(){
  setError('');
  try {
   const data=JSON.parse(raw);
   const schema=isExamples?'upsc-examples/1':'upsc-desk/1';
   if(data?.schema&&data.schema!==schema)throw new Error('Unsupported schema. Use '+schema+'.');
   const list=Array.isArray(data)?data:data?.[isExamples?'examples':'articles'];
   if(!Array.isArray(list)||!list.length)throw new Error('Provide a non-empty '+(isExamples?'examples':'articles')+' array.');
   const batchIds=new Set<string>();
   const normalized=list.map((entry,index)=>{
    const input=entry&&typeof entry==='object'&&!Array.isArray(entry)?{...entry,id:entry.id||crypto.randomUUID()}:entry;
    const parsed=(isExamples?exampleSchema:articleSchema).safeParse(input);
    if(!parsed.success)throw new Error((isExamples?'Example ':'Article ')+(index+1)+': '+parsed.error.issues.map(issue=>issue.path.join('.')+' '+issue.message).join('; '));
    if(batchIds.has(parsed.data.id))throw new Error('Duplicate ID within import: '+parsed.data.id);
    batchIds.add(parsed.data.id);
    const contentHtml=safeHtml(parsed.data.contentHtml)||'<p><br></p>';
    if(contentHtml===parsed.data.contentHtml)return parsed.data;
    const sanitized=(isExamples?exampleSchema:articleSchema).safeParse({...parsed.data,contentHtml});
    if(!sanitized.success)throw new Error((isExamples?'Example ':'Article ')+(index+1)+': '+sanitized.error.issues.map(issue=>issue.message).join('; '));
    return sanitized.data;
   });
   setReview(normalized);
  } catch(error){setError((error as Error).message);}
 }
 async function save(){
  if(!review||saving)return;
  setSaving(true);
  setAttempted(true);
  setError('');
  let next=progress;
  try {
   const batches=splitImport(fresh.slice(next.processed),isExamples?'examples':'articles',sourceName);
   for(const batch of batches){
    const inserted=await onImport(batch,sourceName);
    next={processed:next.processed+batch.length,inserted:next.inserted+inserted};
    setProgress(next);
   }
   await onComplete(next.inserted,review.length-next.inserted,fresh[0]?.id??null);
  } catch(error){
   setError((error as Error).message+' '+next.processed+' of '+fresh.length+' entries were confirmed. Retry to continue from the last confirmed batch.');
  } finally {setSaving(false);}
 }
 return <div className="overlay"><section ref={dialogRef} className="import-dialog" role="dialog" aria-modal="true" aria-labelledby="import-title"><div className="modal-header"><div><span className="eyebrow">CHATGPT → YOUR DESK</span><h2 id="import-title">{review?'Review your '+noun:'Bring your '+noun+' together'}</h2></div><button className="icon-btn" disabled={saving} onClick={close} aria-label="Close import"><X size={21}/></button></div><div className="import-body">{!review?<><p className="import-intro">{isExamples?'Import examples from a JSON file. Existing examples are kept; matching IDs are skipped.':'Import notes from a JSON file. Your existing notes are kept; matching IDs are skipped.'}</p><div className="import-help"><Sparkles size={20}/><div><b>{isExamples?'Ask ChatGPT to tag your examples':'Ask ChatGPT to prepare your notes'}</b><p>Use the prompt and JSON format below, then paste the result here.</p><div><button className="text-btn" onClick={()=>setShowPrompt(!showPrompt)}>{showPrompt?'Hide prompt':'View ChatGPT prompt'} <ChevronRight size={14}/></button><button className="text-btn" onClick={()=>download(isExamples?'upsc-examples-import-template.json':'upsc-desk-import-template.json',template)}>Download template <ArrowDownToLine size={14}/></button></div></div></div>{showPrompt&&<div className="prompt-box"><textarea readOnly aria-label="ChatGPT import prompt" value={importPrompt} rows={7}/><button className="button secondary" onClick={async()=>{try{await navigator.clipboard.writeText(importPrompt);setCopied(true);}catch{setError('Select the prompt above and copy it manually.');}}}>{copied?<Check size={15}/>:<FileText size={15}/>} {copied?'Copied':'Copy prompt'}</button></div>}<button className="upload-zone" onClick={()=>input.current?.click()}><span><Upload size={24}/></span><b>Choose a JSON file</b><small>or paste your JSON below</small></button><input type="file" accept=".json,application/json" ref={input} hidden onChange={async e=>{const f=e.target.files?.[0];if(!f)return;try{setRaw(await f.text());setSourceName(f.name.trim().slice(0,255)||'Uploaded JSON');setError('');}catch{setError('This file could not be read.');}}}/><label className="field">Paste JSON<textarea className="json-input" rows={7} placeholder={isExamples?'{ "schema": "upsc-examples/1", "examples": [...] }':'{ "schema": "upsc-desk/1", "articles": [...] }'} value={raw} onChange={e=>{setRaw(e.target.value);setSourceName('Pasted JSON');setError('');}}/></label></>:<><div className="review-summary"><Check size={18}/><span><b>{fresh.length} new {noun}</b> ready to import{review.length!==fresh.length?' · '+(review.length-fresh.length)+' existing IDs will be skipped':''}.</span></div><div className="review-list">{review.slice(0,100).map(a=><button key={a.id} className={a.id===preview?.id?'selected':''} onClick={()=>setPreviewId(a.id)}><div className="article-labels">{a.subjects.map(s=><span key={s} className={'subject-badge '+colorFor(s)}>{shortSubject(s)}</span>)}</div><b>{a.title}</b><small>{formatNewsDate(a.newsDate)} · {ids.has(a.id)?'Already saved — skip':(isExamples?'New example':'New note')}</small></button>)}</div>{review.length>100&&<p>Showing the first 100 reviewed entries of {review.length}. All entries will be imported in batches.</p>}{attempted&&<p role="status">{progress.processed} of {fresh.length} entries confirmed.</p>}{preview&&<article className="import-preview"><div className="eyebrow">{isExamples?'EXAMPLE PREVIEW':'ARTICLE PREVIEW'}</div><h3>{preview.title}</h3><p>{preview.summary}</p><div className="prose" dangerouslySetInnerHTML={{__html:safeHtml(preview.contentHtml)}}/>{preview.sourceUrl&&<a href={preview.sourceUrl} target="_blank" rel="noopener noreferrer">{preview.sourceName||'Source'} <ArrowUpRight size={13}/></a>}<div className="article-tags">{preview.tags.map(t=><span key={t}>#{t}</span>)}{preview.gsPaper.map(p=><span key={p}>{p}</span>)}</div></article>}</>}{error&&<div className="form-error" role="alert">{error}</div>}</div><div className="editor-footer"><span>{review?'Check facts and sources before saving.':'Review every import before it is saved.'}</span><div><button className="button secondary" onClick={()=>review&&!attempted?setReview(null):close()} disabled={saving}>{review&&!attempted?'Back':attempted?'Close':'Cancel'}</button><button className="button primary" disabled={saving||(!review&&!raw.trim())||!!review&&!fresh.length} onClick={review?save:validate}>{saving?'Importing…':attempted?'Retry remaining entries':review?<><Check size={16}/> Import {fresh.length} {noun}</>:<>Review import <ChevronRight size={16}/></>}</button></div></div></section></div>;
}

