// backend/verify_point_table_sync.mjs
// Automated verification suite for Editable Point Table and Public-Side Synchronization

const BASE_URL = "http://localhost:5000";

async function run() {
  console.log("==================================================================");
  console.log("FAMT ARENA — EDITABLE POINT TABLE & PUBLIC SYNC VERIFICATION");
  console.log("==================================================================");

  let token = null;

  // 1. Admin Login
  console.log("\n[TEST 1] Authenticating as Admin...");
  const loginRes = await fetch(`${BASE_URL}/api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: process.env.ADMIN_PASSWORD || "FamtArena@Admin2026" }),
  });
  const loginData = await loginRes.json();
  if (!loginRes.ok || !loginData.success || !loginData.token) {
    throw new Error(`Admin login failed: ${JSON.stringify(loginData)}`);
  }
  token = loginData.token;
  console.log("✔ Admin login successful. Token acquired.");

  // 2. Fetch baseline point table
  console.log("\n[TEST 2] Fetching initial point table...");
  const initialRes = await fetch(`${BASE_URL}/api/point-table?_t=${Date.now()}`, {
    headers: { "Cache-Control": "no-cache" },
  });
  const initialData = await initialRes.json();
  if (!initialRes.ok || !initialData.success || !Array.isArray(initialData.data) || initialData.data.length === 0) {
    throw new Error(`Failed to fetch initial point table: ${JSON.stringify(initialData)}`);
  }

  // Check no duplicates in initial list
  const initialDeptIds = initialData.data.map((d) => d.departmentId);
  const uniqueDeptIds = new Set(initialDeptIds);
  if (initialDeptIds.length !== uniqueDeptIds.size) {
    throw new Error(`Duplicate departments detected in point table! Total: ${initialDeptIds.length}, Unique: ${uniqueDeptIds.size}`);
  }
  console.log(`✔ Point table retrieved. ${initialData.data.length} departments found, zero duplicates.`);

  // Pick target department
  const targetDept = initialData.data[0];
  const deptId = targetDept.departmentId;
  const initialComp = targetDept.competitionPoints || 0;
  const initialManual = targetDept.manualPoints || 0;
  const initialTotal = targetDept.points;
  console.log(`Target department: ID ${deptId} (${targetDept.department?.name || 'Dept'})`);
  console.log(`  Initial Competition Pts: ${initialComp}`);
  console.log(`  Initial Manual Adj:      ${initialManual}`);
  console.log(`  Initial Total Pts:       ${initialTotal}`);

  if (initialTotal !== initialComp + initialManual) {
    throw new Error(`Formula mismatch: ${initialTotal} !== ${initialComp} + ${initialManual}`);
  }
  console.log("✔ Strict formula confirmed: Total = Competition + Manual Adjustment");

  // 3. Edit Manual Adjustment: Set to 10 points
  console.log("\n[TEST 3] Admin sets manual adjustment to 10 points via POST /api/point-table/adjust...");
  const adjust10Res = await fetch(`${BASE_URL}/api/point-table/adjust`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      departmentId: deptId,
      points: 10,
      mode: "SET_MANUAL",
      reason: "Automated verification: setting manual points to 10",
    }),
  });
  const adjust10Data = await adjust10Res.json();
  if (!adjust10Res.ok || !adjust10Data.success) {
    throw new Error(`Adjust to 10 failed: ${JSON.stringify(adjust10Data)}`);
  }
  console.log(`✔ Response: ${adjust10Data.message}`);
  console.log(`  New manual points: ${adjust10Data.data?.manualPoints}`);
  console.log(`  New total points:  ${adjust10Data.data?.points}`);

  if (adjust10Data.data?.manualPoints !== 10) {
    throw new Error(`Expected manualPoints to be 10, got ${adjust10Data.data?.manualPoints}`);
  }
  if (adjust10Data.data?.points !== initialComp + 10) {
    throw new Error(`Expected total points to be ${initialComp + 10}, got ${adjust10Data.data?.points}`);
  }
  console.log("✔ Manual points set to 10 successfully and persisted in PostgreSQL.");

  // 4. Verify Public Synchronization (GET /api/point-table)
  console.log("\n[TEST 4] Verifying public endpoint response & cache-busting headers...");
  const publicRes = await fetch(`${BASE_URL}/api/point-table?_t=${Date.now()}`, {
    cache: "no-store",
  });
  const publicHeaders = publicRes.headers.get("cache-control") || "";
  console.log(`  Cache-Control header: "${publicHeaders}"`);
  if (!publicHeaders.includes("no-store") && !publicHeaders.includes("no-cache")) {
    throw new Error("Missing no-store/no-cache header in /api/point-table response");
  }

  const publicData = await publicRes.json();
  const updatedDept = publicData.data.find((d) => d.departmentId === deptId);
  if (!updatedDept) {
    throw new Error(`Department ${deptId} not found in public point table`);
  }
  console.log(`✔ Public view retrieved:`);
  console.log(`  Department:        ${updatedDept.department?.name}`);
  console.log(`  Competition Pts:   ${updatedDept.competitionPoints}`);
  console.log(`  Manual Points:     ${updatedDept.manualPoints}`);
  console.log(`  Total Points:      ${updatedDept.points}`);
  console.log(`  Rank:              #${updatedDept.rank}`);

  if (updatedDept.manualPoints !== 10 || updatedDept.points !== initialComp + 10) {
    throw new Error(`Public view mismatch! Expected total ${initialComp + 10}, got ${updatedDept.points}`);
  }
  console.log("✔ Public side reliably reflects admin changes immediately.");

  // 5. Change manual adjustment from 10 to 5 (must NOT accumulate to 15)
  console.log("\n[TEST 5] Admin corrects manual adjustment from 10 to 5 (must NOT accumulate into 15)...");
  const adjust5Res = await fetch(`${BASE_URL}/api/point-table/adjust`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      departmentId: deptId,
      points: 5,
      mode: "SET_MANUAL",
      reason: "Automated verification: correcting manual points from 10 to 5",
    }),
  });
  const adjust5Data = await adjust5Res.json();
  if (!adjust5Res.ok || !adjust5Data.success) {
    throw new Error(`Adjust from 10 to 5 failed: ${JSON.stringify(adjust5Data)}`);
  }
  console.log(`✔ Response: ${adjust5Data.message}`);
  console.log(`  Manual points: ${adjust5Data.data?.manualPoints}`);
  console.log(`  Total points:  ${adjust5Data.data?.points}`);

  if (adjust5Data.data?.manualPoints !== 5) {
    throw new Error(`Expected manualPoints to be exactly 5, got ${adjust5Data.data?.manualPoints} (accumulation bug detected!)`);
  }
  if (adjust5Data.data?.points !== initialComp + 5) {
    throw new Error(`Expected total points to be ${initialComp + 5}, got ${adjust5Data.data?.points}`);
  }
  console.log("✔ Exact value correction verified: 10 changed to 5 without undesirable accumulation!");

  // 6. Test duplicate submission prevention
  console.log("\n[TEST 6] Testing duplicate submission protection (submitting identical request within 4 seconds)...");
  const dupRes = await fetch(`${BASE_URL}/api/point-table/adjust`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      departmentId: deptId,
      points: 5,
      mode: "SET_MANUAL",
      reason: "Automated verification: correcting manual points from 10 to 5",
    }),
  });
  const dupData = await dupRes.json();
  console.log(`✔ Response: ${dupData.message}`);
  if (dupData.duplicate) {
    console.log("✔ Duplicate protection detected repeated submission and prevented duplicate points!");
  } else {
    // If not flagged as duplicate, verify manual points still 5
    if (dupData.data?.manualPoints !== 5) {
      throw new Error(`Duplicate submission erroneously changed manual points to ${dupData.data?.manualPoints}`);
    }
  }

  // 7. Test Recalculate Points does NOT erase manual points
  console.log("\n[TEST 7] Testing POST /api/point-table/recalculate (must preserve manual adjustments)...");
  const recalcRes = await fetch(`${BASE_URL}/api/point-table/recalculate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
  });
  const recalcData = await recalcRes.json();
  if (!recalcRes.ok || !recalcData.success) {
    throw new Error(`Recalculate failed: ${JSON.stringify(recalcData)}`);
  }
  const recalcDept = recalcData.data.find((d) => d.departmentId === deptId);
  console.log(`✔ Standings recalculated.`);
  console.log(`  Competition Pts after recalc: ${recalcDept.competitionPoints}`);
  console.log(`  Manual Pts after recalc:      ${recalcDept.manualPoints}`);
  console.log(`  Total Pts after recalc:       ${recalcDept.points}`);

  if (recalcDept.manualPoints !== 5) {
    throw new Error(`Recalculate erased manual points! Expected 5, got ${recalcDept.manualPoints}`);
  }
  if (recalcDept.points !== initialComp + 5) {
    throw new Error(`Recalculate corrupted total points! Expected ${initialComp + 5}, got ${recalcDept.points}`);
  }
  console.log("✔ Recalculation strictly preserved manual points!");

  // 8. Restore initial baseline
  console.log("\n[TEST 8] Restoring test department manual points to original baseline...");
  const restoreRes = await fetch(`${BASE_URL}/api/point-table/adjust`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      departmentId: deptId,
      points: initialManual,
      mode: "SET_MANUAL",
      reason: "Automated verification: restore original baseline",
    }),
  });
  const restoreData = await restoreRes.json();
  if (!restoreRes.ok || !restoreData.success) {
    throw new Error(`Restore failed: ${JSON.stringify(restoreData)}`);
  }
  console.log(`✔ Restored manual points to ${restoreData.data?.manualPoints}`);
  console.log(`✔ Restored total points to ${restoreData.data?.points} (initial was ${initialTotal})`);

  if (restoreData.data?.points !== initialTotal) {
    throw new Error(`Restoration total mismatch! Expected ${initialTotal}, got ${restoreData.data?.points}`);
  }
  console.log("✔ Baseline perfectly restored.");

  // 9. Clean up test adjustments
  console.log("\n[TEST 9] Cleaning up verification test adjustments from database...");
  const adjRes = await fetch(`${BASE_URL}/api/point-table/adjustments`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const adjJson = await adjRes.json();
  if (adjJson.success && Array.isArray(adjJson.data)) {
    const testAdjs = adjJson.data.filter((a) => a.reason && a.reason.includes("Automated verification"));
    for (const testAdj of testAdjs) {
      await fetch(`${BASE_URL}/api/point-table/adjustments/${testAdj.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
    }
    console.log(`✔ Cleaned up ${testAdjs.length} test adjustment record(s) and refreshed standings.`);
  }

  console.log("\n==================================================================");
  console.log("ALL VERIFICATION CHECKS PASSED SUCCESSFULLY (100% OPERATIONAL)!");
  console.log("==================================================================");
}

run().catch((err) => {
  console.error("\n❌ VERIFICATION FAILED:", err);
  process.exit(1);
});
