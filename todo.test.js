// 実行: node --test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const T = require('./todo.js');

const TODAY = '2026-12-14'; // 月曜日
const make = (id, over = {}) => ({
  id, title: id, due: null, createdAt: '2026-12-01T00:00:00.000Z', doneAt: null, ...over,
});
const ids = (list) => list.map((todo) => todo.id);

test('日付キーは UTC ではなくローカル日付になる', () => {
  assert.equal(T.toDateKey(new Date(2026, 11, 14, 0, 5)), '2026-12-14');
  assert.equal(T.toDateKey(new Date(2026, 11, 14, 23, 55)), '2026-12-14');
});

test('addDays は月末・年末・うるう日をまたげる', () => {
  assert.equal(T.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(T.addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(T.addDays('2027-03-01', -1), '2027-02-28');
});

test('createTodo は前後の空白を除き、期限なしを null にする', () => {
  const todo = T.createTodo('  おむつを買う ', '');
  assert.equal(todo.title, 'おむつを買う');
  assert.equal(todo.due, null);
  assert.equal(todo.doneAt, null);
});

test('group は期限で振り分け、期限の近い順に並べる', () => {
  const groups = T.group([
    make('later', { due: '2026-12-20' }),
    make('tomorrow', { due: '2026-12-15' }),
    make('today', { due: TODAY }),
    make('late', { due: '2026-12-13' }),
    make('someday'),
    make('done-old', { due: '2026-12-13', doneAt: '2026-12-13T00:00:00.000Z' }),
    make('done-new', { doneAt: '2026-12-14T00:00:00.000Z' }),
  ], TODAY);
  assert.deepEqual(ids(groups.overdue), ['late']);
  assert.deepEqual(ids(groups.today), ['today']);
  assert.deepEqual(ids(groups.upcoming), ['tomorrow', 'later']);
  assert.deepEqual(ids(groups.someday), ['someday']);
  assert.deepEqual(ids(groups.done), ['done-new', 'done-old']);
});

test('同じ期限なら追加した順に並ぶ', () => {
  const groups = T.group([
    make('second', { due: TODAY, createdAt: '2026-12-02T00:00:00.000Z' }),
    make('first', { due: TODAY, createdAt: '2026-12-01T00:00:00.000Z' }),
  ], TODAY);
  assert.deepEqual(ids(groups.today), ['first', 'second']);
});

test('describeDue は曜日と相対表記を返し、年が違えば年を付ける', () => {
  assert.deepEqual(T.describeDue('2026-12-15', TODAY), { date: '12/15', weekday: '火', relative: '明日' });
  assert.deepEqual(T.describeDue('2026-12-12', TODAY), { date: '12/12', weekday: '土', relative: '2日前' });
  assert.deepEqual(T.describeDue('2027-01-10', TODAY), { date: '2027/1/10', weekday: '日', relative: '' });
});

test('restore は削除した項目も変更した項目も元に戻す', () => {
  const a = make('a');
  const b = make('b');
  assert.deepEqual(ids(T.restore([a], [b])), ['a', 'b']);
  const done = T.update([a, b], 'a', { doneAt: '2026-12-14T00:00:00.000Z' });
  const back = T.restore(done, [a]);
  assert.equal(back.length, 2);
  assert.equal(back.find((todo) => todo.id === 'a').doneAt, null);
});

test('parse は保存と読み込みを往復できる', () => {
  const todos = [make('a', { due: TODAY }), make('b', { doneAt: '2026-12-14T00:00:00.000Z' })];
  assert.deepEqual(T.parse(JSON.stringify(todos)), { todos, damaged: false });
  assert.deepEqual(T.parse(null), { todos: [], damaged: false });
});

test('parse は壊れたデータで落ちず、読めた項目は残す', () => {
  assert.deepEqual(T.parse('{oops'), { todos: [], damaged: true });
  assert.deepEqual(T.parse('{"a":1}'), { todos: [], damaged: true });
  const mixed = T.parse(JSON.stringify([make('ok'), null, make('bad', { due: '2026-02-31' })]));
  assert.deepEqual(ids(mixed.todos), ['ok']);
  assert.equal(mixed.damaged, true);
});
