const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { Activity, Citizen } = require('../models');
const { activityContext } = require('../middleware/activity');
const router = require('../routes/activities');

test('record activity preserves the actor and transaction without logging record fields', async () => {
  const original = Activity.create;
  const entries = [];
  Activity.create = async (data, options) => { entries.push({ data, options }); };
  const transaction = {};
  try {
    await new Promise((resolve, reject) => {
      activityContext({ session: { user: { id: 8, fullName: 'Director Example' } } }, {}, () => {
        Citizen.runHooks('afterUpdate', { id: 42, fullName: 'Private Citizen' }, { transaction }).then(resolve, reject);
      });
    });
    assert.deepEqual(entries[0].data, {
      actorId: 8, actorName: 'Director Example', action: 'update', entity: 'citizen', entityId: 42
    });
    assert.equal(entries[0].options.transaction, transaction);
  } finally {
    Activity.create = original;
  }
});

test('full activity page is available only to admins', async () => {
  const original = Activity.findAndCountAll;
  let queries = 0;
  Activity.findAndCountAll = async () => { queries++; return { rows: [], count: 0 }; };
  const app = express();
  app.use((req, res, next) => {
    req.session = { user: { role: req.get('x-role') } };
    req.flash = () => {};
    res.render = () => res.send('activity page');
    next();
  });
  app.use('/activities', router);
  const server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/activities`;
    const director = await fetch(url, { headers: { 'x-role': 'staff' }, redirect: 'manual' });
    assert.equal(director.headers.get('location'), '/dashboard');
    assert.equal(queries, 0);
    const admin = await fetch(url, { headers: { 'x-role': 'admin' } });
    assert.equal(admin.status, 200);
    assert.equal(queries, 1);
  } finally {
    await new Promise(resolve => server.close(resolve));
    Activity.findAndCountAll = original;
  }
});
