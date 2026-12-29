import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import {
  closeRemoteDbSync,
  hasRemoteSnapshotStore,
  listLocalBackupsForPath,
  restoreDatabaseFromRemote,
  runLocalAutomatedBackup,
  scheduleRemoteDbSync,
  syncDatabaseToRemote,
} from './persistence.js';
import { logger } from '../utils/logger.js';

const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'crisco.db');
await restoreDatabaseFromRemote(dbPath);

export const db = new DatabaseSync(dbPath);

db.exec(`PRAGMA journal_mode = WAL;`);
db.exec(`PRAGMA foreign_keys = ON;`);

export function isRemoteDbEnabled(): boolean {
  return hasRemoteSnapshotStore();
}

export function scheduleDbBackup(): void {
  scheduleRemoteDbSync(db, dbPath);
}

export async function flushDbBackup(): Promise<void> {
  await syncDatabaseToRemote(db, dbPath);
}

export async function triggerAutomatedBackup(prefix = 'auto'): Promise<{
  localBackupPath: string | null;
  remoteSynced: boolean;
}> {
  const localBackupPath = runLocalAutomatedBackup(db, dbPath, prefix);
  await syncDatabaseToRemote(db, dbPath);
  return {
    localBackupPath,
    remoteSynced: hasRemoteSnapshotStore(),
  };
}

export function listLocalBackups() {
  return listLocalBackupsForPath(dbPath);
}

export async function closeDbPersistence(): Promise<void> {
  await closeRemoteDbSync(db, dbPath);
}

/** Wraps schema migrations with an automatic pre-migration snapshot and rollback on failure. */
export function runSafeMigration(name: string, fn: () => void): boolean {
  const snapshotPath = runLocalAutomatedBackup(db, dbPath, 'pre-migration');
  try {
    fn();
    return true;
  } catch (err: any) {
    logger.error('Migration failed, rolling back SQLite transaction', {
      migration: name,
      snapshotPath,
      error: err?.message || String(err),
    });
    try {
      db.exec(`ROLLBACK;`);
    } catch {
      // ignore if no active tx
    }
    try {
      db.exec(`PRAGMA foreign_keys = ON;`);
    } catch {
      // ignore
    }
    return false;
  }
}

export function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      phone TEXT DEFAULT '',
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      dob TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      avatar_url TEXT DEFAULT '',
      batting_hand TEXT DEFAULT 'right' CHECK(batting_hand IN ('right','left')),
      bowling_arm TEXT DEFAULT 'right' CHECK(bowling_arm IN ('right','left')),
      bowling_style TEXT DEFAULT 'Medium Fast',
      playing_role TEXT DEFAULT 'Batting Allrounder',
      gender TEXT DEFAULT 'Male',
      location TEXT DEFAULT 'India',
      require_team_approval INTEGER DEFAULT 0,
      role TEXT NOT NULL DEFAULT 'player',
      is_verified INTEGER DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS idempotency_keys (
      id_key TEXT NOT NULL,
      scope TEXT NOT NULL,
      status_code INTEGER NOT NULL,
      response_json TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (id_key, scope)
    );

    CREATE TABLE IF NOT EXISTS captchas (
      id TEXT PRIMARY KEY,
      answer_hash TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      used INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS otp_codes (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      attempts INTEGER DEFAULT 0,
      expires_at INTEGER NOT NULL,
      used INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS connections (
      follower_id TEXT NOT NULL,
      following_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (follower_id, following_id),
      FOREIGN KEY (follower_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (following_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS teams (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      short_name TEXT NOT NULL,
      logo_url TEXT DEFAULT '',
      color TEXT DEFAULT '#009270',
      captain_key TEXT DEFAULT '',
      created_by TEXT,
      invite_code TEXT UNIQUE NOT NULL,
      captain_invite_code TEXT UNIQUE DEFAULT '',
      city TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS team_members (
      id TEXT PRIMARY KEY,
      team_id TEXT NOT NULL,
      user_id TEXT,
      phone TEXT DEFAULT '',
      email TEXT DEFAULT '',
      display_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','pending','unregistered')),
      is_captain INTEGER DEFAULT 0,
      is_wk INTEGER DEFAULT 0,
      batting_hand TEXT DEFAULT 'right' CHECK(batting_hand IN ('right','left')),
      bowling_arm TEXT DEFAULT 'right' CHECK(bowling_arm IN ('right','left')),
      bowling_style TEXT DEFAULT 'Medium Fast',
      playing_role TEXT DEFAULT 'Batter',
      added_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS tournaments (
      id TEXT PRIMARY KEY,
      host_id TEXT,
      name TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'tournament' CHECK(type IN ('tournament','series')),
      format TEXT NOT NULL DEFAULT 'pro' CHECK(format IN ('pro','gully')),
      match_type TEXT NOT NULL DEFAULT 'limited' CHECK(match_type IN ('limited','test')),
      overs_per_innings INTEGER NOT NULL DEFAULT 20,
      start_date TEXT NOT NULL,
      end_date TEXT DEFAULT '',
      venue TEXT DEFAULT '',
      points_win INTEGER NOT NULL DEFAULT 2,
      points_loss INTEGER NOT NULL DEFAULT 0,
      points_tie INTEGER NOT NULL DEFAULT 1,
      points_draw INTEGER NOT NULL DEFAULT 1,
      points_nr INTEGER NOT NULL DEFAULT 1,
      compulsory_chase INTEGER NOT NULL DEFAULT 0,
      schedule_mode TEXT NOT NULL DEFAULT 'round_robin' CHECK(schedule_mode IN ('round_robin','group_wise')),
      status TEXT NOT NULL DEFAULT 'ongoing' CHECK(status IN ('upcoming','ongoing','completed')),
      mot_player_key TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (host_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS tournament_teams (
      tournament_id TEXT NOT NULL,
      team_id TEXT NOT NULL,
      group_name TEXT DEFAULT 'Group A',
      PRIMARY KEY (tournament_id, team_id),
      FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
      FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY,
      host_id TEXT,
      scorer_id TEXT,
      tournament_id TEXT,
      match_number INTEGER DEFAULT 1,
      title TEXT NOT NULL,
      format TEXT NOT NULL DEFAULT 'pro' CHECK(format IN ('pro','gully')),
      match_type TEXT NOT NULL DEFAULT 'limited' CHECK(match_type IN ('limited','test')),
      overs_per_innings INTEGER NOT NULL DEFAULT 20,
      follow_on_threshold INTEGER NOT NULL DEFAULT 200,
      follow_on_enforced INTEGER DEFAULT 0,
      tie_decision_pending INTEGER DEFAULT 0,
      compulsory_chase INTEGER DEFAULT 0,
      stage TEXT NOT NULL DEFAULT 'league' CHECK(stage IN ('league','group','quarterfinal','semifinal','final')),
      group_name TEXT DEFAULT '',
      team_a_id TEXT DEFAULT '',
      team_b_id TEXT DEFAULT '',
      team_a_label TEXT DEFAULT 'TBC',
      team_b_label TEXT DEFAULT 'TBC',
      toss_winner_id TEXT DEFAULT '',
      toss_decision TEXT DEFAULT '' CHECK(toss_decision IN ('','bat','bowl')),
      venue TEXT DEFAULT 'Local Cricket Ground',
      match_date TEXT NOT NULL,
      match_time TEXT NOT NULL,
      umpires TEXT DEFAULT '',
      third_umpire TEXT DEFAULT '',
      referee TEXT DEFAULT '',
      streaming_url TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'upcoming' CHECK(status IN ('upcoming','live','completed')),
      current_innings INTEGER NOT NULL DEFAULT 1,
      batting_first_team_id TEXT DEFAULT '',
      winner_team_id TEXT DEFAULT '',
      result_text TEXT DEFAULT '',
      mom_player_key TEXT DEFAULT '',
      best_batter_key TEXT DEFAULT '',
      best_bowler_key TEXT DEFAULT '',
      is_final INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (host_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (scorer_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS match_squads (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      team_id TEXT NOT NULL,
      player_key TEXT NOT NULL,
      display_name TEXT NOT NULL,
      is_registered INTEGER DEFAULT 1,
      is_accepted INTEGER DEFAULT 1,
      squad_role TEXT NOT NULL DEFAULT 'playing_xi' CHECK(squad_role IN ('playing_xi','sub','impact','bench','support_staff')),
      is_captain INTEGER DEFAULT 0,
      is_wk INTEGER DEFAULT 0,
      batting_hand TEXT DEFAULT 'right',
      bowling_arm TEXT DEFAULT 'right',
      bowling_style TEXT DEFAULT 'Medium Fast',
      playing_role TEXT DEFAULT 'Batter',
      entered_as_impact INTEGER DEFAULT 0,
      batting_order INTEGER DEFAULT 99,
      UNIQUE(match_id, team_id, player_key),
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS match_innings_state (
      match_id TEXT NOT NULL,
      innings_number INTEGER NOT NULL,
      batting_team_id TEXT NOT NULL,
      bowling_team_id TEXT NOT NULL,
      striker_key TEXT DEFAULT '',
      non_striker_key TEXT DEFAULT '',
      bowler_key TEXT DEFAULT '',
      last_bowler_key TEXT DEFAULT '',
      awaiting_next_batter INTEGER DEFAULT 0,
      is_completed INTEGER DEFAULT 0,
      is_super_over INTEGER DEFAULT 0,
      PRIMARY KEY (match_id, innings_number),
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS balls (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      innings_number INTEGER NOT NULL,
      seq INTEGER NOT NULL,
      over_number INTEGER NOT NULL,
      ball_in_over INTEGER NOT NULL,
      striker_key TEXT NOT NULL,
      non_striker_key TEXT NOT NULL,
      bowler_key TEXT NOT NULL,
      runs_scored INTEGER NOT NULL DEFAULT 0,
      extra_type TEXT NOT NULL DEFAULT 'none' CHECK(extra_type IN ('none','wide','noball','bye','legbye')),
      extra_runs INTEGER NOT NULL DEFAULT 0,
      total_runs INTEGER NOT NULL DEFAULT 0,
      is_legal INTEGER NOT NULL DEFAULT 1,
      is_four INTEGER NOT NULL DEFAULT 0,
      is_six INTEGER NOT NULL DEFAULT 0,
      is_wicket INTEGER NOT NULL DEFAULT 0,
      wicket_type TEXT NOT NULL DEFAULT 'none' CHECK(wicket_type IN ('none','bowled','lbw','stumped','caught','run_out','hit_wicket','retired_hurt','retired_declared')),
      dismissed_key TEXT DEFAULT '',
      fielder_key TEXT DEFAULT '',
      fielder_name TEXT DEFAULT '',
      assist_fielder_key TEXT DEFAULT '',
      assist_fielder_name TEXT DEFAULT '',
      runout_end TEXT DEFAULT 'none' CHECK(runout_end IN ('none','batsman_end','bowler_end')),
      direct_throw INTEGER DEFAULT 0,
      half_criss INTEGER DEFAULT 0,
      outfield_zone TEXT DEFAULT '',
      outfield_x REAL DEFAULT 50,
      outfield_y REAL DEFAULT 50,
      commentary TEXT NOT NULL DEFAULT '',
      is_super_over INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_balls_match_inn_seq ON balls(match_id, innings_number, seq);
    CREATE INDEX IF NOT EXISTS idx_team_members_team ON team_members(team_id);
    CREATE INDEX IF NOT EXISTS idx_matches_tournament ON matches(tournament_id);

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      payload_json TEXT DEFAULT '{}',
      is_read INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS scorer_transfers (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      from_user_id TEXT NOT NULL,
      to_user_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'accepted' CHECK(status IN ('pending','accepted','rejected')),
      created_at TEXT NOT NULL,
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS match_likes (
      user_id TEXT NOT NULL,
      match_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, match_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS tournament_likes (
      user_id TEXT NOT NULL,
      tournament_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, tournament_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE
    );
  `);

  // Safe migrations for existing databases
  try {
    const teamCols = db.prepare(`PRAGMA table_info(teams)`).all() as any[];
    if (!teamCols.some((c) => c.name === 'captain_invite_code')) {
      db.exec(`ALTER TABLE teams ADD COLUMN captain_invite_code TEXT DEFAULT ''`);
    }

    const userCols = db.prepare(`PRAGMA table_info(users)`).all() as any[];
    const phoneCol = userCols.find((c) => c.name === 'phone');
    const emailCol = userCols.find((c) => c.name === 'email');
    if ((phoneCol && phoneCol.notnull === 1) || (emailCol && emailCol.notnull === 0)) {
      db.exec(`
        PRAGMA foreign_keys = OFF;
        BEGIN;
        CREATE TABLE users_new (
          id TEXT PRIMARY KEY,
          phone TEXT DEFAULT '',
          email TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL,
          dob TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          avatar_url TEXT DEFAULT '',
          batting_hand TEXT DEFAULT 'right' CHECK(batting_hand IN ('right','left')),
          bowling_arm TEXT DEFAULT 'right' CHECK(bowling_arm IN ('right','left')),
          bowling_style TEXT DEFAULT 'Medium Fast',
          playing_role TEXT DEFAULT 'Batting Allrounder',
          gender TEXT DEFAULT 'Male',
          location TEXT DEFAULT 'India',
          require_team_approval INTEGER DEFAULT 0,
          is_verified INTEGER DEFAULT 1,
          created_at TEXT NOT NULL
        );
        INSERT INTO users_new
        SELECT id, phone,
          CASE WHEN TRIM(COALESCE(email,'')) != '' THEN LOWER(TRIM(email)) ELSE id || '@migrated.local' END,
          name, dob, password_hash, avatar_url, batting_hand, bowling_arm, bowling_style,
          playing_role, gender, location, require_team_approval, is_verified, created_at
        FROM users;
        DROP TABLE users;
        ALTER TABLE users_new RENAME TO users;
        COMMIT;
        PRAGMA foreign_keys = ON;
      `);
    }
    db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users(LOWER(email))`);

    const tmCols = db.prepare(`PRAGMA table_info(team_members)`).all() as any[];
    if (!tmCols.some((c) => c.name === 'email')) {
      db.exec(`ALTER TABLE team_members ADD COLUMN email TEXT DEFAULT ''`);
    }

    const otpCols = db.prepare(`PRAGMA table_info(otp_codes)`).all() as any[];
    if (!otpCols.some((c) => c.name === 'email')) {
      db.exec(`
        DROP TABLE IF EXISTS otp_codes;
        CREATE TABLE otp_codes (
          id TEXT PRIMARY KEY,
          email TEXT NOT NULL,
          code_hash TEXT NOT NULL,
          payload_json TEXT NOT NULL,
          attempts INTEGER DEFAULT 0,
          expires_at INTEGER NOT NULL,
          used INTEGER DEFAULT 0
        );
      `);
    }

    // Ensure teams/tournaments/matches allow NULL host/creator on user account deletion
    const matchCols = db.prepare(`PRAGMA table_info(matches)`).all() as any[];
    const hostCol = matchCols.find((c) => c.name === 'host_id');
    if (hostCol && hostCol.notnull === 1) {
      db.exec(`
        PRAGMA foreign_keys = OFF;
        BEGIN;
        CREATE TABLE teams_new (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          short_name TEXT NOT NULL,
          logo_url TEXT DEFAULT '',
          color TEXT DEFAULT '#009270',
          captain_key TEXT DEFAULT '',
          created_by TEXT,
          invite_code TEXT UNIQUE NOT NULL,
          captain_invite_code TEXT UNIQUE DEFAULT '',
          city TEXT DEFAULT '',
          created_at TEXT NOT NULL,
          FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
        );
        INSERT INTO teams_new SELECT id, name, short_name, logo_url, color, captain_key, created_by, invite_code, captain_invite_code, city, created_at FROM teams;
        DROP TABLE teams;
        ALTER TABLE teams_new RENAME TO teams;

        CREATE TABLE tournaments_new (
          id TEXT PRIMARY KEY,
          host_id TEXT,
          name TEXT NOT NULL,
          type TEXT NOT NULL DEFAULT 'tournament' CHECK(type IN ('tournament','series')),
          format TEXT NOT NULL DEFAULT 'pro' CHECK(format IN ('pro','gully')),
          overs_per_innings INTEGER NOT NULL DEFAULT 20,
          start_date TEXT NOT NULL,
          end_date TEXT DEFAULT '',
          venue TEXT DEFAULT '',
          points_win INTEGER NOT NULL DEFAULT 2,
          points_loss INTEGER NOT NULL DEFAULT 0,
          points_tie INTEGER NOT NULL DEFAULT 1,
          points_nr INTEGER NOT NULL DEFAULT 1,
          status TEXT NOT NULL DEFAULT 'ongoing' CHECK(status IN ('upcoming','ongoing','completed')),
          mot_player_key TEXT DEFAULT '',
          created_at TEXT NOT NULL,
          FOREIGN KEY (host_id) REFERENCES users(id) ON DELETE SET NULL
        );
        INSERT INTO tournaments_new SELECT * FROM tournaments;
        DROP TABLE tournaments;
        ALTER TABLE tournaments_new RENAME TO tournaments;

        CREATE TABLE matches_new (
          id TEXT PRIMARY KEY,
          host_id TEXT,
          scorer_id TEXT,
          tournament_id TEXT,
          match_number INTEGER DEFAULT 1,
          title TEXT NOT NULL,
          format TEXT NOT NULL DEFAULT 'pro' CHECK(format IN ('pro','gully')),
          overs_per_innings INTEGER NOT NULL DEFAULT 20,
          team_a_id TEXT NOT NULL,
          team_b_id TEXT NOT NULL,
          toss_winner_id TEXT DEFAULT '',
          toss_decision TEXT DEFAULT '' CHECK(toss_decision IN ('','bat','bowl')),
          venue TEXT DEFAULT 'Local Cricket Ground',
          match_date TEXT NOT NULL,
          match_time TEXT NOT NULL,
          umpires TEXT DEFAULT '',
          third_umpire TEXT DEFAULT '',
          referee TEXT DEFAULT '',
          streaming_url TEXT DEFAULT '',
          status TEXT NOT NULL DEFAULT 'upcoming' CHECK(status IN ('upcoming','live','completed')),
          current_innings INTEGER NOT NULL DEFAULT 1,
          batting_first_team_id TEXT DEFAULT '',
          winner_team_id TEXT DEFAULT '',
          result_text TEXT DEFAULT '',
          mom_player_key TEXT DEFAULT '',
          best_batter_key TEXT DEFAULT '',
          best_bowler_key TEXT DEFAULT '',
          is_final INTEGER DEFAULT 0,
          created_at TEXT NOT NULL,
          FOREIGN KEY (host_id) REFERENCES users(id) ON DELETE SET NULL,
          FOREIGN KEY (scorer_id) REFERENCES users(id) ON DELETE SET NULL,
          FOREIGN KEY (team_a_id) REFERENCES teams(id),
          FOREIGN KEY (team_b_id) REFERENCES teams(id)
        );
        INSERT INTO matches_new SELECT * FROM matches;
        DROP TABLE matches;
        ALTER TABLE matches_new RENAME TO matches;
        COMMIT;
        PRAGMA foreign_keys = ON;
      `);
    }

    // Feature migrations: Test match, Follow-On, Super Over, Draw points, Compulsory Chase
    const tournColsNow = db.prepare(`PRAGMA table_info(tournaments)`).all() as any[];
    if (!tournColsNow.some((c) => c.name === 'points_draw')) {
      db.exec(`ALTER TABLE tournaments ADD COLUMN points_draw INTEGER NOT NULL DEFAULT 1`);
    }
    if (!tournColsNow.some((c) => c.name === 'compulsory_chase')) {
      db.exec(`ALTER TABLE tournaments ADD COLUMN compulsory_chase INTEGER NOT NULL DEFAULT 0`);
    }
    if (!tournColsNow.some((c) => c.name === 'match_type')) {
      db.exec(`ALTER TABLE tournaments ADD COLUMN match_type TEXT NOT NULL DEFAULT 'limited'`);
    }
    if (!tournColsNow.some((c) => c.name === 'schedule_mode')) {
      db.exec(`ALTER TABLE tournaments ADD COLUMN schedule_mode TEXT NOT NULL DEFAULT 'round_robin'`);
    }

    const matchColsNow = db.prepare(`PRAGMA table_info(matches)`).all() as any[];
    if (!matchColsNow.some((c) => c.name === 'match_type')) {
      db.exec(`ALTER TABLE matches ADD COLUMN match_type TEXT NOT NULL DEFAULT 'limited'`);
    }
    if (!matchColsNow.some((c) => c.name === 'follow_on_threshold')) {
      db.exec(`ALTER TABLE matches ADD COLUMN follow_on_threshold INTEGER NOT NULL DEFAULT 200`);
    }
    if (!matchColsNow.some((c) => c.name === 'follow_on_enforced')) {
      db.exec(`ALTER TABLE matches ADD COLUMN follow_on_enforced INTEGER DEFAULT 0`);
    }
    if (!matchColsNow.some((c) => c.name === 'tie_decision_pending')) {
      db.exec(`ALTER TABLE matches ADD COLUMN tie_decision_pending INTEGER DEFAULT 0`);
    }
    if (!matchColsNow.some((c) => c.name === 'compulsory_chase')) {
      db.exec(`ALTER TABLE matches ADD COLUMN compulsory_chase INTEGER DEFAULT 0`);
    }
    if (!matchColsNow.some((c) => c.name === 'stage')) {
      db.exec(`ALTER TABLE matches ADD COLUMN stage TEXT NOT NULL DEFAULT 'league'`);
    }
    if (!matchColsNow.some((c) => c.name === 'group_name')) {
      db.exec(`ALTER TABLE matches ADD COLUMN group_name TEXT DEFAULT ''`);
    }
    if (!matchColsNow.some((c) => c.name === 'team_a_label')) {
      db.exec(`ALTER TABLE matches ADD COLUMN team_a_label TEXT DEFAULT 'TBC'`);
    }
    if (!matchColsNow.some((c) => c.name === 'team_b_label')) {
      db.exec(`ALTER TABLE matches ADD COLUMN team_b_label TEXT DEFAULT 'TBC'`);
    }

    // Relax strict team FK on matches so TBC knockout matches (team_a_id='', team_b_id='') work seamlessly
    const matchFks = db.prepare(`PRAGMA foreign_key_list(matches)`).all() as any[];
    if (matchFks.some((fk) => fk.table === 'teams')) {
      db.exec(`
        PRAGMA foreign_keys = OFF;
        BEGIN;
        CREATE TABLE matches_tbc_migrated (
          id TEXT PRIMARY KEY,
          host_id TEXT,
          scorer_id TEXT,
          tournament_id TEXT,
          match_number INTEGER DEFAULT 1,
          title TEXT NOT NULL,
          format TEXT NOT NULL DEFAULT 'pro' CHECK(format IN ('pro','gully')),
          match_type TEXT NOT NULL DEFAULT 'limited' CHECK(match_type IN ('limited','test')),
          overs_per_innings INTEGER NOT NULL DEFAULT 20,
          follow_on_threshold INTEGER NOT NULL DEFAULT 200,
          follow_on_enforced INTEGER DEFAULT 0,
          tie_decision_pending INTEGER DEFAULT 0,
          compulsory_chase INTEGER DEFAULT 0,
          stage TEXT NOT NULL DEFAULT 'league' CHECK(stage IN ('league','group','quarterfinal','semifinal','final')),
          group_name TEXT DEFAULT '',
          team_a_id TEXT DEFAULT '',
          team_b_id TEXT DEFAULT '',
          team_a_label TEXT DEFAULT 'TBC',
          team_b_label TEXT DEFAULT 'TBC',
          toss_winner_id TEXT DEFAULT '',
          toss_decision TEXT DEFAULT '' CHECK(toss_decision IN ('','bat','bowl')),
          venue TEXT DEFAULT 'Local Cricket Ground',
          match_date TEXT NOT NULL,
          match_time TEXT NOT NULL,
          umpires TEXT DEFAULT '',
          third_umpire TEXT DEFAULT '',
          referee TEXT DEFAULT '',
          streaming_url TEXT DEFAULT '',
          status TEXT NOT NULL DEFAULT 'upcoming' CHECK(status IN ('upcoming','live','completed')),
          current_innings INTEGER NOT NULL DEFAULT 1,
          batting_first_team_id TEXT DEFAULT '',
          winner_team_id TEXT DEFAULT '',
          result_text TEXT DEFAULT '',
          mom_player_key TEXT DEFAULT '',
          best_batter_key TEXT DEFAULT '',
          best_bowler_key TEXT DEFAULT '',
          is_final INTEGER DEFAULT 0,
          created_at TEXT NOT NULL,
          FOREIGN KEY (host_id) REFERENCES users(id) ON DELETE SET NULL,
          FOREIGN KEY (scorer_id) REFERENCES users(id) ON DELETE SET NULL
        );
        INSERT INTO matches_tbc_migrated (
          id, host_id, scorer_id, tournament_id, match_number, title, format, match_type, overs_per_innings,
          follow_on_threshold, follow_on_enforced, tie_decision_pending, compulsory_chase,
          stage, group_name, team_a_id, team_b_id, team_a_label, team_b_label,
          toss_winner_id, toss_decision, venue, match_date, match_time,
          umpires, third_umpire, referee, streaming_url, status, current_innings,
          batting_first_team_id, winner_team_id, result_text, mom_player_key,
          best_batter_key, best_bowler_key, is_final, created_at
        )
        SELECT
          id, host_id, scorer_id, tournament_id, match_number, title, format,
          COALESCE(match_type, 'limited'), overs_per_innings,
          COALESCE(follow_on_threshold, 200), COALESCE(follow_on_enforced, 0),
          COALESCE(tie_decision_pending, 0), COALESCE(compulsory_chase, 0),
          COALESCE(stage, 'league'), COALESCE(group_name, ''),
          COALESCE(team_a_id, ''), COALESCE(team_b_id, ''),
          COALESCE(team_a_label, 'TBC'), COALESCE(team_b_label, 'TBC'),
          toss_winner_id, toss_decision, venue, match_date, match_time,
          umpires, third_umpire, referee, streaming_url, status, current_innings,
          batting_first_team_id, winner_team_id, result_text, mom_player_key,
          best_batter_key, best_bowler_key, is_final, created_at
        FROM matches;
        DROP TABLE matches;
        ALTER TABLE matches_tbc_migrated RENAME TO matches;
        COMMIT;
        PRAGMA foreign_keys = ON;
      `);
    }

    const innColsNow = db.prepare(`PRAGMA table_info(match_innings_state)`).all() as any[];
    if (!innColsNow.some((c) => c.name === 'is_super_over')) {
      db.exec(`ALTER TABLE match_innings_state ADD COLUMN is_super_over INTEGER DEFAULT 0`);
    }

    const userColsNow = db.prepare(`PRAGMA table_info(users)`).all() as any[];
    if (!userColsNow.some((c) => c.name === 'role')) {
      runSafeMigration('add_users_role', () => {
        db.exec(`ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'player'`);
      });
    }
  } catch {
    db.exec(`PRAGMA foreign_keys = ON;`);
  }
}
