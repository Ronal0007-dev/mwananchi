const { Permission } = require('../models');

// Require any logged-in user
function isAuthenticated(req, res, next) {
  if (req.session && req.session.user) {
    return next();
  }
  req.flash('error', 'Please log in to continue.');
  return res.redirect('/auth/login');
}

// Require admin role (admins bypass granular permission checks entirely)
function isAdmin(req, res, next) {
  if (req.session && req.session.user && req.session.user.role === 'admin') {
    return next();
  }
  req.flash('error', 'You do not have permission to access that page.');
  return res.redirect('/dashboard');
}

// Factory: checks a specific permission (e.g. can('citizens','canAdd'))
// Admins always pass. Staff are checked against the Permission table,
// loaded once at login time and cached on req.session.user.permissions.
function can(moduleName, action) {
  return function (req, res, next) {
    if (!req.session || !req.session.user) {
      req.flash('error', 'Please log in to continue.');
      return res.redirect('/auth/login');
    }
    if (req.session.user.role === 'admin') {
      return next();
    }
    const perms = req.session.user.permissions || {};
    const modulePerm = perms[moduleName];
    if (modulePerm && modulePerm[action]) {
      return next();
    }
    req.flash('error', 'You do not have permission to perform this action.');
    return res.redirect('/dashboard');
  };
}

// Loads fresh permissions into session (call after login or permission changes)
async function loadPermissions(userId) {
  const rows = await Permission.findAll({ where: { userId } });
  const map = {};
  rows.forEach(p => {
    map[p.module] = {
      canAdd: p.canAdd,
      canEdit: p.canEdit,
      canDelete: p.canDelete,
      canView: p.canView,
      canPrint: p.canPrint
    };
  });
  return map;
}

// Makes user + a `can()` helper available to all Pug views
function exposeUserToViews(req, res, next) {
  res.locals.currentUser = req.session.user || null;
  res.locals.can = (moduleName, action) => {
    if (!req.session.user) return false;
    if (req.session.user.role === 'admin') return true;
    const perms = req.session.user.permissions || {};
    return !!(perms[moduleName] && perms[moduleName][action]);
  };
  next();
}

module.exports = { isAuthenticated, isAdmin, can, loadPermissions, exposeUserToViews };
