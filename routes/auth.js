const express = require('express');
const router = express.Router();
const { User } = require('../models');
const { loadPermissions } = require('../middleware/auth');

router.get('/login', (req, res) => {
  if (req.session.user) return res.redirect('/dashboard');
  res.render('auth/login', { title: 'Login' });
});

router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    const user = await User.findOne({ where: { username } });

    if (!user || !user.isActive) {
      req.flash('error', 'Invalid username or password.');
      return res.redirect('/auth/login');
    }

    const match = await user.comparePassword(password);
    if (!match) {
      req.flash('error', 'Invalid username or password.');
      return res.redirect('/auth/login');
    }

    const permissions = user.role === 'admin' ? {} : await loadPermissions(user.id);

    req.session.user = {
      id: user.id,
      fullName: user.fullName,
      username: user.username,
      role: user.role,
      isSuperAdmin: user.isSuperAdmin,
      permissions
    };

    req.flash('success', `Welcome back, ${user.fullName}!`);
    res.redirect('/dashboard');
  } catch (err) {
    console.error(err);
    req.flash('error', 'Something went wrong. Please try again.');
    res.redirect('/auth/login');
  }
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/auth/login');
  });
});

// ---------------- Forgot password ----------------
// Self-service reset: a user proves identity with username + the phone
// number on file, then either sets a brand new password or resets it
// straight back to the default (their phone number).
router.get('/forgot-password', (req, res) => {
  if (req.session.user) return res.redirect('/dashboard');
  res.render('auth/forgot-password', { title: 'Reset Password', step: 'verify' });
});

router.post('/forgot-password', async (req, res) => {
  try {
    const { username, phoneNumber } = req.body;
    const user = await User.findOne({ where: { username, phoneNumber } });

    if (!user || !user.isActive) {
      req.flash('error', 'No matching account found for that username and phone number.');
      return res.redirect('/auth/forgot-password');
    }

    req.session.resetUserId = user.id;
    res.render('auth/forgot-password', { title: 'Reset Password', step: 'reset', username: user.username });
  } catch (err) {
    console.error(err);
    req.flash('error', 'Something went wrong. Please try again.');
    res.redirect('/auth/forgot-password');
  }
});

router.post('/reset-password', async (req, res) => {
  try {
    const { newPassword, confirmPassword } = req.body;
    const userId = req.session.resetUserId;

    if (!userId) {
      req.flash('error', 'Your reset session expired. Please verify your identity again.');
      return res.redirect('/auth/forgot-password');
    }
    if (!newPassword || newPassword.length < 6) {
      req.flash('error', 'Password must be at least 6 characters.');
      return res.redirect('/auth/forgot-password');
    }
    if (newPassword !== confirmPassword) {
      req.flash('error', 'Passwords do not match.');
      return res.redirect('/auth/forgot-password');
    }

    const user = await User.findByPk(userId);
    if (!user) {
      req.flash('error', 'Account not found.');
      return res.redirect('/auth/forgot-password');
    }

    user.password = newPassword;
    await user.save();
    delete req.session.resetUserId;

    req.flash('success', 'Password reset successfully. Please log in with your new password.');
    res.redirect('/auth/login');
  } catch (err) {
    console.error(err);
    req.flash('error', 'Could not reset password. Please try again.');
    res.redirect('/auth/forgot-password');
  }
});

// Quick option for a user who has forgotten everything except their phone:
// reset password straight back to the phone number on file.
router.post('/reset-to-phone', async (req, res) => {
  try {
    const userId = req.session.resetUserId;
    if (!userId) {
      req.flash('error', 'Your reset session expired. Please verify your identity again.');
      return res.redirect('/auth/forgot-password');
    }
    const user = await User.findByPk(userId);
    if (!user) {
      req.flash('error', 'Account not found.');
      return res.redirect('/auth/forgot-password');
    }
    user.password = user.phoneNumber;
    await user.save();
    delete req.session.resetUserId;

    req.flash('success', 'Password reset to your phone number. Use it to log in, then change it from your profile.');
    res.redirect('/auth/login');
  } catch (err) {
    console.error(err);
    req.flash('error', 'Could not reset password. Please try again.');
    res.redirect('/auth/forgot-password');
  }
});

module.exports = router;
