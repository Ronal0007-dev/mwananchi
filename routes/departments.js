const express = require('express');
const router = express.Router();
const { sequelize, Department, Title, Citizen } = require('../models');
const { isAuthenticated, can } = require('../middleware/auth');

router.use(isAuthenticated);

// LIST departments + their titles
router.get('/', can('departments', 'canView'), async (req, res) => {
  const departments = await Department.findAll({
    include: [{ model: Title }],
    order: [['departmentName', 'ASC']]
  });
  res.render('departments/index', { title: 'Departments', departments });
});

// CREATE department
router.post('/', can('departments', 'canAdd'), async (req, res) => {
  try {
    const { departmentName, description } = req.body;
    await Department.create({ departmentName, description });
    req.flash('success', 'Department added successfully.');
  } catch (err) {
    req.flash('error', err.errors ? err.errors[0].message : 'Could not add department.');
  }
  res.redirect('/departments');
});

// UPDATE department
router.post('/:id/edit', can('departments', 'canEdit'), async (req, res) => {
  try {
    const { departmentName, description } = req.body;
    const department = await Department.findByPk(req.params.id);
    if (!department) { req.flash('error', 'Department not found.'); return res.redirect('/departments'); }
    await department.update({ departmentName, description });
    req.flash('success', 'Department updated successfully.');
  } catch (err) {
    req.flash('error', 'Could not update department.');
  }
  res.redirect('/departments');
});

// DELETE department
router.post('/:id/delete', can('departments', 'canDelete'), async (req, res) => {
  try {
    const result = await sequelize.transaction(async transaction => {
      const department = await Department.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!department) return 'notFound';
      const [titles, citizens] = await Promise.all([
        Title.count({ where: { departmentId: department.id }, transaction }),
        Citizen.count({ where: { departmentId: department.id }, transaction })
      ]);
      if (titles || citizens) return 'linked';
      await department.destroy({ transaction });
      return 'deleted';
    });
    if (result === 'notFound') req.flash('error', 'Department not found.');
    else if (result === 'linked') req.flash('error', 'Cannot delete this department while it has active sub-departments or citizen records. Reassign or delete them first.');
    else req.flash('success', 'Department moved to the recycle bin.');
  } catch (err) {
    console.error('Could not delete department:', err);
    req.flash('error', 'Could not delete department.');
  }
  res.redirect('/departments');
});

// CREATE title (sub-department)
router.post('/:id/titles', can('departments', 'canAdd'), async (req, res) => {
  try {
    const { titleName } = req.body;
    const created = await sequelize.transaction(async transaction => {
      const department = await Department.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!department) return false;
      await Title.create({ titleName, departmentId: department.id }, { transaction });
      return true;
    });
    if (!created) {
      req.flash('error', 'Department not found.');
      return res.redirect('/departments');
    }
    req.flash('success', 'Title added successfully.');
  } catch (err) {
    req.flash('error', err.errors ? err.errors[0].message : 'Could not add title.');
  }
  res.redirect('/departments');
});

// UPDATE title
router.post('/titles/:titleId/edit', can('departments', 'canEdit'), async (req, res) => {
  try {
    const { titleName } = req.body;
    const title = await Title.findByPk(req.params.titleId);
    if (!title) { req.flash('error', 'Title not found.'); return res.redirect('/departments'); }
    await title.update({ titleName });
    req.flash('success', 'Title updated successfully.');
  } catch (err) {
    req.flash('error', 'Could not update title.');
  }
  res.redirect('/departments');
});

// DELETE title
router.post('/titles/:titleId/delete', can('departments', 'canDelete'), async (req, res) => {
  try {
    const result = await sequelize.transaction(async transaction => {
      const title = await Title.findByPk(req.params.titleId, { transaction, lock: transaction.LOCK.UPDATE });
      if (!title) return 'notFound';
      const citizens = await Citizen.count({ where: { titleId: title.id }, transaction });
      if (citizens) return 'linked';
      await title.destroy({ transaction });
      return 'deleted';
    });
    if (result === 'notFound') req.flash('error', 'Title not found.');
    else if (result === 'linked') req.flash('error', 'Cannot delete this sub-department while it has active citizen records. Reassign them first.');
    else req.flash('success', 'Sub-department moved to the recycle bin.');
  } catch (err) {
    console.error('Could not delete sub-department:', err);
    req.flash('error', 'Could not delete sub-department.');
  }
  res.redirect('/departments');
});

// AJAX: get titles for a department (used by citizen form cascading dropdown)
router.get('/:id/titles.json', async (req, res) => {
  const titles = await Title.findAll({ where: { departmentId: req.params.id }, order: [['titleName', 'ASC']] });
  res.json(titles);
});

module.exports = router;
