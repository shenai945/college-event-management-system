import { useEffect, useState, useMemo } from "react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import "./SportsAdmin.css";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

function Admin() {
  // -------------------------------------------------------------
  // AUTHENTICATION & SESSION STATE
  // -------------------------------------------------------------
  const [password, setPassword] = useState("");
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [adminRole, setAdminRole] = useState("admin");
  const [activeTab, setActiveTab] = useState("dashboard");

  // -------------------------------------------------------------
  // CORE SPORTS DATA
  // -------------------------------------------------------------
  const [sports, setSports] = useState([]);
  const [entries, setEntries] = useState([]);
  const [matches, setMatches] = useState([]);
  const [liveMatches, setLiveMatches] = useState([]);
  const [pointTable, setPointTable] = useState([]);
  const [results, setResults] = useState([]);
  const [departments, setDepartments] = useState([]);

  // -------------------------------------------------------------
  // UI STATUS & FEEDBACK
  // -------------------------------------------------------------
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // -------------------------------------------------------------
  // REGISTRATIONS TAB STATE
  // -------------------------------------------------------------
  const [selectedRegSport, setSelectedRegSport] = useState("");
  const [selectedRegCategory, setSelectedRegCategory] = useState("");
  const [regSearchTerm, setRegSearchTerm] = useState("");
  const [regActionLoading, setRegActionLoading] = useState(false);

  // -------------------------------------------------------------
  // TOURNAMENT TAB STATE (COMBINED DRAW & MATCHES)
  // -------------------------------------------------------------
  const [selectedTournamentSport, setSelectedTournamentSport] = useState("");
  const [selectedTournamentCategory, setSelectedTournamentCategory] = useState("");
  const [currentDraw, setCurrentDraw] = useState(null);
  const [drawLoading, setDrawLoading] = useState(false);
  const [selectedRoundNo, setSelectedRoundNo] = useState(1);

  // Manage Match Modal
  const [managingMatch, setManagingMatch] = useState(null);
  const [matchScoreA, setMatchScoreA] = useState("");
  const [matchScoreB, setMatchScoreB] = useState("");
  const [matchDetail, setMatchDetail] = useState("");
  const [matchWinnerId, setMatchWinnerId] = useState("");
  const [matchActionLoading, setMatchActionLoading] = useState(false);

  // Reset Category Modal
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetPreview, setResetPreview] = useState(null);
  const [preserveRegistrations, setPreserveRegistrations] = useState(true);
  const [resetReason, setResetReason] = useState("");
  const [resetLoading, setResetLoading] = useState(false);

  // -------------------------------------------------------------
  // RESULTS & POINTS TAB STATE
  // -------------------------------------------------------------
  const [breakdownModalOpen, setBreakdownModalOpen] = useState(false);
  const [selectedBreakdownDept, setSelectedBreakdownDept] = useState(null);
  const [breakdownLoading, setBreakdownLoading] = useState(false);
  const [athleticsSportId, setAthleticsSportId] = useState("");
  const [athleticsCategoryId, setAthleticsCategoryId] = useState("");
  const [athleticsGoldId, setAthleticsGoldId] = useState("");
  const [athleticsSilverId, setAthleticsSilverId] = useState("");
  const [athleticsBronzeId, setAthleticsBronzeId] = useState("");
  const [athleticsSubmitting, setAthleticsSubmitting] = useState(false);

  // -------------------------------------------------------------
  // SETTINGS TAB STATE (AUDIT LOGS & MANUAL ADJUSTMENT)
  // -------------------------------------------------------------
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditFilter, setAuditFilter] = useState("ALL");
  const [adjustDeptId, setAdjustDeptId] = useState("");
  const [adjustDelta, setAdjustDelta] = useState("");
  const [adjustReason, setAdjustReason] = useState("");
  const [adjustLoading, setAdjustLoading] = useState(false);

  // =============================================================
  // AUTHENTICATED FETCH WRAPPER
  // =============================================================
  const adminFetch = async (url, options = {}) => {
    const token = sessionStorage.getItem("famt_admin_token");
    const headers = {
      ...(options.headers || {}),
    };
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }

    const res = await fetch(url, {
      ...options,
      headers,
    });

    if (res.status === 401 || res.status === 403) {
      sessionStorage.removeItem("famt_admin_token");
      setIsAuthenticated(false);
      setError("Session expired or unauthorized. Please log in again.");
      throw new Error("Unauthorized. Please log in again.");
    }

    return res;
  };

  // =============================================================
  // LOGIN & AUTHENTICATION HANDLERS
  // =============================================================
  const handleLogin = async (e) => {
    e.preventDefault();
    if (!password.trim()) {
      setError("Please enter the admin password");
      return;
    }

    try {
      setLoading(true);
      setError("");

      const response = await fetch(`${API_URL}/admin/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: password.trim() }),
      });

      const data = await response.json();
      if (!response.ok || !data.success || !data.token) {
        throw new Error(data.message || "Invalid admin password");
      }

      sessionStorage.setItem("famt_admin_token", data.token);
      setIsAuthenticated(true);
      setAdminRole(data.admin?.role || "admin");
      setPassword("");
    } catch (err) {
      setError(err.message || "Failed to log in");
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem("famt_admin_token");
    setIsAuthenticated(false);
    setActiveTab("dashboard");
    setMessage("");
    setError("");
  };

  // Check existing session
  useEffect(() => {
    const token = sessionStorage.getItem("famt_admin_token");
    if (!token) {
      setIsAuthenticated(false);
      return;
    }

    fetch(`${API_URL}/admin/verify`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.admin) {
          setIsAuthenticated(true);
          setAdminRole(data.admin.role || "admin");
        } else {
          sessionStorage.removeItem("famt_admin_token");
          setIsAuthenticated(false);
        }
      })
      .catch(() => {
        sessionStorage.removeItem("famt_admin_token");
        setIsAuthenticated(false);
      });
  }, []);

  // =============================================================
  // CORE DATA FETCHING
  // =============================================================
  const fetchAdminData = async () => {
    setLoading(true);
    try {
      const [sportsRes, entriesRes, matchesRes, liveRes, pointsRes, resultsRes, deptsRes] =
        await Promise.all([
          adminFetch(`${API_URL}/sports`),
          adminFetch(`${API_URL}/entries`),
          adminFetch(`${API_URL}/matches`),
          adminFetch(`${API_URL}/matches/live`).catch(() => ({ ok: false })),
          adminFetch(`${API_URL}/point-table`),
          adminFetch(`${API_URL}/results`),
          adminFetch(`${API_URL}/departments`).catch(() => ({ ok: false })),
        ]);

      const sportsJson = await sportsRes.json();
      const entriesJson = await entriesRes.json();
      const matchesJson = await matchesRes.json();
      const pointsJson = await pointsRes.json();
      const resultsJson = await resultsRes.json();

      if (sportsJson.success) setSports(sportsJson.data || []);
      if (entriesJson.success) setEntries(entriesJson.data || []);
      if (matchesJson.success) setMatches(matchesJson.data || []);
      if (pointsJson.success) setPointTable(pointsJson.data || []);
      if (resultsJson.success) setResults(resultsJson.data || []);

      if (liveRes.ok) {
        const liveJson = await liveRes.json();
        if (liveJson.success) setLiveMatches(liveJson.data || []);
      }
      if (deptsRes.ok) {
        const deptsJson = await deptsRes.json();
        if (deptsJson.success) setDepartments(deptsJson.data || []);
      }
    } catch (err) {
      console.error("Fetch data error:", err);
      setError("Unable to connect to Sports backend. Ensure the backend is active.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAuthenticated) {
      fetchAdminData();
    }
  }, [isAuthenticated]);

  // Set default tournament & registration dropdowns when sports load
  useEffect(() => {
    if (sports.length > 0) {
      if (!selectedRegSport) {
        setSelectedRegSport(String(sports[0].id));
      }
      if (!selectedTournamentSport) {
        setSelectedTournamentSport(String(sports[0].id));
      }
    }
  }, [sports]);

  // Set default category when sport changes
  useEffect(() => {
    const s = sports.find((sp) => String(sp.id) === String(selectedRegSport));
    if (s && s.categories && s.categories.length > 0) {
      if (!selectedRegCategory || !s.categories.some((c) => String(c.id) === String(selectedRegCategory))) {
        setSelectedRegCategory(String(s.categories[0].id));
      }
    } else {
      setSelectedRegCategory("");
    }
  }, [selectedRegSport, sports]);

  useEffect(() => {
    const s = sports.find((sp) => String(sp.id) === String(selectedTournamentSport));
    if (s && s.categories && s.categories.length > 0) {
      if (!selectedTournamentCategory || !s.categories.some((c) => String(c.id) === String(selectedTournamentCategory))) {
        setSelectedTournamentCategory(String(s.categories[0].id));
      }
    } else {
      setSelectedTournamentCategory("");
    }
  }, [selectedTournamentSport, sports]);

  // =============================================================
  // TOURNAMENT DRAW FETCHING
  // =============================================================
  const fetchCategoryDraw = async (categoryId) => {
    if (!categoryId) {
      setCurrentDraw(null);
      return;
    }
    setDrawLoading(true);
    try {
      const res = await adminFetch(`${API_URL}/categories/${categoryId}/draw`);
      const data = await res.json();
      if (data.success) {
        setCurrentDraw(data.data);
        if (data.data?.rounds && data.data.rounds.length > 0) {
          // Default to latest active or first round
          setSelectedRoundNo(data.data.rounds[0].roundNo);
        }
      } else {
        setCurrentDraw(null);
      }
    } catch (err) {
      console.error("Fetch draw error:", err);
      setCurrentDraw(null);
    } finally {
      setDrawLoading(false);
    }
  };

  useEffect(() => {
    if (selectedTournamentCategory && activeTab === "tournament") {
      fetchCategoryDraw(selectedTournamentCategory);
    }
  }, [selectedTournamentCategory, activeTab]);

  // Fetch audit logs when entering settings tab
  const fetchAuditLogs = async () => {
    setAuditLoading(true);
    try {
      const res = await adminFetch(`${API_URL}/admin/audit-logs?limit=50`);
      const data = await res.json();
      if (data.success) {
        setAuditLogs(data.data || []);
      }
    } catch (err) {
      console.error("Audit log error:", err);
    } finally {
      setAuditLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === "settings" && isAuthenticated) {
      fetchAuditLogs();
    }
  }, [activeTab, isAuthenticated]);

  // =============================================================
  // COMPUTED ENTITIES & HELPERS
  // =============================================================
  const getEntryName = (entry, entryId, fallback = "BYE") => {
    if (!entry) return entryId ? `Entry #${entryId}` : fallback;
    return entry.name || entry.teamName || entry.playerName || entry.department?.name || `Entry #${entry.id}`;
  };

  const getEntryDept = (entry) => {
    if (!entry) return "";
    return entry.department?.name || entry.departmentName || "";
  };

  const getMobileNumber = (entry) => {
    return entry?.mobileNo || entry?.mobile || entry?.phone || entry?.captain?.mobileNo || "-";
  };

  const getEmail = (entry) => {
    return entry?.email || entry?.emailId || entry?.captain?.email || "-";
  };

  const activeCategoryForReg = useMemo(() => {
    for (const sp of sports) {
      for (const cat of sp.categories || []) {
        if (String(cat.id) === String(selectedRegCategory)) {
          return cat;
        }
      }
    }
    return null;
  }, [sports, selectedRegCategory]);

  const activeCategoryForTournament = useMemo(() => {
    for (const sp of sports) {
      for (const cat of sp.categories || []) {
        if (String(cat.id) === String(selectedTournamentCategory)) {
          return cat;
        }
      }
    }
    return null;
  }, [sports, selectedTournamentCategory]);

  const filteredRegistrations = useMemo(() => {
    return entries.filter((entry) => {
      const catId = entry.category?.id || entry.categoryId;
      const spId = entry.category?.sport?.id || entry.sportId;

      const matchesSport = !selectedRegSport || String(spId) === String(selectedRegSport);
      const matchesCategory = !selectedRegCategory || String(catId) === String(selectedRegCategory);
      const matchesSearch =
        !regSearchTerm.trim() ||
        (entry.name && entry.name.toLowerCase().includes(regSearchTerm.toLowerCase())) ||
        (entry.department?.name && entry.department.name.toLowerCase().includes(regSearchTerm.toLowerCase())) ||
        (entry.entryType && entry.entryType.toLowerCase().includes(regSearchTerm.toLowerCase()));

      return matchesSport && matchesCategory && matchesSearch;
    });
  }, [entries, selectedRegSport, selectedRegCategory, regSearchTerm]);

  // =============================================================
  // 1. REGISTRATIONS CONTROLS (OPEN / CLOSE / EXPORT)
  // =============================================================
  const handleToggleRegistration = async (openState) => {
    if (!selectedRegCategory) {
      setError("Please select a category first.");
      return;
    }

    const catName = activeCategoryForReg?.name || "this category";
    const actionLabel = openState ? "OPEN" : "CLOSE";
    const confirmPrompt = window.confirm(
      `Are you sure you want to ${actionLabel} registrations for ${catName}?`
    );
    if (!confirmPrompt) return;

    setRegActionLoading(true);
    setMessage("");
    setError("");

    try {
      const endpoint = openState
        ? `${API_URL}/categories/${selectedRegCategory}/registration/open`
        : `${API_URL}/categories/${selectedRegCategory}/registration/close`;

      const res = await adminFetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason: `Registration ${openState ? "opened" : "closed"} via simplified Sports Admin`,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || `Failed to ${actionLabel.toLowerCase()} registration`);
      }

      setMessage(`Registration successfully ${openState ? "opened" : "closed"} for ${catName}!`);
      await fetchAdminData();
    } catch (err) {
      setError(err.message || "Failed to update registration status");
    } finally {
      setRegActionLoading(false);
    }
  };

  // Export Registrations PDF
  const downloadRegistrationsPDF = () => {
    if (!filteredRegistrations.length) {
      setError("No registrations found for this filter.");
      return;
    }

    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const spName = sports.find((s) => String(s.id) === String(selectedRegSport))?.name || "Sport";
    const catName = activeCategoryForReg?.name || "Category";

    doc.setFontSize(18);
    doc.setFont("helvetica", "bold");
    doc.text("FAMT ARENA — SPORTS REGISTRATIONS", 14, 15);

    doc.setFontSize(11);
    doc.setFont("helvetica", "normal");
    doc.text(`Sport: ${spName} | Category: ${catName} | Total: ${filteredRegistrations.length}`, 14, 23);
    doc.text(`Generated: ${new Date().toLocaleString("en-IN")}`, 14, 30);

    const rows = filteredRegistrations.map((e, idx) => [
      idx + 1,
      e.name || e.playerName || e.teamName || `Entry #${e.id}`,
      e.department?.name || e.departmentName || "-",
      e.entryType || "INDIVIDUAL",
      getMobileNumber(e),
      getEmail(e),
      e.status || "CONFIRMED",
    ]);

    autoTable(doc, {
      startY: 36,
      head: [["#", "Participant / Team", "Department", "Entry Type", "Mobile", "Email", "Status"]],
      body: rows,
      theme: "grid",
      styles: { fontSize: 8, cellPadding: 2.5 },
      headStyles: { fillColor: [230, 57, 70], textColor: [255, 255, 255], fontStyle: "bold" },
    });

    doc.save(`FAMT_Arena_Registrations_${spName}_${catName}.pdf`);
    setMessage("Registrations PDF downloaded successfully.");
  };

  // Export Registrations CSV
  const downloadRegistrationsCSV = () => {
    if (!filteredRegistrations.length) {
      setError("No registrations found to export.");
      return;
    }

    const headers = ["Index,Participant Name,Department,Entry Type,Mobile,Email,Status,Registration Date"];
    const rows = filteredRegistrations.map((e, idx) => {
      const name = `"${(e.name || e.teamName || `Entry #${e.id}`).replace(/"/g, '""')}"`;
      const dept = `"${(e.department?.name || e.departmentName || "").replace(/"/g, '""')}"`;
      const type = `"${(e.entryType || "").replace(/"/g, '""')}"`;
      const mob = `"${getMobileNumber(e)}"`;
      const em = `"${getEmail(e)}"`;
      const st = `"${e.status || "CONFIRMED"}"`;
      const date = `"${new Date(e.createdAt || Date.now()).toLocaleDateString()}"`;
      return [idx + 1, name, dept, type, mob, em, st, date].join(",");
    });

    const csvContent = "data:text/csv;charset=utf-8," + [headers, ...rows].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `FAMT_Registrations_${selectedRegSport}_${selectedRegCategory}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setMessage("Registrations CSV exported successfully.");
  };

  // =============================================================
  // 2. TOURNAMENT WORKFLOW (DRAWS, MATCHES, ROUND ADVANCEMENT)
  // =============================================================
  const handleGenerateDraw = async () => {
    if (!currentDraw?.id) {
      setError("No active draw entity found for this category.");
      return;
    }

    const catName = activeCategoryForTournament?.name || "this category";
    const confirmGen = window.confirm(
      `Generate automatic knockout draw for ${catName}? This will pair all registered participants into Round 1.`
    );
    if (!confirmGen) return;

    setDrawLoading(true);
    setMessage("");
    setError("");

    try {
      const res = await adminFetch(`${API_URL}/draws/${currentDraw.id}/generate`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to generate draw");
      }

      setMessage(`Knockout draw generated successfully for ${catName}!`);
      await fetchCategoryDraw(selectedTournamentCategory);
      await fetchAdminData();
    } catch (err) {
      setError(err.message || "Failed to generate draw");
    } finally {
      setDrawLoading(false);
    }
  };

  // Export Draw PDF
  const downloadDrawPDF = () => {
    if (!currentDraw || !currentDraw.rounds || currentDraw.rounds.length === 0) {
      setError("No draw rounds available to download.");
      return;
    }

    const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const spName = sports.find((s) => String(s.id) === String(selectedTournamentSport))?.name || "Sport";
    const catName = activeCategoryForTournament?.name || "Category";

    pdf.setFontSize(18);
    pdf.setFont("helvetica", "bold");
    pdf.text("FAMT ARENA — TOURNAMENT DRAW", 14, 15);

    pdf.setFontSize(11);
    pdf.setFont("helvetica", "normal");
    pdf.text(`Sport: ${spName} | Category: ${catName} | Status: ${currentDraw.status || "ACTIVE"}`, 14, 23);
    pdf.text(`Generated: ${new Date().toLocaleString("en-IN")}`, 14, 30);

    let currentY = 36;
    currentDraw.rounds.forEach((round) => {
      const roundMatches = round.matches || [];
      if (roundMatches.length === 0) return;

      if (currentY > 170) {
        pdf.addPage();
        currentY = 20;
      }

      pdf.setFontSize(12);
      pdf.setFont("helvetica", "bold");
      pdf.text(round.name || `Round ${round.roundNo}`, 14, currentY);
      currentY += 4;

      const rows = roundMatches.map((m, idx) => [
        idx + 1,
        `Match #${m.id}`,
        `${getEntryName(m.entryA, m.entryAId)} (${getEntryDept(m.entryA)})`,
        "VS",
        `${getEntryName(m.entryB, m.entryBId)} (${getEntryDept(m.entryB)})`,
        m.score ? `${m.score.scoreA ?? "-"} - ${m.score.scoreB ?? "-"}` : "-",
        m.status || "UPCOMING",
      ]);

      autoTable(pdf, {
        startY: currentY,
        head: [["#", "Match", "Participant A", "", "Participant B", "Score", "Status"]],
        body: rows,
        theme: "grid",
        styles: { fontSize: 8, cellPadding: 2 },
        headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255] },
      });

      currentY = pdf.lastAutoTable.finalY + 12;
    });

    pdf.save(`FAMT_Arena_Draw_${spName}_${catName}.pdf`);
    setMessage("Tournament draw PDF downloaded successfully.");
  };

  // Export Draw CSV
  const downloadDrawCSV = () => {
    if (!currentDraw?.rounds?.length) {
      setError("No draw matches available to export.");
      return;
    }

    const headers = ["Round,Match ID,Participant A,Dept A,Participant B,Dept B,Score,Status,Winner"];
    const rows = [];

    currentDraw.rounds.forEach((round) => {
      (round.matches || []).forEach((m) => {
        const rName = `"${round.name || `Round ${round.roundNo}`}"`;
        const mId = m.id;
        const nameA = `"${getEntryName(m.entryA, m.entryAId).replace(/"/g, '""')}"`;
        const deptA = `"${getEntryDept(m.entryA).replace(/"/g, '""')}"`;
        const nameB = `"${getEntryName(m.entryB, m.entryBId).replace(/"/g, '""')}"`;
        const deptB = `"${getEntryDept(m.entryB).replace(/"/g, '""')}"`;
        const sc = m.score ? `"${m.score.scoreA ?? 0} - ${m.score.scoreB ?? 0}"` : `"-"`;
        const st = `"${m.status || "UPCOMING"}"`;
        const win = m.winner ? `"${getEntryName(m.winner, m.winnerId).replace(/"/g, '""')}"` : `"-"`;
        rows.push([rName, mId, nameA, deptA, nameB, deptB, sc, st, win].join(","));
      });
    });

    const csvContent = "data:text/csv;charset=utf-8," + [headers, ...rows].join("\n");
    const link = document.createElement("a");
    link.setAttribute("href", encodeURI(csvContent));
    link.setAttribute("download", `FAMT_Draw_${selectedTournamentSport}_${selectedTournamentCategory}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setMessage("Tournament draw CSV exported successfully.");
  };

  // Open Manage Match Modal
  const handleOpenManageModal = (match) => {
    setManagingMatch(match);
    setMatchScoreA(match.score?.scoreA !== undefined ? String(match.score.scoreA) : "");
    setMatchScoreB(match.score?.scoreB !== undefined ? String(match.score.scoreB) : "");
    setMatchDetail(match.score?.detail || "");
    setMatchWinnerId(match.winnerId ? String(match.winnerId) : "");
    setMessage("");
    setError("");
  };

  // Save Score Only
  const handleSaveScoreOnly = async () => {
    if (!managingMatch) return;
    setMatchActionLoading(true);
    setError("");

    try {
      const res = await adminFetch(`${API_URL}/matches/${managingMatch.id}/score`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scoreA: matchScoreA !== "" ? Number(matchScoreA) : 0,
          scoreB: matchScoreB !== "" ? Number(matchScoreB) : 0,
          detail: matchDetail || "Score updated",
          winnerEntryId: matchWinnerId ? Number(matchWinnerId) : null,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to update score");
      }

      setMessage(`Score saved for Match #${managingMatch.id}`);
      setManagingMatch(null);
      await fetchCategoryDraw(selectedTournamentCategory);
      await fetchAdminData();
    } catch (err) {
      setError(err.message || "Failed to save match score");
    } finally {
      setMatchActionLoading(false);
    }
  };

  // Finalize Match & Declare Winner
  const handleFinalizeMatch = async () => {
    if (!managingMatch) return;
    if (!matchWinnerId) {
      setError("Please select the winning participant to finalize the match.");
      return;
    }

    setMatchActionLoading(true);
    setError("");

    try {
      const res = await adminFetch(`${API_URL}/matches/${managingMatch.id}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          winnerEntryId: Number(matchWinnerId),
          scoreA: matchScoreA !== "" ? Number(matchScoreA) : 0,
          scoreB: matchScoreB !== "" ? Number(matchScoreB) : 0,
          detail: matchDetail || "Finalized via Tournament management",
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to finalize match");
      }

      setMessage(`Match #${managingMatch.id} finalized! Winner advanced automatically.`);
      setManagingMatch(null);
      await fetchCategoryDraw(selectedTournamentCategory);
      await fetchAdminData();
    } catch (err) {
      setError(err.message || "Failed to finalize match");
    } finally {
      setMatchActionLoading(false);
    }
  };

  // Manual Round Advance (if needed)
  const handleAdvanceRound = async () => {
    if (!selectedTournamentCategory) return;
    setDrawLoading(true);
    setMessage("");
    setError("");

    try {
      const res = await adminFetch(`${API_URL}/categories/${selectedTournamentCategory}/advance-round`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Manual round advancement trigger" }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to advance round");
      }

      setMessage(data.message || "Round advanced successfully!");
      await fetchCategoryDraw(selectedTournamentCategory);
      await fetchAdminData();
    } catch (err) {
      setError(err.message || "Failed to advance round");
    } finally {
      setDrawLoading(false);
    }
  };

  // =============================================================
  // 3. RESET CATEGORY (PREVIEW & EXECUTION)
  // =============================================================
  const handleOpenResetModal = async () => {
    if (!selectedTournamentCategory) return;
    setResetLoading(true);
    setError("");

    try {
      const res = await adminFetch(`${API_URL}/categories/${selectedTournamentCategory}/reset-preview`);
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to fetch reset impact preview");
      }

      setResetPreview(data.impact);
      setPreserveRegistrations(true);
      setResetReason("");
      setResetModalOpen(true);
    } catch (err) {
      setError(err.message || "Failed to load reset preview");
    } finally {
      setResetLoading(false);
    }
  };

  const handleExecuteReset = async () => {
    if (!selectedTournamentCategory) return;
    setResetLoading(true);
    setMessage("");
    setError("");

    try {
      const res = await adminFetch(`${API_URL}/categories/${selectedTournamentCategory}/reset`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preserveRegistrations,
          reason: resetReason || "Category reset by administrator",
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to reset category");
      }

      setMessage(data.message || "Category tournament data reset successfully.");
      setResetModalOpen(false);
      await fetchCategoryDraw(selectedTournamentCategory);
      await fetchAdminData();
    } catch (err) {
      setError(err.message || "Failed to reset category");
    } finally {
      setResetLoading(false);
    }
  };

  // =============================================================
  // 4. RESULTS & POINTS (STANDINGS, BREAKDOWN, ATHLETICS)
  // =============================================================
  const handleOpenBreakdown = async (dept) => {
    setSelectedBreakdownDept(dept);
    setBreakdownLoading(true);
    setBreakdownModalOpen(true);

    try {
      const res = await adminFetch(`${API_URL}/point-table/breakdown`);
      const data = await res.json();
      if (data.success && data.breakdowns) {
        const found = data.breakdowns.find((b) => b.departmentId === dept.departmentId);
        if (found) {
          setSelectedBreakdownDept({
            ...dept,
            items: found.items || [],
            manualAdjustments: found.manualAdjustments || [],
          });
        }
      }
    } catch (err) {
      console.error("Fetch breakdown error:", err);
    } finally {
      setBreakdownLoading(false);
    }
  };

  const handleRecalculatePoints = async () => {
    const confirmRecalc = window.confirm(
      "Recalculate overall department points from all saved competition results and adjustments?"
    );
    if (!confirmRecalc) return;

    setLoading(true);
    setMessage("");
    setError("");

    try {
      const res = await adminFetch(`${API_URL}/point-table/recalculate`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to recalculate points");
      }

      setMessage("Department standings and points recalculated successfully!");
      await fetchAdminData();
    } catch (err) {
      setError(err.message || "Failed to recalculate points");
    } finally {
      setLoading(false);
    }
  };

  // Submit Athletics / Direct Podium
  const handleSubmitAthleticsPodium = async (e) => {
    e.preventDefault();
    if (!athleticsCategoryId || !athleticsGoldId || !athleticsSilverId || !athleticsBronzeId) {
      setError("Please select the category and all three podium winners (Gold, Silver, Bronze).");
      return;
    }

    if (new Set([athleticsGoldId, athleticsSilverId, athleticsBronzeId]).size !== 3) {
      setError("The same participant cannot win multiple podium positions.");
      return;
    }

    setAthleticsSubmitting(true);
    setMessage("");
    setError("");

    try {
      const res = await adminFetch(`${API_URL}/results/athletics`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryId: Number(athleticsCategoryId),
          firstEntryId: Number(athleticsGoldId),
          secondEntryId: Number(athleticsSilverId),
          thirdEntryId: Number(athleticsBronzeId),
          year: "2026-27",
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to submit podium results");
      }

      setMessage("Podium results declared and department points awarded!");
      setAthleticsGoldId("");
      setAthleticsSilverId("");
      setAthleticsBronzeId("");
      await fetchAdminData();
    } catch (err) {
      setError(err.message || "Failed to record podium results");
    } finally {
      setAthleticsSubmitting(false);
    }
  };

  // =============================================================
  // 5. SETTINGS (MANUAL POINT ADJUSTMENT & AUDIT LOGS)
  // =============================================================
  const handleApplyPointAdjustment = async (e) => {
    e.preventDefault();
    if (!adjustDeptId || !adjustDelta || !adjustReason.trim()) {
      setError("Department, points delta, and a mandatory recorded reason are required.");
      return;
    }

    setAdjustLoading(true);
    setMessage("");
    setError("");

    try {
      const res = await adminFetch(`${API_URL}/point-table/adjust`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          departmentId: Number(adjustDeptId),
          deltaPoints: Number(adjustDelta),
          reason: adjustReason.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to apply point adjustment");
      }

      setMessage("Manual point adjustment recorded and ledger updated!");
      setAdjustDelta("");
      setAdjustReason("");
      await fetchAdminData();
      await fetchAuditLogs();
    } catch (err) {
      setError(err.message || "Failed to record adjustment");
    } finally {
      setAdjustLoading(false);
    }
  };

  // =============================================================
  // COMPUTED TOURNAMENT PROGRESS
  // =============================================================
  const currentCategoryEntriesCount = useMemo(() => {
    if (!selectedTournamentCategory) return 0;
    return entries.filter(
      (e) => String(e.category?.id || e.categoryId) === String(selectedTournamentCategory)
    ).length;
  }, [entries, selectedTournamentCategory]);

  const allDrawMatches = useMemo(() => {
    if (!currentDraw?.rounds) return [];
    return currentDraw.rounds.flatMap((r) => r.matches || []);
  }, [currentDraw]);

  const completedDrawMatches = useMemo(() => {
    return allDrawMatches.filter((m) => m.status === "COMPLETED");
  }, [allDrawMatches]);

  const activeRound = useMemo(() => {
    if (!currentDraw?.rounds) return null;
    return (
      currentDraw.rounds.find((r) => r.roundNo === selectedRoundNo) ||
      currentDraw.rounds[0] ||
      null
    );
  }, [currentDraw, selectedRoundNo]);

  // Is Athletics Sport selected?
  const isSelectedSportAthletics = useMemo(() => {
    const sp = sports.find((s) => String(s.id) === String(selectedTournamentSport));
    return sp?.name?.trim().toLowerCase() === "athletics";
  }, [sports, selectedTournamentSport]);

  // =============================================================
  // LOGIN SCREEN RENDER
  // =============================================================
  if (!isAuthenticated) {
    return (
      <div className="sports-login-screen">
        <div className="sports-login-card">
          <div className="sports-login-badge">FAMT Arena • Administration</div>
          <h1 className="sports-login-title">Sports Admin</h1>
          <p className="sports-login-subtitle">
            Secure portal for tournament draws, matches, registrations & standings
          </p>

          {error && <div className="sports-alert sports-alert-error">{error}</div>}

          <form onSubmit={handleLogin}>
            <div className="sports-login-group">
              <label htmlFor="sports-admin-pwd">Administrator Password</label>
              <input
                id="sports-admin-pwd"
                type="password"
                className="sports-input"
                style={{ width: "100%", boxSizing: "border-box" }}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password..."
                autoFocus
              />
            </div>
            <button
              type="submit"
              className="sports-btn sports-btn-primary"
              style={{ width: "100%", padding: "12px" }}
              disabled={loading}
            >
              {loading ? "Authenticating..." : "Sign In to Sports Admin"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // =============================================================
  // AUTHENTICATED SPORTS ADMIN PORTAL
  // =============================================================
  return (
    <div className="sports-admin-root">
      {/* -------------------------------------------------------
          TOP HEADER
          ------------------------------------------------------- */}
      <header className="sports-admin-header">
        <div className="sports-header-branding">
          <div className="sports-brand-icon">🏆</div>
          <div>
            <h1 className="sports-brand-title">FAMT Arena — Sports Admin</h1>
            <p className="sports-brand-subtitle">Tournament Operations & Live Match Management</p>
          </div>
        </div>

        <div className="sports-header-actions">
          <span className="sports-badge badge-open">Role: {adminRole}</span>
          <button
            onClick={() => {
              setMessage("");
              setError("");
              fetchAdminData();
              if (selectedTournamentCategory) fetchCategoryDraw(selectedTournamentCategory);
            }}
            className="sports-btn sports-btn-secondary sports-btn-sm"
            title="Refresh live data"
          >
            ↻ Refresh
          </button>
          <button onClick={handleLogout} className="sports-btn sports-btn-outline sports-btn-sm">
            Sign Out
          </button>
        </div>
      </header>

      {/* -------------------------------------------------------
          SIMPLIFIED 5-TAB NAVIGATION BAR
          ------------------------------------------------------- */}
      <nav className="sports-nav-bar">
        {[
          ["dashboard", "📊 Dashboard"],
          ["registrations", "👥 Registrations"],
          ["tournament", "⚔️ Tournament"],
          ["results", "🏆 Results & Points"],
          ["settings", "⚙️ Settings"],
        ].map(([id, label]) => (
          <button
            key={id}
            className={`sports-nav-tab ${activeTab === id ? "active" : ""}`}
            onClick={() => {
              setActiveTab(id);
              setMessage("");
              setError("");
            }}
          >
            {label}
          </button>
        ))}
      </nav>

      {/* -------------------------------------------------------
          GLOBAL NOTIFICATIONS / ALERTS
          ------------------------------------------------------- */}
      <main className="sports-admin-main">
        {message && (
          <div className="sports-alert sports-alert-success">
            <span>✓ {message}</span>
            <button
              onClick={() => setMessage("")}
              style={{ background: "transparent", border: "none", color: "inherit", cursor: "pointer" }}
            >
              ✕
            </button>
          </div>
        )}

        {error && (
          <div className="sports-alert sports-alert-error">
            <span>✕ {error}</span>
            <button
              onClick={() => setError("")}
              style={{ background: "transparent", border: "none", color: "inherit", cursor: "pointer" }}
            >
              ✕
            </button>
          </div>
        )}

        {/* =====================================================
            TAB 1: DASHBOARD
            ===================================================== */}
        {activeTab === "dashboard" && (
          <div>
            {/* 4 Stat Cards */}
            <div className="sports-stats-grid">
              <div className="sports-stat-card">
                <div className="sports-stat-icon-wrapper stat-icon-registrations">👥</div>
                <div>
                  <div className="sports-stat-value">{entries.length}</div>
                  <div className="sports-stat-label">Total Registrations</div>
                </div>
              </div>

              <div className="sports-stat-card">
                <div className="sports-stat-icon-wrapper stat-icon-upcoming">⏳</div>
                <div>
                  <div className="sports-stat-value">
                    {matches.filter((m) => m.status === "UPCOMING" || m.status === "LIVE").length}
                  </div>
                  <div className="sports-stat-label">Upcoming / Live Matches</div>
                </div>
              </div>

              <div className="sports-stat-card">
                <div className="sports-stat-icon-wrapper stat-icon-completed">✅</div>
                <div>
                  <div className="sports-stat-value">
                    {matches.filter((m) => m.status === "COMPLETED").length}
                  </div>
                  <div className="sports-stat-label">Completed Matches</div>
                </div>
              </div>

              <div className="sports-stat-card">
                <div className="sports-stat-icon-wrapper stat-icon-standings">🏅</div>
                <div>
                  <div className="sports-stat-value">
                    {pointTable.length > 0 ? pointTable[0].department?.name || "Ready" : "—"}
                  </div>
                  <div className="sports-stat-label">Leaderboard #1 Leader</div>
                </div>
              </div>
            </div>

            {/* Upcoming Matches Preview */}
            <div className="sports-card">
              <div className="sports-card-header">
                <div>
                  <h2 className="sports-card-title">⏳ Upcoming & Live Matches</h2>
                  <p className="sports-card-subtitle">Matches scheduled across all sports and categories</p>
                </div>
                <button
                  className="sports-btn sports-btn-outline sports-btn-sm"
                  onClick={() => setActiveTab("tournament")}
                >
                  Manage in Tournament →
                </button>
              </div>

              <div className="sports-table-container">
                <table className="sports-table">
                  <thead>
                    <tr>
                      <th>Match</th>
                      <th>Sport & Category</th>
                      <th>Round</th>
                      <th>Participant A</th>
                      <th>Participant B</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {matches
                      .filter((m) => m.status === "UPCOMING" || m.status === "LIVE")
                      .slice(0, 8)
                      .map((m) => (
                        <tr key={m.id}>
                          <td>
                            <strong>#{m.id}</strong>
                          </td>
                          <td>
                            {m.sport?.name || m.category?.sport?.name || "Sport"} •{" "}
                            {m.category?.name || "General"}
                          </td>
                          <td>{m.round?.name || `Round ${m.round?.roundNo || 1}`}</td>
                          <td>
                            <strong>{getEntryName(m.entryA, m.entryAId)}</strong>
                            <div style={{ fontSize: "0.75rem", color: "#9ca3af" }}>
                              {getEntryDept(m.entryA)}
                            </div>
                          </td>
                          <td>
                            <strong>{getEntryName(m.entryB, m.entryBId)}</strong>
                            <div style={{ fontSize: "0.75rem", color: "#9ca3af" }}>
                              {getEntryDept(m.entryB)}
                            </div>
                          </td>
                          <td>
                            <span
                              className={`sports-badge ${
                                m.status === "LIVE" ? "badge-live" : "badge-upcoming"
                              }`}
                            >
                              {m.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    {matches.filter((m) => m.status === "UPCOMING" || m.status === "LIVE").length === 0 && (
                      <tr>
                        <td colSpan="6" className="sports-empty-state">
                          No upcoming matches scheduled. Select a category in the Tournament tab to generate
                          draws!
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Department Standings Snapshot */}
            <div className="sports-card">
              <div className="sports-card-header">
                <div>
                  <h2 className="sports-card-title">🏆 Overall Department Standings</h2>
                  <p className="sports-card-subtitle">Real-time championship leaderboard</p>
                </div>
                <button
                  className="sports-btn sports-btn-outline sports-btn-sm"
                  onClick={() => setActiveTab("results")}
                >
                  Full Points Breakdown →
                </button>
              </div>

              <div className="sports-table-container">
                <table className="sports-table">
                  <thead>
                    <tr>
                      <th>Rank</th>
                      <th>Department</th>
                      <th>Gold 🥇</th>
                      <th>Silver 🥈</th>
                      <th>Bronze 🥉</th>
                      <th>Total Points</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pointTable.slice(0, 6).map((standing, idx) => (
                      <tr key={standing.id || idx}>
                        <td>
                          <strong>#{standing.rank || idx + 1}</strong>
                        </td>
                        <td>
                          <strong>{standing.department?.name || `Department #${standing.departmentId}`}</strong>
                        </td>
                        <td>
                          <span className="sports-badge badge-gold">{standing.gold || 0}</span>
                        </td>
                        <td>
                          <span className="sports-badge badge-silver">{standing.silver || 0}</span>
                        </td>
                        <td>
                          <span className="sports-badge badge-bronze">{standing.bronze || 0}</span>
                        </td>
                        <td>
                          <strong style={{ fontSize: "1.05rem", color: "#f87171" }}>
                            {standing.totalPoints || 0} pts
                          </strong>
                        </td>
                      </tr>
                    ))}
                    {pointTable.length === 0 && (
                      <tr>
                        <td colSpan="6" className="sports-empty-state">
                          No department standings recorded yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* =====================================================
            TAB 2: REGISTRATIONS
            ===================================================== */}
        {activeTab === "registrations" && (
          <div>
            {/* Top Filter & Controls Bar */}
            <div className="sports-toolbar">
              <div className="sports-toolbar-group">
                <label className="sports-label">Sport:</label>
                <select
                  className="sports-select"
                  value={selectedRegSport}
                  onChange={(e) => setSelectedRegSport(e.target.value)}
                >
                  <option value="">All Sports</option>
                  {sports.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>

                <label className="sports-label">Category:</label>
                <select
                  className="sports-select"
                  value={selectedRegCategory}
                  onChange={(e) => setSelectedRegCategory(e.target.value)}
                >
                  <option value="">All Categories</option>
                  {(
                    sports.find((s) => String(s.id) === String(selectedRegSport))?.categories || []
                  ).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  placeholder="Search participant / dept..."
                  className="sports-input"
                  value={regSearchTerm}
                  onChange={(e) => setRegSearchTerm(e.target.value)}
                />
              </div>

              {/* Action Controls */}
              <div className="sports-toolbar-group">
                {activeCategoryForReg && (
                  <span
                    className={`sports-badge ${
                      activeCategoryForReg.registrationStatus === "OPEN" ? "badge-open" : "badge-closed"
                    }`}
                  >
                    {activeCategoryForReg.registrationStatus || "CLOSED"}
                  </span>
                )}

                {selectedRegCategory && (
                  <>
                    {activeCategoryForReg?.registrationStatus === "OPEN" ? (
                      <button
                        onClick={() => handleToggleRegistration(false)}
                        className="sports-btn sports-btn-danger sports-btn-sm"
                        disabled={regActionLoading}
                      >
                        🔒 Close Registration
                      </button>
                    ) : (
                      <button
                        onClick={() => handleToggleRegistration(true)}
                        className="sports-btn sports-btn-success sports-btn-sm"
                        disabled={regActionLoading}
                      >
                        🔓 Open Registration
                      </button>
                    )}
                  </>
                )}

                <button
                  onClick={downloadRegistrationsPDF}
                  className="sports-btn sports-btn-secondary sports-btn-sm"
                  title="Export filtered registrations as PDF"
                >
                  📄 PDF
                </button>
                <button
                  onClick={downloadRegistrationsCSV}
                  className="sports-btn sports-btn-secondary sports-btn-sm"
                  title="Export filtered registrations as CSV"
                >
                  📊 CSV
                </button>
              </div>
            </div>

            {/* Registrations Table */}
            <div className="sports-card">
              <div className="sports-card-header">
                <div>
                  <h2 className="sports-card-title">
                    Registered Entries ({filteredRegistrations.length})
                  </h2>
                  <p className="sports-card-subtitle">
                    Participant and team roster for championship validation
                  </p>
                </div>
              </div>

              <div className="sports-table-container">
                <table className="sports-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Participant / Team</th>
                      <th>Sport</th>
                      <th>Category</th>
                      <th>Department</th>
                      <th>Type</th>
                      <th>Mobile</th>
                      <th>Email</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRegistrations.map((entry, idx) => (
                      <tr key={entry.id}>
                        <td>{idx + 1}</td>
                        <td>
                          <strong>
                            {entry.name || entry.playerName || entry.teamName || `Entry #${entry.id}`}
                          </strong>
                        </td>
                        <td>{entry.category?.sport?.name || "-"}</td>
                        <td>{entry.category?.name || "-"}</td>
                        <td>
                          <strong>{entry.department?.name || entry.departmentName || "-"}</strong>
                        </td>
                        <td>
                          <span style={{ fontSize: "0.8rem", color: "#9ca3af" }}>
                            {entry.entryType || "INDIVIDUAL"}
                          </span>
                        </td>
                        <td>{getMobileNumber(entry)}</td>
                        <td>{getEmail(entry)}</td>
                        <td>
                          <span className="sports-badge badge-open">
                            {entry.status || "CONFIRMED"}
                          </span>
                        </td>
                      </tr>
                    ))}
                    {filteredRegistrations.length === 0 && (
                      <tr>
                        <td colSpan="9" className="sports-empty-state">
                          <div className="sports-empty-icon">👥</div>
                          No registrations found for the selected filter.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* =====================================================
            TAB 3: TOURNAMENT (THE MAIN SECTION)
            ===================================================== */}
        {activeTab === "tournament" && (
          <div>
            {/* Step 1: Select Competition */}
            <div className="sports-toolbar">
              <div className="sports-toolbar-group">
                <label className="sports-label">1. Sport:</label>
                <select
                  className="sports-select"
                  value={selectedTournamentSport}
                  onChange={(e) => setSelectedTournamentSport(e.target.value)}
                >
                  {sports.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>

                <label className="sports-label">2. Category:</label>
                <select
                  className="sports-select"
                  value={selectedTournamentCategory}
                  onChange={(e) => setSelectedTournamentCategory(e.target.value)}
                >
                  {(
                    sports.find((s) => String(s.id) === String(selectedTournamentSport))?.categories || []
                  ).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Step 2: Contextual Action Buttons */}
              <div className="sports-toolbar-group">
                {isSelectedSportAthletics ? (
                  <span className="sports-badge badge-upcoming">
                    Athletics: Uses Direct Podium Scoring
                  </span>
                ) : (
                  <>
                    {/* Draw Generation Button */}
                    {(!currentDraw?.rounds || currentDraw.rounds.length === 0) && (
                      <button
                        onClick={handleGenerateDraw}
                        className="sports-btn sports-btn-primary sports-btn-sm"
                        disabled={drawLoading || currentCategoryEntriesCount < 2}
                      >
                        🎲 Generate Draw ({currentCategoryEntriesCount} entries)
                      </button>
                    )}

                    {/* Download & Reset actions (visible once draw is generated) */}
                    {currentDraw?.rounds && currentDraw.rounds.length > 0 && (
                      <>
                        <button
                          onClick={downloadDrawPDF}
                          className="sports-btn sports-btn-secondary sports-btn-sm"
                        >
                          📄 Download PDF
                        </button>
                        <button
                          onClick={downloadDrawCSV}
                          className="sports-btn sports-btn-secondary sports-btn-sm"
                        >
                          📊 Download CSV
                        </button>
                        <button
                          onClick={handleOpenResetModal}
                          className="sports-btn sports-btn-danger sports-btn-sm"
                        >
                          ⚠️ Reset Category
                        </button>
                      </>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Athletics Notice if Athletics selected */}
            {isSelectedSportAthletics ? (
              <div className="sports-card">
                <div className="sports-card-header">
                  <div>
                    <h2 className="sports-card-title">🏃 Athletics Competition Workflow</h2>
                    <p className="sports-card-subtitle">
                      Athletics competitions (e.g. 100m, 200m, Relay, Shot Put) use direct podium scoring
                      rather than knockout brackets.
                    </p>
                  </div>
                  <button
                    className="sports-btn sports-btn-primary"
                    onClick={() => setActiveTab("results")}
                  >
                    Go to Results & Declare Podium →
                  </button>
                </div>
                <div style={{ color: "#9ca3af", fontSize: "0.9rem" }}>
                  Registered entries for this event: <strong>{currentCategoryEntriesCount}</strong>.
                  Once track & field events conclude, use the Results tab to assign Gold, Silver, and Bronze
                  points directly to departments.
                </div>
              </div>
            ) : (
              <>
                {/* Step 6: Tournament Progress Summary */}
                {currentDraw && (
                  <div className="sports-progress-card">
                    <div className="sports-progress-header">
                      <div>
                        <strong style={{ fontSize: "1.1rem", color: "#f3f4f6" }}>
                          {activeCategoryForTournament?.name || "Category"} Tournament Progress
                        </strong>
                        <div style={{ fontSize: "0.85rem", color: "#9ca3af", marginTop: "2px" }}>
                          Status:{" "}
                          <span
                            className={`sports-badge ${
                              currentDraw.status === "COMPLETED"
                                ? "badge-completed"
                                : currentDraw.status === "IN_PROGRESS"
                                ? "badge-live"
                                : "badge-upcoming"
                            }`}
                          >
                            {currentDraw.status || "ACTIVE"}
                          </span>{" "}
                          • Participants: <strong>{currentCategoryEntriesCount}</strong> • Matches:{" "}
                          <strong>
                            {completedDrawMatches.length} / {allDrawMatches.length} Completed
                          </strong>
                        </div>
                      </div>

                      {/* Advance Round Button if eligible */}
                      {activeRound &&
                        activeRound.matches?.length > 0 &&
                        activeRound.matches.every((m) => m.status === "COMPLETED") &&
                        currentDraw.status !== "COMPLETED" && (
                          <button
                            onClick={handleAdvanceRound}
                            className="sports-btn sports-btn-success sports-btn-sm"
                            disabled={drawLoading}
                          >
                            ⚡ Advance to Next Round →
                          </button>
                        )}
                    </div>

                    <div className="sports-progress-bar-bg">
                      <div
                        className="sports-progress-bar-fill"
                        style={{
                          width: `${
                            allDrawMatches.length > 0
                              ? Math.round((completedDrawMatches.length / allDrawMatches.length) * 100)
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Round Selector Tabs */}
                {currentDraw?.rounds && currentDraw.rounds.length > 0 && (
                  <div className="sports-round-pills">
                    {currentDraw.rounds.map((r) => (
                      <button
                        key={r.id || r.roundNo}
                        className={`sports-round-pill ${
                          selectedRoundNo === r.roundNo ? "active" : ""
                        }`}
                        onClick={() => setSelectedRoundNo(r.roundNo)}
                      >
                        {r.name || `Round ${r.roundNo}`} (
                        {(r.matches || []).filter((m) => m.status === "COMPLETED").length}/
                        {(r.matches || []).length})
                      </button>
                    ))}
                  </div>
                )}

                {/* Step 3: Draw Matches Table */}
                <div className="sports-card">
                  <div className="sports-card-header">
                    <div>
                      <h2 className="sports-card-title">
                        {activeRound?.name || `Round ${selectedRoundNo}`} Fixtures
                      </h2>
                      <p className="sports-card-subtitle">
                        Manage live scores, declare winners, and advance knockout brackets
                      </p>
                    </div>
                  </div>

                  {drawLoading ? (
                    <div style={{ padding: "30px", textAlign: "center", color: "#9ca3af" }}>
                      Loading tournament draw and fixtures...
                    </div>
                  ) : (
                    <div className="sports-table-container">
                      <table className="sports-table">
                        <thead>
                          <tr>
                            <th>Match</th>
                            <th>Round</th>
                            <th>Participant A</th>
                            <th style={{ textAlign: "center" }}>Score</th>
                            <th>Participant B</th>
                            <th>Status</th>
                            <th style={{ textAlign: "right" }}>Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(activeRound?.matches || []).map((match, idx) => (
                            <tr key={match.id}>
                              <td>
                                <strong>#{match.id}</strong>
                              </td>
                              <td>{activeRound?.name || `Round ${activeRound?.roundNo}`}</td>
                              <td>
                                <strong
                                  style={{
                                    color: match.winnerId === match.entryAId ? "#34d399" : "inherit",
                                  }}
                                >
                                  {getEntryName(match.entryA, match.entryAId)}
                                </strong>
                                <div style={{ fontSize: "0.75rem", color: "#9ca3af" }}>
                                  {getEntryDept(match.entryA)}
                                </div>
                              </td>
                              <td style={{ textAlign: "center" }}>
                                <span
                                  style={{
                                    fontSize: "1.1rem",
                                    fontWeight: "800",
                                    letterSpacing: "2px",
                                    color: "#f3f4f6",
                                  }}
                                >
                                  {match.score ? `${match.score.scoreA ?? 0} : ${match.score.scoreB ?? 0}` : "—"}
                                </span>
                              </td>
                              <td>
                                <strong
                                  style={{
                                    color: match.winnerId === match.entryBId ? "#34d399" : "inherit",
                                  }}
                                >
                                  {getEntryName(match.entryB, match.entryBId)}
                                </strong>
                                <div style={{ fontSize: "0.75rem", color: "#9ca3af" }}>
                                  {getEntryDept(match.entryB)}
                                </div>
                              </td>
                              <td>
                                <span
                                  className={`sports-badge ${
                                    match.status === "COMPLETED"
                                      ? "badge-completed"
                                      : match.status === "LIVE"
                                      ? "badge-live"
                                      : "badge-upcoming"
                                  }`}
                                >
                                  {match.status}
                                </span>
                              </td>
                              <td style={{ textAlign: "right" }}>
                                <button
                                  onClick={() => handleOpenManageModal(match)}
                                  className="sports-btn sports-btn-primary sports-btn-sm"
                                >
                                  ⚙️ Manage
                                </button>
                              </td>
                            </tr>
                          ))}

                          {(!activeRound?.matches || activeRound.matches.length === 0) && (
                            <tr>
                              <td colSpan="7" className="sports-empty-state">
                                <div className="sports-empty-icon">🎲</div>
                                {currentCategoryEntriesCount >= 2 ? (
                                  <div>
                                    <p>No draw has been generated for this category yet.</p>
                                    <button
                                      onClick={handleGenerateDraw}
                                      className="sports-btn sports-btn-primary"
                                      disabled={drawLoading}
                                    >
                                      Generate Draw for {currentCategoryEntriesCount} Registered Participants
                                    </button>
                                  </div>
                                ) : (
                                  <p>
                                    Not enough registrations yet ({currentCategoryEntriesCount}). At least 2
                                    participants are required to generate a draw.
                                  </p>
                                )}
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* =====================================================
            TAB 4: RESULTS & POINTS
            ===================================================== */}
        {activeTab === "results" && (
          <div>
            {/* Top Leaderboard Card */}
            <div className="sports-card">
              <div className="sports-card-header">
                <div>
                  <h2 className="sports-card-title">Championship Department Rankings</h2>
                  <p className="sports-card-subtitle">
                    Automated points tally combining competition medals and authorized adjustments
                  </p>
                </div>
                <button
                  onClick={handleRecalculatePoints}
                  className="sports-btn sports-btn-secondary sports-btn-sm"
                  title="Recalculate all department points from verified results"
                >
                  ↻ Recalculate Points
                </button>
              </div>

              <div className="sports-table-container">
                <table className="sports-table">
                  <thead>
                    <tr>
                      <th>Rank</th>
                      <th>Department</th>
                      <th>Competition Pts</th>
                      <th>Manual Adj.</th>
                      <th>Gold 🥇</th>
                      <th>Silver 🥈</th>
                      <th>Bronze 🥉</th>
                      <th>Total Points</th>
                      <th style={{ textAlign: "right" }}>Source</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pointTable.map((dept, idx) => (
                      <tr key={dept.id || idx}>
                        <td>
                          <strong>#{dept.rank || idx + 1}</strong>
                        </td>
                        <td>
                          <strong style={{ fontSize: "1rem" }}>
                            {dept.department?.name || `Department #${dept.departmentId}`}
                          </strong>
                        </td>
                        <td>{dept.competitionPoints ?? dept.totalPoints ?? 0} pts</td>
                        <td
                          style={{
                            color:
                              (dept.manualPoints || 0) > 0
                                ? "#34d399"
                                : (dept.manualPoints || 0) < 0
                                ? "#f87171"
                                : "#9ca3af",
                          }}
                        >
                          {(dept.manualPoints || 0) > 0 ? `+${dept.manualPoints}` : dept.manualPoints || 0} pts
                        </td>
                        <td>
                          <span className="sports-badge badge-gold">{dept.gold || 0}</span>
                        </td>
                        <td>
                          <span className="sports-badge badge-silver">{dept.silver || 0}</span>
                        </td>
                        <td>
                          <span className="sports-badge badge-bronze">{dept.bronze || 0}</span>
                        </td>
                        <td>
                          <strong style={{ fontSize: "1.15rem", color: "#f87171" }}>
                            {dept.totalPoints || 0} pts
                          </strong>
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <button
                            onClick={() => handleOpenBreakdown(dept)}
                            className="sports-btn sports-btn-outline sports-btn-sm"
                          >
                            🔍 Breakdown
                          </button>
                        </td>
                      </tr>
                    ))}
                    {pointTable.length === 0 && (
                      <tr>
                        <td colSpan="9" className="sports-empty-state">
                          No department points recorded yet. Complete tournament matches or declare podium
                          results to award championship points!
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Sport-wise Final Results Table */}
            <div className="sports-card">
              <div className="sports-card-header">
                <div>
                  <h2 className="sports-card-title">🏅 Sport-wise Podiums & Final Results</h2>
                  <p className="sports-card-subtitle">
                    Official Gold, Silver, and Bronze winners declared across competitions
                  </p>
                </div>
              </div>

              <div className="sports-table-container">
                <table className="sports-table">
                  <thead>
                    <tr>
                      <th>Sport</th>
                      <th>Category</th>
                      <th>Gold 🥇</th>
                      <th>Silver 🥈</th>
                      <th>Bronze 🥉</th>
                      <th>Year</th>
                    </tr>
                  </thead>
                  <tbody>
                    {results.map((res) => (
                      <tr key={res.id}>
                        <td>
                          <strong>{res.category?.sport?.name || res.sport?.name || "Sport"}</strong>
                        </td>
                        <td>{res.category?.name || "Category"}</td>
                        <td>
                          <strong style={{ color: "#fbbf24" }}>
                            {getEntryName(res.firstEntry, res.firstEntryId)}
                          </strong>
                          <div style={{ fontSize: "0.75rem", color: "#9ca3af" }}>
                            {getEntryDept(res.firstEntry)}
                          </div>
                        </td>
                        <td>
                          <strong style={{ color: "#e5e7eb" }}>
                            {getEntryName(res.secondEntry, res.secondEntryId)}
                          </strong>
                          <div style={{ fontSize: "0.75rem", color: "#9ca3af" }}>
                            {getEntryDept(res.secondEntry)}
                          </div>
                        </td>
                        <td>
                          <strong style={{ color: "#f59e0b" }}>
                            {getEntryName(res.thirdEntry, res.thirdEntryId)}
                          </strong>
                          <div style={{ fontSize: "0.75rem", color: "#9ca3af" }}>
                            {getEntryDept(res.thirdEntry)}
                          </div>
                        </td>
                        <td>{res.year || "2026-27"}</td>
                      </tr>
                    ))}
                    {results.length === 0 && (
                      <tr>
                        <td colSpan="6" className="sports-empty-state">
                          No final competition results declared yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Athletics & Direct Podium Submission Form */}
            <div className="sports-card">
              <div className="sports-card-header">
                <div>
                  <h2 className="sports-card-title">🏃 Direct Podium Submission (Athletics & Track)</h2>
                  <p className="sports-card-subtitle">
                    Declare official Gold, Silver, and Bronze winners for track and field events
                  </p>
                </div>
              </div>

              <form onSubmit={handleSubmitAthleticsPodium}>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "16px", marginBottom: "16px" }}>
                  <div>
                    <label className="sports-label" style={{ display: "block", marginBottom: "6px" }}>
                      Select Sport:
                    </label>
                    <select
                      className="sports-select"
                      style={{ width: "100%" }}
                      value={athleticsSportId}
                      onChange={(e) => {
                        setAthleticsSportId(e.target.value);
                        setAthleticsCategoryId("");
                      }}
                    >
                      <option value="">-- Select Sport --</option>
                      {sports.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="sports-label" style={{ display: "block", marginBottom: "6px" }}>
                      Select Category:
                    </label>
                    <select
                      className="sports-select"
                      style={{ width: "100%" }}
                      value={athleticsCategoryId}
                      onChange={(e) => setAthleticsCategoryId(e.target.value)}
                    >
                      <option value="">-- Select Category --</option>
                      {(
                        sports.find((s) => String(s.id) === String(athleticsSportId))?.categories || []
                      ).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {athleticsCategoryId && (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "16px", marginBottom: "20px" }}>
                    <div>
                      <label className="sports-label" style={{ display: "block", marginBottom: "6px", color: "#fbbf24" }}>
                        🥇 Gold Position (1st):
                      </label>
                      <select
                        className="sports-select"
                        style={{ width: "100%" }}
                        value={athleticsGoldId}
                        onChange={(e) => setAthleticsGoldId(e.target.value)}
                        required
                      >
                        <option value="">-- Select Participant --</option>
                        {entries
                          .filter((e) => String(e.categoryId || e.category?.id) === String(athleticsCategoryId))
                          .map((entry) => (
                            <option key={entry.id} value={entry.id}>
                              {getEntryName(entry, entry.id)} ({getEntryDept(entry)})
                            </option>
                          ))}
                      </select>
                    </div>

                    <div>
                      <label className="sports-label" style={{ display: "block", marginBottom: "6px", color: "#e5e7eb" }}>
                        🥈 Silver Position (2nd):
                      </label>
                      <select
                        className="sports-select"
                        style={{ width: "100%" }}
                        value={athleticsSilverId}
                        onChange={(e) => setAthleticsSilverId(e.target.value)}
                        required
                      >
                        <option value="">-- Select Participant --</option>
                        {entries
                          .filter((e) => String(e.categoryId || e.category?.id) === String(athleticsCategoryId))
                          .map((entry) => (
                            <option key={entry.id} value={entry.id}>
                              {getEntryName(entry, entry.id)} ({getEntryDept(entry)})
                            </option>
                          ))}
                      </select>
                    </div>

                    <div>
                      <label className="sports-label" style={{ display: "block", marginBottom: "6px", color: "#f59e0b" }}>
                        🥉 Bronze Position (3rd):
                      </label>
                      <select
                        className="sports-select"
                        style={{ width: "100%" }}
                        value={athleticsBronzeId}
                        onChange={(e) => setAthleticsBronzeId(e.target.value)}
                        required
                      >
                        <option value="">-- Select Participant --</option>
                        {entries
                          .filter((e) => String(e.categoryId || e.category?.id) === String(athleticsCategoryId))
                          .map((entry) => (
                            <option key={entry.id} value={entry.id}>
                              {getEntryName(entry, entry.id)} ({getEntryDept(entry)})
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  className="sports-btn sports-btn-primary"
                  disabled={athleticsSubmitting || !athleticsCategoryId}
                >
                  {athleticsSubmitting ? "Submitting..." : "Submit Podium Results & Award Points"}
                </button>
              </form>
            </div>
          </div>
        )}

        {/* =====================================================
            TAB 5: SETTINGS (MANUAL ADJUSTMENTS & AUDIT LOGS)
            ===================================================== */}
        {activeTab === "settings" && (
          <div>
            {/* Manual Point Adjustment Card */}
            <div className="sports-card">
              <div className="sports-card-header">
                <div>
                  <h2 className="sports-card-title">⚖️ Manual Department Point Adjustment</h2>
                  <p className="sports-card-subtitle">
                    Apply authorized penalties or bonus points with mandatory audit rationale
                  </p>
                </div>
              </div>

              <form onSubmit={handleApplyPointAdjustment}>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "16px", marginBottom: "16px" }}>
                  <div>
                    <label className="sports-label" style={{ display: "block", marginBottom: "6px" }}>
                      Department:
                    </label>
                    <select
                      className="sports-select"
                      style={{ width: "100%" }}
                      value={adjustDeptId}
                      onChange={(e) => setAdjustDeptId(e.target.value)}
                      required
                    >
                      <option value="">-- Select Department --</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="sports-label" style={{ display: "block", marginBottom: "6px" }}>
                      Points Delta (+/-):
                    </label>
                    <input
                      type="number"
                      className="sports-input"
                      style={{ width: "100%", boxSizing: "border-box" }}
                      value={adjustDelta}
                      onChange={(e) => setAdjustDelta(e.target.value)}
                      placeholder="e.g. +5 or -2"
                      required
                    />
                  </div>

                  <div>
                    <label className="sports-label" style={{ display: "block", marginBottom: "6px" }}>
                      Mandatory Recorded Reason:
                    </label>
                    <input
                      type="text"
                      className="sports-input"
                      style={{ width: "100%", boxSizing: "border-box" }}
                      value={adjustReason}
                      onChange={(e) => setAdjustReason(e.target.value)}
                      placeholder="e.g. Disciplinary penalty or Fair Play bonus"
                      required
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="sports-btn sports-btn-primary"
                  disabled={adjustLoading}
                >
                  {adjustLoading ? "Recording..." : "Apply Adjustment to Ledger"}
                </button>
              </form>
            </div>

            {/* Audit Log Table */}
            <div className="sports-card">
              <div className="sports-card-header">
                <div>
                  <h2 className="sports-card-title">📜 Security Audit Log</h2>
                  <p className="sports-card-subtitle">
                    Immutable administrative action history for transparency and fairness
                  </p>
                </div>

                <div className="sports-toolbar-group">
                  <label className="sports-label">Action Filter:</label>
                  <select
                    className="sports-select sports-btn-sm"
                    value={auditFilter}
                    onChange={(e) => setAuditFilter(e.target.value)}
                  >
                    <option value="ALL">All Actions</option>
                    <option value="CATEGORY_RESET">CATEGORY_RESET</option>
                    <option value="POINT_ADJUSTMENT">POINT_ADJUSTMENT</option>
                    <option value="REGISTRATION_OPEN">REGISTRATION_OPEN</option>
                    <option value="REGISTRATION_CLOSE">REGISTRATION_CLOSE</option>
                    <option value="PODIUM_DECLARED">PODIUM_DECLARED</option>
                  </select>
                  <button
                    onClick={fetchAuditLogs}
                    className="sports-btn sports-btn-secondary sports-btn-sm"
                  >
                    ↻ Refresh Logs
                  </button>
                </div>
              </div>

              {auditLoading ? (
                <div style={{ padding: "30px", textAlign: "center", color: "#9ca3af" }}>
                  Loading security audit logs...
                </div>
              ) : (
                <div className="sports-table-container">
                  <table className="sports-table">
                    <thead>
                      <tr>
                        <th>Timestamp</th>
                        <th>Admin</th>
                        <th>Action</th>
                        <th>Category / Entity</th>
                        <th>Reason / Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {auditLogs
                        .filter((log) => auditFilter === "ALL" || log.action === auditFilter)
                        .map((log) => (
                          <tr key={log.id}>
                            <td style={{ whiteSpace: "nowrap", fontSize: "0.8rem", color: "#9ca3af" }}>
                              {new Date(log.createdAt).toLocaleString("en-IN")}
                            </td>
                            <td>
                              <span className="sports-badge badge-upcoming">{log.adminUser}</span>
                            </td>
                            <td>
                              <strong
                                style={{
                                  color: log.action.includes("RESET")
                                    ? "#f87171"
                                    : log.action.includes("ADJUST")
                                    ? "#fbbf24"
                                    : "#60a5fa",
                                }}
                              >
                                {log.action}
                              </strong>
                            </td>
                            <td>{log.category || log.entityType || "System"}</td>
                            <td>{log.reason || "Administrative action executed"}</td>
                          </tr>
                        ))}
                      {auditLogs.length === 0 && (
                        <tr>
                          <td colSpan="5" className="sports-empty-state">
                            No audit logs recorded yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* System Info */}
            <div className="sports-card">
              <h2 className="sports-card-title">ℹ️ System Status & Security</h2>
              <div style={{ fontSize: "0.875rem", color: "#9ca3af", marginTop: "8px", lineHeight: "1.6" }}>
                <div>
                  • Active Session Role: <strong>{adminRole}</strong>
                </div>
                <div>
                  • Database Engine: <strong>PostgreSQL via Prisma ORM (Port 5432)</strong>
                </div>
                <div>
                  • Security Model: <strong>Token-based Authorization with Audit Trail Logging</strong>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* =========================================================
          MODAL 1: MANAGE MATCH (SCORE & WINNER DECLARATION)
          ========================================================= */}
      {managingMatch && (
        <div className="sports-modal-overlay">
          <div className="sports-modal">
            <div className="sports-modal-header">
              <h3 className="sports-modal-title">Manage Match #{managingMatch.id}</h3>
              <button
                onClick={() => setManagingMatch(null)}
                style={{ background: "transparent", border: "none", color: "#9ca3af", fontSize: "1.2rem", cursor: "pointer" }}
              >
                ✕
              </button>
            </div>

            <div className="sports-modal-body">
              <div style={{ fontSize: "0.85rem", color: "#9ca3af", marginBottom: "12px" }}>
                {managingMatch.sport?.name || "Sport"} • {managingMatch.category?.name || "Category"} •{" "}
                {managingMatch.round?.name || "Round"}
              </div>

              {/* Head to Head Card */}
              <div className="sports-score-box">
                {/* Participant A */}
                <div
                  className={`sports-participant-card ${
                    String(matchWinnerId) === String(managingMatch.entryAId) ? "selected-winner" : ""
                  }`}
                  onClick={() => setMatchWinnerId(String(managingMatch.entryAId))}
                  style={{ cursor: "pointer" }}
                >
                  <strong style={{ fontSize: "1rem", color: "#f3f4f6" }}>
                    {getEntryName(managingMatch.entryA, managingMatch.entryAId)}
                  </strong>
                  <div style={{ fontSize: "0.8rem", color: "#9ca3af" }}>
                    {getEntryDept(managingMatch.entryA)}
                  </div>
                  <input
                    type="number"
                    className="sports-score-input"
                    value={matchScoreA}
                    onChange={(e) => setMatchScoreA(e.target.value)}
                    onClick={(e) => e.stopPropagation()}
                    placeholder="0"
                  />
                  <div style={{ marginTop: "6px", fontSize: "0.75rem", color: "#60a5fa" }}>
                    {String(matchWinnerId) === String(managingMatch.entryAId)
                      ? "✓ Winner Selected"
                      : "Click to select winner"}
                  </div>
                </div>

                <div className="sports-vs-divider">VS</div>

                {/* Participant B */}
                <div
                  className={`sports-participant-card ${
                    String(matchWinnerId) === String(managingMatch.entryBId) ? "selected-winner" : ""
                  }`}
                  onClick={() => setMatchWinnerId(String(managingMatch.entryBId))}
                  style={{ cursor: "pointer" }}
                >
                  <strong style={{ fontSize: "1rem", color: "#f3f4f6" }}>
                    {getEntryName(managingMatch.entryB, managingMatch.entryBId)}
                  </strong>
                  <div style={{ fontSize: "0.8rem", color: "#9ca3af" }}>
                    {getEntryDept(managingMatch.entryB)}
                  </div>
                  <input
                    type="number"
                    className="sports-score-input"
                    value={matchScoreB}
                    onChange={(e) => setMatchScoreB(e.target.value)}
                    onClick={(e) => e.stopPropagation()}
                    placeholder="0"
                  />
                  <div style={{ marginTop: "6px", fontSize: "0.75rem", color: "#60a5fa" }}>
                    {String(matchWinnerId) === String(managingMatch.entryBId)
                      ? "✓ Winner Selected"
                      : "Click to select winner"}
                  </div>
                </div>
              </div>

              {/* Note / Detail */}
              <div style={{ marginBottom: "16px" }}>
                <label className="sports-label" style={{ display: "block", marginBottom: "6px" }}>
                  Match Notes (optional):
                </label>
                <input
                  type="text"
                  className="sports-input"
                  style={{ width: "100%", boxSizing: "border-box" }}
                  value={matchDetail}
                  onChange={(e) => setMatchDetail(e.target.value)}
                  placeholder="e.g. 21-18, 21-19 or Overtime victory"
                />
              </div>
            </div>

            <div className="sports-modal-footer">
              <button
                onClick={() => setManagingMatch(null)}
                className="sports-btn sports-btn-outline"
                disabled={matchActionLoading}
              >
                Cancel
              </button>
              <button
                onClick={handleSaveScoreOnly}
                className="sports-btn sports-btn-secondary"
                disabled={matchActionLoading}
              >
                Save Score Only
              </button>
              <button
                onClick={handleFinalizeMatch}
                className="sports-btn sports-btn-success"
                disabled={matchActionLoading || !matchWinnerId}
              >
                {matchActionLoading ? "Finalizing..." : "Finalize & Advance Winner"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          MODAL 2: RESET CATEGORY CONFIRMATION & PREVIEW
          ========================================================= */}
      {resetModalOpen && (
        <div className="sports-modal-overlay">
          <div className="sports-modal">
            <div className="sports-modal-header">
              <h3 className="sports-modal-title" style={{ color: "#f87171" }}>
                ⚠️ Reset Category Tournament
              </h3>
              <button
                onClick={() => setResetModalOpen(false)}
                style={{ background: "transparent", border: "none", color: "#9ca3af", fontSize: "1.2rem", cursor: "pointer" }}
              >
                ✕
              </button>
            </div>

            <div className="sports-modal-body">
              <div style={{ marginBottom: "16px", color: "#fca5a5", fontSize: "0.9rem", lineHeight: "1.5" }}>
                You are about to reset tournament data for{" "}
                <strong>{resetPreview?.categoryName || "this category"}</strong>. Review the affected
                impact summary below:
              </div>

              {/* Impact Summary Table */}
              <div
                style={{
                  background: "#0d131f",
                  border: "1px solid #374151",
                  borderRadius: "10px",
                  padding: "16px",
                  marginBottom: "18px",
                  fontSize: "0.875rem",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
                  <span>Draws & Rounds Affected:</span>
                  <strong style={{ color: "#f87171" }}>
                    {resetPreview?.drawsCount || 0} draws ({resetPreview?.roundsCount || 0} rounds)
                  </strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
                  <span>Matches & Scores Affected:</span>
                  <strong style={{ color: "#f87171" }}>{resetPreview?.matchesCount || 0} matches</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
                  <span>Final Results Affected:</span>
                  <strong style={{ color: "#f87171" }}>{resetPreview?.resultsCount || 0} results</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Standings & Points Impact:</span>
                  <strong style={{ color: "#fbbf24" }}>Recalculated automatically</strong>
                </div>
              </div>

              {/* Preserve Registrations Checkbox (Checked by default) */}
              <div style={{ marginBottom: "18px", display: "flex", alignItems: "center", gap: "10px" }}>
                <input
                  type="checkbox"
                  id="preserve-reg-check"
                  checked={preserveRegistrations}
                  onChange={(e) => setPreserveRegistrations(e.target.checked)}
                  style={{ width: "18px", height: "18px", cursor: "pointer" }}
                />
                <label htmlFor="preserve-reg-check" style={{ fontSize: "0.9rem", cursor: "pointer" }}>
                  <strong>Preserve participant registrations</strong> ({resetPreview?.entriesCount || 0} entries
                  will remain intact)
                </label>
              </div>

              <div>
                <label className="sports-label" style={{ display: "block", marginBottom: "6px" }}>
                  Reset Reason (recorded in audit log):
                </label>
                <input
                  type="text"
                  className="sports-input"
                  style={{ width: "100%", boxSizing: "border-box" }}
                  value={resetReason}
                  onChange={(e) => setResetReason(e.target.value)}
                  placeholder="e.g. Rerunning bracket due to registration adjustments"
                />
              </div>
            </div>

            <div className="sports-modal-footer">
              <button
                onClick={() => setResetModalOpen(false)}
                className="sports-btn sports-btn-outline"
                disabled={resetLoading}
              >
                Cancel
              </button>
              <button
                onClick={handleExecuteReset}
                className="sports-btn sports-btn-danger"
                disabled={resetLoading}
              >
                {resetLoading ? "Resetting..." : "Confirm & Execute Reset"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          MODAL 3: DEPARTMENT POINTS BREAKDOWN
          ========================================================= */}
      {breakdownModalOpen && selectedBreakdownDept && (
        <div className="sports-modal-overlay">
          <div className="sports-modal" style={{ maxWidth: "680px" }}>
            <div className="sports-modal-header">
              <h3 className="sports-modal-title">
                Points Breakdown — {selectedBreakdownDept.department?.name || `Dept #${selectedBreakdownDept.departmentId}`}
              </h3>
              <button
                onClick={() => setBreakdownModalOpen(false)}
                style={{ background: "transparent", border: "none", color: "#9ca3af", fontSize: "1.2rem", cursor: "pointer" }}
              >
                ✕
              </button>
            </div>

            <div className="sports-modal-body">
              {breakdownLoading ? (
                <div style={{ padding: "20px", textAlign: "center", color: "#9ca3af" }}>
                  Loading itemized points ledger...
                </div>
              ) : (
                <>
                  <div style={{ display: "flex", gap: "16px", marginBottom: "20px" }}>
                    <div style={{ flex: 1, background: "#0d131f", padding: "14px", borderRadius: "10px", border: "1px solid #1f2937" }}>
                      <div style={{ fontSize: "0.75rem", color: "#9ca3af" }}>Competition Points</div>
                      <div style={{ fontSize: "1.4rem", fontWeight: "800", color: "#f3f4f6" }}>
                        {selectedBreakdownDept.competitionPoints ?? selectedBreakdownDept.totalPoints ?? 0}
                      </div>
                    </div>
                    <div style={{ flex: 1, background: "#0d131f", padding: "14px", borderRadius: "10px", border: "1px solid #1f2937" }}>
                      <div style={{ fontSize: "0.75rem", color: "#9ca3af" }}>Manual Adjustments</div>
                      <div style={{ fontSize: "1.4rem", fontWeight: "800", color: "#fbbf24" }}>
                        {selectedBreakdownDept.manualPoints || 0}
                      </div>
                    </div>
                    <div style={{ flex: 1, background: "#0d131f", padding: "14px", borderRadius: "10px", border: "1px solid #1f2937" }}>
                      <div style={{ fontSize: "0.75rem", color: "#9ca3af" }}>Total Points</div>
                      <div style={{ fontSize: "1.4rem", fontWeight: "800", color: "#f87171" }}>
                        {selectedBreakdownDept.totalPoints || 0}
                      </div>
                    </div>
                  </div>

                  {/* Competition Medals Breakdown */}
                  <h4 style={{ margin: "0 0 10px 0", fontSize: "0.95rem", color: "#f3f4f6" }}>
                    Competition Medals Earned
                  </h4>
                  <div className="sports-table-container" style={{ marginBottom: "20px" }}>
                    <table className="sports-table">
                      <thead>
                        <tr>
                          <th>Sport & Category</th>
                          <th>Position</th>
                          <th>Points Earned</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(selectedBreakdownDept.items || []).map((item, i) => (
                          <tr key={i}>
                            <td>{item.category || "Competition"}</td>
                            <td>
                              <span
                                className={`sports-badge ${
                                  item.position === "GOLD"
                                    ? "badge-gold"
                                    : item.position === "SILVER"
                                    ? "badge-silver"
                                    : "badge-bronze"
                                }`}
                              >
                                {item.position}
                              </span>
                            </td>
                            <td>
                              <strong>+{item.points} pts</strong>
                            </td>
                          </tr>
                        ))}
                        {(!selectedBreakdownDept.items || selectedBreakdownDept.items.length === 0) && (
                          <tr>
                            <td colSpan="3" className="sports-empty-state">
                              No competition podium points recorded yet.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Manual Point Adjustments */}
                  <h4 style={{ margin: "0 0 10px 0", fontSize: "0.95rem", color: "#f3f4f6" }}>
                    Manual Points Adjustments
                  </h4>
                  <div className="sports-table-container">
                    <table className="sports-table">
                      <thead>
                        <tr>
                          <th>Timestamp</th>
                          <th>Delta</th>
                          <th>Reason</th>
                          <th>Admin</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(selectedBreakdownDept.manualAdjustments || []).map((adj, i) => (
                          <tr key={i}>
                            <td style={{ fontSize: "0.8rem", color: "#9ca3af" }}>
                              {new Date(adj.createdAt).toLocaleDateString()}
                            </td>
                            <td>
                              <strong style={{ color: adj.deltaPoints >= 0 ? "#34d399" : "#f87171" }}>
                                {adj.deltaPoints >= 0 ? `+${adj.deltaPoints}` : adj.deltaPoints} pts
                              </strong>
                            </td>
                            <td>{adj.reason}</td>
                            <td>{adj.adminUser}</td>
                          </tr>
                        ))}
                        {(!selectedBreakdownDept.manualAdjustments ||
                          selectedBreakdownDept.manualAdjustments.length === 0) && (
                          <tr>
                            <td colSpan="4" className="sports-empty-state">
                              No manual adjustments for this department.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>

            <div className="sports-modal-footer">
              <button
                onClick={() => setBreakdownModalOpen(false)}
                className="sports-btn sports-btn-outline"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Admin;
