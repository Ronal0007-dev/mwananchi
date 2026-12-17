const express = require('express');
const router = express.Router();
const { sequelize, Ward, Citizen } = require('../models');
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
    const result = await sequelize.transaction(async transaction => {
      const ward = await Ward.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!ward) return 'notFound';
      const linkedRecords = await Citizen.count({ where: { wardId: ward.id }, transaction });
      if (linkedRecords) return 'linked';
      await ward.destroy({ transaction });
      return 'deleted';
    });

    if (result === 'notFound') {
      req.flash('error', 'Ward not found.');
    } else if (result === 'linked') {
      req.flash('error', 'Cannot delete this ward while it has linked citizen records. Reassign them first.');
    } else {
      req.flash('success', 'Ward moved to the recycle bin.');
    }
  } catch (err) {
    console.error('Could not delete ward:', err);
    req.flash('error', 'Could not delete ward.');
  }
  res.redirect('/wards');
});

module.exports = router;
