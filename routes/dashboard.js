const express = require('express');
const router = express.Router();
const { Citizen, Department, Ward, DirectorAssignment } = require('../models');
const { isAuthenticated } = require('../middleware/auth');

router.get('/', isAuthenticated, async (req, res, next) => {
  try {
    const [totalCitizens, totalDepartments, totalWards, pending, resolved, recent] = await Promise.all([
      Citizen.count(),
      Department.count(),
      Ward.count(),
      Citizen.count({ where: { status: 'pending' } }),
      Citizen.count({ where: { status: 'resolved' } }),
      Citizen.findAll({ limit: 5, order: [['createdAt', 'DESC']], include: [{ model: Ward }, { model: Department }] })
    ]);
    const assignments = req.session.user.role === 'staff'
      ? await DirectorAssignment.findActiveForSubstitute(req.session.user.id)
      : [];

    res.render('dashboard', {
      title: 'Dashboard',
      stats: { totalCitizens, totalDepartments, totalWards, pending, resolved },
      recent, assignments
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
