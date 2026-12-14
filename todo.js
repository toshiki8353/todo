// 画面に依存しないロジック。ブラウザでは TodoLogic、Node のテストでは require で使う。
// 日付は時刻とタイムゾーンのずれを避けるため、ローカル日付の 'YYYY-MM-DD' 文字列で持つ。
const TodoLogic = (() => {
  const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

  const pad = (n) => String(n).padStart(2, '0');

  function toDateKey(date) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function fromDateKey(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function isDateKey(value) {
    return typeof value === 'string'
      && /^\d{4}-\d{2}-\d{2}$/.test(value)
      && toDateKey(fromDateKey(value)) === value;
  }

  function addDays(key, days) {
    const date = fromDateKey(key);
    date.setDate(date.getDate() + days);
    return toDateKey(date);
  }

  function diffDays(from, to) {
    // 夏時間のある地域でも 1 日が 23/25 時間になる分を丸めで吸収する
    return Math.round((fromDateKey(to) - fromDateKey(from)) / 86400000);
  }

  function createTodo(title, due, now = new Date()) {
    return {
      id: now.getTime().toString(36) + Math.random().toString(36).slice(2, 8),
      title: title.trim(),
      due: due || null,
      createdAt: now.toISOString(),
      doneAt: null,
    };
  }

  function update(todos, id, changes) {
    return todos.map((todo) => (todo.id === id ? { ...todo, ...changes } : todo));
  }

  // 「元に戻す」用。残っていれば操作前の内容に戻し、消えていれば追加し直す。
  function restore(todos, originals) {
    const ids = new Set(originals.map((todo) => todo.id));
    return [...todos.filter((todo) => !ids.has(todo.id)), ...originals];
  }

  const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

  function group(todos, today) {
    const groups = { overdue: [], today: [], upcoming: [], someday: [], done: [] };
    for (const todo of todos) {
      if (todo.doneAt) groups.done.push(todo);
      else if (!todo.due) groups.someday.push(todo);
      else if (todo.due < today) groups.overdue.push(todo);
      else if (todo.due === today) groups.today.push(todo);
      else groups.upcoming.push(todo);
    }
    const byDue = (a, b) => compare(a.due || '', b.due || '') || compare(a.createdAt, b.createdAt);
    for (const name of ['overdue', 'today', 'upcoming', 'someday']) groups[name].sort(byDue);
    groups.done.sort((a, b) => compare(b.doneAt, a.doneAt));
    return groups;
  }

  // 例: { date: '12/15', weekday: '火', relative: '明日' }。年が違うときだけ年を付ける。
  function describeDue(due, today) {
    const date = fromDateKey(due);
    const days = diffDays(today, due);
    const monthDay = `${date.getMonth() + 1}/${date.getDate()}`;
    let relative = '';
    if (days === 0) relative = '今日';
    else if (days === 1) relative = '明日';
    else if (days < 0) relative = `${-days}日前`;
    return {
      date: due.slice(0, 4) === today.slice(0, 4) ? monthDay : `${date.getFullYear()}/${monthDay}`,
      weekday: WEEKDAYS[date.getDay()],
      relative,
    };
  }

  const isTimestamp = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value));

  function isTodo(value) {
    return value !== null && typeof value === 'object'
      && typeof value.id === 'string' && value.id !== ''
      && typeof value.title === 'string'
      && (value.due === null || isDateKey(value.due))
      && isTimestamp(value.createdAt)
      && (value.doneAt === null || isTimestamp(value.doneAt));
  }

  // 読めた分だけ返し、壊れた部分があれば damaged で知らせる。
  function parse(raw) {
    if (raw === null) return { todos: [], damaged: false };
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      return { todos: [], damaged: true };
    }
    if (!Array.isArray(data)) return { todos: [], damaged: true };
    const todos = data.filter(isTodo);
    return { todos, damaged: todos.length !== data.length };
  }

  return {
    WEEKDAYS, toDateKey, fromDateKey, addDays, createTodo, update, restore, group, describeDue, parse,
  };
})();

if (typeof module !== 'undefined') module.exports = TodoLogic;
