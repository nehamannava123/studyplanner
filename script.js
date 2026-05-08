const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

const form = $('#plannerForm');
const statusEl = $('#status');
const timelineEl = $('#timeline');
const summaryEl = $('#summary');
const planMetaEl = $('#planMeta');

const startDateEl = $('#startDate');
const endDateEl = $('#endDate');

function pad2(n){return String(n).padStart(2,'0');}
function toISODate(d){
  return `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`;
}

function clamp(n, min, max){return Math.max(min, Math.min(max, n));}

function parseSubjects(raw){
  return raw
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
    .slice(0, 10);
}

function daysBetweenInclusive(start, end){
  const ms = 24*60*60*1000;
  const a = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const b = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  return Math.round((b - a)/ms) + 1;
}

function weekdayPlan(daysPerWeek){
  // Always schedule from Mon to Fri/Sat based on count.
  // Returns array of allowed getDay indices (1..6)
  const order = [1,2,3,4,5,6,0]; // Mon..Sun
  // Prefer Mon..Sat first, but allow up to 7.
  const picked = order.slice(0, clamp(daysPerWeek,1,7));
  return new Set(picked);
}

function formatDate(d){
  const days = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${days[d.getDay()]}, ${months[d.getMonth()]} ${d.getDate()}`;
}

function shuffle(arr){
  const a = arr.slice();
  for(let i=a.length-1;i>0;i--){
    const j = Math.floor(Math.random()*(i+1));
    [a[i],a[j]]=[a[j],a[i]];
  }
  return a;
}

function generatePlan({goal, subjects, startDate, endDate, hoursPerDay, daysPerWeek, difficulty, notes}){
  const start = new Date(startDate);
  const end = new Date(endDate);
  const totalDays = daysBetweenInclusive(start, end);
  const allowed = weekdayPlan(Number(daysPerWeek));

  // Task model:
  // - Each scheduled day gets: Warm-up + Focus block + Practice/Review + Wrap-up
  // - Distribute subjects across days (round-robin with slight shuffling).
  const subjectPool = shuffle(subjects);
  const difficultyFactor = difficulty === 'easy' ? 0.85 : difficulty === 'hard' ? 1.15 : 1;

  // Convert hours to blocks roughly:
  const h = Number(hoursPerDay);
  const focusHours = clamp(Math.round((h * 0.55) * 2)/2, 0.5, h);
  const practiceHours = clamp(Math.round((h * 0.35) * 2)/2, 0.5, h);
  const reviewHours = clamp(Math.round((h - focusHours - practiceHours) * 2)/2, 0.25, 2);

  let idx = 0;
  const scheduled = [];

  for(let i=0;i<totalDays;i++){
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate()+i);
    if(!allowed.has(d.getDay())) continue;

    const subj = subjectPool[idx % subjectPool.length];
    idx++;

    // Alternate between practice and review depending on progress.
    const phase = (idx + subjects.length) % 3;
    const isReviewDay = phase === 0;

    const tasks = [];
    tasks.push({
      title: 'Warm-up',
      text: `5–10 min: recall key concepts for ${subj}.`
    });
    tasks.push({
      title: 'Focus block',
      text: `Study ${subj} with deep focus (${focusHours}h). Notes → examples.`
    });

    if(isReviewDay){
      tasks.push({
        title: 'Review & recall',
        text: `Review + active recall (${reviewHours}h). Summarize in your own words.`
      });
      tasks.push({
        title: 'Practice set',
        text: `Target practice (${practiceHours}h). Correct mistakes immediately.`
      });
    }else{
      tasks.push({
        title: 'Practice set',
        text: `Work on problems/tasks for ${subj} (${practiceHours}h).`
      });
      tasks.push({
        title: 'Micro-review',
        text: `Close gaps with quick review (${reviewHours}h).`
      });
    }

    if(notes && notes.trim().length){
      tasks.push({
        title: 'Note focus',
        text: `Apply your notes: “${notes.trim().slice(0,120)}${notes.trim().length>120?'…':''}”.`
      });
    }

    // Light adjustment based on difficulty
    const scale = difficultyFactor;
    const focusText = `${Math.max(0.5, Math.round(focusHours*scale*2)/2)}h`;
    const practiceText = `${Math.max(0.5, Math.round(practiceHours*scale*2)/2)}h`;
    const reviewText = `${Math.max(0.25, Math.round(reviewHours*scale*2)/2)}h`;

    // Update times inside strings
    const normalized = tasks.map(t => {
      const text = t.text
        .replace(new RegExp(`\\(${focusHours}h\\)`,'g'), `(${focusText})`)
        .replace(new RegExp(`\\(${practiceHours}h\\)`,'g'), `(${practiceText})`)
        .replace(new RegExp(`\\(${reviewHours}h\\)`,'g'), `(${reviewText})`);
      return {...t, text};
    });

    scheduled.push({
      date: d,
      subject: subj,
      tasks: normalized
    });
  }

  return { scheduled };
}

function setStatus(msg){
  statusEl.textContent = msg;
}

function clearResults(){
  timelineEl.innerHTML = '';
  summaryEl.innerHTML = '';
  planMetaEl.textContent = '—';
}

function renderPlan(plan, meta){
  clearResults();
  planMetaEl.textContent = meta;

  if(!plan.scheduled.length){
    timelineEl.innerHTML = '<li>No days selected for the given date range. Adjust start/end or days per week.</li>';
    return;
  }

  for(const day of plan.scheduled){
    const li = document.createElement('li');
    li.innerHTML = `
      <div class="dayTop">
        <div class="dayDate">${formatDate(day.date)}</div>
        <div class="badge">${day.subject}</div>
      </div>
      <div class="tasks">
        <ul>
          ${day.tasks.map(t => `<li><b>${t.title}:</b> ${t.text}</li>`).join('')}
        </ul>
      </div>
    `;
    timelineEl.appendChild(li);
  }

  // Summary tab
  const subjects = Array.from(new Set(plan.scheduled.map(d => d.subject)));
  const totalSessions = plan.scheduled.length;
  const totalHoursApprox = totalSessions * Number($('#hoursPerDay').value);

  const bySubject = subjects.map(s => {
    const count = plan.scheduled.filter(d => d.subject === s).length;
    return { s, count };
  }).sort((a,b)=>b.count-a.count);

  summaryEl.innerHTML = `
    <h3>At a glance</h3>
    <div class="row"><div class="k">Sessions</div><div><b>${totalSessions}</b></div></div>
    <div class="row"><div class="k">Subjects</div><div><b>${subjects.length}</b></div></div>
    <div class="row"><div class="k">Estimated hours</div><div><b>${Math.round(totalHoursApprox)}h</b></div></div>
    <div class="row"><div class="k">Top focus</div><div><b>${bySubject[0]?.s ?? '—'}</b></div></div>
    <div class="row"><div class="k">Distribution</div><div style="text-align:right; color: rgba(255,255,255,.85)"><b>${bySubject.map(x=>`${x.s} (${x.count})`).join(', ')}</b></div></div>
  `;
}

function defaultDates(){
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()+1);
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate()+20);
  startDateEl.value = toISODate(start);
  endDateEl.value = toISODate(end);
}

function exportTxt(){
  const meta = planMetaEl.textContent;
  const items = $$('#timeline > li').map(li => li.innerText.trim());
  const txt = [
    'AI Study Planner (Demo)',
    meta && meta !== '—' ? `Meta: ${meta}` : '',
    '',
    ...items
  ].filter(Boolean).join('\n\n');

  const blob = new Blob([txt], {type:'text/plain;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'study-plan.txt';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// Tabs
$$('.tab').forEach(btn => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab;
    $$('.tab').forEach(x => {
      x.classList.toggle('isActive', x === btn);
      x.setAttribute('aria-selected', x === btn ? 'true' : 'false');
    });
    $$('.tabPanel').forEach(p => p.classList.remove('isActive'));
    $('#tab-' + tab).classList.add('isActive');
  });
});

$('#btnTry').addEventListener('click', () => {
  $('#goal').value = 'exam';
  $('#subjects').value = 'Math, Biology, Chemistry';
  $('#hoursPerDay').value = 2.5;
  $('#daysPerWeek').value = 5;
  $('#difficulty').value = 'medium';
  $('#notes').value = 'Prioritize weak topics and include practice problems.';
  defaultDates();
  setStatus('Demo inputs filled. Click “Generate plan”.');
});

$('#btnReset').addEventListener('click', () => {
  form.reset();
  defaultDates();
  clearResults();
  setStatus('');
});

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const goal = $('#goal').value;
  const subjects = parseSubjects($('#subjects').value);
  const startDate = $('#startDate').value;
  const endDate = $('#endDate').value;
  const hoursPerDay = Number($('#hoursPerDay').value);
  const daysPerWeek = Number($('#daysPerWeek').value);
  const difficulty = $('#difficulty').value;
  const notes = $('#notes').value;

  if(subjects.length === 0){
    setStatus('Please enter at least one subject.');
    return;
  }

  const start = new Date(startDate);
  const end = new Date(endDate);
  if(end < start){
    setStatus('End date must be after start date.');
    return;
  }

  setStatus('Generating plan…');

  // Small delay for UX
  setTimeout(() => {
    const plan = generatePlan({goal, subjects, startDate, endDate, hoursPerDay, daysPerWeek, difficulty, notes});
    const meta = `${goal.replace(/(^\w)/, c => c.toUpperCase())} • ${subjects.join(', ')} • ${formatDate(new Date(startDate))} → ${formatDate(new Date(endDate))}`;
    renderPlan(plan, meta);
    setStatus('Done. Your plan is ready.');
  }, 350);
});

$('#btnExport').addEventListener('click', exportTxt);

// Initialize
defaultDates();

