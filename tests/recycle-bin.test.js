const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const pug = require('pug');
const path = require('node:path');
const { sequelize, Ward, Department, Title, Citizen } = require('../models');
const router = require('../routes/recycle-bin');

test('recycle bin schema upgrade adds only missing columns', async () => {
  const ensureSchema = require('../config/recycle-bin-schema');
  const added = [];
  const db = { getQueryInterface: () => ({
    describeTable: async table => table === 'wards' ? { deletedAt: {} } : {},
    addColumn: async (table, name, definition) => {
      added.push([table, name]);
      assert.equal(definition.allowNull, true);
    }
  }) };
  await ensureSchema(db);
  assert.deepEqual(added, [['departments', 'deletedAt'], ['titles', 'deletedAt'], ['citizens', 'deletedAt']]);
});

test('recycle bin template shows deleted records and restore actions', () => {
  const html = pug.renderFile(path.join(__dirname, '..', 'views', 'recycle-bin', 'index.pug'), {
    title: 'Recycle Bin', currentUser: { role: 'admin', fullName: 'Test Admin' }, currentPath: '/recycle-bin',
    can: () => true, success: [], error: [],
    wards: [{ id: 1, wardName: 'Ward A', deletedAt: new Date() }],
    departments: [], titles: [], citizens: []
  });
  assert.match(html, /Ward A/);
  assert.match(html, /\/recycle-bin\/wards\/1\/restore/);
});

test('only admins can restore, and deleted parents must be restored first', async () => {
  const originals = {
    transaction: sequelize.transaction, citizen: Citizen.findByPk, ward: Ward.findByPk
  };
  const transaction = { LOCK: { UPDATE: 'UPDATE' } };
  let restored = 0;
  let wardAvailable = false;
  sequelize.transaction = async callback => callback(transaction);
  Citizen.findByPk = async () => ({
    deletedAt: new Date(), wardId: 7, departmentId: null, titleId: null,
    restore: async () => { restored++; }
  });
  Ward.findByPk = async () => wardAvailable ? { id: 7 } : null;

  const app = express();
  app.use((req, res, next) => {
    req.session = { user: { role: req.get('x-role') } };
    req.flash = (type, message) => { res.set('x-flash', message); };
    next();
  });
  app.use('/recycle-bin', router);
  const server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/recycle-bin/citizens/5/restore`;
    const post = role => fetch(url, { method: 'POST', headers: { 'x-role': role }, redirect: 'manual' });
    const deniedList = await fetch(`http://127.0.0.1:${server.address().port}/recycle-bin`, {
      headers: { 'x-role': 'staff' }, redirect: 'manual'
    });
    assert.equal(deniedList.headers.get('location'), '/dashboard');
    const denied = await post('staff');
    assert.equal(denied.headers.get('location'), '/dashboard');
    assert.equal(restored, 0);

    const blocked = await post('admin');
    assert.match(blocked.headers.get('x-flash'), /related ward/);
    assert.equal(restored, 0);

    wardAvailable = true;
    const success = await post('admin');
    assert.match(success.headers.get('x-flash'), /restored successfully/);
    assert.equal(restored, 1);
  } finally {
    await new Promise(resolve => server.close(resolve));
    sequelize.transaction = originals.transaction;
    Citizen.findByPk = originals.citizen;
    Ward.findByPk = originals.ward;
  }
});

test('all recoverable models use paranoid deletion', () => {
  for (const model of [Ward, Department, Title, Citizen]) {
    assert.equal(model.options.paranoid, true);
  }
});

test('deleting a citizen keeps the consent file for restoration', async () => {
  const fs = require('node:fs');
  const citizenRouter = require('../routes/citizens');
  const handler = citizenRouter.stack.find(layer => layer.route && layer.route.path === '/:id/delete').route.stack.slice(-1)[0].handle;
  const originalFind = Citizen.findByPk;
  const originalUnlink = fs.unlinkSync;
  let deleted = false;
  Citizen.findByPk = async () => ({
    consentForm: 'consent.pdf',
    destroy: async () => { deleted = true; }
  });
  fs.unlinkSync = () => { throw new Error('Consent file must not be deleted'); };
  try {
    let message;
    await handler(
      { params: { id: '5' }, flash: (type, text) => { message = [type, text]; } },
      { redirect: url => assert.equal(url, '/citizens') }
    );
    assert.equal(deleted, true);
    assert.equal(message[0], 'success');
  } finally {
    Citizen.findByPk = originalFind;
    fs.unlinkSync = originalUnlink;
  }
});

test('new citizen records cannot be assigned to a deleted ward', async () => {
  const citizenRouter = require('../routes/citizens');
  const handler = citizenRouter.stack.find(layer => layer.route && layer.route.path === '/' && layer.route.methods.post).route.stack.slice(-1)[0].handle;
  const originals = { transaction: sequelize.transaction, ward: Ward.findByPk, create: Citizen.create };
  let created = false;
  let message;
  sequelize.transaction = async callback => callback({ LOCK: { UPDATE: 'UPDATE' } });
  Ward.findByPk = async () => null;
  Citizen.create = async () => { created = true; };
  try {
    await handler(
      { body: { wardId: '7' }, session: { user: { id: 1 } }, flash: (type, text) => { message = [type, text]; } },
      { redirect: url => assert.equal(url, '/citizens/new') }
    );
    assert.equal(created, false);
    assert.match(message[1], /ward is no longer available/);
  } finally {
    sequelize.transaction = originals.transaction;
    Ward.findByPk = originals.ward;
    Citizen.create = originals.create;
  }
});

test('departments with active sub-departments or citizens cannot be deleted', async () => {
  const departmentRouter = require('../routes/departments');
  const handler = departmentRouter.stack.find(layer => layer.route && layer.route.path === '/:id/delete').route.stack.slice(-1)[0].handle;
  const originals = { transaction: sequelize.transaction, find: Department.findByPk, titles: Title.count, citizens: Citizen.count };
  let titleCount = 1;
  let citizenCount = 0;
  let deleted = 0;
  let message;
  sequelize.transaction = async callback => callback({ LOCK: { UPDATE: 'UPDATE' } });
  Department.findByPk = async () => ({ id: 2, destroy: async () => { deleted++; } });
  Title.count = async () => titleCount;
  Citizen.count = async () => citizenCount;
  const req = { params: { id: '2' }, flash: (type, text) => { message = [type, text]; } };
  const res = { redirect: url => assert.equal(url, '/departments') };
  try {
    await handler(req, res);
    assert.equal(message[0], 'error');
    titleCount = 0;
    citizenCount = 1;
    await handler(req, res);
    assert.equal(message[0], 'error');
    assert.equal(deleted, 0);
    citizenCount = 0;
    await handler(req, res);
    assert.equal(deleted, 1);
    assert.equal(message[0], 'success');
  } finally {
    sequelize.transaction = originals.transaction;
    Department.findByPk = originals.find;
    Title.count = originals.titles;
    Citizen.count = originals.citizens;
  }
});
