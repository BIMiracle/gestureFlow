const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const source = name => fs.readFileSync(path.join(root, name), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));

function makeElement(tag, elements = new Map()) {
  const attributes = new Map();
  const listeners = {};
  const element = {
    tag, nodeType: 1, parentElement: null, parentNode: null,
    style: {}, dataset: {}, children: [], value: '', hidden: false,
    textContent: '', className: '', disabled: false,
    scrollHeight: 0, clientHeight: 0, scrollTop: 0, scrollLeft: 0, scrollCalls: [],
    scrollBy(options) { this.scrollCalls.push({ method: 'scrollBy', ...plain(options) }); },
    scrollTo(options) { this.scrollCalls.push({ method: 'scrollTo', ...plain(options) }); },
    appendChild(child) {
      this.children.push(child);
      child.parentElement = this;
      child.parentNode = this;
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
  const documentElement = makeElement('html');
  documentElement.scrollHeight = 2400;
  documentElement.clientHeight = 768;
  documentElement.appendChild(body);
  const canvasContext = Object.fromEntries(
    ['clearRect', 'beginPath', 'moveTo', 'lineTo', 'stroke'].map(name => [name, () => {}])
  );
  const document = {
    body, documentElement, scrollingElement: documentElement,
    createElement(tag) {
      const element = makeElement(tag);
      if (tag === 'canvas') element.getContext = () => canvasContext;
      return element;
    },
    addEventListener(name, callback) { events[name] = callback; }
  };
  const location = new URL(url);
  location.ancestorOrigins = ancestors;
  const window = { location, innerWidth: 1024, innerHeight: 768, scrollCalls: [],
    addEventListener() {}, getSelection() { return ''; },
    getComputedStyle(element) { return { overflowY: element.style.overflowY || 'visible' }; },
    scrollBy(...args) { this.scrollCalls.push({ method: 'scrollBy', args }); },
    scrollTo(...args) { this.scrollCalls.push({ method: 'scrollTo', args }); }
  };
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
    const event = { button: 2, clientX: 0, clientY: 20, target: body, defaultPrevented: false,
      composedPath() {
        const elements = [];
        for (let element = this.target; element; element = element.parentNode) {
          elements.push(element);
        }
        return [...elements, document, window];
      },
      preventDefault() { this.defaultPrevented = true; }, ...extra };
    events[name](event);
    return event;
  }
  function beginDrag(extra = {}) {
    emit('mousedown', extra);
    for (let i = 1; i <= 12; i++) {
      time += 20;
      emit('mousemove', { ...extra, clientX: i * 15 });
    }
  }
  function finishDrag(extra = {}) {
    emit('mouseup', { clientX: 180, ...extra });
    return emit('contextmenu');
  }
  return { messages, timers, body, document, window, beginDrag, finishDrag, emit,
    get actions() { return messages.filter(message => message.action === 'executeGesture'); },
    change(value) { storageListener({ gestureSettings: { newValue: value } }, 'sync'); },
    resolveSettings(value) { settingsCallback({ gestureSettings: value }); },
    resolveTopUrl(value) { pageCallback({ url: value }); }
  };
}

module.exports = { contentHarness, makeElement };
