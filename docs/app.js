import { createScenarioFetch } from './scenario-fetch.js';
const $ = id => document.getElementById(id);
const products = [{ id: 1, name: 'Field Notebook', category: 'Stationery', price: '$12' }, { id: 2, name: 'Studio Mug', category: 'Everyday essentials', price: '$18' }, { id: 3, name: 'Canvas Tote', category: 'Accessories', price: '$24' }];
const api = createScenarioFetch({ baseURL: 'https://demo.test', historyLimit: 20 });
let selected = 'success', controller = null;
const hints = { success: 'Returns a small product list immediately.', slow: 'Watch the loading state. Abort to cancel the pending request.', error: 'HTTP errors resolve, but response.ok is false.', empty: 'A successful response with no products to display.', offline: 'Rejects with a TypeError, just like a network failure.', retry: 'First request returns 503. Send again to get 200. Reselect to restart.' };
function config() {
  if (selected === 'success') return { data: products };
  if (selected === 'slow') return { state: 'slow', delay: Number($('delay').value), data: products };
  if (selected === 'error') return { state: 'error', status: Number($('status').value) };
  return { state: selected };
}
function configure() {
  if (selected === 'retry') api.sequence('/api/products', [{ state: 'error', status: 503 }, { data: products }]);
  else api.set('/api/products', config());
  $('hint').textContent = hints[selected];
  $('delay-control').hidden = selected !== 'slow'; $('status-control').hidden = selected !== 'error';
  $('delay-value').textContent = `${$('delay').value} ms`;
  updateCode();
}
function updateCode() {
  const setup = selected === 'retry' ? `api.sequence('/api/products', [\n  { state: 'error', status: 503 },\n  { data: [{ id: 1, name: 'Field Notebook' }] }\n]);` : `api.set('/api/products', ${JSON.stringify(config(), null, 2)});`;
  $('code-output').textContent = `import { createScenarioFetch }\n  from 'scenario-fetch';\n\nconst api = createScenarioFetch();\n\n${setup}\n\ntry {\n  const response = await api.fetch('/api/products');\n  if (!response.ok) {\n    console.log('HTTP error:', response.status);\n  } else {\n    console.log(await response.json());\n  }\n} catch (error) {\n  console.log('Network error:', error.message);\n}`;
}
function placeholder(symbol, title, text, loading = false) {
  const box = document.createElement('div'); box.className = 'placeholder';
  const icon = document.createElement('span'); icon.className = loading ? 'spinner' : 'preview-symbol'; icon.textContent = symbol;
  const heading = document.createElement('h4'); heading.textContent = title;
  const detail = document.createElement('p'); detail.textContent = text;
  box.append(icon, heading, detail); $('preview').replaceChildren(box);
}
function history() {
  $('history').replaceChildren(); const records = api.history().reverse();
  if (!records.length) { const row = document.createElement('tr'), cell = document.createElement('td'); cell.colSpan = 4; cell.textContent = 'No requests yet.'; row.append(cell); $('history').append(row); }
  for (const r of records) {
    const row = document.createElement('tr');
    for (const value of [`#${r.id} ${r.method} /api/products`, r.state ?? '—', r.outcome, r.status ?? '—']) { const cell = document.createElement('td'); cell.textContent = String(value); row.append(cell); }
    $('history').append(row);
  }
}
function busy(value) {
  $('send').disabled = value; $('abort').disabled = !value;
  document.querySelectorAll('[data-scenario], #delay, #status, #reset').forEach(el => el.disabled = value);
}
async function send() {
  if (controller) return;
  const current = new AbortController(); controller = current; busy(true);
  $('result-state').textContent = 'LOADING'; $('response').textContent = '// Waiting for the response…'; $('timing').textContent = 'Request in progress';
  placeholder('', 'Loading products…', 'Your UI can show a loading state while waiting.', true);
  const start = performance.now();
  const pending = api.fetch('/api/products', { signal: current.signal }); history();
  try {
    const response = await pending; const data = await response.json();
    $('result-state').textContent = String(response.status); $('response').textContent = JSON.stringify(data, null, 2);
    if (!response.ok) placeholder('!', `Request failed · ${response.status}`, selected === 'retry' ? 'Send another request to simulate a successful retry.' : 'Your UI can explain the failure and offer a retry.');
    else if (!data.length) placeholder('∅', 'Nothing here yet.', 'A valid response with an empty list. Show a useful empty state.');
    else {
      const list = document.createElement('div'); list.className = 'products';
      for (const item of data) {
        const row = document.createElement('div'); row.className = 'product'; const info = document.createElement('div');
        const name = document.createElement('strong'); name.textContent = item.name; const category = document.createElement('small'); category.textContent = item.category;
        const price = document.createElement('span'); price.className = 'price'; price.textContent = item.price;
        info.append(name, category); row.append(info, price); list.append(row);
      }
      $('preview').replaceChildren(list);
    }
  } catch (error) {
    const aborted = current.signal.aborted;
    $('result-state').textContent = aborted ? 'ABORTED' : 'OFFLINE';
    $('response').textContent = `${error.name}: ${error.message}`;
    placeholder(aborted ? '×' : '!', aborted ? 'Request cancelled.' : 'You’re offline.', aborted ? 'The AbortSignal cancelled the wait.' : 'Network failures reject instead of returning an HTTP response.');
  } finally {
    $('timing').textContent = `${Math.round(performance.now() - start)} ms elapsed`;
    $('announcement').textContent = `Request finished: ${$('result-state').textContent}`;
    controller = null; busy(false); history();
  }
}
document.querySelectorAll('[data-scenario]').forEach(button => button.addEventListener('click', () => {
  selected = button.dataset.scenario;
  document.querySelectorAll('[data-scenario]').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
  configure();
}));
$('delay').addEventListener('input', configure); $('status').addEventListener('change', configure);
$('send').addEventListener('click', send); $('abort').addEventListener('click', () => controller?.abort());
$('clear-history').addEventListener('click', () => { api.clearHistory(); history(); });
$('reset').addEventListener('click', () => {
  api.reset(); selected = 'success'; $('delay').value = '1500'; $('status').value = '500';
  document.querySelectorAll('[data-scenario]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.scenario === 'success')));
  configure(); history(); $('result-state').textContent = 'READY'; $('response').textContent = '// The response will appear here.'; $('timing').textContent = 'No request yet';
  placeholder('{ }', 'Your UI, under test.', 'Send a request to see how this screen responds.');
});
async function copy(value, label) {
  try { await navigator.clipboard.writeText(value); label.textContent = 'Copied!'; setTimeout(() => label.textContent = label.id === 'install-label' ? 'Copy' : 'Copy code', 1800); }
  catch { $('announcement').textContent = 'Clipboard unavailable. Select and copy the command or code manually.'; }
}
$('install').addEventListener('click', () => copy('npm i -D scenario-fetch', $('install-label')));
$('copy-code').addEventListener('click', () => copy($('code-output').textContent, $('copy-code')));
configure();
