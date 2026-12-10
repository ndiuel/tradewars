import { db } from "@/lib/db";
import {
  getTournament,
  getUserTournaments,
  listTournaments,
} from "@/lib/tournaments";

export type Profile = {
  pkh: string;
  username: string;
  bio: string;
  avatarColor: string;
  twitter: string | null;
  createdAt: number;
  updatedAt: number;
};

export type ProfileView = {
  profile: Profile;
  stats: {
    joined: number;
    wins: number;
    following: number;
    followers: number;
  };
  activity: ActivityItem[];
  tournaments: ReturnType<typeof listTournaments>;
};

export type ActivityItem = {
  id: number;
  pkh: string;
  username: string;
  avatarColor: string;
  tournamentId: string | null;
  tournamentName: string | null;
  kind: string;
  message: string;
  createdAt: number;
};

export type CommentItem = {
  id: number;
  tournamentId: string;
  pkh: string;
  username: string;
  avatarColor: string;
  body: string;
  createdAt: number;
};

const COLORS = [
  "#c2f23c",
  "#3dd6f5",
  "#ff7a6e",
  "#f5b93d",
  "#b18cff",
  "#52e0a4",
];

export function fallbackUsername(pkh: string): string {
  return `Trader ${pkh.slice(0, 6)}`;
}

export function profileFor(pkh: string): Profile {
  const row = db
    .prepare(`SELECT * FROM profiles WHERE pkh = ?`)
    .get(pkh) as
    | {
        pkh: string;
        username: string | null;
        bio: string;
        avatar_color: string;
        twitter: string | null;
        created_at: number;
        updated_at: number;
      }
    | undefined;
  if (!row) {
    return {
      pkh,
      username: fallbackUsername(pkh),
      bio: "",
      avatarColor: COLORS[Number.parseInt(pkh.slice(0, 2), 16) % COLORS.length] ?? COLORS[0]!,
      twitter: null,
      createdAt: 0,
      updatedAt: 0,
    };
  }
  return {
    pkh: row.pkh,
    username: row.username ?? fallbackUsername(row.pkh),
    bio: row.bio,
    avatarColor: row.avatar_color,
    twitter: row.twitter,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function upsertProfile(
  pkh: string,
  input: { username?: string; bio?: string; avatarColor?: string; twitter?: string },
): Profile {
  const username = input.username?.trim() || null;
  if (username && !/^[a-zA-Z0-9_]{2,24}$/.test(username)) {
    throw new Error("Username must be 2–24 letters, numbers or underscores");
  }
  const bio = (input.bio ?? "").slice(0, 240);
  const avatarColor = /^#[0-9a-fA-F]{6}$/.test(input.avatarColor ?? "")
    ? input.avatarColor!
    : profileFor(pkh).avatarColor;
  const twitter = input.twitter?.replace(/^@/, "").slice(0, 15) || null;
  try {
    db.prepare(
      `INSERT INTO profiles (pkh, username, bio, avatar_color, twitter)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(pkh) DO UPDATE SET
         username = excluded.username,
         bio = excluded.bio,
         avatar_color = excluded.avatar_color,
         twitter = excluded.twitter,
         updated_at = unixepoch() * 1000`,
    ).run(pkh, username, bio, avatarColor, twitter);
  } catch (error) {
    if (String(error).includes("UNIQUE")) {
      throw new Error("That username is already taken");
    }
    throw error;
  }
  return profileFor(pkh);
}

export function follow(followerPkh: string, followingPkh: string): void {
  if (followerPkh === followingPkh) throw new Error("You cannot follow yourself");
  db.prepare(
    `INSERT INTO follows (follower_pkh, following_pkh) VALUES (?, ?)
     ON CONFLICT(follower_pkh, following_pkh) DO NOTHING`,
  ).run(followerPkh, followingPkh);
}

export function unfollow(followerPkh: string, followingPkh: string): void {
  db.prepare(
    `DELETE FROM follows WHERE follower_pkh = ? AND following_pkh = ?`,
  ).run(followerPkh, followingPkh);
}

export function followState(followerPkh: string, followingPkh: string) {
  const row = db
    .prepare(
      `SELECT 1 FROM follows WHERE follower_pkh = ? AND following_pkh = ?`,
    )
    .get(followerPkh, followingPkh);
  return {
    following: Boolean(row),
    followers: followerCount(followingPkh),
    followingCount: followingCount(followerPkh),
  };
}

export function followerCount(pkh: string): number {
  const row = db
    .prepare(`SELECT COUNT(*) AS count FROM follows WHERE following_pkh = ?`)
    .get(pkh) as { count: number };
  return row.count;
}

export function followingCount(pkh: string): number {
  const row = db
    .prepare(`SELECT COUNT(*) AS count FROM follows WHERE follower_pkh = ?`)
    .get(pkh) as { count: number };
  return row.count;
}

export function recordActivity(input: {
  pkh: string;
  kind: string;
  message: string;
  tournamentId?: string;
  metadata?: unknown;
}): void {
  db.prepare(
    `INSERT INTO activity (pkh, tournament_id, kind, message, metadata_json)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(
    input.pkh,
    input.tournamentId ?? null,
    input.kind,
    input.message.slice(0, 300),
    input.metadata ? JSON.stringify(input.metadata) : null,
  );
}

export function activityFeed(options: {
  viewerPkh?: string;
  followingOnly?: boolean;
  limit?: number;
}): ActivityItem[] {
  const limit = options.limit ?? 30;
  let rows: {
    id: number;
    pkh: string;
    tournament_id: string | null;
    kind: string;
    message: string;
    created_at: number;
    tournament_name: string | null;
  }[];
  if (options.followingOnly && options.viewerPkh) {
    rows = db
      .prepare(
        `SELECT a.*, t.name AS tournament_name
         FROM activity a
         LEFT JOIN tournaments t ON t.id = a.tournament_id
         WHERE a.pkh = ? OR a.pkh IN (
           SELECT following_pkh FROM follows WHERE follower_pkh = ?
         )
         ORDER BY a.created_at DESC, a.id DESC LIMIT ?`,
      )
      .all(options.viewerPkh, options.viewerPkh, limit) as typeof rows;
  } else {
    rows = db
      .prepare(
        `SELECT a.*, t.name AS tournament_name
         FROM activity a
         LEFT JOIN tournaments t ON t.id = a.tournament_id
         ORDER BY a.created_at DESC, a.id DESC LIMIT ?`,
      )
      .all(limit) as typeof rows;
  }
  return rows.map((row) => {
    const profile = profileFor(row.pkh);
    return {
      id: row.id,
      pkh: row.pkh,
      username: profile.username,
      avatarColor: profile.avatarColor,
      tournamentId: row.tournament_id,
      tournamentName: row.tournament_name,
      kind: row.kind,
      message: row.message,
      createdAt: row.created_at,
    };
  });
}

export function activityForPkh(pkh: string, limit = 12): ActivityItem[] {
  const rows = db
    .prepare(
      `SELECT a.*, t.name AS tournament_name
       FROM activity a
       LEFT JOIN tournaments t ON t.id = a.tournament_id
       WHERE a.pkh = ?
       ORDER BY a.created_at DESC, a.id DESC LIMIT ?`,
    )
    .all(pkh, limit) as {
    id: number;
    pkh: string;
    tournament_id: string | null;
    kind: string;
    message: string;
    created_at: number;
    tournament_name: string | null;
  }[];
  return rows.map((row) => {
    const profile = profileFor(row.pkh);
    return {
      id: row.id,
      pkh: row.pkh,
      username: profile.username,
      avatarColor: profile.avatarColor,
      tournamentId: row.tournament_id,
      tournamentName: row.tournament_name,
      kind: row.kind,
      message: row.message,
      createdAt: row.created_at,
    };
  });
}

export function getComments(tournamentId: string, limit = 50): CommentItem[] {
  const rows = db
    .prepare(
      `SELECT * FROM comments WHERE tournament_id = ?
       ORDER BY created_at ASC, id ASC LIMIT ?`,
    )
    .all(tournamentId, limit) as {
    id: number;
    tournament_id: string;
    pkh: string;
    body: string;
    created_at: number;
  }[];
  return rows.map((row) => {
    const profile = profileFor(row.pkh);
    return {
      id: row.id,
      tournamentId: row.tournament_id,
      pkh: row.pkh,
      username: profile.username,
      avatarColor: profile.avatarColor,
      body: row.body,
      createdAt: row.created_at,
    };
  });
}

export function addComment(input: {
  tournamentId: string;
  pkh: string;
  body: string;
}): CommentItem {
  const tournament = getTournament(input.tournamentId);
  if (!tournament) throw new Error("Tournament not found");
  const body = input.body.trim();
  if (body.length < 1 || body.length > 500) {
    throw new Error("Comment must be 1–500 characters");
  }
  const recent = db
    .prepare(
      `SELECT COUNT(*) AS count FROM comments
       WHERE pkh = ? AND created_at > ?`,
    )
    .get(input.pkh, Date.now() - 60_000) as { count: number };
  if (recent.count >= 5) {
    throw new Error("Slow down — five comments per minute");
  }
  db.prepare(
    `INSERT INTO comments (tournament_id, pkh, body) VALUES (?, ?, ?)`,
  ).run(input.tournamentId, input.pkh, body);
  const row = db.prepare(`SELECT last_insert_rowid() AS id`).get() as {
    id: number;
  };
  const comment = getComments(input.tournamentId, 500).find(
    (item) => item.id === row.id,
  );
  if (!comment) throw new Error("Comment failed");
  return comment;
}

export function traderStats(pkh: string) {
  const joined = db
    .prepare(`SELECT COUNT(*) AS count FROM participants WHERE pkh = ?`)
    .get(pkh) as { count: number };
  const settlements = db
    .prepare(`SELECT winners_json FROM settlements`)
    .all() as { winners_json: string }[];
  let wins = 0;
  for (const settlement of settlements) {
    try {
      const winners = JSON.parse(settlement.winners_json) as {
        participant: string;
      }[];
      if (winners.some((winner) => winner.participant === pkh)) wins += 1;
    } catch {
      // ignore malformed legacy rows
    }
  }
  return {
    joined: joined.count,
    wins,
    following: followingCount(pkh),
    followers: followerCount(pkh),
  };
}

export function profileView(pkh: string): ProfileView {
  return {
    profile: profileFor(pkh),
    stats: traderStats(pkh),
    activity: activityForPkh(pkh, 12),
    tournaments: getUserTournaments(pkh).filter(
      (tournament) => tournament.visibility === "public",
    ),
  };
}

export function upcomingFixtures(limit = 12) {
  const now = Date.now();
  return listTournaments({ visibility: "public", limit: 100 })
    .filter(
      (tournament) =>
        ["created", "registration_open"].includes(tournament.status) &&
        tournament.start_time > now,
    )
    .sort((a, b) => a.start_time - b.start_time)
    .slice(0, limit);
}
