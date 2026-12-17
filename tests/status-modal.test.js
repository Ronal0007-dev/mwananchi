const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('reopening prompts for a reason and submits only after confirmation', async () => {
  let ready;
  let submitHandler;
  let submissions = 0;
  let prevented = 0;
  let modal;
  let result = { isConfirmed: false };
  const fields = {
    status: { value: 'pending' },
    confirmReopen: { value: '' },
    statusReason: { value: '' }
  };
  const form = {
    addEventListener: (event, handler) => { submitHandler = handler; },
    getAttribute: name => ({ 'data-original-status': 'resolved', 'data-has-consent': 'true' })[name],
    querySelector: selector => fields[selector.match(/name="([^"]+)"/)[1]],
    submit: () => { submissions++; }
  };
  const document = {
    getElementById: () => null,
    querySelectorAll: selector => selector === 'form.status-form' ? [form] : [],
    addEventListener: (event, handler) => { if (event === 'DOMContentLoaded') ready = handler; }
  };
  const Swal = { fire: options => { modal = options; return Promise.resolve(result); } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'app.js'), 'utf8'), {
    document, window: {}, Swal, setTimeout
  });
  ready();

  submitHandler({ preventDefault: () => { prevented++; } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(prevented, 1);
  assert.equal(submissions, 0);
  assert.match(modal.text, /permanently remove/);
  assert.match(modal.inputValidator('  '), /reason is required/i);

  result = { isConfirmed: true, value: '  Needs review  ' };
  submitHandler({ preventDefault: () => { prevented++; } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(submissions, 1);
  assert.equal(fields.confirmReopen.value, 'yes');
  assert.equal(fields.statusReason.value, 'Needs review');

  fields.status.value = 'resolved';
  submitHandler({ preventDefault: () => { prevented++; } });
  assert.equal(prevented, 2);
});
