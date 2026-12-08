import { personalEnergy } from '../lib/bestHours'
import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, RefreshCw, Zap, Plus, X, Check, Settings2, Pencil, Trash2 } from 'lucide-react'
import { getTasksForDay } from '../data/schedule'
import { MONTHS, DAY_NAMES_FULL as DAY_FULL, DAY_NAMES_SHORT as DAY_SHORT } from '../constants'
import { getMondayOfWeek as getMondayOf } from '../utils/dates'
import { BestHoursTip } from './BestHours'
import { getSubjectLabelsFromStorage } from '../utils/subjectLabels'

// ─── Constants ────────────────────────────────────────────────────────────────
const HOUR_H       = 64
const MIN_BLOCK    = 15
const FREQUENCIES  = [
  { id:'daily',    label:'Diariamente' },
  { id:'weekly',   label:'Semanalmente' },
  { id:'biweekly', label:'De 2 em 2 semanas' },
  { id:'monthly',  label:'Mensalmente' },
]
const BLOCK_TYPES_LIST = [
  { id:'study',     label:'Estudo',    emoji:'📚' },
  { id:'break',     label:'Pausa',     emoji:'☕' },
  { id:'household', label:'Doméstica', emoji:'🏠' },
  { id:'event',     label:'Evento',    emoji:'📅' },
  { id:'manual',    label:'Outro',     emoji:'📌' },
]
// bg/border use CSS color-mix so they adapt to light/dark mode automatically
const STYLES = {
  class:     { color:'#0891b2', bg:'color-mix(in srgb, #0891b2 12%, var(--white))', border:'color-mix(in srgb, #0891b2 30%, var(--white))' },
  study:     { color:'var(--accent-500)', bg:'color-mix(in srgb, var(--accent-500) 10%, var(--white))', border:'color-mix(in srgb, var(--accent-500) 28%, var(--white))' },
  break:     { color:'#16a34a', bg:'color-mix(in srgb, #16a34a 10%, var(--white))', border:'color-mix(in srgb, #16a34a 28%, var(--white))' },
  household: { color:'#d97706', bg:'color-mix(in srgb, #d97706 10%, var(--white))', border:'color-mix(in srgb, #d97706 28%, var(--white))' },
  event:     { color:'#7c3aed', bg:'color-mix(in srgb, #7c3aed 10%, var(--white))', border:'color-mix(in srgb, #7c3aed 28%, var(--white))' },
  exam:      { color:'#dc2626', bg:'color-mix(in srgb, #dc2626 10%, var(--white))', border:'color-mix(in srgb, #dc2626 28%, var(--white))' },
  manual:    { color:'#71717a', bg:'color-mix(in srgb, #71717a 8%,  var(--white))', border:'color-mix(in srgb, #71717a 22%, var(--white))' },
}
const DEFAULT_HOUSEHOLD = [
  { id:'h1', name:'Compras da semana',    emoji:'🛒', duration:60, frequency:'weekly',   color:'#d97706', preferredDay:6 },
  { id:'h2', name:'Limpar quarto',        emoji:'🧹', duration:45, frequency:'weekly',   color:'#7c3aed', preferredDay:6 },
  { id:'h3', name:'Lavar roupa',          emoji:'🫧', duration:30, frequency:'biweekly', color:'#0891b2', preferredDay:3 },
  { id:'h4', name:'Secar/dobrar roupa',   emoji:'👕', duration:20, frequency:'biweekly', color:'#0891b2', preferredDay:4 },
  { id:'h5', name:'Limpar casa de banho', emoji:'🚿', duration:30, frequency:'weekly',   color:'#16a34a', preferredDay:6 },
]
const TASK_RULES = [
  { match:['sheet-weekend','ficha','teste','exame','avaliação','entrega','prazo'],                        quadrant:'Q1' },
  { match:['transcribe','transcrever','transcrição','cornell','resumo','apontamentos','síntese'],         quadrant:'Q2' },
  { match:['flashcards','cartões','biblio','bibliografia','modelo','exercícios','pratica','prática'],     quadrant:'Q2' },
  { match:['review','revisão','revisar','rever','reli','reler'],                                         quadrant:'Q3' },
  { match:['extra','opcional','leitura extra','complementar'],                                           quadrant:'Q4' },
]

// ─── Time utils ───────────────────────────────────────────────────────────────
const toDateStr   = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
const toMins      = t => { const [h,m] = t.split(':').map(Number); return h*60+m }
const toTime      = m => `${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`
const toPx        = m => (m/60)*HOUR_H
const fmtTime     = t => { const [h,m] = t.split(':'); return `${h}h${m!=='00'?m:''}` }
const fmtDur      = m => { if(m<60) return `${m}min`; const h=Math.floor(m/60),r=m%60; return r?`${h}h${r}`:`${h}h` }

// ─── Storage ──────────────────────────────────────────────────────────────────
const ls = {
  get:   (k, fb=[]) => { try { return JSON.parse(localStorage.getItem(k))??fb } catch { return fb } },
  set:   (k, v)     => { try { localStorage.setItem(k, JSON.stringify(v)) } catch {} },
  getSet:(k, fb)    => { try { return new Set(JSON.parse(localStorage.getItem(k))??[]) } catch { return new Set() } },
  setSet:(k, s)     => { try { localStorage.setItem(k, JSON.stringify([...s])) } catch {} },
}
const loadHousehold    = ()      => { const s=ls.get('household-tasks',null); return (s&&s.length)?s:DEFAULT_HOUSEHOLD }
const saveHousehold    = h       => ls.set('household-tasks', h)
const loadBlocks       = ds     => ls.get(`schedule-blocks-${ds}`, [])
const saveBlocks       = (ds,b) => ls.set(`schedule-blocks-${ds}`, b)
const loadDoneBlocks   = ds     => ls.getSet(`schedule-done-${ds}`)
const saveDoneBlocks   = (ds,s) => ls.setSet(`schedule-done-${ds}`, s)
const loadSnoozed      = ds     => ls.get(`schedule-snoozed-${ds}`, [])
const saveSnoozed      = (ds,a) => ls.set(`schedule-snoozed-${ds}`, a)
const loadGCal         = ()      => ls.get('gcal-events', [])
const loadManual       = ()      => ls.get('calendar-events', [])
const loadExams        = ()      => ls.get('exams', [])
const loadMatrixOvr    = ()      => ls.get('eisenhower-overrides', {})
const loadDone         = ds     => {
  try { const d=new Date(ds+'T12:00:00'); return ls.get(`tasks-${d.toDateString()}`,{}) } catch { return {} }
}
const loadExtra        = ()      => ls.get('extra-tasks', [])
const loadDailyTargets = ()      => ls.get('daily-study-targets', {})
const saveDailyTargets = t       => ls.set('daily-study-targets', t)
function parseScheduleBlockKey(key) {
  const match = /^(\d{4}-\d{2}-\d{2})::(.+)$/.exec(key || '')
  if (!match) return null
  try { return { date: match[1], id: decodeURIComponent(match[2]) } } catch { return null }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
let _uid = Date.now()
const uid = () => String(++_uid)

function autoClassify(id='', label='') {
  const s=(id+' '+label).toLowerCase()
  for (const r of TASK_RULES) if (r.match.some(k=>s.includes(k))) return r.quadrant
  return 'Q2'
}
function inferCreatedDate(t) {
  if (t.createdDate) return t.createdDate
  try {
    const ts = parseInt(t.id.replace('extra-', ''), 10)
    if (!isNaN(ts) && ts > 1e12) return new Date(ts).toDateString()
  } catch {}
  return null
}
function isExtraVisibleOnDate(t, dateStr) {
  if (t.recurrence === 'daily') return true
  if (t.recurrence === 'weekly') return t.createdDow === new Date(dateStr + 'T12:00:00').getDay()
  const eff = inferCreatedDate(t)
  return eff ? eff === new Date(dateStr + 'T12:00:00').toDateString() : true
}
function detectConflicts(blocks) {
  const ids=new Set()
  const sorted=[...blocks].filter(b=>b.startMins!=null).sort((a,b)=>a.startMins-b.startMins)
  for (let i=0;i<sorted.length;i++)
    for (let j=i+1;j<sorted.length&&sorted[j].startMins<sorted[i].endMins;j++)
      { ids.add(sorted[i].id); ids.add(sorted[j].id) }
  return ids
}
function estimateDuration(label = '', quadrant = 'Q2') {
  const s = label.toLowerCase()
  if (s.includes('ficha') || s.includes('exame') || s.includes('teste') || s.includes('folha')) return 75
  if (s.includes('transcri') || s.includes('cornell') || s.includes('resumo')) return 60
  if (s.includes('flashcard') || s.includes('biblio') || s.includes('modelo')) return 50
  if (s.includes('review') || s.includes('revis') || s.includes('rever') || s.includes('exerc')) return 45
  if (s.includes('leitura') || s.includes('ler') || s.includes('read')) return 45
  if (s.includes('extra') || s.includes('rápid')) return 30
  if (quadrant === 'Q1') return 60
  if (quadrant === 'Q2') return 45
  return 30
}

function getExamPriority(dateStr, settings) {
  // Returns Map<subjectKey, 'Q1'|'Q2'> for subjects with exams in next 7 days
  const base = new Date(dateStr + 'T12:00:00')
  const result = new Map()
  loadExams().forEach(e => {
    const diff = Math.round((new Date(e.date + 'T12:00:00') - base) / 86400000)
    if (diff < 0 || diff > 7) return
    const subj = (settings?.subjects || []).find(s =>
      s.name?.toLowerCase() === e.subject?.toLowerCase() ||
      s.key === e.subject ||
      e.subject?.toLowerCase().includes(s.name?.toLowerCase())
    )
    const key = subj?.key || e.subject?.toLowerCase() || ''
    const priority = diff <= 3 ? 'Q1' : 'Q2'
    if (!result.has(key) || (result.get(key) === 'Q2' && priority === 'Q1'))
      result.set(key, priority)
  })
  return result
}

function getScheduledElsewhere(dateStr) {
  const set=new Set(), base=new Date(dateStr+'T12:00:00')
  for (let d=-7;d<=7;d++) {
    if (d===0) continue
    const dt=new Date(base); dt.setDate(base.getDate()+d)
    loadBlocks(toDateStr(dt)).forEach(b=>{ if(b.title&&(b.type==='study'||b.type==='manual')) set.add(b.title) })
  }
  loadSnoozed(dateStr).forEach(t=>set.delete(t))
  return set
}

// ─── Block builders ───────────────────────────────────────────────────────────
function getClassBlocks(dateStr, settings) {
  const blocks=[], dow=new Date(dateStr+'T12:00:00').getDay()
  ;(settings?.classTimes||[]).filter(ct=>ct.dayOfWeek===dow&&ct.startTime&&ct.endTime).forEach(ct=>{
    const subj=settings.subjects?.find(s=>s.key===ct.subjectKey)
    blocks.push({ id:`class-${ct.id}-${dateStr}`, type:'class',
      startTime:ct.startTime, endTime:ct.endTime,
      startMins:toMins(ct.startTime), endMins:toMins(ct.endTime),
      title:subj?.name||ct.label||'Aula', subtitle:ct.room||'',
      emoji:subj?.emoji||'📖', ...STYLES.class, subjectKey:ct.subjectKey, locked:true })
  })
  return blocks
}
function getTimedGCal(dateStr, settings) {
  const subjects=settings?.subjects||[]
  return loadGCal().filter(e=>e.date===dateStr&&e.startTime&&e.endTime).map(e=>{
    const sm=toMins(e.startTime), em=toMins(e.endTime)
    if (isNaN(sm)||isNaN(em)||em<=sm) return null
    const tl=e.title.toLowerCase()
    const subj=subjects.find(s=>tl.includes(s.name.toLowerCase())||(s.key&&tl.includes(s.key.replace(/_\d+$/,'').replace(/_/g,' '))))
    return { id:`gcal-${e.id||e.title}-${dateStr}`, type:'class',
      startTime:e.startTime, endTime:e.endTime, startMins:sm, endMins:em,
      title:e.title, subtitle:e.subtitle||'', emoji:subj?.emoji||'📖',
      ...STYLES.class, locked:true }
  }).filter(Boolean)
}
function getAllDayEvents(dateStr) {
  const out=[]
  loadGCal().filter(e=>e.date===dateStr&&(!e.startTime||!e.endTime)).forEach(e=>out.push({id:`gcal-${e.id}`,title:e.title,type:'event',source:'gcal'}))
  loadManual().forEach(e=>{
    if (!e.date) return
    let match=e.date===dateStr
    if (!match&&e.recurrence&&e.recurrence!=='Nunca') {
      const diff=Math.round((new Date(dateStr+'T12:00:00')-new Date(e.date+'T12:00:00'))/86400000)
      const iv=e.recurrence==='Semanalmente'?7:e.recurrence==='Quinzenalmente'?14:30
      match=diff>0&&diff%iv===0
    }
    if (match) out.push({id:`manual-${e.id}`,title:e.title,type:e.type||'event',source:'manual'})
  })
  loadExams().filter(e=>e.date===dateStr).forEach(e=>out.push({id:`exam-${e.id}`,title:`${e.type}: ${e.subject}`,type:'exam',source:'exam'}))
  return out
}

// ─── Energy from DailyView ────────────────────────────────────────────────────
function loadEnergyForDate() {
  try { return JSON.parse(localStorage.getItem('energy-levels')) || {} } catch { return {} }
}
function getEnergyAtMinute(m, dateStr) {
  const energyLevels = loadEnergyForDate()
  const d = new Date(dateStr + 'T12:00:00').toDateString()
  const period = m < 13*60 ? 'morning' : m < 19*60 ? 'afternoon' : 'evening'
  // energy-levels keys are `${dateStr}-${period}` where dateStr is toDateString()
  const stored = energyLevels[`${d}-${period}`]
  // map DailyView energy ids to scheduler energy levels
  const map = { high:'high', medium:'medium', low:'low', exhausted:'very_low' }
  if (stored && map[stored]) return map[stored]
  const mine = personalEnergy(m)
  if (mine) return mine
  // fallback: time-of-day heuristic
  if (m < 13*60) return 'high'
  if (m < 17*60) return 'medium'
  if (m < 20*60) return 'low'
  return 'very_low'
}

// ─── Shared free-slot calculator ─────────────────────────────────────────────
function calcFreeSlots(fixedBlocks, wakeMin, sleepMin) {
  const occ = [...fixedBlocks].filter(b=>b.startMins!=null&&b.endMins!=null).sort((a,b)=>a.startMins-b.startMins)
  const free = [], cur = { v: wakeMin }
  for (const o of occ) {
    if (cur.v < o.startMins - MIN_BLOCK) free.push({ start: cur.v, end: o.startMins })
    cur.v = Math.max(cur.v, o.endMins)
  }
  if (cur.v < sleepMin - MIN_BLOCK) free.push({ start: cur.v, end: sleepMin })
  return free
}

// ─── Auto-schedule ────────────────────────────────────────────────────────────
function autoScheduleDay(dateStr, settings, household, dailyTargets={}) {
  const wakeMin=toMins(settings?.wakeTime||'08:00'), sleepMin=toMins(settings?.sleepTime||'23:00')
  const _n=new Date(); const todayStr=`${_n.getFullYear()}-${String(_n.getMonth()+1).padStart(2,'0')}-${String(_n.getDate()).padStart(2,'0')}`
  const isToday=dateStr===todayStr
  const nowMins=isToday?new Date().getHours()*60+new Date().getMinutes():0
  const effectiveWakeMin=isToday?Math.max(wakeMin,nowMins):wakeMin
  const dow=new Date(dateStr+'T12:00:00').getDay()
  const PRI={high:['Q1','Q2','Q3','Q4'],medium:['Q2','Q1','Q3','Q4'],low:['Q3','Q2','Q4','Q1'],very_low:['Q4','Q3','Q2','Q1']}
  const energy=m=>getEnergyAtMinute(m, dateStr)
  const classBlocks=getClassBlocks(dateStr,settings)
  const gcalBlocks=getTimedGCal(dateStr,settings)
  const allFixed=[...classBlocks,...gcalBlocks].sort((a,b)=>a.startMins-b.startMins)
  const free=calcFreeSlots(allFixed, effectiveWakeMin, sleepMin)
  const matOvr=loadMatrixOvr(), done=loadDone(dateStr), elsewhere=getScheduledElsewhere(dateStr)
  const examPri=getExamPriority(dateStr,settings)
  const promoteQ=(subjectKey,base)=>{const ep=examPri.get(subjectKey);if(!ep)return base;const ord=['Q1','Q2','Q3','Q4'];return ord.indexOf(ep)<ord.indexOf(base)?ep:base}
  const byQ={Q1:[],Q2:[],Q3:[],Q4:[]}
  getTasksForDay(dow,settings).forEach(group=>{
    const subj=settings?.subjects?.find(s=>s.key===group.subjectKey)
    group.tasks.filter(t=>!done[t.id]&&!elsewhere.has(t.label)).forEach(task=>{
      const q=promoteQ(group.subjectKey, matOvr[task.id]||autoClassify(task.id,task.label))
      byQ[q].push({label:task.label,emoji:subj?.emoji||'📚',color:subj?.color||STYLES.study.color,
        bg:subj?.color?`${subj.color}1a`:STYLES.study.bg,border:subj?.color?`${subj.color}66`:STYLES.study.border,type:'study',duration:task.duration||estimateDuration(task.label,q),subjectKey:group.subjectKey})
    })
  })
  loadExtra().filter(t=>{
    if(done[t.id]||elsewhere.has(t.label)) return false
    return isExtraVisibleOnDate(t, dateStr)
  }).forEach(t=>{
    const q=matOvr[t.id]||autoClassify(t.id,t.label)
    const qe=t.emoji||(q==='Q1'?'🔴':q==='Q2'?'🟡':q==='Q3'?'🟠':'⚪')
    byQ[q].push({label:t.label,emoji:qe,color:'#71717a',bg:'#fafafa',border:'#d4d4d8',type:'manual',duration:estimateDuration(t.label,q)})
  })
  // Milestones de projetos com prazo próximo (7 dias)
  try {
    const projects = JSON.parse(localStorage.getItem('projects-v2')||'[]')
    const base = new Date(dateStr+'T12:00:00')
    projects.forEach(p=>{
      ;(p.milestones||[]).filter(m=>{
        if(m.done||elsewhere.has(m.name)) return false
        const d=Math.round((new Date(m.date+'T12:00:00')-base)/86400000)
        return d>=0&&d<=7
      }).forEach(m=>{
        const d=Math.round((new Date(m.date+'T12:00:00')-base)/86400000)
        const q=d<=2?'Q1':'Q2'
        byQ[q].push({label:`${m.name} (${p.name})`,emoji:'📌',color:'#7c3aed',bg:'#f5f3ff',border:'#ddd6fe',type:'manual',duration:45})
      })
    })
  } catch (err) { console.error('getTasksForDate: failed to load project milestones', err) }
  const houseDue=household.filter(h=>{
    if(h.preferredDay!==undefined&&h.preferredDay!==dow) return false
    if(!h.lastDone) return true
    const ds=Math.round((new Date(dateStr+'T12:00:00')-new Date(h.lastDone+'T12:00:00'))/86400000)
    const iv=h.frequency==='daily'?1:h.frequency==='weekly'?7:h.frequency==='biweekly'?14:30
    return ds>=iv
  })
  const isWeekend = dow === 0 || dow === 6
  // Weekend: deprioritize Q1 heavy tasks, allow more household, lighter pace
  const weekendPRI = {high:['Q2','Q3','Q1','Q4'],medium:['Q3','Q2','Q4','Q1'],low:['Q3','Q4','Q2','Q1'],very_low:['Q4','Q3','Q2','Q1']}
  const effectivePRI = isWeekend ? weekendPRI : PRI
  const subjectMins={}
  const subjectTargetMins=Object.fromEntries(Object.entries(dailyTargets).map(([k,v])=>[k,Math.round(parseFloat(v||0)*60)]))
  const pickW = e => {
    for(const q of effectivePRI[e]) {
      const idx=byQ[q].findIndex(t=>!t.subjectKey||!subjectTargetMins[t.subjectKey]||(subjectMins[t.subjectKey]||0)<subjectTargetMins[t.subjectKey])
      if(idx!==-1) return byQ[q].splice(idx,1)[0]
    }
    return null
  }

  function makeBreak(c, contMins, gap) {
    // Meal times take priority: lunch ~13h, dinner ~19h30
    if (c >= 12*60+30 && c <= 13*60+30 && gap >= 30)
      return {title:'Almoço', emoji:'🍽️', dur:Math.min(45,gap)}
    if (c >= 19*60 && c <= 20*60 && gap >= 20)
      return {title:'Jantar', emoji:'🍽️', dur:Math.min(30,gap)}
    if (contMins >= 80) return {title:'Pausa longa', emoji:'🧘', dur:Math.min(15,gap)}
    return {title:'Pausa', emoji:'☕', dur:Math.min(10,gap)}
  }

  const newBlocks=[], cont={v:0}
  for (const slot of free) {
    let c=slot.start
    while(c<slot.end) {
      const gap=slot.end-c
      // Meal break check first
      const mealBreak = (c >= 12*60+30 && c <= 13*60+30 && gap >= 30) || (c >= 19*60 && c <= 20*60 && gap >= 20)
      if((cont.v>=55&&gap>=10) || mealBreak) {
        const br=makeBreak(c,cont.v,gap)
        newBlocks.push({id:`break-${c}`,type:'break',startMins:c,endMins:c+br.dur,startTime:toTime(c),endTime:toTime(c+br.dur),title:br.title,emoji:br.emoji,...STYLES.break,locked:false})
        c+=br.dur; cont.v=0; continue
      }
      if(gap>=20) {
        const task=pickW(energy(c))
        if(task) {
          const dur=Math.min(task.duration,gap)
          newBlocks.push({id:`task-${c}`,type:task.type,startMins:c,endMins:c+dur,startTime:toTime(c),endTime:toTime(c+dur),title:task.label,emoji:task.emoji,color:task.color,bg:task.bg,border:task.border,locked:false})
          if(task.subjectKey) subjectMins[task.subjectKey]=(subjectMins[task.subjectKey]||0)+dur
          c+=dur; cont.v+=dur; continue
        }
      }
      if(houseDue.length&&gap>=20) {
        const h=houseDue.shift(), dur=Math.min(h.duration,gap-5)
        if(dur>=15) {
          newBlocks.push({id:`household-${h.id}-${c}`,type:'household',startMins:c,endMins:c+dur,startTime:toTime(c),endTime:toTime(c+dur),title:h.name,emoji:h.emoji,householdId:h.id,color:h.color||STYLES.household.color,bg:STYLES.household.bg,border:STYLES.household.border,locked:false})
          c+=dur+10; continue
        }
      }
      break
    }
  }
  return newBlocks
}

// ══════════════════════════════════════════════════════════════════════════════
// STYLES
// ══════════════════════════════════════════════════════════════════════════════
const css = `
.sched-root { --radius: 10px; }
.sched-root * { box-sizing: border-box; margin: 0; padding: 0; }
.schedule-header, .schedule-actions { display: flex; align-items: center; flex-wrap: wrap; }
.schedule-header { gap: 10px; margin-bottom: 14px; }
.schedule-actions { margin-left: auto; gap: 6px; }
.schedule-summary {
  display: flex; align-items: center; flex-wrap: wrap;
  margin: 0 0 14px; padding: 8px 0;
  border-top: 1px solid var(--gray-100); border-bottom: 1px solid var(--gray-100);
}
.schedule-summary-item {
  display: flex; align-items: baseline; gap: 6px;
  padding: 0 14px; border-right: 1px solid var(--gray-100);
}
.schedule-summary-item:first-child { padding-left: 0; }
.schedule-summary-item:last-child { border-right: 0; }
.schedule-summary-item strong { color: var(--gray-800); font-size: 0.9rem; font-weight: 650; }
.schedule-summary-item span { color: var(--gray-400); font-size: var(--t-caption); }
.gcal-panel {
  margin-bottom: 14px; padding: 14px 16px;
  background: var(--white); border: 1px solid var(--gray-100);
  border-radius: var(--r); box-shadow: var(--shadow);
}
.gcal-panel-header { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
.gcal-calendar-row {
  display: flex; align-items: center; gap: 10px; min-height: 38px;
  padding: 6px 8px; border-top: 1px solid var(--gray-100);
}
.gcal-calendar-row strong { flex: 1; color: var(--gray-700); font-size: var(--t-caption); font-weight: 600; }
.gcal-calendar-row span { color: var(--gray-400); font-size: var(--t-caption); }
.gcal-add-row { display: grid; grid-template-columns: minmax(130px, 0.7fr) minmax(220px, 1.4fr) auto; gap: 8px; margin-top: 10px; }
.schedule-day-layout { display: grid; gap: 16px; align-items: start; }
@media (max-width: 860px) {
  .schedule-day-layout { grid-template-columns: minmax(0, 1fr) !important; }
  .gcal-add-row { grid-template-columns: 1fr !important; }
}
.sched-btn {
  font-family: inherit;
  font-size: 0.78rem;
  font-weight: 600;
  border-radius: var(--r);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  transition: all 0.12s;
  letter-spacing: -0.1px;
}
.sched-btn:hover { filter: brightness(0.94); transform: translateY(-1px); }
.sched-btn:active { transform: translateY(0); }
.sched-icon-btn {
  background: none;
  border: none;
  cursor: pointer;
  padding: 4px;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--gray-400);
  transition: background 0.12s, color 0.12s;
}
.sched-icon-btn:hover { background: var(--gray-100); color: var(--gray-700); }
.sched-card {
  background: var(--white);
  border: 1px solid var(--gray-100);
  border-radius: var(--r);
  padding: 16px;
  box-shadow: var(--shadow);
}
.sched-input {
  border: 1px solid var(--gray-200);
  border-radius: var(--r);
  padding: 8px 10px;
  font-size: 0.83rem;
  font-family: inherit;
  color: var(--gray-900);
  background: var(--white);
  outline: none;
  transition: border-color 0.12s, box-shadow 0.12s;
  width: 100%;
}
.sched-input:focus { border-color: var(--accent-300); box-shadow: 0 0 0 3px hsla(var(--accent-h), var(--accent-s), 60%, 0.1); }
.sched-label {
  font-size: var(--t-caption);
  font-weight: 700;
  color: var(--gray-400);
  display: flex;
  flex-direction: column;
  gap: 5px;
}
@keyframes fadeUp {
  from { opacity:0; transform:translateY(6px); }
  to   { opacity:1; transform:translateY(0); }
}
@keyframes spin { to { transform:rotate(360deg); } }
.sched-block { animation: fadeUp 0.2s ease both; }
`

function Styles() {
  return <style>{css}</style>
}

// ─── Pill button ──────────────────────────────────────────────────────────────
function Btn({ children, onClick, disabled, bg='#f2f2f2', color='#333', solid=false, style={}, title, className='' }) {
  return (
    <button
      className={`sched-btn ${className}`}
      onClick={onClick}
      disabled={disabled}
      title={title}
      style={{
        background: solid ? color : bg,
        color: solid ? 'white' : color,
        border: `1.5px solid ${solid ? color : color+'33'}`,
        padding: '7px 12px',
        opacity: disabled ? 0.6 : 1,
        ...style,
      }}
    >
      {children}
    </button>
  )
}

// ─── Modal ────────────────────────────────────────────────────────────────────
function Modal({ children, onClose, title, wide=false }) {
  return (
    <div
      style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.4)', zIndex:300,
               display:'flex', alignItems:'center', justifyContent:'center', padding:24 }}
      onClick={onClose}
    >
      <div
        style={{ background:'var(--white)', borderRadius:'var(--r)', padding:28,
                 width:wide?580:420, maxWidth:'100%', maxHeight:'88vh', overflowY:'auto',
                 boxShadow:'var(--shadow)' }}
        onClick={e=>e.stopPropagation()}
      >
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:20 }}>
          <span style={{ fontFamily:'inherit', fontSize:'1.1rem', fontWeight:700, color:'var(--gray-900)' }}>{title}</span>
          <button className="sched-icon-btn" onClick={onClose} style={{ color:'var(--gray-500)' }}><X size={18}/></button>
        </div>
        {children}
      </div>
    </div>
  )
}

// ─── ClassTimeForm ────────────────────────────────────────────────────────────
function ClassTimeForm({ initial, subjects, onSave, onCancel }) {
  const [form, setForm] = useState(initial)
  const set = (k,v) => setForm(f=>({...f,[k]:v}))
  return (
    <div style={{ background:'var(--gray-50)', borderRadius:'var(--r)', padding:18, marginTop:16 }}>
      <p style={{ fontFamily:'inherit', fontSize:'var(--t-body)', fontWeight:700, color:'var(--gray-900)', marginBottom:14 }}>
        {initial.id?'Editar aula':'Nova aula'}
      </p>
      <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
        {[
          [getSubjectLabelsFromStorage(), <select className="sched-input" value={form.subjectKey} onChange={e=>set('subjectKey',e.target.value)}>
            <option value="">— Selecionar —</option>
            {subjects.map(s=><option key={s.key} value={s.key}>{s.emoji} {s.name}</option>)}
          </select>],
          ['Nome alternativo', <input className="sched-input" value={form.label||''} onChange={e=>set('label',e.target.value)} placeholder="Ex: Inglês"/>],
          ['Dia', <select className="sched-input" value={form.dayOfWeek} onChange={e=>set('dayOfWeek',Number(e.target.value))}>
            {DAY_FULL.map((d,i)=><option key={i} value={i}>{d}</option>)}
          </select>],
          ['Sala', <input className="sched-input" value={form.room||''} onChange={e=>set('room',e.target.value)} placeholder="B2.01"/>],
          ['Início', <input type="time" className="sched-input" value={form.startTime} onChange={e=>set('startTime',e.target.value)}/>],
          ['Fim',    <input type="time" className="sched-input" value={form.endTime}   onChange={e=>set('endTime',e.target.value)}/>],
        ].map(([label, el]) => (
          <label key={label} className="sched-label">{label}{el}</label>
        ))}
      </div>
      <div style={{ display:'flex', gap:8, marginTop:16 }}>
        <Btn onClick={()=>onSave(form)} solid color="#0891b2" bg="#ecfeff">Guardar</Btn>
        <Btn onClick={onCancel} bg="#f2f2f2" color="#666">Cancelar</Btn>
      </div>
    </div>
  )
}

// ─── HouseholdForm ────────────────────────────────────────────────────────────
function HouseholdForm({ initial, onSave, onCancel }) {
  const [form, setForm] = useState(initial)
  const set = (k,v) => setForm(f=>({...f,[k]:v}))
  return (
    <div style={{ background:'var(--amber-50)', borderRadius:'var(--r)', padding:18, marginTop:16 }}>
      <p style={{ fontFamily:'inherit', fontSize:'var(--t-body)', fontWeight:700, color:'#d97706', marginBottom:14 }}>
        {initial.id?'Editar tarefa':'Nova tarefa'}
      </p>
      <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
        {[
          ['Nome',      <input className="sched-input" value={form.name}  onChange={e=>set('name',e.target.value)}  placeholder="Limpar quarto"/>],
          ['Emoji',     <input className="sched-input" value={form.emoji} onChange={e=>set('emoji',e.target.value)} placeholder="🧹"/>],
          ['Duração (min)', <input type="number" className="sched-input" min="5" max="240" value={form.duration} onChange={e=>set('duration',Number(e.target.value))}/>],
          ['Frequência', <select className="sched-input" value={form.frequency} onChange={e=>set('frequency',e.target.value)}>
            {FREQUENCIES.map(f=><option key={f.id} value={f.id}>{f.label}</option>)}
          </select>],
          ['Dia preferido', <select className="sched-input" value={form.preferredDay??''} onChange={e=>set('preferredDay',e.target.value===''?undefined:Number(e.target.value))}>
            <option value="">Qualquer dia</option>
            {DAY_FULL.map((d,i)=><option key={i} value={i}>{d}</option>)}
          </select>],
        ].map(([label, el]) => (
          <label key={label} className="sched-label">{label}{el}</label>
        ))}
      </div>
      <div style={{ display:'flex', gap:8, marginTop:16 }}>
        <Btn onClick={()=>onSave(form)} solid color="#d97706" bg="#fffbeb">Guardar</Btn>
        <Btn onClick={onCancel} bg="#f2f2f2" color="#666">Cancelar</Btn>
      </div>
    </div>
  )
}

// ─── BlockForm ────────────────────────────────────────────────────────────────
function BlockForm({ initial, subjects, household, onSave, onCancel }) {
  const [form, setForm] = useState({...initial})
  const set = (k,v) => setForm(f=>({...f,[k]:v}))
  return (
    <Modal onClose={onCancel} title={initial.id?'Editar bloco':'Novo bloco'}>
      <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
        <label className="sched-label" style={{ gridColumn:'1/-1' }}>
          Tipo
          <div style={{ display:'flex', gap:6, flexWrap:'wrap', marginTop:4 }}>
            {BLOCK_TYPES_LIST.map(bt=>(
              <button
                key={bt.id}
                className="sched-btn"
                onClick={()=>set('type',bt.id)}
                style={{
                  background: form.type===bt.id ? (STYLES[bt.id]?.color||'#333') : (STYLES[bt.id]?.bg||'#fafafa'),
                  color: form.type===bt.id ? 'white' : (STYLES[bt.id]?.color||'#333'),
                  border: `1.5px solid ${(STYLES[bt.id]?.color||'#333')+'44'}`,
                  padding:'5px 10px',
                }}
              >{bt.emoji} {bt.label}</button>
            ))}
          </div>
        </label>
        <label className="sched-label">Início<input type="time" className="sched-input" value={form.startTime} onChange={e=>set('startTime',e.target.value)}/></label>
        <label className="sched-label">Fim<input type="time" className="sched-input" value={form.endTime} onChange={e=>set('endTime',e.target.value)}/></label>
        {form.type==='study'&&(
          <label className="sched-label" style={{gridColumn:'1/-1'}}>{getSubjectLabelsFromStorage()}
            <select className="sched-input" value={form.subjectKey||''} onChange={e=>set('subjectKey',e.target.value)}>
              <option value="">— Selecionar —</option>
              {subjects.map(s=><option key={s.key} value={s.key}>{s.emoji} {s.name}</option>)}
            </select>
          </label>
        )}
        {form.type==='household'&&(
          <label className="sched-label" style={{gridColumn:'1/-1'}}>Tarefa
            <select className="sched-input" value={form.householdId||''} onChange={e=>{
              const h=household.find(h=>h.id===e.target.value)
              set('householdId',e.target.value)
              if(h){set('title',h.name);set('emoji',h.emoji)}
            }}>
              <option value="">— Selecionar —</option>
              {household.map(h=><option key={h.id} value={h.id}>{h.emoji} {h.name}</option>)}
            </select>
          </label>
        )}
        <label className="sched-label">Título<input className="sched-input" value={form.title||''} onChange={e=>set('title',e.target.value)} placeholder="Estudar capítulo 3"/></label>
        <label className="sched-label">Emoji<input className="sched-input" value={form.emoji||''} onChange={e=>set('emoji',e.target.value)} placeholder="📚"/></label>
      </div>
      <div style={{ display:'flex', gap:8, marginTop:18 }}>
        <Btn onClick={()=>onSave(form)} solid color="#1a1a1a" bg="#1a1a1a">Guardar</Btn>
        <Btn onClick={onCancel} bg="#f2f2f2" color="#666">Cancelar</Btn>
      </div>
    </Modal>
  )
}

// ─── FocusOverlay ─────────────────────────────────────────────────────────────
function FocusOverlay({ block, currentMins, onClose, onStartPomodoro }) {
  const noteKey=`block-notes-${block.id}`
  const [notes, setNotes] = useState(()=>{ try{return localStorage.getItem(noteKey)||''}catch{return''} })
  const dur=block.endMins-block.startMins
  const isPast=currentMins>block.endMins, isActive=currentMins>=block.startMins&&currentMins<=block.endMins
  const minsUntil=block.startMins-currentMins
  const label=isPast?'Concluído':isActive?'A decorrer':`Começa em ${fmtDur(minsUntil)}`
  const saveNotes=v=>{ setNotes(v); try{localStorage.setItem(noteKey,v)}catch{} }
  return (
    <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.7)',zIndex:500,display:'flex',alignItems:'center',justifyContent:'center',padding:24}} onClick={onClose}>
      <div style={{background:'var(--white)',borderRadius:'var(--r)',padding:36,width:480,maxWidth:'100%',maxHeight:'90vh',overflowY:'auto',boxShadow:'var(--shadow)',position:'relative'}} onClick={e=>e.stopPropagation()}>
        <button className="sched-icon-btn" onClick={onClose} style={{position:'absolute',top:16,right:16,background:'var(--gray-100)',borderRadius:'50%',width:32,height:32}}>✕</button>
        <div style={{textAlign:'center',marginBottom:24}}>
          {block.emoji&&<div style={{fontSize:'3rem',marginBottom:10}}>{block.emoji}</div>}
          <h2 style={{fontFamily:'inherit',fontSize:'1.6rem',fontWeight:800,color:'var(--gray-900)',letterSpacing:'-0.04em'}}>{block.title}</h2>
          <p style={{fontSize:'var(--t-caption)',color:'var(--gray-400)',marginTop:6}}>{block.startTime} – {block.endTime} · {fmtDur(dur)}</p>
          <div style={{display:'inline-flex',alignItems:'center',gap:6,background:isPast?'var(--green-50)':isActive?'var(--accent-50)':'var(--amber-50)',color:isPast?'#16a34a':isActive?'var(--accent-500)':'#d97706',border:`1px solid ${isPast?'#86efac':isActive?'var(--accent-200)':'#fde68a'}`,borderRadius:50,padding:'5px 14px',marginTop:12,fontSize:'var(--t-caption)',fontWeight:500}}>
            {isPast?'✓':isActive?'▶':'⏰'} {label}
          </div>
        </div>
        <label className="sched-label" style={{marginBottom:6}}>Notas</label>
        <textarea value={notes} onChange={e=>saveNotes(e.target.value)} placeholder="Escreve notas sobre este bloco..." style={{width:'100%',border:'1.5px solid #e0e0e0',borderRadius:'var(--r)',padding:'10px 12px',fontSize:'var(--t-body)',fontFamily:'inherit',color:'var(--gray-900)',background:'var(--white)',resize:'vertical',minHeight:100,outline:'none'}}/>
        <div style={{display:'flex',gap:8,marginTop:18,justifyContent:'center'}}>
          <Btn onClick={onStartPomodoro} solid color="var(--accent-500)" bg="var(--accent-50)">🍅 Iniciar Pomodoro</Btn>
          <Btn onClick={onClose} bg="#f2f2f2" color="#666">Fechar</Btn>
        </div>
      </div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ══════════════════════════════════════════════════════════════════════════════
export default function SchedulePage({ settings, setSettings, onNavigate, onStartPomodoro }) {
  const today = new Date(); today.setHours(0,0,0,0)
  const [gcalRev, setGcalRev]             = useState(0)
  const [gcalPanelOpen, setGcalPanelOpen] = useState(false)
  const [googleConnection, setGoogleConnection] = useState({ connected: false, email: '' })
  const [googleCalendars, setGoogleCalendars] = useState([])
  const [selectedCalendarId, setSelectedCalendarId] = useState(() => {
    try { return localStorage.getItem('gcal-selected-calendar') || '' } catch { return '' }
  })
  const [googleClientId, setGoogleClientId] = useState('')
  const [googleClientSecret, setGoogleClientSecret] = useState('')
  const [gcalSyncing, setGcalSyncing]     = useState(false)
  const [gcalSyncErrors, setGcalSyncErrors] = useState([])
  const [gcalLastSync, setGcalLastSync] = useState('')
  const [selDate, setSelDate]             = useState(today)
  const dateStr                           = toDateStr(selDate)
  const [blocks, setBlocksRaw]            = useState([])
  const [household, setHouseholdRaw]      = useState(loadHousehold)
  const [dailyTargets, setDailyTargets]   = useState(loadDailyTargets)
  const [doneBlocks, setDoneBlocksRaw]    = useState(()=>loadDoneBlocks(dateStr))
  const [currentMins, setCurrentMins]     = useState(()=>{ const n=new Date(); return n.getHours()*60+n.getMinutes() })
  const [weekView, setWeekView]           = useState(false)
  const [focusBlock, setFocusBlock]       = useState(null)
  const [draggingId, setDraggingId]       = useState(null)
  const [dragBlocks, setDragBlocks]       = useState(null)
  const [resizingId, setResizingId]       = useState(null)
  const [prefilledTime, setPrefilledTime] = useState(null)
  const [showClassEditor, setShowClassEditor] = useState(false)
  const [showHouseModal, setShowHouseModal]   = useState(false)
  const [showBlockModal, setShowBlockModal]   = useState(false)
  const [editingBlock, setEditingBlock]       = useState(null)
  const [editingClass, setEditingClass]       = useState(null)
  const [editingHouse, setEditingHouse]       = useState(null)
  const [canUndo, setCanUndo]             = useState(false)
  const [canRedo, setCanRedo]             = useState(false)
  const [dragOverMins, setDragOverMins]   = useState(null)
  const [sidebarDragTask, setSidebarDragTask] = useState(null)
  const [weekPanelDragTask, setWeekPanelDragTask] = useState(null)
  const [dragOverWeekDay, setDragOverWeekDay]     = useState(null)
  const [weekBlockRev, setWeekBlockRev]           = useState(0)
  const [fillPromptDismissed, setFillPromptDismissed] = useState(false)
  const history    = useRef([])
  const redoStack  = useRef([])
  const dragState  = useRef(null)
  const resizeState= useRef(null)
  const notified   = useRef(new Set())

  const syncGoogleCalendar = useCallback(async calendarId => {
    if (!calendarId) return
    const api = window.electronAPI
    if (!api?.syncGoogleCalendar) {
      setGcalSyncErrors([{ label: 'Google Calendar', message: 'A sincronização bidirecional está disponível na app de desktop.' }])
      return
    }

    setGcalSyncing(true)
    setGcalSyncErrors([])
    try {
      const todayDate = toDateStr(new Date())
      const latestDate = new Date(`${todayDate}T12:00:00`)
      latestDate.setDate(latestDate.getDate() + 366)
      const latestDateStr = toDateStr(latestDate)
      const localBlocks = []
      const knownDates = []
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index)
        const match = /^schedule-blocks-(\d{4}-\d{2}-\d{2})$/.exec(key || '')
        if (!match || match[1] < todayDate || match[1] > latestDateStr) continue
        const date = match[1]
        knownDates.push(date)
        loadBlocks(date).forEach(block => {
          if (!block.id || block.locked || !block.startTime || !block.endTime) return
          localBlocks.push({
            blockKey: `${date}::${encodeURIComponent(String(block.id))}`,
            date,
            block,
          })
        })
      }

      const result = await api.syncGoogleCalendar({
        calendarId,
        localBlocks,
        knownDates,
        syncState: ls.get('gcal-sync-state', {})[calendarId] || {},
      })

      const changedDates = new Map()
      const getMutableBlocks = date => {
        if (!changedDates.has(date)) changedDates.set(date, loadBlocks(date))
        return changedDates.get(date)
      }
      result.deletedBlockKeys.forEach(key => {
        const parsed = parseScheduleBlockKey(key)
        if (!parsed) return
        const blocksForDate = getMutableBlocks(parsed.date)
        changedDates.set(parsed.date, blocksForDate.filter(block => String(block.id) !== parsed.id))
      })
      result.pulls.forEach(({ blockKey, newBlockKey, snapshot }) => {
        const source = parseScheduleBlockKey(blockKey)
        const target = parseScheduleBlockKey(newBlockKey || blockKey)
        if (!source || !target) return
        const sourceBlocks = getMutableBlocks(source.date)
        const block = sourceBlocks.find(item => String(item.id) === source.id)
        if (!block) return
        if (source.date !== target.date) {
          changedDates.set(source.date, sourceBlocks.filter(item => String(item.id) !== source.id))
        }
        const targetBlocks = getMutableBlocks(target.date)
        const updatedBlock = {
          ...block,
          title: snapshot.title,
          notes: snapshot.description,
          startTime: snapshot.startTime,
          endTime: snapshot.endTime,
          startMins: toMins(snapshot.startTime),
          endMins: toMins(snapshot.endTime),
        }
        const existingIndex = targetBlocks.findIndex(item => String(item.id) === target.id)
        if (existingIndex >= 0) targetBlocks[existingIndex] = updatedBlock
        else targetBlocks.push(updatedBlock)
      })
      result.imports.forEach(item => {
        const blocksForDate = getMutableBlocks(item.date)
        if (blocksForDate.some(block => String(block.id) === item.id)) return
        blocksForDate.push({
          id: item.id,
          type: 'manual',
          title: item.title,
          notes: item.description,
          emoji: '📅',
          subjectKey: null,
          startTime: item.startTime,
          endTime: item.endTime,
          startMins: toMins(item.startTime),
          endMins: toMins(item.endTime),
          color: STYLES.manual.color,
          bg: STYLES.manual.bg,
          border: STYLES.manual.border,
          locked: false,
        })
      })
      changedDates.forEach((blocksForDate, date) => saveBlocks(date, blocksForDate))
      ls.set('gcal-events', result.externalEvents)
      setGcalSyncErrors((result.errors || []).map(message => ({
        label: result.calendarLabel || 'Google Calendar',
        message,
      })))
      setGcalRev(value => value + 1)
      setGcalLastSync(new Date().toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' }))
      ls.set('gcal-sync-state', {
        ...ls.get('gcal-sync-state', {}),
        [calendarId]: result.state,
      })
    } catch (error) {
      setGcalSyncErrors([{
        label: 'Google Calendar',
        message: error instanceof Error ? error.message : 'Não foi possível sincronizar o calendário.',
      }])
    } finally {
      setGcalSyncing(false)
    }
  }, [])

  const wakeMin  = toMins(settings?.wakeTime  || '08:00')
  const sleepMin = toMins(settings?.sleepTime || '23:00')

  // Persist helpers
  const setBlocks = useCallback(b => {
    setBlocksRaw(prev => {
      const next = typeof b === 'function' ? b(prev) : b
      history.current.push(prev)
      if (history.current.length > 20) history.current.shift()
      redoStack.current = []
      setCanUndo(true); setCanRedo(false)
      saveBlocks(dateStr, next)
      return next
    })
  }, [dateStr])

  const setHousehold = h => { setHouseholdRaw(h); saveHousehold(h) }

  // When blocks change, clear scheduledTo on extra tasks that no longer have a block here
  useEffect(() => {
    const blockTitles = new Set(blocks.map(b => b.title).filter(Boolean))
    const extras = loadExtra()
    if (!extras.some(t => t.scheduledTo === dateStr && !blockTitles.has(t.label))) return
    ls.set('extra-tasks', extras.map(t =>
      t.scheduledTo === dateStr && !blockTitles.has(t.label) ? { ...t, scheduledTo: null } : t
    ))
  }, [blocks, dateStr])

  // Load on date change
  useEffect(() => {
    setBlocksRaw(loadBlocks(dateStr))
    setDoneBlocksRaw(loadDoneBlocks(dateStr))
    setDragBlocks(null); setDraggingId(null)
    setFillPromptDismissed(false)
    history.current=[]; redoStack.current=[]; setCanUndo(false); setCanRedo(false)
    notified.current=new Set()
  }, [dateStr])

  // Clock tick
  useEffect(() => {
    const id=setInterval(()=>{ const n=new Date(); setCurrentMins(n.getHours()*60+n.getMinutes()) },60000)
    return ()=>clearInterval(id)
  }, [])

  const connectGoogleAccount = async (reuseCredentials = false) => {
    const api = window.electronAPI
    if (!api?.connectGoogleCalendar) {
      setGcalSyncErrors([{ label: 'Google Calendar', message: 'A sincronização bidirecional está disponível na app de desktop.' }])
      return
    }
    if (!reuseCredentials && !googleClientId.trim()) {
      setGcalSyncErrors([{ label: 'Google Calendar', message: 'Introduz primeiro o Client ID do OAuth Desktop.' }])
      return
    }

    setGcalSyncing(true)
    setGcalSyncErrors([])
    try {
      const connection = await api.connectGoogleCalendar(reuseCredentials
        ? {}
        : { clientId: googleClientId.trim(), clientSecret: googleClientSecret.trim() })
      setGoogleConnection({ connected: true, email: connection.email || '' })
      setGoogleCalendars(connection.calendars || [])
      setGoogleClientId('')
      setGoogleClientSecret('')
    } catch (error) {
      setGcalSyncErrors([{
        label: 'Google Calendar',
        message: error instanceof Error ? error.message : 'Não foi possível ligar a conta Google.',
      }])
    } finally {
      setGcalSyncing(false)
    }
  }

  const disconnectGoogleAccount = async () => {
    try {
      await window.electronAPI.disconnectGoogleCalendar()
      setGoogleConnection({ connected: false, email: '' })
      setGoogleCalendars([])
      setSelectedCalendarId('')
      localStorage.removeItem('gcal-selected-calendar')
      ls.set('gcal-sync-state', {})
      ls.set('gcal-events', [])
      setGcalRev(value => value + 1)
      setGcalSyncErrors([])
    } catch (error) {
      setGcalSyncErrors([{
        label: 'Google Calendar',
        message: error instanceof Error ? error.message : 'Não foi possível desligar a conta Google.',
      }])
    }
  }

  const selectGoogleCalendar = event => {
    const calendarId = event.target.value
    setSelectedCalendarId(calendarId)
    localStorage.setItem('gcal-selected-calendar', calendarId)
    if (calendarId) syncGoogleCalendar(calendarId)
  }

  useEffect(() => {
    const api = window.electronAPI
    if (!api?.getGoogleCalendarConnection) return
    let active = true
    const loadConnection = async () => {
      try {
        const connection = await api.getGoogleCalendarConnection()
        if (!active) return
        setGoogleConnection(connection)
        if (!connection.connected) return
        const calendars = await api.listGoogleCalendars()
        if (!active) return
        setGoogleCalendars(calendars)
        if (selectedCalendarId && calendars.some(calendar => calendar.id === selectedCalendarId && !calendar.primary)) {
          syncGoogleCalendar(selectedCalendarId)
        } else if (selectedCalendarId) {
          setSelectedCalendarId('')
          localStorage.removeItem('gcal-selected-calendar')
        }
      } catch (error) {
        if (active) setGcalSyncErrors([{
          label: 'Google Calendar',
          message: error instanceof Error ? error.message : 'Não foi possível carregar a ligação Google.',
        }])
      }
    }
    loadConnection()
    return () => { active = false }
  }, []) // eslint-disable-line

  // Notification permission
  useEffect(() => {
    if (typeof Notification!=='undefined'&&Notification.permission!=='granted') Notification.requestPermission()
  }, [])

  // Block notifications
  const classBlocks  = useMemo(()=>getClassBlocks(dateStr,settings),[dateStr,settings])
  const gcalTimed    = useMemo(()=>getTimedGCal(dateStr,settings),[dateStr,settings,gcalRev]) // eslint-disable-line
  const allDayEvents = useMemo(()=>getAllDayEvents(dateStr),[dateStr,gcalRev]) // eslint-disable-line

  const allBlocks = useMemo(()=>{
    const classRanges=classBlocks.map(b=>({start:b.startMins,end:b.endMins}))
    const filtGCal=gcalTimed.filter(g=>!classRanges.some(r=>g.startMins<r.end&&g.endMins>r.start))
    return [...classBlocks,...filtGCal,...(dragBlocks||blocks)].sort((a,b)=>(a.startMins||0)-(b.startMins||0))
  },[classBlocks,gcalTimed,blocks,dragBlocks])

  // Sync focusBlock
  useEffect(()=>{
    if(!focusBlock)return
    const u=allBlocks.find(b=>b.id===focusBlock.id)
    if(u)setFocusBlock(u);else setFocusBlock(null)
  },[allBlocks]) // eslint-disable-line

  useEffect(()=>{
    if(typeof Notification==='undefined'||Notification.permission!=='granted')return
    allBlocks.filter(b=>b.startMins===currentMins+5).forEach(b=>{
      if(notified.current.has(b.id))return
      notified.current.add(b.id)
      try{new Notification((b.emoji?b.emoji+' ':'')+b.title,{body:'Começa em 5 minutos!'})}catch{}
    })
  },[currentMins]) // eslint-disable-line

  // Undo/redo keyboard
  useEffect(()=>{
    const handler=e=>{
      const z=e.key==='z'||e.key==='Z', y=e.key==='y'||e.key==='Y'
      if(!(e.ctrlKey||e.metaKey))return
      if(z&&!e.shiftKey){
        e.preventDefault()
        const prev=history.current.pop(); if(!prev)return
        setBlocksRaw(cur=>{ redoStack.current.push(cur); setCanRedo(true); saveBlocks(dateStr,prev); return prev })
        setCanUndo(history.current.length>0)
      } else if(y||(z&&e.shiftKey)){
        e.preventDefault()
        const next=redoStack.current.pop(); if(!next)return
        setBlocksRaw(cur=>{ history.current.push(cur); setCanUndo(true); saveBlocks(dateStr,next); return next })
        setCanRedo(redoStack.current.length>0)
      }
    }
    window.addEventListener('keydown',handler)
    return ()=>window.removeEventListener('keydown',handler)
  },[dateStr])

  const conflictIds  = useMemo(()=>detectConflicts(allBlocks),[allBlocks])
  const scheduledMins= useMemo(()=>allBlocks.filter(b=>b.startMins!=null).reduce((s,b)=>s+(b.endMins-b.startMins),0),[allBlocks])
  const freeMins     = Math.max(0,(sleepMin-wakeMin)-scheduledMins)
  const totalHours   = (sleepMin-wakeMin)/60
  const isToday      = dateStr===toDateStr(today)
  const dow          = selDate.getDay()
  const subjects     = settings?.subjects||[]
  const todaySubKeys = settings?.schedule?.[dow]||[]
  const todaySubjects= subjects.filter(s=>todaySubKeys.includes(s.key))
  const hours        = []
  for(let m=wakeMin;m<sleepMin;m+=60)hours.push(m)

  // Week data
  const weekDays = useMemo(()=>{
    const mon=getMondayOf(selDate)
    return Array.from({length:7},(_,i)=>{ const d=new Date(mon);d.setDate(mon.getDate()+i);return d })
  },[selDate])
  const weekDotData = useMemo(()=>weekDays.map((d,i)=>{
    const ds=toDateStr(d)
    const has=loadBlocks(ds).length>0||getClassBlocks(ds,settings).length>0||getTimedGCal(ds,settings).length>0
    return {date:d,dateStr:ds,hasBlocks:has,label:DAY_SHORT[(i+1)%7]}
  }),[selDate,settings,gcalRev]) // eslint-disable-line
  const weekStats = useMemo(()=>weekDays.map((d,i)=>{
    const ds=toDateStr(d)
    const all=[...getClassBlocks(ds,settings),...loadBlocks(ds),...getTimedGCal(ds,settings)]
    const mins=all.filter(b=>b.startMins!=null).reduce((s,b)=>s+(b.endMins-b.startMins),0)
    return {label:DAY_SHORT[(i+1)%7],mins}
  }),[weekDays,settings,gcalRev]) // eslint-disable-line
  const weekDayBlocks = useMemo(()=>{
    if(!weekView)return{}
    return Object.fromEntries(weekDays.map(d=>{
      const ds=toDateStr(d),cb=getClassBlocks(ds,settings),gc=getTimedGCal(ds,settings),sb=loadBlocks(ds)
      const cr=cb.map(b=>({start:b.startMins,end:b.endMins}))
      const fg=gc.filter(g=>!cr.some(r=>g.startMins<r.end&&g.endMins>r.start))
      return [ds,[...cb,...fg,...sb].sort((a,b)=>(a.startMins||0)-(b.startMins||0))]
    }))
  },[weekView,weekDays,settings,weekBlockRev,gcalRev]) // eslint-disable-line

  // Unscheduled tasks for sidebar drag
  const unscheduledTasks = useMemo(()=>{
    const done=loadDone(dateStr), matOvr=loadMatrixOvr()
    const examPri=getExamPriority(dateStr,settings)
    const promoteQ=(subjectKey,base)=>{const ep=examPri.get(subjectKey);if(!ep)return base;const ord=['Q1','Q2','Q3','Q4'];return ord.indexOf(ep)<ord.indexOf(base)?ep:base}
    const scheduledTitles=new Set(blocks.map(b=>b.title))
    const tasks=[]
    getTasksForDay(dow,settings).forEach(group=>{
      const subj=settings?.subjects?.find(s=>s.key===group.subjectKey)
      group.tasks.filter(t=>!done[t.id]&&!scheduledTitles.has(t.label)).forEach(task=>{
        const q=promoteQ(group.subjectKey,matOvr[task.id]||autoClassify(task.id,task.label))
        tasks.push({id:task.id,label:task.label,quadrant:q,emoji:subj?.emoji||'📚',color:subj?.color||STYLES.study.color,bg:subj?.color?`${subj.color}1a`:STYLES.study.bg,border:subj?.color?`${subj.color}66`:STYLES.study.border,type:'study',duration:task.duration||estimateDuration(task.label,q),subjectKey:group.subjectKey})
      })
    })
    loadExtra().filter(t=>{
      if(done[t.id]||scheduledTitles.has(t.label)) return false
      if(t.scheduledTo&&t.scheduledTo!==dateStr) return false
      return isExtraVisibleOnDate(t, dateStr)
    }).forEach(t=>{
      const q=matOvr[t.id]||autoClassify(t.id,t.label)
      tasks.push({id:t.id,label:t.label,quadrant:q,emoji:t.emoji||(q==='Q1'?'🔴':q==='Q2'?'🟡':q==='Q3'?'🟠':'⚪'),color:'#71717a',bg:'#fafafa',border:'#d4d4d8',type:'manual',isExtra:true,duration:estimateDuration(t.label,q)})
    })
    return tasks.sort((a,b)=>a.quadrant.localeCompare(b.quadrant))
  },[dow,settings,blocks,dateStr])

  // Templates
  const templateBlocks = useMemo(()=>{ try{return JSON.parse(localStorage.getItem('schedule-template')||'[]')}catch{return[]} },[])
  const saveTemplate   = ()=>{ const t=blocks.filter(b=>!b.locked).map(({id,startMins,endMins,...r})=>r); ls.set('schedule-template',t) }
  const applyTemplate  = ()=>{
    try{
      const t=ls.get('schedule-template',[]); if(!t.length)return
      setBlocks([...blocks.filter(b=>b.locked),...t.map(b=>({...b,id:uid(),startMins:toMins(b.startTime),endMins:toMins(b.endTime)}))])
    }catch{}
  }

  // ICS export
  const exportICS = ()=>{
    const exp=allBlocks.filter(b=>b.startMins!=null&&!b.locked)
    const ds=dateStr.replace(/-/g,'')
    const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//WhatShouldIDoNext//EN',
      ...exp.flatMap(b=>['BEGIN:VEVENT',`UID:${b.id}@wsidnext`,
        `DTSTART;TZID=Europe/Lisbon:${ds}T${b.startTime.replace(':','')}00`,
        `DTEND;TZID=Europe/Lisbon:${ds}T${b.endTime.replace(':','')}00`,
        `SUMMARY:${b.title}`,'END:VEVENT']),'END:VCALENDAR']
    const url=URL.createObjectURL(new Blob([lines.join('\r\n')],{type:'text/calendar'}))
    const a=document.createElement('a'); a.href=url; a.download=`horario-${dateStr}.ics`; a.click(); URL.revokeObjectURL(url)
  }

  // Auto-schedule
  const handleAutoSchedule = (fillOnly=false)=>{
    const kept = fillOnly ? blocks : blocks.filter(b=>b.locked&&b.type!=='class')
    const gen=autoScheduleDay(dateStr,settings,household,dailyTargets)
    const existing = fillOnly ? blocks.filter(b=>b.startMins!=null) : []
    const filtered = fillOnly ? gen.filter(g=>!existing.some(e=>g.startMins<e.endMins&&g.endMins>e.startMins)) : gen
    setBlocks([...kept,...filtered])
  }

  // CRUD
  const deleteBlock  = id=>setBlocks(blocks.filter(b=>b.id!==id))
  const snoozeBlock  = block=>{
    setBlocks(blocks.filter(b=>b.id!==block.id))
    const tom=new Date(selDate); tom.setDate(tom.getDate()+1); const ts=toDateStr(tom)
    const sn=loadSnoozed(ts); if(!sn.includes(block.title))saveSnoozed(ts,[...sn,block.title])
  }
  const toggleDone   = id=>{
    setDoneBlocksRaw(prev=>{
      const next=new Set(prev)
      next.has(id)?next.delete(id):next.add(id)
      saveDoneBlocks(dateStr,next); return next
    })
  }
  const saveBlock    = block=>{
    const start=toMins(block.startTime), end=toMins(block.endTime)
    if(end<=start){alert('A hora de fim deve ser depois da hora de início.');return}
    const b={...block,...(STYLES[block.type]||STYLES.manual),startMins:start,endMins:end,id:block.id||uid()}
    if(block.type==='study'&&block.subjectKey){
      const s=settings?.subjects?.find(s=>s.key===block.subjectKey)
      if(s){b.color=s.color;b.emoji=s.emoji}
    }
    setBlocks(editingBlock?.id?blocks.map(x=>x.id===b.id?b:x):[...blocks,b])
    setShowBlockModal(false);setEditingBlock(null);setPrefilledTime(null)
  }
  const saveClassTime = ct=>{
    setSettings(prev=>{
      const cur=prev?.classTimes||[]
      return {...prev,classTimes:ct.id?cur.map(x=>x.id===ct.id?ct:x):[...cur,{...ct,id:uid()}]}
    });setEditingClass(null)
  }
  const deleteClassTime = id=>setSettings(prev=>({...prev,classTimes:(prev.classTimes||[]).filter(ct=>ct.id!==id)}))
  const saveHouseTask = h=>{
    const u=h.id?household.map(x=>x.id===h.id?h:x):[...household,{...h,id:uid()}]
    setHousehold(u);setEditingHouse(null)
  }
  const deleteHouseTask = id=>setHousehold(household.filter(h=>h.id!==id))
  const markHouseDone   = id=>setHousehold(household.map(h=>h.id===id?{...h,lastDone:dateStr}:h))
  const updateTarget    = (k,v)=>{ const n={...dailyTargets,[k]:v}; setDailyTargets(n);saveDailyTargets(n) }

  // Nav
  const prevDay = ()=>{ const d=new Date(selDate);d.setDate(d.getDate()-1);setSelDate(d) }
  const nextDay = ()=>{ const d=new Date(selDate);d.setDate(d.getDate()+1);setSelDate(d) }
  const goToday = ()=>setSelDate(today)

  // Drag
  const handleMouseDown = (e,block)=>{
    if(block.locked)return; e.preventDefault()
    dragState.current={blockId:block.id,startY:e.clientY,origStartMins:block.startMins,origEndMins:block.endMins}
    setDraggingId(block.id); setDragBlocks(blocks.map(b=>({...b})))
  }
  const handleResizeDown = (e,block,edge='bottom')=>{
    if(block.locked)return; e.preventDefault(); e.stopPropagation()
    resizeState.current={blockId:block.id,startY:e.clientY,origEndMins:block.endMins,origStartMins:block.startMins,edge}
    setResizingId(block.id); setDragBlocks(blocks.map(b=>({...b})))
  }
  const handleMouseMove = useCallback(e=>{
    if(resizeState.current){
      const{blockId,startY,origEndMins,origStartMins,edge}=resizeState.current
      const delta=Math.round(((e.clientY-startY)/HOUR_H)*60/15)*15
      const block=blocks.find(b=>b.id===blockId); if(!block)return
      if(edge==='top'){
        const newStart=Math.max(wakeMin,Math.min(block.endMins-MIN_BLOCK,origStartMins+delta))
        setDragBlocks(prev=>(prev||blocks).map(b=>b.id===blockId?{...b,startMins:newStart,startTime:toTime(newStart)}:b))
      } else {
        const newEnd=Math.max(block.startMins+MIN_BLOCK,Math.min(sleepMin,origEndMins+delta))
        setDragBlocks(prev=>(prev||blocks).map(b=>b.id===blockId?{...b,endMins:newEnd,endTime:toTime(newEnd)}:b))
      }
      return
    }
    if(!dragState.current)return
    const{blockId,startY,origStartMins,origEndMins}=dragState.current
    const delta=Math.round(((e.clientY-startY)/HOUR_H)*60/15)*15
    const dur=origEndMins-origStartMins
    const newStart=Math.max(wakeMin,Math.min(sleepMin-dur,origStartMins+delta))
    const newEnd=newStart+dur
    setDragBlocks(prev=>(prev||blocks).map(b=>b.id===blockId?{...b,startMins:newStart,endMins:newEnd,startTime:toTime(newStart),endTime:toTime(newEnd)}:b))
  },[blocks,wakeMin,sleepMin])
  const handleMouseUp = useCallback(()=>{
    if(resizeState.current){
      const{blockId,edge}=resizeState.current; resizeState.current=null; setResizingId(null)
      if(dragBlocks){
        const r=dragBlocks.find(b=>b.id===blockId)
        if(r) setBlocks(blocks.map(b=>b.id===blockId
          ? edge==='top'
            ? {...b,startMins:r.startMins,startTime:r.startTime}
            : {...b,endMins:r.endMins,endTime:r.endTime}
          : b))
        setDragBlocks(null)
      }
      return
    }
    if(!dragState.current)return
    const{blockId}=dragState.current; dragState.current=null; setDraggingId(null)
    if(dragBlocks){ const m=dragBlocks.find(b=>b.id===blockId); if(m)setBlocks(blocks.map(b=>b.id===blockId?{...b,startMins:m.startMins,endMins:m.endMins,startTime:m.startTime,endTime:m.endTime}:b)); setDragBlocks(null) }
  },[dragBlocks,blocks,setBlocks])

  useEffect(()=>{
    window.addEventListener('mousemove',handleMouseMove)
    window.addEventListener('mouseup',handleMouseUp)
    return ()=>{ window.removeEventListener('mousemove',handleMouseMove); window.removeEventListener('mouseup',handleMouseUp) }
  },[handleMouseMove,handleMouseUp])

  const handleTimelineClick = e=>{
    if(dragState.current||draggingId)return
    const rect=e.currentTarget.getBoundingClientRect()
    const relY=e.clientY-rect.top-16
    const clicked=Math.round(((relY/HOUR_H)*60+wakeMin)/15)*15
    const snapped=Math.max(wakeMin,Math.min(sleepMin-30,clicked))
    setPrefilledTime(toTime(snapped)); setEditingBlock(null); setShowBlockModal(true)
  }

  const getTimelineY = (e, rect) => {
    const relY = e.clientY - rect.top - 16
    const mins = Math.round(((relY / HOUR_H) * 60 + wakeMin) / 15) * 15
    return Math.max(wakeMin, Math.min(sleepMin - 30, mins))
  }
  const handleTimelineDragOver = e => {
    e.preventDefault()
    const rect = e.currentTarget.getBoundingClientRect()
    setDragOverMins(getTimelineY(e, rect))
  }
  const handleTimelineDragLeave = () => setDragOverMins(null)
  const handleTimelineDrop = e => {
    e.preventDefault()
    if (!sidebarDragTask || dragOverMins == null) { setDragOverMins(null); return }
    const start = dragOverMins
    const end = Math.min(sleepMin, start + (sidebarDragTask.duration || 45))
    const b = {
      id: uid(), type: sidebarDragTask.type || 'study',
      startMins: start, endMins: end,
      startTime: toTime(start), endTime: toTime(end),
      title: sidebarDragTask.label, emoji: sidebarDragTask.emoji,
      color: sidebarDragTask.color, bg: sidebarDragTask.bg, border: sidebarDragTask.border,
      subjectKey: sidebarDragTask.subjectKey, locked: false,
      ...(STYLES[sidebarDragTask.type] || STYLES.manual)
    }
    if (sidebarDragTask.color) { b.color = sidebarDragTask.color; b.bg = sidebarDragTask.bg; b.border = sidebarDragTask.border }
    setBlocks([...blocks, b])
    if (sidebarDragTask.isExtra) {
      const extras = ls.get('extra-tasks', [])
      ls.set('extra-tasks', extras.map(t => t.id === sidebarDragTask.id ? { ...t, scheduledTo: dateStr } : t))
    }
    setSidebarDragTask(null); setDragOverMins(null)
  }

  // Drop a task from the weekly panel onto a specific day column
  const handleWeekColDrop = useCallback((ds, task) => {
    const cb = getClassBlocks(ds, settings)
    const gc = getTimedGCal(ds, settings)
    const existing = loadBlocks(ds)
    const allFixed = [...cb, ...gc, ...existing].filter(b => b.startMins != null).sort((a,b) => a.startMins - b.startMins)
    const free = calcFreeSlots(allFixed, wakeMin, sleepMin)
    const dur = task.duration || 45
    const slot = free.find(s => s.end - s.start >= dur)
    const start = slot ? slot.start : wakeMin
    const end = Math.min(sleepMin, start + dur)
    const newBlock = {
      id: uid(), type: task.type || 'study',
      startMins: start, endMins: end,
      startTime: toTime(start), endTime: toTime(end),
      title: task.label, emoji: task.emoji,
      color: task.color, bg: task.bg, border: task.border,
      subjectKey: task.subjectKey, locked: false,
    }
    const updated = [...existing, newBlock]
    saveBlocks(ds, updated)
    if (ds === dateStr) setBlocks(updated)
    // Mark extra task as scheduled so it stops floating in the extras panel
    if (task.id?.startsWith('extra-') || task.isExtra) {
      const extras = ls.get('extra-tasks', [])
      ls.set('extra-tasks', extras.map(t => t.id === task.id ? { ...t, scheduledTo: ds } : t))
    }
    setWeekBlockRev(r => r + 1)
  }, [settings, wakeMin, sleepMin, dateStr, setBlocks])

  // Household due today
  const houseDueToday = household.filter(h=>{
    if(h.preferredDay!==undefined&&h.preferredDay!==dow)return false
    if(!h.lastDone)return true
    const ds=Math.round((new Date(dateStr+'T12:00:00')-new Date(h.lastDone+'T12:00:00'))/86400000)
    const iv=h.frequency==='daily'?1:h.frequency==='weekly'?7:h.frequency==='biweekly'?14:30
    return ds>=iv
  })
  const showDaySidebar = unscheduledTasks.length > 0 || todaySubjects.length > 0 || houseDueToday.length > 0

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className="sched-root" style={{padding:'16px 22px 28px',maxWidth:1320,margin:'0 auto'}}>
      <Styles/>
      {selDate.toDateString() === today.toDateString() && <BestHoursTip />}

      {/* ─── Header ─── */}
      <div className="schedule-header">
        {/* Date nav */}
        <div style={{display:'flex',alignItems:'center',gap:6}}>
          <button aria-label="Dia anterior" onClick={prevDay} style={{background:'transparent',border:'1px solid var(--gray-200)',borderRadius:'var(--r)',width:30,height:30,display:'flex',alignItems:'center',justifyContent:'center',cursor:'pointer',color:'var(--gray-500)'}}>
            <ChevronLeft size={16}/>
          </button>
          <div style={{textAlign:'left',minWidth:190}}>
            <p style={{fontFamily:'inherit',fontWeight:650,fontSize:'1.12rem',color:'var(--gray-900)',letterSpacing:'-0.03em',lineHeight:1.2}}>
              {DAY_FULL[selDate.getDay()]}, {selDate.getDate()} de {MONTHS[selDate.getMonth()]}
            </p>
            {!isToday&&(
              <p style={{fontSize:'var(--t-caption)',color:'var(--gray-400)',marginTop:2,fontFamily:'inherit'}}>
                {selDate>today?`+${Math.round((selDate-today)/86400000)}d`:`-${Math.round((today-selDate)/86400000)}d`}
              </p>
            )}
          </div>
          <button aria-label="Dia seguinte" onClick={nextDay} style={{background:'transparent',border:'1px solid var(--gray-200)',borderRadius:'var(--r)',width:30,height:30,display:'flex',alignItems:'center',justifyContent:'center',cursor:'pointer',color:'var(--gray-500)'}}>
            <ChevronRight size={16}/>
          </button>
        </div>

        <Btn onClick={()=>setWeekView(v=>!v)} bg="var(--gray-50)" color="var(--gray-600)">
          <CalendarDays size={13}/> {weekView?'Dia':'Semana'}
        </Btn>
        {!isToday&&<Btn onClick={goToday} bg="var(--gray-50)" color="var(--gray-600)">Hoje</Btn>}

        <div className="schedule-actions">
          {canUndo&&<Btn onClick={()=>{const p=history.current.pop();if(!p)return;setBlocksRaw(cur=>{redoStack.current.push(cur);setCanRedo(true);return cur});setBlocksRaw(p);saveBlocks(dateStr,p);setCanUndo(history.current.length>0)}} bg="var(--gray-50)" color="var(--gray-600)" title="Desfazer (Ctrl+Z)">↩</Btn>}
          {canRedo&&<Btn onClick={()=>{const n=redoStack.current.pop();if(!n)return;history.current.push(n);setBlocksRaw(n);saveBlocks(dateStr,n);setCanUndo(true);setCanRedo(redoStack.current.length>0)}} bg="var(--gray-50)" color="var(--gray-600)" title="Refazer (Ctrl+Y)">↪</Btn>}

          <Btn onClick={()=>setShowClassEditor(true)} bg="var(--gray-50)" color="var(--gray-600)"><Settings2 size={13}/> Aulas</Btn>
          <Btn onClick={()=>setShowHouseModal(true)} bg="var(--gray-50)" color="var(--gray-600)">Domésticas</Btn>
          <Btn onClick={()=>setGcalPanelOpen(value=>!value)} bg="var(--gray-50)" color="var(--gray-600)" title="Configurar Google Calendar">
            <CalendarDays size={13}/> Calendário{googleConnection.connected ? ' · Google' : ''}
          </Btn>
          <Btn onClick={()=>{setEditingBlock(null);setPrefilledTime(null);setShowBlockModal(true)}} bg="var(--gray-50)" color="var(--gray-600)"><Plus size={13}/> Bloco</Btn>
          <Btn onClick={()=>handleAutoSchedule(false)} solid color="var(--accent-500)" bg="var(--accent-50)">
            <Zap size={13}/> Agendar
          </Btn>
        </div>
      </div>

      {gcalPanelOpen&&(
        <section className="gcal-panel" aria-label="Configuração do Google Calendar">
          <div className="gcal-panel-header">
            <CalendarDays size={15} color="#4285f4"/>
            <strong style={{fontSize:'var(--t-body)',fontWeight:650,color:'var(--gray-800)',flex:1}}>Google Calendar</strong>
            <button
              className="sched-btn"
              onClick={()=>syncGoogleCalendar(selectedCalendarId)}
              disabled={gcalSyncing||!googleConnection.connected||!selectedCalendarId}
              style={{background:'var(--gray-50)',border:'1px solid var(--gray-200)',color:'var(--gray-600)',padding:'6px 9px'}}
            >
              <RefreshCw size={12} style={{animation:gcalSyncing?'spin 1s linear infinite':'none'}}/>
              {gcalSyncing?'A sincronizar':'Sincronizar'}
            </button>
          </div>
          <p style={{fontSize:'var(--t-caption)',color:'var(--gray-500)',lineHeight:1.5,marginBottom:10}}>
            A sincronização é bidirecional, mas só altera blocos geridos pela app. Usa um calendário dedicado; eventos pessoais ficam apenas para leitura. Alterações em conflito dão prioridade ao Google e eliminações são espelhadas apenas nos blocos da app.
          </p>
          {!googleConnection.connected?(
            <>
              <p style={{fontSize:'var(--t-caption)',color:'var(--gray-500)',lineHeight:1.5,marginBottom:10}}>
                Cria um projeto no Google Cloud, ativa a Google Calendar API e cria um OAuth Client ID do tipo Desktop. As credenciais ficam encriptadas neste dispositivo; não as partilhes.
              </p>
              <div className="gcal-add-row">
                <input
                  className="sched-input"
                  value={googleClientId}
                  onChange={event=>{setGoogleClientId(event.target.value);setGcalSyncErrors([])}}
                  placeholder="OAuth Desktop Client ID"
                  aria-label="OAuth Desktop Client ID"
                  autoComplete="off"
                />
                <input
                  className="sched-input"
                  type="password"
                  value={googleClientSecret}
                  onChange={event=>{setGoogleClientSecret(event.target.value);setGcalSyncErrors([])}}
                  placeholder="Client secret (opcional para Desktop)"
                  aria-label="OAuth Desktop Client secret opcional"
                  autoComplete="off"
                />
                <button
                  className="sched-btn"
                  onClick={()=>connectGoogleAccount()}
                  disabled={gcalSyncing||!googleClientId.trim()||!window.electronAPI}
                  style={{background:'var(--gray-800)',border:'1px solid var(--gray-800)',color:'var(--white)',padding:'8px 12px',justifyContent:'center'}}
                >Autorizar</button>
              </div>
              {!window.electronAPI&&(
                <p style={{fontSize:'var(--t-caption)',color:'var(--gray-400)',marginTop:8}}>
                  A ligação bidirecional só funciona na app de desktop.
                </p>
              )}
            </>
          ):(
            <>
              <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap',marginBottom:8}}>
                <strong style={{fontSize:'var(--t-caption)',color:'var(--gray-700)',fontWeight:600}}>
                  Ligado{googleConnection.email?` como ${googleConnection.email}`:''}
                </strong>
                <span style={{fontSize:'var(--t-caption)',color:'var(--gray-400)',marginLeft:'auto'}}>
                  {loadGCal().length} eventos Google
                  {gcalLastSync?` · atualizado às ${gcalLastSync}`:''}
                </span>
              </div>
              <div className="gcal-add-row" style={{gridTemplateColumns:'minmax(220px,1fr) auto auto'}}>
                <select
                  className="sched-input"
                  value={selectedCalendarId}
                  onChange={selectGoogleCalendar}
                  disabled={gcalSyncing}
                  aria-label="Calendário dedicado do Google"
                >
                  <option value="">Escolhe um calendário dedicado</option>
                  {googleCalendars.filter(calendar=>!calendar.primary).map(calendar=>(
                    <option key={calendar.id} value={calendar.id}>{calendar.summary}</option>
                  ))}
                </select>
                <button className="sched-btn" onClick={()=>connectGoogleAccount(true)} disabled={gcalSyncing}
                  style={{background:'var(--gray-50)',border:'1px solid var(--gray-200)',color:'var(--gray-600)',padding:'7px 9px'}}>
                  Voltar a autorizar
                </button>
                <button className="sched-btn" onClick={disconnectGoogleAccount} disabled={gcalSyncing}
                  style={{background:'var(--gray-50)',border:'1px solid var(--gray-200)',color:'var(--gray-600)',padding:'7px 9px'}}>
                  Desligar
                </button>
              </div>
              {!googleCalendars.some(calendar=>!calendar.primary)&&(
                <p style={{fontSize:'var(--t-caption)',color:'var(--gray-400)',marginTop:8}}>
                  Cria primeiro um calendário separado no Google Calendar; o calendário principal não é usado para proteger os teus eventos pessoais.
                </p>
              )}
            </>
          )}
          {gcalSyncErrors.map((error,index)=>(
            <p key={`${error.label}-${index}`} role="alert" style={{fontSize:'var(--t-caption)',color:'#b42318',marginTop:8}}>
              {error.label}: {error.message}
            </p>
          ))}
        </section>
      )}

      {/* ─── Fill prompt: unscheduled tasks exist while schedule already has blocks ─── */}
      {!fillPromptDismissed && unscheduledTasks.length > 0 && blocks.length > 0 && !weekView && (
        <div style={{background:'var(--accent-50)',border:'1px solid var(--accent-100)',borderRadius:'var(--r)',padding:'10px 14px',marginBottom:12,display:'flex',alignItems:'center',gap:10,flexWrap:'wrap'}}>
          <span style={{fontSize:'var(--t-body)'}}>📋</span>
          <span style={{fontSize:'var(--t-caption)',fontWeight:600,color:'var(--accent-500)',flex:1}}>
            {unscheduledTasks.length} tarefa{unscheduledTasks.length!==1?'s':''} adicionada{unscheduledTasks.length!==1?'s':''} em Hoje ainda não {unscheduledTasks.length!==1?'estão':'está'} no horário.
          </span>
          <Btn onClick={()=>{ handleAutoSchedule(true); setFillPromptDismissed(true) }} solid color="var(--accent-500)" bg="var(--accent-50)" style={{padding:'5px 12px'}}>
            <Zap size={12}/> Preencher espaços livres
          </Btn>
          <button onClick={()=>setFillPromptDismissed(true)} style={{background:'none',border:'none',cursor:'pointer',color:'var(--accent-500)',opacity:0.5,padding:2,fontSize:'1rem',lineHeight:1}}>✕</button>
        </div>
      )}

      {/* ─── Week dots ─── */}
      <div style={{display:'flex',gap:4,marginBottom:16,alignItems:'center'}}>
        {weekDotData.map((wd,i)=>{
          const isSel=wd.dateStr===dateStr
          return (
            <button key={wd.dateStr} onClick={()=>setSelDate(wd.date)} title={DAY_FULL[(i+1)%7]}
              style={{display:'flex',flexDirection:'column',alignItems:'center',gap:3,background:isSel?'#f5f5f5':'transparent',border:'none',cursor:'pointer',padding:'4px 8px',borderRadius:'var(--r)'}}>
              <span style={{fontSize:'var(--t-caption)',fontWeight:500,color:isSel?'#1a1a1a':'#bbb',letterSpacing:'0.06em'}}>{wd.label}</span>
              <div style={{width:8,height:8,borderRadius:'50%',background:wd.hasBlocks?(isSel?'#1a1a1a':'#ccc'):'#f0f0f0',border:isSel?'2px solid #1a1a1a':'1.5px solid transparent'}}/>
            </button>
          )
        })}
      </div>

      {/* ─── Day summary ─── */}
      <div className="schedule-summary">
        {[
          {label:'Agendado', value:fmtDur(scheduledMins)},
          {label:'Livre', value:fmtDur(freeMins)},
          {label:'Aulas', value:String(classBlocks.length)},
          {label:'Dia', value:`${totalHours}h disponíveis`},
        ].map(item=>(
          <div className="schedule-summary-item" key={item.label}>
            <strong>{item.value}</strong><span>{item.label}</span>
          </div>
        ))}
      </div>

      {/* ─── All-day events ─── */}
      {allDayEvents.length>0&&(
        <div style={{display:'flex',gap:6,flexWrap:'wrap',marginBottom:14}}>
          {allDayEvents.map(e=>{
            const s=STYLES[e.type]||STYLES.event
            return <div key={e.id} style={{background:s.bg,border:`1px solid ${s.border}`,borderRadius:'var(--r)',padding:'4px 10px',fontSize:'var(--t-caption)',fontWeight:500,color:s.color}}>{e.title}</div>
          })}
        </div>
      )}

      {/* ─── Week View ─── */}
      {weekView?(
        <>
        <div style={{background:'var(--white)',borderRadius:'var(--r)',border:'1px solid var(--gray-100)',overflow:'hidden',overflowX:'auto'}}>
          <div style={{display:'grid',gridTemplateColumns:`48px repeat(7,1fr)`,minWidth:700}}>
            <div style={{borderBottom:'1px solid #ececec'}}/>
            {weekDays.map((d,i)=>{
              const ds=toDateStr(d),isSel=ds===dateStr,isT=ds===toDateStr(today),stat=weekStats[i]
              const fill=Math.min(100,Math.round((stat.mins/(sleepMin-wakeMin))*100))
              return (
                <div key={ds} onClick={()=>{setSelDate(d);setWeekView(false)}}
                  style={{borderBottom:'1px solid #ececec',borderLeft:'1px solid #ececec',padding:'8px 4px 4px',textAlign:'center',cursor:'pointer',background:isSel?'#f7f7f7':'transparent'}}>
                  <p style={{fontSize:'var(--t-caption)',fontWeight:500,color:isT?'var(--accent-500)':'#bbb',letterSpacing:'0.06em'}}>{DAY_SHORT[(i+1)%7]}</p>
                  <p style={{fontFamily:'inherit',fontSize:'1rem',fontWeight:700,color:isT?'var(--accent-500)':'var(--gray-900)'}}>{d.getDate()}</p>
                  <div style={{height:3,background:'var(--gray-100)',borderRadius:2,margin:'3px 4px 0'}}>
                    <div style={{height:'100%',width:`${fill}%`,background:stat.mins>4*60?'#16a34a':stat.mins>2*60?'#f59e0b':'#d4d4d8',borderRadius:2}}/>
                  </div>
                </div>
              )
            })}
            <div style={{position:'relative'}}>
              {hours.map(m=>(
                <div key={m} style={{height:HOUR_H,borderTop:'1px solid #f0f0f0',display:'flex',alignItems:'flex-start'}}>
                  <span style={{fontSize:'var(--t-caption)',color:'var(--gray-400)',padding:'0 4px',marginTop:-8,fontWeight:500}}>{fmtTime(toTime(m))}</span>
                </div>
              ))}
            </div>
            {weekDays.map((d,i)=>{
              const ds=toDateStr(d),dayBs=weekDayBlocks[ds]||[],isSel=ds===dateStr,isDragOver=dragOverWeekDay===ds
              const isTodayColumn=ds===toDateStr(today)
              return (
                <div key={ds}
                  onDragOver={weekPanelDragTask?e=>{e.preventDefault();setDragOverWeekDay(ds)}:undefined}
                  onDragLeave={weekPanelDragTask?()=>setDragOverWeekDay(null):undefined}
                  onDrop={weekPanelDragTask?e=>{e.preventDefault();handleWeekColDrop(ds,weekPanelDragTask);setWeekPanelDragTask(null);setDragOverWeekDay(null)}:undefined}
                  style={{position:'relative',borderLeft:'1px solid var(--gray-100)',background:isDragOver?'var(--accent-50)':isSel?'var(--gray-50)':'transparent',transition:'background 0.15s'}}>
                  {hours.map(m=><div key={m} style={{height:HOUR_H,borderTop:'1px solid #f0f0f0'}}/>)}
                  {dayBs.filter(b=>b.startMins!=null).map(block=>{
                    const top=toPx(block.startMins-wakeMin),h=Math.max(toPx(block.endMins-block.startMins),12)
                    const s=STYLES[block.type]||STYLES.manual
                    return (
                      <div key={block.id} title={`${block.title} — abrir foco e Pomodoro`}
                        role="button" tabIndex={0}
                        onClick={e=>{e.stopPropagation();setSelDate(d);setWeekView(false);setFocusBlock(block)}}
                        onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setSelDate(d);setWeekView(false);setFocusBlock(block)}}}
                        style={{position:'absolute',top,left:2,right:2,height:h,background:block.bg||s.bg,border:`1px solid ${block.border||s.border}`,borderLeft:`3px solid ${block.color||s.color}`,borderRadius:4,overflow:'hidden',fontSize:'var(--t-caption)',fontWeight:500,color:block.color||s.color,padding:'1px 3px',display:'flex',alignItems:'center',gap:2,cursor:'pointer'}}>
                        {block.emoji&&<span>{block.emoji}</span>}
                        <span style={{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{block.title}</span>
                      </div>
                    )
                  })}
                  {isTodayColumn&&currentMins>=wakeMin&&currentMins<=sleepMin&&(
                    <div aria-label={`Hora atual: ${fmtTime(toTime(currentMins))}`}
                      style={{position:'absolute',top:toPx(currentMins-wakeMin),left:0,right:0,height:2,background:'#ef4444',zIndex:5,pointerEvents:'none'}}>
                      <div style={{position:'absolute',left:-3,top:-4,width:10,height:10,borderRadius:'50%',background:'#ef4444'}}/>
                      <span style={{position:'absolute',left:8,top:-9,background:'#ef4444',color:'#fff',borderRadius:3,padding:'1px 3px',fontSize:9,fontWeight:700,lineHeight:1.2,whiteSpace:'nowrap'}}>
                        AGORA {fmtTime(toTime(currentMins))}
                      </span>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        {/* ─── Weekly task compilation ─── */}
        <div style={{marginTop:14,background:'var(--white)',borderRadius:'var(--r)',border:'1px solid var(--gray-100)',padding:'16px 20px'}}>
          <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:14}}>
            <p style={{fontSize:'var(--t-caption)',fontWeight:700,color:'var(--gray-400)',letterSpacing:'0.07em'}}>
              Tarefas da semana
            </p>
            <p style={{fontSize:'var(--t-caption)',color:'var(--gray-300)',marginLeft:'auto'}}>arrasta para o dia ↑</p>
          </div>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(180px,1fr))',gap:14}}>
            {weekDays.map(d=>{
              const ds=toDateStr(d)
              const isToday=ds===toDateStr(today)
              const scheduledTitles=new Set((weekDayBlocks[ds]||[]).map(b=>b.title))
              const done=loadDone(ds)
              const groups=getTasksForDay(d.getDay(),settings)
              const matOvr=loadMatrixOvr()
              const tasks=groups.flatMap(g=>{
                const subj=subjects.find(s=>s.key===g.subjectKey)
                return g.tasks.map(t=>{
                  const q=matOvr[t.id]||autoClassify(t.id,t.label)
                  return {
                    id:t.id, label:t.label,
                    emoji:subj?.emoji||'📚',
                    color:subj?.color||STYLES.study.color,
                    bg:subj?.color?`${subj.color}1a`:STYLES.study.bg,
                    border:subj?.color?`${subj.color}66`:STYLES.study.border,
                    type:'study', subjectKey:g.subjectKey,
                    duration:t.duration||estimateDuration(t.label,q),
                    isDone:!!done[t.id],
                    isScheduled:scheduledTitles.has(t.label),
                  }
                })
              })
              // Include extras: today gets unscheduled extras; other days get extras scheduledTo that day
              const allExtras=loadExtra()
              const extraTasks=allExtras
                .filter(t=>{
                  if(done[t.id]||scheduledTitles.has(t.label)) return false
                  if(!isExtraVisibleOnDate(t, ds)) return false
                  if(isToday) return !t.scheduledTo  // today: show floating extras
                  return t.scheduledTo===ds           // other days: show extras assigned here
                })
                .map(t=>{
                  const q=matOvr[t.id]||autoClassify(t.id,t.label)
                  const subj=t.subjectKey?subjects.find(s=>s.key===t.subjectKey):null
                  const byEmoji=!subj&&t.emoji?subjects.find(s=>s.emoji===t.emoji):null
                  const resolvedSubj=subj||byEmoji
                  return {
                    id:t.id, label:t.label, isExtra:true,
                    emoji:t.emoji||resolvedSubj?.emoji||'📌',
                    color:resolvedSubj?.color||STYLES.manual.color,
                    bg:resolvedSubj?.color?`${resolvedSubj.color}1a`:STYLES.manual.bg,
                    border:resolvedSubj?.color?`${resolvedSubj.color}44`:STYLES.manual.border,
                    type:'manual', subjectKey:resolvedSubj?.key||null,
                    duration:t.duration||estimateDuration(t.label,q),
                    isDone:false, isScheduled:false,
                  }
                })
              const pending=[...tasks.filter(t=>!t.isDone&&!t.isScheduled), ...extraTasks]
              if(tasks.length===0&&extraTasks.length===0)return null
              const isT=ds===toDateStr(today)
              return (
                <div key={ds}>
                  <p style={{fontSize:'var(--t-caption)',fontWeight:700,color:isT?'var(--rose-400)':'var(--gray-600)',marginBottom:6,borderBottom:'1px solid var(--gray-100)',paddingBottom:4}}>
                    {DAY_FULL[d.getDay()]} <span style={{fontWeight:500,color:'var(--gray-400)'}}>{d.getDate()}</span>
                  </p>
                  {pending.length===0?(
                    <p style={{fontSize:'var(--t-caption)',color:'#16a34a',fontWeight:600}}>✓ tudo tratado</p>
                  ):(
                    <div style={{display:'flex',flexDirection:'column',gap:4}}>
                      {pending.map(t=>(
                        <div key={t.id}
                          draggable
                          onDragStart={()=>setWeekPanelDragTask(t)}
                          onDragEnd={()=>{setWeekPanelDragTask(null);setDragOverWeekDay(null)}}
                          style={{
                            display:'flex',alignItems:'center',gap:6,
                            padding:'4px 8px',borderRadius:7,
                            background:'var(--white)',
                            border:'1px solid var(--gray-200)',
                            opacity:weekPanelDragTask?.id===t.id?0.4:1,
                            cursor:'grab',
                            transition:'opacity 0.15s',
                          }}>
                          <span style={{fontSize:'var(--t-body)',flexShrink:0}}>{t.emoji}</span>
                          <span style={{flex:1,fontSize:'var(--t-caption)',fontWeight:500,color:'var(--gray-700)',lineHeight:1.3}}>
                            {t.label}
                          </span>
                          <span style={{fontSize:'var(--t-caption)',color:'var(--gray-400)',flexShrink:0,background:'var(--gray-50)',borderRadius:4,padding:'1px 4px',border:'1px solid var(--gray-200)'}}>{fmtDur(t.duration)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
        </>
      ):(
        /* ─── Day view ─── */
        <div className="schedule-day-layout" style={{gridTemplateColumns:showDaySidebar?'minmax(0, 1fr) 248px':'minmax(0, 1fr)'}}>

          {/* Timeline */}
          <div style={{background:'var(--white)',borderRadius:'var(--r)',border:'1px solid var(--gray-100)',overflow:'hidden',position:'relative'}}>
            <div style={{position:'relative',paddingLeft:56,paddingTop:16,cursor:'crosshair'}} onClick={handleTimelineClick}
              onDragOver={handleTimelineDragOver} onDragLeave={handleTimelineDragLeave} onDrop={handleTimelineDrop}>
              {/* Hour lines */}
              {hours.map(m=>(
                <div key={m} style={{height:HOUR_H,borderTop:'1px solid #f5f5f5',position:'relative'}}>
                  <span style={{position:'absolute',left:-50,top:-8,fontSize:'var(--t-caption)',fontWeight:500,color:'var(--gray-300)',width:44,textAlign:'right'}}>{fmtTime(toTime(m))}</span>
                </div>
              ))}

              {/* Current time */}
              {isToday&&currentMins>=wakeMin&&currentMins<=sleepMin&&(
                <div style={{position:'absolute',top:16+toPx(currentMins-wakeMin),left:0,right:0,height:2,background:'#ef4444',zIndex:5,pointerEvents:'none'}}>
                  <div style={{position:'absolute',left:48,top:-4,width:10,height:10,borderRadius:'50%',background:'#ef4444'}}/>
                </div>
              )}

              {/* Blocks */}
              <div style={{position:'absolute',top:16,left:56,right:0}}>
                {/* Drag-from-sidebar preview */}
                {sidebarDragTask&&dragOverMins!=null&&(
                  <div style={{position:'absolute',top:toPx(dragOverMins-wakeMin),left:4,right:4,
                    height:Math.max(toPx(Math.min(sleepMin,dragOverMins+(sidebarDragTask.duration||45))-dragOverMins),18),
                    background:sidebarDragTask.bg,border:`2px dashed ${sidebarDragTask.color}`,
                    borderRadius:'var(--r)',opacity:0.75,pointerEvents:'none',zIndex:25,
                    display:'flex',alignItems:'center',padding:'0 10px',gap:6}}>
                    <span style={{fontSize:'var(--t-body)'}}>{sidebarDragTask.emoji}</span>
                    <span style={{fontSize:'var(--t-caption)',fontWeight:500,color:sidebarDragTask.color,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{sidebarDragTask.label}</span>
                    <span style={{fontSize:'var(--t-caption)',color:sidebarDragTask.color+'99',marginLeft:'auto',flexShrink:0}}>{toTime(dragOverMins)}</span>
                  </div>
                )}
                {allBlocks.filter(b=>b.startMins!=null&&b.endMins!=null).map((block,idx)=>{
                  const top=toPx(block.startMins-wakeMin)
                  const height=Math.max(toPx(block.endMins-block.startMins),18)
                  const dur=block.endMins-block.startMins
                  const small=height<26
                  const isDone=doneBlocks.has(block.id)
                  const hasConf=conflictIds.has(block.id)
                  const isDrag=draggingId===block.id
                  const canPom=(block.type==='study'||block.type==='manual')&&!block.locked
                  return (
                    <div key={block.id} className="sched-block"
                      onMouseDown={e=>{e.stopPropagation();handleMouseDown(e,block)}}
                      onClick={e=>{e.stopPropagation();if(!dragState.current&&!resizeState.current&&!isDrag)setFocusBlock(block)}}
                      style={{position:'absolute',top,left:4,right:4,height,
                        background:block.bg||'#f5f3ff',
                        border:`1.5px solid ${hasConf?'#ef4444':(block.border||block.color||'#ccc')}`,
                        borderLeft:`3px solid ${hasConf?'#ef4444':(block.color||'#7c3aed')}`,
                        borderRadius:'var(--r)',padding:small?'2px 8px':'6px 10px',
                        display:'flex',alignItems:small?'center':'flex-start',flexDirection:small?'row':'column',gap:small?6:2,
                        overflow:'hidden',zIndex:isDrag?20:(block.locked?1:2),
                        opacity:isDone?0.38:1,cursor:block.locked?'default':'grab',
                        boxShadow:isDrag?'0 4px 20px rgba(0,0,0,0.14)':'none',
                        transition:isDrag?'none':'opacity 0.2s',
                        animationDelay:`${idx*0.04}s`}}>
                      {hasConf&&<span style={{position:'absolute',top:3,left:6,fontSize:'var(--t-caption)',zIndex:3}}>⚠️</span>}
                      <div style={{display:'flex',alignItems:'center',gap:5,minWidth:0,flex:1}}>
                        {block.emoji&&<span style={{fontSize:small?'var(--t-caption)':'var(--t-body)',flexShrink:0}}>{block.emoji}</span>}
                        <span style={{fontSize:'var(--t-caption)',fontWeight:500,color:block.color,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',textDecoration:isDone?'line-through':'none'}}>
                          {block.title}
                        </span>
                      </div>
                      {!small&&<span style={{fontSize:'var(--t-caption)',color:(block.color||'#666')+'99',fontWeight:400}}>
                        {fmtTime(block.startTime)} – {fmtTime(block.endTime)} · {fmtDur(dur)}
                      </span>}
                      {!block.locked&&(
                        <div
                          onClick={e=>e.stopPropagation()}
                          style={small
                            ? {position:'absolute',right:0,top:0,bottom:0,display:'flex',alignItems:'center',gap:1,paddingRight:2,paddingLeft:6,zIndex:5,background:`linear-gradient(to right, transparent, ${block.bg||'#f5f3ff'} 30%)`}
                            : {position:'absolute',top:3,right:4,display:'flex',gap:1,zIndex:5,background:`linear-gradient(to right, transparent, ${block.bg||'#f5f3ff'} 25%)`,paddingLeft:10}
                          }>
                          {canPom&&!small&&(
                            <button className="sched-icon-btn" title="Iniciar Pomodoro"
                              onMouseDown={e=>e.stopPropagation()}
                              onClick={e=>{e.stopPropagation();if(onStartPomodoro)onStartPomodoro({subjectKey:block.subjectKey,title:block.title});if(onNavigate)onNavigate('hours')}}>🍅</button>
                          )}
                          {!small&&<button className="sched-icon-btn" title={isDone?'Desfazer':'Marcar feito'}
                            onMouseDown={e=>e.stopPropagation()}
                            onClick={e=>{e.stopPropagation();toggleDone(block.id)}}
                            style={{color:isDone?'#16a34a':block.color}}>
                            <Check size={10}/>
                          </button>}
                          {!small&&<button className="sched-icon-btn" title="Editar"
                            onMouseDown={e=>e.stopPropagation()}
                            onClick={e=>{e.stopPropagation();setEditingBlock(block);setShowBlockModal(true)}}>
                            <Pencil size={10}/>
                          </button>}
                          {!small&&<button className="sched-icon-btn" title="Adiar para amanhã" style={{color:'#d97706'}}
                            onMouseDown={e=>e.stopPropagation()}
                            onClick={e=>{e.stopPropagation();snoozeBlock(block)}}>➡️</button>}
                          <button className="sched-icon-btn" title="Apagar" style={{color:'#dc2626'}}
                            onMouseDown={e=>e.stopPropagation()}
                            onClick={e=>{e.stopPropagation();deleteBlock(block.id)}}>
                            <X size={10}/>
                          </button>
                        </div>
                      )}
                      {block.locked&&block.subtitle&&!small&&(
                        <span style={{fontSize:'var(--t-caption)',color:(block.color||'#666')+'88'}}>{block.subtitle}</span>
                      )}
                      {!block.locked&&<>
                        <div onMouseDown={e=>handleResizeDown(e,block,'top')}
                          style={{position:'absolute',top:0,left:0,right:0,height:6,cursor:'ns-resize',background:'transparent',zIndex:11}}/>
                        <div onMouseDown={e=>handleResizeDown(e,block,'bottom')}
                          style={{position:'absolute',bottom:0,left:0,right:0,height:8,cursor:'ns-resize',background:'transparent',zIndex:10}}/>
                      </>}
                    </div>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Sidebar */}
          {showDaySidebar&&<div style={{display:'flex',flexDirection:'column',gap:12}}>

            {/* Unscheduled tasks — drag to timeline */}
            {unscheduledTasks.length>0&&!weekView&&(
              <div className="sched-card">
                <p style={{fontSize:'var(--t-caption)',fontWeight:500,color:'var(--gray-400)',letterSpacing:'0.07em',marginBottom:10}}>
                  📋 Por agendar · arrasta para a timeline
                </p>
                <div style={{display:'flex',flexDirection:'column',gap:4,maxHeight:320,overflowY:'auto'}}>
                  {unscheduledTasks.map(task=>(
                    <div key={task.id}
                      draggable
                      onDragStart={()=>setSidebarDragTask(task)}
                      onDragEnd={()=>{setSidebarDragTask(null);setDragOverMins(null)}}
                      style={{display:'flex',alignItems:'center',gap:7,padding:'6px 8px',
                        background:task.bg,border:`1.5px solid ${task.border}`,borderLeft:`3px solid ${task.color}`,
                        borderRadius:7,cursor:'grab',userSelect:'none',
                        opacity:sidebarDragTask?.id===task.id?0.4:1,transition:'opacity 0.15s'}}>
                      <span style={{fontSize:'var(--t-body)',flexShrink:0}}>{task.emoji}</span>
                      <span style={{flex:1,fontSize:'var(--t-caption)',fontWeight:500,color:task.color,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{task.label}</span>
                      <span style={{fontSize:'var(--t-caption)',color:task.color+'88',flexShrink:0,background:'var(--white)',borderRadius:4,padding:'1px 4px',border:`1px solid ${task.color}22`}}>{task.quadrant}</span>
                    </div>
                  ))}
                </div>
                {unscheduledTasks.length>6&&<p style={{fontSize:'var(--t-caption)',color:'var(--gray-300)',marginTop:6,textAlign:'center'}}>{unscheduledTasks.length} tarefas</p>}
              </div>
            )}

          {/* Subjects */}
            {todaySubjects.length>0&&(
              <div className="sched-card">
                <p style={{fontSize:'var(--t-caption)',fontWeight:500,color:'var(--gray-400)',letterSpacing:'0.07em',marginBottom:12}}>📚 {getSubjectLabelsFromStorage(2)} hoje</p>
                {todaySubjects.map(subj=>{
                  const target=dailyTargets[subj.key]
                  return (
                    <div key={subj.key} style={{display:'flex',alignItems:'center',gap:8,marginBottom:10}}>
                      <div style={{width:28,height:28,borderRadius:'var(--r)',background:subj.color||'#f0f0f0',display:'flex',alignItems:'center',justifyContent:'center',fontSize:'var(--t-body)',flexShrink:0}}>{subj.emoji}</div>
                      <p style={{flex:1,fontSize:'var(--t-caption)',fontWeight:500,color:'var(--gray-900)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{subj.name}</p>
                      <div style={{display:'flex',alignItems:'center',gap:4}}>
                        <input type="number" min="0.25" max="6" step="0.25" value={target||''} placeholder="1.5"
                          onChange={e=>updateTarget(subj.key,e.target.value)}
                          style={{width:44,border:'1px solid var(--gray-200)',borderRadius:6,padding:'3px 5px',fontSize:'var(--t-caption)',textAlign:'center',fontFamily:'inherit',color:'var(--gray-900)'}}/>
                        <span style={{fontSize:'var(--t-caption)',color:'var(--gray-400)'}}>h</span>
                      </div>
                    </div>
                  )
                })}
                <p style={{fontSize:'var(--t-caption)',color:'var(--gray-300)',marginTop:4}}>Meta de horas · usado no auto-agendamento</p>
              </div>
            )}

            {/* Household due */}
            {houseDueToday.length>0&&(
              <div className="sched-card">
                <p style={{fontSize:'var(--t-caption)',fontWeight:500,color:'var(--gray-400)',letterSpacing:'0.07em',marginBottom:12}}>🏠 Domésticas hoje</p>
                {houseDueToday.map(h=>(
                  <div key={h.id} style={{display:'flex',alignItems:'center',gap:8,marginBottom:8}}>
                    <span style={{fontSize:'1rem'}}>{h.emoji}</span>
                    <div style={{flex:1}}>
                      <p style={{fontSize:'var(--t-caption)',fontWeight:500,color:'var(--gray-900)'}}>{h.name}</p>
                      <p style={{fontSize:'var(--t-caption)',color:'var(--gray-400)'}}>{fmtDur(h.duration)}</p>
                    </div>
                    <button className="sched-icon-btn" onClick={()=>markHouseDone(h.id)} style={{color:'#16a34a',background:'var(--green-50)',border:'1px solid #86efac',borderRadius:6,padding:'4px 8px'}}>
                      <Check size={12}/>
                    </button>
                  </div>
                ))}
              </div>
            )}

          </div>}
        </div>
      )}

      {/* Focus overlay */}
      {focusBlock&&(
        <FocusOverlay block={focusBlock} currentMins={currentMins} onClose={()=>setFocusBlock(null)}
          onStartPomodoro={()=>{if(onStartPomodoro)onStartPomodoro({subjectKey:focusBlock.subjectKey,title:focusBlock.title});if(onNavigate)onNavigate('hours');setFocusBlock(null)}}/>
      )}

      {/* Class editor modal */}
      {showClassEditor&&(
        <Modal onClose={()=>{setShowClassEditor(false);setEditingClass(null)}} title="📖 Horário de aulas" wide>
          <div style={{marginBottom:16}}>
            <Btn onClick={()=>setEditingClass({dayOfWeek:dow,startTime:'09:00',endTime:'11:00',subjectKey:'',room:''})} solid color="#0891b2" bg="var(--cyan-50)"><Plus size={13}/> Nova aula</Btn>
          </div>
          {!(settings?.classTimes||[]).length&&<p style={{fontSize:'var(--t-caption)',color:'var(--gray-400)'}}>Nenhuma aula configurada.</p>}
          {[0,1,2,3,4,5,6].map(d=>{
            const entries=(settings?.classTimes||[]).filter(ct=>ct.dayOfWeek===d)
            if(!entries.length)return null
            return (
              <div key={d} style={{marginBottom:14}}>
                <p style={{fontSize:'var(--t-caption)',fontWeight:500,color:'var(--gray-400)',letterSpacing:'0.07em',marginBottom:8}}>{DAY_FULL[d]}</p>
                {entries.map(ct=>{
                  const subj=subjects.find(s=>s.key===ct.subjectKey)
                  return (
                    <div key={ct.id} style={{display:'flex',alignItems:'center',gap:8,padding:'8px 12px',background:'var(--cyan-50)',border:'1px solid #a5f3fc',borderRadius:'var(--r)',marginBottom:6}}>
                      <span>{subj?.emoji||'📖'}</span>
                      <div style={{flex:1}}>
                        <p style={{fontSize:'var(--t-caption)',fontWeight:500,color:'#0891b2'}}>{subj?.name||ct.label||'Aula'}</p>
                        <p style={{fontSize:'var(--t-caption)',color:'#0891b2aa'}}>{fmtTime(ct.startTime)} – {fmtTime(ct.endTime)}{ct.room?` · ${ct.room}`:''}</p>
                      </div>
                      <button className="sched-icon-btn" onClick={()=>setEditingClass(ct)}><Pencil size={12}/></button>
                      <button className="sched-icon-btn" onClick={()=>deleteClassTime(ct.id)} style={{color:'#dc2626'}}><Trash2 size={12}/></button>
                    </div>
                  )
                })}
              </div>
            )
          })}
          {editingClass&&<ClassTimeForm initial={editingClass} subjects={subjects} onSave={saveClassTime} onCancel={()=>setEditingClass(null)}/>}
        </Modal>
      )}

      {/* Household modal */}
      {showHouseModal&&(
        <Modal onClose={()=>{setShowHouseModal(false);setEditingHouse(null)}} title="🏠 Tarefas domésticas" wide>
          <div style={{marginBottom:16}}>
            <Btn onClick={()=>setEditingHouse({name:'',emoji:'🧹',duration:30,frequency:'weekly',color:'#71717a'})} solid color="#d97706" bg="var(--amber-50)"><Plus size={13}/> Nova tarefa</Btn>
          </div>
          {household.map(h=>(
            <div key={h.id} style={{display:'flex',alignItems:'center',gap:8,padding:'10px 12px',background:'var(--amber-50)',border:'1px solid #fde68a',borderRadius:'var(--r)',marginBottom:6}}>
              <span style={{fontSize:'1.1rem'}}>{h.emoji}</span>
              <div style={{flex:1}}>
                <p style={{fontSize:'var(--t-caption)',fontWeight:500,color:'#d97706'}}>{h.name}</p>
                <p style={{fontSize:'var(--t-caption)',color:'#d97706aa'}}>{fmtDur(h.duration)} · {FREQUENCIES.find(f=>f.id===h.frequency)?.label}{h.preferredDay!==undefined?` · ${DAY_FULL[h.preferredDay]}`:''}{h.lastDone?` · Última: ${h.lastDone}`:' · Nunca feito'}</p>
              </div>
              <button className="sched-icon-btn" onClick={()=>markHouseDone(h.id)} style={{color:'#16a34a'}} title="Marcar feito hoje"><Check size={13}/></button>
              <button className="sched-icon-btn" onClick={()=>setEditingHouse(h)}><Pencil size={13}/></button>
              <button className="sched-icon-btn" onClick={()=>deleteHouseTask(h.id)} style={{color:'#dc2626'}}><Trash2 size={13}/></button>
            </div>
          ))}
          {editingHouse&&<HouseholdForm initial={editingHouse} onSave={saveHouseTask} onCancel={()=>setEditingHouse(null)}/>}
        </Modal>
      )}

      {/* Block form */}
      {showBlockModal&&(
        <BlockForm
          initial={editingBlock||{type:'study',startTime:prefilledTime||toTime(wakeMin+120),endTime:prefilledTime?toTime(toMins(prefilledTime)+60):toTime(wakeMin+210),title:'',emoji:''}}
          subjects={subjects} household={household}
          onSave={saveBlock}
          onCancel={()=>{setShowBlockModal(false);setEditingBlock(null);setPrefilledTime(null)}}
        />
      )}
    </div>
  )
}