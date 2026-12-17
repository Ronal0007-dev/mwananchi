const express = require('express');
const router  = express.Router();
const { User, Activity } = require('../models');
const { loadPermissions, isAuthenticated } = require('../middleware/auth');

/* ============================================================
   LOGIN / LOGOUT
   ============================================================ */
router.get('/login', (req, res) => {
  if (req.session.user) return res.redirect('/dashboard');
  res.render('auth/login', { title: 'Login' });
});

router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    const user = await User.findOne({ where: { username } });
    if (!user || !user.isActive || !(await user.comparePassword(password))) {
      req.flash('error', 'Invalid username or password.');
      return res.redirect('/auth/login');
    }
    const permissions = user.role === 'admin' ? {} : await loadPermissions(user.id);
    await Activity.create({ actorId: user.id, actorName: user.fullName, action: 'login', entity: 'session' });
    req.session.user = {
      id: user.id, fullName: user.fullName, username: user.username,
      role: user.role, isSuperAdmin: user.isSuperAdmin, permissions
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
  req.session.destroy(() => res.redirect('/auth/login'));
});

/* ============================================================
   SUPER ADMIN — SECURITY QUESTION SETUP (must be logged in)
   Accessible only to the super admin from their profile.
   ============================================================ */
const SECURITY_QUESTIONS = [
  'What is the name of your primary school?',
  'What was the name of your first pet?',
  'What is your mother\'s maiden name?',
  'What city were you born in?',
  'What was the make of your first car?',
  'What is the middle name of your oldest sibling?',
  'What street did you grow up on?'
];

router.get('/setup-security', isAuthenticated, (req, res) => {
  if (!req.session.user.isSuperAdmin) {
    req.flash('error', 'This page is only accessible to the super administrator.');
    return res.redirect('/dashboard');
  }
  res.render('auth/setup-security', {
    title: 'Setup Security Question',
    questions: SECURITY_QUESTIONS
  });
});

router.post('/setup-security', isAuthenticated, async (req, res) => {
  try {
    if (!req.session.user.isSuperAdmin) {
      req.flash('error', 'Unauthorized.');
      return res.redirect('/dashboard');
    }
    const { securityQuestion, securityAnswer, confirmAnswer } = req.body;
    if (!securityQuestion || !securityAnswer || !confirmAnswer) {
      req.flash('error', 'All fields are required.');
      return res.redirect('/auth/setup-security');
    }
    if (securityAnswer.toLowerCase().trim() !== confirmAnswer.toLowerCase().trim()) {
      req.flash('error', 'Security answers do not match.');
      return res.redirect('/auth/setup-security');
    }
    const user = await User.findByPk(req.session.user.id);
    user.securityQuestion = securityQuestion;
    user.securityAnswer   = securityAnswer;  // hook will hash it
    await user.save();
    req.flash('success', 'Security question saved successfully.');
    res.redirect('/dashboard');
  } catch (err) {
    console.error(err);
    req.flash('error', 'Could not save security question.');
    res.redirect('/auth/setup-security');
  }
});

/* ============================================================
   SUPER ADMIN — SELF-SERVICE PASSWORD RESET
   Step 1: enter username → verify it's the super admin account
   Step 2: answer security question
   Step 3: set new password
   ============================================================ */
router.get('/super-admin-reset', (req, res) => {
  if (req.session.user) return res.redirect('/dashboard');
  res.render('auth/super-admin-reset', { title: 'Super Admin Password Reset', step: 'identify' });
});

router.post('/super-admin-reset/identify', async (req, res) => {
  try {
    const { username } = req.body;
    const user = await User.findOne({ where: { username, isSuperAdmin: true } });
    if (!user) {
      req.flash('error', 'No super administrator account found with that username.');
      return res.redirect('/auth/super-admin-reset');
    }
    if (!user.securityQuestion || !user.securityAnswer) {
      req.flash('error', 'This account has no security question set up. Contact your system provider.');
      return res.redirect('/auth/super-admin-reset');
    }
    req.session.superResetId = user.id;
    res.render('auth/super-admin-reset', {
      title: 'Super Admin Password Reset',
      step: 'question',
      question: user.securityQuestion
    });
  } catch (err) {
    console.error(err);
    req.flash('error', 'Something went wrong.');
    res.redirect('/auth/super-admin-reset');
  }
});

router.post('/super-admin-reset/verify', async (req, res) => {
  try {
    const userId = req.session.superResetId;
    if (!userId) return res.redirect('/auth/super-admin-reset');
    const user = await User.findByPk(userId);
    if (!user) return res.redirect('/auth/super-admin-reset');

    const { securityAnswer } = req.body;
    const match = await user.compareSecurityAnswer(securityAnswer);
    if (!match) {
      req.flash('error', 'Incorrect answer. Please try again.');
      res.render('auth/super-admin-reset', {
        title: 'Super Admin Password Reset',
        step: 'question',
        question: user.securityQuestion
      });
      return;
    }
    // Mark answer verified in session
    req.session.superResetVerified = true;
    res.render('auth/super-admin-reset', {
      title: 'Super Admin Password Reset',
      step: 'newpass'
    });
  } catch (err) {
    console.error(err);
    req.flash('error', 'Something went wrong.');
    res.redirect('/auth/super-admin-reset');
  }
});

router.post('/super-admin-reset/change', async (req, res) => {
  try {
    const userId   = req.session.superResetId;
    const verified = req.session.superResetVerified;
    if (!userId || !verified) return res.redirect('/auth/super-admin-reset');

    const { newPassword, confirmPassword } = req.body;
    if (!newPassword || newPassword.length < 8) {
      req.flash('error', 'Password must be at least 8 characters.');
      return res.render('auth/super-admin-reset', { title: 'Super Admin Password Reset', step: 'newpass' });
    }
    if (newPassword !== confirmPassword) {
      req.flash('error', 'Passwords do not match.');
      return res.render('auth/super-admin-reset', { title: 'Super Admin Password Reset', step: 'newpass' });
    }
    const user = await User.findByPk(userId);
    user.password = newPassword;
    await user.save();
    delete req.session.superResetId;
    delete req.session.superResetVerified;
    req.flash('success', 'Password changed successfully. Please log in.');
    res.redirect('/auth/login');
  } catch (err) {
    console.error(err);
    req.flash('error', 'Could not change password.');
    res.redirect('/auth/super-admin-reset');
  }
});

module.exports = router;
