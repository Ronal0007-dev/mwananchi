const express  = require('express');
const router   = express.Router();
const path     = require('path');
const fs       = require('fs');
const multer   = require('multer');
const { Op }   = require('sequelize');
const { Citizen, Ward, Department, Title, User } = require('../models');
const { isAuthenticated, can, isAdmin } = require('../middleware/auth');

router.use(isAuthenticated);

/* ============================================================
   MULTER — shared upload config
   Stored outside public/ so files are never accessible without
   going through the authenticated /consent/file route.
   ============================================================ */
const UPLOAD_DIR = path.join(__dirname, '..', 'uploads', 'consents');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const ext  = path.extname(file.originalname).toLowerCase();
    const safe = `consent-${req.params.id || 'new'}-${Date.now()}${ext}`;
    cb(null, safe);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },   // 10 MB
  fileFilter: (req, file, cb) => {
    const allowed = ['.pdf', '.jpg', '.jpeg', '.png'];
    if (allowed.includes(path.extname(file.originalname).toLowerCase())) return cb(null, true);
    cb(new Error('Only PDF, JPG, and PNG files are allowed.'));
  }
});

/* multer middleware that gracefully handles "no file" without erroring */
function optionalUpload(fieldName) {
  return (req, res, next) => {
    upload.single(fieldName)(req, res, (err) => {
      if (err instanceof multer.MulterError || err) {
        req.flash('error', err.message || 'File upload failed.');
        // Redirect back to edit page
        return res.redirect(req.get('Referer') || '/citizens');
      }
      next();
    });
  };
}

/* ============================================================
   HELPERS
   ============================================================ */
const PAGE_SIZE = 20;

function buildWhere(query) {
  const where = {};
  const { q, wardId, departmentId, status } = query;
  if (q) {
    where[Op.or] = [
      { fullName:    { [Op.like]: `%${q}%` } },
      { phoneNumber: { [Op.like]: `%${q}%` } }
    ];
  }
  if (wardId)       where.wardId       = wardId;
  if (departmentId) where.departmentId = departmentId;
  if (status)       where.status       = status;
  return where;
}

function isAdminUser(req) {
  return req.session && req.session.user && req.session.user.role === 'admin';
}

/* ============================================================
   LIST
   ============================================================ */
router.get('/', can('citizens', 'canView'), async (req, res) => {
  const page  = Math.max(parseInt(req.query.page) || 1, 1);
  const where = buildWhere(req.query);

  const { rows: citizens, count } = await Citizen.findAndCountAll({
    where,
    include: [{ model: Ward }, { model: Department }, { model: Title }],
    order: [['createdAt', 'DESC']],
    limit:  PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE
  });

  const wards       = await Ward.findAll({ order: [['wardName', 'ASC']] });
  const departments = await Department.findAll({ order: [['departmentName', 'ASC']] });

  res.render('citizens/index', {
    title: 'Citizens & Complaints',
    citizens, wards, departments,
    query: req.query,
    page,
    totalPages:   Math.ceil(count / PAGE_SIZE),
    totalRecords: count,
    isAdmin:      isAdminUser(req)
  });
});

/* ============================================================
   PRINT LIST
   ============================================================ */
router.get('/print', can('citizens', 'canPrint'), async (req, res) => {
  const where    = buildWhere(req.query);
  const citizens = await Citizen.findAll({
    where,
    include: [{ model: Ward }, { model: Department }, { model: Title }],
    order: [['createdAt', 'DESC']]
  });
  res.render('citizens/print', {
    title: 'Print Citizens List', citizens, query: req.query, printedAt: new Date()
  });
});

/* ============================================================
   NEW / CREATE
   ============================================================ */
router.get('/new', can('citizens', 'canAdd'), async (req, res) => {
  const wards       = await Ward.findAll({ order: [['wardName', 'ASC']] });
  const departments = await Department.findAll({ include: [Title], order: [['departmentName', 'ASC']] });
  res.render('citizens/form', {
    title: 'Add Citizen Record', wards, departments, citizen: {}, formAction: '/citizens'
  });
});

router.post('/', can('citizens', 'canAdd'), async (req, res) => {
  try {
    const { fullName, phoneNumber, wardId, streetName, complaint, departmentId, titleId } = req.body;
    await Citizen.create({
      fullName, phoneNumber, wardId, streetName, complaint,
      departmentId: departmentId || null,
      titleId:      titleId      || null,
      createdById:  req.session.user.id
    });
    req.flash('success', 'Citizen record added successfully.');
    res.redirect('/citizens');
  } catch (err) {
    req.flash('error', err.errors ? err.errors[0].message : 'Could not add record.');
    res.redirect('/citizens/new');
  }
});

/* ============================================================
   EDIT FORM
   ============================================================ */
router.get('/:id/edit', can('citizens', 'canEdit'), async (req, res) => {
  const citizen = await Citizen.findByPk(req.params.id);
  if (!citizen) { req.flash('error', 'Record not found.'); return res.redirect('/citizens'); }
  const wards       = await Ward.findAll({ order: [['wardName', 'ASC']] });
  const departments = await Department.findAll({ include: [Title], order: [['departmentName', 'ASC']] });
  res.render('citizens/form', {
    title: 'Edit Citizen Record', wards, departments, citizen,
    formAction: `/citizens/${citizen.id}/edit`
  });
});

/* ============================================================
   UPDATE  (handles optional consent form upload in same request)
   ============================================================ */
router.post('/:id/edit', can('citizens', 'canEdit'), optionalUpload('consentForm'), async (req, res) => {
  try {
    const citizen = await Citizen.findByPk(req.params.id);
    if (!citizen) { req.flash('error', 'Record not found.'); return res.redirect('/citizens'); }

    const { fullName, phoneNumber, wardId, streetName, complaint, departmentId, titleId, status } = req.body;
    const newStatus = status || 'pending';

    const updateData = {
      fullName, phoneNumber, wardId, streetName, complaint,
      departmentId: departmentId || null,
      titleId:      titleId      || null,
      status:       newStatus
    };

    // Handle consent form upload (only allowed when marking as resolved, admin only)
    if (req.file) {
      if (newStatus !== 'resolved') {
        // Status isn't resolved — discard the file and warn
        fs.unlinkSync(req.file.path);
        req.flash('error', 'Consent forms can only be uploaded when status is set to Resolved. Record saved without the file.');
      } else if (!isAdminUser(req)) {
        fs.unlinkSync(req.file.path);
        req.flash('error', 'Only administrators can upload consent forms.');
      } else {
        // Delete the old file if we're replacing it
        if (citizen.consentForm) {
          const oldPath = path.join(UPLOAD_DIR, citizen.consentForm);
          if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
        }
        updateData.consentForm             = req.file.filename;
        updateData.consentFormOriginalName = req.file.originalname;
        updateData.consentUploadedAt       = new Date();
      }
    }

    // If status changed away from resolved, remove the consent form
    if (newStatus !== 'resolved' && citizen.status === 'resolved' && citizen.consentForm) {
      const oldPath = path.join(UPLOAD_DIR, citizen.consentForm);
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
      updateData.consentForm             = null;
      updateData.consentFormOriginalName = null;
      updateData.consentUploadedAt       = null;
    }

    await citizen.update(updateData);

    if (!req.flash('error').length) {
      req.flash('success', req.file ? `Record updated and consent form "${req.file.originalname}" uploaded.` : 'Citizen record updated successfully.');
    }
    res.redirect('/citizens');
  } catch (err) {
    console.error(err);
    req.flash('error', 'Could not update record.');
    res.redirect(`/citizens/${req.params.id}/edit`);
  }
});

/* ============================================================
   DELETE
   ============================================================ */
router.post('/:id/delete', can('citizens', 'canDelete'), async (req, res) => {
  try {
    const citizen = await Citizen.findByPk(req.params.id);
    if (citizen) {
      if (citizen.consentForm) {
        const fp = path.join(UPLOAD_DIR, citizen.consentForm);
        if (fs.existsSync(fp)) fs.unlinkSync(fp);
      }
      await citizen.destroy();
      req.flash('success', 'Citizen record deleted.');
    }
  } catch (err) {
    req.flash('error', 'Could not delete record.');
  }
  res.redirect('/citizens');
});

/* ============================================================
   CONSENT — standalone upload from view page  (admin only)
   ============================================================ */
router.post('/:id/upload-consent', isAdmin, (req, res) => {
  upload.single('consentForm')(req, res, async (err) => {
    if (err) {
      req.flash('error', err.message || 'Upload failed.');
      return res.redirect(`/citizens/${req.params.id}`);
    }
    try {
      const citizen = await Citizen.findByPk(req.params.id);
      if (!citizen) { req.flash('error', 'Record not found.'); return res.redirect('/citizens'); }
      if (citizen.status !== 'resolved') {
        if (req.file) fs.unlinkSync(req.file.path);
        req.flash('error', 'Consent forms can only be uploaded for resolved records.');
        return res.redirect(`/citizens/${req.params.id}`);
      }
      if (!req.file) { req.flash('error', 'No file selected.'); return res.redirect(`/citizens/${req.params.id}`); }

      if (citizen.consentForm) {
        const old = path.join(UPLOAD_DIR, citizen.consentForm);
        if (fs.existsSync(old)) fs.unlinkSync(old);
      }
      await citizen.update({
        consentForm:             req.file.filename,
        consentFormOriginalName: req.file.originalname,
        consentUploadedAt:       new Date()
      });
      req.flash('success', `Consent form "${req.file.originalname}" uploaded.`);
    } catch (e) {
      req.flash('error', 'Could not save consent form.');
    }
    res.redirect(`/citizens/${req.params.id}`);
  });
});

/* ============================================================
   CONSENT — REMOVE  (admin only)
   ============================================================ */
router.post('/:id/remove-consent', isAdmin, async (req, res) => {
  try {
    const citizen = await Citizen.findByPk(req.params.id);
    if (!citizen) { req.flash('error', 'Record not found.'); return res.redirect('/citizens'); }
    if (citizen.consentForm) {
      const fp = path.join(UPLOAD_DIR, citizen.consentForm);
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
    }
    await citizen.update({ consentForm: null, consentFormOriginalName: null, consentUploadedAt: null });
    req.flash('success', 'Consent form removed.');
  } catch (err) {
    req.flash('error', 'Could not remove consent form.');
  }
  res.redirect(`/citizens/${req.params.id}`);
});

/* ============================================================
   CONSENT — SERVE FILE  (authenticated + canView)
   ============================================================ */
router.get('/:id/consent/file', can('citizens', 'canView'), async (req, res) => {
  const citizen = await Citizen.findByPk(req.params.id);
  if (!citizen || !citizen.consentForm) return res.status(404).send('Consent form not found.');
  const fp = path.join(UPLOAD_DIR, citizen.consentForm);
  if (!fs.existsSync(fp)) return res.status(404).send('File missing from server.');
  res.setHeader('Content-Disposition', `inline; filename="${citizen.consentFormOriginalName || citizen.consentForm}"`);
  res.sendFile(fp);
});

/* ============================================================
   CONSENT — FULL-PAGE VIEWER
   ============================================================ */
router.get('/:id/consent/view', can('citizens', 'canView'), async (req, res) => {
  const citizen = await Citizen.findByPk(req.params.id, {
    include: [{ model: Ward }, { model: Department }, { model: Title }]
  });
  if (!citizen || !citizen.consentForm) {
    req.flash('error', 'No consent form found for this record.');
    return res.redirect(`/citizens/${citizen ? citizen.id : ''}`);
  }
  const isPdf = path.extname(citizen.consentForm).toLowerCase() === '.pdf';
  res.render('citizens/consent-view', {
    title:   `Consent Form — ${citizen.fullName}`,
    citizen, isPdf,
    fileUrl: `/citizens/${citizen.id}/consent/file`,
    isAdmin: isAdminUser(req)
  });
});

/* ============================================================
   PRINT SINGLE RECORD
   ============================================================ */
router.get('/:id/print', can('citizens', 'canPrint'), async (req, res) => {
  const citizen = await Citizen.findByPk(req.params.id, {
    include: [{ model: Ward }, { model: Department }, { model: Title }, { model: User, as: 'createdBy' }]
  });
  if (!citizen) { req.flash('error', 'Record not found.'); return res.redirect('/citizens'); }
  res.render('citizens/print-single', { title: 'Print Citizen Record', citizen, printedAt: new Date() });
});

/* ============================================================
   VIEW SINGLE
   ============================================================ */
router.get('/:id', can('citizens', 'canView'), async (req, res) => {
  const citizen = await Citizen.findByPk(req.params.id, {
    include: [{ model: Ward }, { model: Department }, { model: Title }, { model: User, as: 'createdBy' }]
  });
  if (!citizen) { req.flash('error', 'Record not found.'); return res.redirect('/citizens'); }
  res.render('citizens/view', { title: 'Citizen Record', citizen, isAdmin: isAdminUser(req) });
});

module.exports = router;
