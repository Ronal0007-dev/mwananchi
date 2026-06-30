const express = require('express');
const router = express.Router();
const { User, Permission } = require('../models');
const { isAuthenticated, isAdmin } = require('../middleware/auth');

router.use(isAuthenticated, isAdmin);

const MODULES = ['citizens', 'departments', 'users'];
const ACTIONS = ['canAdd', 'canEdit', 'canDelete', 'canView', 'canPrint'];

router.get('/', async (req, res) => {
  const users = await User.findAll({ order: [['fullName', 'ASC']] });
  res.render('users/index', { title: 'Manage Users', users });
});

router.get('/new', (req, res) => {
  res.render('users/form', { title: 'Add User', user: {}, permissions: {}, modules: MODULES, actions: ACTIONS, formAction: '/users' });
});

router.post('/', async (req, res) => {
  try {
    const { fullName, username, email, phoneNumber, password, role } = req.body;

    if (!phoneNumber || !phoneNumber.trim()) {
      req.flash('error', 'Phone number is required — it doubles as the password reset key.');
      return res.redirect('/users/new');
    }

    // Password defaults to the phone number on file when left blank.
    const finalPassword = (password && password.trim()) ? password : phoneNumber;

    const user = await User.create({
      fullName, username, email: email || null, phoneNumber,
      password: finalPassword, role: role || 'staff'
    });

    if (user.role === 'staff') {
      for (const mod of MODULES) {
        await Permission.create({
          userId: user.id,
          module: mod,
          canAdd: !!req.body[`${mod}_canAdd`],
          canEdit: !!req.body[`${mod}_canEdit`],
          canDelete: !!req.body[`${mod}_canDelete`],
          canView: !!req.body[`${mod}_canView`],
          canPrint: !!req.body[`${mod}_canPrint`]
        });
      }
    }

    req.flash('success', `User created successfully.${!password ? ' Default password is their phone number.' : ''}`);
    res.redirect('/users');
  } catch (err) {
    req.flash('error', err.errors ? err.errors[0].message : 'Could not create user.');
    res.redirect('/users/new');
  }
});

router.get('/:id/edit', async (req, res) => {
  const user = await User.findByPk(req.params.id);
  if (!user) {
    req.flash('error', 'User not found.');
    return res.redirect('/users');
  }
  if (user.isSuperAdmin) {
    req.flash('error', 'The super administrator account cannot be edited.');
    return res.redirect('/users');
  }
  const permRows = await Permission.findAll({ where: { userId: user.id } });
  const permissions = {};
  permRows.forEach(p => { permissions[p.module] = p; });

  res.render('users/form', {
    title: 'Edit User', user, permissions, modules: MODULES, actions: ACTIONS, formAction: `/users/${user.id}/edit`
  });
});

router.post('/:id/edit', async (req, res) => {
  try {
    const user = await User.findByPk(req.params.id);
    if (!user) {
      req.flash('error', 'User not found.');
      return res.redirect('/users');
    }
    if (user.isSuperAdmin) {
      req.flash('error', 'The super administrator account cannot be edited.');
      return res.redirect('/users');
    }

    const { fullName, username, email, phoneNumber, password, role, isActive } = req.body;
    const updateData = { fullName, username, email: email || null, phoneNumber, role, isActive: !!isActive };
    if (password && password.trim() !== '') {
      updateData.password = password;
    }
    await user.update(updateData);

    // Refresh permissions
    await Permission.destroy({ where: { userId: user.id } });
    if (user.role === 'staff') {
      for (const mod of MODULES) {
        await Permission.create({
          userId: user.id,
          module: mod,
          canAdd: !!req.body[`${mod}_canAdd`],
          canEdit: !!req.body[`${mod}_canEdit`],
          canDelete: !!req.body[`${mod}_canDelete`],
          canView: !!req.body[`${mod}_canView`],
          canPrint: !!req.body[`${mod}_canPrint`]
        });
      }
    }

    req.flash('success', 'User updated successfully.');
    res.redirect('/users');
  } catch (err) {
    req.flash('error', 'Could not update user.');
    res.redirect(`/users/${req.params.id}/edit`);
  }
});

router.post('/:id/delete', async (req, res) => {
  try {
    const user = await User.findByPk(req.params.id);
    if (!user) {
      req.flash('error', 'User not found.');
      return res.redirect('/users');
    }
    if (user.isSuperAdmin) {
      req.flash('error', 'The super administrator account cannot be deleted.');
      return res.redirect('/users');
    }
    if (parseInt(req.params.id) === req.session.user.id) {
      req.flash('error', 'You cannot delete your own account.');
      return res.redirect('/users');
    }
    await user.destroy();
    req.flash('success', 'User deleted.');
  } catch (err) {
    req.flash('error', 'Could not delete user.');
  }
  res.redirect('/users');
});

module.exports = router;
