const express = require('express');
const router = express.Router();
const { Ward } = require('../models');
const { isAuthenticated, can } = require('../middleware/auth');

router.use(isAuthenticated);

router.get('/', can('wards', 'canView'), async (req, res) => {
  const wards = await Ward.findAll({ order: [['wardName', 'ASC']] });
  res.render('wards/index', { title: 'Wards', wards });
});

router.post('/', can('wards', 'canAdd'), async (req, res) => {
  const wardName = (req.body.wardName || '').trim();
  if (!wardName) {
    req.flash('error', 'Ward name is required.');
    return res.redirect('/wards');
  }

  try {
    await Ward.create({ wardName });
    req.flash('success', 'Ward added successfully.');
  } catch (err) {
    req.flash('error', err.errors ? err.errors[0].message : 'Could not add ward. The ward name may already exist.');
  }
  res.redirect('/wards');
});

router.post('/:id/edit', can('wards', 'canEdit'), async (req, res) => {
  const ward = await Ward.findByPk(req.params.id);
  if (!ward) {
    req.flash('error', 'Ward not found.');
    return res.redirect('/wards');
  }

  const wardName = (req.body.wardName || '').trim();
  if (!wardName) {
    req.flash('error', 'Ward name is required.');
    return res.redirect('/wards');
  }

  try {
    await ward.update({ wardName });
    req.flash('success', 'Ward updated successfully.');
  } catch (err) {
    req.flash('error', err.errors ? err.errors[0].message : 'Could not update ward. The ward name may already exist.');
  }
  res.redirect('/wards');
});

router.post('/:id/delete', can('wards', 'canDelete'), async (req, res) => {
  try {
    const ward = await Ward.findByPk(req.params.id);
    if (!ward) {
      req.flash('error', 'Ward not found.');
      return res.redirect('/wards');
    }

    await ward.destroy();
    req.flash('success', 'Ward deleted.');
  } catch (err) {
    req.flash('error', 'Could not delete ward. It may have linked citizen records.');
  }
  res.redirect('/wards');
});

module.exports = router;
