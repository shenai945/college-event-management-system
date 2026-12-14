require("dotenv").config();
const express = require("express");
const cors = require("cors");
const jwt = require("jsonwebtoken");
const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");
const { Pool } = require("pg");
const {
  isTeamCategory,
  shuffleArray,
  nextPowerOfTwo,
  parseNumericScore,
  calculateGroupStandings,
  generateRoundRobinPairs,
  createDepartmentAwarePairs,
  generateTeamTournamentDraw,
  generateNonTeamTournamentDraw,
  syncTournamentProgression,
  buildEnrichedDrawResponse,
} = require("./tournamentLogic");
const app = express();
app.use(cors());
app.use(express.json());

// ============================================================
// AUTHENTICATION CONFIG & MIDDLEWARE
// ============================================================
const JWT_SECRET = process.env.JWT_SECRET || "famt_arena_fallback_secret_key_2026";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "FamtArena@Admin2026";

function requireAdmin(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      success: false,
      message: "Unauthorized: Admin authentication token required",
    });
  }

  const token = authHeader.split(" ")[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (decoded.role !== "admin") {
      return res.status(403).json({
        success: false,
        message: "Forbidden: Admin privileges required",
      });
    }
    req.admin = decoded;
    next();
  } catch (err) {
    return res.status(401).json({
      success: false,
      message: "Unauthorized: Invalid or expired token",
    });
  }
}

// ============================================================
// ADMIN AUTHENTICATION ENDPOINTS
// ============================================================
app.post("/api/admin/login", (req, res) => {
  const { password } = req.body;
  if (!password) {
    return res.status(400).json({
      success: false,
      message: "Password is required",
    });
  }

  if (password !== ADMIN_PASSWORD) {
    return res.status(401).json({
      success: false,
      message: "Invalid admin password",
    });
  }

  const token = jwt.sign({ role: "admin" }, JWT_SECRET, {
    expiresIn: "12h",
  });

  return res.json({
    success: true,
    message: "Admin authentication successful",
    token,
  });
});

app.get("/api/admin/verify", requireAdmin, (req, res) => {
  return res.json({
    success: true,
    message: "Admin session is valid",
    admin: true,
  });
});

// ============================================================
// DATABASE
// ============================================================
const pool = new Pool({
connectionString: process.env.DATABASE_URL,
});
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({
adapter,
});

// ============================================================
// PUBLIC VISIBILITY SETTINGS STORAGE & INITIALIZATION
// ============================================================
const DEFAULT_VISIBILITY = {
  pointTable: true,
  schedule: true,
  liveScores: true,
  results: true,
  groupStandings: true,
  draws: true,
  medalists: true,
};

async function initPublicSettingsTable() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS public_settings (
        key VARCHAR(100) PRIMARY KEY,
        value JSONB NOT NULL,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);
    const { rows } = await pool.query(
      "SELECT value FROM public_settings WHERE key = 'visibility' LIMIT 1"
    );
    if (rows.length === 0) {
      await pool.query(
        "INSERT INTO public_settings (key, value) VALUES ('visibility', $1)",
        [JSON.stringify(DEFAULT_VISIBILITY)]
      );
    }
  } catch (err) {
    console.error("initPublicSettingsTable error:", err);
  }
}
initPublicSettingsTable();
// ============================================================
// CATEGORY POINT SCHEME RESOLVER
// ============================================================
function resolveCategoryPoints(category, pointScheme) {
  const catName = category?.name || "";
  const isTeam = isTeamCategory(category);
  const isRelay = catName.toLowerCase().includes("relay");
  const isDoublesOrMixed =
    catName.toLowerCase().includes("doubles") ||
    catName.toLowerCase().includes("mixed");

  const defaultGold = isTeam ? 25 : (isRelay ? 15 : (isDoublesOrMixed ? 10 : 5));
  const defaultSilver = isTeam ? 15 : (isRelay ? 10 : (isDoublesOrMixed ? 7 : 3));
  const defaultBronze = isTeam ? 0 : (isRelay ? 5 : (isDoublesOrMixed ? 4 : 1));

  const goldPoints = Number(pointScheme?.goldPoints ?? defaultGold);
  const silverPoints = Number(pointScheme?.silverPoints ?? defaultSilver);
  const bronzePoints = Number(pointScheme?.bronzePoints ?? defaultBronze);

  return { goldPoints, silverPoints, bronzePoints };
}

// ============================================================
// RECALCULATE DEPARTMENT STANDINGS
// CompetitionResult is the single source of truth.
// ============================================================
async function recalculateDepartmentStandings(
  tx = prisma,
  year = "2026-27"
) {
  // 1. Fetch all departments
  const departments = await tx.department.findMany({
    select: {
      id: true,
      name: true,
      code: true,
    },
  });

  // 2. Fetch all categories and point schemes for exact category-based points calculation
  const allCategories = await tx.sportCategory.findMany({
    include: {
      sport: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  });
  const categoryMap = new Map();
  for (const cat of allCategories) {
    categoryMap.set(cat.id, cat);
  }

  const pointSchemes = await tx.pointScheme.findMany({
    where: { year },
    orderBy: { id: "desc" },
  });
  const schemeMap = new Map();
  for (const ps of pointSchemes) {
    if (!schemeMap.has(ps.categoryId)) {
      schemeMap.set(ps.categoryId, ps);
    }
  }

  // 3. Fetch all CompetitionResult records for this year (ordered latest first)
  const results = await tx.competitionResult.findMany({
    where: {
      year,
    },
    include: {
      entry: {
        select: {
          id: true,
          name: true,
          departmentId: true,
        },
      },
      category: {
        select: {
          id: true,
          name: true,
          sportId: true,
        },
      },
    },
    orderBy: [{ id: "desc" }],
  });

  // 4. Fetch manual point adjustments
  let adjustments = [];
  try {
    if (tx.pointAdjustment) {
      adjustments = await tx.pointAdjustment.findMany({
        where: {
          year,
        },
      });
    }
  } catch (adjErr) {
    adjustments = [];
  }

  // 5. Initialize fresh zero totals for every department
  const totals = new Map();
  for (const dept of departments) {
    totals.set(dept.id, {
      departmentId: dept.id,
      gold: 0,
      silver: 0,
      bronze: 0,
      goldPoints: 0,
      silverPoints: 0,
      bronzePoints: 0,
      competitionPoints: 0,
      manualPoints: 0,
      points: 0,
    });
  }

  // 6. Deduplicate & calculate points from saved results
  // Enforce: at most 1 Gold (pos 1), 1 Silver (pos 2), 1 Bronze (pos 3) per category.
  const categoryPositionAssigned = new Set();
  const duplicateResultIdsToDelete = [];

  for (const result of results) {
    const catId = result.categoryId;
    const pos = result.position;
    const deptId = result.entry?.departmentId;

    // Only medal positions 1, 2, 3 earn points
    if (!pos || pos < 1 || pos > 3 || !deptId) {
      continue;
    }

    const posKey = `${catId}_pos_${pos}`;
    if (categoryPositionAssigned.has(posKey)) {
      // Duplicate position found in same category - mark older record for cleanup
      duplicateResultIdsToDelete.push(result.id);
      continue;
    }
    categoryPositionAssigned.add(posKey);

    if (!totals.has(deptId)) {
      totals.set(deptId, {
        departmentId: deptId,
        gold: 0,
        silver: 0,
        bronze: 0,
        goldPoints: 0,
        silverPoints: 0,
        bronzePoints: 0,
        competitionPoints: 0,
        manualPoints: 0,
        points: 0,
      });
    }

    const standing = totals.get(deptId);
    const categoryObj = categoryMap.get(catId);
    const schemeObj = schemeMap.get(catId);
    const { goldPoints, silverPoints, bronzePoints } = resolveCategoryPoints(
      categoryObj,
      schemeObj
    );

    let awardPts = 0;
    if (pos === 1 || result.medal === "GOLD") {
      awardPts = goldPoints;
      standing.gold += 1;
      standing.goldPoints += awardPts;
    } else if (pos === 2 || result.medal === "SILVER") {
      awardPts = silverPoints;
      standing.silver += 1;
      standing.silverPoints += awardPts;
    } else if (pos === 3 || result.medal === "BRONZE") {
      awardPts = bronzePoints;
      standing.bronze += 1;
      standing.bronzePoints += awardPts;
    }

    standing.competitionPoints += awardPts;
    standing.points += awardPts;

    // Sync pointsAwarded on the CompetitionResult record if it differed
    if (result.pointsAwarded !== awardPts) {
      await tx.competitionResult
        .update({
          where: { id: result.id },
          data: { pointsAwarded: awardPts },
        })
        .catch(() => {});
    }
  }

  // Clean up any stale duplicate results found
  if (duplicateResultIdsToDelete.length > 0) {
    await tx.competitionResult
      .deleteMany({
        where: { id: { in: duplicateResultIdsToDelete } },
      })
      .catch(() => {});
  }

  // 7. Add manual adjustments (strictly separated from competition points)
  for (const adj of adjustments) {
    if (!totals.has(adj.departmentId)) {
      totals.set(adj.departmentId, {
        departmentId: adj.departmentId,
        gold: 0,
        silver: 0,
        bronze: 0,
        goldPoints: 0,
        silverPoints: 0,
        bronzePoints: 0,
        competitionPoints: 0,
        manualPoints: 0,
        points: 0,
      });
    }
    const standing = totals.get(adj.departmentId);
    const pts = Number(adj.points || 0);
    standing.manualPoints += pts;
    standing.points += pts;
  }

  // 8. Persist fresh recalculated totals in PostgreSQL
  for (const [departmentId, standing] of totals) {
    await tx.departmentStanding.upsert({
      where: {
        departmentId,
      },
      update: {
        gold: standing.gold,
        silver: standing.silver,
        bronze: standing.bronze,
        competitionPoints: standing.competitionPoints,
        manualPoints: standing.manualPoints,
        points: standing.points,
      },
      create: {
        departmentId,
        gold: standing.gold,
        silver: standing.silver,
        bronze: standing.bronze,
        competitionPoints: standing.competitionPoints,
        manualPoints: standing.manualPoints,
        points: standing.points,
      },
    });
  }

  return totals;
}

// ============================================================
// AUDIT LOG HELPER
// ============================================================
async function logAudit(
tx = prisma,
{
action,
category = null,
entityType = null,
entityId = null,
adminUser = "admin",
details = null,
reason = null,
oldValue = null,
newValue = null,
}
) {
  try {
    const client = tx || prisma;
    if (!client || !client.auditLog) return null;
    return await client.auditLog.create({
data: {
action,
category: category ? String(category) : null,
entityType: entityType ? String(entityType) : null,
entityId: entityId ? Number(entityId) : null,
adminUser: adminUser || "admin",
details: details
? typeof details === "object"
? JSON.stringify(details)
: String(details)
: null,
reason: reason ? String(reason) : null,
oldValue: oldValue
? typeof oldValue === "object"
? JSON.stringify(oldValue)
: String(oldValue)
: null,
newValue: newValue
? typeof newValue === "object"
? JSON.stringify(newValue)
: String(newValue)
: null,
},
});
} catch (err) {
console.error("Audit log error:", err);
}
}
// ============================================================
// CREATE / REPLACE COMPETITION RESULT
// ============================================================
async function saveCompetitionResult(
tx,
{
categoryId,
entryId,
position,
medal,
pointsAwarded,
year = "2026-27",
}
) {
return tx.competitionResult.upsert({
where: {
categoryId_entryId_year: {
categoryId,
entryId,
year,
},
},
update: {
position,
medal,
pointsAwarded,
updatedAt: new Date(),
},
create: {
categoryId,
entryId,
position,
medal,
pointsAwarded,
year,
},
});
}
// ============================================================
// BASIC
// ============================================================
app.get("/", (req, res) => {
res.json({
success: true,
message: "FAMT Arena Backend API",
});
});
app.get("/api/health", async (req, res) => {
try {
await prisma.$queryRaw`SELECT 1`;
res.json({
success: true,
message: "FAMT Arena Backend is running",
});
} catch (error) {
console.error("Health error:", error);
res.status(500).json({
success: false,
message: "Database connection failed",
});
}
});
// ============================================================
// DEPARTMENTS
// ============================================================
app.get("/api/departments", async (req, res) => {
try {
const departments = await prisma.department.findMany({
orderBy: {
id: "asc",
},
});
res.json({
success: true,
count: departments.length,
data: departments,
});
} catch (error) {
console.error("Error fetching departments:", error);
res.status(500).json({
success: false,
message: "Failed to fetch departments",
});
}
});
// ============================================================
// PUBLIC DISPLAY SETTINGS ENDPOINTS
// ============================================================
app.get("/api/public-settings", async (req, res) => {
  try {
    res.set({
      "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
      "Pragma": "no-cache",
      "Expires": "0",
    });
    const { rows } = await pool.query(
      "SELECT value FROM public_settings WHERE key = 'visibility' LIMIT 1"
    );
    const visibility = rows.length > 0 ? rows[0].value : DEFAULT_VISIBILITY;
    return res.json({
      success: true,
      settings: { ...DEFAULT_VISIBILITY, ...visibility },
    });
  } catch (err) {
    console.error("Get public settings error:", err);
    return res.json({ success: true, settings: DEFAULT_VISIBILITY });
  }
});

app.get("/api/admin/public-settings", requireAdmin, async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT value, updated_at FROM public_settings WHERE key = 'visibility' LIMIT 1"
    );
    const visibility = rows.length > 0 ? rows[0].value : DEFAULT_VISIBILITY;
    return res.json({
      success: true,
      settings: { ...DEFAULT_VISIBILITY, ...visibility },
      updatedAt: rows[0]?.updated_at,
    });
  } catch (err) {
    console.error("Get admin public settings error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.post("/api/admin/public-settings", requireAdmin, async (req, res) => {
  try {
    const { settings } = req.body;
    if (!settings || typeof settings !== "object") {
      return res.status(400).json({ success: false, message: "Invalid settings object" });
    }
    const merged = { ...DEFAULT_VISIBILITY };
    for (const key of Object.keys(DEFAULT_VISIBILITY)) {
      if (typeof settings[key] === "boolean") {
        merged[key] = settings[key];
      }
    }
    await pool.query(
      `INSERT INTO public_settings (key, value, updated_at)
       VALUES ('visibility', $1, NOW())
       ON CONFLICT (key) DO UPDATE
       SET value = EXCLUDED.value, updated_at = NOW()`,
      [JSON.stringify(merged)]
    );
    await logAudit(prisma, {
      action: "PUBLIC_VISIBILITY_UPDATE",
      entityType: "PublicSettings",
      details: merged,
      reason: "Admin updated public site visibility controls",
      adminUser: req.admin?.role || "admin",
    });
    return res.json({
      success: true,
      message: "Public visibility settings saved successfully",
      settings: merged,
    });
  } catch (err) {
    console.error("Save public settings error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

// ============================================================
// POINT TABLE
// ============================================================
app.get("/api/point-table", async (req, res) => {
  try {
    res.set({
      "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
      "Pragma": "no-cache",
      "Expires": "0",
    });
    const year = req.query.year || "2026-27";
    await recalculateDepartmentStandings(prisma, year);
    const standings = await prisma.departmentStanding.findMany({
      include: {
        department: {
          select: {
            id: true,
            name: true,
            code: true,
          },
        },
      },
      orderBy: [
        {
          points: "desc",
        },
        {
          gold: "desc",
        },
        {
          silver: "desc",
        },
        {
          bronze: "desc",
        },
        {
          department: {
            name: "asc",
          },
        },
      ],
    });

    const compResults = await prisma.competitionResult.findMany({
      where: { year },
      include: {
        entry: {
          select: { departmentId: true },
        },
      },
    });

    const deptMedalPts = {};
    for (const r of compResults) {
      const dId = r.entry?.departmentId;
      if (!dId) continue;
      if (!deptMedalPts[dId]) {
        deptMedalPts[dId] = { goldPoints: 0, silverPoints: 0, bronzePoints: 0 };
      }
      const pts = Number(r.pointsAwarded || 0);
      if (r.medal === "GOLD") deptMedalPts[dId].goldPoints += pts;
      else if (r.medal === "SILVER") deptMedalPts[dId].silverPoints += pts;
      else if (r.medal === "BRONZE") deptMedalPts[dId].bronzePoints += pts;
    }

    const mapped = standings.map((s, idx) => ({
      ...s,
      rank: idx + 1,
      totalPoints: s.points,
      points: s.points,
      goldPoints: deptMedalPts[s.departmentId]?.goldPoints || 0,
      silverPoints: deptMedalPts[s.departmentId]?.silverPoints || 0,
      bronzePoints: deptMedalPts[s.departmentId]?.bronzePoints || 0,
      competitionPoints: s.competitionPoints ?? 0,
      manualPoints: s.manualPoints ?? 0,
    }));

    res.json({
      success: true,
      count: mapped.length,
      data: mapped,
    });
  } catch (error) {
    console.error("Error fetching point table:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch point table",
    });
  }
});
app.post("/api/point-table/initialize", requireAdmin, async (req, res) => {
try {
const departments = await prisma.department.findMany();
for (const department of departments) {
await prisma.departmentStanding.upsert({
where: {
departmentId: department.id,
},
update: {},
create: {
departmentId: department.id,
gold: 0,
silver: 0,
bronze: 0,
points: 0,
},
});
}
res.json({
success: true,
message: "Point table initialized successfully",
count: departments.length,
});
} catch (error) {
console.error("Error initializing point table:", error);
res.status(500).json({
success: false,
message: "Failed to initialize point table",
error: error.message,
});
}
});
// ============================================================
// MANUAL POINT TABLE OVERRIDE - ADMIN
// ============================================================
app.put("/api/point-table/:departmentId", requireAdmin, async (req, res) => {
  try {
    const departmentId = Number(req.params.departmentId);
    if (!Number.isInteger(departmentId)) {
      return res.status(400).json({ success: false, message: "Invalid department ID" });
    }
    const { gold, silver, bronze, points } = req.body;
    const updateData = {};
    if (gold !== undefined) updateData.gold = Number(gold);
    if (silver !== undefined) updateData.silver = Number(silver);
    if (bronze !== undefined) updateData.bronze = Number(bronze);
    if (points !== undefined) updateData.points = Number(points);

    const standing = await prisma.departmentStanding.upsert({
      where: { departmentId },
      update: updateData,
      create: {
        departmentId,
        gold: Number(gold) || 0,
        silver: Number(silver) || 0,
        bronze: Number(bronze) || 0,
        points: Number(points) || 0,
      },
      include: {
        department: {
          select: { id: true, name: true, code: true },
        },
      },
    });

    res.json({
      success: true,
      message: "Department standing updated successfully",
      data: standing,
    });
  } catch (error) {
    console.error("Error updating department standing:", error);
    res.status(500).json({ success: false, message: "Failed to update department standing", error: error.message });
  }
});

// ============================================================
// RECALCULATE POINT TABLE FROM RESULTS - ADMIN
// ============================================================
app.post("/api/point-table/recalculate", requireAdmin, async (req, res) => {
  try {
    const year = req.body.year || "2026-27";
    await recalculateDepartmentStandings(prisma, year);
    const standings = await prisma.departmentStanding.findMany({
      include: {
        department: { select: { id: true, name: true, code: true } },
      },
      orderBy: [
        { points: "desc" },
        { gold: "desc" },
        { silver: "desc" },
        { bronze: "desc" },
        { department: { name: "asc" } },
      ],
    });
    const mapped = standings.map((s, idx) => ({
      ...s,
      rank: idx + 1,
      totalPoints: s.points,
      points: s.points,
      competitionPoints: s.competitionPoints ?? 0,
      manualPoints: s.manualPoints ?? 0,
    }));
    res.json({
      success: true,
      message: "Point table recalculated successfully from official results",
      data: mapped,
    });
  } catch (error) {
    console.error("Error recalculating point table:", error);
    res.status(500).json({ success: false, message: "Failed to recalculate point table", error: error.message });
  }
});

// ============================================================
// POINT SCHEMES CONFIGURATION ENDPOINTS - ADMIN
// ============================================================
app.get("/api/point-schemes", async (req, res) => {
  try {
    const year = req.query.year || "2026-27";
    const schemes = await prisma.pointScheme.findMany({
      where: { year },
      include: {
        category: {
          select: {
            id: true,
            name: true,
            sportId: true,
            sport: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
      },
      orderBy: [
        { category: { sport: { name: "asc" } } },
        { category: { name: "asc" } },
      ],
    });
    res.json({ success: true, count: schemes.length, data: schemes });
  } catch (err) {
    console.error("Error fetching point schemes:", err);
    res.status(500).json({ success: false, message: "Failed to fetch point schemes" });
  }
});

app.put("/api/point-schemes/:categoryId", requireAdmin, async (req, res) => {
  try {
    const categoryId = Number(req.params.categoryId);
    const { goldPoints, silverPoints, bronzePoints, year = "2026-27" } = req.body;

    if (!categoryId || isNaN(categoryId)) {
      return res.status(400).json({ success: false, message: "Valid categoryId required" });
    }

    const goldVal = goldPoints !== undefined ? Number(goldPoints) : 5;
    const silverVal = silverPoints !== undefined ? Number(silverPoints) : 3;
    const bronzeVal = bronzePoints !== undefined ? Number(bronzePoints) : 1;

    const result = await prisma.$transaction(async (tx) => {
      // 1. Upsert PointScheme
      const updatedScheme = await tx.pointScheme.upsert({
        where: {
          categoryId_year: { categoryId, year },
        },
        update: {
          goldPoints: goldVal,
          silverPoints: silverVal,
          bronzePoints: bronzeVal,
        },
        create: {
          categoryId,
          year,
          goldPoints: goldVal,
          silverPoints: silverVal,
          bronzePoints: bronzeVal,
        },
        include: {
          category: { include: { sport: true } },
        },
      });

      // 2. Retroactively update existing competitionResults for this category
      await tx.competitionResult.updateMany({
        where: { categoryId, year, position: 1 },
        data: { pointsAwarded: goldVal },
      });
      await tx.competitionResult.updateMany({
        where: { categoryId, year, position: 2 },
        data: { pointsAwarded: silverVal },
      });
      await tx.competitionResult.updateMany({
        where: { categoryId, year, position: 3 },
        data: { pointsAwarded: bronzeVal },
      });

      // 3. Recalculate standings
      await recalculateDepartmentStandings(tx, year);

      // 4. Audit log
      await logAudit(tx, {
        action: "POINT_SCHEME_UPDATE",
        category: updatedScheme.category?.name,
        entityType: "Category",
        entityId: categoryId,
        details: {
          sport: updatedScheme.category?.sport?.name,
          goldPoints: goldVal,
          silverPoints: silverVal,
          bronzePoints: bronzeVal,
        },
        reason: `Point scheme updated for ${updatedScheme.category?.name || categoryId}`,
        adminUser: req.admin?.role || "admin",
      });

      return updatedScheme;
    });

    res.json({
      success: true,
      message: `Points scheme updated successfully for ${result.category?.name || 'category'} (Gold: ${goldVal}, Silver: ${silverVal}, Bronze: ${bronzeVal})`,
      data: result,
    });
  } catch (err) {
    console.error("Error updating point scheme:", err);
    res.status(500).json({ success: false, message: "Failed to update point scheme", error: err.message });
  }
});

// ============================================================
// SPORTS ANALYTICS - REAL-TIME DATABASE AGGREGATION
// ============================================================
app.get("/api/analytics", async (req, res) => {
  try {
    const year = req.query.year || "2026-27";
    const [
      totalSports,
      totalCategories,
      totalEntries,
      totalPlayers,
      totalMatches,
      liveMatchesCount,
      completedMatchesCount,
      upcomingMatchesCount,
      cancelledMatchesCount,
      openCategoriesCount,
      lockedDrawsCount,
    ] = await Promise.all([
      prisma.sport.count({ where: { isActive: true } }),
      prisma.sportCategory.count({ where: { isActive: true } }),
      prisma.competitionEntry.count(),
      prisma.player.count(),
      prisma.match.count(),
      prisma.match.count({ where: { status: "LIVE" } }),
      prisma.match.count({ where: { status: "COMPLETED" } }),
      prisma.match.count({ where: { status: "UPCOMING" } }),
      prisma.match.count({ where: { status: "CANCELLED" } }),
      prisma.sportCategory.count({ where: { registrationStatus: "OPEN", isActive: true } }),
      prisma.draw.count({ where: { status: "LOCKED" } }),
    ]);

    const departments = await prisma.department.findMany({
      include: {
        _count: {
          select: {
            entries: true,
            players: true,
          },
        },
        standings: {
          select: {
            gold: true,
            silver: true,
            bronze: true,
            points: true,
          },
        },
      },
      orderBy: { name: "asc" },
    });

    const sports = await prisma.sport.findMany({
      where: { isActive: true },
      include: {
        categories: {
          where: { isActive: true },
          select: {
            id: true,
            name: true,
            entryType: true,
            registrationStatus: true,
            _count: { select: { entries: true } },
          },
        },
      },
      orderBy: { id: "asc" },
    });

    const sportBreakdown = sports.map((s) => {
      const entryCount = s.categories.reduce((sum, c) => sum + c._count.entries, 0);
      return {
        id: s.id,
        name: s.name,
        type: s.type,
        categoriesCount: s.categories.length,
        entryCount,
        categories: s.categories.map((c) => ({
          id: c.id,
          name: c.name,
          entryType: c.entryType,
          registrationStatus: c.registrationStatus,
          entryCount: c._count.entries,
        })),
      };
    });

    const standings = await prisma.departmentStanding.findMany({
      include: {
        department: {
          select: { id: true, name: true, code: true },
        },
      },
      orderBy: [
        { points: "desc" },
        { gold: "desc" },
        { silver: "desc" },
        { bronze: "desc" },
      ],
    });

    const results = await prisma.competitionResult.findMany({
      where: { year },
      include: {
        category: {
          select: { name: true, sport: { select: { name: true } } },
        },
        entry: {
          select: { name: true, department: { select: { name: true, code: true } } },
        },
      },
    });

    res.json({
      success: true,
      data: {
        overview: {
          totalSports,
          totalCategories,
          totalEntries,
          totalPlayers,
          totalMatches,
          liveMatches: liveMatchesCount,
          completedMatches: completedMatchesCount,
          upcomingMatches: upcomingMatchesCount,
          cancelledMatches: cancelledMatchesCount,
          openCategories: openCategoriesCount,
          lockedDraws: lockedDrawsCount,
        },
        departmentStats: departments.map((d) => ({
          id: d.id,
          name: d.name,
          code: d.code,
          entriesCount: d._count.entries,
          playersCount: d._count.players,
          standing: d.standings[0] || { gold: 0, silver: 0, bronze: 0, points: 0 },
        })),
        sportBreakdown,
        standings,
        resultsCount: results.length,
        medalsAwarded: {
          gold: results.filter((r) => r.medal === "GOLD").length,
          silver: results.filter((r) => r.medal === "SILVER").length,
          bronze: results.filter((r) => r.medal === "BRONZE").length,
        },
      },
    });
  } catch (error) {
    console.error("Error fetching analytics:", error);
    res.status(500).json({ success: false, message: "Failed to fetch analytics", error: error.message });
  }
});
// ============================================================
// SPORTS
// ============================================================
app.get("/api/sports", async (req, res) => {
try {
const sports = await prisma.sport.findMany({
where: {
isActive: true,
},
include: {
categories: {
where: {
isActive: true,
},
orderBy: {
id: "asc",
},
},
},
orderBy: {
id: "asc",
},
});
const data = sports.map((sport) => ({
...sport,
categories: sport.categories.map((category) => ({
id: category.id,
sportId: category.sportId,
name: category.name,
description: category.description,
format: category.format,
entryType: category.entryType,
registrationStatus: getRegistrationStatus(category),
registrationStartedAt: category.registrationStartedAt,
registrationClosedAt: category.registrationClosedAt,
registrationEnds: category.registrationEnds,
isActive: category.isActive,
})),
}));
res.json({
success: true,
data,
});
} catch (error) {
console.error("Error fetching sports:", error);
res.status(500).json({
success: false,
message: "Failed to fetch sports",
error: error.message,
});
}
});
// ============================================================
// SINGLE SPORT
// ============================================================
app.get("/api/sports/:sportId", async (req, res) => {
try {
const sportId = Number(req.params.sportId);
if (!Number.isInteger(sportId)) {
return res.status(400).json({
success: false,
message: "Invalid sport ID",
});
}
const sport = await prisma.sport.findUnique({
where: {
id: sportId,
},
include: {
categories: {
orderBy: {
id: "asc",
},
},
},
});
if (!sport) {
return res.status(404).json({
success: false,
message: "Sport not found",
});
}
res.json({
success: true,
data: sport,
});
} catch (error) {
console.error("Error fetching sport:", error);
res.status(500).json({
success: false,
message: "Failed to fetch sport",
});
}
});
// ============================================================
// SPORT CATEGORIES
// ============================================================
app.get("/api/sports/:sportId/categories", async (req, res) => {
try {
const sportId = Number(req.params.sportId);
if (!Number.isInteger(sportId)) {
return res.status(400).json({
success: false,
message: "Invalid sport ID",
});
}
const categories = await prisma.sportCategory.findMany({
where: {
sportId,
},
orderBy: {
id: "asc",
},
});
res.json({
success: true,
count: categories.length,
data: categories,
});
} catch (error) {
console.error("Error fetching categories:", error);
res.status(500).json({
success: false,
message: "Failed to fetch categories",
});
}
});
// ============================================================
// SINGLE CATEGORY
// ============================================================
app.get("/api/categories/:categoryId", async (req, res) => {
try {
const categoryId = Number(req.params.categoryId);
if (!Number.isInteger(categoryId)) {
return res.status(400).json({
success: false,
message: "Invalid category ID",
});
}
const category = await prisma.sportCategory.findUnique({
where: {
id: categoryId,
},
include: {
sport: true,
},
});
if (!category) {
return res.status(404).json({
success: false,
message: "Category not found",
});
}
res.json({
success: true,
data: category,
});
} catch (error) {
console.error("Error fetching category:", error);
res.status(500).json({
success: false,
message: "Failed to fetch category",
});
}
});
// ============================================================
// REGISTRATION STATUS HELPER
// ============================================================
function getRegistrationStatus(category) {
if (!category) {
return "CLOSED";
}
if (category.registrationStatus === "CLOSED") {
return "CLOSED";
}
if (
category.registrationEnds &&
new Date(category.registrationEnds).getTime() <= Date.now()
) {
return "CLOSED";
}
if (category.registrationStatus !== "OPEN") {
return "CLOSED";
}
if (category.registrationEnds) {
const remaining =
new Date(category.registrationEnds).getTime() - Date.now();
if (remaining <= 24 * 60 * 60 * 1000) {
return "CLOSING_SOON";
}
}
return "OPEN";
}
// ============================================================
// CATEGORY REGISTRATION STATUS
// ============================================================
app.get(
"/api/categories/:categoryId/registration",
async (req, res) => {
try {
const categoryId = Number(req.params.categoryId);
if (!Number.isInteger(categoryId)) {
return res.status(400).json({
success: false,
message: "Invalid category ID",
});
}
const category = await prisma.sportCategory.findUnique({
where: {
id: categoryId,
},
include: {
sport: true,
},
});
if (!category) {
return res.status(404).json({
success: false,
message: "Category not found",
});
}
const status = getRegistrationStatus(category);
res.json({
success: true,
data: {
categoryId: category.id,
categoryName: category.name,
sportId: category.sportId,
sportName: category.sport?.name || "",
registrationStatus: status,
registrationEnds: category.registrationEnds,
registrationStartedAt:
category.registrationStartedAt || null,
registrationClosedAt:
category.registrationClosedAt || null,
},
});
} catch (error) {
console.error(
"Error fetching registration status:",
error
);
res.status(500).json({
success: false,
message: "Failed to fetch registration status",
});
}
}
);
// ============================================================
// ALL REGISTRATION CONTROLS - ADMIN
// ============================================================
app.get("/api/registration-controls", requireAdmin, async (req, res) => {
try {
const categories = await prisma.sportCategory.findMany({
include: {
sport: true,
},
orderBy: {
id: "asc",
},
});
const data = categories.map((category) => ({
...category,
computedRegistrationStatus:
getRegistrationStatus(category),
}));
res.json({
success: true,
count: data.length,
data,
});
} catch (error) {
console.error(
"Error fetching registration controls:",
error
);
res.status(500).json({
success: false,
message: "Failed to fetch registration controls",
});
}
});
// ============================================================
// OPEN REGISTRATION
// ============================================================
app.post(
"/api/categories/:categoryId/registration/open",
requireAdmin,
async (req, res) => {
try {
const categoryId = Number(req.params.categoryId);
if (!Number.isInteger(categoryId)) {
return res.status(400).json({
success: false,
message: "Invalid category ID",
});
}
const category = await prisma.sportCategory.findUnique({
where: {
id: categoryId,
},
});
if (!category) {
return res.status(404).json({
success: false,
message: "Category not found",
});
}
let registrationEnds = null;
if (
req.body.registrationEnds !== undefined &&
req.body.registrationEnds !== null &&
req.body.registrationEnds !== ""
) {
registrationEnds = new Date(
req.body.registrationEnds
);
if (Number.isNaN(registrationEnds.getTime())) {
return res.status(400).json({
success: false,
message: "Invalid registration deadline",
});
}
}
const updatedCategory =
await prisma.sportCategory.update({
where: {
id: categoryId,
},
data: {
registrationStatus: "OPEN",
registrationStartedAt: new Date(),
registrationClosedAt: null,
registrationEnds,
},
include: {
sport: true,
},
});
await logAudit(prisma, {
action: "REGISTRATION_OPEN",
category: updatedCategory.name,
entityType: "SportCategory",
entityId: categoryId,
adminUser: req.admin?.role || "admin",
reason: req.body?.reason || "Registration opened by administrator",
});
res.json({
success: true,
message: "Registration opened successfully",
data: {
...updatedCategory,
computedRegistrationStatus:
getRegistrationStatus(updatedCategory),
},
});
} catch (error) {
console.error(
"Error opening registration:",
error
);
res.status(500).json({
success: false,
message: "Failed to open registration",
error: error.message,
});
}
}
);
// ============================================================
// CLOSE REGISTRATION
// ============================================================
app.post(
"/api/categories/:categoryId/registration/close",
requireAdmin,
async (req, res) => {
try {
const categoryId = Number(req.params.categoryId);
if (!Number.isInteger(categoryId)) {
return res.status(400).json({
success: false,
message: "Invalid category ID",
});
}
const category = await prisma.sportCategory.findUnique({
where: {
id: categoryId,
},
});
if (!category) {
return res.status(404).json({
success: false,
message: "Category not found",
});
}
const updatedCategory =
await prisma.sportCategory.update({
where: {
id: categoryId,
},
data: {
registrationStatus: "CLOSED",
registrationClosedAt: new Date(),
},
include: {
sport: true,
},
});
await logAudit(prisma, {
action: "REGISTRATION_CLOSE",
category: updatedCategory.name,
entityType: "SportCategory",
entityId: categoryId,
adminUser: req.admin?.role || "admin",
reason: req.body?.reason || "Registration closed by administrator",
});
res.json({
success: true,
message: "Registration closed successfully",
data: {
...updatedCategory,
computedRegistrationStatus:
getRegistrationStatus(updatedCategory),
},
});
} catch (error) {
console.error(
"Error closing registration:",
error
);
res.status(500).json({
success: false,
message: "Failed to close registration",
error: error.message,
});
}
}
);
// ============================================================
// PLAYERS
// ============================================================
app.get("/api/players", requireAdmin, async (req, res) => {
try {
const players = await prisma.player.findMany({
include: {
department: true,
},
orderBy: {
id: "asc",
},
});
res.json({
success: true,
count: players.length,
data: players,
});
} catch (error) {
console.error("Error fetching players:", error);
res.status(500).json({
success: false,
message: "Failed to fetch players",
});
}
});
// ============================================================
// SINGLE PLAYER
// ============================================================
app.get("/api/players/:playerId", requireAdmin, async (req, res) => {
try {
const playerId = Number(req.params.playerId);
if (!Number.isInteger(playerId)) {
return res.status(400).json({
success: false,
message: "Invalid player ID",
});
}
const player = await prisma.player.findUnique({
where: {
id: playerId,
},
include: {
department: true,
},
});
if (!player) {
return res.status(404).json({
success: false,
message: "Player not found",
});
}
res.json({
success: true,
data: player,
});
} catch (error) {
console.error("Error fetching player:", error);
res.status(500).json({
success: false,
message: "Failed to fetch player",
});
}
});
// ============================================================
// CREATE PLAYER
// ============================================================
app.post("/api/players", requireAdmin, async (req, res) => {
try {
const {
name,
departmentId,
year,
mobile,
email,
} = req.body;
if (
!name ||
departmentId === undefined ||
!year ||
!mobile ||
!email
) {
return res.status(400).json({
success: false,
message:
"Name, departmentId, year, mobile and email are required",
});
}
const cleanName = String(name).trim();
const cleanMobile = String(mobile).trim();
const cleanEmail = String(email).trim().toLowerCase();
if (cleanName.length < 2) {
return res.status(400).json({
success: false,
message:
"Player name must contain at least 2 characters",
});
}
const departmentIdNumber = Number(departmentId);
if (!Number.isInteger(departmentIdNumber)) {
return res.status(400).json({
success: false,
message: "Invalid department ID",
});
}
const department = await prisma.department.findUnique({
where: {
id: departmentIdNumber,
},
});
if (!department) {
return res.status(404).json({
success: false,
message: "Department not found",
});
}
const validYears = [
"1st Year",
"2nd Year",
"3rd Year",
"4th Year",
];
if (!validYears.includes(year)) {
return res.status(400).json({
success: false,
message: "Invalid year of study",
});
}
if (!/^[6-9]\d{9}$/.test(cleanMobile)) {
return res.status(400).json({
success: false,
message:
"Mobile number must be a valid 10-digit Indian mobile number",
});
}
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
return res.status(400).json({
success: false,
message: "Invalid email address",
});
}
const existingMobile = await prisma.player.findUnique({
where: {
mobile: cleanMobile,
},
});
if (existingMobile) {
return res.status(409).json({
success: false,
message: "Mobile number already registered",
});
}
const existingEmail = await prisma.player.findUnique({
where: {
email: cleanEmail,
},
});
if (existingEmail) {
return res.status(409).json({
success: false,
message: "Email already registered",
});
}
const player = await prisma.player.create({
data: {
name: cleanName,
year,
mobile: cleanMobile,
email: cleanEmail,
departmentId: departmentIdNumber,
},
include: {
department: true,
},
});
res.status(201).json({
success: true,
message: "Player registered successfully",
data: player,
});
} catch (error) {
console.error("Error creating player:", error);
if (error.code === "P2002") {
return res.status(409).json({
success: false,
message:
"Mobile number or email already exists",
});
}
res.status(500).json({
success: false,
message: "Failed to create player",
});
}
});
// ============================================================
// COMPETITION ENTRIES
// ============================================================
app.post("/api/entries", async (req, res) => {
try {
const {
categoryId,
departmentId,
name,
entryType,
captainId,
playerIds,
players: playerDetails,
} = req.body;
if (
categoryId === undefined ||
departmentId === undefined ||
!name ||
!entryType
) {
return res.status(400).json({
success: false,
message:
"categoryId, departmentId, name and entryType are required",
});
}
const categoryIdNumber = Number(categoryId);
const departmentIdNumber = Number(departmentId);
if (
!Number.isInteger(categoryIdNumber) ||
!Number.isInteger(departmentIdNumber)
) {
return res.status(400).json({
success: false,
message: "Invalid categoryId or departmentId",
});
}
const category = await prisma.sportCategory.findUnique({
where: {
id: categoryIdNumber,
},
include: {
sport: true,
},
});
if (!category) {
return res.status(404).json({
success: false,
message: "Category not found",
});
}
// --------------------------------------------------------
// REGISTRATION CONTROL (Admins bypass registration closed)
// --------------------------------------------------------
let isAdminUser = false;
const authHeader = req.headers.authorization;
if (authHeader && authHeader.startsWith("Bearer ")) {
  try {
    const decoded = jwt.verify(authHeader.split(" ")[1], JWT_SECRET);
    if (decoded && decoded.role === "admin") isAdminUser = true;
  } catch (e) {}
}

const registrationStatus = getRegistrationStatus(category);
if (registrationStatus === "CLOSED" && !isAdminUser) {
return res.status(403).json({
success: false,
message:
"Registration is currently closed for this category",
});
}
const department = await prisma.department.findUnique({
where: {
id: departmentIdNumber,
},
});
if (!department) {
return res.status(404).json({
success: false,
message: "Department not found",
});
}
const validEntryTypes = [
"SINGLE",
"PAIR",
"TEAM",
];
if (!validEntryTypes.includes(entryType)) {
return res.status(400).json({
success: false,
message: "Invalid entry type",
});
}
if (category.entryType !== entryType) {
return res.status(400).json({
success: false,
message:
`This category only accepts ${category.entryType} entries`,
});
}
let registrationPlayers = [];
if (Array.isArray(playerDetails)) {
registrationPlayers = playerDetails;
}
if (
registrationPlayers.length === 0 &&
Array.isArray(playerIds)
) {
const uniquePlayerIds = [
...new Set(playerIds.map((id) => Number(id))),
];
if (
uniquePlayerIds.some(
(id) => !Number.isInteger(id)
)
) {
return res.status(400).json({
success: false,
message: "Invalid player IDs",
});
}
const existingPlayers =
await prisma.player.findMany({
where: {
id: {
in: uniquePlayerIds,
},
},
});
if (
existingPlayers.length !==
uniquePlayerIds.length
) {
return res.status(400).json({
success: false,
message:
"One or more players were not found",
});
}
registrationPlayers = existingPlayers.map(
(player) => ({
id: player.id,
name: player.name,
year: player.year,
mobile: player.mobile,
email: player.email,
departmentId: player.departmentId,
})
);
}
// --------------------------------------------------------
// ENTRY TYPE VALIDATION
// --------------------------------------------------------
if (entryType === "SINGLE") {
if (registrationPlayers.length !== 1) {
return res.status(400).json({
success: false,
message:
"SINGLE entry requires exactly 1 player",
});
}
}
if (entryType === "PAIR") {
if (registrationPlayers.length !== 2) {
return res.status(400).json({
success: false,
message:
"PAIR entry requires exactly 2 players",
});
}
}
if (entryType === "TEAM") {
if (registrationPlayers.length < 1) {
return res.status(400).json({
success: false,
message:
"TEAM entry requires at least 1 player",
});
}
}
// --------------------------------------------------------
// PLAYER VALIDATION
// --------------------------------------------------------
for (const player of registrationPlayers) {
if (
!player.name ||
!player.year ||
!player.mobile ||
!player.email
) {
return res.status(400).json({
success: false,
message:
"Every player must have name, year, mobile and email",
});
}
if (
player.departmentId !== undefined &&
Number(player.departmentId) !==
departmentIdNumber
) {
return res.status(400).json({
success: false,
message:
"All players must belong to the selected department",
});
}
}
registrationPlayers = registrationPlayers.map(
(player) => ({
...player,
name: String(player.name).trim(),
year: String(player.year).trim(),
mobile: String(player.mobile).trim(),
email: String(player.email)
.trim()
.toLowerCase(),
})
);
const mobiles = registrationPlayers.map(
(player) => player.mobile
);
const emails = registrationPlayers.map(
(player) => player.email
);
if (new Set(mobiles).size !== mobiles.length) {
return res.status(400).json({
success: false,
message:
"The same mobile number cannot be used for multiple players",
});
}
if (new Set(emails).size !== emails.length) {
return res.status(400).json({
success: false,
message:
"The same email cannot be used for multiple players",
});
}
// --------------------------------------------------------
// CREATE ENTRY
// --------------------------------------------------------
const result = await prisma.$transaction(
async (tx) => {
// Re-check registration inside transaction
const currentCategory =
await tx.sportCategory.findUnique({
where: {
id: categoryIdNumber,
},
});
if (!currentCategory) {
throw new Error("CATEGORY_NOT_FOUND");
}
if (
!isAdminUser &&
getRegistrationStatus(currentCategory) ===
"CLOSED"
) {
throw new Error("REGISTRATION_CLOSED");
}
const resolvedPlayers = [];
for (const playerData of registrationPlayers) {
let player = await tx.player.findUnique({
where: {
mobile: playerData.mobile,
},
});
if (!player) {
const existingEmail =
await tx.player.findUnique({
where: {
email: playerData.email,
},
});
if (existingEmail) {
if (
existingEmail.departmentId !==
departmentIdNumber
) {
throw new Error(
"PLAYER_EMAIL_DEPARTMENT_MISMATCH"
);
}
player = existingEmail;
}
}
if (!player) {
player = await tx.player.create({
data: {
name: playerData.name,
year: playerData.year,
mobile: playerData.mobile,
email: playerData.email,
departmentId:
departmentIdNumber,
},
});
} else {
if (
player.departmentId !==
departmentIdNumber
) {
throw new Error(
"PLAYER_DEPARTMENT_MISMATCH"
);
}
}
resolvedPlayers.push(player);
}
// ----------------------------------------------------
// TEAM: ONE TEAM PER DEPARTMENT
// ----------------------------------------------------
if (entryType === "TEAM") {
const existingTeamEntry =
await tx.competitionEntry.findFirst({
where: {
categoryId: categoryIdNumber,
departmentId: departmentIdNumber,
entryType: "TEAM",
},
});
if (existingTeamEntry) {
throw new Error(
"TEAM_ALREADY_REGISTERED"
);
}
}
// ----------------------------------------------------
// PREVENT SAME PLAYER FROM REGISTERING TWICE
// ----------------------------------------------------
const existingPlayerEntry =
await tx.entryPlayer.findFirst({
where: {
playerId: {
in: resolvedPlayers.map(
(player) => player.id
),
},
entry: {
categoryId: categoryIdNumber,
},
},
});
if (existingPlayerEntry) {
throw new Error(
"PLAYER_ALREADY_REGISTERED"
);
}
// ----------------------------------------------------
// CAPTAIN
// ----------------------------------------------------
let finalCaptainId =
resolvedPlayers[0].id;
if (
captainId !== undefined &&
captainId !== null
) {
const captainNumber =
Number(captainId);
const captainExists =
resolvedPlayers.some(
(player) =>
player.id === captainNumber
);
if (!captainExists) {
throw new Error(
"CAPTAIN_NOT_REGISTERED"
);
}
finalCaptainId = captainNumber;
}
// ----------------------------------------------------
// CREATE COMPETITION ENTRY
// ----------------------------------------------------
const entry =
await tx.competitionEntry.create({
data: {
categoryId: categoryIdNumber,
departmentId: departmentIdNumber,
name: String(name).trim(),
entryType,
captainId: finalCaptainId,
players: {
create: resolvedPlayers.map(
(player) => ({
playerId: player.id,
})
),
},
},
include: {
category: {
include: {
sport: true,
},
},
department: true,
captain: true,
players: {
include: {
player: true,
},
},
},
});
return entry;
}
);
res.status(201).json({
success: true,
message:
"Competition entry created successfully",
data: result,
});
} catch (error) {
console.error(
"Error creating competition entry:",
error
);
if (
error.message ===
"REGISTRATION_CLOSED"
) {
return res.status(403).json({
success: false,
message:
"Registration is currently closed for this category",
});
}
if (
error.message ===
"CATEGORY_NOT_FOUND"
) {
return res.status(404).json({
success: false,
message: "Category not found",
});
}
if (
error.message ===
"PLAYER_DEPARTMENT_MISMATCH"
) {
return res.status(400).json({
success: false,
message:
"All players must belong to the selected department",
});
}
if (
error.message ===
"PLAYER_EMAIL_DEPARTMENT_MISMATCH"
) {
return res.status(400).json({
success: false,
message:
"This email is already registered to a player from another department",
});
}
if (
error.message ===
"PLAYER_ALREADY_REGISTERED"
) {
return res.status(409).json({
success: false,
message:
"One or more players are already registered in this category",
});
}
if (
error.message ===
"TEAM_ALREADY_REGISTERED"
) {
return res.status(409).json({
success: false,
message:
"This department already has a team registered for this category",
});
}
if (
error.message ===
"CAPTAIN_NOT_REGISTERED"
) {
return res.status(400).json({
success: false,
message:
"Captain must be one of the registered players",
});
}
res.status(500).json({
success: false,
message:
"Failed to create competition entry",
});
}
});
// ============================================================
// ALL COMPETITION ENTRIES - ADMIN
// ============================================================
app.get("/api/entries", requireAdmin, async (req, res) => {
try {
const { categoryId, sportId, departmentId } = req.query;
const where = {};
// --------------------------------------------------------
// OPTIONAL CATEGORY FILTER
// --------------------------------------------------------
if (categoryId !== undefined) {
const categoryIdNumber = Number(categoryId);
if (!Number.isInteger(categoryIdNumber)) {
return res.status(400).json({
success: false,
message: "Invalid category ID",
});
}
where.categoryId = categoryIdNumber;
}
// --------------------------------------------------------
// OPTIONAL SPORT FILTER
// --------------------------------------------------------
if (sportId !== undefined) {
const sportIdNumber = Number(sportId);
if (!Number.isInteger(sportIdNumber)) {
return res.status(400).json({
success: false,
message: "Invalid sport ID",
});
}
where.category = {
sportId: sportIdNumber,
};
}
// --------------------------------------------------------
// OPTIONAL DEPARTMENT FILTER
// --------------------------------------------------------
if (departmentId !== undefined) {
const departmentIdNumber = Number(departmentId);
if (!Number.isInteger(departmentIdNumber)) {
return res.status(400).json({
success: false,
message: "Invalid department ID",
});
}
where.departmentId = departmentIdNumber;
}
const entries =
await prisma.competitionEntry.findMany({
where,
include: {
category: {
include: {
sport: true,
},
},
department: true,
captain: true,
players: {
include: {
player: true,
},
},
},
orderBy: {
id: "asc",
},
});
res.json({
success: true,
count: entries.length,
data: entries,
});
} catch (error) {
console.error(
"Error fetching competition entries:",
error
);
res.status(500).json({
success: false,
message:
"Failed to fetch competition entries",
});
}
});
// ============================================================
// CATEGORY ENTRIES
// ============================================================
app.get(
"/api/categories/:categoryId/entries",
requireAdmin,
async (req, res) => {
try {
const categoryId =
Number(req.params.categoryId);
if (!Number.isInteger(categoryId)) {
return res.status(400).json({
success: false,
message: "Invalid category ID",
});
}
const entries =
await prisma.competitionEntry.findMany({
where: {
categoryId,
},
include: {
department: true,
captain: true,
players: {
include: {
player: true,
},
},
category: {
include: {
sport: true,
},
},
},
orderBy: {
id: "asc",
},
});
res.json({
success: true,
count: entries.length,
data: entries,
});
} catch (error) {
console.error(
"Error fetching entries:",
error
);
res.status(500).json({
success: false,
message:
"Failed to fetch competition entries",
});
}
}
);
// ============================================================
// SINGLE ENTRY
// ============================================================
app.get("/api/entries/:entryId", requireAdmin, async (req, res) => {
try {
const entryId =
Number(req.params.entryId);
if (!Number.isInteger(entryId)) {
return res.status(400).json({
success: false,
message: "Invalid entry ID",
});
}
const entry =
await prisma.competitionEntry.findUnique({
where: {
id: entryId,
},
include: {
category: {
include: {
sport: true,
},
},
department: true,
captain: true,
players: {
include: {
player: true,
},
},
},
});
if (!entry) {
return res.status(404).json({
success: false,
message:
"Competition entry not found",
});
}
res.json({
success: true,
data: entry,
});
} catch (error) {
console.error(
"Error fetching entry:",
error
);
res.status(500).json({
success: false,
message:
"Failed to fetch competition entry",
});
}
});
// ============================================================
// DELETE COMPETITION ENTRY - ADMIN
// ============================================================
app.delete("/api/entries/:entryId", requireAdmin, async (req, res) => {
try {
const entryId = Number(req.params.entryId);
if (!Number.isInteger(entryId)) {
return res.status(400).json({
success: false,
message: "Invalid entry ID",
});
}
const entry = await prisma.competitionEntry.findUnique({
where: {
id: entryId,
},
include: {
drawSlots: true,
matchesAsA: true,
matchesAsB: true,
wins: true,
results: true,
players: true,
},
});
if (!entry) {
return res.status(404).json({
success: false,
message: "Competition entry not found",
});
}
// --------------------------------------------------------
// SAFETY CHECK
// --------------------------------------------------------
// Do not allow deletion if this entry is already being used
// by a generated draw, match, or recorded result.
if (
entry.drawSlots.length > 0 ||
entry.matchesAsA.length > 0 ||
entry.matchesAsB.length > 0 ||
entry.wins.length > 0 ||
entry.results.length > 0
) {
return res.status(409).json({
success: false,
message:
"This entry is already used in a draw, match, or result and cannot be deleted.",
});
}
// --------------------------------------------------------
// DELETE ENTRY PLAYERS FIRST
// --------------------------------------------------------
await prisma.$transaction(async (tx) => {
await tx.entryPlayer.deleteMany({
where: {
entryId,
},
});
await tx.competitionEntry.delete({
where: {
id: entryId,
},
});
});
res.json({
success: true,
message: "Competition entry deleted successfully",
data: {
id: entryId,
name: entry.name,
categoryId: entry.categoryId,
departmentId: entry.departmentId,
},
});
} catch (error) {
console.error(
"Error deleting competition entry:",
error
);
res.status(500).json({
success: false,
message: "Failed to delete competition entry",
});
}
});
// ============================================================
// UPDATE COMPETITION ENTRY - ADMIN MANUAL EDIT
// ============================================================
app.put("/api/entries/:entryId", requireAdmin, async (req, res) => {
  try {
    const entryId = Number(req.params.entryId);
    if (!Number.isInteger(entryId)) {
      return res.status(400).json({ success: false, message: "Invalid entry ID" });
    }
    const { name, departmentId, players } = req.body;
    const existingEntry = await prisma.competitionEntry.findUnique({
      where: { id: entryId },
      include: { players: { include: { player: true } } },
    });
    if (!existingEntry) {
      return res.status(404).json({ success: false, message: "Competition entry not found" });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const updateData = {};
      if (name && name.trim()) updateData.name = name.trim();
      if (departmentId) updateData.departmentId = Number(departmentId);

      const entry = await tx.competitionEntry.update({
        where: { id: entryId },
        data: updateData,
        include: { department: true, category: true },
      });

      // Update player details if provided
      if (Array.isArray(players) && players.length > 0) {
        for (const p of players) {
          if (p.id) {
            await tx.player.update({
              where: { id: p.id },
              data: {
                ...(p.name && { name: p.name.trim() }),
                ...(p.year && { year: p.year }),
                ...(p.mobile && { mobile: p.mobile.trim() }),
                ...(p.email && { email: p.email.trim() }),
                ...(departmentId && { departmentId: Number(departmentId) }),
              },
            });
          }
        }
      }

      return entry;
    });

    res.json({
      success: true,
      message: "Competition entry updated successfully",
      data: updated,
    });
  } catch (error) {
    console.error("Error updating entry:", error);
    res.status(500).json({ success: false, message: "Failed to update competition entry", error: error.message });
  }
});

// ============================================================
// CREATE MANUAL ENTRY - ADMIN
// ============================================================
app.post("/api/entries/admin", requireAdmin, async (req, res) => {
  try {
    const { categoryId, departmentId, entryName, players } = req.body;
    if (!categoryId || !departmentId || !players || !Array.isArray(players) || players.length === 0) {
      return res.status(400).json({ success: false, message: "Missing required fields" });
    }
    const catId = Number(categoryId);
    const deptId = Number(departmentId);

    const category = await prisma.sportCategory.findUnique({ where: { id: catId } });
    if (!category) {
      return res.status(404).json({ success: false, message: "Category not found" });
    }

    const created = await prisma.$transaction(async (tx) => {
      const createdPlayerIds = [];
      for (const p of players) {
        let player = await tx.player.findFirst({
          where: {
            OR: [
              { mobile: p.mobile ? p.mobile.trim() : `manual_${Date.now()}` },
              { email: p.email ? p.email.trim() : `manual_${Date.now()}@famt.ac.in` },
            ],
          },
        });
        if (!player) {
          player = await tx.player.create({
            data: {
              name: p.name.trim(),
              year: p.year || "FE",
              mobile: p.mobile ? p.mobile.trim() : `99${Date.now().toString().slice(-8)}`,
              email: p.email ? p.email.trim() : `student_${Date.now()}@famt.ac.in`,
              departmentId: deptId,
            },
          });
        }
        createdPlayerIds.push(player.id);
      }

      const generatedName = entryName && entryName.trim()
        ? entryName.trim()
        : players.map((p) => p.name).join(" & ");

      const entry = await tx.competitionEntry.create({
        data: {
          categoryId: catId,
          departmentId: deptId,
          name: generatedName,
          entryType: category.entryType,
          captainId: createdPlayerIds[0] || null,
        },
      });

      for (const pId of createdPlayerIds) {
        await tx.entryPlayer.create({
          data: {
            entryId: entry.id,
            playerId: pId,
          },
        });
      }

      return entry;
    });

    res.json({
      success: true,
      message: "Competition entry created successfully by admin",
      data: created,
    });
  } catch (error) {
    console.error("Error creating manual entry:", error);
    res.status(500).json({ success: false, message: "Failed to create entry", error: error.message });
  }
});
// ============================================================
// MATCHES - ALL
// ============================================================
app.get("/api/matches", async (req, res) => {
try {
const matches =
await prisma.match.findMany({
include: {
sport: true,
category: true,
round: true,
entryA: {
include: {
department: true,
},
},
entryB: {
include: {
department: true,
},
},
winnerEntry: {
include: {
department: true,
},
},
score: true,
},
orderBy: {
id: "asc",
},
});
res.json({
success: true,
count: matches.length,
data: matches,
});
} catch (error) {
console.error(
"Error fetching matches:",
error
);
res.status(500).json({
success: false,
message:
"Failed to fetch matches",
});
}
});
// ============================================================
// LIVE MATCHES
// ============================================================
app.get("/api/matches/live", async (req, res) => {
try {
const matches =
await prisma.match.findMany({
where: {
status: "LIVE",
},
include: {
sport: true,
category: true,
round: true,
entryA: {
include: {
department: true,
},
},
entryB: {
include: {
department: true,
},
},
score: true,
},
orderBy: {
scheduledAt: "asc",
},
});
res.json({
success: true,
count: matches.length,
data: matches,
});
} catch (error) {
console.error(
"Error fetching live matches:",
error
);
res.status(500).json({
success: false,
message:
"Failed to fetch live matches",
});
}
});
// ============================================================
// UPCOMING MATCHES
// ============================================================
app.get("/api/matches/upcoming", async (req, res) => {
try {
const matches =
await prisma.match.findMany({
where: {
status: "UPCOMING",
},
include: {
sport: true,
category: true,
round: true,
entryA: {
include: {
department: true,
},
},
entryB: {
include: {
department: true,
},
},
score: true,
},
orderBy: [
{
scheduledAt: "asc",
},
{
id: "asc",
},
],
});
res.json({
success: true,
count: matches.length,
data: matches,
});
} catch (error) {
console.error(
"Error fetching upcoming matches:",
error
);
res.status(500).json({
success: false,
message:
"Failed to fetch upcoming matches",
});
}
});
// ============================================================
// SINGLE MATCH
// ============================================================
app.get("/api/matches/:matchId", async (req, res) => {
try {
const matchId =
Number(req.params.matchId);
if (!Number.isInteger(matchId)) {
return res.status(400).json({
success: false,
message: "Invalid match ID",
});
}
const match =
await prisma.match.findUnique({
where: {
id: matchId,
},
include: {
sport: true,
category: true,
round: true,
entryA: {
include: {
department: true,
players: {
include: {
player: true,
},
},
},
},
entryB: {
include: {
department: true,
players: {
include: {
player: true,
},
},
},
},
winnerEntry: true,
score: true,
previousMatches: {
include: {
score: true,
entryA: true,
entryB: true,
winnerEntry: true,
},
},
nextMatch: true,
},
});
if (!match) {
return res.status(404).json({
success: false,
message: "Match not found",
});
}
res.json({
success: true,
data: match,
});
} catch (error) {
console.error(
"Error fetching match:",
error
);
res.status(500).json({
success: false,
message:
"Failed to fetch match",
});
}
});
// ============================================================
// CREATE MATCH
// ============================================================
app.post("/api/matches", requireAdmin, async (req, res) => {
try {
const {
sportId,
categoryId,
entryAId,
entryBId,
scheduledAt,
venue,
status = "UPCOMING",
} = req.body;
const match =
await prisma.match.create({
data: {
sportId: Number(sportId),
categoryId: Number(categoryId),
entryAId: Number(entryAId),
entryBId: Number(entryBId),
scheduledAt: scheduledAt
? new Date(scheduledAt)
: null,
venue: venue || null,
status,
},
include: {
sport: true,
category: true,
entryA: {
include: {
department: true,
},
},
entryB: {
include: {
department: true,
},
},
},
});
res.status(201).json({
success: true,
message:
"Match created successfully",
data: match,
});
} catch (error) {
console.error(
"Error creating match:",
error
);
res.status(500).json({
success: false,
message:
"Failed to create match",
error: error.message,
});
}
});
// ============================================================
// UPDATE MATCH
// ============================================================
app.patch("/api/matches/:matchId", requireAdmin, async (req, res) => {
try {
const matchId =
Number(req.params.matchId);
if (!Number.isInteger(matchId)) {
return res.status(400).json({
success: false,
message: "Invalid match ID",
});
}
const existingMatch =
await prisma.match.findUnique({
where: {
id: matchId,
},
});
if (!existingMatch) {
return res.status(404).json({
success: false,
message: "Match not found",
});
}
const {
scheduledAt,
registrationEnds,
venue,
status,
entryAId,
entryBId,
winnerEntryId,
isBye,
} = req.body;
const data = {};
if (entryAId !== undefined) {
  data.entryAId = entryAId === null || entryAId === "" ? null : Number(entryAId);
}
if (entryBId !== undefined) {
  data.entryBId = entryBId === null || entryBId === "" ? null : Number(entryBId);
}
if (winnerEntryId !== undefined) {
  data.winnerEntryId = winnerEntryId === null || winnerEntryId === "" ? null : Number(winnerEntryId);
}
if (isBye !== undefined) {
  data.isBye = Boolean(isBye);
}
if (scheduledAt !== undefined) {
if (
scheduledAt === null ||
scheduledAt === ""
) {
data.scheduledAt = null;
} else {
const date = new Date(scheduledAt);
if (Number.isNaN(date.getTime())) {
return res.status(400).json({
success: false,
message:
"Invalid scheduledAt date",
});
}
data.scheduledAt = date;
}
}
if (registrationEnds !== undefined) {
if (
registrationEnds === null ||
registrationEnds === ""
) {
data.registrationEnds = null;
} else {
const date =
new Date(registrationEnds);
if (Number.isNaN(date.getTime())) {
return res.status(400).json({
success: false,
message:
"Invalid registrationEnds date",
});
}
data.registrationEnds = date;
}
}
if (venue !== undefined) {
data.venue =
venue === null
? null
: String(venue).trim();
}
const validStatuses = [
"UPCOMING",
"REGISTRATION_OPEN",
"REGISTRATION_CLOSED",
"LIVE",
"COMPLETED",
"CANCELLED",
];
if (status !== undefined) {
if (!validStatuses.includes(status)) {
return res.status(400).json({
success: false,
message: "Invalid match status",
});
}
data.status = status;
}
if (Object.keys(data).length === 0) {
return res.status(400).json({
success: false,
message:
"No valid fields provided for update",
});
}
const match =
await prisma.match.update({
where: {
id: matchId,
},
data,
include: {
sport: true,
category: true,
round: true,
entryA: true,
entryB: true,
score: true,
},
});
res.json({
success: true,
message:
"Match updated successfully",
data: match,
});
} catch (error) {
console.error(
"Error updating match:",
error
);
res.status(500).json({
success: false,
message:
"Failed to update match",
});
}
});

// ============================================================
// RESCHEDULE MATCH - ADMIN
// ============================================================
app.post("/api/matches/:matchId/reschedule", requireAdmin, async (req, res) => {
  try {
    const matchId = Number(req.params.matchId);
    if (!Number.isInteger(matchId)) {
      return res.status(400).json({ success: false, message: "Invalid match ID" });
    }

    const existingMatch = await prisma.match.findUnique({
      where: { id: matchId },
      include: { category: { include: { sport: true } }, entryA: true, entryB: true },
    });
    if (!existingMatch) {
      return res.status(404).json({ success: false, message: "Match not found" });
    }

    const { scheduledAt, venue, confirmLiveReschedule, reason } = req.body;

    if (existingMatch.status === "LIVE" && confirmLiveReschedule !== true) {
      return res.status(400).json({
        success: false,
        requireConfirmation: true,
        message: "This match is currently LIVE. Rescheduling a live match requires explicit administrator confirmation.",
      });
    }

    const updateData = {};
    if (scheduledAt !== undefined) {
      if (scheduledAt === null || scheduledAt === "") {
        updateData.scheduledAt = null;
      } else {
        const date = new Date(scheduledAt);
        if (Number.isNaN(date.getTime())) {
          return res.status(400).json({ success: false, message: "Invalid scheduledAt date/time format" });
        }
        updateData.scheduledAt = date;
      }
    }

    if (venue !== undefined) {
      updateData.venue = venue === null ? null : String(venue).trim();
    }

    // Venue conflict detection (within 30 mins window on same venue)
    let conflictWarning = null;
    const targetVenue = updateData.venue !== undefined ? updateData.venue : existingMatch.venue;
    const targetDate = updateData.scheduledAt !== undefined ? updateData.scheduledAt : existingMatch.scheduledAt;

    if (targetVenue && targetDate) {
      const windowStart = new Date(targetDate.getTime() - 30 * 60 * 1000);
      const windowEnd = new Date(targetDate.getTime() + 30 * 60 * 1000);
      const conflict = await prisma.match.findFirst({
        where: {
          id: { not: matchId },
          venue: targetVenue,
          scheduledAt: { gte: windowStart, lte: windowEnd },
          status: { in: ["UPCOMING", "LIVE"] },
        },
        include: { category: { include: { sport: true } } },
      });
      if (conflict) {
        conflictWarning = `Note: Potential court conflict with match #${conflict.matchNumber || conflict.id} (${conflict.category?.sport?.name || ""} - ${conflict.category?.name || ""}) scheduled at ${targetVenue}.`;
      }
    }

    const updatedMatch = await prisma.match.update({
      where: { id: matchId },
      data: updateData,
      include: {
        sport: true,
        category: true,
        round: true,
        entryA: true,
        entryB: true,
        score: true,
      },
    });

    await logAudit(prisma, {
      action: "MATCH_RESCHEDULE",
      category: existingMatch.category?.name,
      entityType: "Match",
      entityId: matchId,
      oldValue: { scheduledAt: existingMatch.scheduledAt, venue: existingMatch.venue },
      newValue: { scheduledAt: updatedMatch.scheduledAt, venue: updatedMatch.venue },
      reason: reason ? String(reason).trim() : "Match rescheduled by admin",
      adminUser: req.admin?.role || "admin",
    });

    res.json({
      success: true,
      message: `Match schedule updated successfully${conflictWarning ? `. ${conflictWarning}` : "."}`,
      conflictWarning,
      data: updatedMatch,
    });
  } catch (error) {
    console.error("Reschedule error:", error);
    res.status(500).json({ success: false, message: "Failed to reschedule match: " + error.message });
  }
});
// ============================================================
// START MATCH
// ============================================================
app.post(
"/api/matches/:matchId/start",
requireAdmin,
async (req, res) => {
try {
const matchId =
Number(req.params.matchId);
if (!Number.isInteger(matchId)) {
return res.status(400).json({
success: false,
message: "Invalid match ID",
});
}
const match =
await prisma.match.findUnique({
where: {
id: matchId,
},
include: {
entryA: true,
entryB: true,
},
});
if (!match) {
return res.status(404).json({
success: false,
message: "Match not found",
});
}
if (
!match.entryAId ||
!match.entryBId
) {
return res.status(400).json({
success: false,
message:
"Match cannot start until both entries are available",
});
}
if (match.status === "COMPLETED") {
return res.status(400).json({
success: false,
message:
"Match is already completed",
});
}
if (match.status === "CANCELLED") {
return res.status(400).json({
success: false,
message:
"Cancelled match cannot be started",
});
}
if (match.status === "LIVE") {
return res.status(400).json({
success: false,
message:
"Match is already live",
});
}
const updatedMatch =
await prisma.match.update({
where: {
id: matchId,
},
data: {
status: "LIVE",
},
include: {
sport: true,
category: true,
round: true,
entryA: true,
entryB: true,
score: true,
},
});
res.json({
success: true,
message:
"Match started successfully",
data: updatedMatch,
});
} catch (error) {
console.error(
"Error starting match:",
error
);
res.status(500).json({
success: false,
message:
"Failed to start match",
});
}
}
);
// ============================================================
// UPDATE LIVE SCORE
// ============================================================
app.post(
"/api/matches/:matchId/score",
requireAdmin,
async (req, res) => {
try {
const matchId =
Number(req.params.matchId);
if (!Number.isInteger(matchId)) {
return res.status(400).json({
success: false,
message: "Invalid match ID",
});
}
const {
scoreA,
scoreB,
detail,
winnerEntryId,
} = req.body;
const match =
await prisma.match.findUnique({
where: {
id: matchId,
},
include: {
entryA: true,
entryB: true,
score: true,
},
});
if (!match) {
return res.status(404).json({
success: false,
message: "Match not found",
});
}
if (
match.status !== "LIVE" &&
match.status !== "UPCOMING"
) {
return res.status(400).json({
success: false,
message:
"Score can only be updated for a live or upcoming match",
});
}
let cleanWinnerId = null;
if (
winnerEntryId !== undefined &&
winnerEntryId !== null
) {
cleanWinnerId =
Number(winnerEntryId);
if (
cleanWinnerId !== match.entryAId &&
cleanWinnerId !== match.entryBId
) {
return res.status(400).json({
success: false,
message:
"Winner must be one of the match entries",
});
}
}
const score =
await prisma.matchScore.upsert({
where: {
matchId,
},
create: {
matchId,
scoreA:
scoreA !== undefined
? String(scoreA)
: null,
scoreB:
scoreB !== undefined
? String(scoreB)
: null,
detail:
detail !== undefined
? String(detail)
: null,
winnerTeam:
cleanWinnerId !== null
? String(cleanWinnerId)
: null,
},
update: {
...(scoreA !== undefined && {
scoreA: String(scoreA),
}),
...(scoreB !== undefined && {
scoreB: String(scoreB),
}),
...(detail !== undefined && {
detail: String(detail),
}),
...(cleanWinnerId !== null && {
winnerTeam:
String(cleanWinnerId),
}),
},
});
res.json({
success: true,
message:
"Score updated successfully",
data: score,
});
} catch (error) {
console.error(
"Error updating score:",
error
);
res.status(500).json({
success: false,
message:
"Failed to update score",
});
}
}
);
// ============================================================
// COMPLETE MATCH
// ============================================================
app.post(
"/api/matches/:matchId/complete",
requireAdmin,
async (req, res) => {
try {
const matchId = Number(req.params.matchId);
if (!Number.isInteger(matchId)) {
return res.status(400).json({
success: false,
message: "Invalid match ID",
});
}
const {
winnerEntryId,
scoreA,
scoreB,
detail,
} = req.body;
    // --------------------------------------------------------
    // FETCH MATCH
    // --------------------------------------------------------
    const match = await prisma.match.findUnique({
      where: {
        id: matchId,
      },
      include: {
        sport: true,
        category: {
          include: {
            sport: true,
          },
        },
        round: {
          include: {
            draw: true,
          },
        },
        entryA: {
          include: {
            department: true,
          },
        },
        entryB: {
          include: {
            department: true,
          },
        },
        winnerEntry: true,
        score: true,
        nextMatch: true,
        previousMatches: true,
      },
    });

    if (!match) {
      return res.status(404).json({
        success: false,
        message: "Match not found",
      });
    }

    if (match.status === "COMPLETED" && req.body.allowOverride === false) {
      return res.status(400).json({
        success: false,
        message: "Match is already completed",
      });
    }

    if (match.status === "CANCELLED") {
      return res.status(400).json({
        success: false,
        message: "Cancelled match cannot be completed",
      });
    }

    if (!match.entryAId || !match.entryBId) {
      return res.status(400).json({
        success: false,
        message: "Both entries must be available before completing the match",
      });
    }

    // --------------------------------------------------------
    // MATCH TYPE
    // --------------------------------------------------------
    const isBronzeMatch =
      match.matchNumber === "Bronze Match" ||
      match.matchNumber?.toLowerCase().includes("bronze") ||
      match.matchNumber?.toLowerCase().includes("third");

    const isFinal =
      !isBronzeMatch &&
      (match.matchNumber === "Final" ||
        match.matchNumber?.toLowerCase() === "final" ||
        match.round?.name === "Final" ||
        (match.round?.name?.includes("Final") && !match.round?.name?.includes("Semi")));

    const isSemiFinal =
      !isBronzeMatch &&
      !isFinal &&
      (match.matchNumber?.startsWith("SF") ||
        match.matchNumber?.toLowerCase().includes("semi") ||
        match.round?.name?.toLowerCase().includes("semi"));

    const isGroupMatch =
      !isBronzeMatch &&
      !isFinal &&
      !isSemiFinal &&
      (match.matchNumber?.startsWith("Group") ||
        match.round?.name?.toLowerCase().includes("group"));

    // --------------------------------------------------------
    // VALIDATE WINNER / DRAW
    // --------------------------------------------------------
    const isDrawRequested =
      req.body.isDraw === true ||
      winnerEntryId === "DRAW" ||
      winnerEntryId === "draw" ||
      (winnerEntryId === null &&
        scoreA !== undefined &&
        scoreB !== undefined &&
        String(scoreA).trim() === String(scoreB).trim());

    let cleanWinnerId = null;

    if (isDrawRequested) {
      if (!isGroupMatch) {
        return res.status(400).json({
          success: false,
          message: "Knockout matches cannot end in a draw. A winner is required.",
        });
      }
      cleanWinnerId = null;
    } else {
      if (
        winnerEntryId === undefined ||
        winnerEntryId === null ||
        winnerEntryId === ""
      ) {
        return res.status(400).json({
          success: false,
          message: "winnerEntryId is required",
        });
      }

      cleanWinnerId = Number(winnerEntryId);
      if (!Number.isInteger(cleanWinnerId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid winnerEntryId",
        });
      }

      if (
        cleanWinnerId !== match.entryAId &&
        cleanWinnerId !== match.entryBId
      ) {
        return res.status(400).json({
          success: false,
          message: "Winner must be one of the match entries",
        });
      }
    }

    const loserId =
      cleanWinnerId === null
        ? null
        : cleanWinnerId === match.entryAId
        ? match.entryBId
        : match.entryAId;

    // ========================================================
    // TRANSACTION
    // ========================================================
    const result = await prisma.$transaction(async (tx) => {
      // 1. Save score
      await tx.matchScore.upsert({
        where: {
          matchId,
        },
        create: {
          matchId,
          scoreA:
            scoreA !== undefined && scoreA !== null ? String(scoreA) : null,
          scoreB:
            scoreB !== undefined && scoreB !== null ? String(scoreB) : null,
          detail:
            detail !== undefined && detail !== null ? String(detail) : null,
          winnerTeam: cleanWinnerId ? String(cleanWinnerId) : (isDrawRequested ? "DRAW" : null),
        },
        update: {
          ...(scoreA !== undefined && {
            scoreA: String(scoreA),
          }),
          ...(scoreB !== undefined && {
            scoreB: String(scoreB),
          }),
          ...(detail !== undefined && {
            detail: String(detail),
          }),
          winnerTeam: cleanWinnerId ? String(cleanWinnerId) : (isDrawRequested ? "DRAW" : null),
        },
      });

      // 2. Complete match
      const completedMatch = await tx.match.update({
        where: {
          id: matchId,
        },
        data: {
          status: "COMPLETED",
          winnerEntryId: cleanWinnerId,
        },
        include: {
          sport: true,
          category: true,
          round: true,
          entryA: {
            include: {
              department: true,
            },
          },
          entryB: {
            include: {
              department: true,
            },
          },
          winnerEntry: {
            include: {
              department: true,
            },
          },
          score: true,
          nextMatch: true,
        },
      });

      // 3. Automated progression across tournament stages
      await syncTournamentProgression(tx, match.categoryId, matchId);

      // 4. Recalculate Department Standings
      await recalculateDepartmentStandings(tx, "2026-27");

      return completedMatch;
    });

    // ========================================================
    // RESPONSE
    // ========================================================
    return res.json({
      success: true,
      message: "Match completed successfully",
      data: {
        match: result,
        winnerEntryId: cleanWinnerId,
        loserEntryId: loserId,
        isDraw: cleanWinnerId === null,
        result: isFinal
          ? "GOLD_SILVER"
          : isBronzeMatch
          ? "BRONZE"
          : isSemiFinal
          ? "SEMIFINAL"
          : isGroupMatch
          ? "GROUP_STAGE"
          : "NEXT_ROUND",
      },
    });
} catch (error) {
console.error(
"COMPLETE MATCH ERROR:",
error
);
return res.status(500).json({
success: false,
message:
"Failed to complete match",
error: error.message,
});
}
}
);

// ============================================================
// CORRECT MATCH RESULT - ADMIN
// ============================================================
app.post("/api/matches/:matchId/correct-result", requireAdmin, async (req, res) => {
  try {
    const matchId = Number(req.params.matchId);
    if (!Number.isInteger(matchId)) {
      return res.status(400).json({ success: false, message: "Invalid match ID" });
    }
    const { winnerEntryId, scoreA, scoreB, detail, reason } = req.body;
    const existingMatch = await prisma.match.findUnique({
      where: { id: matchId },
      include: {
        score: true,
        category: { include: { sport: true } },
        entryA: { include: { department: true } },
        entryB: { include: { department: true } },
      },
    });
    if (!existingMatch) {
      return res.status(404).json({ success: false, message: "Match not found" });
    }

    const cleanWinnerId = (winnerEntryId !== undefined && winnerEntryId !== null && winnerEntryId !== "" && winnerEntryId !== "DRAW")
      ? Number(winnerEntryId)
      : null;

    if (cleanWinnerId && cleanWinnerId !== existingMatch.entryAId && cleanWinnerId !== existingMatch.entryBId) {
      return res.status(400).json({ success: false, message: "Winner must be entryA or entryB" });
    }

    const result = await prisma.$transaction(async (tx) => {
      // 1. Update score
      await tx.matchScore.upsert({
        where: { matchId },
        create: {
          matchId,
          scoreA: scoreA !== undefined && scoreA !== null ? String(scoreA) : null,
          scoreB: scoreB !== undefined && scoreB !== null ? String(scoreB) : null,
          detail: detail !== undefined && detail !== null ? String(detail) : null,
          winnerTeam: cleanWinnerId ? String(cleanWinnerId) : null,
        },
        update: {
          ...(scoreA !== undefined && { scoreA: String(scoreA) }),
          ...(scoreB !== undefined && { scoreB: String(scoreB) }),
          ...(detail !== undefined && { detail: String(detail) }),
          winnerTeam: cleanWinnerId ? String(cleanWinnerId) : null,
        },
      });

      // 2. Update match status & winner
      const updated = await tx.match.update({
        where: { id: matchId },
        data: {
          status: "COMPLETED",
          winnerEntryId: cleanWinnerId,
        },
        include: {
          sport: true,
          category: true,
          round: true,
          entryA: { include: { department: true } },
          entryB: { include: { department: true } },
          winnerEntry: { include: { department: true } },
          score: true,
        },
      });

      // 3. Sync progression
      await syncTournamentProgression(tx, existingMatch.categoryId, matchId);

      // 4. Recalculate standings
      await recalculateDepartmentStandings(tx, "2026-27");

      // 5. Audit log
      await logAudit(tx, {
        action: "MATCH_RESULT_CORRECTION",
        category: existingMatch.category?.name,
        entityType: "Match",
        entityId: matchId,
        oldValue: {
          winner: existingMatch.winnerEntryId,
          scoreA: existingMatch.score?.scoreA,
          scoreB: existingMatch.score?.scoreB,
        },
        newValue: {
          winner: cleanWinnerId,
          scoreA,
          scoreB,
          detail,
        },
        reason: reason ? String(reason).trim() : "Match score and result corrected by administrator",
        adminUser: req.admin?.role || "admin",
      });

      return updated;
    });

    res.json({
      success: true,
      message: `Match #${matchId} result corrected and championship standings recalculated!`,
      data: result,
    });
  } catch (err) {
    console.error("Correct match result error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});
// ============================================================
// AUTOMATIC TOURNAMENT ADVANCEMENT
// ============================================================
async function advanceKnockoutTournament(tx, categoryId) {
  const syncResult = await syncTournamentProgression(tx, categoryId, null);
  await recalculateDepartmentStandings(tx, "2026-27");
  return { advanced: true, syncResult };
}
// ============================================================
// DRAW RESPONSE INCLUDE
// ============================================================
const drawInclude = {
category: {
include: {
sport: true,
},
},
slots: {
orderBy: {
slotNumber: "asc",
},
include: {
entry: {
include: {
department: true,
players: {
include: {
player: true,
},
},
},
},
},
},
rounds: {
orderBy: {
roundNo: "asc",
},
include: {
matches: {
orderBy: {
id: "asc",
},
include: {
entryA: {
include: {
department: true,
},
},
entryB: {
include: {
department: true,
},
},
winnerEntry: {
include: {
department: true,
},
},
score: true,
previousMatches: true,
nextMatch: true,
},
},
},
},
};
// ============================================================
// CREATE DRAW
// ============================================================
app.post(
"/api/draws",
requireAdmin,
async (req, res) => {
try {
const {
categoryId,
name,
format = "KNOCKOUT",
} = req.body;
if (
categoryId === undefined ||
!name
) {
return res.status(400).json({
success: false,
message:
"categoryId and name are required",
});
}
const categoryIdNumber =
Number(categoryId);
if (
!Number.isInteger(
categoryIdNumber
)
) {
return res.status(400).json({
success: false,
message:
"Invalid category ID",
});
}
const category =
await prisma.sportCategory.findUnique({
where: {
id: categoryIdNumber,
},
include: {
sport: true,
},
});
if (!category) {
return res.status(404).json({
success: false,
message:
"Category not found",
});
}
if (
category.sport?.name?.trim()?.toLowerCase() ===
"athletics"
) {
return res.status(400).json({
success: false,
message:
"Athletics does not use draws. Enter winners directly.",
});
}
const validFormats = [
"KNOCKOUT",
"ROUND_ROBIN",
"HEAT",
];
if (
!validFormats.includes(
format
)
) {
return res.status(400).json({
success: false,
message:
"Invalid draw format",
});
}
// --------------------------------------------------------
// RETURN EXISTING ACTIVE DRAW
// --------------------------------------------------------
const existingDraw =
await prisma.draw.findFirst({
where: {
categoryId:
categoryIdNumber,
status: {
in: [
"DRAFT",
"GENERATED",
"LOCKED",
],
},
},
orderBy: {
id: "desc",
},
});
if (existingDraw) {
const fullDraw =
await prisma.draw.findUnique({
where: {
id: existingDraw.id,
},
include: drawInclude,
});
return res.json({
success: true,
message:
"Existing draw returned",
data: fullDraw,
});
}
// --------------------------------------------------------
// CREATE DRAW
// --------------------------------------------------------
const draw =
await prisma.draw.create({
data: {
categoryId:
categoryIdNumber,
name:
String(name).trim(),
format,
},
include: {
category: {
include: {
sport: true,
},
},
},
});
res.status(201).json({
success: true,
message:
"Draw created successfully",
data: draw,
});
} catch (error) {
console.error(
"Error creating draw:",
error
);
res.status(500).json({
success: false,
message:
"Failed to create draw",
error:
error.message,
});
}
}
);
// ============================================================
// GET DRAW
// ============================================================
app.get(
"/api/draws/:drawId",
async (req, res) => {
try {
const drawId =
Number(req.params.drawId);
if (
!Number.isInteger(drawId)
) {
return res.status(400).json({
success: false,
message:
"Invalid draw ID",
});
}
const draw =
await prisma.draw.findUnique({
where: {
id: drawId,
},
include: drawInclude,
});
if (!draw) {
return res.status(404).json({
success: false,
message:
"Draw not found",
});
}
const enrichedDraw = await buildEnrichedDrawResponse(draw, prisma);
res.json({
success: true,
data: enrichedDraw,
});
} catch (error) {
console.error(
"Error fetching draw:",
error
);
res.status(500).json({
success: false,
message:
"Failed to fetch draw",
error:
error.message,
});
}
}
);
// ============================================================
// GET LATEST DRAW FOR CATEGORY
// ============================================================
app.get(
"/api/categories/:categoryId/draw",
async (req, res) => {
try {
const categoryId =
Number(
req.params.categoryId
);
if (
!Number.isInteger(
categoryId
)
) {
return res.status(400).json({
success: false,
message:
"Invalid category ID",
});
}
const draw =
await prisma.draw.findFirst({
where: {
categoryId,
},
orderBy: {
id: "desc",
},
include: drawInclude,
});
if (!draw) {
return res.json({
success: true,
data: null,
});
}
const enrichedDraw = await buildEnrichedDrawResponse(draw, prisma);
res.json({
success: true,
data: enrichedDraw,
});
} catch (error) {
console.error(
"Error fetching category draw:",
error
);
res.status(500).json({
success: false,
message:
"Failed to fetch category draw",
error:
error.message,
});
}
}
);
// ============================================================
// GENERATE DRAW
// ============================================================
app.post(
  "/api/draws/:drawId/generate",
  requireAdmin,
  async (req, res) => {
    try {
      const drawId = Number(req.params.drawId);
      if (!Number.isInteger(drawId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid draw ID",
        });
      }

      const draw = await prisma.draw.findUnique({
        where: { id: drawId },
        include: {
          category: {
            include: { sport: true },
          },
        },
      });

      if (!draw) {
        return res.status(404).json({
          success: false,
          message: "Draw not found",
        });
      }

      if (draw.status !== "DRAFT" && !req.body.force) {
        return res.status(400).json({
          success: false,
          message: "Only draft draws can be generated",
        });
      }

      const category = await prisma.sportCategory.findUnique({
        where: { id: draw.categoryId },
        include: { sport: true },
      });

      if (!category) {
        return res.status(404).json({
          success: false,
          message: "Category not found",
        });
      }

      if (category.sport?.name?.trim()?.toLowerCase() === "athletics") {
        return res.status(400).json({
          success: false,
          message: "Athletics does not use draws. Enter winners directly.",
        });
      }

      if (getRegistrationStatus(category) !== "CLOSED") {
        await prisma.sportCategory.update({
          where: { id: category.id },
          data: {
            registrationStatus: "CLOSED",
            registrationClosedAt: new Date(),
          },
        });
      }

      const entries = await prisma.competitionEntry.findMany({
        where: { categoryId: draw.categoryId },
        include: { department: true },
        orderBy: { id: "asc" },
      });

      if (entries.length < 2) {
        return res.status(400).json({
          success: false,
          message: "At least 2 entries are required to generate a draw",
        });
      }

      const isTeam = isTeamCategory(category);

      const generatedDraw = await prisma.$transaction(async (tx) => {
        let updatedDraw;
        if (isTeam) {
          updatedDraw = await generateTeamTournamentDraw(tx, draw, entries, drawInclude);
        } else {
          updatedDraw = await generateNonTeamTournamentDraw(tx, draw, entries, drawInclude);
        }

        await logAudit(tx, {
          action: "DRAW_GENERATED",
          category: category.name,
          entityType: "Draw",
          entityId: draw.id,
          details: {
            format: updatedDraw.format,
            entriesCount: entries.length,
            isTeam,
          },
          reason: "Tournament draw generated using lots by administrator",
          adminUser: req.admin?.role || "admin",
        });

        return updatedDraw;
      });

      const enriched = await buildEnrichedDrawResponse(generatedDraw, prisma);
      return res.json({
        success: true,
        message: isTeam
          ? "Team tournament draw generated successfully"
          : "Tournament draw generated successfully",
        data: enriched,
      });
    } catch (error) {
      console.error("Error generating draw:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to generate draw",
        error: error.message,
      });
    }
  }
);

// ============================================================
// GENERATE DRAW FOR CATEGORY (AUTO-CREATES DRAFT DRAW IF MISSING)
// ============================================================
app.post(
  "/api/categories/:categoryId/generate-draw",
  requireAdmin,
  async (req, res) => {
    try {
      const categoryId = Number(req.params.categoryId);
      if (!Number.isInteger(categoryId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid category ID",
        });
      }

      const category = await prisma.sportCategory.findUnique({
        where: { id: categoryId },
        include: { sport: true },
      });

      if (!category) {
        return res.status(404).json({
          success: false,
          message: "Category not found",
        });
      }

      if (category.sport?.name?.trim()?.toLowerCase() === "athletics") {
        return res.status(400).json({
          success: false,
          message: "Athletics does not use draws. Enter winners directly.",
        });
      }

      let draw = await prisma.draw.findFirst({
        where: { categoryId },
        orderBy: { id: "desc" },
        include: { category: { include: { sport: true } } },
      });

      const isTeam = isTeamCategory(category);

      if (!draw) {
        draw = await prisma.draw.create({
          data: {
            categoryId,
            name: `${category.name} Draw`,
            format: isTeam ? "ROUND_ROBIN" : "KNOCKOUT",
            status: "DRAFT",
          },
          include: { category: { include: { sport: true } } },
        });
      }

      if (getRegistrationStatus(category) !== "CLOSED") {
        await prisma.sportCategory.update({
          where: { id: categoryId },
          data: {
            registrationStatus: "CLOSED",
            registrationClosedAt: new Date(),
          },
        });
      }

      const entries = await prisma.competitionEntry.findMany({
        where: { categoryId },
        include: { department: true },
        orderBy: { id: "asc" },
      });

      if (entries.length < 2) {
        return res.status(400).json({
          success: false,
          message: "At least 2 entries are required to generate a draw",
        });
      }

      // Check if redraw confirmation is required (if matches have started/completed or results exist)
      const completedMatchesCount = await prisma.match.count({
        where: { categoryId, status: { in: ["COMPLETED", "LIVE"] } },
      });
      const resultsCount = await prisma.competitionResult.count({ where: { categoryId } });

      if ((completedMatchesCount > 0 || resultsCount > 0) && req.body.confirmRedraw !== true) {
        return res.status(400).json({
          success: false,
          requireConfirmation: true,
          message: `This tournament already has ${completedMatchesCount} active/completed match(es) and ${resultsCount} declared result(s). Redrawing will clear previous match outcomes for this event and generate a new random draw. Registered participants are preserved. Please confirm to proceed.`,
          stats: { completedMatchesCount, resultsCount },
        });
      }

      const generatedDraw = await prisma.$transaction(async (tx) => {
        let updatedDraw;
        if (isTeam) {
          updatedDraw = await generateTeamTournamentDraw(tx, draw, entries, drawInclude);
        } else {
          updatedDraw = await generateNonTeamTournamentDraw(tx, draw, entries, drawInclude);
        }

        // Recalculate standings so old results for this category are reset while manual points remain intact
        await recalculateDepartmentStandings(tx, "2026-27");

        await logAudit(tx, {
          action: (completedMatchesCount > 0 || resultsCount > 0) ? "TOURNAMENT_REDRAW" : "DRAW_GENERATED",
          category: category.name,
          entityType: "Draw",
          entityId: draw.id,
          details: {
            format: updatedDraw.format,
            entriesCount: entries.length,
            isTeam,
            previousCompletedMatches: completedMatchesCount,
          },
          reason: req.body.reason ? String(req.body.reason).trim() : (completedMatchesCount > 0 ? "Tournament redraw executed by administrator" : "Tournament draw generated by administrator"),
          adminUser: req.admin?.role || "admin",
        });

        return updatedDraw;
      });

      const enriched = await buildEnrichedDrawResponse(generatedDraw, prisma);
      return res.json({
        success: true,
        message: completedMatchesCount > 0
          ? "Tournament redraw completed successfully. Brackets and lots regenerated."
          : (isTeam
              ? "Team tournament draw generated successfully"
              : "Tournament draw generated successfully"),
        data: enriched,
      });
    } catch (error) {
      console.error("Error generating category draw:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to generate draw",
        error: error.message,
      });
    }
  }
);

// ============================================================
// REDRAW / REGENERATE CATEGORY TOURNAMENT - ADMIN
// ============================================================
app.post(
  "/api/categories/:categoryId/redraw",
  requireAdmin,
  async (req, res, next) => {
    if (req.body.confirmRedraw !== true) {
      return res.status(400).json({
        success: false,
        requireConfirmation: true,
        message: "Explicit redraw confirmation (confirmRedraw: true) is required to reset matches and reseed lots.",
      });
    }
    const categoryId = Number(req.params.categoryId);
    const category = await prisma.sportCategory.findUnique({
      where: { id: categoryId },
      include: { sport: true },
    });
    if (!category) return res.status(404).json({ success: false, message: "Category not found" });

    let draw = await prisma.draw.findFirst({
      where: { categoryId },
      orderBy: { id: "desc" },
      include: { category: { include: { sport: true } } },
    });
    const isTeam = isTeamCategory(category);
    if (!draw) {
      draw = await prisma.draw.create({
        data: {
          categoryId,
          name: `${category.name} Draw`,
          format: isTeam ? "ROUND_ROBIN" : "KNOCKOUT",
          status: "DRAFT",
        },
        include: { category: { include: { sport: true } } },
      });
    }

    const entries = await prisma.competitionEntry.findMany({
      where: { categoryId },
      include: { department: true },
      orderBy: { id: "asc" },
    });
    if (entries.length < 2) {
      return res.status(400).json({ success: false, message: "At least 2 entries required to redraw" });
    }

    try {
      const generatedDraw = await prisma.$transaction(async (tx) => {
        let updatedDraw;
        if (isTeam) {
          updatedDraw = await generateTeamTournamentDraw(tx, draw, entries, drawInclude);
        } else {
          updatedDraw = await generateNonTeamTournamentDraw(tx, draw, entries, drawInclude);
        }

        await recalculateDepartmentStandings(tx, "2026-27");

        await logAudit(tx, {
          action: "TOURNAMENT_REDRAW",
          category: category.name,
          entityType: "Draw",
          entityId: draw.id,
          details: { format: updatedDraw.format, entriesCount: entries.length, isTeam },
          reason: req.body.reason ? String(req.body.reason).trim() : "Tournament redraw executed by administrator",
          adminUser: req.admin?.role || "admin",
        });

        return updatedDraw;
      });

      const enriched = await buildEnrichedDrawResponse(generatedDraw, prisma);
      res.json({
        success: true,
        message: "Tournament redraw completed successfully. Brackets and lots regenerated.",
        data: enriched,
      });
    } catch (err) {
      console.error("Redraw error:", err);
      res.status(500).json({ success: false, message: "Failed to redraw tournament: " + err.message });
    }
  }
);
// ============================================================
// RESET / REGENERATE DRAW
// ============================================================
//
// Admin-only correction route.
//
// This removes the generated bracket structure but keeps
// the Draw record itself and keeps all registrations.
//
// After reset:
//
// DRAWED STRUCTURE
// ↓
// DRAFT
// ↓
// ADMIN CAN GENERATE AGAIN
//
// Registrations are NOT deleted.
//
app.post(
"/api/draws/:drawId/reset",
requireAdmin,
async (req, res) => {
try {
const drawId =
Number(req.params.drawId);
if (!Number.isInteger(drawId)) {
return res.status(400).json({
success: false,
message:
"Invalid draw ID",
});
}
const draw =
await prisma.draw.findUnique({
where: {
id: drawId,
},
include: {
category: {
include: {
sport: true,
},
},
},
});
if (!draw) {
return res.status(404).json({
success: false,
message:
"Draw not found",
});
}
// --------------------------------------------------------
// ATHLETICS DOES NOT USE DRAW / MATCH SYSTEM
// --------------------------------------------------------
if (
draw.category?.sport?.name?.trim()?.toLowerCase() ===
"athletics"
) {
return res.status(400).json({
success: false,
message:
"Athletics does not use draws. Enter winners directly.",
});
}
// ------------------------------------------------------
// Reset generated/locked bracket structure
// ------------------------------------------------------
const resetDraw =
await prisma.$transaction(
async (tx) => {
// Delete all matches belonging to this draw's rounds.
await tx.match.deleteMany({
where: {
round: {
drawId,
},
},
});
// Delete rounds.
await tx.drawRound.deleteMany({
where: {
drawId,
},
});
// Delete bracket slots.
await tx.drawSlot.deleteMany({
where: {
drawId,
},
});
// Clean out any declared results for this category so department points remain consistent
await tx.competitionResult.deleteMany({
where: {
categoryId: draw.categoryId,
year: "2026-27",
},
});
await recalculateDepartmentStandings(tx, "2026-27");

// Keep the Draw record. Only reset its generated state.
return await tx.draw.update({
where: {
id: drawId,
},
data: {
status: "DRAFT",
generatedAt: null,
lockedAt: null,
},
include:
drawInclude,
});
}
);
const enriched = await buildEnrichedDrawResponse(resetDraw, prisma);
return res.json({
success: true,
message:
"Draw reset successfully. Registrations were preserved.",
data: enriched,
});
} catch (error) {
console.error(
"Error resetting draw:",
error
);
return res.status(500).json({
success: false,
message:
"Failed to reset draw",
error:
error.message,
});
}
}
);
// ============================================================
// LOCK DRAW
// ============================================================
app.post(
"/api/draws/:drawId/lock",
requireAdmin,
async (req, res) => {
try {
const drawId =
Number(req.params.drawId);
if (
!Number.isInteger(drawId)
) {
return res.status(400).json({
success: false,
message:
"Invalid draw ID",
});
}
const draw =
await prisma.draw.findUnique({
where: {
id: drawId,
},
});
if (!draw) {
return res.status(404).json({
success: false,
message:
"Draw not found",
});
}
if (
draw.status !== "GENERATED"
) {
return res.status(400).json({
success: false,
message:
"Only generated draws can be locked",
});
}
const lockedDraw =
await prisma.draw.update({
where: {
id: drawId,
},
data: {
status:
"LOCKED",
lockedAt:
new Date(),
},
include:
drawInclude,
});
res.json({
success: true,
message:
"Draw locked successfully",
data:
lockedDraw,
});
} catch (error) {
console.error(
"Error locking draw:",
error
);
res.status(500).json({
success: false,
message:
"Failed to lock draw",
error:
error.message,
});
  }
}
);

// ============================================================
// SWAP DRAW SLOTS (MANUAL PAIRING ADJUSTMENT BEFORE LOCKING)
// ============================================================
app.patch("/api/draws/:drawId/swap-slots", requireAdmin, async (req, res) => {
  try {
    const drawId = Number(req.params.drawId);
    const { slot1Number, slot2Number } = req.body;
    if (!slot1Number || !slot2Number) {
      return res.status(400).json({ success: false, message: "Both slot numbers are required" });
    }
    const draw = await prisma.draw.findUnique({ where: { id: drawId } });
    if (!draw) return res.status(404).json({ success: false, message: "Draw not found" });

    const s1 = await prisma.drawSlot.findUnique({
      where: { drawId_slotNumber: { drawId, slotNumber: Number(slot1Number) } },
    });
    const s2 = await prisma.drawSlot.findUnique({
      where: { drawId_slotNumber: { drawId, slotNumber: Number(slot2Number) } },
    });
    if (!s1 || !s2) {
      return res.status(404).json({ success: false, message: "Slots not found" });
    }

    await prisma.$transaction(async (tx) => {
      await tx.drawSlot.update({
        where: { id: s1.id },
        data: { entryId: s2.entryId, isBye: s2.isBye },
      });
      await tx.drawSlot.update({
        where: { id: s2.id },
        data: { entryId: s1.entryId, isBye: s1.isBye },
      });
      // Also update Round 1 matches if they exist
      const r1 = await tx.drawRound.findFirst({
        where: { drawId, roundNo: 1 },
        include: { matches: true },
      });
      if (r1 && r1.matches.length > 0) {
        const allSlots = await tx.drawSlot.findMany({
          where: { drawId },
          orderBy: { slotNumber: "asc" },
        });
        const r1Matches = r1.matches.sort((a, b) => a.id - b.id);
        for (let i = 0; i < r1Matches.length; i++) {
          const slotA = allSlots[i * 2];
          const slotB = allSlots[i * 2 + 1];
          if (slotA && slotB) {
            await tx.match.update({
              where: { id: r1Matches[i].id },
              data: {
                entryAId: slotA.entryId || null,
                entryBId: slotB.entryId || null,
                isBye: Boolean(slotA.isBye || slotB.isBye),
                winnerEntryId: slotA.isBye ? slotB.entryId : (slotB.isBye ? slotA.entryId : null),
                status: (slotA.isBye || slotB.isBye) ? "COMPLETED" : "UPCOMING",
              },
            });
          }
        }
      }
    });

    const updatedDraw = await prisma.draw.findUnique({
      where: { id: drawId },
      include: drawInclude,
    });
    res.json({ success: true, message: "Draw slots swapped successfully", data: updatedDraw });
  } catch (error) {
    console.error("Error swapping slots:", error);
    res.status(500).json({ success: false, message: "Failed to swap slots", error: error.message });
  }
});
// ============================================================
// ADMIN - VIEW COMPETITION RESULTS
// ============================================================
app.get("/api/results", async (req, res) => {
try {
const year = req.query.year || "2026-27";
const categoryId = req.query.categoryId
? Number(req.query.categoryId)
: undefined;
const results = await prisma.competitionResult.findMany({
where: {
year,
...(categoryId ? { categoryId } : {}),
},
include: {
category: {
select: {
id: true,
name: true,
sportId: true,
sport: {
select: {
id: true,
name: true,
},
},
},
},
entry: {
select: {
id: true,
name: true,
entryType: true,
departmentId: true,
department: {
select: {
id: true,
name: true,
code: true,
},
},
players: {
include: {
player: {
select: {
id: true,
name: true,
},
},
},
},
},
},
},
orderBy: [
{ categoryId: "asc" },
{ position: "asc" },
],
});
res.json({
success: true,
count: results.length,
data: results,
});
} catch (error) {
console.error("Error fetching competition results:", error);
res.status(500).json({
success: false,
message: "Failed to fetch competition results",
error: error.message,
});
}
});
// ======================================================
// ATHLETICS - SAVE / UPDATE ALL 3 POSITIONS
// Admin can manipulate Athletics results anytime
// ======================================================
app.post("/api/results/athletics", requireAdmin, async (req, res) => {
try {
const {
categoryId,
firstEntryId,
secondEntryId,
thirdEntryId,
year = "2026-27",
} = req.body;
const categoryIdNumber = Number(categoryId);
const firstId = Number(firstEntryId);
const secondId = Number(secondEntryId);
const thirdId = Number(thirdEntryId);
// --------------------------------------------------
// BASIC VALIDATION
// --------------------------------------------------
if (
!categoryIdNumber ||
!firstId ||
!secondId ||
!thirdId
) {
return res.status(400).json({
success: false,
message:
"categoryId, firstEntryId, secondEntryId and thirdEntryId are required",
});
}
// --------------------------------------------------
// PREVENT SAME ENTRY IN MULTIPLE POSITIONS
// --------------------------------------------------
const entryIds = [
firstId,
secondId,
thirdId,
];
if (
new Set(entryIds).size !==
entryIds.length
) {
return res.status(400).json({
success: false,
message:
"The same participant cannot have multiple positions.",
});
}
// --------------------------------------------------
// VERIFY CATEGORY
// --------------------------------------------------
const category =
await prisma.sportCategory.findUnique({
where: {
id: categoryIdNumber,
},
include: {
sport: true,
},
});
if (!category) {
return res.status(404).json({
success: false,
message: "Category not found.",
});
}
// Athletics only
if (
category.sport?.name
?.trim()
?.toLowerCase() !==
"athletics"
) {
return res.status(400).json({
success: false,
message:
"This endpoint is only for Athletics.",
});
}
// --------------------------------------------------
// VERIFY ALL THREE ENTRIES
// --------------------------------------------------
const selectedEntries =
await prisma.competitionEntry.findMany({
where: {
id: {
in: entryIds,
},
categoryId:
categoryIdNumber,
},
});
if (
selectedEntries.length !== 3
) {
return res.status(400).json({
success: false,
message:
"One or more selected participants do not belong to this Athletics category.",
});
}
// --------------------------------------------------
// SINGLE DATABASE TRANSACTION
// --------------------------------------------------
const savedResults =
await prisma.$transaction(
async (tx) => {
// Remove existing results for
// this category and year.
//
// This makes the operation a complete
// replacement of the podium.
await tx.competitionResult.deleteMany({
where: {
categoryId:
categoryIdNumber,
year,
},
});
// --------------------------------------------
// FETCH DYNAMIC POINT SCHEME
// --------------------------------------------
const pointScheme = await tx.pointScheme.findFirst({
  where: { categoryId: categoryIdNumber, year },
  orderBy: { id: "desc" },
});
const { goldPoints, silverPoints, bronzePoints } = resolveCategoryPoints(
  category,
  pointScheme
);

// --------------------------------------------
// 1ST POSITION - GOLD
// --------------------------------------------
await tx.competitionResult.create({
data: {
categoryId:
categoryIdNumber,
entryId: firstId,
position: 1,
medal: "GOLD",
pointsAwarded: goldPoints,
year,
},
});
// --------------------------------------------
// 2ND POSITION - SILVER
// --------------------------------------------
await tx.competitionResult.create({
data: {
categoryId:
categoryIdNumber,
entryId: secondId,
position: 2,
medal: "SILVER",
pointsAwarded: silverPoints,
year,
},
});
// --------------------------------------------
// 3RD POSITION - BRONZE
// --------------------------------------------
await tx.competitionResult.create({
data: {
categoryId:
categoryIdNumber,
entryId: thirdId,
position: 3,
medal: "BRONZE",
pointsAwarded: bronzePoints,
year,
},
});
// --------------------------------------------
// RECALCULATE DEPARTMENT STANDINGS
// --------------------------------------------
await recalculateDepartmentStandings(
tx,
year
);
// Return the new results
return tx.competitionResult.findMany({
where: {
categoryId:
categoryIdNumber,
year,
},
orderBy: {
position: "asc",
},
});
}
);
// --------------------------------------------------
// SUCCESS
// --------------------------------------------------
res.status(201).json({
success: true,
message:
"Athletics results saved successfully.",
data: savedResults,
});
} catch (error) {
console.error(
"Error saving Athletics results:",
error
);
res.status(500).json({
success: false,
message:
"Failed to save Athletics results.",
error: error.message,
});
}
});
/* ============================================================
DELETE SINGLE COMPETITION RESULT
ADMIN CAN DELETE ANY RESULT AT ANY TIME
============================================================ */
app.delete(
"/api/results/:resultId",
requireAdmin,
async (req, res) => {
try {
const resultId = Number(
req.params.resultId
);
if (!resultId) {
return res.status(400).json({
success: false,
message: "Invalid result ID",
});
}
const existingResult =
await prisma.competitionResult.findUnique({
where: {
id: resultId,
},
});
if (!existingResult) {
return res.status(404).json({
success: false,
message: "Competition result not found",
});
}
await prisma.$transaction(
async (tx) => {
await tx.competitionResult.delete({
where: {
id: resultId,
},
});
await recalculateDepartmentStandings(
tx,
existingResult.year
);
}
);
res.json({
success: true,
message:
"Competition result deleted successfully",
});
} catch (error) {
console.error(
"Error deleting competition result:",
error
);
res.status(500).json({
success: false,
message:
"Failed to delete competition result",
error: error.message,
});
}
}
);
/* ============================================================
RESET ALL RESULTS FOR A CATEGORY
ADMIN CAN RESET RESULTS AT ANY TIME
============================================================ */
app.delete(
"/api/results/category/:categoryId",
requireAdmin,
async (req, res) => {
try {
const categoryId = Number(
req.params.categoryId
);
const year =
req.query.year || "2026-27";
if (!categoryId) {
return res.status(400).json({
success: false,
message: "Invalid category ID",
});
}
const category =
await prisma.sportCategory.findUnique({
where: {
id: categoryId,
},
});
if (!category) {
return res.status(404).json({
success: false,
message: "Category not found",
});
}
const deleted =
await prisma.$transaction(
async (tx) => {
const deleteResult =
await tx.competitionResult.deleteMany({
where: {
categoryId,
year,
},
});
await recalculateDepartmentStandings(
tx,
year
);
return deleteResult;
}
);
res.json({
success: true,
message:
"All results for this category have been reset",
deletedCount: deleted.count,
});
} catch (error) {
console.error(
"Error resetting competition results:",
error
);
res.status(500).json({
success: false,
message:
"Failed to reset competition results",
error: error.message,
});
}
}
);
// ============================================================
// ADMIN - EDIT COMPETITION RESULT POINTS
// ============================================================

app.patch("/api/results/:resultId", requireAdmin, async (req, res) => {
  try {
    const resultId = Number(req.params.resultId);

    if (!Number.isInteger(resultId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid result ID",
      });
    }

    const existingResult = await prisma.competitionResult.findUnique({
      where: { id: resultId },
      include: { category: true, entry: true },
    });

    if (!existingResult) {
      return res.status(404).json({
        success: false,
        message: "Competition result not found",
      });
    }

    const updateData = {};

    if (req.body.pointsAwarded !== undefined) {
      const pointsAwarded = Number(req.body.pointsAwarded);
      if (!Number.isFinite(pointsAwarded) || pointsAwarded < 0) {
        return res.status(400).json({
          success: false,
          message: "Invalid points value",
        });
      }
      updateData.pointsAwarded = pointsAwarded;
    }

    if (req.body.entryId !== undefined) {
      const newEntryId = Number(req.body.entryId);
      if (!Number.isInteger(newEntryId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid entry ID",
        });
      }
      const entryObj = await prisma.competitionEntry.findFirst({
        where: { id: newEntryId, categoryId: existingResult.categoryId },
      });
      if (!entryObj) {
        return res.status(400).json({
          success: false,
          message: "Selected participant does not belong to this category",
        });
      }
      updateData.entryId = newEntryId;
    }

    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({
        success: false,
        message: "No fields provided to update (entryId or pointsAwarded expected)",
      });
    }

    const updatedResult = await prisma.$transaction(async (tx) => {
      const updated = await tx.competitionResult.update({
        where: { id: resultId },
        data: updateData,
        include: {
          category: { select: { id: true, name: true, sport: true } },
          entry: { include: { department: true } },
        },
      });

      await recalculateDepartmentStandings(tx, existingResult.year);
      return updated;
    });

    res.json({
      success: true,
      message: "Result updated successfully and department standings recalculated",
      data: updatedResult,
    });
  } catch (error) {
    console.error("Error editing competition result:", error);
    res.status(500).json({
      success: false,
      message: "Failed to edit competition result",
      error: error.message,
    });
  }
});

// ============================================================
// ADMIN - EDIT CATEGORY PODIUM / WINNERS
// ============================================================
app.patch("/api/results/category/:categoryId/podium", requireAdmin, async (req, res) => {
  try {
    const categoryId = Number(req.params.categoryId);
    const firstEntryId = Number(req.body.firstEntryId);
    const secondEntryId = Number(req.body.secondEntryId);
    const thirdEntryId = req.body.thirdEntryId ? Number(req.body.thirdEntryId) : null;
    const year = req.body.year || "2026-27";

    if (!Number.isInteger(categoryId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid category ID",
      });
    }

    if (!firstEntryId || !secondEntryId) {
      return res.status(400).json({
        success: false,
        message: "Gold and Silver entries are required",
      });
    }

    if (firstEntryId === secondEntryId || (thirdEntryId && (firstEntryId === thirdEntryId || secondEntryId === thirdEntryId))) {
      return res.status(400).json({
        success: false,
        message: "The same participant cannot win multiple podium positions",
      });
    }

    const category = await prisma.sportCategory.findUnique({
      where: { id: categoryId },
      include: { sport: true },
    });

    if (!category) {
      return res.status(404).json({
        success: false,
        message: "Category not found",
      });
    }

    const entryIdsToCheck = [firstEntryId, secondEntryId];
    if (thirdEntryId) entryIdsToCheck.push(thirdEntryId);

    const validEntries = await prisma.competitionEntry.findMany({
      where: {
        id: { in: entryIdsToCheck },
        categoryId,
      },
    });

    if (validEntries.length !== entryIdsToCheck.length) {
      return res.status(400).json({
        success: false,
        message: "One or more participants do not belong to this category",
      });
    }

    const pointScheme = await prisma.pointScheme.findFirst({
      where: {
        categoryId,
        year,
      },
      orderBy: {
        id: "desc",
      },
    });

    const { goldPoints, silverPoints, bronzePoints } = resolveCategoryPoints(
      category,
      pointScheme
    );

    const updatedResults = await prisma.$transaction(async (tx) => {
      // 1. Remove old podium for this category and year
      await tx.competitionResult.deleteMany({
        where: {
          categoryId,
          year,
        },
      });

      // 2. Create Gold
      await tx.competitionResult.create({
        data: {
          categoryId,
          entryId: firstEntryId,
          position: 1,
          medal: "GOLD",
          pointsAwarded: goldPoints,
          year,
        },
      });

      // 3. Create Silver
      await tx.competitionResult.create({
        data: {
          categoryId,
          entryId: secondEntryId,
          position: 2,
          medal: "SILVER",
          pointsAwarded: silverPoints,
          year,
        },
      });

      // 4. Create Bronze (if provided or configured)
      if (thirdEntryId) {
        await tx.competitionResult.create({
          data: {
            categoryId,
            entryId: thirdEntryId,
            position: 3,
            medal: "BRONZE",
            pointsAwarded: bronzePoints,
            year,
          },
        });
      }

      // 5. Recalculate Department Standings from scratch
      await recalculateDepartmentStandings(tx, year);

      return tx.competitionResult.findMany({
        where: {
          categoryId,
          year,
        },
        include: {
          category: { select: { id: true, name: true, sport: true } },
          entry: {
            include: {
              department: true,
            },
          },
        },
        orderBy: {
          position: "asc",
        },
      });
    });

    res.json({
      success: true,
      message: "Winner podium updated and point table recalculated successfully",
      data: updatedResults,
    });
  } catch (error) {
    console.error("EDIT PODIUM ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to update winner podium",
      error: error.message,
    });
  }
});
// ============================================================
// ERROR HANDLER
// ============================================================
app.use((err, req, res, next) => {
console.error("Unhandled error:", err);
res.status(500).json({
success: false,
message: "Internal server error",
});
});
// ============================================================
// SERVER
// ============================================================
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
console.log(
`FAMT Arena Backend running on http://localhost:${PORT}`
);
});

// ============================================================
// CATEGORY RESET PREVIEW - ADMIN
// ============================================================
app.get("/api/categories/:categoryId/reset-preview", requireAdmin, async (req, res) => {
  try {
    const categoryId = Number(req.params.categoryId);
    const category = await prisma.sportCategory.findUnique({
      where: { id: categoryId },
      include: { sport: true },
    });
    if (!category) return res.status(404).json({ success: false, message: "Category not found" });

    const [drawsCount, roundsCount, matchesCount, scoresCount, resultsCount, entriesCount] = await Promise.all([
      prisma.draw.count({ where: { categoryId } }),
      prisma.drawRound.count({ where: { draw: { categoryId } } }),
      prisma.match.count({ where: { categoryId } }),
      prisma.matchScore.count({ where: { match: { categoryId } } }),
      prisma.competitionResult.count({ where: { categoryId } }),
      prisma.competitionEntry.count({ where: { categoryId } }),
    ]);

    const results = await prisma.competitionResult.findMany({
      where: { categoryId },
      include: { entry: { include: { department: true } } },
    });

    const affectedDepartments = results.map((r) => ({
      departmentId: r.entry.departmentId,
      name: r.entry.department.name,
      code: r.entry.department.code,
      medal: r.medal,
      points: r.pointsAwarded || 0,
    }));

    res.json({
      success: true,
      data: {
        categoryId,
        categoryName: category.name,
        sportName: category.sport?.name,
        drawsCount,
        roundsCount,
        matchesCount,
        scoresCount,
        resultsCount,
        entriesCount,
        affectedDepartments,
      },
    });
  } catch (err) {
    console.error("Reset preview error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ============================================================
// CATEGORY RESET - ADMIN (ATOMIC TRANSACTION + AUDIT LOG)
// ============================================================
app.post("/api/categories/:categoryId/reset", requireAdmin, async (req, res) => {
  try {
    const categoryId = Number(req.params.categoryId);
    const preserveRegistrations = req.body.preserveRegistrations !== false; // Default: true!
    const reason = req.body.reason || "Category tournament reset by administrator";

    const category = await prisma.sportCategory.findUnique({
      where: { id: categoryId },
      include: { sport: true },
    });
    if (!category) return res.status(404).json({ success: false, message: "Category not found" });

    const result = await prisma.$transaction(async (tx) => {
      const scoresDeleted = await tx.matchScore.deleteMany({
        where: { match: { categoryId } },
      });
      const matchesDeleted = await tx.match.deleteMany({
        where: { categoryId },
      });
      const roundsDeleted = await tx.drawRound.deleteMany({
        where: { draw: { categoryId } },
      });
      const slotsDeleted = await tx.drawSlot.deleteMany({
        where: { draw: { categoryId } },
      });
      await tx.draw.updateMany({
        where: { categoryId },
        data: {
          status: "DRAFT",
          generatedAt: null,
          lockedAt: null,
        },
      });
      const resultsDeleted = await tx.competitionResult.deleteMany({
        where: { categoryId },
      });

      let entriesDeleted = { count: 0 };
      if (!preserveRegistrations) {
        await tx.entryPlayer.deleteMany({
          where: { entry: { categoryId } },
        });
        entriesDeleted = await tx.competitionEntry.deleteMany({
          where: { categoryId },
        });
      }

      await recalculateDepartmentStandings(tx, "2026-27");

      await logAudit(tx, {
        action: "CATEGORY_RESET",
        category: category.name,
        entityType: "SportCategory",
        entityId: categoryId,
        details: {
          scoresDeleted: scoresDeleted.count,
          matchesDeleted: matchesDeleted.count,
          roundsDeleted: roundsDeleted.count,
          resultsDeleted: resultsDeleted.count,
          preserveRegistrations,
        },
        reason,
        adminUser: req.admin?.role || "admin",
      });

      return {
        scoresDeleted: scoresDeleted.count,
        matchesDeleted: matchesDeleted.count,
        roundsDeleted: roundsDeleted.count,
        resultsDeleted: resultsDeleted.count,
        preserveRegistrations,
      };
    });

    res.json({
      success: true,
      message: `Tournament reset successfully for ${category.name}. ${preserveRegistrations ? "Registrations preserved." : "Registrations cleared."}`,
      data: result,
    });
  } catch (err) {
    console.error("Reset error:", err);
    res.status(500).json({ success: false, message: "Failed to reset category: " + err.message });
  }
});

// ============================================================
// MANUAL ADVANCE ROUND - ADMIN
// ============================================================
app.post("/api/categories/:categoryId/advance-round", requireAdmin, async (req, res) => {
  try {
    const categoryId = Number(req.params.categoryId);
    const outcome = await prisma.$transaction(async (tx) => {
      return advanceKnockoutTournament(tx, categoryId);
    });
    res.json({ success: true, data: outcome });
  } catch (err) {
    console.error("Advance round error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ============================================================
// MANUAL POINT ADJUSTMENT - ADMIN (ADD, SUBTRACT, SET_MANUAL, SET_TOTAL)
// ============================================================
app.post("/api/point-table/adjust", requireAdmin, async (req, res) => {
  try {
    const { departmentId, points, mode = "SET_TOTAL", reason, year = "2026-27" } = req.body;
    const deptId = Number(departmentId);
    if (!Number.isInteger(deptId)) {
      return res.status(400).json({ success: false, message: "Invalid department ID" });
    }

    const cleanReason = (reason && String(reason).trim().length > 0)
      ? String(reason).trim()
      : "Admin direct points update";

    const dept = await prisma.department.findUnique({
      where: { id: deptId },
      include: { standings: true },
    });
    if (!dept) return res.status(404).json({ success: false, message: "Department not found" });

    const standingRecord = await prisma.departmentStanding.findUnique({
      where: { departmentId: deptId },
    });
    const currentComp = standingRecord?.competitionPoints ?? 0;
    const currentManual = standingRecord?.manualPoints ?? 0;
    const currentTotal = standingRecord?.points ?? (currentComp + currentManual);

    let delta = Number(points);
    if (isNaN(delta)) {
      return res.status(400).json({ success: false, message: "Points must be a valid number" });
    }

    if (mode === "SET_MANUAL" || mode === "SET" || mode === "CORRECT") {
      // User specifies exact target manual points
      delta = Number(points) - currentManual;
    } else if (mode === "SET_TOTAL") {
      // User specifies exact target final total points
      const targetTotal = Number(points);
      const targetManual = targetTotal - currentComp;
      delta = targetManual - currentManual;
    } else if (mode === "SUBTRACT") {
      delta = -Math.abs(Number(points));
    } else {
      // ADD mode
      delta = Math.abs(Number(points));
    }

    if (delta === 0) {
      return res.json({
        success: true,
        message: `Department ${dept.name} points are already at this exact target (Total: ${currentTotal} pts, Manual: ${currentManual} pts). No adjustment needed.`,
        data: {
          ...standingRecord,
          totalPoints: currentTotal,
          points: currentTotal,
          competitionPoints: currentComp,
          manualPoints: currentManual,
          department: dept,
        },
        standing: {
          ...standingRecord,
          totalPoints: currentTotal,
          points: currentTotal,
          competitionPoints: currentComp,
          manualPoints: currentManual,
          department: dept,
        },
      });
    }

    const sportId = req.body.sportId ? Number(req.body.sportId) : null;
    let fullReason = cleanReason;
    if (sportId) {
      const sportObj = await prisma.sport.findUnique({ where: { id: sportId } });
      if (sportObj) {
        fullReason = `[${sportObj.name}] ${fullReason}`;
      }
    }

    // Prevent duplicate adjustments from rapid repeated submissions (within 4 seconds)
    const recentDuplicate = await prisma.pointAdjustment.findFirst({
      where: {
        departmentId: deptId,
        points: delta,
        reason: fullReason,
        year,
        createdAt: { gte: new Date(Date.now() - 4000) },
      },
    });
    if (recentDuplicate) {
      const existingStanding = await prisma.departmentStanding.findUnique({
        where: { departmentId: deptId },
        include: { department: true },
      });
      return res.json({
        success: true,
        duplicate: true,
        message: `Point adjustment already recorded (duplicate submission prevented). Total: ${existingStanding?.points ?? currentTotal} pts.`,
        data: {
          ...existingStanding,
          totalPoints: existingStanding?.points ?? currentTotal,
          points: existingStanding?.points ?? currentTotal,
          competitionPoints: existingStanding?.competitionPoints ?? currentComp,
          manualPoints: existingStanding?.manualPoints ?? currentManual,
          adjustment: recentDuplicate,
        },
        standing: {
          ...existingStanding,
          totalPoints: existingStanding?.points ?? currentTotal,
          points: existingStanding?.points ?? currentTotal,
          competitionPoints: existingStanding?.competitionPoints ?? currentComp,
          manualPoints: existingStanding?.manualPoints ?? currentManual,
        },
        adjustment: recentDuplicate,
      });
    }

    const result = await prisma.$transaction(async (tx) => {
      const adjustment = await tx.pointAdjustment.create({
        data: {
          departmentId: deptId,
          points: delta,
          reason: fullReason,
          adminUser: req.admin?.role || "admin",
          year,
        },
      });

      await recalculateDepartmentStandings(tx, year);

      await logAudit(tx, {
        action: "POINT_ADJUSTMENT",
        category: sportId ? `Sport #${sportId}` : null,
        entityType: "Department",
        entityId: deptId,
        details: {
          department: dept.name,
          code: dept.code,
          deltaPoints: delta,
          mode,
          sportId,
          previousManual: currentManual,
          newManual: currentManual + delta,
          competitionPoints: currentComp,
          newTotal: currentComp + currentManual + delta,
        },
        reason: fullReason,
        oldValue: `${currentTotal} total (${currentManual} manual) pts`,
        newValue: `${currentComp + currentManual + delta} total (${currentManual + delta} manual) pts`,
        adminUser: req.admin?.role || "admin",
      });

      return adjustment;
    });

    const updatedStanding = await prisma.departmentStanding.findUnique({
      where: { departmentId: deptId },
      include: { department: true },
    });

    res.json({
      success: true,
      message: `Points updated successfully for ${dept.name}! Final Total: ${updatedStanding.points} pts (Competition: ${updatedStanding.competitionPoints} pts, Manual: ${updatedStanding.manualPoints >= 0 ? "+" : ""}${updatedStanding.manualPoints} pts).`,
      data: {
        ...updatedStanding,
        totalPoints: updatedStanding.points,
        points: updatedStanding.points,
        competitionPoints: updatedStanding.competitionPoints ?? 0,
        manualPoints: updatedStanding.manualPoints ?? 0,
        adjustment: result,
      },
      standing: {
        ...updatedStanding,
        totalPoints: updatedStanding.points,
        points: updatedStanding.points,
        competitionPoints: updatedStanding.competitionPoints ?? 0,
        manualPoints: updatedStanding.manualPoints ?? 0,
      },
      adjustment: result,
    });
  } catch (err) {
    console.error("Point adjust error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ============================================================
// GET ALL MANUAL POINT ADJUSTMENTS - ADMIN
// ============================================================
app.get("/api/point-table/adjustments", requireAdmin, async (req, res) => {
  try {
    const year = req.query.year || "2026-27";
    const adjustments = await prisma.pointAdjustment.findMany({
      where: { year },
      include: { department: true },
      orderBy: { createdAt: "desc" },
    });
    res.json({ success: true, count: adjustments.length, data: adjustments });
  } catch (err) {
    console.error("Fetch adjustments error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ============================================================
// UPDATE MANUAL POINT ADJUSTMENT - ADMIN
// ============================================================
app.put("/api/point-table/adjustments/:adjustmentId", requireAdmin, async (req, res) => {
  try {
    const adjustmentId = Number(req.params.adjustmentId);
    const { points, reason, year = "2026-27" } = req.body;
    if (!Number.isInteger(adjustmentId)) {
      return res.status(400).json({ success: false, message: "Invalid adjustment ID" });
    }
    const existing = await prisma.pointAdjustment.findUnique({
      where: { id: adjustmentId },
      include: { department: true },
    });
    if (!existing) {
      return res.status(404).json({ success: false, message: "Adjustment not found" });
    }

    const newPts = points !== undefined ? Number(points) : existing.points;
    const newReason = reason ? String(reason).trim() : existing.reason;

    const updated = await prisma.$transaction(async (tx) => {
      const adj = await tx.pointAdjustment.update({
        where: { id: adjustmentId },
        data: {
          points: newPts,
          reason: newReason,
        },
      });

      await recalculateDepartmentStandings(tx, year);

      await logAudit(tx, {
        action: "POINT_ADJUSTMENT_CORRECTION",
        entityType: "Department",
        entityId: existing.departmentId,
        details: { department: existing.department?.name, oldPoints: existing.points, newPoints: newPts },
        oldValue: `${existing.points} pts`,
        newValue: `${newPts} pts`,
        reason: newReason,
        adminUser: req.admin?.role || "admin",
      });

      return adj;
    });

    res.json({ success: true, message: "Adjustment updated successfully", data: updated });
  } catch (err) {
    console.error("Update adjustment error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ============================================================
// DELETE MANUAL POINT ADJUSTMENT - ADMIN
// ============================================================
app.delete("/api/point-table/adjustments/:adjustmentId", requireAdmin, async (req, res) => {
  try {
    const adjustmentId = Number(req.params.adjustmentId);
    if (!Number.isInteger(adjustmentId)) {
      return res.status(400).json({ success: false, message: "Invalid adjustment ID" });
    }
    const existing = await prisma.pointAdjustment.findUnique({
      where: { id: adjustmentId },
      include: { department: true },
    });
    if (!existing) {
      return res.status(404).json({ success: false, message: "Adjustment not found" });
    }

    await prisma.$transaction(async (tx) => {
      await tx.pointAdjustment.delete({ where: { id: adjustmentId } });
      await recalculateDepartmentStandings(tx, existing.year || "2026-27");
      await logAudit(tx, {
        action: "POINT_ADJUSTMENT_DELETE",
        entityType: "Department",
        entityId: existing.departmentId,
        details: { department: existing.department?.name, deletedPoints: existing.points },
        reason: "Adjustment deleted by administrator",
        adminUser: req.admin?.role || "admin",
      });
    });

    res.json({ success: true, message: "Adjustment deleted and point table updated." });
  } catch (err) {
    console.error("Delete adjustment error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ============================================================
// POINT TABLE ITEM-WISE BREAKDOWN
// ============================================================
app.get("/api/point-table/breakdown", async (req, res) => {
  try {
    const year = req.query.year || "2026-27";
    const departments = await prisma.department.findMany({
      include: {
        standings: true,
      },
      orderBy: { name: "asc" },
    });

    const results = await prisma.competitionResult.findMany({
      where: { year },
      include: {
        category: { include: { sport: true } },
        entry: { include: { department: true } },
      },
      orderBy: { declaredAt: "asc" },
    });

    const adjustments = await prisma.pointAdjustment.findMany({
      where: { year },
      include: { department: true },
      orderBy: { createdAt: "desc" },
    });

    const breakdown = departments.map((dept) => {
      const deptResults = results.filter((r) => r.entry?.departmentId === dept.id);
      const deptAdjustments = adjustments.filter((a) => a.departmentId === dept.id);
      const standing = dept.standings?.[0] || {
        gold: 0,
        silver: 0,
        bronze: 0,
        competitionPoints: 0,
        manualPoints: 0,
        points: 0,
      };

      return {
        department: { id: dept.id, name: dept.name, code: dept.code },
        standing,
        results: deptResults.map((r) => ({
          id: r.id,
          sport: r.category?.sport?.name,
          category: r.category?.name,
          medal: r.medal,
          points: r.pointsAwarded,
          declaredAt: r.declaredAt,
        })),
        adjustments: deptAdjustments.map((a) => ({
          id: a.id,
          points: a.points,
          reason: a.reason,
          adminUser: a.adminUser,
          createdAt: a.createdAt,
        })),
      };
    });

    res.json({ success: true, data: breakdown });
  } catch (err) {
    console.error("Breakdown error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ============================================================
// AUDIT LOGS - ADMIN
// ============================================================
app.get("/api/admin/audit-logs", requireAdmin, async (req, res) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 100, 500);
    const action = req.query.action;
    const where = {};
    if (action) where.action = action;

    const logs = await prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    res.json({ success: true, count: logs.length, data: logs });
  } catch (err) {
    console.error("Audit logs error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});
