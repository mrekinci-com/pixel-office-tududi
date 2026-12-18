const express = require('express');
const multer = require('multer');
const fs = require('fs/promises');
const { constants: fsConstants } = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Project } = require('../models');
const { requireTerminalSession } = require('../services/TerminalProxy');
const {
    terminalEnv,
    getUploadConfig,
    getApplicationBasePath,
} = require('../services/TerminalConfig');
const router = express.Router();
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
// One byte over the limit so an image of exactly 15 MB is accepted and the
// size is checked explicitly below.
const receiveImage = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_IMAGE_BYTES + 1, files: 1, fields: 0 },
}).single('image');
// Archives are stored without extraction.
const MAX_ARCHIVE_BYTES = 50 * 1024 * 1024;
const receiveArchive = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_ARCHIVE_BYTES + 1, files: 1, fields: 0 },
}).single('file');
// Large files: accounts listed in TERMINAL_LARGE_UPLOAD_EMAILS
// may add bigger ZIPs (TERMINAL_LARGE_UPLOAD_MAX_MB, default 10 GB). The
// browser sends them in pieces of at most CHUNK_BYTES, each appended to a
// private .part file on disk; nothing large is held in memory, and every request
// stays below the public proxy's body limit. Everyone else keeps 50 MB.
const CHUNK_BYTES = 32 * 1024 * 1024;
const receiveChunk = express.raw({
    type: 'application/octet-stream',
    limit: CHUNK_BYTES,
});
const uploadIdPattern = /^[a-f0-9]{32}$/;
const partNamePattern = /^\.chunk-\d+-[a-f0-9]{32}\.part$/;

function maxArchiveBytes(user) {
    const emails = (terminalEnv('LARGE_UPLOAD_EMAILS') || '')
        .split(',')
        .map((email) => email.trim().toLowerCase())
        .filter(Boolean);
    if (
        !user ||
        !emails.includes(
            String(user.email || '')
                .trim()
                .toLowerCase()
        )
    ) {
        return MAX_ARCHIVE_BYTES;
    }
    const mb = parseInt(terminalEnv('LARGE_UPLOAD_MAX_MB'), 10);
    return (Number.isInteger(mb) && mb > 0 ? mb : 10240) * 1024 * 1024;
}

const uploadNamePattern =
    /^\d{8}-\d{6}-[a-f0-9]{8}(?:-[A-Za-z0-9_-]{1,40})?\.(png|jpg|gif|webp|zip|md)$/;

function isZipArchive(bytes) {
    if (bytes.length < 4 || bytes.subarray(0, 2).toString('latin1') !== 'PK') {
        return false;
    }
    // Local file header, empty archive (end of central directory) or spanned marker.
    return ['0304', '0506', '0708'].includes(
        bytes.subarray(2, 4).toString('hex')
    );
}

// Markdown notes: accepted only with a .md/.markdown name, at most
// 5 MB, valid UTF-8 and no NUL bytes; stored as .md, never rendered here.
const MAX_MARKDOWN_BYTES = 5 * 1024 * 1024;
function isMarkdownText(bytes, originalName) {
    if (!/\.(md|markdown)$/i.test(String(originalName || ''))) return false;
    if (bytes.length > MAX_MARKDOWN_BYTES || bytes.includes(0)) return false;
    try {
        new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        return true;
    } catch {
        return false;
    }
}

// The original name helps the terminal user tell files apart; only safe ASCII survives,
// because the stored path is typed into the terminal.
function safeNameSlug(originalName, isUtf8 = false) {
    // Multer hands over the multipart filename decoded as latin1; recover UTF-8.
    // (The piece route decodes X-Upload-Name itself, so it is already UTF-8.)
    let name = String(originalName || '');
    const decoded = Buffer.from(name, 'latin1').toString('utf8');
    if (!isUtf8 && !decoded.includes('\uFFFD')) name = decoded;
    const base = path
        .basename(name)
        .replace(/\.(zip|md|markdown)$/i, '')
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/ı/g, 'i')
        .replace(/İ/g, 'I')
        .replace(/[^A-Za-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40)
        .replace(/-+$/g, '');
    return base;
}

function imageExtension(bytes) {
    if (
        bytes.length >= 8 &&
        bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
    ) {
        return 'png';
    }
    if (
        bytes.length >= 3 &&
        bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))
    ) {
        return 'jpg';
    }
    if (
        bytes.length >= 6 &&
        ['GIF87a', 'GIF89a'].includes(bytes.subarray(0, 6).toString('latin1'))
    ) {
        return 'gif';
    }
    if (
        bytes.length >= 12 &&
        bytes.subarray(0, 4).toString('latin1') === 'RIFF' &&
        bytes.subarray(8, 12).toString('latin1') === 'WEBP'
    ) {
        return 'webp';
    }
    return null;
}

async function pruneUploads(dir) {
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    // An unfinished large upload is dropped after a day without new pieces.
    const partCutoff = Date.now() - 24 * 60 * 60 * 1000;
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
        if (!entry.isFile()) continue;
        const isPart = partNamePattern.test(entry.name);
        if (!isPart && !uploadNamePattern.test(entry.name)) continue;
        const file = path.join(dir, entry.name);
        try {
            const stat = await fs.lstat(file);
            if (
                stat.isFile() &&
                stat.mtimeMs < (isPart ? partCutoff : cutoff)
            ) {
                await fs.unlink(file);
            }
        } catch (error) {
            // Concurrent uploads can already have removed this expired file.
            if (error.code !== 'ENOENT') throw error;
        }
    }
}

router.use('/terminal', requireTerminalSession);

const aiAccounts = require('../services/TerminalAIAccounts');
router.get('/terminal/ai-accounts', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
        res.json({ ...(await aiAccounts.list()), platform: process.platform });
    } catch {
        res.status(500).json({ error: 'Unable to read AI accounts' });
    }
});
// These routes are mounted before the app-wide JSON parser (uploads need raw bodies),
// so the small JSON body ({ name }) is parsed here.
router.post(
    '/terminal/ai-accounts/:tool/:action',
    express.json({ limit: '4kb' }),
    async (req, res) => {
        res.set('Cache-Control', 'no-store');
        const { tool, action } = req.params;
        if (
            !['claude', 'codex'].includes(tool) ||
            !['save', 'switch', 'remove'].includes(action)
        )
            return res.status(404).end();
        try {
            await aiAccounts.change(tool, action, req.body?.name);
            res.json({ ok: true });
        } catch (error) {
            res.status(error.status || 500).json({
                error: 'Unable to update AI accounts',
            });
        }
    }
);

router.get('/terminal/config', async (req, res, next) => {
    try {
        let legacySession = {};
        if (req.terminalConfig.legacyProjectArgs) {
            const project = await Project.findOne({
                where: { user_id: req.session.userId },
                order: [['id', 'ASC']],
                attributes: ['uid'],
            });
            if (!project) return res.status(404).end();
            legacySession = { session_arg: project.uid };
        }
        res.json({
            ...legacySession,
            enabled: true,
            upload_enabled: !!getUploadConfig(),
            base_url: `${getApplicationBasePath()}/terminal-proxy/`,
            label: req.terminalConfig.label,
            cli: req.terminalConfig.cli,
        });
    } catch (error) {
        next(error);
    }
});

async function uploadAccess(req, res) {
    const upload = getUploadConfig();
    if (!upload) {
        res.status(404).json({ error: 'Uploads disabled' });
        return null;
    }
    const user = await require('../services/TerminalProxy').getSessionUser(req);
    return { ...upload, user };
}

function uploadName(ext, slug = '') {
    const timestamp = new Date()
        .toISOString()
        .replace(/[-:]/g, '')
        .replace('T', '-')
        .slice(0, 15);
    return `${timestamp}-${crypto.randomBytes(4).toString('hex')}${slug ? `-${slug}` : ''}.${ext}`;
}

// Store a validated upload under a server-chosen name; returns the host path.
async function storeUpload(upload, buffer, ext, slug = '') {
    await fs.mkdir(upload.dir, { recursive: true, mode: 0o750 });
    const name = uploadName(ext, slug);
    const temporary = path.join(
        upload.dir,
        `.${name}-${crypto.randomBytes(8).toString('hex')}.tmp`
    );
    try {
        // Write and set permissions through one descriptor: O_EXCL never
        // follows a planted symlink, and fchmod cannot be redirected to
        // another file between write and chmod.
        const handle = await fs.open(temporary, 'wx', 0o640);
        try {
            await handle.writeFile(buffer);
            await handle.chmod(0o640);
        } finally {
            await handle.close();
        }
        await fs.rename(temporary, path.join(upload.dir, name));
    } catch (error) {
        await fs.unlink(temporary).catch(() => {});
        throw error;
    }
    await pruneUploads(upload.dir);
    return path.join(upload.hostDir, name);
}

router.post('/terminal/upload-file', async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    try {
        const upload = await uploadAccess(req, res);
        if (!upload) return;
        receiveArchive(req, res, async (error) => {
            if (error) {
                const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
                return res.status(status).json({
                    error:
                        status === 413
                            ? 'File exceeds 50 MB'
                            : 'Expected one file',
                });
            }
            if (!req.file)
                return res.status(400).json({ error: 'File required' });
            if (req.file.size > MAX_ARCHIVE_BYTES) {
                return res.status(413).json({ error: 'File exceeds 50 MB' });
            }
            let ext = null;
            if (isZipArchive(req.file.buffer)) ext = 'zip';
            else if (isMarkdownText(req.file.buffer, req.file.originalname))
                ext = 'md';
            if (!ext) {
                return res.status(415).json({ error: 'Unsupported file type' });
            }
            try {
                const hostPath = await storeUpload(
                    upload,
                    req.file.buffer,
                    ext,
                    safeNameSlug(req.file.originalname)
                );
                res.json({ path: hostPath });
            } catch (writeError) {
                next(writeError);
            }
        });
    } catch (error) {
        next(error);
    }
});

// One piece of a large file. Headers: X-Upload-Id (32 hex, chosen by the
// browser), X-Upload-Offset (bytes already sent), X-Upload-Size (whole file)
// and X-Upload-Name (URI-encoded original name). Pieces arrive in order; the
// last one checks the content like the single-request route and answers with
// the stored path, the others with the bytes received so far.
router.post('/terminal/upload-file/chunk', async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    try {
        const upload = await uploadAccess(req, res);
        if (!upload) return;
        const uploadId = String(req.headers['x-upload-id'] || '');
        const offset = Number(req.headers['x-upload-offset']);
        const size = Number(req.headers['x-upload-size']);
        let originalName = '';
        try {
            originalName = decodeURIComponent(
                String(req.headers['x-upload-name'] || '')
            ).slice(0, 255);
        } catch {
            return res.status(400).json({ error: 'Invalid file name' });
        }
        if (
            !uploadIdPattern.test(uploadId) ||
            !Number.isSafeInteger(offset) ||
            !Number.isSafeInteger(size) ||
            offset < 0 ||
            size <= 0 ||
            offset >= size
        ) {
            return res.status(400).json({ error: 'Invalid upload headers' });
        }
        const max = maxArchiveBytes(upload.user);
        if (size > max) {
            return res.status(413).json({
                error: 'File too large',
                max_mb: Math.floor(max / (1024 * 1024)),
            });
        }
        receiveChunk(req, res, async (error) => {
            if (error) {
                const status = error.status === 413 ? 413 : 400;
                return res.status(status).json({ error: 'Invalid piece' });
            }
            const piece = Buffer.isBuffer(req.body) ? req.body : null;
            if (!piece || !piece.length || offset + piece.length > size) {
                return res.status(400).json({ error: 'Invalid piece' });
            }
            const part = path.join(
                upload.dir,
                `.chunk-${upload.user.id}-${uploadId}.part`
            );
            try {
                await fs.mkdir(upload.dir, { recursive: true, mode: 0o750 });
                let handle;
                if (offset === 0) {
                    // O_EXCL: a new upload never reuses or follows an existing file.
                    await fs.unlink(part).catch(() => {});
                    handle = await fs.open(part, 'wx', 0o640);
                } else {
                    let stat;
                    try {
                        stat = await fs.lstat(part);
                    } catch {
                        return res
                            .status(409)
                            .json({ error: 'Upload not found' });
                    }
                    if (!stat.isFile() || stat.size !== offset) {
                        return res
                            .status(409)
                            .json({ error: 'Unexpected offset' });
                    }
                    const { O_WRONLY, O_APPEND, O_NOFOLLOW } = fsConstants;
                    handle = await fs.open(
                        part,
                        O_WRONLY | O_APPEND | O_NOFOLLOW
                    );
                }
                try {
                    await handle.writeFile(piece);
                    await handle.chmod(0o640);
                } finally {
                    await handle.close();
                }
                const received = offset + piece.length;
                if (received < size) return res.json({ received });

                // Last piece: the same content checks as a single upload.
                let ext = null;
                const head = Buffer.alloc(4);
                const reader = await fs.open(part, 'r');
                try {
                    await reader.read(head, 0, 4, 0);
                } finally {
                    await reader.close();
                }
                if (isZipArchive(head)) ext = 'zip';
                else if (
                    size <= MAX_MARKDOWN_BYTES &&
                    isMarkdownText(await fs.readFile(part), originalName)
                ) {
                    ext = 'md';
                }
                if (!ext) {
                    await fs.unlink(part).catch(() => {});
                    return res
                        .status(415)
                        .json({ error: 'Unsupported file type' });
                }
                const name = uploadName(ext, safeNameSlug(originalName, true));
                await fs.rename(part, path.join(upload.dir, name));
                await pruneUploads(upload.dir);
                res.json({ path: path.join(upload.hostDir, name) });
            } catch (writeError) {
                await fs.unlink(part).catch(() => {});
                next(writeError);
            }
        });
    } catch (error) {
        next(error);
    }
});

router.post('/terminal/upload', (req, res, next) => {
    const upload = getUploadConfig();
    if (!upload) return res.status(404).json({ error: 'Uploads disabled' });
    receiveImage(req, res, async (error) => {
        if (error) {
            const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
            return res.status(status).json({
                error:
                    status === 413
                        ? 'Image exceeds 15 MB'
                        : 'Expected one image file',
            });
        }
        if (!req.file) return res.status(400).json({ error: 'Image required' });
        if (req.file.size > MAX_IMAGE_BYTES) {
            return res.status(413).json({ error: 'Image exceeds 15 MB' });
        }
        const ext = imageExtension(req.file.buffer);
        if (!ext)
            return res.status(415).json({ error: 'Unsupported image type' });
        let temporary;
        try {
            await fs.mkdir(upload.dir, { recursive: true, mode: 0o750 });
            const timestamp = new Date()
                .toISOString()
                .replace(/[-:]/g, '')
                .replace('T', '-')
                .slice(0, 15);
            const name = `${timestamp}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
            temporary = path.join(
                upload.dir,
                `.${name}-${crypto.randomBytes(8).toString('hex')}.tmp`
            );
            // Write and set permissions through one descriptor: O_EXCL
            // never follows a planted symlink, and fchmod cannot be
            // redirected to another file between write and chmod.
            const handle = await fs.open(temporary, 'wx', 0o640);
            try {
                await handle.writeFile(req.file.buffer);
                await handle.chmod(0o640);
            } finally {
                await handle.close();
            }
            await fs.rename(temporary, path.join(upload.dir, name));
            temporary = null;
            await pruneUploads(upload.dir);
            res.json({ path: path.join(upload.hostDir, name) });
        } catch (writeError) {
            if (temporary) await fs.unlink(temporary).catch(() => {});
            next(writeError);
        }
    });
});

module.exports = router;
