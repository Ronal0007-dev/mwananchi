const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const pug = require('pug');

test('confirmation submits only after the user confirms', async () => {
  let ready;
  let submitHandler;
  let submissions = 0;
  let confirmed = false;
  const form = {
    addEventListener: (event, handler) => { submitHandler = handler; },
    getAttribute: () => null,
    submit: () => { submissions++; }
  };
  const document = {
    getElementById: () => null,
    querySelectorAll: selector => selector === 'form.swal-confirm-form' ? [form] : [],
    addEventListener: (event, handler) => { if (event === 'DOMContentLoaded') ready = handler; }
  };
  const Swal = {
    fire: () => Promise.resolve({ isConfirmed: confirmed })
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'app.js'), 'utf8'), {
    document, window: {}, Swal, setTimeout
  });
  ready();

  submitHandler({ preventDefault() {} });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(submissions, 0);

  confirmed = true;
  submitHandler({ preventDefault() {} });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(submissions, 1);
});

test('citizen deletion is visible for every status only with permission', () => {
  const render = pug.compileFile(path.join(__dirname, '..', 'views', 'citizens', 'index.pug'));
  const statuses = [
    { status: 'pending', consentForm: null },
    { status: 'resolved', consentForm: null },
    { status: 'resolved', consentForm: 'consent.pdf' }
  ];

  for (const isAdmin of [false, true]) {
    for (const canDelete of (isAdmin ? [true] : [false, true])) {
      for (const record of statuses) {
        const html = render({
          title: 'Citizens',
          citizens: [{ id: 5, fullName: 'Test Citizen', ...record }],
          wards: [], departments: [], query: {}, page: 1, totalPages: 1, totalRecords: 1,
          isAdmin, currentUser: { role: isAdmin ? 'admin' : 'staff', fullName: 'Test User' },
          currentPath: '/citizens', success: [], error: [],
          can: (module, action) => action === 'canView' || (module === 'citizens' && action === 'canDelete' && canDelete)
        });
        assert.equal(html.includes('/citizens/5/delete'), canDelete);
      }
    }
  }
});

test('ward deletion locks the ward and blocks linked citizen records', async () => {
  const { sequelize, Ward, Citizen } = require('../models');
  const router = require('../routes/wards');
  const handler = router.stack.find(layer => layer.route && layer.route.path === '/:id/delete').route.stack.slice(-1)[0].handle;
  const original = { transaction: sequelize.transaction, findByPk: Ward.findByPk, count: Citizen.count };
  const transaction = { LOCK: { UPDATE: 'UPDATE' } };
  let count = 1;
  let destroyed = 0;
  let message;

  sequelize.transaction = async callback => callback(transaction);
  Ward.findByPk = async (id, options) => {
    assert.equal(id, '7');
    assert.equal(options.transaction, transaction);
    assert.equal(options.lock, 'UPDATE');
    return { id: 7, destroy: async options => {
      assert.equal(options.transaction, transaction);
      destroyed++;
    } };
  };
  Citizen.count = async options => {
    assert.equal(options.where.wardId, 7);
    assert.equal(options.transaction, transaction);
    return count;
  };

  try {
    const req = { params: { id: '7' }, flash: (type, text) => { message = [type, text]; } };
    const res = { redirect: url => assert.equal(url, '/wards') };
    await handler(req, res);
    assert.equal(destroyed, 0);
    assert.equal(message[0], 'error');
    assert.match(message[1], /Reassign/);

    count = 0;
    await handler(req, res);
    assert.equal(destroyed, 1);
    assert.equal(message[0], 'success');
    assert.equal(Citizen.rawAttributes.wardId.onDelete, 'RESTRICT');
  } finally {
    sequelize.transaction = original.transaction;
    Ward.findByPk = original.findByPk;
    Citizen.count = original.count;
  }
});
