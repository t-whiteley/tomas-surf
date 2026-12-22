// The clickable Saddle demo. Everything is scripted: no server, no model, invented company data.
(() => {
const I = {
  plus: '<path d="M12 5v14M5 12h14"/>', up: '<path d="M12 19V5M6 11l6-6 6 6"/>', next: '<path d="m9 6 6 6-6 6"/>', ok: '<path d="m6 12.5 4 4 8-9"/>',
  skills: '<rect x="4" y="4" width="16" height="16" rx="4.5"/><path d="m10.5 9 4 3-4 3z"/>',
  brain: '<path d="m12 3.5 8.5 4.5-8.5 4.5L3.5 8z"/><path d="m3.5 12 8.5 4.5 8.5-4.5M3.5 16l8.5 4.5 8.5-4.5"/>',
  autos: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  apps: '<path d="M9 3v5M15 3v5M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0zM12 17v4"/>',
  folder: '<path d="M3.5 7a2 2 0 0 1 2-2H9l2 2h7.5a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
  doc: '<path d="M6 3.5h8l4 4v13H6z"/><path d="M9.5 12h5M9.5 16h5"/>', chart: '<path d="M5 20v-7M12 20V5M19 20v-10"/>',
};
const icon = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
const NAV = { home: ['plus', 'New task', 'New'], brain: ['brain', 'Company brain', 'Brain'], skills: ['skills', 'Skills', 'Skills'], autos: ['autos', 'Automations', 'Automations'], apps: ['apps', 'Connected apps', 'Apps'] };

const brain = {
  Clients: [['Finch Studio wants one invoice per project', 'Tom, 11 Dec'], ['Oakline pays 30 days after the invoice', 'Email, 4 Dec'], ['Daniel is the contact at Harbour Cafe', 'Maya, 2 Dec']],
  'How we write': [['Short emails, no jargon', 'Maya, 9 Dec'], ['Dates written as 12 January', 'Priya, 3 Dec']],
  Prices: [['Website, 5 pages: £4,200', 'Price list.xlsx'], ['Online shop: £1,900', 'Price list.xlsx'], ['Photo day: £700', 'Price list.xlsx']],
  People: [['Maya runs finance', 'Maya, 1 Dec'], ['Tom signs off every proposal', 'Tom, 1 Dec']],
};
const skills = [
  ['Chase late invoices', '4 people use it', ['Match invoices with payments', 'Check each client’s terms', 'Write one short reminder per client']],
  ['Write a proposal', '7 people use it', ['Read the call notes', 'List what the client needs', 'Add prices from the price list']],
  ['Weekly numbers', '3 people use it', ['Open the sales sheet', 'Compare with the week before', 'Say what changed in one line']],
];
const autos = [['Sort new enquiries', 'Every day at 08:00', true], ['File signed contracts', 'When one arrives in Gmail', true]];
const apps = [['gmail', 'Gmail', 'Reads email, saves drafts', true], ['drive', 'Google Drive', 'Reads and saves files', true], ['slack', 'Slack', 'Posts when you say so', true], ['xero', 'Xero', 'Reads invoices and payments', true], ['notion', 'Notion', 'Reads your pages', false], ['hubspot', 'HubSpot', 'Reads deals and contacts', false]];

const TASKS = [
  { icon: 'folder', name: 'Late invoices', ask: 'Who hasn’t paid us this month?',
    steps: [['folder', 'Opened 14 invoices'], ['apps', 'Matched them with payments in Xero'], ['brain', 'Checked each client’s terms']],
    answer: '3 of 14 invoices are late, £4,500 in total.',
    card: [['Oakline', '£2,400', 3], ['Harbour Cafe', '£1,240', 12], ['Finch Studio', '£860', 8]].map(r => `<div><span>${r[0]}</span><b>${r[1]}</b><span class="late">${r[2]} days late</span></div>`).join(''),
    act: 'Write the reminders', done: '3 drafts are in your Gmail. You send them.',
    fix: 'Harbour Cafe always pays on the 30th, don’t chase them before', fixed: 'I deleted the Harbour Cafe draft. 2 are left.',
    fact: 'Harbour Cafe pays on the 30th', to: 'brain', save: t => brain.Clients.unshift([t, 'You, just now', true]) },
  { icon: 'doc', name: 'Finch Studio proposal', ask: 'Turn my call notes into a proposal for Finch Studio',
    steps: [['doc', 'Read your call notes, 6 pages'], ['skills', 'Used the skill Write a proposal'], ['brain', 'Took prices from Company brain']],
    answer: 'Here’s the proposal, 3 pages.',
    card: [['Website, 5 pages', '£4,200'], ['Online shop', '£1,900'], ['Photo day', '£700'], ['Total', '£6,800']].map(r => `<div><span>${r[0]}</span><b>${r[1]}</b></div>`).join(''),
    act: 'Save it in Drive', done: 'Saved in Drive, in the Proposals folder.',
    fix: 'Always put the price on the first page', fixed: 'The price is on page 1 now.',
    fact: 'Put the price on the first page', to: 'skills', save: t => { skills[1][2].push(t); skills[1][3] = true; } },
  { icon: 'chart', name: 'Weekly numbers', ask: 'Make the sales numbers for Monday’s meeting',
    steps: [['chart', 'Opened Sales.xlsx, 212 rows'], ['skills', 'Used the skill Weekly numbers']],
    answer: 'You sold £18,400 last week, 12% more than the week before.',
    card: `<div class="bars">${[['24 Nov', 14.2], ['1 Dec', 15.1], ['8 Dec', 16.4], ['15 Dec', 18.4]].map(([d, v]) => `<span>£${v}k<u style="height:${v * 5}px"></u>${d}</span>`).join('')}</div>`,
    act: 'Post it in Slack', done: 'Posted in #team.',
    fix: 'Do this every Monday at 8', fixed: 'Done. The next one is on Monday.',
    fact: 'Weekly numbers, every Monday at 08:00', to: 'autos', save: () => autos.unshift(['Weekly numbers', 'Every Monday at 08:00', true, true]) },
];

const root = document.querySelector('.app'), side = root.querySelector('.side'), main = root.querySelector('.main');
const calm = matchMedia('(prefers-reduced-motion:reduce)'), wait = ms => new Promise(r => setTimeout(r, calm.matches ? 0 : ms));
const fresh = new Set(), sessions = new Map();
let at = 'home', page = 'Clients';

const count = { brain: () => Object.values(brain).flat().length, skills: () => skills.length, autos: () => autos.length, apps: () => apps.filter(a => a[3]).length };
const say = (text, attr = '') => `<button class="say" ${attr}><span>${text}</span><b>${icon('up')}</b></button>`;
const head = (id, body) => `<div class="view"><div class="wrap"><h2>${NAV[id][1]}</h2>${body}</div></div>`;
const toggle = (list, i, on, name) => `<input type="checkbox" data-list="${list}" data-i="${i}" aria-label="${name}" ${on ? 'checked' : ''}>`;

const VIEWS = {
  home: () => `<div class="view"><div class="wrap home"><h2>What do you need done?</h2>${say(TASKS[0].ask, 'data-task="0"')}<div>${TASKS.slice(1).map((t, i) => `<button class="pick" data-task="${i + 1}">${icon(t.icon)}<span>${t.ask}</span>${icon('next')}</button>`).join('')}</div></div></div>`,
  brain: () => head('brain', `<div class="tabs">${Object.keys(brain).map(k => `<button data-page="${k}" aria-pressed="${k === page}">${k}</button>`).join('')}</div><div class="rows">${brain[page].map(f => `<div class="fact ${f[2] ? 'fresh' : ''}"><span>${f[0]}</span><span class="mut">${f[1]}</span></div>`).join('')}</div>`),
  skills: () => head('skills', `<div class="rows">${skills.map(s => `<details class="row" ${s[3] ? 'open' : ''}><summary>${icon('skills')}<div><h3>${s[0]}</h3><p>${s[1]}</p></div>${icon('next')}</summary><ol>${s[2].map((x, i) => `<li><span class="${s[3] && i === s[2].length - 1 ? 'fresh' : ''}">${x}</span></li>`).join('')}</ol></details>`).join('')}</div>`),
  autos: () => head('autos', `<div class="rows">${autos.map((a, i) => `<div class="row ${a[3] ? 'fresh' : ''}"><label>${icon('autos')}<div><h3>${a[0]}</h3><p>${a[1]}</p></div>${toggle('autos', i, a[2], a[0])}</label></div>`).join('')}</div>`),
  apps: () => head('apps', `<div class="rows">${apps.map((a, i) => `<div class="row"><label><img src="logos/${a[0]}.svg" alt=""><div><h3>${a[1]}</h3><p>${a[2]}</p></div>${toggle('apps', i, a[3], a[1])}</label></div>`).join('')}</div>`),
};

function drawSide() {
  side.innerHTML = `<div class="org"><img src="icon.svg" alt="">Alder &amp; Co</div>` +
    Object.entries(NAV).map(([id, n]) => `<button class="nav ${fresh.has(id) ? 'new' : ''}" data-go="${id}" ${at === id ? 'aria-current="page"' : ''}>${icon(n[0])}<span>${innerNav(n)}</span>${count[id] ? `<i>${fresh.has(id) ? 'New' : count[id]()}</i>` : ''}</button>`).join('') +
    (sessions.size ? `<div class="lab">Tasks</div>` + [...sessions.keys()].map(i => `<button class="nav sess" data-task="${i}" ${at === i ? 'aria-current="page"' : ''}>${icon(TASKS[i].icon)}<span>${TASKS[i].name}</span></button>`).join('') : '');
}
const innerNav = n => root.clientWidth > 720 ? n[1] : n[2];

function go(to) {
  const inside = side.contains(document.activeElement) && document.activeElement.dataset;
  at = to; fresh.delete(to);
  if (sessions.has(to)) main.replaceChildren(...sessions.get(to).nodes); else main.innerHTML = VIEWS[to]();
  drawSide();
  if (inside) side.querySelector('[aria-current]')?.focus({ preventScroll: true });
}

function start(i) {
  if (sessions.has(i)) return go(i);
  const box = document.createElement('div');
  box.innerHTML = `<div class="view"><div class="wrap thread" aria-live="polite"></div></div><div class="dock"><div class="wrap">${say('', 'data-say')}</div></div>`;
  const s = { t: TASKS[i], stage: 0, nodes: [...box.children], view: box.children[0], thread: box.querySelector('.thread'), btn: box.querySelector('.say') };
  s.btn.onclick = () => s.stage > 2 ? go('home') : turn(s);
  sessions.set(i, s); go(i); turn(s);
}
function add(s, html, cls = '', tag = 'p') {
  const el = document.createElement(tag); el.className = cls; el.innerHTML = html; s.thread.append(el);
  s.view.scrollTo({ top: s.view.scrollHeight, behavior: calm.matches ? 'auto' : 'smooth' });
  return el;
}
// one turn: what you say, what Saddle does, then the next thing to say sits in the box
async function turn(s) {
  const t = s.t, text = s.btn.firstElementChild, next = [t.act, t.fix, 'Start a new task'][s.stage];
  add(s, [t.ask, t.act, t.fix][s.stage], 'me'); text.textContent = 'Working'; s.btn.disabled = true;
  const steps = s.stage ? [] : t.steps;
  for (const [ic, label] of steps) { const el = add(s, `${icon(ic)}<span>${label}</span>`, 'step run', 'div'); await wait(850); el.classList.remove('run'); }
  await wait(steps.length ? 200 : 700);
  add(s, [t.answer, t.done, t.fixed][s.stage]);
  if (s.stage === 0) add(s, t.card, 'card', 'div');
  if (s.stage === 2) {
    await wait(500); t.save(t.fact); fresh.add(t.to);
    if (t.to === 'brain') page = 'Clients';
    add(s, `${icon('ok')}<div>${t.fact}</div><button data-go="${t.to}">Saved in ${NAV[t.to][1]}</button>`, 'learn', 'div'); 
    if (at === t.to) go(at); else drawSide();
  }
  s.stage++; text.textContent = next; s.btn.disabled = false;
}

root.addEventListener('click', e => {
  const b = e.target.closest('[data-go],[data-task],[data-page]'); if (!b) return;
  if (b.dataset.go) go(b.dataset.go);
  else if (b.dataset.task) start(+b.dataset.task);
  else { page = b.dataset.page; go('brain'); main.querySelector('[aria-pressed=true]').focus({ preventScroll: true }); }
});
root.addEventListener('change', e => {
  const { list, i } = e.target.dataset; (list === 'apps' ? apps : autos)[i][list === 'apps' ? 3 : 2] = e.target.checked; drawSide();
});
let narrow; new ResizeObserver(() => { const n = root.clientWidth <= 720; if (n !== narrow) { narrow = n; drawSide(); } }).observe(root);
go('home');
})();
