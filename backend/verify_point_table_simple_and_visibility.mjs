import http from "node:http";

function request(url, options = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const reqOptions = {
      hostname: parsed.hostname,
      port: parsed.port,
      path: parsed.pathname + parsed.search,
      method: options.method || "GET",
      headers: options.headers || {},
    };

    const req = http.request(reqOptions, (res) => {
      let data = "";
      res.on("data", (chunk) => (data += chunk));
      res.on("end", () => {
        try {
          const parsedData = data ? JSON.parse(data) : {};
          resolve({ status: res.statusCode, headers: res.headers, data: parsedData });
        } catch (e) {
          resolve({ status: res.statusCode, headers: res.headers, data });
        }
      });
    });

    req.on("error", reject);
    if (options.body) {
      req.write(typeof options.body === "string" ? options.body : JSON.stringify(options.body));
    }
    req.end();
  });
}

async function run() {
  console.log("=== FAMT ARENA: VERIFY POINT TABLE SIMPLE EDITING & PUBLIC VISIBILITY ===");

  const BASE_URL = "http://localhost:5000/api";

  // Login as admin to get valid token
  console.log("Logging into admin API...");
  const loginRes = await request(`${BASE_URL}/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: { password: process.env.ADMIN_PASSWORD || "FamtArena@Admin2026" },
  });
  if (loginRes.status !== 200 || !loginRes.data.token) {
    throw new Error("Admin login failed: " + JSON.stringify(loginRes.data));
  }
  const token = loginRes.data.token;
  console.log("Admin login successful. Received JWT token.");

  const ADMIN_HEADERS = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };

  // 1. PUBLIC VISIBILITY SETTINGS
  console.log("\n[1] Testing Public Visibility Settings...");
  const pubRes = await request(`${BASE_URL}/public-settings`);
  console.log("GET /api/public-settings status:", pubRes.status);
  if (pubRes.status !== 200 || !pubRes.data.success || !pubRes.data.settings) {
    throw new Error("Failed to get public settings: " + JSON.stringify(pubRes.data));
  }
  console.log("Current settings:", pubRes.data.settings);
  const originalSettings = { ...pubRes.data.settings };

  // Update visibility to hide pointTable and results
  console.log("Updating visibility settings to hide pointTable and results...");
  const updateRes = await request(`${BASE_URL}/admin/public-settings`, {
    method: "POST",
    headers: ADMIN_HEADERS,
    body: {
      settings: {
        ...originalSettings,
        pointTable: false,
        results: false,
      },
    },
  });
  console.log("Admin update status:", updateRes.status, updateRes.data.message);
  if (updateRes.status !== 200 || !updateRes.data.success) {
    throw new Error("Admin update failed: " + JSON.stringify(updateRes.data));
  }

  // Verify public endpoint reflects change immediately
  const verifyPubRes = await request(`${BASE_URL}/public-settings`);
  console.log("Verified public-settings pointTable:", verifyPubRes.data.settings.pointTable, "(Expected: false)");
  console.log("Verified public-settings results:", verifyPubRes.data.settings.results, "(Expected: false)");
  if (verifyPubRes.data.settings.pointTable !== false || verifyPubRes.data.settings.results !== false) {
    throw new Error("Public settings did not immediately reflect admin toggle!");
  }

  // Restore original settings
  console.log("Restoring original public visibility settings...");
  await request(`${BASE_URL}/admin/public-settings`, {
    method: "POST",
    headers: ADMIN_HEADERS,
    body: { settings: originalSettings },
  });
  const restoredPub = await request(`${BASE_URL}/public-settings`);
  console.log("Restored pointTable:", restoredPub.data.settings.pointTable, "(Expected: true)");

  // 2. POINT TABLE & DIRECT EDITING
  console.log("\n[2] Testing Department Point Table & Direct Point Total Editing...");
  const initialPointsRes = await request(`${BASE_URL}/point-table`);
  if (initialPointsRes.status !== 200 || !initialPointsRes.data.success) {
    throw new Error("Failed to fetch initial point table");
  }
  const initialTable = initialPointsRes.data.data || [];
  if (initialTable.length === 0) {
    console.log("Point table is empty. Running recalculate-points...");
    await request(`${BASE_URL}/admin/recalculate-points`, { method: "POST", headers: ADMIN_HEADERS });
  }

  const tableAfterCalc = (await request(`${BASE_URL}/point-table`)).data.data;
  const targetDept = tableAfterCalc[0];
  const deptId = targetDept.departmentId || targetDept.id;
  const originalTotal = Number(targetDept.points ?? targetDept.totalPoints ?? 0);
  const compPts = Number(targetDept.competitionPoints ?? (originalTotal - (targetDept.manualPoints || 0)));
  const origManual = Number(targetDept.manualPoints || 0);

  console.log(`Target Dept ID ${deptId} (${targetDept.department?.name || 'Dept'}):`);
  console.log(`  Initial Total: ${originalTotal} pts (Comp: ${compPts}, Manual: ${origManual})`);

  // Set target total directly to originalTotal + 15
  const newTargetTotal = originalTotal + 15;
  console.log(`Setting new target total to ${newTargetTotal} pts via mode: SET_TOTAL...`);
  const adjustRes = await request(`${BASE_URL}/point-table/adjust`, {
    method: "POST",
    headers: ADMIN_HEADERS,
    body: {
      departmentId: Number(deptId),
      points: newTargetTotal,
      mode: "SET_TOTAL",
      reason: "Automated test adjustment",
    },
  });
  console.log("Adjust response:", adjustRes.status, adjustRes.data.message);
  if (adjustRes.status !== 200 || !adjustRes.data.success) {
    throw new Error("Adjust request failed: " + JSON.stringify(adjustRes.data));
  }

  // Check new total in point table
  const tableAfterAdj = (await request(`${BASE_URL}/point-table`)).data.data;
  const updatedDept = tableAfterAdj.find((d) => (d.departmentId || d.id) === deptId);
  console.log(`Updated Total: ${updatedDept.points} pts (Comp: ${updatedDept.competitionPoints}, Manual: ${updatedDept.manualPoints})`);
  if (Number(updatedDept.points) !== newTargetTotal) {
    throw new Error(`Expected points to be ${newTargetTotal}, but got ${updatedDept.points}`);
  }
  if (Number(updatedDept.manualPoints) !== origManual + 15) {
    throw new Error(`Expected manualPoints to be ${origManual + 15}, but got ${updatedDept.manualPoints}`);
  }

  // 3. IDEMPOTENT PROTECTION: SAVING THE SAME VALUE AGAIN MUST NOT INCREASE TOTAL
  console.log("\n[3] Testing Idempotency (saving same total again must not increase total)...");
  const duplicateRes = await request(`${BASE_URL}/point-table/adjust`, {
    method: "POST",
    headers: ADMIN_HEADERS,
    body: {
      departmentId: Number(deptId),
      points: newTargetTotal,
      mode: "SET_TOTAL",
      reason: "Duplicate submission check",
    },
  });
  console.log("Duplicate adjust response:", duplicateRes.status, duplicateRes.data.message);
  const tableAfterDup = (await request(`${BASE_URL}/point-table`)).data.data;
  const deptAfterDup = tableAfterDup.find((d) => (d.departmentId || d.id) === deptId);
  console.log(`Total after duplicate save: ${deptAfterDup.points} pts (Expected: ${newTargetTotal})`);
  if (Number(deptAfterDup.points) !== newTargetTotal) {
    throw new Error(`Duplicate save modified total! Got ${deptAfterDup.points}, expected ${newTargetTotal}`);
  }

  // 4. CLEAN UP ADJUSTMENT TO RESTORE BASELINE
  console.log("\n[4] Restoring Department Point Baseline...");
  await request(`${BASE_URL}/point-table/adjust`, {
    method: "POST",
    headers: ADMIN_HEADERS,
    body: {
      departmentId: Number(deptId),
      points: originalTotal,
      mode: "SET_TOTAL",
      reason: "Restoring baseline post-test",
    },
  });
  const restoredTable = (await request(`${BASE_URL}/point-table`)).data.data;
  const finalDept = restoredTable.find((d) => (d.departmentId || d.id) === deptId);
  console.log(`Restored Total: ${finalDept.points} pts (Expected: ${originalTotal})`);
  if (Number(finalDept.points) !== originalTotal) {
    throw new Error(`Failed to restore original total: ${finalDept.points} vs ${originalTotal}`);
  }

  // 5. MATCH RESULT CORRECTION ENDPOINT
  console.log("\n[5] Testing Match Result Correction endpoint...");
  const matchesRes = await request(`${BASE_URL}/matches`);
  const allMatches = matchesRes.data.data || [];
  const completedMatch = allMatches.find((m) => m.status === "COMPLETED" && m.winnerEntryId);

  if (completedMatch) {
    console.log(`Found completed match #${completedMatch.id}: Winner Entry #${completedMatch.winnerEntryId}`);
    const correctRes = await request(`${BASE_URL}/matches/${completedMatch.id}/correct-result`, {
      method: "POST",
      headers: ADMIN_HEADERS,
      body: {
        winnerEntryId: completedMatch.winnerEntryId,
        scoreA: completedMatch.score?.scoreA || "21",
        scoreB: completedMatch.score?.scoreB || "18",
        detail: "Test result correction verification",
        reason: "Audit test result correction",
      },
    });
    console.log("Correction response:", correctRes.status, correctRes.data.message);
    if (correctRes.status !== 200 || !correctRes.data.success) {
      throw new Error("Match correction failed: " + JSON.stringify(correctRes.data));
    }
  } else {
    console.log("No completed match with winner currently available to test correction endpoint (acceptable).");
  }

  console.log("\n✅ ALL TESTS PASSED SUCCESSFULLY!");
}

run().catch((err) => {
  console.error("\n❌ TEST SUITE FAILED:", err);
  process.exit(1);
});
