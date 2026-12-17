const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const pug = require('pug');
const { sequelize, Citizen, Ward, Activity } = require('../models');
const router = require('../routes/citizens');

test('status changes respect permissions and confirm consent removal', async () => {
  const originals = {
    transaction: sequelize.transaction,
    findByPk: Citizen.findByPk,
    existsSync: fs.existsSync,
    unlinkSync: fs.unlinkSync,
    activityCreate: Activity.create
  };
  const transaction = { LOCK: { UPDATE: 'UPDATE' } };
  let updates = 0;
  let removals = 0;
  const activities = [];
  Activity.create = async (data, options) => {
    assert.equal(options.transaction, transaction);
    activities.push(data);
  };
  const citizen = {
    id: 5, fullName: 'Test Citizen', status: 'pending', consentForm: null,
    consentFormOriginalName: null, consentUploadedAt: null,
    async update(values, options) {
      assert.equal(options.transaction, transaction);
      updates++;
      Object.assign(this, values);
    }
  };
  sequelize.transaction = async callback => callback(transaction);
  Citizen.findByPk = async (id, options) => {
    assert.equal(options.lock, 'UPDATE');
    return id === '5' ? citizen : null;
  };
  fs.existsSync = filename => filename.endsWith('fixture-consent.pdf') || originals.existsSync(filename);
  fs.unlinkSync = filename => {
    if (filename.endsWith('fixture-consent.pdf')) removals++;
    else originals.unlinkSync(filename);
  };

  const app = express();
  app.set('view engine', 'pug');
  app.set('views', path.join(__dirname, '..', 'views'));
  app.use(express.urlencoded({ extended: true }));
  app.use((req, res, next) => {
    const permitted = req.get('x-edit') === 'yes';
    req.session = { user: { id: 1, role: 'staff', fullName: 'Test User', permissions: { citizens: { canEdit: permitted } } } };
    req.flash = (type, message) => { if (message) res.set('x-flash', message); };
    res.locals.currentUser = req.session.user;
    res.locals.currentPath = req.path;
    res.locals.can = () => permitted;
    res.locals.success = [];
    res.locals.error = [];
    next();
  });
  app.use('/citizens', router);
  const server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });

  try {
    const url = `http://127.0.0.1:${server.address().port}/citizens/5/status`;
    const post = (body, allowed = true) => fetch(url, {
      method: 'POST', redirect: 'manual',
      headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-edit': allowed ? 'yes' : 'no' },
      body: new URLSearchParams(body)
    });

    let response = await post({ status: 'resolved' }, false);
    assert.equal(response.headers.get('location'), '/dashboard');
    assert.equal(updates, 0);

    response = await post({ status: 'invalid' });
    assert.match(response.headers.get('x-flash'), /Invalid/);
    assert.equal(updates, 0);

    response = await post({ status: 'resolved', returnTo: 'detail' });
    assert.equal(response.headers.get('location'), '/citizens/5');
    assert.equal(citizen.status, 'resolved');
    assert.equal(updates, 1);
    assert.equal(activities[0].toStatus, 'resolved');

    response = await post({ status: 'pending' });
    assert.equal(response.status, 200);
    assert.match(await response.text(), /requires a reason/);
    assert.equal(updates, 1);

    citizen.consentForm = 'fixture-consent.pdf';
    citizen.consentFormOriginalName = 'signed.pdf';
    citizen.consentUploadedAt = new Date();
    response = await post({ status: 'pending' });
    assert.equal(response.status, 200);
    assert.match(await response.text(), /permanently remove the uploaded consent form/);
    assert.equal(updates, 1);
    assert.equal(removals, 0);

    response = await post({ status: 'pending', confirmReopen: 'yes', confirmConsentForm: 'older.pdf', statusReason: 'Correction' });
    assert.equal(response.status, 200);
    assert.equal(updates, 1);

    response = await post({ status: 'in_progress', confirmReopen: 'yes', confirmConsentForm: 'fixture-consent.pdf', statusReason: '   ' });
    assert.equal(response.status, 200);
    assert.match(await response.text(), /reason of up to 2000 characters is required/);
    assert.equal(updates, 1);

    response = await post({ status: 'in_progress', confirmReopen: 'yes', confirmConsentForm: 'fixture-consent.pdf', statusReason: 'Further review needed' });
    assert.equal(response.headers.get('location'), '/citizens');
    assert.equal(citizen.status, 'in_progress');
    assert.equal(citizen.consentForm, null);
    assert.equal(citizen.consentFormOriginalName, null);
    assert.equal(citizen.consentUploadedAt, null);
    assert.equal(removals, 1);
    assert.equal(activities[1].reason, 'Further review needed');
    assert.equal(activities[1].fromStatus, 'resolved');
  } finally {
    await new Promise(resolve => server.close(resolve));
    sequelize.transaction = originals.transaction;
    Citizen.findByPk = originals.findByPk;
    fs.existsSync = originals.existsSync;
    fs.unlinkSync = originals.unlinkSync;
    Activity.create = originals.activityCreate;
  }
});

test('status controls appear only for users with edit permission', () => {
  const render = pug.compileFile(path.join(__dirname, '..', 'views', 'citizens', 'index.pug'));
  for (const canEdit of [false, true]) {
    const html = render({
      title: 'Citizens', citizens: [{ id: 5, fullName: 'Test Citizen', status: 'pending' }],
      wards: [], departments: [], query: {}, page: 1, totalPages: 1, totalRecords: 1,
      isAdmin: false, currentUser: { role: 'staff', fullName: 'Test User' },
      currentPath: '/citizens', success: [], error: [],
      can: (module, action) => action === 'canView' || (module === 'citizens' && action === 'canEdit' && canEdit)
    });

    assert.equal(html.includes('/citizens/5/status'), canEdit);
  }
});

test('record detail shows status history and reasons to a Director', () => {
  const html = pug.renderFile(path.join(__dirname, '..', 'views', 'citizens', 'view.pug'), {
    title: 'Citizen Record',
    citizen: { id: 5, fullName: 'Test Citizen', status: 'pending', createdAt: new Date() },
    isAdmin: false, statusHistory: [{
      actorName: 'Director Example', fromStatus: 'resolved', toStatus: 'pending',
      reason: 'Further review needed', createdAt: new Date()
    }],
    currentUser: { role: 'staff', fullName: 'Director Example' }, currentPath: '/citizens/5',
    success: [], error: [], can: (module, action) => action === 'canView'
  });
  assert.match(html, /Director Example/);
  assert.match(html, /Reason: Further review needed/);
});

test('editing a resolved record requires and records a reopening reason', async () => {
      const originals = { transaction: sequelize.transaction, find: Citizen.findByPk, ward: Ward.findByPk, activity: Activity.create };
      const transaction = { LOCK: { UPDATE: 'UPDATE' } };
      let updates = 0;
      const activities = [];
      sequelize.transaction = async callback => callback(transaction);
      Ward.findByPk = async () => ({ id: 1 });
      Citizen.findByPk = async () => ({
        id: 5, status: 'resolved', consentForm: null,
        update: async () => { updates++; }
      });

      Activity.create = async (data, options) => {
        assert.equal(options.transaction, transaction);
        activities.push(data);
      };
      const handler = router.stack.find(layer => layer.route && layer.route.path === '/:id/edit' && layer.route.methods.post).route.stack.slice(-1)[0].handle;
      const req = {
        params: { id: '5' },
        body: { wardId: '1', status: 'pending', statusReason: ' ' },
        session: { user: { id: 1, fullName: 'Director Example' } },
        flash: () => []
      };
      let destination;
      const res = { redirect: url => { destination = url; } };
      const originalError = console.error;
      try {
        console.error = () => {};
        await handler(req, res);
        assert.equal(destination, '/citizens/5/edit');
        assert.equal(updates, 0);
        assert.equal(activities.length, 0);
        req.body.statusReason = 'Needs another review';
        await handler(req, res);
        assert.equal(destination, '/citizens');
        assert.equal(updates, 1);
        assert.equal(activities[0].reason, 'Needs another review');
      } finally {
        console.error = originalError;
        sequelize.transaction = originals.transaction;
        Citizen.findByPk = originals.find;
        Ward.findByPk = originals.ward;
        Activity.create = originals.activity;
      }
});
