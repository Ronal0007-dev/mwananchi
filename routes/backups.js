const express = require('express');
const path = require('path');
const os = require('os');
const fs = require('fs');
const { spawn } = require('child_process');
const { ZipArchive } = require('archiver');
const { isAuthenticated, isAdmin } = require('../middleware/auth');
const { Activity } = require('../models');

const router = express.Router();
const BACKUP_DIR = path.resolve(process.env.BACKUP_DIR || path.join(os.homedir(), 'mwananchi-backups'));
const CONSENT_DIR = path.join(__dirname, '..', 'uploads', 'consents');
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');
const BACKUP_NAME = /^backup-\d{8}-\d{6}-\d{3}\.zip$/;

router.use(isAuthenticated, isAdmin);

function assertPrivateBackupDirectory() {
  const relativePath = path.relative(PUBLIC_DIR, BACKUP_DIR);
  if (relativePath === '' || (!relativePath.startsWith(`..${path.sep}`) && relativePath !== '..' && !path.isAbsolute(relativePath))) {
    throw new Error('Backup directory must not be inside the public directory.');
  }
}

function getMysqldumpPath() {
  if (process.env.MYSQLDUMP_PATH) return process.env.MYSQLDUMP_PATH;
  if (process.platform === 'win32') {
    return path.resolve(__dirname, '..', '..', '..', 'mysql', 'bin', 'mysqldump.exe');
  }
  return 'mysqldump';
}

function dumpDatabase(outputPath) {
  const args = [
    '--single-transaction',
    '--routines',
    '--triggers',
    '--events',
    '--default-character-set=utf8mb4',
    `--host=${process.env.DB_HOST || '127.0.0.1'}`,
    `--port=${process.env.DB_PORT || '3306'}`,
    `--user=${process.env.DB_USER || ''}`,
    `--result-file=${outputPath}`,
    process.env.DB_NAME || ''
  ];

  return new Promise((resolve, reject) => {
    const child = spawn(getMysqldumpPath(), args, {
      windowsHide: true,
      env: { ...process.env, MYSQL_PWD: process.env.DB_PASSWORD || '' }
    });
    let stderr = '';

    child.stderr.on('data', chunk => {
      if (stderr.length < 8192) stderr += chunk.toString();
    });
    child.once('error', reject);
    child.once('close', code => {
      if (code === 0) return resolve();
      reject(new Error(`mysqldump exited with code ${code}: ${stderr.trim()}`));
    });
  });
}

function createArchive(dumpPath, outputPath) {
  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(outputPath, { flags: 'wx' });
    const archive = new ZipArchive({ zlib: { level: 6 } });
    let settled = false;
    const fail = err => {
      if (settled) return;
      settled = true;
      archive.destroy();
      output.destroy();
      reject(err);
    };

    output.once('close', () => {
      if (settled) return;
      settled = true;
      resolve();
    });
    output.once('error', fail);
    archive.once('error', fail);
    archive.once('warning', fail);

    archive.pipe(output);
    archive.file(dumpPath, { name: 'database.sql' });
    archive.directory(CONSENT_DIR, 'consents');
    archive.append(JSON.stringify({
      createdAt: new Date().toISOString(),
      contents: ['database.sql', 'consents/']
    }, null, 2), { name: 'backup-manifest.json' });
    archive.finalize();
  });
}

async function listBackups() {
  assertPrivateBackupDirectory();
  await fs.promises.mkdir(BACKUP_DIR, { recursive: true });
  const entries = await fs.promises.readdir(BACKUP_DIR, { withFileTypes: true });
  const backups = await Promise.all(entries
    .filter(entry => entry.isFile() && BACKUP_NAME.test(entry.name))
    .map(async entry => {
      const filePath = path.join(BACKUP_DIR, entry.name);
      const stat = await fs.promises.stat(filePath);
      return { name: entry.name, createdAt: stat.mtime, size: stat.size };
    }));
  return backups.sort((a, b) => b.createdAt - a.createdAt);
}

router.get('/', async (req, res) => {
  try {
    const backups = await listBackups();
    res.render('local-backups/index', { title: 'Local Backups', backups });
  } catch (err) {
    console.error('Could not list local backups:', err);
    req.flash('error', 'Could not load local backups.');
    res.redirect('/dashboard');
  }
});

router.post('/create', async (req, res) => {
  let temporaryDirectory;
  let partialArchive;
  try {
    assertPrivateBackupDirectory();
    await fs.promises.mkdir(BACKUP_DIR, { recursive: true });
    temporaryDirectory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'mwananchi-backup-'));
    const dumpPath = path.join(temporaryDirectory, 'database.sql');
    const now = new Date();
    const timestamp = [
      `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(now.getUTCDate()).padStart(2, '0')}`,
      `${String(now.getUTCHours()).padStart(2, '0')}${String(now.getUTCMinutes()).padStart(2, '0')}${String(now.getUTCSeconds()).padStart(2, '0')}`,
      String(now.getUTCMilliseconds()).padStart(3, '0')
    ].join('-');
    const filename = `backup-${timestamp}.zip`;
    const finalArchive = path.join(BACKUP_DIR, filename);
    partialArchive = path.join(BACKUP_DIR, `.${filename}.partial`);

    await dumpDatabase(dumpPath);
    await createArchive(dumpPath, partialArchive);
    await fs.promises.rename(partialArchive, finalArchive);
    partialArchive = null;

    try {
      await Activity.create({ actorId: req.session.user.id, actorName: req.session.user.fullName, action: 'create', entity: 'backup' });
    } catch (err) {
      console.error('Backup created but activity could not be recorded:', err);
      req.flash('error', 'Backup was created, but its activity could not be recorded.');
      return res.redirect('/backups');
    }
    req.flash('success', 'Backup created and saved locally.');
    res.redirect('/backups');
  } catch (err) {
    console.error('Could not create local backup:', err);
    req.flash('error', 'Could not create backup. Check the database and mysqldump configuration.');
    res.redirect('/backups');
  } finally {
    if (temporaryDirectory) {
      try {
        await fs.promises.rm(temporaryDirectory, { recursive: true, force: true });
      } catch (err) {
        console.error('Could not remove temporary backup directory:', err);
      }
    }
    if (partialArchive) {
      try {
        await fs.promises.rm(partialArchive, { force: true });
      } catch (err) {
        console.error('Could not remove incomplete backup archive:', err);
      }
    }
  }
});

router.get('/:filename/download', async (req, res) => {
  const { filename } = req.params;
  if (!BACKUP_NAME.test(filename)) return res.sendStatus(404);

  try {
    assertPrivateBackupDirectory();
    const filePath = path.join(BACKUP_DIR, filename);
    const stat = await fs.promises.stat(filePath);
    if (!stat.isFile()) return res.sendStatus(404);
    res.download(filePath, filename);
  } catch (err) {
    if (err.code === 'ENOENT') return res.sendStatus(404);
    console.error('Could not download local backup:', err);
    req.flash('error', 'Could not download backup.');
    res.redirect('/backups');
  }
});

module.exports = router;
