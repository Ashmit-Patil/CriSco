import { Router } from 'express';
import { z } from 'zod';
import { db, flushDbBackup } from '../db/database.js';
import {
  normalizeEmail,
  optionalAuth,
  requireAuth,
  type AuthenticatedRequest,
} from '../utils/security.js';
import { computePlayerProfile } from '../utils/tournamentEngine.js';
import { cacheGet, cacheInvalidatePrefix, cacheSet } from '../utils/cache.js';
import { convertImageInputToWebP } from '../utils/imageProcessor.js';

export const usersRouter = Router();

usersRouter.get('/search', requireAuth, (req, res) => {
  const q = String(req.query.q || '').trim();
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(50, Math.max(1, Number(req.query.limit || 20)));
  const offset = (page - 1) * limit;

  if (!q) {
    const total = (db.prepare(`SELECT COUNT(*) as c FROM users`).get() as any)?.c || 0;
    const rows = db
      .prepare(
        `SELECT id, name, email, avatar_url, batting_hand, bowling_arm, bowling_style, playing_role, location, role
         FROM users LIMIT ? OFFSET ?`
      )
      .all(limit, offset);
    res.json({
      users: rows,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        hasMore: offset + rows.length < total,
      },
    });
    return;
  }
  const likeQ = `%${q}%`;
  const emailLike = `%${normalizeEmail(q)}%`;
  const total =
    (
      db
        .prepare(`SELECT COUNT(*) as c FROM users WHERE name LIKE ? OR LOWER(email) LIKE ?`)
        .get(likeQ, emailLike) as any
    )?.c || 0;
  const rows = db
    .prepare(
      `SELECT id, name, email, avatar_url, batting_hand, bowling_arm, bowling_style, playing_role, location, role
       FROM users WHERE name LIKE ? OR LOWER(email) LIKE ? LIMIT ? OFFSET ?`
    )
    .all(likeQ, emailLike, limit, offset);
  res.json({
    users: rows,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      hasMore: offset + rows.length < total,
    },
  });
});

usersRouter.get('/lookup', requireAuth, (req, res) => {
  const rawEmail = String(req.query.email || '').trim();
  if (!rawEmail) {
    res.json({ found: false, user: null });
    return;
  }
  const norm = normalizeEmail(rawEmail);
  const foundUser = db
    .prepare(
      `SELECT id, name, email, avatar_url, batting_hand, bowling_arm, bowling_style, playing_role, location
       FROM users WHERE LOWER(email) = LOWER(?)`
    )
    .get(norm) as any;
  res.json({ found: Boolean(foundUser), user: foundUser || null });
});

usersRouter.get('/profile/:playerKey', optionalAuth, async (req: AuthenticatedRequest, res) => {
  const playerKey = decodeURIComponent(String(req.params.playerKey));
  const cacheKey = `profile:${playerKey}`;
  let data = await cacheGet<ReturnType<typeof computePlayerProfile>>(cacheKey);
  if (!data) {
    data = computePlayerProfile(playerKey);
    if (data) {
      await cacheSet(cacheKey, data, 20);
    }
  }
  if (!data) {
    res.status(404).json({ error: 'Player profile not found' });
    return;
  }
  let isFollowing = false;
  let viewerFollowingIds: string[] = [];
  if (req.user) {
    const fRows = db
      .prepare(`SELECT following_id FROM connections WHERE follower_id = ?`)
      .all(req.user.userId) as { following_id: string }[];
    viewerFollowingIds = fRows.map((r) => r.following_id);
    if (data.profile.userId && req.user.userId !== data.profile.userId) {
      isFollowing = viewerFollowingIds.includes(data.profile.userId);
    }
  }
  res.json({ ...data, isFollowing, viewerFollowingIds });
});

const updateProfileSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  dob: z.string().min(4).max(20).optional(),
  avatar_url: z.string().max(500000).optional(),
  batting_hand: z.enum(['right', 'left']).optional(),
  bowling_arm: z.enum(['right', 'left']).optional(),
  bowling_style: z.string().max(50).optional(),
  playing_role: z.string().max(50).optional(),
  gender: z.string().max(30).optional(),
  location: z.string().max(100).optional(),
  require_team_approval: z.boolean().optional(),
});

usersRouter.patch('/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile fields' });
    return;
  }
  const d = parsed.data;
  const userId = req.user!.userId;
  const cur = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as any;
  if (!cur) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  const nextAvatar =
    d.avatar_url !== undefined ? await convertImageInputToWebP(d.avatar_url, 512) : cur.avatar_url;

  db.prepare(
    `UPDATE users SET
      name = ?, dob = ?, avatar_url = ?, batting_hand = ?, bowling_arm = ?, bowling_style = ?,
      playing_role = ?, gender = ?, location = ?, require_team_approval = ?
     WHERE id = ?`
  ).run(
    d.name ?? cur.name,
    d.dob ?? cur.dob,
    nextAvatar,
    d.batting_hand ?? cur.batting_hand,
    d.bowling_arm ?? cur.bowling_arm,
    d.bowling_style ?? cur.bowling_style,
    d.playing_role ?? cur.playing_role,
    d.gender ?? cur.gender,
    d.location ?? cur.location,
    d.require_team_approval !== undefined ? (d.require_team_approval ? 1 : 0) : cur.require_team_approval,
    userId
  );

  // Sync name & cricketing details to active team_members & match_squads
  db.prepare(
    `UPDATE team_members SET display_name = ?, batting_hand = ?, bowling_arm = ?, bowling_style = ?, playing_role = ?
     WHERE user_id = ?`
  ).run(
    d.name ?? cur.name,
    d.batting_hand ?? cur.batting_hand,
    d.bowling_arm ?? cur.bowling_arm,
    d.bowling_style ?? cur.bowling_style,
    d.playing_role ?? cur.playing_role,
    userId
  );

  await cacheInvalidatePrefix(`profile:user:${userId}`);
  const updated = db
    .prepare(
      `SELECT id, email, name, dob, avatar_url, batting_hand, bowling_arm, bowling_style, playing_role, gender, location, require_team_approval, role, created_at FROM users WHERE id = ?`
    )
    .get(userId);
  res.json({ user: updated });
});

usersRouter.post('/:targetId/follow', requireAuth, (req: AuthenticatedRequest, res) => {
  const targetId = String(req.params.targetId);
  const me = req.user!.userId;
  if (targetId === me) {
    res.status(400).json({ error: 'Cannot follow yourself' });
    return;
  }
  const target = db.prepare(`SELECT id FROM users WHERE id = ?`).get(targetId);
  if (!target) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  db.prepare(
    `INSERT OR IGNORE INTO connections (follower_id, following_id, created_at) VALUES (?, ?, ?)`
  ).run(me, targetId, new Date().toISOString());
  res.json({ following: true });
});

usersRouter.delete('/:targetId/follow', requireAuth, (req: AuthenticatedRequest, res) => {
  const targetId = String(req.params.targetId);
  db.prepare(`DELETE FROM connections WHERE follower_id = ? AND following_id = ?`).run(
    req.user!.userId,
    targetId
  );
  res.json({ following: false });
});

usersRouter.get('/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare(`SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`)
    .all(req.user!.userId);
  res.json({ notifications: rows });
});

usersRouter.post('/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`).run(
    String(req.params.id),
    req.user!.userId
  );
  res.json({ ok: true });
});

// Delete user profile completely while keeping match scorecards & match squads intact with their username
usersRouter.delete('/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.userId;
  const existing = db.prepare(`SELECT id FROM users WHERE id = ?`).get(userId);
  if (!existing) {
    res.status(404).json({ error: 'Account not found' });
    return;
  }

  db.exec('BEGIN');
  try {
    // Unlink creator/host/scorer ownership so historical matches/tournaments remain intact
    db.prepare(`UPDATE teams SET created_by = NULL WHERE created_by = ?`).run(userId);
    db.prepare(`UPDATE teams SET captain_key = '' WHERE captain_key = ?`).run(`user:${userId}`);
    db.prepare(`UPDATE tournaments SET host_id = NULL WHERE host_id = ?`).run(userId);
    db.prepare(`UPDATE matches SET host_id = NULL WHERE host_id = ?`).run(userId);
    db.prepare(`UPDATE matches SET scorer_id = NULL WHERE scorer_id = ?`).run(userId);

    // Remove user profile memberships, social connections, likes, notifications, and transfers
    db.prepare(`DELETE FROM team_members WHERE user_id = ?`).run(userId);
    db.prepare(`DELETE FROM connections WHERE follower_id = ? OR following_id = ?`).run(userId, userId);
    db.prepare(`DELETE FROM notifications WHERE user_id = ?`).run(userId);
    db.prepare(`DELETE FROM match_likes WHERE user_id = ?`).run(userId);
    db.prepare(`DELETE FROM tournament_likes WHERE user_id = ?`).run(userId);
    db.prepare(`DELETE FROM scorer_transfers WHERE from_user_id = ? OR to_user_id = ?`).run(userId, userId);

    // Notice: match_squads and balls keep player_key = 'user:<userId>' and display_name
    // so match scorecards and squads continue displaying the exact same username.
    db.prepare(`DELETE FROM users WHERE id = ?`).run(userId);
    db.exec('COMMIT');
    await flushDbBackup();
    res.json({ deleted: true });
  } catch (err: any) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: err.message || 'Failed to delete profile' });
  }
});
