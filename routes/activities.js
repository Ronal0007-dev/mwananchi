const express = require('express');
const { Activity } = require('../models');
const { isAuthenticated, isAdmin } = require('../middleware/auth');
const router = express.Router();

router.use(isAuthenticated, isAdmin);

router.get('/', async (req, res, next) => {
  try {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const { rows: activities, count } = await Activity.findAndCountAll({
      order: [['createdAt', 'DESC'], ['id', 'DESC']], limit: 50, offset: (page - 1) * 50
    });
    res.render('activities/index', { title: 'User Activity', activities, page, totalPages: Math.ceil(count / 50) });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
