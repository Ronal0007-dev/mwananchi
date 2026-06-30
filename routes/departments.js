const express = require('express');
const router = express.Router();
const { Department, Title, Citizen } = require('../models');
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
    await Department.update({ departmentName, description }, { where: { id: req.params.id } });
    req.flash('success', 'Department updated successfully.');
  } catch (err) {
    req.flash('error', 'Could not update department.');
  }
  res.redirect('/departments');
});

// DELETE department
router.post('/:id/delete', can('departments', 'canDelete'), async (req, res) => {
  try {
    await Department.destroy({ where: { id: req.params.id } });
    req.flash('success', 'Department deleted.');
  } catch (err) {
    req.flash('error', 'Could not delete department. It may have linked records.');
  }
  res.redirect('/departments');
});

// CREATE title (sub-department)
router.post('/:id/titles', can('departments', 'canAdd'), async (req, res) => {
  try {
    const { titleName } = req.body;
    await Title.create({ titleName, departmentId: req.params.id });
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
    await Title.update({ titleName }, { where: { id: req.params.titleId } });
    req.flash('success', 'Title updated successfully.');
  } catch (err) {
    req.flash('error', 'Could not update title.');
  }
  res.redirect('/departments');
});

// DELETE title
router.post('/titles/:titleId/delete', can('departments', 'canDelete'), async (req, res) => {
  try {
    await Title.destroy({ where: { id: req.params.titleId } });
    req.flash('success', 'Title deleted.');
  } catch (err) {
    req.flash('error', 'Could not delete title.');
  }
  res.redirect('/departments');
});

// AJAX: get titles for a department (used by citizen form cascading dropdown)
router.get('/:id/titles.json', async (req, res) => {
  const titles = await Title.findAll({ where: { departmentId: req.params.id }, order: [['titleName', 'ASC']] });
  res.json(titles);
});

module.exports = router;
