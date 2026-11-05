const express = require('express');
const router  = express.Router();
const { User, Permission } = require('../models');
const { isAuthenticated, isAdmin } = require('../middleware/auth');

router.use(isAuthenticated, isAdmin);

const MODULES = ['citizens', 'departments', 'wards', 'users'];
const ACTIONS  = ['canAdd', 'canEdit', 'canDelete', 'canView', 'canPrint'];

/* ---- LIST ---- */
router.get('/', async (req, res) => {
  const users = await User.findAll({ order: [['fullName', 'ASC']] });
  res.render('users/index', { title: 'Manage Users', users });
});

/* ---- NEW FORM ---- */
router.get('/new', (req, res) => {
  res.render('users/form', {
    title: 'Add User', user: {}, permissions: {},
    modules: MODULES, actions: ACTIONS, formAction: '/users'
  });
});

/* ---- CREATE ---- */
router.post('/', async (req, res) => {
  try {
    const { fullName, username, email, phoneNumber, password, role } = req.body;
    if (!phoneNumber || !phoneNumber.trim()) {
      req.flash('error', 'Phone number is required — it is also used as the default password.');
      return res.redirect('/users/new');
    }
    const finalPassword = (password && password.trim()) ? password : phoneNumber;
    const user = await User.create({
      fullName, username, email: email || null,
      phoneNumber, password: finalPassword, role: role || 'staff'
    });
    if (user.role === 'staff') {
      for (const mod of MODULES) {
        await Permission.create({
          userId: user.id, module: mod,
          canAdd:    !!req.body[`${mod}_canAdd`],
          canEdit:   !!req.body[`${mod}_canEdit`],
          canDelete: !!req.body[`${mod}_canDelete`],
          canView:   !!req.body[`${mod}_canView`],
          canPrint:  !!req.body[`${mod}_canPrint`]
        });
      }
    }
    req.flash('success', `User "${user.fullName}" created.${!password.trim() ? ' Default password is their phone number.' : ''}`);
    res.redirect('/users');
  } catch (err) {
    req.flash('error', err.errors ? err.errors[0].message : 'Could not create user.');
    res.redirect('/users/new');
  }
});

/* ---- EDIT FORM ---- */
router.get('/:id/edit', async (req, res) => {
  const user = await User.findByPk(req.params.id);
  if (!user) { req.flash('error', 'User not found.'); return res.redirect('/users'); }
  if (user.isSuperAdmin) { req.flash('error', 'The super administrator account cannot be edited.'); return res.redirect('/users'); }
  const permRows  = await Permission.findAll({ where: { userId: user.id } });
  const permissions = {};
  permRows.forEach(p => { permissions[p.module] = p; });
  res.render('users/form', {
    title: 'Edit User', user, permissions,
    modules: MODULES, actions: ACTIONS, formAction: `/users/${user.id}/edit`
  });
});

/* ---- UPDATE ---- */
router.post('/:id/edit', async (req, res) => {
  try {
    const user = await User.findByPk(req.params.id);
    if (!user) { req.flash('error', 'User not found.'); return res.redirect('/users'); }
    if (user.isSuperAdmin) { req.flash('error', 'The super administrator account cannot be edited.'); return res.redirect('/users'); }

    const { fullName, username, email, phoneNumber, role, isActive } = req.body;
    // Never accept a new password from the edit form — only reset-to-default
    await user.update({ fullName, username, email: email || null, phoneNumber, role, isActive: !!isActive });

    await Permission.destroy({ where: { userId: user.id } });
    if (user.role === 'staff') {
      for (const mod of MODULES) {
        await Permission.create({
          userId: user.id, module: mod,
          canAdd:    !!req.body[`${mod}_canAdd`],
          canEdit:   !!req.body[`${mod}_canEdit`],
          canDelete: !!req.body[`${mod}_canDelete`],
          canView:   !!req.body[`${mod}_canView`],
          canPrint:  !!req.body[`${mod}_canPrint`]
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

/* ---- RESET PASSWORD TO DEFAULT (phone number) — admin only ---- */
router.post('/:id/reset-password', async (req, res) => {
  try {
    const user = await User.findByPk(req.params.id);
    if (!user) { req.flash('error', 'User not found.'); return res.redirect('/users'); }
    if (user.isSuperAdmin) {
      req.flash('error', 'The super administrator must reset their own password using their security question.');
      return res.redirect('/users');
    }
    user.password = user.phoneNumber;   // hook will hash it
    await user.save();
    req.flash('success', `Password for "${user.fullName}" has been reset to their phone number (${user.phoneNumber}).`);
  } catch (err) {
    req.flash('error', 'Could not reset password.');
  }
  res.redirect('/users');
});

/* ---- DELETE ---- */
router.post('/:id/delete', async (req, res) => {
  try {
    const user = await User.findByPk(req.params.id);
    if (!user) { req.flash('error', 'User not found.'); return res.redirect('/users'); }
    if (user.isSuperAdmin) { req.flash('error', 'The super administrator account cannot be deleted.'); return res.redirect('/users'); }
    if (parseInt(req.params.id) === req.session.user.id) { req.flash('error', 'You cannot delete your own account.'); return res.redirect('/users'); }
    await user.destroy();
    req.flash('success', `User "${user.fullName}" deleted.`);
  } catch (err) {
    req.flash('error', 'Could not delete user.');
  }
  res.redirect('/users');
});

module.exports = router;
