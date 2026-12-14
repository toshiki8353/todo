const STORAGE_KEY = 'todo-app:v1';
const BACKUP_KEY = 'todo-app:v1:broken';
const UNDO_MS = 8000;
const SECTIONS = [
  ['overdue', '期限切れ'],
  ['today', '今日'],
  ['upcoming', '明日以降'],
  ['someday', '期限なし'],
];

const $ = (selector, root = document) => root.querySelector(selector);
const addForm = $('#add-form');
const newTitle = $('#new-title');
const newDate = $('#new-date');
const lists = $('#lists');
const done = $('#done');
const toast = $('#toast');

let unsaved = null; // localStorage に書けないときだけ、ここに最新の一覧を持つ
let editing = null; // 編集中の { id, title, due }。再描画しても入力が消えないように持つ
let renderedDay = '';
let toastTimer = 0;

// ---- 保存 ----

function showNotice(message) {
  $('#notice').textContent = message;
  $('#notice').hidden = false;
}

function load() {
  if (unsaved) return unsaved;
  let raw = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return [];
  }
  const { todos, damaged } = TodoLogic.parse(raw);
  if (damaged) {
    // 次の保存で上書きされる前に、読めなかったデータを残しておく
    try {
      localStorage.setItem(BACKUP_KEY, raw);
      showNotice(`保存データの一部を読めませんでした。元のデータは localStorage の「${BACKUP_KEY}」に残しています。`);
    } catch {
      showNotice('保存データの一部を読めませんでした。');
    }
  }
  return todos;
}

// 別のタブでの変更を消さないよう、毎回読み直してから書き込む
function commit(change) {
  const todos = change(load());
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(todos));
    unsaved = null;
  } catch {
    unsaved = todos;
    showNotice('ブラウザに保存できません。このページを閉じると変更が消えます。');
  }
  render();
}

// ---- 描画 ----

const todayKey = () => TodoLogic.toDateKey(new Date());

function span(className, text) {
  const node = document.createElement('span');
  node.className = className;
  node.textContent = text;
  return node;
}

function weekdayClass(weekday) {
  return { 日: 'sunday', 土: 'saturday' }[weekday] || '';
}

function renderHeader(groups, today) {
  const date = TodoLogic.fromDateKey(today);
  const weekday = TodoLogic.WEEKDAYS[date.getDay()];
  const heading = $('#today-date');
  heading.dateTime = today;
  heading.replaceChildren(
    span('number', date.getMonth() + 1), span('unit', '月'),
    span('number', date.getDate()), span('unit', '日'),
    span(`weekday ${weekdayClass(weekday)}`, `${weekday}曜日`),
  );

  const { overdue, today: dueToday, upcoming, someday } = groups;
  const remaining = overdue.length + dueToday.length + upcoming.length + someday.length;
  $('#summary').textContent = [
    overdue.length && `期限切れ ${overdue.length}件`,
    dueToday.length && `今日 ${dueToday.length}件`,
    `残り ${remaining}件`,
  ].filter(Boolean).join('、');
  return remaining;
}

function renderRow(todo, today) {
  const row = $('#row-template').content.firstElementChild.cloneNode(true);
  const checkbox = $('input', row);
  checkbox.checked = Boolean(todo.doneAt);
  checkbox.dataset.focus = `check:${todo.id}`;
  checkbox.addEventListener('change', () => toggle(todo));
  $('.title', row).textContent = todo.title;

  const due = $('.due', row);
  if (todo.due && (todo.due !== today || todo.doneAt)) {
    const { date, weekday, relative } = TodoLogic.describeDue(todo.due, today);
    if (relative && !todo.doneAt) due.append(span('relative', relative), ' ');
    due.append(date, '(', span(weekdayClass(weekday), weekday), ')');
  } else {
    due.remove();
  }

  const edit = $('.edit', row);
  edit.setAttribute('aria-label', `「${todo.title}」を編集`);
  edit.title = '編集';
  edit.dataset.focus = `edit:${todo.id}`;
  edit.addEventListener('click', () => startEdit(todo));

  const remove = $('.delete', row);
  remove.setAttribute('aria-label', `「${todo.title}」を削除`);
  remove.title = '削除';
  remove.dataset.focus = `delete:${todo.id}`;
  remove.addEventListener('click', () => removeTodos([todo], `「${todo.title}」`));
  return row;
}

function renderEditRow() {
  const row = $('#edit-template').content.firstElementChild.cloneNode(true);
  const title = $('.edit-title', row);
  const due = $('.edit-due', row);
  title.value = editing.title;
  title.dataset.focus = 'draft-title';
  due.value = editing.due || '';
  due.dataset.focus = 'draft-due';
  title.addEventListener('input', () => { editing.title = title.value; });
  due.addEventListener('input', () => {
    // 年の入力途中（0202年など）の値は下書きに入れない
    if (due.validity.valid) editing.due = due.value || null;
  });

  const form = $('form', row);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (requireText(title)) finishEdit(true);
  });
  form.addEventListener('keydown', (event) => {
    // 日本語変換の取り消しの Esc では編集を終わらせない
    if (event.key === 'Escape' && !event.isComposing) finishEdit(false);
  });
  $('.cancel', row).addEventListener('click', () => finishEdit(false));
  return row;
}

function renderSection(name, label, todos, today) {
  const section = document.createElement('section');
  section.className = name;
  const heading = document.createElement('h2');
  heading.append(`${label} `, span('count', todos.length));
  const list = document.createElement('ul');
  list.append(...renderRows(todos, today));
  section.append(heading, list);
  return section;
}

function renderRows(todos, today) {
  return todos.map((todo) => (editing?.id === todo.id ? renderEditRow() : renderRow(todo, today)));
}

function render() {
  const focus = captureFocus();
  const today = todayKey();
  const todos = load();
  if (editing && !todos.some((todo) => todo.id === editing.id)) editing = null;
  const groups = TodoLogic.group(todos, today);
  renderedDay = today;

  const remaining = renderHeader(groups, today);
  lists.replaceChildren(...SECTIONS
    .filter(([name]) => groups[name].length > 0)
    .map(([name, label]) => renderSection(name, label, groups[name], today)));
  if (remaining === 0) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = groups.done.length > 0 ? 'すべて終わりました。' : '上の欄に入力すると、ここに並びます。';
    lists.append(empty);
  }

  done.hidden = groups.done.length === 0;
  $('.count', done).textContent = groups.done.length;
  $('ul', done).replaceChildren(...renderRows(groups.done, today));
  restoreFocus(focus);
}

// 描画し直すと要素が作り直されるので、キーボード操作の位置を引き継ぐ。
// 同じ項目がなくなっていたら、次の項目、前の項目の順に探す。
function captureFocus() {
  const key = document.activeElement?.dataset.focus;
  if (!key) return null;
  const kind = key.split(':')[0];
  const keys = [...document.querySelectorAll(`[data-focus^="${kind}"]`)].map((node) => node.dataset.focus);
  const index = keys.indexOf(key);
  return [key, ...keys.slice(index + 1), ...keys.slice(0, index).reverse()];
}

function restoreFocus(keys) {
  if (!keys) return;
  if (!keys.some((key) => focusOn(key, true))) lists.focus({ preventScroll: true });
}

function focusOn(key, preventScroll = false) {
  const node = $(`[data-focus="${CSS.escape(key)}"]`);
  node?.focus({ preventScroll });
  return node !== null && document.activeElement === node;
}

// ---- 操作 ----

// 空白だけの入力は required をすり抜けるので、空にしてからブラウザの警告を出す
function requireText(input) {
  if (input.value.trim()) return true;
  input.value = '';
  input.reportValidity();
  return false;
}

function toggle(todo) {
  const doneAt = todo.doneAt ? null : new Date().toISOString();
  commit((todos) => TodoLogic.update(todos, todo.id, { doneAt }));
  if (doneAt) showUndo(`「${todo.title}」`, 'を完了にしました', [todo]);
  else hideToast();
}

function removeTodos(targets, subject) {
  const ids = new Set(targets.map((todo) => todo.id));
  commit((todos) => todos.filter((todo) => !ids.has(todo.id)));
  showUndo(subject, 'を削除しました', targets);
}

function startEdit(todo) {
  // 別の項目を編集中なら、入力を捨てずに保存してから移る
  if (editing?.title.trim()) saveDraft();
  editing = { id: todo.id, title: todo.title, due: todo.due };
  render();
  focusOn('draft-title');
}

function saveDraft() {
  const { id, title, due } = editing;
  editing = null;
  hideToast(); // 古い「元に戻す」で今の編集が巻き戻らないようにする
  commit((todos) => TodoLogic.update(todos, id, { title: title.trim(), due }));
}

function finishEdit(save) {
  const { id } = editing;
  if (save) {
    saveDraft();
  } else {
    editing = null;
    render();
  }
  focusOn(`edit:${id}`);
}

// 長いタイトルは subject だけを省略し、何をしたかは必ず見えるようにする
function showUndo(subject, action, originals) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = '元に戻す';
  button.addEventListener('click', () => {
    hideToast();
    commit((todos) => TodoLogic.restore(todos, originals));
    focusOn(`check:${originals[0].id}`);
  });
  toast.replaceChildren(span('subject', subject), span('action', action), button);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, UNDO_MS);
}

function hideToast() {
  clearTimeout(toastTimer);
  toast.replaceChildren();
}

// ---- イベント ----

function syncDateInput() {
  const picking = addForm.elements.due.value === 'date';
  newDate.hidden = !picking;
  newDate.disabled = !picking; // 隠れている間は必須チェックの対象から外す
}

addForm.addEventListener('change', syncDateInput);

addForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!requireText(newTitle)) return;
  const today = todayKey();
  const due = {
    none: null,
    today,
    tomorrow: TodoLogic.addDays(today, 1),
    date: newDate.value,
  }[addForm.elements.due.value];
  const todo = TodoLogic.createTodo(newTitle.value, due);
  commit((todos) => [...todos, todo]);
  addForm.reset();
  syncDateInput();
  newTitle.focus();
});

$('#clear-done').addEventListener('click', () => {
  const targets = load().filter((todo) => todo.doneAt);
  removeTodos(targets, `完了した${targets.length}件`);
});

// 編集中に描画し直すと変換中の文字が消えるので、編集が終わったときの描画に任せる
window.addEventListener('storage', (event) => {
  if ((event.key === STORAGE_KEY || event.key === null) && !editing) render();
});

// 開いたまま日付が変わったら「今日」を更新する
function refreshDay() {
  if (!editing && renderedDay !== todayKey()) render();
}
setInterval(refreshDay, 60000);
document.addEventListener('visibilitychange', refreshDay);

render();
