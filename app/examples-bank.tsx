'use client';
import { useEffect, useRef, useState } from 'react';
import { Bookmark, Pencil, Plus, Brain, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { Article } from './model';
import { useModal } from './use-modal';
import { exampleBody, type ExampleImage } from './example-text';

type Props={layout:'list'|'cards';entries:Article[];loading:boolean;busy:boolean;hasEntries:boolean;onEdit:(entry:Article)=>void;onBookmark:(entry:Article)=>void;onNew:()=>void;onImport:()=>void;onReset:()=>void};
function Source({entry}:{entry:Article}){
 const source=exampleBody(entry).source;
 if(!source&&!entry.sourceUrl)return null;
 return <p className="example-source">Source: {entry.sourceUrl?<a href={entry.sourceUrl} target="_blank" rel="noopener noreferrer">{source||new URL(entry.sourceUrl).hostname}</a>:source}</p>;
}
function ExampleImages({images}:{images:ExampleImage[]}){
 if(!images.length)return null;
 return <div className="example-images">{images.map((image,index)=><figure key={index}><img src={image.src} alt={image.description} loading="lazy" decoding="async" referrerPolicy="no-referrer"/>{image.description&&<figcaption>{image.description}</figcaption>}</figure>)}</div>;
}
function ExampleTags({entry}:{entry:Article}){
 return <div className="example-chips example-expanded-tags" aria-label="Subjects">{entry.subjects.map(subject=><span key={subject}>{subject}</span>)}</div>;
}
function ExampleDetails({entry,busy,onBookmark,onEdit}:{entry:Article;busy:boolean;onBookmark:()=>void;onEdit:()=>void}){
 const body=exampleBody(entry);
 return <><p className="example-sentence" dangerouslySetInnerHTML={{__html:body.html}}/><ExampleImages images={body.images}/><Source entry={entry}/><footer className="example-expanded-footer"><ExampleTags entry={entry}/><div className="example-row-actions"><button className="icon-btn" onClick={onBookmark} disabled={busy} aria-label={entry.bookmarked?'Remove example bookmark':'Bookmark example'} title={entry.bookmarked?'Remove bookmark':'Bookmark'}><Bookmark size={16} fill={entry.bookmarked?'currentColor':'none'}/></button><button className="icon-btn" disabled={busy} onClick={onEdit} aria-label="Edit example" title="Edit example"><Pencil size={16}/></button></div></footer></>;
}
function ExampleCardDialog({entry,busy,onClose,onBookmark,onEdit,onPrevious,onNext}:{
 entry:Article;busy:boolean;onClose:()=>void;onBookmark:()=>void;onEdit:()=>void;
 onPrevious?:()=>void;onNext?:()=>void;
}){
 const ref=useModal(onClose);
 const headingRef=useRef<HTMLHeadingElement>(null);
 const bodyRef=useRef<HTMLDivElement>(null);
 const startedOnBackdrop=useRef(false);
 useEffect(()=>{const previous=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=previous;};},[]);
 useEffect(()=>{
  if(bodyRef.current)bodyRef.current.scrollTop=0;
  headingRef.current?.focus();
 },[entry.id]);
 return <div className="overlay example-card-overlay"
  onPointerDown={event=>{startedOnBackdrop.current=event.target===event.currentTarget;}}
  onClick={event=>{if(startedOnBackdrop.current&&event.target===event.currentTarget)onClose();}}>
  <section ref={ref} className="example-card-frame" role="dialog" aria-modal="true" aria-labelledby="example-card-title"
   onKeyDown={event=>{
    if(event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
    const action=event.key==='ArrowLeft'?onPrevious:event.key==='ArrowRight'?onNext:undefined;
    if(action){event.preventDefault();action();}
   }}>
   <button type="button" className="icon-btn example-card-nav" aria-label="Previous example" title="Previous example (←)" disabled={!onPrevious} onClick={onPrevious}><ChevronLeft size={22}/></button>
   <div className="example-card-dialog">
    <header className="modal-header"><h2 id="example-card-title" ref={headingRef} tabIndex={-1}>{entry.title}</h2><button className="icon-btn" aria-label="Close example" onClick={onClose}><X size={20}/></button></header>
    <div ref={bodyRef} className="example-card-body"><ExampleDetails entry={entry} busy={busy} onBookmark={onBookmark} onEdit={onEdit}/></div>
   </div>
   <button type="button" className="icon-btn example-card-nav" aria-label="Next example" title="Next example (→)" disabled={!onNext} onClick={onNext}><ChevronRight size={22}/></button>
  </section>
 </div>;
}
function ExampleRow({entry,busy,onBookmark,onEdit}:{entry:Article;busy:boolean;onBookmark:()=>void;onEdit:()=>void}){
 const [expanded,setExpanded]=useState(false);
 const headingRef=useRef<HTMLButtonElement>(null);
 const heading=entry.title.split(/\s*[:：]\s*/)[0].trim()||entry.title;
 const panelId='example-expanded-'+entry.id;
 return <article className={'example-row '+(expanded?'is-expanded':'')} onKeyDown={event=>{if(event.key==='Escape'&&expanded){event.preventDefault();setExpanded(false);headingRef.current?.focus();}}}><h2 className="example-heading"><button ref={headingRef} className="example-heading-button" aria-expanded={expanded} aria-controls={panelId} onClick={()=>setExpanded(value=>!value)}><span>{heading}</span><ChevronDown size={18} aria-hidden="true"/></button></h2><div id={panelId} className="example-expansion" aria-hidden={!expanded} inert={!expanded}><div className="example-expansion-inner"><div className="example-expanded-content"><ExampleDetails entry={entry} busy={busy} onBookmark={onBookmark} onEdit={onEdit}/></div></div></div></article>;
}

export default function ExamplesBank({layout,entries,loading,busy,hasEntries,onEdit,onBookmark,onNew,onImport,onReset}:Props){
 const [cardId,setCardId]=useState<string|null>(null);
 useEffect(()=>setCardId(null),[layout]);
 const cardIndex=entries.findIndex(entry=>entry.id===cardId);
 const selectedCard=entries[cardIndex];
 if(loading&&!hasEntries)return <div className="examples-loading"><span className="spinner"/>Loading your examples…</div>;
 if(!entries.length)return <section className="examples-empty"><Brain size={30}/><h2>{hasEntries?'No matching examples':'Your examples, at a glance'}</h2><p>{hasEntries?'Try another subject or topic tag.':'Keep each example to 2–3 short lines, with its source below. Add one or import your examples to get started.'}</p><button className="button primary" onClick={hasEntries?onReset:onNew}>{hasEntries?'Clear filters':'Add an example'}</button>{!hasEntries&&<button className="text-btn" onClick={onImport}>Import examples</button>}</section>;
 return <section className="examples-bank" aria-label="Expandable examples"><div className="examples-bank-tools"><div><button className="button secondary" onClick={onNew}><Plus size={15}/> Add example</button></div></div>{layout==='cards'?<div className="example-card-grid" aria-label="Example cards">{entries.map(entry=><button key={entry.id} className="example-recall-card" aria-haspopup="dialog" onClick={()=>setCardId(entry.id)}><h2>{entry.title.split(/\s*[:：]\s*/)[0].trim()||entry.title}</h2></button>)}</div>:<div className="example-rows">{entries.map(entry=><ExampleRow key={entry.id} entry={entry} busy={busy} onBookmark={()=>onBookmark(entry)} onEdit={()=>onEdit(entry)}/>)}</div>}{layout==='cards'&&selectedCard&&<ExampleCardDialog entry={selectedCard} busy={busy} onPrevious={cardIndex>0?()=>setCardId(entries[cardIndex-1].id):undefined} onNext={cardIndex<entries.length-1?()=>setCardId(entries[cardIndex+1].id):undefined} onClose={()=>setCardId(null)} onBookmark={()=>onBookmark(selectedCard)} onEdit={()=>{setCardId(null);onEdit(selectedCard);}}/>}</section>;
}
