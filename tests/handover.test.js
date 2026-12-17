const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const pug = require('pug');
const path = require('path');
const { Op } = require('sequelize');
const { sequelize, User, Citizen, Activity, DirectorAssignment } = require('../models');
const router = require('../routes/handover');

test('assignments are admin-managed and handover respects director permissions', async () => {
  const originals = {
    transaction: sequelize.transaction,
    userFindByPk: User.findByPk,
    assignmentFindOne: DirectorAssignment.findOne,
    assignmentFindByPk: DirectorAssignment.findByPk,
    assignmentCreate: DirectorAssignment.create,
    activeAssignments: DirectorAssignment.findActiveForSubstitute,
    citizens: Citizen.findAndCountAll,
    activities: Activity.findAll
  };
  const transaction = { LOCK: { UPDATE: 'UPDATE' } };
  const users = {
    1: { id: 1, role: 'staff', isActive: true, fullName: 'Absent Director' },
    2: { id: 2, role: 'staff', isActive: true, fullName: 'Substitute Director' },
    3: { id: 3, role: 'staff', isActive: false, fullName: 'Inactive Director' }
  };
  let assignment = null;
  let citizenQueries = 0;
  let activityQueries = 0;
  sequelize.transaction = async callback => callback(transaction);
  User.findByPk = async (id, options) => {
    assert.equal(options.lock, 'UPDATE');
    return users[id] || null;
  };
  DirectorAssignment.findOne = async () => assignment && !assignment.endedAt ? assignment : null;
  DirectorAssignment.create = async (data, options) => {
    assert.equal(options.transaction, transaction);
    assignment = {
      ...data, id: 10, endedAt: null, absentDirector: users[data.absentDirectorId],
      async update(values) { Object.assign(this, values); }
    };
    return assignment;
  };
  DirectorAssignment.findByPk = async id => assignment && String(assignment.id) === id ? assignment : null;
  DirectorAssignment.findActiveForSubstitute = async id =>
    assignment && !assignment.endedAt && assignment.substituteDirectorId === id ? [assignment] : [];
  Citizen.findAndCountAll = async options => {
    citizenQueries++;
    assert.deepEqual(options.where.status[Op.in], ['pending', 'in_progress']);
    return { rows: [{ id: 7, fullName: 'Example Citizen', status: 'pending', updatedAt: new Date() }], count: 1 };
  };
  Activity.findAll = async options => {
    activityQueries++;
    assert.deepEqual(options.where.actorId[Op.in], [1]);
    assert.equal(options.where.action, 'status_change');
    assert.equal(options.where.entity, 'citizen');
    assert.equal(options.include[0].required, true);
    return [{
      actorName: 'Absent Director', fromStatus: 'resolved', toStatus: 'pending', reason: 'Follow up',
      createdAt: new Date(), citizen: { id: 7, fullName: 'Example Citizen', status: 'pending' }
    }];
  };

  const app = express();
  app.use(express.urlencoded({ extended: true }));
  app.use((req, res, next) => {
    req.session = { user: {
      id: Number(req.get('x-user') || 2), role: req.get('x-role') || 'staff',
      permissions: { citizens: { canView: req.get('x-view') === 'yes' } }
    } };
    req.flash = (type, message) => { if (message) res.set('x-flash', message); };
    res.render = (view, data) => res.json({ view, ...data });
    next();
  });
  app.use('/handover', router);
  const server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  const url = `http://127.0.0.1:${server.address().port}/handover`;
  const post = (suffix, body, role = 'admin') => fetch(url + suffix, {
    method: 'POST', redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-role': role },
    body: new URLSearchParams(body)
  });
  const get = (user, canView) => fetch(url, { headers: { 'x-user': String(user), 'x-view': canView ? 'yes' : 'no' } });

  try {
    let response = await post('', { absentDirectorId: '1', substituteDirectorId: '2' }, 'staff');
    assert.equal(response.headers.get('location'), '/dashboard');
    assert.equal(assignment, null);
    response = await post('', { absentDirectorId: '1', substituteDirectorId: '1' });
    assert.match(response.headers.get('x-flash'), /different directors/);
    response = await post('', { absentDirectorId: '1', substituteDirectorId: '3' });
    assert.match(response.headers.get('x-flash'), /active director/);
    assert.equal(assignment, null);
    response = await post('', { absentDirectorId: '1', substituteDirectorId: '2' });
    assert.match(response.headers.get('x-flash'), /created/);
    response = await post('', { absentDirectorId: '1', substituteDirectorId: '2' });
    assert.match(response.headers.get('x-flash'), /already has/);

    let data = await (await get(3, true)).json();
    assert.equal(data.assignments.length, 0);
    data = await (await get(2, false)).json();
    assert.equal(data.assignments.length, 1);
    assert.equal(data.citizens.length, 0);
    assert.equal(data.changes.length, 0);
    assert.equal(citizenQueries, 0);
    assert.equal(activityQueries, 0);

    data = await (await get(2, true)).json();
    assert.equal(data.citizens[0].id, 7);
    assert.equal(data.changes[0].reason, 'Follow up');
    assert.equal(citizenQueries, 1);
    assert.equal(activityQueries, 1);
    const html = pug.renderFile(path.join(__dirname, '..', 'views', 'handover', 'index.pug'), {
      ...data, currentUser: { role: 'staff', fullName: 'Substitute Director' },
      currentPath: '/handover', success: [], error: [], can: () => true
    });
    assert.match(html, /Example Citizen/);
    assert.match(html, /Follow up/);

    response = await post('/10/end', {}, 'staff');
    assert.equal(response.headers.get('location'), '/dashboard');
    assert.equal(assignment.endedAt, null);
    response = await post('/10/end', {});
    assert.match(response.headers.get('x-flash'), /ended/);
    data = await (await get(2, true)).json();
    assert.equal(data.assignments.length, 0);
    assert.equal(citizenQueries, 1);
    assert.equal(activityQueries, 1);

    response = await post('', { absentDirectorId: '3', substituteDirectorId: '2' });
    assert.match(response.headers.get('x-flash'), /created/);
    assert.equal(assignment.absentDirectorId, 3);
  } finally {
    await new Promise(resolve => server.close(resolve));
    sequelize.transaction = originals.transaction;
    User.findByPk = originals.userFindByPk;
    DirectorAssignment.findOne = originals.assignmentFindOne;
    DirectorAssignment.findByPk = originals.assignmentFindByPk;
    DirectorAssignment.create = originals.assignmentCreate;
    DirectorAssignment.findActiveForSubstitute = originals.activeAssignments;
    Citizen.findAndCountAll = originals.citizens;
    Activity.findAll = originals.activities;
  }
});

test('active handovers do not require the absent director to be active', async () => {
  const original = DirectorAssignment.findAll;
  DirectorAssignment.findAll = async options => {
    assert.equal(options.where.substituteDirectorId, 2);
    assert.equal(options.where.endedAt, null);
    assert.deepEqual(options.include[0].where, { role: 'staff' });
    assert.deepEqual(options.include[1].where, { role: 'staff', isActive: true });
    return [];
  };
  try {
    await DirectorAssignment.findActiveForSubstitute(2);
  } finally {
    DirectorAssignment.findAll = original;
  }
});
