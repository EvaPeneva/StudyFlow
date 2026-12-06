import { bg } from './src/locales/bg.js';
import { en } from './src/locales/en.js';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './src/supabase-config.js';

// StudyFlow - Етап 3. Подготвен начален код с помощта на ChatGPT; екипът го проверява и редактира.
// Локалното демо НИКОГА не се представя като запис в Supabase.
import { priorityScore, smartOrder, dayDifference } from './src/priority.js';
import { createStudyOrbit, orbitProgress } from './src/study-orbit.js';
const translations = { bg, en };
const STORAGE_KEY = 'studyflow-tasks-v1';
const SUBJECTS_KEY = 'studyflow-subjects-v2';
const LANGUAGE_KEY = 'studyflow-language';
const allowedPages = ['dashboard', 'tasks', 'calendar', 'focus'];
const defaultSubjects = [
  { id: 'math', name: 'math', translation: 'subjectMath' },
  { id: 'bulgarian', name: 'bulgarian', translation: 'subjectBulgarian' },
  { id: 'biology', name: 'biology', translation: 'subjectBiology' },
  { id: 'history', name: 'history', translation: 'subjectHistory' },
  { id: 'other', name: 'other', translation: 'subjectOther' }
];

let language = localStorage.getItem(LANGUAGE_KEY) === 'en' ? 'en' : 'bg';
let currentPage = 'dashboard';
let localTasks = readJSON(STORAGE_KEY, []);
let localSubjects = readJSON(SUBJECTS_KEY, defaultSubjects);
let tasks = [];
let subjects = [];
let db = null;
let user = null;
let cloudReady = false;
let busy = false;
let editingId = null, deletingId = null, month = new Date(), selectedDay = null;
let cloudState = "idle";
let cloudRequest = 0;
let toastTimer;

const $ = (id) => document.getElementById(id);
const tr = (key) => translations[language][key] || key;
const isCloud = () => Boolean(cloudReady && user && db);
const isConfigured = () => /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(SUPABASE_URL) &&
  SUPABASE_PUBLISHABLE_KEY.length > 25 && !SUPABASE_PUBLISHABLE_KEY.includes('YOUR_');
const toast = $('toast');
const studyOrbit = createStudyOrbit($('orbit-canvas'), $('orbit-toggle'));

function readJSON(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return Array.isArray(value) ? value : structuredClone(fallback);
  } catch { return structuredClone(fallback); }
}
function saveLocal() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(localTasks));
  localStorage.setItem(SUBJECTS_KEY, JSON.stringify(localSubjects));
}
function showMessage(message) {
  toast.textContent = message;
  toast.classList.add('visible'); clearTimeout(toastTimer); toastTimer=setTimeout(hideMessage,5500);
}
function hideMessage() { toast.classList.remove('visible'); }
function showError(error) { console.error('StudyFlow:', error); showMessage(tr('genericError')); }
function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}
function dateAfter(days) { const d = new Date(); d.setDate(d.getDate() + days); return localDate(d); }
function formatDate(iso) {
  const date = new Date(`${iso}T12:00:00`);
  return new Intl.DateTimeFormat(language === 'bg' ? 'bg-BG' : 'en-GB', {day:'numeric', month:'long',year:'numeric'}).format(date);
}
function subjectName(subjectId) {
  const found = subjects.find((s) => s.id === subjectId);
  if (!found) return '-';
  return found.translation ? tr(found.translation) : found.name;
}
function syncedLocal() {
  tasks = localTasks.map((t) => ({
    id:t.id, title:t.title, subjectId:t.subjectId || t.subject,
    dueDate:t.dueDate, priority:t.priority, completed:Boolean(t.completed), estimatedMinutes:Number(t.estimatedMinutes)||30, description:t.description||''
  }));
  subjects = localSubjects;
}
function normalizeCloudTask(t) {
  return { id:t.id, title:t.title, subjectId:t.subject_id,
    dueDate:t.due_date, priority:({1:'low',2:'medium',3:'high'})[t.priority] || 'medium',
    completed:Boolean(t.is_completed), estimatedMinutes:t.estimated_minutes, description:t.description||'' };
}
function sorted(list) {return [...list].sort((a,b)=>a.dueDate.localeCompare(b.dueDate));}

function renderSelect() {
  const select = $('task-subject');
  const previous = select.value;
  select.replaceChildren();
  if (!subjects.length) {
    const option = new Option(tr('noSubjects'), '');
    option.disabled = true; option.selected = true; select.add(option);
  }
  subjects.forEach((s) => select.add(new Option(subjectName(s.id), s.id)));
  if (subjects.some(s=>s.id===previous)) select.value = previous;
}
function updateStatus() {
  $('connection-status').dataset.state = cloudState==='loading'?'loading':cloudState==='error'?'error':isCloud()?'cloud':'local';
  $('connection-status').textContent = tr(cloudState==='loading'?'loadingData':cloudState==='error'?'cloudError':isCloud()?'cloudStatus':'localStatus');
  $('mode-description').textContent = tr(isCloud() ? 'cloudModeDescription' : 'localModeDescription');
  $('logout-button').hidden = !isCloud();
  $('auth-button').hidden = isCloud();
  $('auth-button').disabled = cloudState==='loading';
  $('refresh-button').disabled = cloudState==='loading';
  $('seed-button').hidden = false;
  $('seed-button').disabled=cloudState==='loading'||cloudState==='error';
  $('refresh-button').hidden = !isCloud();
}
function applyLanguage() {
  document.documentElement.lang = language;
  document.querySelectorAll('[data-i18n]').forEach(element => { element.textContent = tr(element.dataset.i18n); });
  $('task-search').placeholder = tr('searchPlaceholder');
  $('orbit-toggle').title=tr('orbitToggle');
  $('orbit-canvas').setAttribute('aria-label',tr('orbitLabel')); 
  $('dialog-title').textContent=tr(editingId?'editTask':'newTask');
  for(const [id,key] of [['theme-button','theme'],['sort-tasks','sort'],['month-prev','previousMonth'],['month-next','nextMonth'],['close-dialog','close'],['auth-close','close'],['close-subject-dialog','close']]) $(id).setAttribute('aria-label',tr(key));
  document.querySelectorAll('.nav-item').forEach(el=>el.setAttribute('aria-label',tr(el.dataset.page)));
  $('form-error').textContent=$('form-error').dataset.key?tr($('form-error').dataset.key):'';
  $('task-title').placeholder = tr('titlePlaceholder');
  $('lang-bg').classList.toggle('selected', language === 'bg');
  $('lang-en').classList.toggle('selected', language === 'en');
  $('lang-bg').setAttribute('aria-pressed',String(language==='bg'));
  $('lang-en').setAttribute('aria-pressed',String(language==='en'));
  document.title = `StudyFlow - ${tr(currentPage)}`;
  $('today-label').textContent = `${tr('todayPrefix')} ${formatDate(localDate())}`;
  $('breadcrumb-current').textContent = tr(currentPage);
  updateStatus(); render();
}
function switchPage(page) {
  currentPage = allowedPages.includes(page) ? page : 'dashboard';
  document.querySelectorAll('.page').forEach(el => el.classList.toggle('active', el.id === `page-${currentPage}`));
  document.querySelectorAll('.nav-item').forEach(el => {
    const current = el.dataset.page === currentPage;
    el.classList.toggle('active',current);
    if(current) el.setAttribute('aria-current','page'); else el.removeAttribute('aria-current');
  });
  $('breadcrumb-current').textContent = tr(currentPage);
}
function emptyState(title, detail) {
  const box=document.createElement('div'); box.className='empty-state';
  const icon=document.createElement('div'); icon.className='empty-icon'; icon.textContent='☷';
  const header=document.createElement('strong'); header.textContent=title;
  const p=document.createElement('span'); p.textContent=detail;
  box.append(icon,header,p); return box;
}
function rowForTask(task) {
  const row=document.createElement('div'); row.className=`task-row ${task.completed?'done':''}`;
  const checkbox=document.createElement('input'); checkbox.type='checkbox'; checkbox.className='check-task';
  checkbox.checked=task.completed; checkbox.setAttribute('aria-label',`${tr('completedTasks')}: ${task.title}`);
  checkbox.addEventListener('change',async()=>{
    checkbox.disabled=true;
    try {await setCompleted(task.id,checkbox.checked);} catch(e){checkbox.checked=!checkbox.checked;showError(e);} finally{checkbox.disabled=false;}
  });
  const info=document.createElement('div'); info.className='task-info';
  const title=document.createElement('div'); title.className='task-title'; title.textContent=task.title;
  const meta=document.createElement('div'); meta.className='task-meta';
  const sub=document.createElement('span'); sub.textContent=subjectName(task.subjectId);
  const due=document.createElement('span'); due.textContent=`${tr('datePrefix')} ${formatDate(task.dueDate)}`;
  const duration=document.createElement('span');duration.textContent=`${task.estimatedMinutes} ${tr('minutes')}`;
  meta.append(sub,due,duration);
  if(!task.completed && dayDifference(task.dueDate,localDate())<0){const overdue=document.createElement('span');overdue.className='late';overdue.textContent=tr('overdue');meta.append(overdue);}
  info.append(title,meta);
  if(task.description){const note=document.createElement('p');note.className='task-note';note.textContent=task.description;info.append(note);}
  if(!task.completed){const sc=priorityScore(task,localDate());const points=document.createElement('span');points.className='score-pill';points.textContent=`${sc.score} ${tr('score')}`;points.title=`${tr('importance')}: ${sc.importance} + ${tr('urgency')}: ${sc.urgency} + ${tr('durationBonus')}: ${sc.durationBonus}`;info.append(points);}
  const priority=document.createElement('span'); priority.className=`priority ${task.priority}`;
  priority.textContent=tr(`priority${task.priority[0].toUpperCase()}${task.priority.slice(1)}`);
  const remove=document.createElement('button'); remove.className='delete-btn';remove.type='button';
  remove.textContent='×';remove.title=tr('delete');remove.setAttribute('aria-label',`${tr('delete')}: ${task.title}`);
  remove.addEventListener('click',()=>{if(busy)return;deletingId=task.id;$('delete-name').textContent=task.title;$('delete-dialog').returnValue='cancel';$('delete-dialog').showModal();});
  const edit=document.createElement('button');edit.type='button';edit.className='edit-btn';edit.textContent='✎';edit.title=tr('edit');edit.setAttribute('aria-label',`${tr('edit')}: ${task.title}`);edit.addEventListener('click',()=>openTaskDialog(task));
  const actions=document.createElement('div');actions.className='row-actions';actions.append(edit,remove);
  row.append(checkbox,info,priority,actions);return row;
}
function showTasks(container,list,title=tr('emptyTitle'),description=tr('emptyDescription')) {
  container.replaceChildren();
  if(cloudState==='loading') container.append(emptyState(tr('loadingData'),''));
  else if(cloudState==='error'&&!list.length) container.append(emptyState(tr('cloudError'),''));
  else if (!list.length) container.append(emptyState(title,description));
  else list.forEach(t=>container.append(rowForTask(t)));
}
function renderCalendar() {
  const calendar=$('calendar-list'); calendar.replaceChildren();
  const grouped=new Map();
  renderMonth();
  sorted(tasks.filter(t=>!selectedDay||t.dueDate===selectedDay)).forEach(task=>{if(!grouped.has(task.dueDate))grouped.set(task.dueDate,[]);grouped.get(task.dueDate).push(task);});
  if (!grouped.size){const card=document.createElement('div');card.className='panel';card.append(emptyState(tr('noDates'),tr('calendarNoTask')));calendar.append(card);return;}
  for (const [date,items] of grouped){
    const card=document.createElement('article');card.className='panel day-card';
    const heading=document.createElement('h2');heading.className='day-heading';heading.textContent=formatDate(date);
    card.append(heading);items.forEach(t=>card.append(rowForTask(t)));calendar.append(card);
  }
}
function render(){
  $('stat-total').textContent=tasks.length;
  $('stat-upcoming').textContent=tasks.filter(t=>!t.completed).length;
  $('stat-done').textContent=tasks.filter(t=>t.completed).length;
  const active=smartOrder(tasks.filter(t=>!t.completed),localDate());
  showTasks($('dashboard-list'),active.slice(0,4));showTasks($('focus-list'),active,tr('allGood'),tr('noActive'));
  renderInsights(active);
  const q=$('task-search').value.trim().toLocaleLowerCase();const filter=$('task-filter').value;
  const order=$('sort-tasks').value;
  const ordered=order==='date'?sorted(tasks):order==='priority'?[...tasks].sort((a,b)=>({high:3,medium:2,low:1}[b.priority]-{high:3,medium:2,low:1}[a.priority])||a.dueDate.localeCompare(b.dueDate)):smartOrder(tasks,localDate());
  const filtered=ordered.filter(t=>{
    const matchText=(t.title+' '+subjectName(t.subjectId)+' '+t.description).toLocaleLowerCase().includes(q);
    const matchStatus=filter==='all'||(filter==='completed'&&t.completed)||(filter==='active'&&!t.completed)||(filter==='overdue'&&!t.completed&&t.dueDate<localDate());
    return matchText&&matchStatus;
  });
  $('task-count').textContent=filtered.length;
  showTasks($('all-task-list'),filtered,(q||filter!=='all')?tr('noMatches'):tr('emptyTitle'));
  renderCalendar();renderSelect();
}
// Read operations use the existing RLS-protected Stage 2 schema.
async function refreshCloud(){
  if(!isCloud())return;
  const request=++cloudRequest, owner=user.id;
  cloudState='loading';updateStatus();render();
  try {
    const [{data:ss,error:se},{data:tt,error:te}]=await Promise.all([
      db.from('subjects').select('id,name,color').eq('user_id',owner).order('name'),
      db.from('tasks').select('id,subject_id,title,due_date,priority,is_completed,estimated_minutes,description').eq('user_id',owner).order('due_date')
    ]);
    if(request!==cloudRequest||user?.id!==owner)return;
    if(se||te)throw(se||te);
    subjects=ss;tasks=tt.map(normalizeCloudTask);cloudState='ready';
  }catch(e){if(request===cloudRequest){cloudState='error';}throw e;}
  finally{if(request===cloudRequest){updateStatus();render();}}
}
function writable(){if(cloudState==='loading'||cloudState==='error')throw new Error('Refresh cloud before writing');}
function dbPayload(data){return {subject_id:data.subjectId,title:data.title,due_date:data.dueDate,priority:({low:1,medium:2,high:3})[data.priority],estimated_minutes:data.estimatedMinutes,description:data.description};}
function updateLocalView(){saveLocal();syncedLocal();render();}
async function setCompleted(id,completed){
  if(busy){render();return;}busy=true;
  try{writable();
    if(isCloud()){
      const {data,error}=await db.from('tasks').update({is_completed:completed}).eq('id',id).eq('user_id',user.id).select().single();
      if(error)throw error;tasks=tasks.map(t=>t.id===id?normalizeCloudTask(data):t);render();
    }else{const task=localTasks.find(t=>t.id===id);if(task)task.completed=completed;updateLocalView();}
    showMessage(tr('saved'));
  }finally{busy=false;}
}
async function deleteTask(id){
  if(busy)return;busy=true;
  try{writable();
    if(isCloud()){
      const {error}=await db.from('tasks').delete().eq('id',id).eq('user_id',user.id).select('id').single();if(error)throw error;
      tasks=tasks.filter(t=>t.id!==id);render();
    }else{localTasks=localTasks.filter(t=>t.id!==id);updateLocalView();}
    showMessage(tr('taskDeleted'));
  }finally{busy=false;}
}
async function saveTask(data,id){
  writable();
  if(isCloud()){
    const payload=dbPayload(data);
    const query=id?db.from('tasks').update(payload).eq('id',id).eq('user_id',user.id):db.from('tasks').insert({...payload,user_id:user.id,is_completed:false});
    const {data:record,error}=await query.select().single();if(error)throw error;
    const task=normalizeCloudTask(record);tasks=id?tasks.map(t=>t.id===id?task:t):[...tasks,task];render();
  }else{
    if(id)localTasks=localTasks.map(t=>t.id===id?{...t,...data}:t);
    else localTasks.push({id:crypto.randomUUID(),...data,completed:false});
    updateLocalView();
  }
  showMessage(tr(id?'saved':'taskAdded'));
}
function formError(key=''){$('form-error').dataset.key=key;$('form-error').textContent=key?tr(key):'';}
function openTaskDialog(task){
  if(busy||cloudState==='loading'||cloudState==='error'){showMessage(tr('cloudError'));return;}
  if(!subjects.length){showMessage(tr('needSubject'));return;}
  const t=task?.id?task:null;editingId=t?.id||null;
  $('task-form').reset();formError();renderSelect();
  $('dialog-title').textContent=tr(t?'editTask':'newTask');
  $('task-title').value=t?.title||'';$('task-date').value=t?.dueDate||(currentPage==='calendar'?selectedDay:null)||localDate();
  $('task-priority').value=t?.priority||'medium';$('task-minutes').value=t?.estimatedMinutes||30;
  $('task-description').value=t?.description||'';if(t)$('task-subject').value=t.subjectId;
  $('task-dialog').showModal();$('task-title').focus();
}
async function createSubject(name){
  writable();
  if(subjects.some(s=>s.name.toLowerCase()===name.toLowerCase()))throw new Error('duplicate');
  if(isCloud()){
    const {data,error}=await db.from('subjects').insert({user_id:user.id,name}).select('id,name,color').single();if(error)throw error;
    subjects=[...subjects,data];render();
    showMessage(tr('subjectAdded'));
  }else{
    localSubjects.push({id:crypto.randomUUID(),name});saveLocal();syncedLocal();render();
    showMessage(tr('localSubjectAdded'));
  }
}
async function ensureProfile(){
  const {error}=await db.from('profiles').upsert({id:user.id,display_name:'Student'},{onConflict:'id',ignoreDuplicates:true});
  if(error)throw error;
}
async function afterSignIn(session){
  user=session.user;tasks=[];subjects=[];cloudState='loading';updateStatus();render();
  try{await ensureProfile();}catch(e){cloudState='error';updateStatus();render();throw e;}
  await refreshCloud();
  updateStatus();showMessage(tr('signedIn'));
}
async function openAuth(){
  if(!isConfigured()){showMessage(tr('needConfig'));return;}
  if(!db){try{await initCloud();}catch(e){cloudState='error';updateStatus();showError(e);return;}}
  $('auth-error').textContent='';$('auth-dialog').showModal();
}
async function authAction(register){
  if(busy)return;
  const email=$('auth-email').value.trim();const password=$('auth-password').value;
  if(!email||password.length<6){$('auth-error').textContent=tr('loginInvalid');return;}
  busy=true; $('auth-error').textContent='';
  try{
    const result=register?await db.auth.signUp({email,password}):await db.auth.signInWithPassword({email,password});
    if(result.error)throw result.error;
    if(result.data.session){$('auth-password').value='';$('auth-dialog').close();await afterSignIn(result.data.session);}
    else $('auth-error').textContent=tr('verifyEmail');
  }catch(e){console.error('StudyFlow auth:',e);$('auth-error').textContent=tr('authFailed');showMessage(tr('authFailed'));}
  finally{busy=false;}
}
async function initCloud(){
  if(!isConfigured())return;
  if(db)return;
  // SDK is loaded only when Supabase is configured; local demo works without network.
  const {createClient}=await import('https://esm.sh/@supabase/supabase-js@2');
  db=createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY);
  cloudReady=true;
  const {data,error}=await db.auth.getSession();if(error){db=null;cloudReady=false;throw error;}
  if(data.session)await afterSignIn(data.session);else{cloudState='idle';updateStatus();render();}
  db.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'&&user){++cloudRequest;user=null;cloudState='idle';closeDataDialogs();syncedLocal();applyLanguage();}});
}
async function seedExamples(){
  if(busy)return;busy=true;
  try{writable();
  if(tasks.length){showMessage(tr('sampleExists'));return;}
  if(!isCloud()){for(const subject of defaultSubjects){if(!localSubjects.some(s=>s.id===subject.id))localSubjects.push(subject);}localTasks=[{id:crypto.randomUUID(),title:language==='bg'?'Пример: Уравнения':'Sample: Equations',subjectId:'math',dueDate:dateAfter(1),priority:'high',estimatedMinutes:45,description:'',completed:false},{id:crypto.randomUUID(),title:language==='bg'?'Пример: Литературен анализ':'Sample: Literary analysis',subjectId:'bulgarian',dueDate:localDate(),priority:'medium',estimatedMinutes:20,description:'',completed:false},{id:crypto.randomUUID(),title:language==='bg'?'Пример: История':'Sample: History',subjectId:'history',dueDate:dateAfter(5),priority:'low',estimatedMinutes:30,description:'',completed:false}];updateLocalView();showMessage(tr('localSamples'));return;}
  const samples=['Математика','Български език','Биология'];
    const {error:err1}=await db.from('subjects').upsert(samples.map(name=>({user_id:user.id,name})),{onConflict:'user_id,name'});
    if(err1)throw err1;
    await refreshCloud();
    const lookup=Object.fromEntries(subjects.map(s=>[s.name,s.id]));
    const toInsert=[
      {title:'Пример: Уравнения',subject_id:lookup['Математика'],due_date:dateAfter(2),priority:3},
      {title:'Пример: Литературен анализ',subject_id:lookup['Български език'],due_date:dateAfter(4),priority:2},
      {title:'Пример: Клетъчно делене',subject_id:lookup['Биология'],due_date:dateAfter(7),priority:1}
    ].map(t=>({...t,user_id:user.id,is_completed:false,estimated_minutes:30}));
    const {error:err2}=await db.from('tasks').insert(toInsert);if(err2)throw err2;
    await refreshCloud();showMessage(tr('sampleAdded'));
  }catch(e){showError(e);}finally{busy=false;}
}

// Navigation, language, forms, Supabase actions.
document.querySelectorAll('[data-page]').forEach(b=>b.addEventListener('click',()=>{location.hash=b.dataset.page;}));
document.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>{location.hash=b.dataset.go;}));
window.addEventListener('hashchange',()=>{switchPage(location.hash.slice(1));document.title=`StudyFlow - ${tr(currentPage)}`;});
$('brand-link').addEventListener('click',()=>switchPage('dashboard'));
for(const lang of ['bg','en']) $( `lang-${lang}`).addEventListener('click',()=>{
  language=lang;localStorage.setItem(LANGUAGE_KEY,lang);applyLanguage();
});
for(const id of ['dashboard-add','tasks-add','calendar-add']) $(id).addEventListener('click',openTaskDialog);
$('close-dialog').addEventListener('click',()=>$('task-dialog').close());
$('cancel-dialog').addEventListener('click',()=>$('task-dialog').close());
$('task-form').addEventListener('submit',async(e)=>{
  e.preventDefault();if(busy)return;
  const title=$('task-title').value.trim(), dueDate=$('task-date').value,subjectId=$('task-subject').value;
  const estimatedMinutes=Number($('task-minutes').value),description=$('task-description').value.trim();
  if(!title||title.length>100){formError('invalidTitle');return;}
  if(!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)||!Number.isFinite(Date.parse(dueDate))||new Date(dueDate+'T00:00:00Z').toISOString().slice(0,10)!==dueDate){formError('invalidDate');return;}
  if(!subjects.some(s=>s.id===subjectId)){formError('needSubject');return;}
  if(!Number.isInteger(estimatedMinutes)||estimatedMinutes<1||estimatedMinutes>1440){formError('invalidMinutes');return;}
  if(description.length>1000){formError('invalidDescription');return;}
  formError();
  busy=true;
  try{
    await saveTask({title,subjectId,dueDate,priority:$('task-priority').value,estimatedMinutes,description},editingId);
    $('task-form').reset();$('task-dialog').close();
  }catch(err){formError('genericError');console.error(err);}finally{busy=false;}
});
$('add-subject').addEventListener('click',()=>{$('subject-error').textContent='';$('subject-dialog').showModal();});
$('close-subject-dialog').addEventListener('click',()=>$('subject-dialog').close());
$('cancel-subject-dialog').addEventListener('click',()=>$('subject-dialog').close());
$('subject-form').addEventListener('submit',async(e)=>{
  e.preventDefault();if(busy)return;
  const name=$('subject-name').value.trim();
  if(!name||name.length>60){$('subject-error').textContent=tr('invalidSubject');return;}
  busy=true;try{await createSubject(name);$('subject-dialog').close();$('subject-form').reset();}
  catch(err){$('subject-error').textContent=tr(err.message==='duplicate'?'subjectDuplicate':'genericError');console.error(err);}finally{busy=false;}
});
$('task-search').addEventListener('input',render);
$('task-filter').addEventListener('change',render);
$('auth-button').addEventListener('click',openAuth);
$('auth-close').addEventListener('click',()=>$('auth-dialog').close());
$('auth-form').addEventListener('submit',e=>{e.preventDefault();authAction(false);});
$('register-submit').addEventListener('click',()=>authAction(true));
$('logout-button').addEventListener('click',async()=>{
  if(busy)return;busy=true;
  try{if(db){const {error}=await db.auth.signOut();if(error)throw error;}
    ++cloudRequest;user=null;cloudState='idle';closeDataDialogs();syncedLocal();applyLanguage();showMessage(tr('signedOut'));
  }catch(e){showError(e);}finally{busy=false;}
});
$('seed-button').addEventListener('click',seedExamples);
$('refresh-button').addEventListener('click',async()=>{if(busy)return;busy=true;try{await refreshCloud();showMessage(tr('saved'));}catch(e){showError(e);}finally{busy=false;}});
toast.addEventListener('click',hideMessage);
function closeDataDialogs(){for(const id of ['task-dialog','delete-dialog','subject-dialog']) if($(id).open)$(id).close();}
function renderInsights(active){
  const {percent,done,total}=orbitProgress(tasks);
  $('progress-percent').textContent=percent+'%';
  $('orbit-count').textContent=`${done} / ${total} ${tr('orbitCompleted')}`;
  studyOrbit.update(tasks);
  $('remaining-time').textContent=active.reduce((sum,t)=>sum+t.estimatedMinutes,0)+' '+tr('minutes');
  $('next-task').textContent=active[0]?.title||tr('allGood');
  if(active[0]){const n=priorityScore(active[0],localDate());$('next-reason').textContent=`${tr('score')}: ${n.score} = ${tr('importance')} ${n.importance} + ${tr('urgency')} ${n.urgency} + ${tr('durationBonus')} ${n.durationBonus}`;}else $('next-reason').textContent=tr('noActive');
  const bars=$('subject-bars');bars.replaceChildren();const groups=subjects.map(s=>({name:subjectName(s.id),minutes:active.filter(t=>t.subjectId===s.id).reduce((sum,t)=>sum+t.estimatedMinutes,0)})).filter(s=>s.minutes>0).sort((a,b)=>b.minutes-a.minutes);const max=groups[0]?.minutes||1;
  if(!groups.length){bars.textContent=tr('noActive');return;}
  for(const g of groups){const line=document.createElement('div');line.className='bar-line';const name=document.createElement('span');name.textContent=g.name;const value=document.createElement('b');value.textContent=g.minutes+' '+tr('minutes');const track=document.createElement('div');track.className='bar-track';const fill=document.createElement('div');fill.style.width=(g.minutes/max*100)+'%';track.append(fill);line.append(name,value,track);bars.append(line);}
}
function renderMonth(){
  const y=month.getFullYear(),m=month.getMonth(), first=new Date(y,m,1),offset=(first.getDay()+6)%7,days=new Date(y,m+1,0).getDate();
  $('month-title').textContent=new Intl.DateTimeFormat(language==='bg'?'bg-BG':'en-GB',{month:'long',year:'numeric'}).format(first);
  const grid=$('month-grid');grid.replaceChildren();const weekdays=language==='bg'?['Пн','Вт','Ср','Чт','Пт','Сб','Нд']:['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  weekdays.forEach(name=>{const el=document.createElement('span');el.className='weekday';el.textContent=name;grid.append(el);});
  for(let i=0;i<offset;i++)grid.append(document.createElement('span'));
  for(let day=1;day<=days;day++){
    const date=localDate(new Date(y,m,day)),count=tasks.filter(t=>t.dueDate===date).length;
    const b=document.createElement('button');b.type='button';b.className='calendar-cell'+(date===localDate()?' is-today':'')+(date===selectedDay?' is-selected':'');b.textContent=day;b.setAttribute('aria-label',formatDate(date)+': '+count+' '+tr('tasks'));b.setAttribute('aria-pressed',String(date===selectedDay));
    if(count){const dot=document.createElement('small');dot.textContent=count;b.append(dot);}
    b.addEventListener('click',()=>{selectedDay=selectedDay===date?null:date;renderCalendar();});grid.append(b);
  }
  const clear=$('month-today');clear.textContent=selectedDay?tr('allDates'):tr('today');
}
$('sort-tasks').addEventListener('change',render);
$('month-prev').addEventListener('click',()=>{month=new Date(month.getFullYear(),month.getMonth()-1,1);selectedDay=null;renderCalendar();});
$('month-next').addEventListener('click',()=>{month=new Date(month.getFullYear(),month.getMonth()+1,1);selectedDay=null;renderCalendar();});
$('month-today').addEventListener('click',()=>{month=new Date();selectedDay=null;renderCalendar();});
$('delete-dialog').addEventListener('close',async()=>{if($('delete-dialog').returnValue!=='delete'||!deletingId)return;try{await deleteTask(deletingId);}catch(e){showError(e);}finally{deletingId=null;}});
$('task-dialog').addEventListener('close',()=>{editingId=null;formError();});
// Allow a language switch inside a modal without discarding its values.
for(const id of ['task-dialog','auth-dialog','subject-dialog','delete-dialog']){
 const lang=document.createElement('button');lang.type='button';lang.className='modal-lang btn btn-secondary';lang.textContent='BG / EN';lang.addEventListener('click',()=>{language=language==='bg'?'en':'bg';localStorage.setItem(LANGUAGE_KEY,language);applyLanguage();});$(id).querySelector('form').prepend(lang);
}
$('theme-button').addEventListener('click',()=>{const dark=document.documentElement.dataset.theme!=='dark';document.documentElement.dataset.theme=dark?'dark':'light';localStorage.setItem('studyflow-theme',dark?'dark':'light');});
document.documentElement.dataset.theme=localStorage.getItem('studyflow-theme')==='dark'?'dark':'light';
syncedLocal();switchPage(location.hash.slice(1));applyLanguage();
if(isConfigured()){cloudState='loading';updateStatus();render();initCloud().catch(e=>{cloudState='error';updateStatus();render();showError(e);});}

