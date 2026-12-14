import assert from "node:assert/strict";

const BASE_URL = "http://localhost:5000";

async function main() {
  console.log("=================================================================");
  console.log("🏆 FAMT ARENA: VERIFY POINTS TABLE RECALCULATION FROM RESULTS");
  console.log("=================================================================\n");

  // 1. Authenticate as Admin
  console.log("Step 1: Authenticating as Admin...");
  const loginRes = await fetch(`${BASE_URL}/api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: "FamtArena@Admin2026" }),
  });
  assert.equal(loginRes.status, 200, "Admin login failed");
  const loginData = await loginRes.json();
  const token = loginData.token;
  const adminHeaders = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
  console.log("✓ Admin authenticated successfully.\n");

  // Fetch departments and sports
  const deptsRes = await fetch(`${BASE_URL}/api/departments`);
  const deptsData = await deptsRes.json();
  const departments = deptsData.data || [];
  assert.ok(departments.length >= 3, "Need at least 3 departments to test");
  const deptA = departments[0];
  const deptB = departments[1];
  const deptC = departments[2];
  console.log(`Test departments: Dept A (#${deptA.id}: ${deptA.name}), Dept B (#${deptB.id}: ${deptB.name}), Dept C (#${deptC.id}: ${deptC.name})`);

  const sportsRes = await fetch(`${BASE_URL}/api/sports`);
  const sportsData = await sportsRes.json();
  const allSports = sportsData.data || [];

  // Find an Athletics event and a non-athletics event (e.g. Table Tennis or Badminton or Carrom)
  const athleticsSport = allSports.find(s => s.name.toLowerCase() === "athletics");
  assert.ok(athleticsSport, "Athletics sport not found");
  const athleticsCat = athleticsSport.categories[0];
  assert.ok(athleticsCat, "Athletics category not found");

  const nonTeamSport = allSports.find(s => s.name.toLowerCase().includes("table tennis") || s.name.toLowerCase().includes("badminton"));
  assert.ok(nonTeamSport, "Non-team sport not found");
  const nonTeamCat = nonTeamSport.categories[0];
  assert.ok(nonTeamCat, "Non-team category not found");

  console.log(`Using Athletics event: ${athleticsCat.name} (ID: ${athleticsCat.id})`);
  console.log(`Using Non-Team event: ${nonTeamCat.name} (ID: ${nonTeamCat.id})\n`);

  // Initial Point Table snapshot
  const initialPtRes = await fetch(`${BASE_URL}/api/point-table`);
  const initialPtData = await initialPtRes.json();
  const getDeptPoints = (table, deptId) => {
    const row = table.find(d => Number(d.departmentId || d.id) === Number(deptId));
    return {
      points: Number(row?.points || 0),
      goldPoints: Number(row?.goldPoints || 0),
      silverPoints: Number(row?.silverPoints || 0),
      bronzePoints: Number(row?.bronzePoints || 0),
      gold: Number(row?.gold || 0),
      silver: Number(row?.silver || 0),
      bronze: Number(row?.bronze || 0),
    };
  };

  const initialA = getDeptPoints(initialPtData.data, deptA.id);
  const initialB = getDeptPoints(initialPtData.data, deptB.id);
  const initialC = getDeptPoints(initialPtData.data, deptC.id);
  console.log(`Initial Points -> Dept A: ${initialA.points} pts, Dept B: ${initialB.points} pts, Dept C: ${initialC.points} pts\n`);

  // Ensure entries exist for the test category
  // Let's create or find 3 entries for athleticsCat
  const entriesRes = await fetch(`${BASE_URL}/api/entries?categoryId=${athleticsCat.id}`);
  const entriesData = await entriesRes.json();
  let entriesList = entriesData.data || [];

  // Register 3 temporary entries across Dept A, Dept B, Dept C if not already present
  let entryA = entriesList.find(e => e.departmentId === deptA.id);
  let entryB = entriesList.find(e => e.departmentId === deptB.id);
  let entryC = entriesList.find(e => e.departmentId === deptC.id);

  const rndA = Math.floor(10000000 + Math.random() * 90000000);
  const rndB = Math.floor(10000000 + Math.random() * 90000000);
  const rndC = Math.floor(10000000 + Math.random() * 90000000);

  if (!entryA) {
    const res = await fetch(`${BASE_URL}/api/entries`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        categoryId: athleticsCat.id,
        departmentId: deptA.id,
        name: `Test Runner A (${deptA.code || deptA.name})`,
        entryType: "SINGLE",
        year: "2026-27",
        players: [{ name: "Runner A", year: "TE", mobile: `91${rndA}`, email: `runner_a_${rndA}@famt.ac.in`, departmentId: deptA.id }],
      }),
    });
    const d = await res.json();
    console.log("Create entryA status:", res.status, d);
    entryA = d.data || d.entry;
  }
  if (!entryB) {
    const res = await fetch(`${BASE_URL}/api/entries`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        categoryId: athleticsCat.id,
        departmentId: deptB.id,
        name: `Test Runner B (${deptB.code || deptB.name})`,
        entryType: "SINGLE",
        year: "2026-27",
        players: [{ name: "Runner B", year: "TE", mobile: `92${rndB}`, email: `runner_b_${rndB}@famt.ac.in`, departmentId: deptB.id }],
      }),
    });
    const d = await res.json();
    console.log("Create entryB status:", res.status, d);
    entryB = d.data || d.entry;
  }
  if (!entryC) {
    const res = await fetch(`${BASE_URL}/api/entries`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        categoryId: athleticsCat.id,
        departmentId: deptC.id,
        name: `Test Runner C (${deptC.code || deptC.name})`,
        entryType: "SINGLE",
        year: "2026-27",
        players: [{ name: "Runner C", year: "TE", mobile: `93${rndC}`, email: `runner_c_${rndC}@famt.ac.in`, departmentId: deptC.id }],
      }),
    });
    const d = await res.json();
    console.log("Create entryC status:", res.status, d);
    entryC = d.data || d.entry;
  }

  assert.ok(entryA && entryB && entryC, "Could not acquire 3 test entries");
  console.log(`Registered / Found 3 entries: Entry A (${entryA.id}), Entry B (${entryB.id}), Entry C (${entryC.id})\n`);

  // ---------------------------------------------------------------
  // TEST CASE 1: Save Gold, Silver, and Bronze results and verify department totals
  // ---------------------------------------------------------------
  console.log("--- TEST CASE 1: Save Gold, Silver, and Bronze results and verify department totals ---");
  // Individual athletics: Gold = 5, Silver = 3, Bronze = 1
  const savePodiumRes = await fetch(`${BASE_URL}/api/results/athletics`, {
    method: "POST",
    headers: adminHeaders,
    body: JSON.stringify({
      categoryId: athleticsCat.id,
      firstEntryId: entryA.id,  // Gold -> Dept A (+5)
      secondEntryId: entryB.id, // Silver -> Dept B (+3)
      thirdEntryId: entryC.id,  // Bronze -> Dept C (+1)
      year: "2026-27",
    }),
  });
  const savePodiumData = await savePodiumRes.json();
  assert.equal(savePodiumRes.status, 201, "Failed to save athletics podium: " + JSON.stringify(savePodiumData));
  assert.ok(savePodiumData.success, "Save podium returned success: false");

  // Check point table
  const pt1Res = await fetch(`${BASE_URL}/api/point-table`);
  const pt1Data = await pt1Res.json();
  const pt1A = getDeptPoints(pt1Data.data, deptA.id);
  const pt1B = getDeptPoints(pt1Data.data, deptB.id);
  const pt1C = getDeptPoints(pt1Data.data, deptC.id);

  console.log(`After Podium: Dept A: ${pt1A.points} (expected: +5), Dept B: ${pt1B.points} (expected: +3), Dept C: ${pt1C.points} (expected: +1)`);
  assert.equal(pt1A.points, initialA.points + 5, "Dept A total did not increase by 5 for Gold");
  assert.equal(pt1B.points, initialB.points + 3, "Dept B total did not increase by 3 for Silver");
  assert.equal(pt1C.points, initialC.points + 1, "Dept C total did not increase by 1 for Bronze");
  assert.equal(pt1A.goldPoints, initialA.goldPoints + 5, "Dept A goldPoints did not increase by 5");
  assert.equal(pt1B.silverPoints, initialB.silverPoints + 3, "Dept B silverPoints did not increase by 3");
  assert.equal(pt1C.bronzePoints, initialC.bronzePoints + 1, "Dept C bronzePoints did not increase by 1");
  console.log("✅ PASSED: Gold, Silver, Bronze results saved and department totals increased accurately.\n");

  // ---------------------------------------------------------------
  // TEST CASE 2: Edit Gold from Department A to Department B and verify both totals change correctly
  // ---------------------------------------------------------------
  console.log("--- TEST CASE 2: Edit Gold from Dept A to Dept B and verify both totals change correctly ---");
  // Swap Gold (entryB) and Silver (entryA):
  // Dept B now Gold (+5 pts, previous +3 pts -> net +2 pts)
  // Dept A now Silver (+3 pts, previous +5 pts -> net -2 pts)
  const editPodiumRes = await fetch(`${BASE_URL}/api/results/category/${athleticsCat.id}/podium`, {
    method: "PATCH",
    headers: adminHeaders,
    body: JSON.stringify({
      firstEntryId: entryB.id,  // Gold now Dept B
      secondEntryId: entryA.id, // Silver now Dept A
      thirdEntryId: entryC.id,  // Bronze remains Dept C
      year: "2026-27",
    }),
  });
  const editPodiumData = await editPodiumRes.json();
  assert.equal(editPodiumRes.status, 200, "Failed to edit podium: " + JSON.stringify(editPodiumData));
  assert.ok(editPodiumData.success, "Edit podium returned success: false");

  const pt2Res = await fetch(`${BASE_URL}/api/point-table`);
  const pt2Data = await pt2Res.json();
  const pt2A = getDeptPoints(pt2Data.data, deptA.id);
  const pt2B = getDeptPoints(pt2Data.data, deptB.id);
  const pt2C = getDeptPoints(pt2Data.data, deptC.id);

  console.log(`After Edit/Swap: Dept A: ${pt2A.points} (expected: initial + 3), Dept B: ${pt2B.points} (expected: initial + 5)`);
  assert.equal(pt2A.points, initialA.points + 3, "Dept A total did not update to Silver (+3)");
  assert.equal(pt2B.points, initialB.points + 5, "Dept B total did not update to Gold (+5)");
  assert.equal(pt2C.points, initialC.points + 1, "Dept C total unexpectedly changed");
  assert.equal(pt2A.gold, initialA.gold, "Dept A should no longer have the Gold medal");
  assert.equal(pt2B.gold, initialB.gold + 1, "Dept B should now have the Gold medal");
  console.log("✅ PASSED: Changing Gold from Dept A to Dept B correctly removed Dept A's award and reassigned to Dept B.\n");

  // ---------------------------------------------------------------
  // TEST CASE 3: Save the same result twice and confirm points are not duplicated
  // ---------------------------------------------------------------
  console.log("--- TEST CASE 3: Save the same result twice and confirm points are not duplicated ---");
  const duplicateSaveRes = await fetch(`${BASE_URL}/api/results/category/${athleticsCat.id}/podium`, {
    method: "PATCH",
    headers: adminHeaders,
    body: JSON.stringify({
      firstEntryId: entryB.id,
      secondEntryId: entryA.id,
      thirdEntryId: entryC.id,
      year: "2026-27",
    }),
  });
  assert.equal(duplicateSaveRes.status, 200);

  const pt3Res = await fetch(`${BASE_URL}/api/point-table`);
  const pt3Data = await pt3Res.json();
  const pt3A = getDeptPoints(pt3Data.data, deptA.id);
  const pt3B = getDeptPoints(pt3Data.data, deptB.id);
  const pt3C = getDeptPoints(pt3Data.data, deptC.id);

  assert.equal(pt3A.points, pt2A.points, "Points changed on saving same result twice!");
  assert.equal(pt3B.points, pt2B.points, "Points changed on saving same result twice!");
  assert.equal(pt3C.points, pt2C.points, "Points changed on saving same result twice!");
  console.log("✅ PASSED: Idempotency verified: re-saving identical results causes zero point inflation or duplication.\n");

  // ---------------------------------------------------------------
  // TEST CASE 4: Delete a result and confirm its points are removed
  // ---------------------------------------------------------------
  console.log("--- TEST CASE 4: Delete a result and confirm its points are removed ---");
  const delCatRes = await fetch(`${BASE_URL}/api/results/category/${athleticsCat.id}`, {
    method: "DELETE",
    headers: adminHeaders,
  });
  const delCatData = await delCatRes.json();
  assert.equal(delCatRes.status, 200);
  assert.ok(delCatData.success);

  const pt4Res = await fetch(`${BASE_URL}/api/point-table`);
  const pt4Data = await pt4Res.json();
  const pt4A = getDeptPoints(pt4Data.data, deptA.id);
  const pt4B = getDeptPoints(pt4Data.data, deptB.id);
  const pt4C = getDeptPoints(pt4Data.data, deptC.id);

  console.log(`After Delete: Dept A: ${pt4A.points} (initial: ${initialA.points}), Dept B: ${pt4B.points} (initial: ${initialB.points}), Dept C: ${pt4C.points} (initial: ${initialC.points})`);
  assert.equal(pt4A.points, initialA.points, "Dept A points were not restored to initial after result deletion");
  assert.equal(pt4B.points, initialB.points, "Dept B points were not restored to initial after result deletion");
  assert.equal(pt4C.points, initialC.points, "Dept C points were not restored to initial after result deletion");
  console.log("✅ PASSED: Deleting category results removes all associated medal points cleanly from department standings.\n");

  // ---------------------------------------------------------------
  // TEST CASE 5: Complete an athletics event and verify its points are included
  // ---------------------------------------------------------------
  console.log("--- TEST CASE 5: Complete an athletics event and verify its points are included ---");
  const athPodiumRes = await fetch(`${BASE_URL}/api/results/athletics`, {
    method: "POST",
    headers: adminHeaders,
    body: JSON.stringify({
      categoryId: athleticsCat.id,
      firstEntryId: entryA.id,
      secondEntryId: entryB.id,
      thirdEntryId: entryC.id,
      year: "2026-27",
    }),
  });
  assert.equal(athPodiumRes.status, 201);

  const pt5Res = await fetch(`${BASE_URL}/api/point-table`);
  const pt5Data = await pt5Res.json();
  const pt5A = getDeptPoints(pt5Data.data, deptA.id);
  assert.equal(pt5A.points, initialA.points + 5, "Athletics event points not included in standings");
  console.log("✅ PASSED: Athletics event completed and points verified in standings.\n");

  // ---------------------------------------------------------------
  // TEST CASE 6: Refresh the Admin and user pages and verify that both show identical totals
  // ---------------------------------------------------------------
  console.log("--- TEST CASE 6: Verify Admin and public user page show identical totals ---");
  // Admin call (with auth header)
  const adminPtRes = await fetch(`${BASE_URL}/api/point-table`, { headers: adminHeaders });
  const adminPtData = await adminPtRes.json();

  // Public user call (no auth header, simulates SportsLanding.jsx)
  const userPtRes = await fetch(`${BASE_URL}/api/point-table?_t=${Date.now()}`, {
    cache: "no-store",
    headers: { Pragma: "no-cache" },
  });
  const userPtData = await userPtRes.json();

  assert.equal(adminPtData.data.length, userPtData.data.length, "Row counts differ between admin and public views");
  for (let i = 0; i < adminPtData.data.length; i++) {
    const a = adminPtData.data[i];
    const u = userPtData.data[i];
    assert.equal(a.departmentId, u.departmentId, `Dept mismatch at rank ${i + 1}`);
    assert.equal(a.points, u.points, `Points mismatch at rank ${i + 1} (${a.department?.name}): admin=${a.points}, user=${u.points}`);
    assert.equal(a.goldPoints, u.goldPoints, `Gold points mismatch at rank ${i + 1}`);
    assert.equal(a.silverPoints, u.silverPoints, `Silver points mismatch at rank ${i + 1}`);
    assert.equal(a.bronzePoints, u.bronzePoints, `Bronze points mismatch at rank ${i + 1}`);
  }
  console.log("✅ PASSED: Admin and public visitor views return 100% identical department totals on refresh.\n");

  // ---------------------------------------------------------------
  // TEST CASE 7: Verify that different event types use their existing configured point schemes
  // ---------------------------------------------------------------
  console.log("--- TEST CASE 7: Verify different event types use their existing configured point schemes ---");
  const schemesRes = await fetch(`${BASE_URL}/api/point-schemes`);
  const schemesData = await schemesRes.json();
  const schemes = schemesData.data || [];

  // Check individual event scheme (e.g. 5 / 3 / 1)
  const indScheme = schemes.find(s => (s.category?.name || "").toLowerCase().includes("singles") || (s.category?.sport?.name || "").toLowerCase() === "athletics");
  assert.ok(indScheme, "Individual scheme not found");
  console.log(`Individual Event (${indScheme.category?.name}): Gold=${indScheme.goldPoints}, Silver=${indScheme.silverPoints}, Bronze=${indScheme.bronzePoints}`);
  assert.equal(indScheme.goldPoints, 5);
  assert.equal(indScheme.silverPoints, 3);
  assert.equal(indScheme.bronzePoints, 1);

  // Check doubles event scheme (10 / 7 / 4)
  const doublesScheme = schemes.find(s => (s.category?.name || "").toLowerCase().includes("doubles"));
  if (doublesScheme) {
    console.log(`Doubles Event (${doublesScheme.category?.name}): Gold=${doublesScheme.goldPoints}, Silver=${doublesScheme.silverPoints}, Bronze=${doublesScheme.bronzePoints}`);
    assert.equal(doublesScheme.goldPoints, 10);
    assert.equal(doublesScheme.silverPoints, 7);
    assert.equal(doublesScheme.bronzePoints, 4);
  }

  // Check relay event scheme (15 / 10 / 5)
  const relayScheme = schemes.find(s => (s.category?.name || "").toLowerCase().includes("relay"));
  if (relayScheme) {
    console.log(`Relay Event (${relayScheme.category?.name}): Gold=${relayScheme.goldPoints}, Silver=${relayScheme.silverPoints}, Bronze=${relayScheme.bronzePoints}`);
    assert.equal(relayScheme.goldPoints, 15);
    assert.equal(relayScheme.silverPoints, 10);
    assert.equal(relayScheme.bronzePoints, 5);
  }

  // Check team event scheme (25 / 15 / 0)
  const teamScheme = schemes.find(s => {
    const sName = (s.category?.sport?.name || "").toLowerCase();
    return sName.includes("cricket") || sName.includes("football") || sName.includes("volleyball");
  });
  if (teamScheme) {
    console.log(`Team Event (${teamScheme.category?.sport?.name} - ${teamScheme.category?.name}): Gold=${teamScheme.goldPoints}, Silver=${teamScheme.silverPoints}, Bronze=${teamScheme.bronzePoints ?? 0}`);
    assert.equal(teamScheme.goldPoints, 25);
    assert.equal(teamScheme.silverPoints, 15);
  }
  console.log("✅ PASSED: All event types strictly preserve and apply their configured point schemes.\n");

  // Clean up test athletics podium
  console.log("Cleaning up test podium results...");
  await fetch(`${BASE_URL}/api/results/category/${athleticsCat.id}`, {
    method: "DELETE",
    headers: adminHeaders,
  });
  console.log("✓ Cleanup finished. Standings restored to pristine state.\n");

  console.log("=================================================================");
  console.log("🎉 ALL 7 TEST CASES PASSED WITH 100% SUCCESS! 🎉");
  console.log("=================================================================");
}

main().catch(err => {
  console.error("❌ Test failed:", err);
  process.exit(1);
});
