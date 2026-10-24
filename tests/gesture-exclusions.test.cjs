const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const helpers = require('../settings.js');

const root = path.resolve(__dirname, '..');
const source = name => fs.readFileSync(path.join(root, name), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));

function htmlScriptSources(page) {
  return Array.from(source(page).matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi),
    ([, script]) => path.posix.normalize(path.posix.join(path.posix.dirname(page), script)));
}

function makeElement(tag, elements = new Map()) {
  const attributes = new Map();
  const listeners = {};
  const element = {
    tag, style: {}, dataset: {}, children: [], value: '', hidden: false,
    textContent: '', className: '', disabled: false,
    appendChild(child) {
      this.children.push(child);
      if (tag === 'select' && child.selected) this.value = child.value;
    },
    contains(child) { return this.children.includes(child); },
    setAttribute(name, value) { attributes.set(name, value); },
    getAttribute(name) { return attributes.get(name); },
    removeAttribute(name) { attributes.delete(name); },
    addEventListener(name, callback) { listeners[name] = callback; },
    emit(name, event = {}) { if (listeners[name]) listeners[name](event); },
    focus() { this.focused = true; }
  };
  Object.defineProperty(element, 'id', {
    get() { return this.elementId; },
    set(value) { this.elementId = value; elements.set(value, this); }
  });
  return element;
}

function contentHarness({ url = 'https://example.com/editor', topUrl, ancestors = [],
  stored, deferSettings = false, deferTopUrl = false,
  scripts = JSON.parse(source('manifest.json')).content_scripts[0].js } = {}) {
  const events = {};
  const messages = [];
  const timers = new Map();
  const body = makeElement('body');
  const canvasContext = Object.fromEntries(
    ['clearRect', 'beginPath', 'moveTo', 'lineTo', 'stroke'].map(name => [name, () => {}])
  );
  const document = {
    body,
    createElement(tag) {
      const element = makeElement(tag);
      if (tag === 'canvas') element.getContext = () => canvasContext;
      return element;
    },
    addEventListener(name, callback) { events[name] = callback; }
  };
  const location = new URL(url);
  location.ancestorOrigins = ancestors;
  const window = { location, innerWidth: 1024, innerHeight: 768,
    addEventListener() {}, scrollBy() {}, scrollTo() {}, getSelection() { return ''; } };
  window.top = topUrl === undefined ? window : {};
  let settingsCallback;
  let storageListener;
  let pageCallback;
  let time = 0;
  let timerId = 0;
  const chrome = {
    storage: {
      sync: { get(key, callback) {
        settingsCallback = callback;
        if (!deferSettings) callback({ gestureSettings: stored });
      } },
      onChanged: { addListener(callback) { storageListener = callback; } }
    },
    runtime: { lastError: null, sendMessage(message, callback) {
      messages.push(plain(message));
      if (message.action === 'getGesturePageUrl') {
        pageCallback = callback;
        if (!deferTopUrl) callback({ url: topUrl });
      }
    } }
  };
  const context = vm.createContext({ window, document, chrome, console, URL,
    Date: { now: () => time }, requestAnimationFrame: callback => callback(),
    setTimeout(callback) { const id = ++timerId; timers.set(id, callback); return id; },
    clearTimeout(id) { timers.delete(id); }
  });
  for (const script of scripts) vm.runInContext(source(script), context, { filename: script });
  function emit(name, extra = {}) {
    const event = { button: 2, clientX: 0, clientY: 20, defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; }, ...extra };
    events[name](event);
    return event;
  }
  function beginDrag() {
    emit('mousedown');
    for (let i = 1; i <= 12; i++) {
      time += 20;
      emit('mousemove', { clientX: i * 15 });
    }
  }
  function finishDrag() {
    emit('mouseup', { clientX: 180 });
    return emit('contextmenu');
  }
  return { messages, timers, body, beginDrag, finishDrag, emit,
    get actions() { return messages.filter(message => message.action === 'executeGesture'); },
    change(value) { storageListener({ gestureSettings: { newValue: value } }, 'sync'); },
    resolveSettings(value) { settingsCallback({ gestureSettings: value }); },
    resolveTopUrl(value) { pageCallback({ url: value }); }
  };
}

function optionsHarness(stored) {
  const elements = new Map();
  for (const id of ['lineColor', 'lineWidth', 'gestureGrid', 'saveButton', 'status',
    'excludedSites', 'excludedSitesError']) {
    const element = makeElement('input', elements);
    element.id = id;
  }
  const writes = [];
  let ready;
  const chrome = { runtime: { lastError: null }, storage: { sync: {
    get(key, callback) { callback({ gestureSettings: stored }); },
    set(value, callback) { writes.push(plain(value)); callback(); }
  } } };
  const context = vm.createContext({ URL, chrome,
    document: {
      getElementById(id) { return elements.get(id); },
      createElement(tag) { return makeElement(tag, elements); },
      addEventListener(name, callback) { ready = callback; }
    },
    setTimeout() { return 1; }, clearTimeout() {}
  });
  for (const script of htmlScriptSources('options.html')) {
    vm.runInContext(source(script), context, { filename: script });
  }
  ready();
  return { elements, writes, chrome,
    save() { elements.get('saveButton').emit('click'); }
  };
}

function backgroundHarness(stored) {
  const writes = [];
  let installed;
  let messageListener;
  let context;
  const chrome = {
    runtime: { lastError: null,
      onInstalled: { addListener(callback) { installed = callback; } },
      onMessage: { addListener(callback) { messageListener = callback; } }
    },
    storage: { sync: {
      get(key, callback) { callback({ gestureSettings: stored }); },
      set(value) { writes.push(plain(value)); }
    } }
  };
  context = vm.createContext({ URL, chrome, console,
    importScripts(name) { vm.runInContext(source(name), context); }
  });
  vm.runInContext(source('background.js'), context);
  return { writes, installed, messageListener };
}

test('域名、完整网址、国际域名和 IP 会规范化，重复网站只保留一次', () => {
  assert.deepEqual(helpers.parseExcludedSites('\n EXAMPLE.com \nhttps://example.com:8080/editor?q=1\n*.sub.example.org\n'),
    ['example.com', 'sub.example.org']);
  assert.equal(helpers.normalizeSite('https://münich.example/'), 'xn--mnich-kva.example');
  assert.equal(helpers.normalizeSite('localhost:3000'), 'localhost');
  assert.equal(helpers.normalizeSite('https://[::1]:8080/editor'), '[::1]');
  assert.equal(helpers.normalizeSite('https://example.com./'), 'example.com');
});

test('错误网址提供具体行号，不接受非网页协议或账号密码', () => {
  for (const entry of ['not a host', 'example..com', 'file:///tmp/test',
    'https://user:password@example.com', 'https://', '/editor']) {
    assert.throws(() => helpers.parseExcludedSites('example.com\n' + entry), /第 2 行/);
  }
});

test('域名匹配覆盖子域名，同时避免相似域名和恶意后缀误匹配', () => {
  for (const address of ['https://example.com', 'http://a.b.example.com:8080/editor']) {
    assert.equal(helpers.isUrlExcluded(address, ['example.com']), true);
  }
  for (const address of ['https://notexample.com', 'https://example.com.evil.test']) {
    assert.equal(helpers.isUrlExcluded(address, ['example.com']), false);
  }
  assert.equal(helpers.isUrlExcluded('http://192.168.0.1:3000', ['192.168.0.1']), true);
  assert.equal(helpers.isUrlExcluded('http://192.168.0.2', ['192.168.0.1']), false);
  assert.equal(helpers.isUrlExcluded('https://[::1]:3000', ['[::1]']), true);
});

test('旧设置兼容新增字段，用户清空的手势映射保持为空', () => {
  const stored = { lineColor: '#123456', gestures: {}, gestureDelay: 250 };
  const settings = helpers.withDefaults(stored);
  assert.deepEqual(settings.excludedSites, []);
  assert.deepEqual(settings.gestures, {});
  assert.equal(settings.gestureDelay, 250);
  assert.equal(settings.lineColor, '#123456');
});

test('禁用的网站保留原生右键：无轨迹、无手势操作、无菜单拦截', () => {
  const page = contentHarness({ stored: { excludedSites: ['example.com'] } });
  page.beginDrag();
  assert.equal(page.finishDrag().defaultPrevented, false);
  assert.deepEqual(page.actions, []);
  assert.equal(page.body.children.length, 0);
  assert.equal(page.timers.size, 0);
});

test('未禁用的网站继续执行原有右键手势', () => {
  const page = contentHarness({ stored: { excludedSites: ['other.example'] } });
  page.beginDrag();
  assert.equal(page.finishDrag().defaultPrevented, true);
  assert.deepEqual(page.actions, [{ action: 'executeGesture', gesture: 'forward' }]);
});

test('新标签页按 HTML 中的实际顺序加载设置和手势脚本，可以正常执行手势', () => {
  const newTab = JSON.parse(source('manifest.json')).chrome_url_overrides.newtab;
  const scripts = htmlScriptSources(newTab).filter(script =>
    ['settings.js', 'content.js'].includes(script));
  const page = contentHarness({ url: 'chrome://newtab/', scripts });
  page.beginDrag();
  assert.equal(page.finishDrag().defaultPrevented, true);
  assert.deepEqual(page.actions, [{ action: 'executeGesture', gesture: 'forward' }]);
});

test('普通右键单击在启用和禁用的网站上都保留菜单', () => {
  for (const excludedSites of [[], ['example.com']]) {
    const page = contentHarness({ stored: { excludedSites } });
    page.emit('mousedown');
    page.emit('mouseup');
    assert.equal(page.emit('contextmenu').defaultPrevented, false);
    assert.deepEqual(page.actions, []);
  }
});

test('保存禁用名单立即取消正在进行的手势，删除名单后立即恢复', () => {
  const page = contentHarness();
  page.beginDrag();
  page.change({ excludedSites: ['example.com'] });
  assert.equal(page.finishDrag().defaultPrevented, false);
  assert.deepEqual(page.actions, []);
  assert.equal(page.timers.size, 0);
  assert.equal(page.body.children.find(element => element.tag === 'div').style.display, 'none');
  page.change({ excludedSites: [] });
  page.beginDrag();
  assert.equal(page.finishDrag().defaultPrevented, true);
  assert.equal(page.actions.length, 1);
});

test('设置尚未加载时不抢占右键，迟到的旧设置不会覆盖新禁用名单', () => {
  const page = contentHarness({ deferSettings: true });
  page.beginDrag();
  assert.equal(page.finishDrag().defaultPrevented, false);
  page.change({ excludedSites: ['example.com'] });
  page.resolveSettings({ excludedSites: [] });
  page.beginDrag();
  assert.equal(page.finishDrag().defaultPrevented, false);
  assert.deepEqual(page.actions, []);
});

test('跨域 iframe 也遵守顶层网站名单，包括隐藏来源的 iframe', () => {
  const page = contentHarness({ url: 'https://frames.other.test/editor',
    topUrl: 'https://example.com/app', ancestors: ['null'],
    stored: { excludedSites: ['example.com'] } });
  page.beginDrag();
  assert.equal(page.finishDrag().defaultPrevented, false);
  assert.deepEqual(page.actions, []);
});

test('iframe 在拿到顶层网址前保持原生右键，允许的网站随后可正常使用', () => {
  const page = contentHarness({ url: 'https://frames.other.test/editor',
    topUrl: 'https://example.com', deferTopUrl: true });
  page.beginDrag();
  assert.equal(page.finishDrag().defaultPrevented, false);
  page.resolveTopUrl('https://example.com');
  page.beginDrag();
  assert.equal(page.finishDrag().defaultPrevented, true);
  assert.equal(page.actions.length, 1);
});

test('后台为 iframe 返回浏览器记录的顶层网址', () => {
  const background = backgroundHarness();
  let response;
  background.messageListener({ action: 'getGesturePageUrl' },
    { tab: { url: 'https://example.com/app' }, url: 'https://frames.other.test' },
    value => { response = value; });
  assert.equal(response.url, 'https://example.com/app');
});

test('升级或重新加载不会重置已有设置，首次安装仍有默认手势', () => {
  const existing = backgroundHarness({ lineColor: '#123456', gestures: { right: 'newTab' },
    excludedSites: ['example.com'] });
  existing.installed({ reason: 'update' });
  assert.deepEqual(existing.writes, []);
  const fresh = backgroundHarness();
  fresh.installed({ reason: 'install' });
  assert.equal(fresh.writes[0].gestureSettings.gestures.right, 'forward');
  assert.deepEqual(fresh.writes[0].gestureSettings.excludedSites, []);
});

test('设置页保存并规范化网站名单，同时保留已有手势和其他设置', () => {
  const options = optionsHarness({ lineColor: '#123456', lineWidth: 5,
    gestures: { right: 'newTab' }, gestureDelay: 250, excludedSites: ['old.example'] });
  assert.equal(options.elements.get('excludedSites').value, 'old.example');
  options.elements.get('excludedSites').value = 'https://EXAMPLE.com/editor\nexample.com';
  options.save();
  const saved = options.writes[0].gestureSettings;
  assert.deepEqual(saved.excludedSites, ['example.com']);
  assert.equal(saved.gestures.right, 'newTab');
  assert.equal(saved.lineColor, '#123456');
  assert.equal(saved.gestureDelay, 250);
  assert.equal(options.elements.get('excludedSites').value, 'example.com');
  assert.equal(options.elements.get('status').className, 'status success');
});

test('无效条目阻止保存并定位错误，清空名单可以保存', () => {
  const options = optionsHarness();
  const input = options.elements.get('excludedSites');
  input.value = 'example.com\nnot a hostname';
  options.save();
  assert.equal(options.writes.length, 0);
  assert.equal(input.focused, true);
  assert.equal(input.getAttribute('aria-invalid'), 'true');
  assert.match(options.elements.get('excludedSitesError').textContent, /第 2 行/);
  input.value = '';
  input.emit('input');
  options.save();
  assert.deepEqual(options.writes[0].gestureSettings.excludedSites, []);
  assert.equal(input.getAttribute('aria-invalid'), undefined);
});

test('同步存储写入失败时不会显示保存成功', () => {
  const options = optionsHarness();
  options.chrome.runtime.lastError = { message: 'quota exceeded' };
  options.save();
  assert.equal(options.elements.get('status').className, 'status error');
  assert.match(options.elements.get('status').textContent, /quota exceeded/);
});
