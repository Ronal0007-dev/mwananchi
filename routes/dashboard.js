const express = require('express');
const router = express.Router();
const { Citizen, Department, Ward, User } = require('../models');
const { isAuthenticated } = require('../middleware/auth');

router.get('/', isAuthenticated, async (req, res) => {
  const [totalCitizens, totalDepartments, totalWards, pending, resolved, recent] = await Promise.all([
    Citizen.count(),
    Department.count(),
    Ward.count(),
    Citizen.count({ where: { status: 'pending' } }),
    Citizen.count({ where: { status: 'resolved' } }),
    Citizen.findAll({ limit: 5, order: [['createdAt', 'DESC']], include: [{ model: Ward }, { model: Department }] })
  ]);

  res.render('dashboard', {
    title: 'Dashboard',
    stats: { totalCitizens, totalDepartments, totalWards, pending, resolved },
    recent
  });
});

module.exports = router;
