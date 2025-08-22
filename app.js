// --- Helpers ---
const $ = sel => document.querySelector(sel);
const $$ = sel => Array.from(document.querySelectorAll(sel));
const uid = () => Math.random().toString(36).slice(2, 9);
const todayStr = () => new Date().toLocaleDateString();
const formatDate = v => (v ? new Date(v + 'T00:00').toLocaleDateString() : '');
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const load = (k, fallback) => {
  try { return JSON.parse(localStorage.getItem(k)) ?? fallback; }
  catch { return fallback; }
};
const toast = (msg) => {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 1600);
};

// --- State ---
let tasks = load('tasks', []);
let selectedIds = new Set();
let viewFilter = 'all';
let searchTerm = '';
let filterTag = '';
let filterPriority = '';

const state = () => ({ tasks, viewFilter, searchTerm, filterTag, filterPriority });

// --- Elements ---
const titleEl = $('#title');
const dueEl = $('#due');
const priorityEl = $('#priority');
const tagsEl = $('#tags');
const addBtn = $('#add');
const listEl = $('#list');
const countEl = $('#count');
const todayEl = $('#today');
const themeBtn = $('#themeBtn');
const searchEl = $('#search');
const tagFilterEl = $('#tagFilter');
const priorityFilterEl = $('#priorityFilter');
const clearCompletedBtn = $('#clearCompleted');
const bulkCompleteBtn = $('#bulkComplete');
const bulkDeleteBtn = $('#bulkDelete');

// --- Theme ---
const THEME_KEY = 'theme';
const applyTheme = (mode) => document.documentElement.setAttribute('data-theme', mode);
const initTheme = () => {
  const saved = load(THEME_KEY, null);
  const prefersLight = window.matchMedia('(prefers-color-scheme: light)').matches;
  const mode = saved ?? (prefersLight ? 'light' : 'dark');
  applyTheme(mode);
};
const toggleTheme = () => {
  const curr = document.documentElement.getAttribute('data-theme');
  const next = curr === 'light' ? 'dark' : 'light';
  applyTheme(next); save(THEME_KEY, next);
  toast(`Theme: ${next}`);
};

// --- Render ---
function render() {
  // Filters
  const q = searchTerm.trim().toLowerCase();
  const filtered = tasks.filter(t => {
    if (viewFilter === 'active' && t.completed) return false;
    if (viewFilter === 'completed' && !t.completed) return false;
    if (filterPriority && t.priority !== filterPriority) return false;
    if (filterTag && !t.tags.includes(filterTag)) return false;
    if (q) {
      const hay = [t.title, t.tags.join(','), t.notes ?? ''].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  // Clear
  listEl.innerHTML = '';

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = 'No tasks match your filters.';
    listEl.appendChild(empty);
  } else {
    filtered.forEach(t => listEl.appendChild(renderTask(t)));
  }

  countEl.textContent = `${filtered.length} item${filtered.length !== 1 ? 's' : ''}`;
  todayEl.textContent = todayStr();

  // Update tag dropdown
  const allTags = Array.from(new Set(tasks.flatMap(t => t.tags))).sort();
  tagFilterEl.innerHTML = '<option value="">All tags</option>' + allTags.map(tag =>
    `<option value="${tag}" ${filterTag === tag ? 'selected' : ''}>${tag}</option>`).join('');
  // Priority dropdown is static

  save('tasks', tasks);
}

// Task DOM
function renderTask(task) {
  const tpl = $('#task-tpl');
  const node = tpl.content.firstElementChild.cloneNode(true);
  node.dataset.id = task.id;
  if (task.completed) node.classList.add('completed');

  // checkbox
  const check = node.querySelector('.check');
  check.innerHTML = task.completed ? '✓' : '';
  check.classList.toggle('done', task.completed);
  check.addEventListener('click', () => toggleComplete(task.id));

  // title and meta
  const titleSpan = node.querySelector('.title .text');
  titleSpan.textContent = task.title;

  const meta = node.querySelector('.meta');
  meta.innerHTML = '';
  if (task.due) {
    const due = document.createElement('span');
    const overdue = !task.completed && new Date(task.due) < new Date(new Date().toDateString());
    due.textContent = `Due ${formatDate(task.due)}`;
    due.style.color = overdue ? 'var(--danger)' : 'var(--muted)';
    meta.appendChild(due);
  }
  if (task.priority) {
    const pr = document.createElement('span');
    pr.textContent = task.priority;
    pr.className = `priority p-${task.priority}`;
    meta.appendChild(pr);
  }
  task.tags.forEach(tag => {
    const el = document.createElement('span');
    el.className = 'tag';
    el.textContent = tag;
    meta.appendChild(el);
  });

  // Actions
  node.querySelector('.edit').addEventListener('click', () => startEdit(node, task));
  node.querySelector('.del').addEventListener('click', () => removeTask(task.id));

  // Subtasks
  const subsWrap = node.querySelector('.subs');
  task.subtasks.forEach(st => subsWrap.appendChild(renderSubtask(task.id, st)));
  const subInput = node.querySelector('.sub-input');
  const subAdd = node.querySelector('.sub-add');
  subAdd.addEventListener('click', () => {
    const val = subInput.value.trim();
    if (!val) return;
    const sub = { id: uid(), title: val, completed: false };
    task.subtasks.push(sub);
    subInput.value = '';
    render();
  });

  // Drag and drop
  node.addEventListener('dragstart', (e) => {
    node.classList.add('dragging');
    e.dataTransfer.setData('text/plain', task.id);
    e.dataTransfer.effectAllowed = 'move';
  });
  node.addEventListener('dragend', () => node.classList.remove('dragging'));
  node.addEventListener('dragover', (e) => {
    e.preventDefault();
    const draggingId = e.dataTransfer.getData('text/plain');
    if (!draggingId || draggingId === task.id) return;
    const draggingIndex = tasks.findIndex(t => t.id === draggingId);
    const targetIndex = tasks.findIndex(t => t.id === task.id);
    const rect = node.getBoundingClientRect();
    const before = (e.clientY - rect.top) < rect.height / 2;
    if (before && draggingIndex > targetIndex) swapTasks(draggingIndex, targetIndex);
    if (!before && draggingIndex < targetIndex) swapTasks(draggingIndex, targetIndex);
  });

  // Keyboard: E to edit, Space to toggle
  node.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'e') { startEdit(node, task); e.preventDefault(); }
    if (e.key === ' ') { toggleComplete(task.id); e.preventDefault(); }
    if (e.key === 'Delete') { removeTask(task.id); e.preventDefault(); }
  });

  return node;
}

function renderSubtask(taskId, sub) {
  const stpl = $('#sub-tpl');
  const sNode = stpl.content.firstElementChild.cloneNode(true);
  const check = sNode.querySelector('.check.sub');
  const input = sNode.querySelector('.inline-edit');
  const del = sNode.querySelector('.del-sub');

  check.classList.toggle('done', sub.completed);
  check.textContent = sub.completed ? '✓' : '';
  input.value = sub.title;

  check.addEventListener('click', () => {
    const t = tasks.find(t => t.id === taskId);
    const s = t.subtasks.find(x => x.id === sub.id);
    s.completed = !s.completed; render();
  });
  input.addEventListener('change', () => {
    const t = tasks.find(t => t.id === taskId);
    const s = t.subtasks.find(x => x.id === sub.id);
    s.title = input.value.trim(); render();
  });
  del.addEventListener('click', () => {
    const t = tasks.find(t => t.id === taskId);
    t.subtasks = t.subtasks.filter(x => x.id !== sub.id);
    render();
  });

  return sNode;
}

function startEdit(node, task) {
  const titleEl = node.querySelector('.title .text');
  const input = document.createElement('input');
  input.className = 'inline-edit';
  input.value = task.title;
  titleEl.replaceWith(input);
  input.focus();
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') input.blur();
    if (e.key === 'Escape') { render(); }
  });
  input.addEventListener('blur', () => {
    const val = input.value.trim();
    if (val) task.title = val; else toast('Title cannot be empty');
    render();
  });
}

function swapTasks(i, j) {
  const [a, b] = [tasks[i], tasks[j]];
  tasks[i] = b; tasks[j] = a;
  render();
}

// --- Mutations ---
function addTask() {
  const title = titleEl.value.trim();
  if (!title) { toast('Please enter a title'); return; }
  const task = {
    id: uid(),
    title,
    completed: false,
    createdAt: Date.now(),
    due: dueEl.value || '',
    priority: priorityEl.value || '',
    tags: tagsEl.value ? tagsEl.value.split(',').map(s => s.trim()).filter(Boolean) : [],
    subtasks: []
  };
  tasks.unshift(task);
  titleEl.value = '';
  // keep due/priority/tags for quick adding; clear title
  render();
  toast('Task added');
}

function toggleComplete(id) {
  const t = tasks.find(x => x.id === id);
  if (!t) return;
  t.completed = !t.completed;
  render();
}

function removeTask(id) {
  tasks = tasks.filter(t => t.id !== id);
  selectedIds.delete(id);
  render();
  toast('Task deleted');
}

function clearCompleted() {
  const n = tasks.length;
  tasks = tasks.filter(t => !t.completed);
  selectedIds.clear();
  render();
  toast(`Cleared ${n - tasks.length} completed`);
}

function bulkComplete() {
  let count = 0;
  tasks.forEach(t => {
    if (selectedIds.has(t.id) && !t.completed) { t.completed = true; count++; }
  });
  render();
  toast(`Completed ${count} tasks`);
}

function bulkDelete() {
  const before = tasks.length;
  tasks = tasks.filter(t => !selectedIds.has(t.id));
  selectedIds.clear();
  render();
  toast(`Deleted ${before - tasks.length} tasks`);
}

// --- Selection (click to select with meta key, or checkbox in a future enhancement) ---
listEl.addEventListener('click', (e) => {
  const item = e.target.closest('.task');
  if (!item || !listEl.contains(item)) return;
  if (e.metaKey || e.ctrlKey) {
    const id = item.dataset.id;
    if (selectedIds.has(id)) selectedIds.delete(id); else selectedIds.add(id);
    item.classList.toggle('selected');
  }
});

// --- Events ---
addBtn.addEventListener('click', addTask);
titleEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') addTask(); });
document.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'n') { titleEl.focus(); e.preventDefault(); }
  if (k === 't') { toggleTheme(); e.preventDefault(); }
  if (e.key === '/') { searchEl.focus(); e.preventDefault(); }
});
themeBtn.addEventListener('click', toggleTheme);
$('#bulkComplete').addEventListener('click', bulkComplete);
$('#bulkDelete').addEventListener('click', bulkDelete);
clearCompletedBtn.addEventListener('click', clearCompleted);

// Filters
$('.pill-switch').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-filter]');
  if (!btn) return;
  $$('.pill-switch button').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  viewFilter = btn.dataset.filter;
  render();
});
searchEl.addEventListener('input', () => { searchTerm = searchEl.value; render(); });
tagFilterEl.addEventListener('change', () => { filterTag = tagFilterEl.value; render(); });
priorityFilterEl.addEventListener('change', () => { filterPriority = priorityFilterEl.value; render(); });

// Init
initTheme();
render();
