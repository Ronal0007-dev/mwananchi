const express = require('express');
const router = express.Router();
const { Op } = require('sequelize');
const { Citizen, Ward, Department, Title, User } = require('../models');
const { isAuthenticated, can } = require('../middleware/auth');

router.use(isAuthenticated);

const PAGE_SIZE = 20;

function buildWhere(query) {
  const where = {};
  const { q, wardId, departmentId, status } = query;

  if (q) {
    where[Op.or] = [
      { fullName: { [Op.like]: `%${q}%` } },
      { phoneNumber: { [Op.like]: `%${q}%` } }
    ];
  }
  if (wardId) where.wardId = wardId;
  if (departmentId) where.departmentId = departmentId;
  if (status) where.status = status;

  return where;
}

// LIST + search/filter + pagination
router.get('/', can('citizens', 'canView'), async (req, res) => {
  const page = Math.max(parseInt(req.query.page) || 1, 1);
  const where = buildWhere(req.query);

  const { rows: citizens, count } = await Citizen.findAndCountAll({
    where,
    include: [
      { model: Ward },
      { model: Department },
      { model: Title }
    ],
    order: [['createdAt', 'DESC']],
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE
  });

  const wards = await Ward.findAll({ order: [['wardName', 'ASC']] });
  const departments = await Department.findAll({ order: [['departmentName', 'ASC']] });

  res.render('citizens/index', {
    title: 'Mwananchi+',
    citizens,
    wards,
    departments,
    query: req.query,
    page,
    totalPages: Math.ceil(count / PAGE_SIZE),
    totalRecords: count
  });
});

// PRINT view (filtered list, printable)
router.get('/print', can('citizens', 'canPrint'), async (req, res) => {
  const where = buildWhere(req.query);
  const citizens = await Citizen.findAll({
    where,
    include: [{ model: Ward }, { model: Department }, { model: Title }],
    order: [['createdAt', 'DESC']]
  });
  res.render('citizens/print', { title: 'Print Citizens List', citizens, query: req.query, printedAt: new Date() });
});

// NEW form
router.get('/new', can('citizens', 'canAdd'), async (req, res) => {
  const wards = await Ward.findAll({ order: [['wardName', 'ASC']] });
  const departments = await Department.findAll({ include: [Title], order: [['departmentName', 'ASC']] });
  res.render('citizens/form', { title: 'Add Citizen Record', wards, departments, citizen: {}, formAction: '/citizens' });
});

// CREATE
router.post('/', can('citizens', 'canAdd'), async (req, res) => {
  try {
    const { fullName, phoneNumber, wardId, streetName, complaint, departmentId, titleId } = req.body;
    await Citizen.create({
      fullName, phoneNumber, wardId, streetName, complaint,
      departmentId: departmentId || null,
      titleId: titleId || null,
      createdById: req.session.user.id
    });
    req.flash('success', 'Citizen record added successfully.');
    res.redirect('/citizens');
  } catch (err) {
    req.flash('error', err.errors ? err.errors[0].message : 'Could not add citizen record.');
    res.redirect('/citizens/new');
  }
});

// EDIT form
router.get('/:id/edit', can('citizens', 'canEdit'), async (req, res) => {
  const citizen = await Citizen.findByPk(req.params.id);
  if (!citizen) {
    req.flash('error', 'Citizen record not found.');
    return res.redirect('/citizens');
  }
  const wards = await Ward.findAll({ order: [['wardName', 'ASC']] });
  const departments = await Department.findAll({ include: [Title], order: [['departmentName', 'ASC']] });
  res.render('citizens/form', {
    title: 'Edit Citizen Record',
    wards, departments, citizen,
    formAction: `/citizens/${citizen.id}/edit`
  });
});

// UPDATE
router.post('/:id/edit', can('citizens', 'canEdit'), async (req, res) => {
  try {
    const { fullName, phoneNumber, wardId, streetName, complaint, departmentId, titleId, status } = req.body;
    await Citizen.update({
      fullName, phoneNumber, wardId, streetName, complaint,
      departmentId: departmentId || null,
      titleId: titleId || null,
      status: status || 'pending'
    }, { where: { id: req.params.id } });
    req.flash('success', 'Citizen record updated successfully.');
  } catch (err) {
    req.flash('error', 'Could not update citizen record.');
  }
  res.redirect('/citizens');
});

// PRINT single citizen record
router.get('/:id/print', can('citizens', 'canPrint'), async (req, res) => {
  const citizen = await Citizen.findByPk(req.params.id, {
    include: [{ model: Ward }, { model: Department }, { model: Title }, { model: User, as: 'createdBy' }]
  });
  if (!citizen) {
    req.flash('error', 'Citizen record not found.');
    return res.redirect('/citizens');
  }
  res.render('citizens/print-single', { title: 'Print Citizen Record', citizen, printedAt: new Date() });
});

// VIEW single (for print single record)
router.get('/:id', can('citizens', 'canView'), async (req, res) => {
  const citizen = await Citizen.findByPk(req.params.id, {
    include: [{ model: Ward }, { model: Department }, { model: Title }, { model: User, as: 'createdBy' }]
  });
  if (!citizen) {
    req.flash('error', 'Citizen record not found.');
    return res.redirect('/citizens');
  }
  res.render('citizens/view', { title: 'Citizen Record', citizen });
});

// DELETE
router.post('/:id/delete', can('citizens', 'canDelete'), async (req, res) => {
  try {
    await Citizen.destroy({ where: { id: req.params.id } });
    req.flash('success', 'Citizen record deleted.');
  } catch (err) {
    req.flash('error', 'Could not delete citizen record.');
  }
  res.redirect('/citizens');
});

module.exports = router;
