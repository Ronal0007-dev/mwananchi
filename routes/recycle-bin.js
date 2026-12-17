const express = require('express');
const { Op } = require('sequelize');
const { sequelize, Ward, Department, Title, Citizen } = require('../models');
const { isAuthenticated, isAdmin } = require('../middleware/auth');

const router = express.Router();
const types = {
  wards: Ward,
  departments: Department,
  titles: Title,
  citizens: Citizen
};

router.use(isAuthenticated, isAdmin);

router.get('/', async (req, res, next) => {
  try {
    const options = { paranoid: false, where: { deletedAt: { [Op.ne]: null } }, order: [['deletedAt', 'DESC']] };
    const [wards, departments, titles, citizens] = await Promise.all([
      Ward.findAll(options),
      Department.findAll(options),
      Title.findAll({ ...options, include: [{ model: Department, paranoid: false }] }),
      Citizen.findAll({ ...options, include: [{ model: Ward, paranoid: false }] })
    ]);
    res.render('recycle-bin/index', { title: 'Recycle Bin', wards, departments, titles, citizens });
  } catch (err) {
    next(err);
  }
});

router.post('/:type/:id/restore', async (req, res) => {
  const { type, id } = req.params;
  if (!Object.prototype.hasOwnProperty.call(types, type) || !/^[1-9]\d*$/.test(id)) {
    req.flash('error', 'Invalid recycle bin item.');
    return res.redirect('/recycle-bin');
  }

  try {
    const result = await sequelize.transaction(async transaction => {
      const Model = types[type];
      const item = await Model.findByPk(id, { paranoid: false, transaction, lock: transaction.LOCK.UPDATE });
      if (!item || !item.deletedAt) return 'notFound';

      const lock = { transaction, lock: transaction.LOCK.UPDATE };
      if (type === 'titles' && !await Department.findByPk(item.departmentId, lock)) return 'department';
      if (type === 'citizens') {
        if (!await Ward.findByPk(item.wardId, lock)) return 'ward';
        if (item.departmentId && !await Department.findByPk(item.departmentId, lock)) return 'department';
        if (item.titleId && !await Title.findByPk(item.titleId, lock)) return 'title';
      }

      await item.restore({ transaction });
      return 'restored';
    });

    if (result === 'notFound') req.flash('error', 'Deleted item not found.');
    else if (result === 'ward') req.flash('error', 'Restore the related ward before restoring this citizen record.');
    else if (result === 'department') req.flash('error', 'Restore the related department first.');
    else if (result === 'title') req.flash('error', 'Restore the related sub-department before restoring this citizen record.');
    else req.flash('success', 'Item restored successfully.');
  } catch (err) {
    console.error('Could not restore recycle bin item:', err);
    req.flash('error', 'Could not restore item. Check for conflicting records and try again.');
  }
  res.redirect('/recycle-bin');
});

module.exports = router;
