import http from 'http';
import dotenv from 'dotenv';
dotenv.config();

const API_BASE = 'http://localhost:5000/api';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'FamtArena@Admin2026';

function request(url, options = {}, body = null) {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url);
    const reqOptions = {
      hostname: urlObj.hostname,
      port: urlObj.port,
      path: urlObj.pathname + urlObj.search,
      method: options.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      }
    };

    const req = http.request(reqOptions, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          resolve({ status: res.statusCode, data: parsed });
        } catch (e) {
          resolve({ status: res.statusCode, raw: data });
        }
      });
    });

    req.on('error', reject);
    if (body) {
      req.write(typeof body === 'string' ? body : JSON.stringify(body));
    }
    req.end();
  });
}

function assert(condition, message) {
  if (!condition) {
    console.error(`❌ FAILED: ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
  console.log(`✅ PASSED: ${message}`);
}

async function run() {
  console.log('================================================================');
  console.log('🏆 FAMT ARENA: COMPREHENSIVE TOURNAMENT LOGIC VERIFICATION SUITE');
  console.log('================================================================\n');

  // 1. Admin Authentication
  console.log('--- 1. Admin Authentication ---');
  const loginRes = await request(`${API_BASE}/admin/login`, { method: 'POST' }, { password: ADMIN_PASSWORD });
  assert(loginRes.status === 200 && loginRes.data.success, 'Admin authenticated successfully');
  const token = loginRes.data.token;
  const authHeaders = { Authorization: `Bearer ${token}` };

  // Fetch departments
  const deptsRes = await request(`${API_BASE}/departments`);
  assert(deptsRes.status === 200 && deptsRes.data.data.length >= 8, 'Fetched active departments');
  const depts = deptsRes.data.data;

  // Fetch sports to get correct category IDs
  const sportsRes = await request(`${API_BASE}/sports`);
  assert(sportsRes.status === 200 && sportsRes.data.data.length > 0, 'Fetched sports');
  const sports = sportsRes.data.data;

  // Dynamically locate test categories
  let nonTeamCatId = null;
  let teamCatId = null;
  let athleticsCatId = null;

  for (const s of sports) {
    for (const c of s.categories) {
      if (!nonTeamCatId && (s.name.toLowerCase().includes('table tennis') || s.name.toLowerCase().includes('badminton')) && c.name.toLowerCase().includes('singles')) {
        nonTeamCatId = c.id;
      }
      if (!teamCatId && (s.name.toLowerCase().includes('football') || s.name.toLowerCase().includes('cricket')) && c.name.toLowerCase().includes('team')) {
        teamCatId = c.id;
      }
      if (!athleticsCatId && s.name.toLowerCase().includes('athletics') && c.name.toLowerCase().includes('100m')) {
        athleticsCatId = c.id;
      }
    }
  }

  console.log(`Target Category IDs -> Non-Team: #${nonTeamCatId}, Team: #${teamCatId}, Athletics: #${athleticsCatId}`);
  assert(nonTeamCatId != null, 'Non-team category resolved');
  assert(teamCatId != null, 'Team category resolved');
  assert(athleticsCatId != null, 'Athletics category resolved');

  // =========================================================================
  // TEST SUITE 1: MATHEMATICAL BYES & NON-TEAM DRAW FORMULA
  // Formula: byes = nextPowerOfTwo(n) - n
  // Verify: N in [4, 5, 6, 7, 8, 9, 10, 13, 16]
  // =========================================================================
  console.log('\n--- 2. Formula Verification for Non-Team Draws: byes = nextPowerOfTwo(n) - n ---');

  const testCases = [
    { n: 4, expectedByes: 0, expectedR1Matches: 0, expectedRounds: 2, desc: '4 entries: 0 byes, starts medal stage (2 SF matches)' },
    { n: 5, expectedByes: 3, expectedR1Matches: 1, expectedRounds: 3, desc: '5 entries: 3 byes, 1 match; 4 advance to SF' },
    { n: 6, expectedByes: 2, expectedR1Matches: 2, expectedRounds: 3, desc: '6 entries: 2 byes, 2 matches; 4 advance to SF' },
    { n: 7, expectedByes: 1, expectedR1Matches: 3, expectedRounds: 3, desc: '7 entries: 1 bye, 3 matches; 4 advance to SF' },
    { n: 8, expectedByes: 0, expectedR1Matches: 4, expectedRounds: 3, desc: '8 entries: 0 byes, 4 matches; 4 advance to SF' },
    { n: 9, expectedByes: 7, expectedR1Matches: 1, expectedRounds: 4, desc: '9 entries: 7 byes, 1 match; 8 advance to QF' },
    { n: 10, expectedByes: 6, expectedR1Matches: 2, expectedRounds: 4, desc: '10 entries: 6 byes, 2 matches; 8 advance to QF' },
    { n: 13, expectedByes: 3, expectedR1Matches: 5, expectedRounds: 4, desc: '13 entries: 3 byes, 5 matches; 8 advance to QF' },
    { n: 16, expectedByes: 0, expectedR1Matches: 8, expectedRounds: 4, desc: '16 entries: 0 byes, 8 matches; 8 advance to QF' },
  ];

  for (const tc of testCases) {
    console.log(`\nTesting: ${tc.desc}`);

    // Pre-clean category
    await request(`${API_BASE}/categories/${nonTeamCatId}/reset`, { method: 'POST', headers: authHeaders }, {
      preserveRegistrations: false,
      reason: `Pre-test reset for N=${tc.n}`
    });

    // Delete existing entries
    const entRes = await request(`${API_BASE}/entries?categoryId=${nonTeamCatId}`, { headers: authHeaders });
    if (entRes.data?.data) {
      for (const e of entRes.data.data) {
        if (e.categoryId === nonTeamCatId) {
          await request(`${API_BASE}/entries/${e.id}`, { method: 'DELETE', headers: authHeaders });
        }
      }
    }

    // Register tc.n entries using players array
    for (let i = 0; i < tc.n; i++) {
      const dept = depts[i % depts.length];
      const regRes = await request(`${API_BASE}/entries/admin`, { method: 'POST', headers: authHeaders }, {
        categoryId: nonTeamCatId,
        departmentId: dept.id,
        entryName: `Player_${i + 1}_Dept_${dept.code || dept.id}`,
        players: [
          {
            name: `Player_${i + 1}`,
            year: 'TE',
            mobile: `98765432${(i + 10).toString().slice(-2)}`,
            email: `player_${i + 1}@famt.ac.in`
          }
        ]
      });
      assert(regRes.status === 200 || regRes.status === 201, `Registered competitor ${i + 1} of ${tc.n}`);
    }

    // Generate Draw
    const genRes = await request(`${API_BASE}/categories/${nonTeamCatId}/generate-draw`, { method: 'POST', headers: authHeaders });
    if (!genRes.data?.success) {
      console.error(`Generate draw failed for N=${tc.n}:`, genRes.status, genRes.data);
    }
    assert(genRes.status === 200 && genRes.data.success, `Draw generated successfully for N=${tc.n}`);

    // Fetch draw
    const drawRes = await request(`${API_BASE}/categories/${nonTeamCatId}/draw`, { headers: authHeaders });
    const draw = drawRes.data.data;

    // Check byes count
    assert(draw.byesCount === tc.expectedByes, `N=${tc.n}: byesCount is ${draw.byesCount} (expected ${tc.expectedByes})`);
    assert((draw.byeEntries?.length || 0) === tc.expectedByes, `N=${tc.n}: byeEntries array has ${draw.byeEntries?.length || 0} entries`);

    // Check Round 1 matches
    if (tc.expectedR1Matches === 0) {
      // For N=4, it starts directly in Semifinals!
      const sfRound = draw.rounds[0];
      assert(sfRound.matches.length === 2, `N=4: Starts with 2 Semifinal matches directly`);
      for (const m of sfRound.matches) {
        assert(m.entryAId != null && m.entryBId != null, `Semifinal Match #${m.id} has both competitors`);
      }
    } else {
      const r1 = draw.rounds[0];
      const r1Matches = r1.matches || [];
      assert(r1Matches.length === tc.expectedR1Matches, `N=${tc.n}: Round 1 has ${r1Matches.length} actual matches (expected ${tc.expectedR1Matches})`);

      // Check no dummy matches with null/bye opponents exist in Round 1
      for (const m of r1Matches) {
        assert(m.entryAId != null && m.entryBId != null, `N=${tc.n}: Match #${m.id} has both real competitors (entryA: ${m.entryAId}, entryB: ${m.entryBId})`);
      }
    }

    // Total rounds check
    assert(draw.rounds.length === tc.expectedRounds, `N=${tc.n}: Total rounds is ${draw.rounds.length} (expected ${tc.expectedRounds})`);
  }

  // =========================================================================
  // TEST SUITE 2: COMPLETE NON-TEAM TOURNAMENT PROGRESSION & MEDALS (N=6)
  // 6 entries: 2 byes, 2 preliminary matches.
  // Semifinals: 4 competitors (2 bye recipients + 2 match winners).
  // Final + 3rd-Place Match -> Gold, Silver, Bronze, 4th Place.
  // =========================================================================
  console.log('\n--- 3. Full Tournament Match Progression & Medal Stage (N=6) ---');

  // Reset to N=6 in nonTeamCatId
  await request(`${API_BASE}/categories/${nonTeamCatId}/reset`, { method: 'POST', headers: authHeaders }, {
    preserveRegistrations: false,
    reason: 'Reset for N=6 complete run'
  });

  const entRes6 = await request(`${API_BASE}/entries?categoryId=${nonTeamCatId}`, { headers: authHeaders });
  if (entRes6.data?.data) {
    for (const e of entRes6.data.data) {
      if (e.categoryId === nonTeamCatId) {
        await request(`${API_BASE}/entries/${e.id}`, { method: 'DELETE', headers: authHeaders });
      }
    }
  }

  const registeredN6 = [];
  for (let i = 0; i < 6; i++) {
    const dept = depts[i];
    const regRes = await request(`${API_BASE}/entries/admin`, { method: 'POST', headers: authHeaders }, {
      categoryId: nonTeamCatId,
      departmentId: dept.id,
      entryName: `TT_Star_${i + 1}`,
      players: [
        {
          name: `TT_Star_${i + 1}`,
          year: 'TE',
          mobile: `980000000${i + 1}`,
          email: `tt_${i + 1}@famt.ac.in`
        }
      ]
    });
    registeredN6.push(regRes.data.data);
  }
  console.log(`Registered 6 competitors across 6 departments.`);

  // Generate draw
  await request(`${API_BASE}/categories/${nonTeamCatId}/generate-draw`, { method: 'POST', headers: authHeaders });
  let draw6 = (await request(`${API_BASE}/categories/${nonTeamCatId}/draw`, { headers: authHeaders })).data.data;
  assert(draw6.byesCount === 2, 'N=6 has exactly 2 byes');
  assert(draw6.rounds[0].matches.length === 2, 'N=6 has exactly 2 matches in Round 1');

  // Rescheduling verification:
  console.log('\n--- Testing Match Rescheduling ---');
  const matchToReschedule = draw6.rounds[0].matches[0];
  const newDate = new Date(Date.now() + 86400000).toISOString();
  const newVenue = 'Court 2 (North Hall)';

  const reschedRes = await request(`${API_BASE}/matches/${matchToReschedule.id}/reschedule`, { method: 'POST', headers: authHeaders }, {
    scheduledAt: newDate,
    venue: newVenue,
    reason: 'Court maintenance delay'
  });
  assert(reschedRes.status === 200 && reschedRes.data.success, 'Match rescheduled successfully');

  // Verify schedule updated in match
  draw6 = (await request(`${API_BASE}/categories/${nonTeamCatId}/draw`, { headers: authHeaders })).data.data;
  const updatedMatch = draw6.rounds[0].matches.find(m => m.id === matchToReschedule.id);
  assert(updatedMatch.venue === newVenue, `Match venue correctly updated to: ${updatedMatch.venue}`);
  assert(new Date(updatedMatch.scheduledAt).getTime() === new Date(newDate).getTime(), 'Match scheduledAt correctly updated');

  // Test Court Conflict Detection: schedule another match at the exact same venue and time
  const match2 = draw6.rounds[0].matches[1];
  const conflictRes = await request(`${API_BASE}/matches/${match2.id}/reschedule`, { method: 'POST', headers: authHeaders }, {
    scheduledAt: newDate,
    venue: newVenue,
    reason: 'Testing conflict'
  });
  assert(conflictRes.data.conflictWarning != null, 'Conflict warning returned when booking same venue/time');
  console.log('Conflict warning message received:', conflictRes.data.conflictWarning);

  // Play Round 1 matches
  console.log('\n--- Playing Round 1 Matches ---');
  const r1Winners = [];
  for (const m of draw6.rounds[0].matches) {
    const winnerId = m.entryAId; // Pick entryA as winner
    r1Winners.push(winnerId);
    const completeRes = await request(`${API_BASE}/matches/${m.id}/complete`, { method: 'POST', headers: authHeaders }, {
      winnerEntryId: winnerId,
      scoreA: 21,
      scoreB: 15,
      detail: 'Won 21-15'
    });
    assert(completeRes.status === 200 && completeRes.data.success, `Round 1 Match #${m.id} completed`);
  }

  // Refresh draw to verify Round 2 (Semifinals) automatically populated with 4 competitors
  draw6 = (await request(`${API_BASE}/categories/${nonTeamCatId}/draw`, { headers: authHeaders })).data.data;
  const sfRound = draw6.rounds[1];
  assert(sfRound.matches.length === 2, 'Round 2 has exactly 2 Semifinal matches');
  const sfParticipants = [];
  for (const sfm of sfRound.matches) {
    assert(sfm.entryAId != null && sfm.entryBId != null, `Semifinal #${sfm.id} has both competitors assigned`);
    sfParticipants.push(sfm.entryAId, sfm.entryBId);
  }
  assert(sfParticipants.length === 4, 'Semifinals have exactly 4 qualifiers');
  const byeEntryIds = draw6.byeEntries.map(b => b.id);
  for (const bId of byeEntryIds) {
    assert(sfParticipants.includes(bId), `Bye recipient #${bId} advanced to Semifinals`);
  }
  for (const wId of r1Winners) {
    assert(sfParticipants.includes(wId), `Round 1 Winner #${wId} advanced to Semifinals`);
  }
  console.log('4 Semifinalists confirmed:', sfParticipants);

  // Play Semifinal 1 & Semifinal 2
  console.log('\n--- Playing Semifinals ---');
  const sfWinners = [];
  const sfLosers = [];
  for (const sfm of sfRound.matches) {
    const winnerId = sfm.entryAId;
    const loserId = sfm.entryBId;
    sfWinners.push(winnerId);
    sfLosers.push(loserId);
    await request(`${API_BASE}/matches/${sfm.id}/complete`, { method: 'POST', headers: authHeaders }, {
      winnerEntryId: winnerId,
      scoreA: 21,
      scoreB: 18,
      detail: 'Won 21-18 in Semifinals'
    });
  }

  // Refresh draw to verify Round 3 (Final & 3rd-Place Match)
  draw6 = (await request(`${API_BASE}/categories/${nonTeamCatId}/draw`, { headers: authHeaders })).data.data;
  const finalsRound = draw6.rounds[2];
  assert(finalsRound.matches.length === 2, 'Round 3 has exactly 2 matches (Final & 3rd-Place Match)');
  const finalMatch = finalsRound.matches.find(m => m.matchNumber?.toLowerCase().includes('final') && !m.matchNumber?.toLowerCase().includes('third') && !m.matchNumber?.toLowerCase().includes('bronze'));
  const bronzeMatch = finalsRound.matches.find(m => m.matchNumber?.toLowerCase().includes('third') || m.matchNumber?.toLowerCase().includes('bronze'));

  assert(finalMatch != null, 'Final Match exists');
  assert(bronzeMatch != null, '3rd-Place / Bronze Match exists');

  // Verify participants in Final and 3rd-Place match
  assert(
    (finalMatch.entryAId === sfWinners[0] && finalMatch.entryBId === sfWinners[1]) ||
    (finalMatch.entryAId === sfWinners[1] && finalMatch.entryBId === sfWinners[0]),
    'Finalists are the two Semifinal winners'
  );
  assert(
    (bronzeMatch.entryAId === sfLosers[0] && bronzeMatch.entryBId === sfLosers[1]) ||
    (bronzeMatch.entryAId === sfLosers[1] && bronzeMatch.entryBId === sfLosers[0]),
    'Third-place contenders are the two Semifinal losers'
  );

  // Play Final & 3rd-Place match
  console.log('\n--- Playing Final and 3rd-Place Match ---');
  const goldWinnerId = finalMatch.entryAId;
  const silverWinnerId = finalMatch.entryBId;
  await request(`${API_BASE}/matches/${finalMatch.id}/complete`, { method: 'POST', headers: authHeaders }, {
    winnerEntryId: goldWinnerId,
    scoreA: 21,
    scoreB: 19,
    detail: 'Final: Gold Medal winner declared'
  });

  const bronzeWinnerId = bronzeMatch.entryAId;
  const fourthWinnerId = bronzeMatch.entryBId;
  await request(`${API_BASE}/matches/${bronzeMatch.id}/complete`, { method: 'POST', headers: authHeaders }, {
    winnerEntryId: bronzeWinnerId,
    scoreA: 21,
    scoreB: 16,
    detail: 'Third-Place Match: Bronze Medal winner declared'
  });

  // Verify Medalists in Draw Response
  draw6 = (await request(`${API_BASE}/categories/${nonTeamCatId}/draw`, { headers: authHeaders })).data.data;
  assert(draw6.status === 'COMPLETED', 'Tournament status is COMPLETED');
  assert(draw6.medalists?.gold?.id === goldWinnerId, `Gold medalist is Entry #${goldWinnerId}`);
  assert(draw6.medalists?.silver?.id === silverWinnerId, `Silver medalist is Entry #${silverWinnerId}`);
  assert(draw6.medalists?.bronze?.id === bronzeWinnerId, `Bronze medalist is Entry #${bronzeWinnerId}`);
  assert(draw6.medalists?.fourth?.id === fourthWinnerId, `Fourth place is Entry #${fourthWinnerId}`);

  // Verify Results in CompetitionResult
  const resList = (await request(`${API_BASE}/results?categoryId=${nonTeamCatId}`)).data.data;
  const goldResult = resList.find(r => r.position === 1 || r.medal === 'GOLD');
  const silverResult = resList.find(r => r.position === 2 || r.medal === 'SILVER');
  const bronzeResult = resList.find(r => r.position === 3 || r.medal === 'BRONZE');

  assert(goldResult != null && goldResult.entryId === goldWinnerId, 'CompetitionResult position 1 is Gold winner');
  assert(silverResult != null && silverResult.entryId === silverWinnerId, 'CompetitionResult position 2 is Silver winner');
  assert(bronzeResult != null && bronzeResult.entryId === bronzeWinnerId, 'CompetitionResult position 3 is Bronze winner');

  // =========================================================================
  // TEST SUITE 3: REDRAW FUNCTIONALITY (CONFIRMATION, CLEANUP & SAFETY)
  // Calling /redraw clears match results safely, preserves registrations and manual points.
  // =========================================================================
  console.log('\n--- 4. Tournament Redraw Testing ---');

  // Attempt redraw without confirmation flag
  const unconfirmedRedraw = await request(`${API_BASE}/categories/${nonTeamCatId}/redraw`, { method: 'POST', headers: authHeaders }, {
    confirmRedraw: false,
    reason: 'Unconfirmed attempt'
  });
  assert(unconfirmedRedraw.status === 400, 'Redraw without confirmRedraw is rejected (HTTP 400)');

  // Execute confirmed redraw
  const redrawRes = await request(`${API_BASE}/categories/${nonTeamCatId}/redraw`, { method: 'POST', headers: authHeaders }, {
    confirmRedraw: true,
    reason: 'Administrator redraw after protest'
  });
  assert(redrawRes.status === 200 && redrawRes.data.success, 'Redraw executed successfully');

  // Verify registrations remain intact
  const entAfterRedraw = (await request(`${API_BASE}/entries?categoryId=${nonTeamCatId}`, { headers: authHeaders })).data.data;
  const currentCategoryEntries = entAfterRedraw.filter(e => e.categoryId === nonTeamCatId);
  assert(currentCategoryEntries.length === 6, 'All 6 participant registrations strictly preserved after redraw');

  // Verify new draw is GENERATED/ACTIVE and matches are reset to UPCOMING
  const newDraw = (await request(`${API_BASE}/categories/${nonTeamCatId}/draw`, { headers: authHeaders })).data.data;
  assert(newDraw.status === 'GENERATED' || newDraw.status === 'ACTIVE', 'Draw status is reset to GENERATED/ACTIVE');
  assert(newDraw.rounds[0].matches.every(m => m.status === 'UPCOMING'), 'All Round 1 matches reset to UPCOMING');

  // =========================================================================
  // TEST SUITE 4: MANUAL POINT ADJUSTMENTS (ADD, SUBTRACT, SET_TOTAL, LEDGER)
  // Preserves manual points across recalculations and redraws.
  // =========================================================================
  console.log('\n--- 5. Manual Point Adjustments & Standings Recalculation ---');

  const testDept = depts[0];

  // Clean any pre-existing adjustments for testDept to test cleanly
  const existingAdjs = (await request(`${API_BASE}/point-table/adjustments`, { headers: authHeaders })).data.data.filter(a => a.departmentId === testDept.id);
  for (const a of existingAdjs) {
    await request(`${API_BASE}/point-table/adjustments/${a.id}`, { method: 'DELETE', headers: authHeaders });
  }

  // 1. ADD points
  const addRes = await request(`${API_BASE}/point-table/adjust`, { method: 'POST', headers: authHeaders }, {
    departmentId: testDept.id,
    points: 15,
    mode: 'ADD',
    reason: 'Annual Fair Play Excellence Award'
  });
  assert(addRes.status === 200 && addRes.data.success, 'Added 15 manual points');

  // 2. SUBTRACT points
  const subRes = await request(`${API_BASE}/point-table/adjust`, { method: 'POST', headers: authHeaders }, {
    departmentId: testDept.id,
    points: 5,
    mode: 'SUBTRACT',
    reason: 'Equipment damage penalty'
  });
  assert(subRes.status === 200 && subRes.data.success, 'Subtracted 5 manual points');

  // Fetch adjustments ledger
  const adjListRes = await request(`${API_BASE}/point-table/adjustments`, { headers: authHeaders });
  assert(adjListRes.status === 200 && adjListRes.data.data.length >= 2, 'Fetched adjustments ledger');
  const myAdjustments = adjListRes.data.data.filter(a => a.departmentId === testDept.id);
  assert(myAdjustments.some(a => (a.points ?? a.deltaPoints) === 15), 'Ledger contains +15 adjustment');
  assert(myAdjustments.some(a => (a.points ?? a.deltaPoints) === -5), 'Ledger contains -5 adjustment');

  // Verify department standings reflect +10 net manual points
  const standingsBeforeRecalc = (await request(`${API_BASE}/point-table`)).data.data;
  const deptStanding = standingsBeforeRecalc.find(s => s.departmentId === testDept.id);
  assert(deptStanding != null, 'Found department in point table');
  const totalPts = deptStanding.points !== undefined ? deptStanding.points : (deptStanding.totalPoints || 0);
  console.log(`Department ${testDept.name}: Competition Points = ${deptStanding.competitionPoints}, Manual Points = ${deptStanding.manualPoints}, Total Points = ${totalPts}`);
  assert(deptStanding.manualPoints === 10, 'Manual points net total is exactly +10');
  assert(totalPts === deptStanding.competitionPoints + 10, 'Total points = Competition Points + 10');

  // Test recalculation: recalculate points and ensure manual points are NOT erased!
  console.log('\nTesting points recalculation preservation...');
  const recalcRes = await request(`${API_BASE}/point-table/recalculate`, { method: 'POST', headers: authHeaders });
  assert(recalcRes.status === 200 && recalcRes.data.success, 'Points recalculation completed');

  const standingsAfterRecalc = (await request(`${API_BASE}/point-table`)).data.data;
  const deptStandingAfter = standingsAfterRecalc.find(s => s.departmentId === testDept.id);
  const totalPtsAfter = deptStandingAfter.points !== undefined ? deptStandingAfter.points : (deptStandingAfter.totalPoints || 0);
  assert(deptStandingAfter.manualPoints === 10, 'Manual points PRESERVED (+10) after recalculation');
  assert(totalPtsAfter === deptStandingAfter.competitionPoints + 10, 'Total points correctly reflects competition + manual points');

  // Test Delete Adjustment
  const adjToDelete = myAdjustments.find(a => (a.points ?? a.deltaPoints) === -5);
  const delAdjRes = await request(`${API_BASE}/point-table/adjustments/${adjToDelete.id}`, { method: 'DELETE', headers: authHeaders });
  assert(delAdjRes.status === 200 && delAdjRes.data.success, 'Deleted -5 penalty adjustment');

  const standingsAfterDelete = (await request(`${API_BASE}/point-table`)).data.data;
  const deptStandingDeleted = standingsAfterDelete.find(s => s.departmentId === testDept.id);
  assert(deptStandingDeleted.manualPoints === 15, 'Manual points updated to +15 after deleting penalty');

  // Clean up test adjustment
  const remainingAdj = myAdjustments.find(a => (a.points ?? a.deltaPoints) === 15);
  await request(`${API_BASE}/point-table/adjustments/${remainingAdj.id}`, { method: 'DELETE', headers: authHeaders });

  // =========================================================================
  // TEST SUITE 5: TEAM TOURNAMENT (8 TEAMS -> 2 GROUPS OF 4, ROUND ROBIN, SFs, FINAL)
  // =========================================================================
  console.log('\n--- 6. Team Tournament: 8 Teams (Group Stage & Knockouts) ---');

  // Reset team category
  await request(`${API_BASE}/categories/${teamCatId}/reset`, { method: 'POST', headers: authHeaders }, {
    preserveRegistrations: false,
    reason: 'Pre-test team reset'
  });

  const teamEntRes = await request(`${API_BASE}/entries?categoryId=${teamCatId}`, { headers: authHeaders });
  if (teamEntRes.data?.data) {
    for (const e of teamEntRes.data.data) {
      if (e.categoryId === teamCatId) {
        await request(`${API_BASE}/entries/${e.id}`, { method: 'DELETE', headers: authHeaders });
      }
    }
  }

  // Register 8 teams
  console.log(`Registering 8 teams across distinct departments...`);
  const registeredTeamEntries = [];
  for (let i = 0; i < 8; i++) {
    const dept = depts[i];
    const teamLetter = String.fromCharCode(65 + i);
    const regRes = await request(`${API_BASE}/entries/admin`, { method: 'POST', headers: authHeaders }, {
      categoryId: teamCatId,
      departmentId: dept.id,
      entryName: `Team ${teamLetter} (${dept.code || dept.name})`,
      players: [
        {
          name: `Captain ${teamLetter}`,
          year: 'TE',
          mobile: `99000000${i + 10}`,
          email: `cap_${teamLetter.toLowerCase()}@famt.ac.in`
        },
        {
          name: `Vice_Captain ${teamLetter}`,
          year: 'BE',
          mobile: `99110000${i + 10}`,
          email: `vc_${teamLetter.toLowerCase()}@famt.ac.in`
        }
      ]
    });
    assert(regRes.status === 200 || regRes.status === 201, `Registered Team ${teamLetter}`);
    registeredTeamEntries.push(regRes.data.data);
  }
  assert(registeredTeamEntries.length === 8, '8 teams registered successfully');

  // Generate team draw
  const teamDrawGen = await request(`${API_BASE}/categories/${teamCatId}/generate-draw`, { method: 'POST', headers: authHeaders });
  assert(teamDrawGen.status === 200 && teamDrawGen.data.success, 'Team draw generated successfully');

  let teamDraw = (await request(`${API_BASE}/categories/${teamCatId}/draw`, { headers: authHeaders })).data.data;
  assert(teamDraw.isTeam === true, 'Tournament correctly recognized as team tournament');

  // Check Group Stage: Round 1 (Group A, 6 matches) and Round 2 (Group B, 6 matches) -> 12 matches total
  const groupMatches = [...(teamDraw.rounds[0]?.matches || []), ...(teamDraw.rounds[1]?.matches || [])];
  assert(teamDraw.rounds[0]?.matches?.length === 6, 'Group A has exactly 6 round-robin matches');
  assert(teamDraw.rounds[1]?.matches?.length === 6, 'Group B has exactly 6 round-robin matches');
  assert(groupMatches.length === 12, `Total group stage has exactly 12 matches`);

  // Play all 12 group matches
  console.log('Playing 12 group stage matches...');
  for (const gm of groupMatches) {
    const isDraw = gm.id % 4 === 0; // Simulate some draws
    await request(`${API_BASE}/matches/${gm.id}/complete`, { method: 'POST', headers: authHeaders }, {
      isDraw: isDraw,
      winnerEntryId: isDraw ? null : gm.entryAId,
      scoreA: isDraw ? 1 : 2,
      scoreB: isDraw ? 1 : 0,
      detail: isDraw ? 'Ended 1-1 Draw' : 'Won 2-0'
    });
  }

  // Refresh draw to verify group standings and qualification
  teamDraw = (await request(`${API_BASE}/categories/${teamCatId}/draw`, { headers: authHeaders })).data.data;
  assert(teamDraw.groupStandings != null, 'Group standings calculated');
  assert(teamDraw.groupStandings.groupA.length === 4, 'Group A has 4 teams');
  assert(teamDraw.groupStandings.groupB.length === 4, 'Group B has 4 teams');
  assert(teamDraw.groupStandings.groupA.filter(r => r.qualified).length === 2, 'Top 2 teams qualified from Group A');
  assert(teamDraw.groupStandings.groupB.filter(r => r.qualified).length === 2, 'Top 2 teams qualified from Group B');

  // Verify Semifinals (Round 3)
  const teamSfRound = teamDraw.rounds[2];
  assert(teamSfRound.matches.length === 2, 'Round 3 has 2 Semifinal matches');
  const [sf1, sf2] = teamSfRound.matches;
  assert(sf1.entryAId != null && sf1.entryBId != null, 'Team SF 1 has both qualified teams assigned');
  assert(sf2.entryAId != null && sf2.entryBId != null, 'Team SF 2 has both qualified teams assigned');

  // Play Semifinals
  console.log('Playing Team Semifinals...');
  await request(`${API_BASE}/matches/${sf1.id}/complete`, { method: 'POST', headers: authHeaders }, {
    winnerEntryId: sf1.entryAId,
    scoreA: 3,
    scoreB: 1,
    detail: 'SF1 Won 3-1'
  });
  await request(`${API_BASE}/matches/${sf2.id}/complete`, { method: 'POST', headers: authHeaders }, {
    winnerEntryId: sf2.entryAId,
    scoreA: 2,
    scoreB: 1,
    detail: 'SF2 Won 2-1'
  });

  // Verify Final & 3rd-Place Match (Round 4)
  teamDraw = (await request(`${API_BASE}/categories/${teamCatId}/draw`, { headers: authHeaders })).data.data;
  const teamMedalRound = teamDraw.rounds[3];
  const teamFinalMatch = teamMedalRound.matches.find(m => m.matchNumber?.toLowerCase().includes('final') && !m.matchNumber?.toLowerCase().includes('third') && !m.matchNumber?.toLowerCase().includes('bronze'));
  const teamBronzeMatch = teamMedalRound.matches.find(m => m.matchNumber?.toLowerCase().includes('third') || m.matchNumber?.toLowerCase().includes('bronze'));

  assert(teamFinalMatch.entryAId === sf1.entryAId && teamFinalMatch.entryBId === sf2.entryAId, 'Finalists are SF1 winner and SF2 winner');
  assert(teamBronzeMatch.entryAId === sf1.entryBId && teamBronzeMatch.entryBId === sf2.entryBId, 'Bronze match teams are SF1 loser and SF2 loser');

  // Complete Final & Bronze Match
  await request(`${API_BASE}/matches/${teamFinalMatch.id}/complete`, { method: 'POST', headers: authHeaders }, {
    winnerEntryId: teamFinalMatch.entryAId,
    scoreA: 2,
    scoreB: 0,
    detail: 'Final Gold Medal'
  });
  await request(`${API_BASE}/matches/${teamBronzeMatch.id}/complete`, { method: 'POST', headers: authHeaders }, {
    winnerEntryId: teamBronzeMatch.entryAId,
    scoreA: 1,
    scoreB: 0,
    detail: 'Bronze Medal Won'
  });

  teamDraw = (await request(`${API_BASE}/categories/${teamCatId}/draw`, { headers: authHeaders })).data.data;
  assert(teamDraw.status === 'COMPLETED', 'Team tournament completed');
  assert(teamDraw.medalists.gold?.id === teamFinalMatch.entryAId, 'Gold awarded to Final winner');
  assert(teamDraw.medalists.silver?.id === teamFinalMatch.entryBId, 'Silver awarded to Final runner-up');
  assert(teamDraw.medalists.bronze?.id === teamBronzeMatch.entryAId, 'Bronze awarded to 3rd-place winner');

  // =========================================================================
  // TEST SUITE 6: ATHLETICS DIRECT PODIUM & DYNAMIC POINT SCHEME
  // =========================================================================
  console.log('\n--- 7. Athletics Direct Manual Podium Submission ---');

  // Category Athletics 100m
  let athEntries = (await request(`${API_BASE}/entries?categoryId=${athleticsCatId}`, { headers: authHeaders })).data.data.filter(e => e.categoryId === athleticsCatId);
  if (athEntries.length < 3) {
    for (let i = 0; i < 3; i++) {
      const reg = await request(`${API_BASE}/entries/admin`, { method: 'POST', headers: authHeaders }, {
        categoryId: athleticsCatId,
        departmentId: depts[i].id,
        entryName: `Sprinter_${i + 1}`,
        players: [
          {
            name: `Sprinter_${i + 1}`,
            year: 'TE',
            mobile: `998877665${i}`,
            email: `sprinter_${i + 1}@famt.ac.in`
          }
        ]
      });
      athEntries.push(reg.data.data);
    }
  }

  const athRes = await request(`${API_BASE}/results/athletics`, { method: 'POST', headers: authHeaders }, {
    categoryId: athleticsCatId,
    firstEntryId: athEntries[0].id,
    secondEntryId: athEntries[1].id,
    thirdEntryId: athEntries[2].id,
    year: '2026-27'
  });
  assert((athRes.status === 200 || athRes.status === 201) && athRes.data.success, 'Athletics podium results recorded successfully');
  console.log('Athletics points awarded: Gold (+5), Silver (+3), Bronze (+1)');

  console.log('\n================================================================');
  console.log('🎉 ALL FAMT ARENA ENHANCEMENT VERIFICATION TESTS PASSED (100%)!');
  console.log('================================================================\n');
}

run().catch((err) => {
  console.error('\n❌ VERIFICATION TEST FAILED:', err);
  process.exit(1);
});
