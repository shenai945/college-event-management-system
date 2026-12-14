// ============================================================
// FAMT ARENA - TOURNAMENT & SPORTS DRAW LOGIC
// Supports:
// 1. Team Sports: Group Stage (Groups A & B), Round-Robin, Standings,
//    Top-2 Qualification, Semifinals (A1 vs B2, B1 vs A2), Final & Bronze Match
// 2. Non-Team Sports: Knockout Draw with Lots & Department Avoidance,
//    Progression to Final Four (SF1: Q1 vs Q4, SF2: Q2 vs Q3), Final & Bronze Match
// 3. Safe Handling of Any Entry Count (<4, 5, 8, 13, 16, etc.)
// ============================================================

/**
 * Determine if a sport category is a team sport category.
 */
function isTeamCategory(category) {
  const sportName = (category?.sport?.name || "").toLowerCase().trim();
  const catName = (category?.name || "").toLowerCase().trim();
  const teamSports = [
    "cricket",
    "football",
    "volleyball",
    "kho-kho",
    "dodgeball",
    "throwball",
    "tug of war",
    "kabaddi",
    "hockey",
    "basketball",
  ];
  if (teamSports.some((ts) => sportName.includes(ts))) return true;
  if (category?.entryType === "TEAM" || category?.sport?.type === "TEAM") return true;
  if (catName.includes("team")) return true;
  return false;
}

/**
 * Fisher-Yates array shuffle.
 */
function shuffleArray(array) {
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * Next power of two >= number.
 */
function nextPowerOfTwo(number) {
  let power = 1;
  while (power < number) {
    power *= 2;
  }
  return power;
}

/**
 * Extract leading numeric score from strings like "142/5", "2", "21".
 */
function parseNumericScore(val) {
  if (val === null || val === undefined) return 0;
  const s = String(val).trim();
  if (!s) return 0;
  const m = s.match(/^(\d+)/);
  if (m) return parseInt(m[1], 10);
  const n = Number(s);
  return isNaN(n) ? 0 : n;
}

/**
 * Calculate round-robin group standings from teams and completed matches.
 * Applies standard sports scoring and tie-breakers:
 * 1. Points (Win = 2, Draw = 1, Loss = 0)
 * 2. Wins count
 * 3. Head-to-head match result
 * 4. Score difference (for - against)
 * 5. Total score for
 * 6. Entry ID fallback
 */
function calculateGroupStandings(teams, matches) {
  const table = new Map();
  for (const t of teams) {
    table.set(t.id, {
      entryId: t.id,
      entryName: t.name || t.teamName || t.department?.name || `Team #${t.id}`,
      departmentName: t.department?.name || "",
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

    // Head-to-head check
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

/**
 * Generate all round-robin fixture pairings for a list of teams.
 */
function generateRoundRobinPairs(teams) {
  const pairs = [];
  for (let i = 0; i < teams.length; i++) {
    for (let j = i + 1; j < teams.length; j++) {
      pairs.push([teams[i], teams[j]]);
    }
  }
  return pairs;
}

/**
 * Create department-aware pairs for Round 1 of non-team knockouts.
 */
function createDepartmentAwarePairs(entries) {
  const remaining = shuffleArray(entries);
  const pairs = [];
  while (remaining.length >= 2) {
    const first = remaining.shift();
    let opponentIndex = remaining.findIndex(
      (entry) => entry.departmentId !== first.departmentId
    );
    if (opponentIndex === -1) {
      opponentIndex = 0;
    }
    const second = remaining.splice(opponentIndex, 1)[0];
    pairs.push([first, second]);
  }
  if (remaining.length === 1) {
    pairs.push([remaining[0], null]);
  }
  return pairs;
}

/**
 * Generate Team Tournament Draw:
 * - Distributes teams into Group A and Group B using lots
 * - Generates round-robin fixtures for Group A and Group B
 * - Pre-creates Semifinal matches (SF1: A1 vs B2, SF2: B1 vs A2)
 * - Pre-creates Final (SF1 Winner vs SF2 Winner) and Bronze Match (SF1 Loser vs SF2 Loser)
 */
async function generateTeamTournamentDraw(tx, draw, entries, drawInclude) {
  const drawId = draw.id;
  const categoryId = draw.categoryId;
  const sportId = draw.category.sportId;

  // Clean old match scores, matches, rounds, slots, and results for this category
  await tx.matchScore.deleteMany({ where: { match: { categoryId } } });
  await tx.match.deleteMany({ where: { categoryId } });
  await tx.drawRound.deleteMany({ where: { drawId } });
  await tx.drawSlot.deleteMany({ where: { drawId } });
  await tx.competitionResult.deleteMany({ where: { categoryId } });

  const shuffled = shuffleArray(entries);
  const count = shuffled.length;

  if (count >= 4) {
    // 8 teams: Group A = 4, Group B = 4.
    // General N >= 4: Group A = ceil(N/2), Group B = floor(N/2).
    const groupASize = Math.ceil(count / 2);
    const groupATeams = shuffled.slice(0, groupASize);
    const groupBTeams = shuffled.slice(groupASize);

    // 1. Create DrawSlots
    let slotNo = 1;
    for (const team of groupATeams) {
      await tx.drawSlot.create({
        data: {
          drawId,
          slotNumber: slotNo++,
          entryId: team.id,
          isBye: false,
        },
      });
    }
    for (const team of groupBTeams) {
      await tx.drawSlot.create({
        data: {
          drawId,
          slotNumber: slotNo++,
          entryId: team.id,
          isBye: false,
        },
      });
    }

    // 2. Create Rounds
    const round1 = await tx.drawRound.create({
      data: { drawId, roundNo: 1, name: "Group Stage - Group A" },
    });
    const round2 = await tx.drawRound.create({
      data: { drawId, roundNo: 2, name: "Group Stage - Group B" },
    });
    const round3 = await tx.drawRound.create({
      data: { drawId, roundNo: 3, name: "Semi Final" },
    });
    const round4 = await tx.drawRound.create({
      data: { drawId, roundNo: 4, name: "Final & 3rd Place" },
    });

    // 3. Group A round-robin matches
    const pairsA = generateRoundRobinPairs(groupATeams);
    for (let i = 0; i < pairsA.length; i++) {
      await tx.match.create({
        data: {
          sportId,
          categoryId,
          roundId: round1.id,
          matchNumber: `Group A - M${i + 1}`,
          entryAId: pairsA[i][0].id,
          entryBId: pairsA[i][1].id,
          status: "UPCOMING",
          isBye: false,
        },
      });
    }

    // 4. Group B round-robin matches
    const pairsB = generateRoundRobinPairs(groupBTeams);
    for (let i = 0; i < pairsB.length; i++) {
      await tx.match.create({
        data: {
          sportId,
          categoryId,
          roundId: round2.id,
          matchNumber: `Group B - M${i + 1}`,
          entryAId: pairsB[i][0].id,
          entryBId: pairsB[i][1].id,
          status: "UPCOMING",
          isBye: false,
        },
      });
    }

    // 5. Final and Bronze matches in Round 4
    const finalMatch = await tx.match.create({
      data: {
        sportId,
        categoryId,
        roundId: round4.id,
        matchNumber: "Final",
        status: "UPCOMING",
        isBye: false,
      },
    });

    await tx.match.create({
      data: {
        sportId,
        categoryId,
        roundId: round4.id,
        matchNumber: "Bronze Match",
        status: "UPCOMING",
        isBye: false,
      },
    });

    // 6. Semifinal matches in Round 3 (linked to Final via nextMatchId)
    await tx.match.create({
      data: {
        sportId,
        categoryId,
        roundId: round3.id,
        matchNumber: "SF 1 (Group A 1st vs Group B 2nd)",
        nextMatchId: finalMatch.id,
        status: "UPCOMING",
        isBye: false,
      },
    });

    await tx.match.create({
      data: {
        sportId,
        categoryId,
        roundId: round3.id,
        matchNumber: "SF 2 (Group B 1st vs Group A 2nd)",
        nextMatchId: finalMatch.id,
        status: "UPCOMING",
        isBye: false,
      },
    });
  } else if (count === 3) {
    // 3 teams: 1 group round robin, Top 2 play Final, Rank 3 gets Bronze
    let slotNo = 1;
    for (const team of shuffled) {
      await tx.drawSlot.create({
        data: { drawId, slotNumber: slotNo++, entryId: team.id, isBye: false },
      });
    }

    const round1 = await tx.drawRound.create({
      data: { drawId, roundNo: 1, name: "Group Stage" },
    });
    const round2 = await tx.drawRound.create({
      data: { drawId, roundNo: 2, name: "Final" },
    });

    const pairs = generateRoundRobinPairs(shuffled);
    for (let i = 0; i < pairs.length; i++) {
      await tx.match.create({
        data: {
          sportId,
          categoryId,
          roundId: round1.id,
          matchNumber: `Group - M${i + 1}`,
          entryAId: pairs[i][0].id,
          entryBId: pairs[i][1].id,
          status: "UPCOMING",
          isBye: false,
        },
      });
    }

    await tx.match.create({
      data: {
        sportId,
        categoryId,
        roundId: round2.id,
        matchNumber: "Final",
        status: "UPCOMING",
        isBye: false,
      },
    });
  } else if (count === 2) {
    // 2 teams: Direct Final
    let slotNo = 1;
    for (const team of shuffled) {
      await tx.drawSlot.create({
        data: { drawId, slotNumber: slotNo++, entryId: team.id, isBye: false },
      });
    }

    const round1 = await tx.drawRound.create({
      data: { drawId, roundNo: 1, name: "Final" },
    });

    await tx.match.create({
      data: {
        sportId,
        categoryId,
        roundId: round1.id,
        matchNumber: "Final",
        entryAId: shuffled[0].id,
        entryBId: shuffled[1].id,
        status: "UPCOMING",
        isBye: false,
      },
    });
  }

  return await tx.draw.update({
    where: { id: drawId },
    data: {
      status: "GENERATED",
      generatedAt: new Date(),
    },
    include: drawInclude,
  });
}

/**
 * Generate Non-Team Tournament Draw:
 * - Knockout bracket with randomized lots
 * - Supports any entry count (5, 8, 13, 16, etc.) with byes distributed
 * - Progresses to the Final Four medal stage:
 *   Semifinal 1: Qualifier 1 vs Qualifier 4
 *   Semifinal 2: Qualifier 2 vs Qualifier 3
 *   Final: SF1 Winner vs SF2 Winner
 *   Bronze Match: SF1 Loser vs SF2 Loser
 */
async function generateNonTeamTournamentDraw(tx, draw, entries, drawInclude) {
  const drawId = draw.id;
  const categoryId = draw.categoryId;
  const sportId = draw.category.sportId;

  // Clean old match scores, matches, rounds, slots, and results for this category
  await tx.matchScore.deleteMany({ where: { match: { categoryId } } });
  await tx.match.deleteMany({ where: { categoryId } });
  await tx.drawRound.deleteMany({ where: { drawId } });
  await tx.drawSlot.deleteMany({ where: { drawId } });
  await tx.competitionResult.deleteMany({ where: { categoryId } });

  const count = entries.length;

  if (count <= 1) {
    throw new Error("At least 2 entries are required to generate a draw");
  }

  const shuffled = shuffleArray(entries);

  if (count === 2) {
    const shuffled = shuffleArray(entries);
    for (let i = 0; i < 2; i++) {
      await tx.drawSlot.create({
        data: { drawId, slotNumber: i + 1, entryId: shuffled[i].id, isBye: false },
      });
    }
    const finalRound = await tx.drawRound.create({
      data: { drawId, roundNo: 1, name: "Final" },
    });
    await tx.match.create({
      data: {
        sportId,
        categoryId,
        roundId: finalRound.id,
        matchNumber: "Final",
        entryAId: shuffled[0].id,
        entryBId: shuffled[1].id,
        status: "UPCOMING",
        isBye: false,
      },
    });
  } else if (count === 3) {
    // 3 entries: Prelim between Entry 2 & Entry 3. Winner plays Entry 1 in Final. Loser gets Bronze.
    const shuffled = shuffleArray(entries);
    for (let i = 0; i < 3; i++) {
      await tx.drawSlot.create({
        data: { drawId, slotNumber: i + 1, entryId: shuffled[i].id, isBye: false },
      });
    }
    const semiRound = await tx.drawRound.create({
      data: { drawId, roundNo: 1, name: "Semi Final" },
    });
    const finalRound = await tx.drawRound.create({
      data: { drawId, roundNo: 2, name: "Final" },
    });

    const finalMatch = await tx.match.create({
      data: {
        sportId,
        categoryId,
        roundId: finalRound.id,
        matchNumber: "Final",
        entryAId: shuffled[0].id, // Has BYE to final
        entryBId: null,
        status: "UPCOMING",
        isBye: false,
      },
    });

    await tx.match.create({
      data: {
        sportId,
        categoryId,
        roundId: semiRound.id,
        matchNumber: "SF-M1",
        entryAId: shuffled[1].id,
        entryBId: shuffled[2].id,
        nextMatchId: finalMatch.id,
        status: "UPCOMING",
        isBye: false,
      },
    });
  } else if (count === 4) {
    // Exactly 4 entries: 0 byes! Semifinals directly
    let list = [...shuffled];
    if (
      list[0].departmentId === list[3].departmentId &&
      list[0].departmentId !== list[2].departmentId
    ) {
      const temp = list[3];
      list[3] = list[2];
      list[2] = temp;
    }

    for (let i = 0; i < 4; i++) {
      await tx.drawSlot.create({
        data: { drawId, slotNumber: i + 1, entryId: list[i].id, isBye: false },
      });
    }

    const semiRound = await tx.drawRound.create({
      data: { drawId, roundNo: 1, name: "Semi Final" },
    });
    const medalRound = await tx.drawRound.create({
      data: { drawId, roundNo: 2, name: "Final & 3rd Place" },
    });

    const finalMatch = await tx.match.create({
      data: {
        sportId,
        categoryId,
        roundId: medalRound.id,
        matchNumber: "Final",
        status: "UPCOMING",
        isBye: false,
      },
    });

    const bronzeMatch = await tx.match.create({
      data: {
        sportId,
        categoryId,
        roundId: medalRound.id,
        matchNumber: "Bronze Match",
        status: "UPCOMING",
        isBye: false,
      },
    });

    await tx.match.create({
      data: {
        sportId,
        categoryId,
        roundId: semiRound.id,
        matchNumber: "SF 1 (Qualifier 1 vs Qualifier 4)",
        entryAId: list[0].id,
        entryBId: list[3].id,
        nextMatchId: finalMatch.id,
        status: "UPCOMING",
        isBye: false,
      },
    });

    await tx.match.create({
      data: {
        sportId,
        categoryId,
        roundId: semiRound.id,
        matchNumber: "SF 2 (Qualifier 2 vs Qualifier 3)",
        entryAId: list[1].id,
        entryBId: list[2].id,
        nextMatchId: finalMatch.id,
        status: "UPCOMING",
        isBye: false,
      },
    });
  } else if (count >= 5 && count <= 8) {
    // 5 to 8 entries:
    // Formula: byes = 8 - count
    // Preliminary matches: M = count - 4
    // 2M competitors play in Round 1
    // byes competitors receive byes directly into Semifinals!
    const byes = 8 - count;
    const matchCount = count - 4;
    const byeEntries = shuffled.slice(0, byes);
    const playingEntries = shuffled.slice(byes);

    // 1. Create draw slots: byes first with isBye = true
    let slotNo = 1;
    for (const entry of byeEntries) {
      await tx.drawSlot.create({
        data: { drawId, slotNumber: slotNo++, entryId: entry.id, isBye: true },
      });
    }
    for (const entry of playingEntries) {
      await tx.drawSlot.create({
        data: { drawId, slotNumber: slotNo++, entryId: entry.id, isBye: false },
      });
    }

    // 2. Department-aware pairing for playing entries
    const pairs = createDepartmentAwarePairs(playingEntries);

    // 3. Rounds: Round 1 (preliminary), Semi Final, Final & 3rd Place
    const prelimRound = await tx.drawRound.create({
      data: { drawId, roundNo: 1, name: "Round 1" },
    });
    const semiRound = await tx.drawRound.create({
      data: { drawId, roundNo: 2, name: "Semi Final" },
    });
    const medalRound = await tx.drawRound.create({
      data: { drawId, roundNo: 3, name: "Final & 3rd Place" },
    });

    const finalMatch = await tx.match.create({
      data: {
        sportId,
        categoryId,
        roundId: medalRound.id,
        matchNumber: "Final",
        status: "UPCOMING",
        isBye: false,
      },
    });

    const bronzeMatch = await tx.match.create({
      data: {
        sportId,
        categoryId,
        roundId: medalRound.id,
        matchNumber: "Bronze Match",
        status: "UPCOMING",
        isBye: false,
      },
    });

    await tx.match.create({
      data: {
        sportId,
        categoryId,
        roundId: semiRound.id,
        matchNumber: "SF 1 (Qualifier 1 vs Qualifier 4)",
        nextMatchId: finalMatch.id,
        status: "UPCOMING",
        isBye: false,
      },
    });

    await tx.match.create({
      data: {
        sportId,
        categoryId,
        roundId: semiRound.id,
        matchNumber: "SF 2 (Qualifier 2 vs Qualifier 3)",
        nextMatchId: finalMatch.id,
        status: "UPCOMING",
        isBye: false,
      },
    });

    // 4. Create ONLY the real matches in Round 1 (NO FAKE MATCHES)
    for (let i = 0; i < pairs.length; i++) {
      const [entryA, entryB] = pairs[i];
      await tx.match.create({
        data: {
          sportId,
          categoryId,
          roundId: prelimRound.id,
          matchNumber: `R1-M${i + 1}`,
          entryAId: entryA?.id || null,
          entryBId: entryB?.id || null,
          isBye: false,
          status: "UPCOMING",
        },
      });
    }
  } else if (count >= 9 && count <= 16) {
    // 9 to 16 entries:
    // Formula: byes = 16 - count
    // Round 1 matches: M = count - 8
    const byes = 16 - count;
    const matchCount = count - 8;
    const byeEntries = shuffled.slice(0, byes);
    const playingEntries = shuffled.slice(byes);

    let slotNo = 1;
    for (const entry of byeEntries) {
      await tx.drawSlot.create({
        data: { drawId, slotNumber: slotNo++, entryId: entry.id, isBye: true },
      });
    }
    for (const entry of playingEntries) {
      await tx.drawSlot.create({
        data: { drawId, slotNumber: slotNo++, entryId: entry.id, isBye: false },
      });
    }

    const pairs = createDepartmentAwarePairs(playingEntries);

    const round1 = await tx.drawRound.create({
      data: { drawId, roundNo: 1, name: "Round of 16" },
    });
    const qfRound = await tx.drawRound.create({
      data: { drawId, roundNo: 2, name: "Quarter Final" },
    });
    const semiRound = await tx.drawRound.create({
      data: { drawId, roundNo: 3, name: "Semi Final" },
    });
    const medalRound = await tx.drawRound.create({
      data: { drawId, roundNo: 4, name: "Final & 3rd Place" },
    });

    const finalMatch = await tx.match.create({
      data: {
        sportId,
        categoryId,
        roundId: medalRound.id,
        matchNumber: "Final",
        status: "UPCOMING",
        isBye: false,
      },
    });

    const bronzeMatch = await tx.match.create({
      data: {
        sportId,
        categoryId,
        roundId: medalRound.id,
        matchNumber: "Bronze Match",
        status: "UPCOMING",
        isBye: false,
      },
    });

    await tx.match.create({
      data: {
        sportId,
        categoryId,
        roundId: semiRound.id,
        matchNumber: "SF 1 (Qualifier 1 vs Qualifier 4)",
        nextMatchId: finalMatch.id,
        status: "UPCOMING",
        isBye: false,
      },
    });

    await tx.match.create({
      data: {
        sportId,
        categoryId,
        roundId: semiRound.id,
        matchNumber: "SF 2 (Qualifier 2 vs Qualifier 3)",
        nextMatchId: finalMatch.id,
        status: "UPCOMING",
        isBye: false,
      },
    });

    // 4 Quarterfinal placeholder matches
    for (let i = 0; i < 4; i++) {
      await tx.match.create({
        data: {
          sportId,
          categoryId,
          roundId: qfRound.id,
          matchNumber: `QF ${i + 1}`,
          status: "UPCOMING",
          isBye: false,
        },
      });
    }

    // Real matches in Round 1 (NO FAKE MATCHES)
    for (let i = 0; i < pairs.length; i++) {
      const [entryA, entryB] = pairs[i];
      await tx.match.create({
        data: {
          sportId,
          categoryId,
          roundId: round1.id,
          matchNumber: `R1-M${i + 1}`,
          entryAId: entryA?.id || null,
          entryBId: entryB?.id || null,
          isBye: false,
          status: "UPCOMING",
        },
      });
    }
  } else {
    // For counts > 16:
    const bracketSize = nextPowerOfTwo(count);
    const byes = bracketSize - count;
    const byeEntries = shuffled.slice(0, byes);
    const playingEntries = shuffled.slice(byes);

    let slotNo = 1;
    for (const entry of byeEntries) {
      await tx.drawSlot.create({
        data: { drawId, slotNumber: slotNo++, entryId: entry.id, isBye: true },
      });
    }
    for (const entry of playingEntries) {
      await tx.drawSlot.create({
        data: { drawId, slotNumber: slotNo++, entryId: entry.id, isBye: false },
      });
    }

    const pairs = createDepartmentAwarePairs(playingEntries);
    const totalRounds = Math.log2(bracketSize);
    const rounds = [];
    for (let rIdx = 0; rIdx < totalRounds; rIdx++) {
      let rName;
      if (rIdx === totalRounds - 1) rName = "Final & 3rd Place";
      else if (rIdx === totalRounds - 2) rName = "Semi Final";
      else if (rIdx === totalRounds - 3) rName = "Quarter Final";
      else rName = `Round ${rIdx + 1}`;

      const round = await tx.drawRound.create({
        data: { drawId, roundNo: rIdx + 1, name: rName },
      });
      rounds.push(round);
    }

    for (let i = 0; i < pairs.length; i++) {
      const [entryA, entryB] = pairs[i];
      await tx.match.create({
        data: {
          sportId,
          categoryId,
          roundId: rounds[0].id,
          matchNumber: `R1-M${i + 1}`,
          entryAId: entryA?.id || null,
          entryBId: entryB?.id || null,
          isBye: false,
          status: "UPCOMING",
        },
      });
    }

    const medalRound = rounds[totalRounds - 1];
    const finalMatch = await tx.match.create({
      data: {
        sportId,
        categoryId,
        roundId: medalRound.id,
        matchNumber: "Final",
        status: "UPCOMING",
        isBye: false,
      },
    });

    const bronzeMatch = await tx.match.create({
      data: {
        sportId,
        categoryId,
        roundId: medalRound.id,
        matchNumber: "Bronze Match",
        status: "UPCOMING",
        isBye: false,
      },
    });

    const semiRound = rounds[totalRounds - 2];
    await tx.match.create({
      data: {
        sportId,
        categoryId,
        roundId: semiRound.id,
        matchNumber: "SF 1 (Qualifier 1 vs Qualifier 4)",
        nextMatchId: finalMatch.id,
        status: "UPCOMING",
        isBye: false,
      },
    });
    await tx.match.create({
      data: {
        sportId,
        categoryId,
        roundId: semiRound.id,
        matchNumber: "SF 2 (Qualifier 2 vs Qualifier 3)",
        nextMatchId: finalMatch.id,
        status: "UPCOMING",
        isBye: false,
      },
    });
  }

  return await tx.draw.update({
    where: { id: drawId },
    data: {
      status: "GENERATED",
      generatedAt: new Date(),
    },
    include: drawInclude,
  });
}

/**
 * Recalculate standings, advance qualified teams, and declare podium winners.
 * Called automatically after any match score/completion is saved.
 */
async function syncTournamentProgression(tx, categoryId, completedMatchId) {
  const draw = await tx.draw.findFirst({
    where: { categoryId },
    orderBy: { id: "desc" },
    include: {
      category: { include: { sport: true } },
      slots: {
        include: { entry: { include: { department: true } } },
      },
      rounds: {
        orderBy: { roundNo: "asc" },
        include: {
          matches: {
            orderBy: { id: "asc" },
            include: { score: true },
          },
        },
      },
    },
  });

  if (!draw || !draw.rounds || draw.rounds.length === 0) return null;

  const isTeam = isTeamCategory(draw.category);
  const resultYear = "2026-27";

  const pointScheme = await tx.pointScheme.findFirst({
    where: { categoryId, year: resultYear },
    orderBy: { id: "desc" },
  });
  const catName = draw.category?.name || "";
  const isDoublesOrMixed = catName.toLowerCase().includes("doubles") || catName.toLowerCase().includes("mixed");
  const isRelay = catName.toLowerCase().includes("relay");
  const defaultGold = isTeam ? 25 : (isRelay ? 15 : (isDoublesOrMixed ? 10 : 5));
  const defaultSilver = isTeam ? 15 : (isRelay ? 10 : (isDoublesOrMixed ? 7 : 3));
  const defaultBronze = isTeam ? (pointScheme?.bronzePoints ?? 0) : (isRelay ? 5 : (isDoublesOrMixed ? 4 : 1));

  const goldPoints = Number(pointScheme?.goldPoints ?? defaultGold);
  const silverPoints = Number(pointScheme?.silverPoints ?? defaultSilver);
  const bronzePoints = Number(pointScheme?.bronzePoints ?? defaultBronze);

  const allMatches = draw.rounds.flatMap((r) => r.matches || []);

  const finalMatch = allMatches.find(
    (m) =>
      m.matchNumber === "Final" ||
      (m.matchNumber?.toLowerCase().includes("final") && !m.matchNumber?.toLowerCase().includes("bronze") && !m.matchNumber?.toLowerCase().includes("semi"))
  );

  const bronzeMatch = allMatches.find(
    (m) =>
      m.matchNumber === "Bronze Match" ||
      m.matchNumber?.toLowerCase().includes("bronze") ||
      m.matchNumber?.toLowerCase().includes("third")
  );

  const semiMatches = allMatches.filter(
    (m) =>
      (m.matchNumber?.startsWith("SF") ||
       m.matchNumber?.toLowerCase().includes("semi") ||
       m.roundId === draw.rounds.find((r) => r.name.toLowerCase().includes("semi"))?.id) &&
      m.id !== finalMatch?.id &&
      m.id !== bronzeMatch?.id
  );

  // 1. Check Final Match completion -> Award Gold and Silver
  if (finalMatch && finalMatch.status === "COMPLETED" && finalMatch.winnerEntryId) {
    const winnerId = finalMatch.winnerEntryId;
    const loserId =
      winnerId === finalMatch.entryAId ? finalMatch.entryBId : finalMatch.entryAId;

    if (winnerId) {
      await tx.competitionResult.deleteMany({
        where: { categoryId, year: resultYear, OR: [{ entryId: winnerId }, { position: 1 }] },
      });
      await tx.competitionResult.create({
        data: {
          categoryId,
          entryId: winnerId,
          position: 1,
          medal: "GOLD",
          pointsAwarded: goldPoints,
          year: resultYear,
        },
      });
    }

    if (loserId) {
      await tx.competitionResult.deleteMany({
        where: { categoryId, year: resultYear, OR: [{ entryId: loserId }, { position: 2 }] },
      });
      await tx.competitionResult.create({
        data: {
          categoryId,
          entryId: loserId,
          position: 2,
          medal: "SILVER",
          pointsAwarded: silverPoints,
          year: resultYear,
        },
      });
    }
  } else if (finalMatch && finalMatch.status !== "COMPLETED") {
    // Final match is pending / not completed - do not award Gold or Silver
    await tx.competitionResult.deleteMany({
      where: { categoryId, year: resultYear, position: { in: [1, 2] } },
    });
  }

  // 2. Check Bronze Match completion -> Award Bronze and Fourth Place
  if (bronzeMatch && bronzeMatch.status === "COMPLETED" && bronzeMatch.winnerEntryId) {
    const winnerId = bronzeMatch.winnerEntryId;
    const loserId =
      winnerId === bronzeMatch.entryAId ? bronzeMatch.entryBId : bronzeMatch.entryAId;

    if (winnerId) {
      await tx.competitionResult.deleteMany({
        where: { categoryId, year: resultYear, OR: [{ entryId: winnerId }, { position: 3 }] },
      });
      await tx.competitionResult.create({
        data: {
          categoryId,
          entryId: winnerId,
          position: 3,
          medal: "BRONZE",
          pointsAwarded: bronzePoints,
          year: resultYear,
        },
      });
    }

    if (loserId) {
      await tx.competitionResult.deleteMany({
        where: { categoryId, year: resultYear, OR: [{ entryId: loserId }, { position: 4 }] },
      });
      await tx.competitionResult.create({
        data: {
          categoryId,
          entryId: loserId,
          position: 4,
          medal: null,
          pointsAwarded: 0,
          year: resultYear,
        },
      });
    }
  } else if (bronzeMatch && bronzeMatch.status !== "COMPLETED") {
    // Bronze match is pending / not completed - do not award Bronze or Fourth place
    await tx.competitionResult.deleteMany({
      where: { categoryId, year: resultYear, position: { in: [3, 4] } },
    });
  }

  // 3. Check Semifinal completion -> Advance to Final and Bronze Match
  if (semiMatches.length === 2 && semiMatches.every((m) => m.status === "COMPLETED" && m.winnerEntryId)) {
    const sf1 = semiMatches[0];
    const sf2 = semiMatches[1];

    const sf1Winner = sf1.winnerEntryId;
    const sf1Loser = sf1Winner === sf1.entryAId ? sf1.entryBId : sf1.entryAId;

    const sf2Winner = sf2.winnerEntryId;
    const sf2Loser = sf2Winner === sf2.entryAId ? sf2.entryBId : sf2.entryAId;

    if (finalMatch && (!finalMatch.entryAId || !finalMatch.entryBId || finalMatch.status !== "COMPLETED")) {
      await tx.match.update({
        where: { id: finalMatch.id },
        data: {
          entryAId: sf1Winner,
          entryBId: sf2Winner,
          status: finalMatch.status === "COMPLETED" ? "COMPLETED" : "UPCOMING",
        },
      });
    }

    if (bronzeMatch && (!bronzeMatch.entryAId || !bronzeMatch.entryBId || bronzeMatch.status !== "COMPLETED")) {
      await tx.match.update({
        where: { id: bronzeMatch.id },
        data: {
          entryAId: sf1Loser,
          entryBId: sf2Loser,
          status: bronzeMatch.status === "COMPLETED" ? "COMPLETED" : "UPCOMING",
        },
      });
    }
  }

  // 4. Team Games: Check Group Stage completion -> Advance Top-2 to Semifinals
  if (isTeam) {
    const groupMatches = allMatches.filter(
      (m) =>
        m.matchNumber?.startsWith("Group") ||
        m.roundId === draw.rounds.find((r) => r.name.toLowerCase().includes("group a"))?.id ||
        m.roundId === draw.rounds.find((r) => r.name.toLowerCase().includes("group b"))?.id ||
        m.roundId === draw.rounds.find((r) => r.name.toLowerCase() === "group stage")?.id
    );

    const allGroupMatchesCompleted =
      groupMatches.length > 0 && groupMatches.every((m) => m.status === "COMPLETED");

    if (allGroupMatchesCompleted && semiMatches.length === 2) {
      const allEntries = await tx.competitionEntry.findMany({
        where: { categoryId },
        include: { department: true },
      });

      const matchesA = groupMatches.filter(
        (m) => m.matchNumber?.startsWith("Group A") || m.roundId === draw.rounds[0]?.id
      );
      const matchesB = groupMatches.filter(
        (m) => m.matchNumber?.startsWith("Group B") || m.roundId === draw.rounds[1]?.id
      );

      const entryIdsA = new Set(matchesA.flatMap((m) => [m.entryAId, m.entryBId]).filter(Boolean));
      const entryIdsB = new Set(matchesB.flatMap((m) => [m.entryAId, m.entryBId]).filter(Boolean));

      const teamsA = allEntries.filter((e) => entryIdsA.has(e.id));
      const teamsB = allEntries.filter((e) => entryIdsB.has(e.id));

      const standingsA = calculateGroupStandings(teamsA, matchesA);
      const standingsB = calculateGroupStandings(teamsB, matchesB);

      const a1 = standingsA[0]?.entry;
      const a2 = standingsA[1]?.entry;
      const b1 = standingsB[0]?.entry;
      const b2 = standingsB[1]?.entry;

      const sf1 = semiMatches.find((m) => m.matchNumber?.includes("SF 1")) || semiMatches[0];
      const sf2 = semiMatches.find((m) => m.matchNumber?.includes("SF 2")) || semiMatches[1];

      if (sf1 && a1 && b2 && sf1.status !== "COMPLETED") {
        await tx.match.update({
          where: { id: sf1.id },
          data: { entryAId: a1.id, entryBId: b2.id, status: "UPCOMING" },
        });
      }

      if (sf2 && b1 && a2 && sf2.status !== "COMPLETED") {
        await tx.match.update({
          where: { id: sf2.id },
          data: { entryAId: b1.id, entryBId: a2.id, status: "UPCOMING" },
        });
      }
    }
  } else {
    // Non-Team Tournament Progression
    const count = draw.slots?.length || 0;

    if (count === 3) {
      const sf1 = semiMatches[0];
      if (sf1 && sf1.status === "COMPLETED" && sf1.winnerEntryId) {
        const winnerId = sf1.winnerEntryId;
        const loserId = winnerId === sf1.entryAId ? sf1.entryBId : sf1.entryAId;

        if (finalMatch && finalMatch.status !== "COMPLETED") {
          await tx.match.update({
            where: { id: finalMatch.id },
            data: { entryBId: winnerId, status: "UPCOMING" },
          });
        }
        if (loserId) {
          await tx.competitionResult.deleteMany({
            where: { categoryId, year: resultYear, OR: [{ entryId: loserId }, { position: 3 }] },
          });
          await tx.competitionResult.create({
            data: {
              categoryId,
              entryId: loserId,
              position: 3,
              medal: "BRONZE",
              pointsAwarded: bronzePoints,
              year: resultYear,
            },
          });
        }
      }
    } else if (count >= 5 && count <= 8) {
      // 5 to 8 entries:
      // Preliminary Round is Round 1.
      // Top 4 qualifiers = bye entries + Round 1 match winners!
      const round1 = draw.rounds.find((r) => r.roundNo === 1);
      const round1Matches = round1?.matches || [];
      const round1Done =
        round1Matches.length > 0 &&
        round1Matches.every((m) => m.status === "COMPLETED" && m.winnerEntryId);

      if (round1Done && semiMatches.length === 2) {
        const sf1 = semiMatches[0];
        const sf2 = semiMatches[1];

        if (sf1.status !== "COMPLETED" && sf2.status !== "COMPLETED") {
          const byeSlots = (draw.slots || []).filter((s) => s.isBye && s.entryId);
          const byeEntryIds = byeSlots.map((s) => s.entryId);
          const matchWinnerIds = round1Matches.map((m) => m.winnerEntryId).filter(Boolean);

          const allEntries = await tx.competitionEntry.findMany({
            where: { id: { in: [...byeEntryIds, ...matchWinnerIds] } },
            include: { department: true },
          });

          const byeEntries = byeEntryIds.map((id) => allEntries.find((e) => e.id === id)).filter(Boolean);
          const matchWinners = matchWinnerIds.map((id) => allEntries.find((e) => e.id === id)).filter(Boolean);

          let q1, q2, q3, q4;
          if (count === 6) {
            // 2 byes, 2 match winners:
            // Bye 1 vs Win 1, Bye 2 vs Win 2
            q1 = byeEntries[0];
            q4 = matchWinners[0];
            q2 = byeEntries[1];
            q3 = matchWinners[1];
          } else if (count === 5) {
            // 3 byes, 1 match winner:
            q1 = byeEntries[0];
            q4 = matchWinners[0];
            q2 = byeEntries[1];
            q3 = byeEntries[2];
          } else if (count === 7) {
            // 1 bye, 3 match winners:
            q1 = byeEntries[0];
            q4 = matchWinners[0];
            q2 = matchWinners[1];
            q3 = matchWinners[2];
          } else {
            // 8 entries: 0 byes, 4 match winners:
            q1 = matchWinners[0];
            q4 = matchWinners[3];
            q2 = matchWinners[1];
            q3 = matchWinners[2];
          }

          // Department avoidance in Semifinals if feasible
          if (
            q1 &&
            q4 &&
            q3 &&
            q1.departmentId === q4.departmentId &&
            q1.departmentId !== q3.departmentId
          ) {
            const temp = q4;
            q4 = q3;
            q3 = temp;
          }

          if (q1 && q4) {
            await tx.match.update({
              where: { id: sf1.id },
              data: { entryAId: q1.id, entryBId: q4.id, status: "UPCOMING" },
            });
          }
          if (q2 && q3) {
            await tx.match.update({
              where: { id: sf2.id },
              data: { entryAId: q2.id, entryBId: q3.id, status: "UPCOMING" },
            });
          }
        }
      }
    } else if (count >= 9 && count <= 16) {
      // 9 to 16 entries:
      // Round 1 (Round of 16) -> Quarter Finals -> Semifinals -> Finals
      const round1 = draw.rounds.find((r) => r.roundNo === 1);
      const qfRound = draw.rounds.find((r) => r.roundNo === 2);
      const round1Matches = round1?.matches || [];
      const qfMatches = qfRound?.matches || [];

      const round1Done =
        round1Matches.length > 0 &&
        round1Matches.every((m) => m.status === "COMPLETED" && m.winnerEntryId);

      // Populate Quarterfinals if Round 1 is done and QF matches are empty
      if (round1Done && qfMatches.length === 4 && qfMatches.some((m) => !m.entryAId || !m.entryBId)) {
        const byeSlots = (draw.slots || []).filter((s) => s.isBye && s.entryId);
        const byeEntryIds = byeSlots.map((s) => s.entryId);
        const matchWinnerIds = round1Matches.map((m) => m.winnerEntryId).filter(Boolean);

        const allAdvancingIds = [...byeEntryIds, ...matchWinnerIds];
        const allEntries = await tx.competitionEntry.findMany({
          where: { id: { in: allAdvancingIds } },
          include: { department: true },
        });

        const pairs = createDepartmentAwarePairs(allEntries);
        for (let i = 0; i < 4; i++) {
          const match = qfMatches[i];
          const pair = pairs[i];
          if (match && pair && match.status !== "COMPLETED") {
            await tx.match.update({
              where: { id: match.id },
              data: {
                entryAId: pair[0]?.id || null,
                entryBId: pair[1]?.id || null,
                status: "UPCOMING",
              },
            });
          }
        }
      }

      // Check if Quarterfinals are completed -> Advance 4 QF winners to Semifinals
      const qfDone =
        qfMatches.length === 4 &&
        qfMatches.every((m) => m.status === "COMPLETED" && m.winnerEntryId);

      if (qfDone && semiMatches.length === 2) {
        const sf1 = semiMatches[0];
        const sf2 = semiMatches[1];

        if (sf1.status !== "COMPLETED" && sf2.status !== "COMPLETED") {
          const qfWinners = qfMatches.map((m) => m.winnerEntryId).filter(Boolean);
          const allEntries = await tx.competitionEntry.findMany({
            where: { id: { in: qfWinners } },
            include: { department: true },
          });

          const qEntries = qfWinners.map((id) => allEntries.find((e) => e.id === id)).filter(Boolean);
          let q1 = qEntries[0];
          let q2 = qEntries[1];
          let q3 = qEntries[2];
          let q4 = qEntries[3];

          // Department avoidance
          if (
            q1 &&
            q4 &&
            q3 &&
            q1.departmentId === q4.departmentId &&
            q1.departmentId !== q3.departmentId
          ) {
            const temp = q4;
            q4 = q3;
            q3 = temp;
          }

          if (q1 && q4) {
            await tx.match.update({
              where: { id: sf1.id },
              data: { entryAId: q1.id, entryBId: q4.id, status: "UPCOMING" },
            });
          }
          if (q2 && q3) {
            await tx.match.update({
              where: { id: sf2.id },
              data: { entryAId: q2.id, entryBId: q3.id, status: "UPCOMING" },
            });
          }
        }
      }
    }
  }

  // 5. Update draw status to COMPLETED if Final and Bronze match are done
  const isAllMatchesDone =
    allMatches.length > 0 &&
    allMatches.every(
      (m) =>
        m.status === "COMPLETED" ||
        (m.isBye && m.status === "COMPLETED") ||
        m.status === "CANCELLED"
    );

  if (isAllMatchesDone) {
    await tx.draw.update({
      where: { id: draw.id },
      data: { status: "COMPLETED" },
    });
  }

  return true;
}

/**
 * Enriches a raw Draw object with Group Standings, Qualified Teams, and Podium Medalists.
 */
async function buildEnrichedDrawResponse(draw, prismaClient) {
  if (!draw) return null;

  const isTeam = isTeamCategory(draw.category);
  const resultYear = "2026-27";

  let groupAStandings = [];
  let groupBStandings = [];
  let qualifiedTeams = { groupA: [], groupB: [] };

  if (isTeam && draw.rounds) {
    const allMatches = draw.rounds.flatMap((r) => r.matches || []);
    const allSlots = draw.slots || [];
    const allEntries = allSlots.map((s) => s.entry).filter(Boolean);

    const matchesA = allMatches.filter(
      (m) =>
        m.matchNumber?.startsWith("Group A") ||
        m.roundId === draw.rounds.find((r) => r.name.toLowerCase().includes("group a"))?.id
    );
    const matchesB = allMatches.filter(
      (m) =>
        m.matchNumber?.startsWith("Group B") ||
        m.roundId === draw.rounds.find((r) => r.name.toLowerCase().includes("group b"))?.id
    );

    const entryIdsA = new Set(matchesA.flatMap((m) => [m.entryAId, m.entryBId]).filter(Boolean));
    const entryIdsB = new Set(matchesB.flatMap((m) => [m.entryAId, m.entryBId]).filter(Boolean));

    const teamsA = allEntries.filter((e) => entryIdsA.has(e.id));
    const teamsB = allEntries.filter((e) => entryIdsB.has(e.id));

    groupAStandings = calculateGroupStandings(teamsA, matchesA);
    groupBStandings = calculateGroupStandings(teamsB, matchesB);

    qualifiedTeams = {
      groupA: groupAStandings.filter((s) => s.qualified).map((s) => s.entry),
      groupB: groupBStandings.filter((s) => s.qualified).map((s) => s.entry),
    };
  }

  // Extract Byes for non-team draws
  const byeSlots = (draw.slots || []).filter((s) => s.isBye && s.entry);
  const byeEntries = byeSlots.map((s) => s.entry);

  // Fetch official podium results
  const results = await prismaClient.competitionResult.findMany({
    where: { categoryId: draw.categoryId, year: resultYear },
    include: {
      entry: {
        include: {
          department: true,
          players: { include: { player: true } },
        },
      },
    },
    orderBy: { position: "asc" },
  });

  const medalists = {
    gold: results.find((r) => r.position === 1 || r.medal === "GOLD")?.entry || null,
    silver: results.find((r) => r.position === 2 || r.medal === "SILVER")?.entry || null,
    bronze: results.find((r) => r.position === 3 || r.medal === "BRONZE")?.entry || null,
    fourth: results.find((r) => r.position === 4)?.entry || null,
  };

  return {
    ...draw,
    isTeam,
    byesCount: byeEntries.length,
    byeEntries,
    groupStandings: {
      groupA: groupAStandings,
      groupB: groupBStandings,
    },
    qualifiedTeams,
    medalists,
  };
}

module.exports = {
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
};
