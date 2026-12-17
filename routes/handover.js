const express = require('express');
const { Op } = require('sequelize');
const { sequelize, User, Citizen, Activity, DirectorAssignment } = require('../models');
const { isAuthenticated, isAdmin } = require('../middleware/auth');

const router = express.Router();
const PAGE_SIZE = 20;

router.use(isAuthenticated);

router.get('/', async (req, res, next) => {
  try {
    if (req.session.user.role === 'admin') {
      const [directors, assignments] = await Promise.all([
        User.findAll({ where: { role: 'staff' }, attributes: ['id', 'fullName', 'isActive'], order: [['fullName', 'ASC']] }),
        DirectorAssignment.findAll({
          where: { endedAt: null },
          include: [
            { model: User, as: 'absentDirector', attributes: ['id', 'fullName'] },
            { model: User, as: 'substituteDirector', attributes: ['id', 'fullName'] }
          ],
          order: [['createdAt', 'DESC']]
        })
      ]);
      return res.render('handover/admin', { title: 'Director Assignments', directors, assignments });
    }

    const assignments = await DirectorAssignment.findActiveForSubstitute(req.session.user.id);
    const permissions = req.session.user.permissions || {};
    const canView = !!(permissions.citizens && permissions.citizens.canView);
    let citizens = [];
    let changes = [];
    let count = 0;
    const parsedPage = Number(req.query.page);
    const page = Number.isSafeInteger(parsedPage) && parsedPage > 0 ? Math.min(parsedPage, 1000000) : 1;
    if (assignments.length && canView) {
      const absentIds = assignments.map(assignment => assignment.absentDirectorId);
      const [outstanding, recentChanges] = await Promise.all([
        Citizen.findAndCountAll({
          where: { status: { [Op.in]: ['pending', 'in_progress'] } },
          attributes: ['id', 'fullName', 'status', 'updatedAt'],
          order: [['updatedAt', 'DESC'], ['id', 'DESC']],
          limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE
        }),
        Activity.findAll({
          where: { actorId: { [Op.in]: absentIds }, action: 'status_change', entity: 'citizen' },
          attributes: ['actorName', 'fromStatus', 'toStatus', 'reason', 'createdAt'],
          include: [{ model: Citizen, as: 'citizen', attributes: ['id', 'fullName', 'status'], required: true }],
          order: [['createdAt', 'DESC'], ['id', 'DESC']],
          limit: 20
        })
      ]);
      citizens = outstanding.rows;
      count = outstanding.count;
      changes = recentChanges;
    }
    res.render('handover/index', {
      title: 'Director Handover', assignments, canView, citizens, changes,
      page, totalPages: Math.ceil(count / PAGE_SIZE)
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', isAdmin, async (req, res, next) => {
  const { absentDirectorId, substituteDirectorId } = req.body;
  const ids = [absentDirectorId, substituteDirectorId].map(value =>
    typeof value === 'string' && /^[1-9]\d*$/.test(value) ? Number(value) : NaN
  );
  if (ids.some(id => !Number.isSafeInteger(id)) || ids[0] === ids[1]) {
    req.flash('error', 'Choose two different directors.');
    return res.redirect('/handover');
  }

  try {
    const result = await sequelize.transaction(async transaction => {
      const directors = {};
      for (const id of [...ids].sort((a, b) => a - b)) {
        directors[id] = await User.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
      }
      const absent = directors[ids[0]];
      const substitute = directors[ids[1]];
      if (!absent || absent.role !== 'staff' || !substitute || substitute.role !== 'staff' || !substitute.isActive) return 'invalid';
      const existing = await DirectorAssignment.findOne({
        where: { absentDirectorId: ids[0], endedAt: null }, transaction
      });
      if (existing) return 'existing';
      await DirectorAssignment.create({ absentDirectorId: ids[0], substituteDirectorId: ids[1] }, { transaction });
      return 'created';
    });
    if (result === 'invalid') req.flash('error', 'Choose a director and an active director as substitute.');
    else if (result === 'existing') req.flash('error', 'This director already has an active substitute assignment.');
    else req.flash('success', 'Director assignment created.');
    res.redirect('/handover');
  } catch (err) {
    next(err);
  }
});

router.post('/:id/end', isAdmin, async (req, res, next) => {
  if (!/^[1-9]\d*$/.test(req.params.id)) {
    req.flash('error', 'Invalid assignment.');
    return res.redirect('/handover');
  }
  try {
    const ended = await sequelize.transaction(async transaction => {
      const assignment = await DirectorAssignment.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!assignment || assignment.endedAt) return false;
      await assignment.update({ endedAt: new Date() }, { transaction });
      return true;
    });
    req.flash(ended ? 'success' : 'error', ended ? 'Director assignment ended.' : 'Active assignment not found.');
    res.redirect('/handover');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
