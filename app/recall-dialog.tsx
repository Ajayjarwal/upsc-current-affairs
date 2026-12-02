'use client';
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize2, Minimize2, X } from 'lucide-react';
import { formatNewsDate, SUBJECTS, today, type Article } from './model';
import { safeHtml } from './sanitize';
import { exampleBody } from './example-text';
import { currentRecall, isDue, prioritiseExamples, recallCue, reviewExample, shuffleExamples, type RecallGrade } from './example-recall';
import { matchingRecallEntries, type RecallDates } from './recall-filters';
import RecallQuestionEditor from './recall-question-editor';
import { loadRecallProgress, saveRecallItem } from './recall-storage';
import { useModal } from './use-modal';

type Props = {
  entries: Article[];
  isExamples: boolean;
  storageKey: string;
  initialSubjects: string[];
  onClose: () => void;
  onSaveQuestion: (entry: Article) => Promise<void>;
};

export default function RecallDialog({entries,isExamples,storageKey,initialSubjects,onClose,onSaveQuestion}:Props) {
  const [subjects,setSubjects]=useState(initialSubjects);
  const [dates,setDates]=useState<RecallDates>('all');
  const [issueMonth,setIssueMonth]=useState(today().slice(0,7));
  const [from,setFrom]=useState(today);
  const [to,setTo]=useState(today);
  const [shuffle,setShuffle]=useState(true);
  const [onlyDue,setOnlyDue]=useState(false);
  const [queue,setQueue]=useState<string[]>([]);
  const [position,setPosition]=useState(0);
  const [revealed,setRevealed]=useState(false);
  const [finished,setFinished]=useState(false);
  const [grades,setGrades]=useState<Record<string,RecallGrade>>({});
  const [editing,setEditing]=useState(false);
  const [large,setLarge]=useState(false);
  const [storageError,setStorageError]=useState('');
  const [progress,setProgress]=useState(()=>{
    try{return loadRecallProgress(localStorage,storageKey,entries.map(item=>item.id));}catch{return {};}
  });
  const ref=useModal(onClose);
  const reader=useRef<HTMLDivElement>(null);
  const cueHeading=useRef<HTMLHeadingElement>(null);
  const currentDate=today();
  const yesterday=new Date(Date.parse(currentDate+'T00:00:00Z')-86400000).toISOString().slice(0,10);
  const availableMonths=[...new Set([issueMonth,...entries.map(item=>item.newsDate.slice(0,7))])].sort().reverse();
  const matching=matchingRecallEntries(entries,subjects,dates,dates==='yesterday'?yesterday:currentDate,issueMonth,from,to);
  const pool=onlyDue?matching.filter(entry=>isDue(entry,progress)):matching;
  const byId=new Map(entries.map(entry=>[entry.id,entry]));
  const entry=byId.get(queue[position]);
  const example=isExamples&&entry&&revealed?exampleBody(entry):null;
  const source=example?.source||entry?.sourceName;
  const noun=isExamples?'example':'article';

  useEffect(()=>{
    const previous=document.body.style.overflow;
    document.body.style.overflow='hidden';
    return()=>{document.body.style.overflow=previous;};
  },[]);
  useEffect(()=>{
    if(reader.current)reader.current.scrollTop=0;
    cueHeading.current?.focus({preventScroll:true});
  },[entry?.id,finished]);

  useEffect(()=>{
    function sync(event:StorageEvent) {
      if (event.storageArea!==localStorage || (event.key!==null && event.key!==storageKey && !event.key.startsWith('upsc-recall-item:'))) return;
      try {setProgress(loadRecallProgress(localStorage,storageKey,entries.map(item=>item.id)));}catch{}
    }
    window.addEventListener('storage',sync);
    return()=>window.removeEventListener('storage',sync);
  },[entries,storageKey]);

  function jump(index:number) {
    if(index<0||index>=queue.length||index===position)return;
    setPosition(index);
    setRevealed(false);
  }

  function start(items:Article[]) {
    const sorted=shuffle?shuffleExamples(items):prioritiseExamples(items,progress);
    setQueue(sorted.map(item=>item.id));
    setPosition(0);
    setRevealed(false);
    setFinished(false);
    setGrades({});
  }

  function rate(grade:RecallGrade) {
    if(!entry||!revealed)return;
    // Re-rating an item during the same round must not increase its streak twice.
    if(!Object.hasOwn(grades,entry.id)) {
      let record=reviewExample(entry,currentRecall(entry,progress),grade);
      try {
        const latest=loadRecallProgress(localStorage,storageKey,[entry.id]);
        record=reviewExample(entry,currentRecall(entry,latest),grade);
        saveRecallItem(localStorage,storageKey,entry.id,record);
        setStorageError('');
      } catch {setStorageError('Your browser could not save recall progress.');}
      setProgress(previous=>({...previous,[entry.id]:record}));
      setGrades(previous=>({...previous,[entry.id]:grade}));
    }
    if(position===queue.length-1)setFinished(true);
    else jump(position+1);
  }

  const missed=queue.filter(id=>Object.hasOwn(grades,id)&&grades[id]!=='remembered').flatMap(id=>{
    const item=byId.get(id);
    return item?[item]:[];
  });

  return <div className="overlay recall-overlay">
    <section ref={ref} role="dialog" aria-modal="true" aria-labelledby="recall-title" className={'recall-window'+(large?' is-large':'')}
      onKeyDown={event=>{
        if(editing||!entry||finished||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
        if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
          event.preventDefault();
          jump(position+(event.key==='ArrowLeft'?-1:1));
        }
      }}>
      <header className="modal-header">
        <h2 id="recall-title">Recall {isExamples?'Essay examples':'Current Affairs'}</h2>
        <div className="recall-window-actions">
          <button className="icon-btn" aria-label={large?'Restore window size':'Enlarge recall window'} title={large?'Restore window size':'Enlarge recall window'} onClick={()=>setLarge(value=>!value)}>{large?<Minimize2 size={19}/>:<Maximize2 size={19}/>}</button>
          <button className="icon-btn" aria-label="Close recall" onClick={onClose}><X size={21}/></button>
        </div>
      </header>
      {!queue.length?<form className="recall-setup" onSubmit={event=>{event.preventDefault();if(pool.length)start(pool);}}>
        <div className="recall-setup-fields">
        <fieldset><legend>Subjects</legend>
          <div className="recall-subjects">
            <label><input type="checkbox" checked={!subjects.length} onChange={()=>setSubjects([])}/> All subjects</label>
            {SUBJECTS.map(subject=><label key={subject}><input type="checkbox" checked={subjects.includes(subject)} onChange={event=>setSubjects(event.target.checked?[...subjects,subject]:subjects.filter(value=>value!==subject))}/> {subject}</label>)}
          </div>
        </fieldset>
        <fieldset className="recall-dates"><legend>Date</legend>
        <label className="field">Period<select value={dates} onChange={event=>setDates(event.target.value as RecallDates)}>
          <option value="all">Any date</option><option value="today">Today</option><option value="yesterday">Yesterday</option><option value="month">Month and year</option><option value="custom">Custom range</option>
        </select></label>
        {dates==='month'&&<label className="field">Issue month<select value={issueMonth} onChange={event=>setIssueMonth(event.target.value)}>{availableMonths.map(month=><option key={month} value={month}>{formatNewsDate(month)}</option>)}</select></label>}
        {dates==='custom'&&<div className="recall-date-range"><label className="field">From<input type="date" required value={from} max={to||undefined} onChange={event=>setFrom(event.target.value)}/></label><label className="field">To<input type="date" required value={to} min={from||undefined} onChange={event=>setTo(event.target.value)}/></label></div>}
        </fieldset>
        <fieldset><legend>Round options</legend><div className="recall-subjects"><label><input type="checkbox" checked={shuffle} onChange={event=>setShuffle(event.target.checked)}/> Shuffle recall</label><label><input type="checkbox" checked={onlyDue} onChange={event=>setOnlyDue(event.target.checked)}/> Due for review only</label></div></fieldset>
        </div>
        <div className="recall-setup-footer"><span role="status">{pool.length?pool.length+' '+noun+(pool.length===1?' matches':'s match'):'No items match these filters'}</span><button className="button primary" disabled={!pool.length}>Start recall</button></div>
      </form>:finished?<div className="recall-results">
        <h3>Round complete</h3><p>You rated {Object.keys(grades).length} of {queue.length} {noun}s.</p>
        <div className="practice-buttons">
          {!!missed.length&&<button className="button secondary" onClick={()=>start(missed)}>Practise missed items</button>}
          <button className="button secondary" onClick={()=>setFinished(false)}>Back to round</button>
          <button className="button primary" onClick={()=>setQueue([])}>Choose filters</button>
        </div>
      </div>:<div className="recall-workspace">
        <div className="recall-session">
            <div className="recall-position"><span aria-live="polite">{position+1} of {queue.length}</span><progress aria-label="Position in recall round" value={position+1} max={queue.length}/></div>
            <div className="recall-window-actions">
              <button className="text-btn" onClick={()=>setQueue([])}>Change filters</button>
              <button className="text-btn" disabled={queue.length-position<2} onClick={()=>{
                const remaining=queue.slice(position).flatMap(id=>{const item=byId.get(id);return item?[item]:[];});
                setQueue([...queue.slice(0,position),...shuffleExamples(remaining).map(item=>item.id)]);
                setRevealed(false);
              }}>Shuffle remaining</button>
            </div>
        </div>
        <div ref={reader} className="recall-scroll-reader">
          {entry&&<div className="recall-item">
            <div className={'recall-cue'+(revealed?' is-revealed':'')}>
            <h3 ref={cueHeading} tabIndex={-1} aria-live="polite">{isExamples?recallCue(entry):entry.title}</h3>
            {isExamples&&<button className="text-btn" onClick={()=>setEditing(true)}>Edit recall question</button>}
            {!revealed&&<button className="button primary recall-reveal" onClick={()=>{setRevealed(true);cueHeading.current?.focus({preventScroll:true});}}>Reveal {noun}</button>}
            </div>
            {revealed&&<>
              {!isExamples&&entry.summary&&<p className="article-summary">{entry.summary}</p>}
              {example?<><p className="example-sentence" dangerouslySetInnerHTML={{__html:example.html}}/>{example.images.map((image,index)=><figure key={index}><img src={image.src} alt={image.description} loading="lazy" referrerPolicy="no-referrer"/>{image.description&&<figcaption>{image.description}</figcaption>}</figure>)}</>:<div className="prose" dangerouslySetInnerHTML={{__html:safeHtml(entry.contentHtml)}}/>}
              {(source||entry.sourceUrl)&&<p className="example-source">Source: {entry.sourceUrl?<a href={entry.sourceUrl} target="_blank" rel="noopener noreferrer">{source||'Open source'}</a>:source}</p>}
              {Object.hasOwn(grades,entry.id)?<p>Rated in this round.</p>:<div className="practice-buttons recall-grades"><button className="button secondary" onClick={()=>rate('forgot')}>Forgot</button><button className="button secondary" onClick={()=>rate('partly')}>Partly remembered</button><button className="button primary" onClick={()=>rate('remembered')}>Remembered</button></div>}
            </>}
          </div>}
        </div>
        <footer className="recall-navigation">
          <button className="button secondary" disabled={position===0} onClick={()=>jump(position-1)}><ChevronLeft size={16}/> Previous</button>
          <button className="text-btn" onClick={()=>setFinished(true)}>End round</button>
          <button className="button secondary" disabled={position===queue.length-1} onClick={()=>jump(position+1)}>Next <ChevronRight size={16}/></button>
        </footer>
      </div>}
      {storageError&&<p className="form-error" role="alert">{storageError}</p>}
    </section>
    {editing&&entry&&<RecallQuestionEditor entry={entry} onSave={onSaveQuestion} onClose={()=>setEditing(false)}/>}
  </div>;
}
