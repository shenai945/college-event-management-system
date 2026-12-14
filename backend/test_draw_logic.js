// Quick verification of tournament logic algorithms
const assert = require("assert");

function isTeamCategory(category) {
  const sportName = (category?.sport?.name || "").toLowerCase().trim();
  const catName = (category?.name || "").toLowerCase().trim();
  const teamSports = [
    "cricket", "football", "volleyball", "kho-kho", "dodgeball",
    "throwball", "tug of war", "kabaddi", "hockey", "basketball"
  ];
  if (teamSports.some((ts) => sportName.includes(ts))) return true;
  if (category?.entryType === "TEAM" || category?.sport?.type === "TEAM") return true;
  if (catName.includes("team")) return true;
  return false;
}

function parseNumericScore(val) {
  if (val === null || val === undefined) return 0;
  const s = String(val).trim();
  if (!s) return 0;
  const m = s.match(/^(\d+)/);
  if (m) return parseInt(m[1], 10);
  const n = Number(s);
  return isNaN(n) ? 0 : n;
}

function calculateGroupStandings(teams, matches) {
  const table = new Map();
  for (const t of teams) {
    table.set(t.id, {
      entry: t,
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      points: 0,
      scoreFor: 0,
      scoreAgainst: 0,
      scoreDiff: 0,
    });
  }

  for (const m of matches) {
    if (m.status !== "COMPLETED") continue;
    const teamA = table.get(m.entryAId);
    const teamB = table.get(m.entryBId);
    if (!teamA || !teamB) continue;

    teamA.played += 1;
    teamB.played += 1;

    const scA = parseNumericScore(m.score?.scoreA);
    const scB = parseNumericScore(m.score?.scoreB);
    teamA.scoreFor += scA;
    teamA.scoreAgainst += scB;
    teamB.scoreFor += scB;
    teamB.scoreAgainst += scA;

    if (m.winnerEntryId === m.entryAId) {
      teamA.won += 1;
      teamA.points += 2;
      teamB.lost += 1;
    } else if (m.winnerEntryId === m.entryBId) {
      teamB.won += 1;
      teamB.points += 2;
      teamA.lost += 1;
    } else {
      // Draw / Tie
      teamA.drawn += 1;
      teamA.points += 1;
      teamB.drawn += 1;
      teamB.points += 1;
    }
  }

  for (const stats of table.values()) {
    stats.scoreDiff = stats.scoreFor - stats.scoreAgainst;
  }

  const list = Array.from(table.values());

  list.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.won !== a.won) return b.won - a.won;

    const h2h = matches.find(
      (m) =>
        m.status === "COMPLETED" &&
        ((m.entryAId === a.entry.id && m.entryBId === b.entry.id) ||
         (m.entryAId === b.entry.id && m.entryBId === a.entry.id))
    );
    if (h2h && h2h.winnerEntryId) {
      if (h2h.winnerEntryId === a.entry.id) return -1;
      if (h2h.winnerEntryId === b.entry.id) return 1;
    }

    if (b.scoreDiff !== a.scoreDiff) return b.scoreDiff - a.scoreDiff;
    if (b.scoreFor !== a.scoreFor) return b.scoreFor - a.scoreFor;
    return a.entry.id - b.entry.id;
  });

  return list.map((item, idx) => ({
    ...item,
    rank: idx + 1,
    qualified: idx < 2,
  }));
}

console.log("Checking calculateGroupStandings with 4 teams...");
const teams = [
  { id: 1, name: "IT Team", departmentId: 1 },
  { id: 2, name: "AIML Team", departmentId: 2 },
  { id: 3, name: "Mech Team", departmentId: 3 },
  { id: 4, name: "Civil Team", departmentId: 4 },
];
const matches = [
  { id: 101, entryAId: 1, entryBId: 2, status: "COMPLETED", winnerEntryId: 1, score: { scoreA: "2", scoreB: "1" } },
  { id: 102, entryAId: 3, entryBId: 4, status: "COMPLETED", winnerEntryId: 3, score: { scoreA: "3", scoreB: "0" } },
  { id: 103, entryAId: 1, entryBId: 3, status: "COMPLETED", winnerEntryId: 1, score: { scoreA: "1", scoreB: "0" } },
  { id: 104, entryAId: 2, entryBId: 4, status: "COMPLETED", winnerEntryId: 2, score: { scoreA: "2", scoreB: "2" } }, // Draw
  { id: 105, entryAId: 1, entryBId: 4, status: "COMPLETED", winnerEntryId: 1, score: { scoreA: "4", scoreB: "1" } },
  { id: 106, entryAId: 2, entryBId: 3, status: "COMPLETED", winnerEntryId: 2, score: { scoreA: "2", scoreB: "1" } },
];
// m104 was a draw: winnerEntryId: null
matches[3].winnerEntryId = null;

const standings = calculateGroupStandings(teams, matches);
console.log(standings.map(s => `${s.rank}. ${s.entry.name} - Pts:${s.points} P:${s.played} W:${s.won} D:${s.drawn} L:${s.lost} Diff:${s.scoreDiff} Qual:${s.qualified}`));

assert.strictEqual(standings[0].rank, 1);
assert.strictEqual(standings[0].entry.id, 1); // 3 wins = 6 pts
assert.strictEqual(standings[0].qualified, true);
assert.strictEqual(standings[1].rank, 2);
assert.strictEqual(standings[1].qualified, true);
assert.strictEqual(standings[2].rank, 3);
assert.strictEqual(standings[2].qualified, false);
assert.strictEqual(standings[3].rank, 4);
assert.strictEqual(standings[3].qualified, false);

console.log("Team Group Standings Algorithm Verified Successfully!");

// Test non-team bracket structure generator
function simulateKnockoutStructure(entryCount) {
  const bracketSize = Math.pow(2, Math.ceil(Math.log2(entryCount)));
  const totalRounds = Math.log2(bracketSize);
  const byesCount = bracketSize - entryCount;
  
  // Entries 1..N
  const entries = Array.from({ length: entryCount }, (_, i) => ({
    id: i + 1,
    name: `Player ${i + 1}`,
    departmentId: (i % 4) + 1,
  }));

  return { entryCount, bracketSize, totalRounds, byesCount };
}

console.log("\nTesting Non-Team Bracket parameters:");
for (const count of [5, 8, 13, 16, 4, 3, 2]) {
  const params = simulateKnockoutStructure(count);
  console.log(`Entries: ${params.entryCount} -> BracketSize: ${params.bracketSize}, Byes: ${params.byesCount}, Rounds: ${params.totalRounds}`);
}

// Test quadrant assignment for N=5, 8, 13, 16
function simulateMedalStagePairings(entryCount) {
  const bracketSize = Math.pow(2, Math.ceil(Math.log2(entryCount)));
  const quadrantSize = bracketSize / 4;

  console.log(`\nSimulation for entryCount=${entryCount}:`);
  const qualifiers = [
    { id: 101, name: "Q1 (Quadrant 1 Winner)", departmentId: 1 },
    { id: 102, name: "Q2 (Quadrant 2 Winner)", departmentId: 2 },
    { id: 103, name: "Q3 (Quadrant 3 Winner)", departmentId: 3 },
    { id: 104, name: "Q4 (Quadrant 4 Winner)", departmentId: 1 }, // Same dept as Q1
  ];

  // Check department avoidance
  let sf1A = qualifiers[0];
  let sf1B = qualifiers[3]; // Q4
  let sf2A = qualifiers[1]; // Q2
  let sf2B = qualifiers[2]; // Q3

  if (sf1A.departmentId === sf1B.departmentId && sf1A.departmentId !== sf2B.departmentId) {
    console.log("  Notice: Q1 and Q4 have same department (Dept 1). Swapping Q4 and Q3 to avoid same-department SF!");
    const temp = sf1B;
    sf1B = sf2B;
    sf2B = temp;
  }

  console.log(`  SF1: ${sf1A.name} (${sf1A.departmentId}) vs ${sf1B.name} (${sf1B.departmentId})`);
  console.log(`  SF2: ${sf2A.name} (${sf2A.departmentId}) vs ${sf2B.name} (${sf2B.departmentId})`);
  assert.notStrictEqual(sf1A.departmentId, sf1B.departmentId, "SF1 should avoid same department");
}

simulateMedalStagePairings(8);
simulateMedalStagePairings(16);
simulateMedalStagePairings(5);
simulateMedalStagePairings(13);
console.log("Medal stage pairing simulation PASSED!");

