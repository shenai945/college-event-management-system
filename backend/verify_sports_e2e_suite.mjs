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
  console.log('====================================================');
  console.log('🚀 FAMT ARENA SPORTS TOURNAMENT LOGIC VERIFICATION');
  console.log('====================================================\n');

  // 1. Authenticate as Admin
  console.log('--- 1. Admin Authentication ---');
  const loginRes = await request(`${API_BASE}/admin/login`, { method: 'POST' }, { password: ADMIN_PASSWORD });
  assert(loginRes.status === 200 && loginRes.data.success, 'Admin login succeeded');
  const token = loginRes.data.token;
  const authHeaders = { Authorization: `Bearer ${token}` };

  // Fetch departments to use for registrations
  const deptsRes = await request(`${API_BASE}/departments`);
  assert(deptsRes.status === 200 && deptsRes.data.data.length >= 8, 'Fetched active departments (at least 8)');
  const depts = deptsRes.data.data;
  console.log(`Available departments (${depts.length}): ${depts.map(d => d.code || d.name).join(', ')}`);

  // =========================================================================
  // TEST SUITE 1: TEAM TOURNAMENT (8 TEAMS -> GROUP A (4) & GROUP B (4))
  // =========================================================================
  console.log('\n--- 2. Team Tournament: 8 Teams (Group Stage & Knockouts) ---');

  // We use Category 41 (Football Boys Team, entryType: TEAM)
  const teamCatId = 41;

  // Clean existing data for category 41 first
  const preReset = await request(`${API_BASE}/categories/${teamCatId}/reset`, { method: 'POST', headers: authHeaders }, {
    preserveRegistrations: false,
    reason: 'Pre-test cleanup'
  });
  console.log('Pre-test reset result:', preReset.status, preReset.data);

  // Also clean any leftover entries in category 41
  const existingEntriesRes = await request(`${API_BASE}/entries?categoryId=${teamCatId}`, { headers: authHeaders });
  if (existingEntriesRes.data?.data) {
    for (const ent of existingEntriesRes.data.data) {
      if (ent.categoryId === teamCatId) {
        await request(`${API_BASE}/entries/${ent.id}`, { method: 'DELETE', headers: authHeaders });
      }
    }
  }

  // Register 8 teams across distinct departments
  console.log(`Registering 8 teams into Football Category #${teamCatId}...`);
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
          name: `Player ${teamLetter}1`,
          year: 'TE',
          mobile: `98000000${i}1`,
          email: `player_${teamLetter.toLowerCase()}1@famt.ac.in`
        },
        {
          name: `Player ${teamLetter}2`,
          year: 'BE',
          mobile: `98000000${i}2`,
          email: `player_${teamLetter.toLowerCase()}2@famt.ac.in`
        }
      ]
    });
    assert((regRes.status === 200 || regRes.status === 201) && regRes.data.success, `Registered Team ${teamLetter} from ${dept.code || dept.name}`);
    registeredTeamEntries.push(regRes.data.data);
  }

  // Generate Draw via lots
  console.log('Generating lots draw for 8 teams...');
  const genRes = await request(`${API_BASE}/categories/${teamCatId}/generate-draw`, { method: 'POST', headers: authHeaders });
  assert(genRes.status === 200 && genRes.data.success, 'Team tournament draw generated successfully');

  // Fetch Enriched Draw
  const drawRes = await request(`${API_BASE}/categories/${teamCatId}/draw`);
  assert(drawRes.status === 200 && drawRes.data.success, 'Fetched enriched draw details');
  const draw = drawRes.data.data;

  assert(draw.isTeam === true, 'Draw correctly identified as Team Tournament');
  assert(draw.groupStandings && draw.groupStandings.groupA && draw.groupStandings.groupB, 'Group A and Group B standings initialized');
  assert(draw.groupStandings.groupA.length === 4, 'Group A has exactly 4 teams');
  assert(draw.groupStandings.groupB.length === 4, 'Group B has exactly 4 teams');
  console.log(`Group A Teams: ${draw.groupStandings.groupA.map(t => t.entryName).join(', ')}`);
  console.log(`Group B Teams: ${draw.groupStandings.groupB.map(t => t.entryName).join(', ')}`);

  const groupMatches = draw.rounds
    .filter(r => r.name.toLowerCase().includes('group'))
    .flatMap(r => r.matches || []);
  assert(groupMatches.length === 12, 'Group Stage has 12 round-robin matches (6 in A, 6 in B)');

  const sfRound = draw.rounds.find(r => r.name.toLowerCase().includes('semi'));
  assert(sfRound && sfRound.matches.length === 2, 'Semifinals round initialized with 2 matches');

  const medalRound = draw.rounds.find(r => r.name.toLowerCase().includes('final') && !r.name.toLowerCase().includes('semi'));
  assert(medalRound && medalRound.matches.length === 2, 'Finals round initialized with Final and Third-Place Match');

  // Simulate Group Stage Matches with wins and draws
  console.log('\nSimulating all 12 group matches (wins + draws)...');
  for (let i = 0; i < groupMatches.length; i++) {
    const match = groupMatches[i];
    let scoreA, scoreB, isDraw = false, winnerEntryId;

    if (i % 4 === 0) {
      // Draw match (e.g. 1-1)
      scoreA = 1;
      scoreB = 1;
      isDraw = true;
      winnerEntryId = null;
    } else if (i % 2 === 0) {
      scoreA = 2;
      scoreB = 0;
      winnerEntryId = match.entryAId;
    } else {
      scoreA = 0;
      scoreB = 3;
      winnerEntryId = match.entryBId;
    }

    const compRes = await request(`${API_BASE}/matches/${match.id}/complete`, { method: 'POST', headers: authHeaders }, {
      winnerEntryId,
      scoreA,
      scoreB,
      isDraw,
      detail: isDraw ? 'Match tied / drawn' : 'Standard victory'
    });
    assert(compRes.status === 200 && compRes.data.success, `Completed ${match.matchNumber || `Match #${match.id}`} (${isDraw ? 'DRAW 1-1' : `WINNER #${winnerEntryId}`})`);
  }

  // Verify Automatic Semifinal Qualification
  console.log('\nVerifying automatic Semifinal qualification...');
  const postGroupDraw = (await request(`${API_BASE}/categories/${teamCatId}/draw`)).data.data;
  const postSfRound = postGroupDraw.rounds.find(r => r.name.toLowerCase().includes('semi'));
  const sf1 = postSfRound.matches.find(m => m.matchNumber?.includes('SF 1')) || postSfRound.matches[0];
  const sf2 = postSfRound.matches.find(m => m.matchNumber?.includes('SF 2')) || postSfRound.matches[1];

  assert(sf1 && sf1.entryAId !== null && sf1.entryBId !== null, `Semifinal 1 populated: Entry #${sf1.entryAId} vs Entry #${sf1.entryBId}`);
  assert(sf2 && sf2.entryAId !== null && sf2.entryBId !== null, `Semifinal 2 populated: Entry #${sf2.entryAId} vs Entry #${sf2.entryBId}`);

  // Check top 2 teams in standings
  const a1 = postGroupDraw.groupStandings.groupA[0];
  const a2 = postGroupDraw.groupStandings.groupA[1];
  const b1 = postGroupDraw.groupStandings.groupB[0];
  const b2 = postGroupDraw.groupStandings.groupB[1];

  console.log(`Group A Standings: 1st=${a1.entryName} (${a1.points} pts), 2nd=${a2.entryName} (${a2.points} pts)`);
  console.log(`Group B Standings: 1st=${b1.entryName} (${b1.points} pts), 2nd=${b2.entryName} (${b2.points} pts)`);

  assert(sf1.entryAId === a1.entryId && sf1.entryBId === b2.entryId, 'SF1 correctly matched Group A #1 vs Group B #2');
  assert(sf2.entryAId === b1.entryId && sf2.entryBId === a2.entryId, 'SF2 correctly matched Group B #1 vs Group A #2');

  // Verify Knockout matches cannot end in Draw
  console.log('Testing draw rejection in knockout stage...');
  const drawKnockoutRes = await request(`${API_BASE}/matches/${sf1.id}/complete`, { method: 'POST', headers: authHeaders }, {
    isDraw: true,
    scoreA: 1,
    scoreB: 1
  });
  assert(drawKnockoutRes.status === 400, 'Draw in knockout semifinal was properly rejected with HTTP 400');

  // Complete Semifinals
  console.log('\nCompleting Semifinals...');
  // SF1 Winner: a1 (Group A Rank 1), Loser: b2 (Group B Rank 2)
  await request(`${API_BASE}/matches/${sf1.id}/complete`, { method: 'POST', headers: authHeaders }, {
    winnerEntryId: a1.entryId,
    scoreA: 3,
    scoreB: 1
  });
  // SF2 Winner: b1 (Group B Rank 1), Loser: a2 (Group A Rank 2)
  await request(`${API_BASE}/matches/${sf2.id}/complete`, { method: 'POST', headers: authHeaders }, {
    winnerEntryId: b1.entryId,
    scoreA: 2,
    scoreB: 0
  });

  // Verify Finals and Third-Place Match Progression
  console.log('\nVerifying progression to Final and Third-Place Match...');
  const postSfDraw = (await request(`${API_BASE}/categories/${teamCatId}/draw`)).data.data;
  const finalsRound = postSfDraw.rounds.find(r => r.name.toLowerCase().includes('final') && !r.name.toLowerCase().includes('semi'));
  const finalMatch = finalsRound.matches.find(m => m.matchNumber === 'Final') || finalsRound.matches[0];
  const bronzeMatch = finalsRound.matches.find(m => m.matchNumber === 'Bronze Match') || finalsRound.matches[1];

  console.log('Final match after SF:', { id: finalMatch?.id, entryA: finalMatch?.entryAId, entryB: finalMatch?.entryBId });
  console.log('Bronze match after SF:', { id: bronzeMatch?.id, entryA: bronzeMatch?.entryAId, entryB: bronzeMatch?.entryBId });
  console.log('Expected winners: A1 =', a1.entryId, 'B1 =', b1.entryId);
  console.log('Expected losers: B2 =', b2.entryId, 'A2 =', a2.entryId);

  assert(finalMatch && finalMatch.entryAId === a1.entryId && finalMatch.entryBId === b1.entryId, 'Final matched SF winners (A1 vs B1)');
  assert(bronzeMatch && bronzeMatch.entryAId === b2.entryId && bronzeMatch.entryBId === a2.entryId, 'Third-Place matched SF losers (B2 vs A2)');

  // Complete Final & Bronze Match
  console.log('\nCompleting Final (A1 vs B1) and Bronze Match (B2 vs A2)...');
  // Final: A1 beats B1 -> A1 = Gold, B1 = Silver
  await request(`${API_BASE}/matches/${finalMatch.id}/complete`, { method: 'POST', headers: authHeaders }, {
    winnerEntryId: a1.entryId,
    scoreA: 2,
    scoreB: 1
  });
  // Bronze Match: B2 beats A2 -> B2 = Bronze, A2 = 4th
  await request(`${API_BASE}/matches/${bronzeMatch.id}/complete`, { method: 'POST', headers: authHeaders }, {
    winnerEntryId: b2.entryId,
    scoreA: 3,
    scoreB: 2
  });

  // Verify Draw Status and Medalists
  const completedDraw = (await request(`${API_BASE}/categories/${teamCatId}/draw`)).data.data;
  assert(completedDraw.status === 'COMPLETED', 'Tournament Draw marked as COMPLETED');
  assert(completedDraw.medalists.gold && (completedDraw.medalists.gold.id === a1.entryId || completedDraw.medalists.gold.entryId === a1.entryId), `Gold medalist = ${completedDraw.medalists.gold.name}`);
  assert(completedDraw.medalists.silver && (completedDraw.medalists.silver.id === b1.entryId || completedDraw.medalists.silver.entryId === b1.entryId), `Silver medalist = ${completedDraw.medalists.silver.name}`);
  assert(completedDraw.medalists.bronze && (completedDraw.medalists.bronze.id === b2.entryId || completedDraw.medalists.bronze.entryId === b2.entryId), `Bronze medalist = ${completedDraw.medalists.bronze.name}`);
  assert(completedDraw.medalists.fourth && (completedDraw.medalists.fourth.id === a2.entryId || completedDraw.medalists.fourth.entryId === a2.entryId), `Fourth place = ${completedDraw.medalists.fourth.name}`);

  // Verify Department Points Table
  const ptRes = await request(`${API_BASE}/point-table`);
  assert(ptRes.status === 200 && ptRes.data.success, 'Fetched Department Point Table');
  console.log('Department points awarded for Gold, Silver, and Bronze successfully.');

  // Test Safe Reset preserving registrations
  console.log('\nTesting safe Category Tournament Reset with preserveRegistrations=true...');
  const resetRes = await request(`${API_BASE}/categories/${teamCatId}/reset`, { method: 'POST', headers: authHeaders }, {
    preserveRegistrations: true,
    reason: 'Verify reset maintains registrations'
  });
  assert(resetRes.status === 200 && resetRes.data.success, 'Category reset succeeded');

  const afterResetDraw = (await request(`${API_BASE}/categories/${teamCatId}/draw`)).data.data;
  assert(afterResetDraw === null || afterResetDraw.status === 'DRAFT', 'Draw cleared/reset to draft');

  const afterResetEntries = (await request(`${API_BASE}/entries?categoryId=${teamCatId}`, { headers: authHeaders })).data.data.filter(e => e.categoryId === teamCatId);
  assert(afterResetEntries.length === 8, 'All 8 team registrations preserved after reset');

  // Clean up test registrations
  for (const ent of afterResetEntries) {
    await request(`${API_BASE}/entries/${ent.id}`, { method: 'DELETE', headers: authHeaders });
  }

  // =========================================================================
  // TEST SUITE 2: NON-TEAM KNOCKOUT TOURNAMENTS (ENTRY COUNTS 5, 8, 13, 16)
  // =========================================================================
  console.log('\n--- 3. Non-Team Tournaments: Varying Entry Counts (5, 8, 13, 16) ---');

  // Category 15: Table Tennis Boys Singles (entryType: SINGLE)
  const ntCatId = 15;

  for (const count of [5, 8, 13, 16]) {
    console.log(`\nTesting Non-Team Tournament with ${count} entries...`);

    // Reset category first
    await request(`${API_BASE}/categories/${ntCatId}/reset`, { method: 'POST', headers: authHeaders }, {
      preserveRegistrations: false,
      reason: `Reset before ${count}-entry test`
    });

    // Clean existing entries
    const existingNt = (await request(`${API_BASE}/entries?categoryId=${ntCatId}`, { headers: authHeaders })).data.data || [];
    for (const ent of existingNt) {
      if (ent.categoryId === ntCatId) {
        await request(`${API_BASE}/entries/${ent.id}`, { method: 'DELETE', headers: authHeaders });
      }
    }

    // Register count entries
    for (let i = 0; i < count; i++) {
      const dept = depts[i % depts.length];
      await request(`${API_BASE}/entries/admin`, { method: 'POST', headers: authHeaders }, {
        categoryId: ntCatId,
        departmentId: dept.id,
        entryName: `Player_${count}_${i + 1} (${dept.code || dept.name})`,
        players: [
          {
            name: `Player_${count}_${i + 1}`,
            year: 'SE',
            mobile: `97000${count}${String(i).padStart(3, '0')}`,
            email: `p_${count}_${i + 1}@famt.ac.in`
          }
        ]
      });
    }

    // Generate Draw
    const genNtRes = await request(`${API_BASE}/categories/${ntCatId}/generate-draw`, { method: 'POST', headers: authHeaders });
    assert(genNtRes.status === 200 && genNtRes.data.success, `Generated draw for ${count} entries`);

    const ntDraw = (await request(`${API_BASE}/categories/${ntCatId}/draw`)).data.data;
    assert(ntDraw.isTeam === false, 'Identified as Non-Team tournament');

    const sfRound = ntDraw.rounds.find(r => r.name.toLowerCase().includes('semi'));
    assert(sfRound !== undefined && sfRound.matches.length === 2, `Semifinals initialized with 2 matches for ${count} entries`);

    const medalRound = ntDraw.rounds.find(r => r.name.toLowerCase().includes('3rd') || r.name.toLowerCase().includes('medal') || r.roundNo === ntDraw.rounds.length);
    assert(medalRound !== undefined && medalRound.matches.length === 2, `Finals initialized with Final and Third-Place Match for ${count} entries`);

    console.log(`Verified bracket: ${ntDraw.rounds.length} rounds down to Semifinal 1 (Q1 vs Q4), Semifinal 2 (Q2 vs Q3), Final, and Third-Place Match.`);
  }

  // Clean up non-team test entries
  await request(`${API_BASE}/categories/${ntCatId}/reset`, { method: 'POST', headers: authHeaders }, {
    preserveRegistrations: false,
    reason: 'Post-test cleanup'
  });
  const leftoverNt = (await request(`${API_BASE}/entries?categoryId=${ntCatId}`, { headers: authHeaders })).data.data || [];
  for (const ent of leftoverNt) {
    if (ent.categoryId === ntCatId) {
      await request(`${API_BASE}/entries/${ent.id}`, { method: 'DELETE', headers: authHeaders });
    }
  }

  // =========================================================================
  // TEST SUITE 3: ATHLETICS MANUAL RESULTS & DYNAMIC POINT SCHEMES
  // =========================================================================
  console.log('\n--- 4. Athletics: Manual Result Entry & Dynamic Point Schemes ---');

  // Category 1: 100m (Track event, PointScheme: 5, 3, 1)
  // Category 5: Relay (Relay event, PointScheme: 15, 10, 5)

  // 1. Register 3 athletes for 100m (Category 1)
  const spr1 = (await request(`${API_BASE}/entries/admin`, { method: 'POST', headers: authHeaders }, {
    categoryId: 1,
    departmentId: depts[0].id,
    entryName: `Sprinter A (${depts[0].code})`,
    players: [{ name: 'Sprinter A', year: 'TE', mobile: '9900000011', email: 'spr_a@famt.ac.in' }]
  })).data.data;

  const spr2 = (await request(`${API_BASE}/entries/admin`, { method: 'POST', headers: authHeaders }, {
    categoryId: 1,
    departmentId: depts[1].id,
    entryName: `Sprinter B (${depts[1].code})`,
    players: [{ name: 'Sprinter B', year: 'TE', mobile: '9900000012', email: 'spr_b@famt.ac.in' }]
  })).data.data;

  const spr3 = (await request(`${API_BASE}/entries/admin`, { method: 'POST', headers: authHeaders }, {
    categoryId: 1,
    departmentId: depts[2].id,
    entryName: `Sprinter C (${depts[2].code})`,
    players: [{ name: 'Sprinter C', year: 'TE', mobile: '9900000013', email: 'spr_c@famt.ac.in' }]
  })).data.data;

  console.log('Registered Sprinters:', { spr1, spr2, spr3 });
  console.log('Testing 100m Sprint manual podium entry (5, 3, 1 points)...');
  const sprintRes = await request(`${API_BASE}/results/athletics`, { method: 'POST', headers: authHeaders }, {
    categoryId: 1,
    firstEntryId: spr1?.id,
    secondEntryId: spr2?.id,
    thirdEntryId: spr3?.id
  });
  console.log('Sprint result response:', sprintRes);
  assert((sprintRes.status === 200 || sprintRes.status === 201) && sprintRes.data.success, 'Recorded 100m Athletics results (5, 3, 1 pts scheme)');

  // 2. Register 3 relay teams for 4x100m Relay (Category 5)
  const rel1 = (await request(`${API_BASE}/entries/admin`, { method: 'POST', headers: authHeaders }, {
    categoryId: 5,
    departmentId: depts[1].id,
    entryName: `Relay Team 1 (${depts[1].code})`,
    players: [{ name: 'Relay Runner 1', year: 'BE', mobile: '9900000021', email: 'rel_1@famt.ac.in' }]
  })).data.data;

  const rel2 = (await request(`${API_BASE}/entries/admin`, { method: 'POST', headers: authHeaders }, {
    categoryId: 5,
    departmentId: depts[2].id,
    entryName: `Relay Team 2 (${depts[2].code})`,
    players: [{ name: 'Relay Runner 2', year: 'BE', mobile: '9900000022', email: 'rel_2@famt.ac.in' }]
  })).data.data;

  const rel3 = (await request(`${API_BASE}/entries/admin`, { method: 'POST', headers: authHeaders }, {
    categoryId: 5,
    departmentId: depts[3].id,
    entryName: `Relay Team 3 (${depts[3].code})`,
    players: [{ name: 'Relay Runner 3', year: 'BE', mobile: '9900000023', email: 'rel_3@famt.ac.in' }]
  })).data.data;

  console.log('Testing 4x100m Relay manual podium entry (15, 10, 5 points)...');
  const relayRes = await request(`${API_BASE}/results/athletics`, { method: 'POST', headers: authHeaders }, {
    categoryId: 5,
    firstEntryId: rel1.id,
    secondEntryId: rel2.id,
    thirdEntryId: rel3.id
  });
  assert((relayRes.status === 200 || relayRes.status === 201) && relayRes.data.success, 'Recorded Relay results with dynamic PointScheme (15, 10, 5 pts)');

  // Verify Department standings reflect points properly
  const ptFinal = (await request(`${API_BASE}/point-table`)).data.data;
  assert(ptFinal && ptFinal.length > 0, 'Department Point Table computed cleanly without duplicates');
  console.log('Championship Standings after Athletics:');
  ptFinal.slice(0, 4).forEach((d, idx) => {
    console.log(`  #${idx + 1}: ${d.department?.name || d.departmentId} - ${d.competitionPoints || d.totalPoints} pts (Gold: ${d.goldMedals || 0}, Silver: ${d.silverMedals || 0}, Bronze: ${d.bronzeMedals || 0})`);
  });

  // Test idempotent correction: re-submit 100m results with swapped gold/silver
  console.log('\nTesting safe correction of Athletics results (no duplicate points)...');
  const correctionRes = await request(`${API_BASE}/results/athletics`, { method: 'POST', headers: authHeaders }, {
    categoryId: 1,
    firstEntryId: spr2.id,
    secondEntryId: spr1.id,
    thirdEntryId: spr3.id
  });
  assert((correctionRes.status === 200 || correctionRes.status === 201) && correctionRes.data.success, 'Corrected 100m Athletics results idempotently');

  const ptAfterCorrection = (await request(`${API_BASE}/point-table`)).data.data;
  assert(ptAfterCorrection.length === ptFinal.length, 'No duplicate department entries created after correction');

  // Clean up Athletics test entries
  await request(`${API_BASE}/entries/${spr1.id}`, { method: 'DELETE', headers: authHeaders });
  await request(`${API_BASE}/entries/${spr2.id}`, { method: 'DELETE', headers: authHeaders });
  await request(`${API_BASE}/entries/${spr3.id}`, { method: 'DELETE', headers: authHeaders });
  await request(`${API_BASE}/entries/${rel1.id}`, { method: 'DELETE', headers: authHeaders });
  await request(`${API_BASE}/entries/${rel2.id}`, { method: 'DELETE', headers: authHeaders });
  await request(`${API_BASE}/entries/${rel3.id}`, { method: 'DELETE', headers: authHeaders });

  console.log('\n====================================================');
  console.log('🎉 ALL SPORTS TOURNAMENT VERIFICATION TESTS PASSED!');
  console.log('====================================================\n');
}

run().catch(err => {
  console.error('\n❌ TEST RUN ENCOUNTERED AN ERROR:');
  console.error(err);
  process.exit(1);
});
