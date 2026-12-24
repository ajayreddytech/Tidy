import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTree, flatten, parseOutline, toOutline, toTasks, type Task } from '../src/outline.ts';
import { AI_INSTRUCTIONS } from '../src/instructions.ts';

let n = 0;
const id = () => 'i' + String(++n).padStart(4, '0');
const shape = (text: string) => parseOutline(text).lists.map(l => [l.name, ...l.items.map(i => `${i.depth}${i.done ? 'x' : ''} ${i.title}`)]);

test('the instruction examples parse as described', () => {
  const blocks = AI_INSTRUCTIONS.match(/```[\s\S]*?```/g)!;
  assert.deepEqual(shape(blocks[0]), [['Goa Trip', '0x Book flights', '0 Hotel', '1 Compare three hotels', '1 Pay the advance - by Friday', '0 Packing', '1 Clothes', '2 Swimwear', '1 Chargers', '0 Tell mom the dates']]);
  assert.deepEqual(shape(blocks[1]).map(l => l[0]), ['Work', 'Home']);
});
test('chatter around a code block is ignored', () =>
  assert.deepEqual(shape('Here is your list:\n```text\nLIST: A\n- one\n  - two\n```\n- Want changes?'), [['A', '0 one', '1 two']]));
test('chatter without a code block is reported', () => {
  const r = parseOutline('Here you go\n- one');
  assert.equal(r.lists[0].items.length, 1);
  assert.deepEqual(r.skipped, ['Here you go']);
});
test('tabs, numbers, headings, bold and other bullets work', () =>
  assert.deepEqual(shape('## **Health**\n1. Walk\n\t• Slowly\n## Work\n* [X] Mail\n☐ Call'), [[null, '0 Health', '1 Walk', '2 Slowly', '0 Work', '1x Mail', '1 Call']]));
test('titles that start with a number are kept whole', () =>
  assert.deepEqual(shape('- 3.30 AM wake up\n- 50 Kg Fat Loss'), [[null, '0 3.30 AM wake up', '0 50 Kg Fat Loss']]));
test('plain lines work, and empty text gives nothing', () => {
  assert.deepEqual(shape('Milk\nEggs'), [[null, '0 Milk', '0 Eggs']]);
  assert.deepEqual(shape(' \n'), []);
});
test('export then import gives the same list', () => {
  const text = 'LIST: X\n- a\n  - [x] b\n    - c\n- d';
  assert.equal(toOutline('X', buildTree(toTasks(parseOutline(text).lists[0].items, id))), text);
});
test('orphans and loops are still shown', () => {
  const t = (i: string, parent: string | null): Task => ({ id: i, parent, title: i, done: false, order: 1 });
  const tree = buildTree([t('a', 'b'), t('b', 'a'), t('c', 'gone'), t('d', null)]);
  assert.deepEqual(flatten(tree).map(x => x.id).sort(), ['a', 'b', 'c', 'd']);
});
