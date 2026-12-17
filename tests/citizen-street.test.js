const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const pug = require('pug');
const { sequelize, Citizen, Ward } = require('../models');
const router = require('../routes/citizens');
const ensureOptionalStreetSchema = require('../config/optional-street-schema');

test('street schema upgrade changes only a non-nullable column', async () => {
  let allowNull = false;
  const changes = [];
  const db = { getQueryInterface: () => ({
    describeTable: async () => ({ streetName: { allowNull } }),
    changeColumn: async (table, column, definition) => {
      changes.push([table, column, definition.allowNull]);
    }
  }) };
  await ensureOptionalStreetSchema(db);
  allowNull = true;
  await ensureOptionalStreetSchema(db);
  assert.deepEqual(changes, [['citizens', 'streetName', true]]);
});

test('citizen form allows an empty street name', () => {
  const html = pug.renderFile(path.join(__dirname, '..', 'views', 'citizens', 'form.pug'), {
    title: 'Add Citizen', citizen: {}, wards: [], departments: [], formAction: '/citizens',
    currentUser: { role: 'admin', fullName: 'Test Admin' }, currentPath: '/citizens',
    can: () => true, success: [], error: []
  });
  const input = html.match(/<input[^>]*name="streetName"[^>]*>/);
  assert.ok(input);
  assert.doesNotMatch(input[0], /\brequired\b/);
});

test('creating and editing citizens accepts an omitted street', async () => {
  const originals = { transaction: sequelize.transaction, ward: Ward.findByPk, create: Citizen.create, find: Citizen.findByPk };
  const transaction = { LOCK: { UPDATE: 'UPDATE' } };
  let created;
  let updated;
  sequelize.transaction = async callback => callback(transaction);
  Ward.findByPk = async () => ({ id: 1 });
  Citizen.create = async data => { created = data; };
  Citizen.findByPk = async () => ({
    status: 'pending', consentForm: null,
    update: async data => { updated = data; }
  });
  const findHandler = (route, method) => router.stack.find(layer => layer.route && layer.route.path === route && layer.route.methods[method]).route.stack.slice(-1)[0].handle;
  const res = { redirect: url => assert.equal(url, '/citizens') };
  const flash = () => [];
  try {
    await findHandler('/', 'post')({
      body: { fullName: 'Test', phoneNumber: '123', wardId: '1' },
      session: { user: { id: 1 } }, flash
    }, res);
    assert.equal(created.streetName, null);

    await findHandler('/:id/edit', 'post')({
      params: { id: '1' }, body: { fullName: 'Test', phoneNumber: '123', wardId: '1', streetName: '', status: 'pending' },
      session: { user: { id: 1 } }, flash
    }, res);
    assert.equal(updated.streetName, null);
    assert.equal(Citizen.rawAttributes.streetName.allowNull, true);
  } finally {
    sequelize.transaction = originals.transaction;
    Ward.findByPk = originals.ward;
    Citizen.create = originals.create;
    Citizen.findByPk = originals.find;
  }
});
