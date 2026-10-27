const test = require('node:test');
const assert = require('node:assert/strict');
const { contentHarness, makeElement } = require('./helpers/content-harness.cjs');

function scrollable(parent, { overflowY = 'auto', ...properties } = {}) {
  const element = makeElement('div');
  element.style.overflowY = overflowY;
  Object.assign(element, { scrollHeight: 1200, clientHeight: 300, ...properties });
  parent.appendChild(element);
  return element;
}

const actions = [
  ['scrollUp', 'scrollBy', -100],
  ['scrollDown', 'scrollBy', 100],
  ['scrollTop', 'scrollTo', 0],
  ['scrollBottom', 'scrollTo', 1200]
];

for (const [action, method, top] of actions) {
  test(`${action} 只滚动鼠标所在层级中最近的弹窗容器`, () => {
    const page = contentHarness({ stored: { gestures: { right: action } } });
    const outer = scrollable(page.body);
    const modal = scrollable(outer, { overflowY: 'scroll', scrollLeft: 40 });
    const content = makeElement('span');
    modal.appendChild(content);
    page.beginDrag({ target: content });
    assert.equal(page.finishDrag({ target: content }).defaultPrevented, true);
    assert.deepEqual(modal.scrollCalls, [{ method, top }]);
    assert.deepEqual(outer.scrollCalls, []);
    assert.deepEqual(page.document.scrollingElement.scrollCalls, []);
    assert.deepEqual(page.window.scrollCalls, []);
  });

  test(`${action} 在弹窗滚动边界处不会改为滚动背景`, () => {
    const page = contentHarness({ stored: { gestures: { right: action } } });
    const modal = scrollable(page.body, {
      scrollTop: action === 'scrollUp' || action === 'scrollTop' ? 0 : 900
    });
    page.beginDrag({ target: modal });
    page.finishDrag({ target: modal });
    assert.deepEqual(modal.scrollCalls, [{ method, top }]);
    assert.deepEqual(page.document.scrollingElement.scrollCalls, []);
    assert.deepEqual(page.window.scrollCalls, []);
  });

  test(`${action} 没有局部滚动容器时使用文档的实际滚动元素`, () => {
    for (const scrollingElement of ['documentElement', 'body']) {
      const page = contentHarness({ stored: { gestures: { right: action } } });
      const root = page.document[scrollingElement];
      root.scrollHeight = 2400;
      root.scrollLeft = 40;
      page.document.scrollingElement = root;
      page.beginDrag();
      page.finishDrag();
      assert.deepEqual(root.scrollCalls, [{ method, top: action === 'scrollBottom' ? 2400 : top }]);
      assert.deepEqual(page.window.scrollCalls, []);
    }
  });
}

test('跳过不可纵向滚动的层级，找到上层实际存在滚动条的容器', () => {
  for (const properties of [
    { overflowY: 'visible' },
    { overflowY: 'hidden' },
    { overflowY: 'clip' },
    { overflowY: 'auto', scrollHeight: 300 },
    { overflowY: 'scroll', scrollHeight: 300 }
  ]) {
    const page = contentHarness({ stored: { gestures: { right: 'scrollDown' } } });
    const modal = scrollable(page.body);
    const wrapper = scrollable(modal, properties);
    page.beginDrag({ target: wrapper });
    page.finishDrag({ target: wrapper });
    assert.deepEqual(modal.scrollCalls, [{ method: 'scrollBy', top: 100 }]);
    assert.deepEqual(wrapper.scrollCalls, []);
    assert.deepEqual(page.document.scrollingElement.scrollCalls, []);
  }
});

test('使用松开右键时鼠标所在的容器', () => {
  const page = contentHarness({ stored: { gestures: { right: 'scrollBottom' } } });
  const first = scrollable(page.body);
  const second = scrollable(page.body);
  page.beginDrag({ target: first });
  page.finishDrag({ target: second });
  assert.deepEqual(first.scrollCalls, []);
  assert.deepEqual(second.scrollCalls, [{ method: 'scrollTo', top: 1200 }]);
});

test('沿事件的组合路径查找 Shadow DOM 和插槽中的最近滚动容器', () => {
  const page = contentHarness({ stored: { gestures: { right: 'scrollDown' } } });
  const host = scrollable(page.body);
  const inner = makeElement('div');
  inner.style.overflowY = 'auto';
  inner.scrollHeight = 1200;
  inner.clientHeight = 300;
  const content = makeElement('span');
  const shadowRoot = { nodeType: 11 };
  const slot = makeElement('slot');
  // 事件在文档中被重定向到宿主，插槽内容的 DOM 父级也不是 inner。
  host.appendChild(content);
  page.beginDrag({ target: host });
  page.finishDrag({ target: host,
    composedPath: () => [content, slot, inner, shadowRoot, host, page.body,
      page.document.documentElement, page.document, page.window] });
  assert.deepEqual(inner.scrollCalls, [{ method: 'scrollBy', top: 100 }]);
  assert.deepEqual(host.scrollCalls, []);
  assert.deepEqual(page.document.scrollingElement.scrollCalls, []);
});
