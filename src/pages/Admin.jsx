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

  // Redraw Category Modal
  const [redrawModalOpen, setRedrawModalOpen] = useState(false);
  const [redrawReason, setRedrawReason] = useState("");
  const [redrawLoading, setRedrawLoading] = useState(false);

  // Reschedule Match Modal
  const [rescheduleModalMatch, setRescheduleModalMatch] = useState(null);
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleVenue, setRescheduleVenue] = useState("");
  const [rescheduleConfirmLive, setRescheduleConfirmLive] = useState(false);
  const [rescheduleReason, setRescheduleReason] = useState("");
  const [rescheduleLoading, setRescheduleLoading] = useState(false);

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
  const [adjustMode, setAdjustMode] = useState("ADD");
  const [adjustReason, setAdjustReason] = useState("");
  const [adjustLoading, setAdjustLoading] = useState(false);
  const [adjustmentsList, setAdjustmentsList] = useState([]);

  // -------------------------------------------------------------
  // SIMPLE DIRECT POINT EDITING STATE
  // -------------------------------------------------------------
  const [editPointsInputs, setEditPointsInputs] = useState({});
  const [savingDeptId, setSavingDeptId] = useState(null);

  // -------------------------------------------------------------
  // WINNERS & RESULTS TAB STATE
  // -------------------------------------------------------------
  const [resultsFilterSport, setResultsFilterSport] = useState("ALL");
  const [resultsFilterCategory, setResultsFilterCategory] = useState("ALL");
  const [resultsFilterDept, setResultsFilterDept] = useState("ALL");
  const [resultsFilterStatus, setResultsFilterStatus] = useState("ALL");

  // Correct Result Modal State
  const [correctResultModalMatch, setCorrectResultModalMatch] = useState(null);
  const [correctWinnerId, setCorrectWinnerId] = useState("");
  const [correctScoreA, setCorrectScoreA] = useState("");
  const [correctScoreB, setCorrectScoreB] = useState("");
  const [correctDetail, setCorrectDetail] = useState("");
  const [correctReason, setCorrectReason] = useState("");
  const [correctLoading, setCorrectLoading] = useState(false);

  // Point Schemes State
  const [pointSchemes, setPointSchemes] = useState([]);
  const [showPointSchemes, setShowPointSchemes] = useState(false);
  const [editingSchemeCategoryId, setEditingSchemeCategoryId] = useState(null);
  const [schemeGold, setSchemeGold] = useState("");
  const [schemeSilver, setSchemeSilver] = useState("");
  const [schemeBronze, setSchemeBronze] = useState("");
  const [savingScheme, setSavingScheme] = useState(false);

  // Edit Category Podium Modal State
  const [editingPodiumCategory, setEditingPodiumCategory] = useState(null);
  const [editPodiumGoldId, setEditPodiumGoldId] = useState("");
  const [editPodiumSilverId, setEditPodiumSilverId] = useState("");
  const [editPodiumBronzeId, setEditPodiumBronzeId] = useState("");
  const [savingPodium, setSavingPodium] = useState(false);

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
      if (pointsJson.success) {
        const pTable = pointsJson.data || [];
        setPointTable(pTable);
        setEditPointsInputs((prev) => {
          const next = { ...prev };
          for (const dept of pTable) {
            const dId = dept.departmentId || dept.id;
            if (next[dId] === undefined) {
              next[dId] = String(dept.points ?? dept.totalPoints ?? 0);
            }
          }
          return next;
        });
      }
      if (resultsJson.success) setResults(resultsJson.data || []);

      if (liveRes.ok) {
        const liveJson = await liveRes.json();
        if (liveJson.success) setLiveMatches(liveJson.data || []);
      }
      if (deptsRes.ok) {
        const deptsJson = await deptsRes.json();
        if (deptsJson.success) setDepartments(deptsJson.data || []);
      }
      try {
        const adjRes = await adminFetch(`${API_URL}/point-table/adjustments`);
        const adjJson = await adjRes.json();
        if (adjJson.success) setAdjustmentsList(adjJson.data || []);
      } catch (e) {
        // ignore adjustments fetch err
      }
      try {
        const schemesRes = await adminFetch(`${API_URL}/point-schemes`);
        const schemesJson = await schemesRes.json();
        if (schemesJson.success) setPointSchemes(schemesJson.data || []);
      } catch (e) {
        // ignore point schemes fetch err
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
    if (!selectedTournamentCategory) {
      setError("Please select a tournament category first.");
      return;
    }

    const catName = activeCategoryForTournament?.name || "this category";
    const isTeam = currentDraw?.isTeam || (activeCategoryForTournament && (activeCategoryForTournament.type === "TEAM" || !["INDIVIDUAL", "PAIR"].includes(activeCategoryForTournament.type)));
    const confirmGen = window.confirm(
      `Generate randomized lot draw for ${catName}? This will distribute registered entries into ${isTeam ? "Group A & Group B (Round-Robin) followed by Semifinals, Final, and Third-Place Match" : "a Knockout Bracket with Byes and a Final Four Medal Stage"}.`
    );
    if (!confirmGen) return;

    setDrawLoading(true);
    setMessage("");
    setError("");

    try {
      const endpoint = currentDraw?.id
        ? `${API_URL}/draws/${currentDraw.id}/generate`
        : `${API_URL}/categories/${selectedTournamentCategory}/generate-draw`;
      const res = await adminFetch(endpoint, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to generate draw");
      }

      setMessage(`Tournament draw generated successfully for ${catName}!`);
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

  // Finalize Match & Declare Winner (or Draw for Group Matches)
  const handleFinalizeMatch = async () => {
    if (!managingMatch) return;
    const isGroupMatch = managingMatch?.matchNumber?.startsWith("Group") || managingMatch?.round?.name?.toLowerCase().includes("group");
    const isDraw = matchWinnerId === "DRAW";

    if (!isDraw && !matchWinnerId) {
      setError(isGroupMatch ? "Please select a winning participant or declare a Draw." : "Please select the winning participant to finalize the match.");
      return;
    }

    if (!isGroupMatch && isDraw) {
      setError("Knockout matches cannot end in a draw. Please select a winner.");
      return;
    }

    setMatchActionLoading(true);
    setError("");

    try {
      const res = await adminFetch(`${API_URL}/matches/${managingMatch.id}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          winnerEntryId: isDraw ? null : Number(matchWinnerId),
          isDraw: isDraw,
          scoreA: matchScoreA !== "" ? Number(matchScoreA) : 0,
          scoreB: matchScoreB !== "" ? Number(matchScoreB) : 0,
          detail: matchDetail || (isDraw ? "Match ended in a Draw" : "Finalized via Tournament management"),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to finalize match");
      }

      setMessage(isDraw ? `Match #${managingMatch.id} finalized as Draw! Group standings updated.` : `Match #${managingMatch.id} finalized! Winner advanced automatically.`);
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
  // REDRAW TOURNAMENT (LOTS & BRACKET REGENERATION)
  // =============================================================
  const handleOpenRedrawModal = () => {
    if (!selectedTournamentCategory) return;
    setRedrawReason("");
    setRedrawModalOpen(true);
  };

  const handleExecuteRedraw = async () => {
    if (!selectedTournamentCategory) return;
    setRedrawLoading(true);
    setMessage("");
    setError("");

    try {
      const res = await adminFetch(`${API_URL}/categories/${selectedTournamentCategory}/redraw`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirmRedraw: true,
          reason: redrawReason || "Tournament redrawn by administrator",
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to redraw tournament");
      }

      setMessage(data.message || "Tournament redraw completed successfully! Lots randomized and fresh fixtures generated.");
      setRedrawModalOpen(false);
      await fetchCategoryDraw(selectedTournamentCategory);
      await fetchAdminData();
    } catch (err) {
      setError(err.message || "Failed to redraw tournament");
    } finally {
      setRedrawLoading(false);
    }
  };

  // =============================================================
  // RESCHEDULE MATCH
  // =============================================================
  const handleOpenRescheduleModal = (match) => {
    setRescheduleModalMatch(match);
    if (match.scheduledAt) {
      const d = new Date(match.scheduledAt);
      const iso = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      setRescheduleDate(iso);
    } else {
      setRescheduleDate("");
    }
    setRescheduleVenue(match.venue || "");
    setRescheduleConfirmLive(false);
    setRescheduleReason("");
  };

  const handleSaveReschedule = async (e) => {
    e.preventDefault();
    if (!rescheduleModalMatch) return;
    setRescheduleLoading(true);
    setMessage("");
    setError("");

    try {
      const res = await adminFetch(`${API_URL}/matches/${rescheduleModalMatch.id}/reschedule`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scheduledAt: rescheduleDate ? new Date(rescheduleDate).toISOString() : null,
          venue: rescheduleVenue,
          confirmLiveReschedule: rescheduleConfirmLive,
          reason: rescheduleReason,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to reschedule match");
      }

      setMessage(data.message || `Match #${rescheduleModalMatch.id} schedule updated successfully!`);
      setRescheduleModalMatch(null);
      await fetchCategoryDraw(selectedTournamentCategory);
      await fetchAdminData();
    } catch (err) {
      setError(err.message || "Failed to reschedule match");
    } finally {
      setRescheduleLoading(false);
    }
  };

  // =============================================================
  // MANUAL POINT ADJUSTMENTS LIST & DELETE
  // =============================================================
  const fetchAdjustments = async () => {
    try {
      const res = await adminFetch(`${API_URL}/point-table/adjustments`);
      const data = await res.json();
      if (data.success) setAdjustmentsList(data.data || []);
    } catch (err) {
      console.error("Fetch adjustments error:", err);
    }
  };

  const handleDeleteAdjustment = async (adjId) => {
    if (!window.confirm("Delete this point adjustment? Department standings will be automatically recalculated.")) {
      return;
    }

    try {
      const res = await adminFetch(`${API_URL}/point-table/adjustments/${adjId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to delete adjustment");
      }

      setMessage("Point adjustment deleted and standings recalculated successfully.");
      await fetchAdjustments();
      await fetchAdminData();
    } catch (err) {
      setError(err.message || "Failed to delete adjustment");
    }
  };

  // =============================================================
  // 4. RESULTS & POINTS (STANDINGS, BREAKDOWN, ATHLETICS, EDIT POINTS)
  // =============================================================
  // -------------------------------------------------------------
  // SIMPLE DIRECT POINT EDITING HANDLERS
  // -------------------------------------------------------------
  const handleInputChange = (deptId, value) => {
    setEditPointsInputs((prev) => ({
      ...prev,
      [deptId]: value,
    }));
  };

  const handleResetInput = (deptId, currentTotal) => {
    setEditPointsInputs((prev) => ({
      ...prev,
      [deptId]: String(currentTotal),
    }));
  };

  const handleDirectSavePoints = async (dept) => {
    const deptId = dept.departmentId || dept.id;
    const currentTotal = Number(dept.points ?? dept.totalPoints ?? 0);
    const inputValue = editPointsInputs[deptId] !== undefined ? editPointsInputs[deptId] : String(currentTotal);
    const targetTotal = Number(inputValue);

    if (isNaN(targetTotal) || inputValue === "") {
      setError(`Please enter a valid numeric points value for ${dept.department?.name || 'this department'}.`);
      return;
    }

    if (targetTotal === currentTotal) {
      setMessage(`Department ${dept.department?.name || ''} total points are already ${currentTotal} pts. No change needed.`);
      return;
    }

    setSavingDeptId(deptId);
    setMessage("");
    setError("");

    try {
      const res = await adminFetch(`${API_URL}/point-table/adjust`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          departmentId: Number(deptId),
          points: targetTotal,
          mode: "SET_TOTAL",
          reason: "Admin direct points update",
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to update points");
      }

      setMessage(`✓ ${dept.department?.name || 'Department'} final points successfully updated to ${targetTotal} pts!`);
      setEditPointsInputs((prev) => ({
        ...prev,
        [deptId]: String(targetTotal),
      }));
      await fetchAdminData();
    } catch (err) {
      setError(err.message || "Failed to update points");
    } finally {
      setSavingDeptId(null);
    }
  };

  // -------------------------------------------------------------
  // POINT SCHEMES & RESULT MANAGEMENT HANDLERS
  // -------------------------------------------------------------
  const handleStartEditScheme = (scheme) => {
    setEditingSchemeCategoryId(scheme.categoryId);
    setSchemeGold(scheme.goldPoints !== null && scheme.goldPoints !== undefined ? String(scheme.goldPoints) : "5");
    setSchemeSilver(scheme.silverPoints !== null && scheme.silverPoints !== undefined ? String(scheme.silverPoints) : "3");
    setSchemeBronze(scheme.bronzePoints !== null && scheme.bronzePoints !== undefined ? String(scheme.bronzePoints) : "1");
  };

  const handleSaveScheme = async (categoryId) => {
    setSavingScheme(true);
    setMessage("");
    setError("");
    try {
      const res = await adminFetch(`${API_URL}/point-schemes/${categoryId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goldPoints: Number(schemeGold),
          silverPoints: Number(schemeSilver),
          bronzePoints: Number(schemeBronze),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to update point scheme");
      }
      setMessage(`✓ ${data.message}`);
      setEditingSchemeCategoryId(null);
      await fetchAdminData();
    } catch (err) {
      setError(err.message || "Failed to update point scheme");
    } finally {
      setSavingScheme(false);
    }
  };

  const handleDeleteResult = async (resultId) => {
    if (!window.confirm("Are you sure you want to delete this podium result? Department points will be recalculated.")) return;
    try {
      const res = await adminFetch(`${API_URL}/results/${resultId}`, { method: "DELETE" });
      const data = await res.json();
      if (res.ok) {
        setMessage("✓ Result removed and department standings recalculated.");
        await fetchAdminData();
      } else {
        setError(data.message || "Failed to delete result");
      }
    } catch (err) {
      setError(err.message || "Failed to delete result");
    }
  };

  const handleDeleteCategoryResults = async (categoryId) => {
    if (!window.confirm("Are you sure you want to clear results for this entire category? Points for all podium positions will be removed and standings recalculated.")) return;
    try {
      const res = await adminFetch(`${API_URL}/results/category/${categoryId}`, { method: "DELETE" });
      const data = await res.json();
      if (res.ok) {
        setMessage("✓ Category podium results cleared and department standings recalculated.");
        await fetchAdminData();
      } else {
        setError(data.message || "Failed to clear category results");
      }
    } catch (err) {
      setError(err.message || "Failed to clear category results");
    }
  };

  const handleOpenEditPodiumModal = (cat) => {
    const isAthletics = (cat.sport?.name || "").toLowerCase() === "athletics";
    if (isAthletics) {
      setAthleticsSportId(cat.sportId || cat.sport?.id || "");
      setAthleticsCategoryId(cat.id);
      const catResults = results.filter((r) => String(r.categoryId || r.category?.id) === String(cat.id));
      const goldR = catResults.find((r) => r.position === 1 || r.medal === "GOLD");
      const silverR = catResults.find((r) => r.position === 2 || r.medal === "SILVER");
      const bronzeR = catResults.find((r) => r.position === 3 || r.medal === "BRONZE");
      setAthleticsGoldId(goldR?.entryId ? String(goldR.entryId) : "");
      setAthleticsSilverId(silverR?.entryId ? String(silverR.entryId) : "");
      setAthleticsBronzeId(bronzeR?.entryId ? String(bronzeR.entryId) : "");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    setEditingPodiumCategory(cat);
    const catResults = results.filter((r) => String(r.categoryId || r.category?.id) === String(cat.id));
    const goldR = catResults.find((r) => r.position === 1 || r.medal === "GOLD");
    const silverR = catResults.find((r) => r.position === 2 || r.medal === "SILVER");
    const bronzeR = catResults.find((r) => r.position === 3 || r.medal === "BRONZE");
    setEditPodiumGoldId(goldR?.entryId ? String(goldR.entryId) : "");
    setEditPodiumSilverId(silverR?.entryId ? String(silverR.entryId) : "");
    setEditPodiumBronzeId(bronzeR?.entryId ? String(bronzeR.entryId) : "");
  };

  const handleSaveEditPodium = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!editingPodiumCategory || !editPodiumGoldId || !editPodiumSilverId) {
      setError("Please select both Gold and Silver winners.");
      return;
    }
    if (
      editPodiumGoldId === editPodiumSilverId ||
      (editPodiumBronzeId &&
        (editPodiumGoldId === editPodiumBronzeId ||
          editPodiumSilverId === editPodiumBronzeId))
    ) {
      setError("The same participant cannot win multiple podium positions.");
      return;
    }

    setSavingPodium(true);
    setMessage("");
    setError("");

    try {
      const res = await adminFetch(`${API_URL}/results/category/${editingPodiumCategory.id}/podium`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstEntryId: Number(editPodiumGoldId),
          secondEntryId: Number(editPodiumSilverId),
          thirdEntryId: editPodiumBronzeId ? Number(editPodiumBronzeId) : null,
          year: "2026-27",
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to update category podium");
      }
      setMessage(`✓ ${editingPodiumCategory.name} podium updated and department points recalculated!`);
      setEditingPodiumCategory(null);
      await fetchAdminData();
    } catch (err) {
      setError(err.message || "Failed to update category podium");
    } finally {
      setSavingPodium(false);
    }
  };

  // -------------------------------------------------------------
  // PDF EXPORT FUNCTIONS (WINNERS, ATHLETICS, POINTS TABLE)
  // -------------------------------------------------------------
  const downloadPointsTablePDF = () => {
    if (!pointTable.length) {
      setError("Point table is empty.");
      return;
    }
    const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    doc.setFontSize(18);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(30, 41, 59);
    doc.text("FAMT ARENA — ANNUAL SPORTS CHAMPIONSHIP", 14, 16);

    doc.setFontSize(11);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(71, 85, 105);
    doc.text("Official Department Championship Points Table (2026-27)", 14, 24);
    doc.setFontSize(9);
    doc.text(`Generated: ${new Date().toLocaleString("en-IN")}`, 14, 30);

    const head = [["Rank", "Department", "Gold Pts", "Silver Pts", "Bronze Pts", "Manual", "Total Points"]];
    const body = pointTable.map((dept, idx) => [
      `#${dept.rank || idx + 1}`,
      dept.department?.name || `Department #${dept.departmentId}`,
      `${dept.goldPoints ?? (dept.gold ? dept.gold * 5 : 0)} pts (${dept.gold || 0}🥇)`,
      `${dept.silverPoints ?? (dept.silver ? dept.silver * 3 : 0)} pts (${dept.silver || 0}🥈)`,
      `${dept.bronzePoints ?? (dept.bronze ? dept.bronze * 1 : 0)} pts (${dept.bronze || 0}🥉)`,
      (dept.manualPoints || 0) > 0 ? `+${dept.manualPoints} pts` : `${dept.manualPoints || 0} pts`,
      `${dept.points ?? dept.totalPoints ?? 0} pts`,
    ]);

    autoTable(doc, {
      startY: 34,
      head,
      body,
      theme: "striped",
      headStyles: { fillColor: [37, 99, 235], textColor: 255, fontStyle: "bold" },
      styles: { fontSize: 9, cellPadding: 3.5 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });

    doc.save("FAMT_Arena_Points_Table.pdf");
    setMessage("✓ Department Points Table PDF downloaded successfully.");
  };

  const downloadAllWinnersPDF = () => {
    if (!results.length) {
      setError("No competition results recorded yet.");
      return;
    }
    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    doc.setFontSize(18);
    doc.setFont("helvetica", "bold");
    doc.text("FAMT ARENA — OFFICIAL WINNERS & MEDALISTS DIRECTORY", 14, 16);

    doc.setFontSize(11);
    doc.setFont("helvetica", "normal");
    doc.text("Complete Game-wise and Category-wise Championship Results (2026-27)", 14, 24);
    doc.setFontSize(9);
    doc.text(`Generated: ${new Date().toLocaleString("en-IN")} | Total Medals Declared: ${results.length}`, 14, 30);

    const head = [["#", "Sport", "Category", "Medal", "Position", "Winner / Participant", "Department", "Points"]];
    const body = results.map((res, idx) => [
      idx + 1,
      res.category?.sport?.name || res.sport?.name || "Sport",
      res.category?.name || "Category",
      res.medal || (res.position === 1 ? "GOLD" : res.position === 2 ? "SILVER" : "BRONZE"),
      res.position === 1 ? "1st" : res.position === 2 ? "2nd" : res.position === 3 ? "3rd" : `${res.position}th`,
      getEntryName(res.entry || res.firstEntry, res.entryId || res.firstEntryId),
      getEntryDept(res.entry || res.firstEntry),
      `+${res.pointsAwarded ?? (res.position === 1 ? 5 : res.position === 2 ? 3 : 1)} pts`,
    ]);

    autoTable(doc, {
      startY: 34,
      head,
      body,
      theme: "striped",
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: "bold" },
      styles: { fontSize: 8.5, cellPadding: 2.5 },
    });

    doc.save("FAMT_Arena_Complete_Winners_Directory.pdf");
    setMessage("✓ Complete Winners & Medalists PDF downloaded successfully.");
  };

  const downloadSportWinnersPDF = (sportId) => {
    const targetSport = sports.find((s) => String(s.id) === String(sportId));
    const sportName = targetSport?.name || "Sport";
    const sportResults = results.filter(
      (r) =>
        String(r.category?.sportId || r.category?.sport?.id) === String(sportId) ||
        (r.category?.sport?.name || "").toLowerCase() === sportName.toLowerCase()
    );

    if (!sportResults.length) {
      setError(`No winners recorded yet for ${sportName}.`);
      return;
    }

    const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    doc.setFontSize(18);
    doc.setFont("helvetica", "bold");
    doc.text(`FAMT ARENA — ${sportName.toUpperCase()} WINNERS`, 14, 16);

    doc.setFontSize(11);
    doc.setFont("helvetica", "normal");
    doc.text(`Official Podium Winners and Championship Points Awarded (2026-27)`, 14, 24);
    doc.setFontSize(9);
    doc.text(`Generated: ${new Date().toLocaleString("en-IN")}`, 14, 30);

    const head = [["Category", "Position", "Medal", "Winner / Team", "Department", "Points"]];
    const body = sportResults.map((res) => [
      res.category?.name || "Category",
      res.position === 1 ? "1st Place" : res.position === 2 ? "2nd Place" : res.position === 3 ? "3rd Place" : `${res.position}th`,
      res.medal || (res.position === 1 ? "GOLD" : res.position === 2 ? "SILVER" : "BRONZE"),
      getEntryName(res.entry || res.firstEntry, res.entryId || res.firstEntryId),
      getEntryDept(res.entry || res.firstEntry),
      `+${res.pointsAwarded ?? (res.position === 1 ? 5 : res.position === 2 ? 3 : 1)} pts`,
    ]);

    autoTable(doc, {
      startY: 34,
      head,
      body,
      theme: "striped",
      headStyles: { fillColor: [245, 158, 11], textColor: [17, 24, 39], fontStyle: "bold" },
      styles: { fontSize: 9, cellPadding: 3 },
    });

    doc.save(`FAMT_Arena_${sportName}_Winners.pdf`);
    setMessage(`✓ ${sportName} Winners PDF downloaded successfully.`);
  };

  const downloadCategoryWinnersPDF = (categoryId) => {
    const catResults = results.filter((r) => String(r.categoryId || r.category?.id) === String(categoryId));
    const targetCategory = (sports.flatMap(s => s.categories || [])).find(c => String(c.id) === String(categoryId));
    const catName = targetCategory?.name || catResults[0]?.category?.name || "Category";
    const sportName = targetCategory?.sport?.name || catResults[0]?.category?.sport?.name || "Sport";

    if (!catResults.length) {
      setError(`No winners recorded yet for ${catName}.`);
      return;
    }

    const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    doc.setFontSize(18);
    doc.setFont("helvetica", "bold");
    doc.text("FAMT ARENA — EVENT RESULT CERTIFICATE", 14, 16);

    doc.setFontSize(12);
    doc.setFont("helvetica", "normal");
    doc.text(`${sportName} — ${catName}`, 14, 24);
    doc.setFontSize(9);
    doc.text(`Generated: ${new Date().toLocaleString("en-IN")}`, 14, 30);

    const head = [["Position", "Medal", "Winner / Team", "Department", "Points Awarded"]];
    const body = catResults.map((res) => [
      res.position === 1 ? "1st (Gold)" : res.position === 2 ? "2nd (Silver)" : res.position === 3 ? "3rd (Bronze)" : `${res.position}th`,
      res.medal || (res.position === 1 ? "GOLD" : res.position === 2 ? "SILVER" : "BRONZE"),
      getEntryName(res.entry || res.firstEntry, res.entryId || res.firstEntryId),
      getEntryDept(res.entry || res.firstEntry),
      `+${res.pointsAwarded ?? (res.position === 1 ? 5 : res.position === 2 ? 3 : 1)} pts`,
    ]);

    autoTable(doc, {
      startY: 34,
      head,
      body,
      theme: "grid",
      headStyles: { fillColor: [59, 130, 246], textColor: 255, fontStyle: "bold" },
      styles: { fontSize: 9.5, cellPadding: 3.5 },
    });

    doc.save(`FAMT_Arena_Result_${sportName}_${catName}.pdf`);
    setMessage(`✓ ${catName} Winners PDF downloaded successfully.`);
  };

  const downloadAthleticsWinnersPDF = () => {
    const athleticsResults = results.filter(
      (r) => (r.category?.sport?.name || "").toLowerCase() === "athletics"
    );

    if (!athleticsResults.length) {
      setError("No athletics winners recorded yet.");
      return;
    }

    const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    doc.setFontSize(18);
    doc.setFont("helvetica", "bold");
    doc.text("FAMT ARENA — ATHLETICS & TRACK WINNERS", 14, 16);

    doc.setFontSize(11);
    doc.setFont("helvetica", "normal");
    doc.text("Event-wise Gold, Silver, and Bronze Medalists (2026-27)", 14, 24);
    doc.setFontSize(9);
    doc.text(`Generated: ${new Date().toLocaleString("en-IN")}`, 14, 30);

    const head = [["Event", "Position", "Medal", "Athlete / Team", "Department", "Points"]];
    const body = athleticsResults.map((res) => [
      res.category?.name || "Event",
      res.position === 1 ? "1st Place" : res.position === 2 ? "2nd Place" : res.position === 3 ? "3rd Place" : `${res.position}th`,
      res.medal || (res.position === 1 ? "GOLD" : res.position === 2 ? "SILVER" : "BRONZE"),
      getEntryName(res.entry || res.firstEntry, res.entryId || res.firstEntryId),
      getEntryDept(res.entry || res.firstEntry),
      `+${res.pointsAwarded ?? (res.position === 1 ? 5 : res.position === 2 ? 3 : 1)} pts`,
    ]);

    autoTable(doc, {
      startY: 34,
      head,
      body,
      theme: "striped",
      headStyles: { fillColor: [16, 185, 129], textColor: 255, fontStyle: "bold" },
      styles: { fontSize: 8.5, cellPadding: 3 },
    });

    doc.save("FAMT_Arena_Athletics_Winners.pdf");
    setMessage("✓ Athletics Winners PDF downloaded successfully.");
  };

  // -------------------------------------------------------------
  // CORRECT MATCH RESULT HANDLERS
  // -------------------------------------------------------------
  const handleOpenCorrectResultModal = (match) => {
    setCorrectResultModalMatch(match);
    setCorrectWinnerId(match.winnerEntryId ? String(match.winnerEntryId) : "");
    setCorrectScoreA(match.score?.scoreA || "");
    setCorrectScoreB(match.score?.scoreB || "");
    setCorrectDetail(match.score?.detail || "");
    setCorrectReason("");
  };

  const handleSaveCorrectResult = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!correctResultModalMatch) return;
    setCorrectLoading(true);
    setMessage("");
    setError("");

    try {
      const res = await adminFetch(`${API_URL}/matches/${correctResultModalMatch.id}/correct-result`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          winnerEntryId: correctWinnerId ? Number(correctWinnerId) : null,
          scoreA: correctScoreA,
          scoreB: correctScoreB,
          detail: correctDetail,
          reason: correctReason || "Match result corrected by administrator",
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to correct match result");
      }
      setMessage(data.message || `Match #${correctResultModalMatch.id} result corrected and standings updated!`);
      setCorrectResultModalMatch(null);
      await fetchAdminData();
    } catch (err) {
      setError(err.message || "Failed to correct match result");
    } finally {
      setCorrectLoading(false);
    }
  };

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
      setError("Department, points value, and a mandatory recorded reason are required.");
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
          points: Number(adjustDelta),
          mode: adjustMode,
          reason: adjustReason.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to apply point adjustment");
      }

      setMessage(data.message || "Manual point adjustment recorded and ledger updated!");
      setAdjustDelta("");
      setAdjustReason("");
      await fetchAdjustments();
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

  const displayedMatches = useMemo(() => {
    if (selectedRoundNo === 0) return allDrawMatches;
    return activeRound?.matches || [];
  }, [selectedRoundNo, allDrawMatches, activeRound]);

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
          MAIN NAVIGATION BAR (DASHBOARD, REGISTRATIONS, TOURNAMENT, WINNERS & RESULTS, POINTS TABLE)
          ------------------------------------------------------- */}
      <nav className="sports-nav-bar">
        {[
          ["dashboard", "📊 Dashboard"],
          ["registrations", "👥 Registrations"],
          ["tournament", "🎲 Tournament"],
          ["results", "🏅 Winners & Results"],
          ["points", "🏆 Points Table"],
        ].map(([id, label]) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              className={`sports-nav-tab ${isActive ? "active" : ""}`}
              onClick={() => {
                setActiveTab(id);
                setMessage("");
                setError("");
              }}
            >
              {label}
            </button>
          );
        })}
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
                            {standing.points ?? standing.totalPoints ?? 0} pts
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

                    {/* Download, Redraw & Reset actions (visible once draw is generated) */}
                    {currentDraw?.rounds && currentDraw.rounds.length > 0 && (
                      <>
                        <button
                          onClick={handleOpenRedrawModal}
                          className="sports-btn sports-btn-warning sports-btn-sm"
                          title="Regenerate draw and randomize lots again"
                        >
                          🎲 Redraw Tournament
                        </button>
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

                {/* Bye Allocations Card (for Non-Team Knockouts) */}
                {!currentDraw?.isTeam && currentDraw?.byesCount > 0 && (
                  <div
                    className="sports-card"
                    style={{
                      borderLeft: "4px solid #3b82f6",
                      background: "linear-gradient(135deg, rgba(59, 130, 246, 0.08) 0%, rgba(17, 24, 39, 0.8) 100%)",
                      marginBottom: "20px",
                    }}
                  >
                    <div className="sports-card-header">
                      <div>
                        <h2 className="sports-card-title" style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          🎁 Bye Allocations ({currentDraw.byesCount} {currentDraw.byesCount === 1 ? "Entry" : "Entries"} via Lots)
                        </h2>
                        <p className="sports-card-subtitle">
                          Fairly allocated byes advancing competitors directly into subsequent rounds without fake matches or scores
                        </p>
                      </div>
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", marginTop: "8px" }}>
                      {(currentDraw.byeEntries || []).map((entry) => (
                        <div
                          key={entry.id}
                          style={{
                            background: "rgba(59, 130, 246, 0.15)",
                            border: "1px solid rgba(59, 130, 246, 0.4)",
                            borderRadius: "6px",
                            padding: "8px 14px",
                            display: "flex",
                            alignItems: "center",
                            gap: "8px",
                          }}
                        >
                          <span style={{ fontSize: "1.1rem" }}>⭐️</span>
                          <div>
                            <div style={{ fontWeight: "700", color: "#93c5fd", fontSize: "0.95rem" }}>
                              {entry.name || `Entry #${entry.id}`}
                            </div>
                            <div style={{ fontSize: "0.75rem", color: "#9ca3af" }}>
                              {entry.department?.name || entry.departmentName || "FAMT"} • Bye to Next Round
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Official Tournament Medalists Card (Shown once medals are declared or tournament completes) */}
                {currentDraw?.medalists && (currentDraw.medalists.gold || currentDraw.medalists.silver || currentDraw.medalists.bronze || currentDraw.medalists.fourth) && (
                  <div
                    className="sports-card"
                    style={{
                      borderLeft: "4px solid #f59e0b",
                      background: "linear-gradient(135deg, rgba(245, 158, 11, 0.08) 0%, rgba(17, 24, 39, 0.8) 100%)",
                      marginBottom: "20px",
                    }}
                  >
                    <div className="sports-card-header">
                      <div>
                        <h2 className="sports-card-title" style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          🏆 Official Tournament Medalists
                        </h2>
                        <p className="sports-card-subtitle">
                          Podium finishers and automatic departmental championship points
                        </p>
                      </div>
                    </div>
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                        gap: "14px",
                        marginTop: "8px",
                      }}
                    >
                      {/* Gold */}
                      <div
                        style={{
                          background: "rgba(254, 243, 199, 0.06)",
                          border: "1px solid rgba(245, 158, 11, 0.4)",
                          borderRadius: "8px",
                          padding: "16px",
                          textAlign: "center",
                        }}
                      >
                        <div style={{ fontSize: "2rem" }}>🥇</div>
                        <div style={{ fontSize: "0.75rem", color: "#fbbf24", fontWeight: "700", textTransform: "uppercase", letterSpacing: "1px", marginTop: "4px" }}>
                          Gold Medalist (1st)
                        </div>
                        <div style={{ fontSize: "1.05rem", fontWeight: "700", color: "#f3f4f6", marginTop: "4px" }}>
                          {currentDraw.medalists.gold?.name || "TBD"}
                        </div>
                        <div style={{ fontSize: "0.8rem", color: "#9ca3af" }}>
                          {currentDraw.medalists.gold?.departmentName || "—"}
                        </div>
                      </div>

                      {/* Silver */}
                      <div
                        style={{
                          background: "rgba(243, 244, 246, 0.06)",
                          border: "1px solid rgba(156, 163, 175, 0.4)",
                          borderRadius: "8px",
                          padding: "16px",
                          textAlign: "center",
                        }}
                      >
                        <div style={{ fontSize: "2rem" }}>🥈</div>
                        <div style={{ fontSize: "0.75rem", color: "#d1d5db", fontWeight: "700", textTransform: "uppercase", letterSpacing: "1px", marginTop: "4px" }}>
                          Silver Medalist (2nd)
                        </div>
                        <div style={{ fontSize: "1.05rem", fontWeight: "700", color: "#f3f4f6", marginTop: "4px" }}>
                          {currentDraw.medalists.silver?.name || "TBD"}
                        </div>
                        <div style={{ fontSize: "0.8rem", color: "#9ca3af" }}>
                          {currentDraw.medalists.silver?.departmentName || "—"}
                        </div>
                      </div>

                      {/* Bronze */}
                      <div
                        style={{
                          background: "rgba(254, 215, 170, 0.06)",
                          border: "1px solid rgba(217, 119, 6, 0.4)",
                          borderRadius: "8px",
                          padding: "16px",
                          textAlign: "center",
                        }}
                      >
                        <div style={{ fontSize: "2rem" }}>🥉</div>
                        <div style={{ fontSize: "0.75rem", color: "#f97316", fontWeight: "700", textTransform: "uppercase", letterSpacing: "1px", marginTop: "4px" }}>
                          Bronze Medalist (3rd)
                        </div>
                        <div style={{ fontSize: "1.05rem", fontWeight: "700", color: "#f3f4f6", marginTop: "4px" }}>
                          {currentDraw.medalists.bronze?.name || "TBD"}
                        </div>
                        <div style={{ fontSize: "0.8rem", color: "#9ca3af" }}>
                          {currentDraw.medalists.bronze?.departmentName || "—"}
                        </div>
                      </div>

                      {/* Fourth Place */}
                      {currentDraw.medalists.fourth && (
                        <div
                          style={{
                            background: "rgba(107, 114, 128, 0.06)",
                            border: "1px solid rgba(75, 85, 99, 0.4)",
                            borderRadius: "8px",
                            padding: "16px",
                            textAlign: "center",
                          }}
                        >
                          <div style={{ fontSize: "2rem" }}>🎖️</div>
                          <div style={{ fontSize: "0.75rem", color: "#9ca3af", fontWeight: "700", textTransform: "uppercase", letterSpacing: "1px", marginTop: "4px" }}>
                            Fourth Place
                          </div>
                          <div style={{ fontSize: "1.05rem", fontWeight: "700", color: "#f3f4f6", marginTop: "4px" }}>
                            {currentDraw.medalists.fourth.name || "TBD"}
                          </div>
                          <div style={{ fontSize: "0.8rem", color: "#9ca3af" }}>
                            {currentDraw.medalists.fourth.departmentName || "—"}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Team Event: Group Stage Standings Card */}
                {currentDraw?.isTeam && currentDraw.groupStandings && (currentDraw.groupStandings.groupA?.length > 0 || currentDraw.groupStandings.groupB?.length > 0) && (
                  <div className="sports-card" style={{ marginBottom: "20px" }}>
                    <div className="sports-card-header">
                      <div>
                        <h2 className="sports-card-title">📊 Group Stage Standings</h2>
                        <p className="sports-card-subtitle">
                          Round-Robin Points Table (Win = 2 pts, Draw = 1 pt, Loss = 0 pts). Top 2 teams from each group qualify for Semifinals.
                        </p>
                      </div>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(440px, 1fr))", gap: "16px" }}>
                      {/* Group A */}
                      <div style={{ background: "rgba(15, 23, 42, 0.6)", borderRadius: "8px", border: "1px solid #334155", overflow: "hidden" }}>
                        <div style={{ padding: "12px 16px", background: "#1e293b", fontWeight: "700", color: "#60a5fa", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <span>GROUP A</span>
                          <span style={{ fontSize: "0.75rem", color: "#94a3b8" }}>Rank 1 vs Group B #2 in Semifinals</span>
                        </div>
                        <div className="sports-table-container">
                          <table className="sports-table" style={{ fontSize: "0.85rem" }}>
                            <thead>
                              <tr>
                                <th>#</th>
                                <th>Team</th>
                                <th>Dept</th>
                                <th title="Played">P</th>
                                <th title="Won">W</th>
                                <th title="Drawn">D</th>
                                <th title="Lost">L</th>
                                <th title="Points">Pts</th>
                                <th title="Score Diff">SD</th>
                                <th>Status</th>
                              </tr>
                            </thead>
                            <tbody>
                              {(currentDraw.groupStandings.groupA || []).map((row) => (
                                <tr key={row.entryId} style={{ background: row.qualified ? "rgba(16, 185, 129, 0.08)" : "transparent" }}>
                                  <td><strong>#{row.rank}</strong></td>
                                  <td><strong style={{ color: row.qualified ? "#34d399" : "#f3f4f6" }}>{row.entryName}</strong></td>
                                  <td style={{ color: "#9ca3af" }}>{row.departmentName}</td>
                                  <td>{row.played}</td>
                                  <td>{row.won}</td>
                                  <td>{row.drawn}</td>
                                  <td>{row.lost}</td>
                                  <td><strong style={{ color: "#fbbf24" }}>{row.points}</strong></td>
                                  <td style={{ color: row.scoreDiff > 0 ? "#34d399" : row.scoreDiff < 0 ? "#f87171" : "#9ca3af" }}>
                                    {row.scoreDiff > 0 ? `+${row.scoreDiff}` : row.scoreDiff}
                                  </td>
                                  <td>
                                    {row.qualified ? (
                                      <span className="sports-badge badge-completed" style={{ fontSize: "0.7rem", padding: "2px 6px" }}>
                                        Top 2 (SF)
                                      </span>
                                    ) : (
                                      <span style={{ color: "#64748b", fontSize: "0.75rem" }}>—</span>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      {/* Group B */}
                      <div style={{ background: "rgba(15, 23, 42, 0.6)", borderRadius: "8px", border: "1px solid #334155", overflow: "hidden" }}>
                        <div style={{ padding: "12px 16px", background: "#1e293b", fontWeight: "700", color: "#a78bfa", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <span>GROUP B</span>
                          <span style={{ fontSize: "0.75rem", color: "#94a3b8" }}>Rank 1 vs Group A #2 in Semifinals</span>
                        </div>
                        <div className="sports-table-container">
                          <table className="sports-table" style={{ fontSize: "0.85rem" }}>
                            <thead>
                              <tr>
                                <th>#</th>
                                <th>Team</th>
                                <th>Dept</th>
                                <th title="Played">P</th>
                                <th title="Won">W</th>
                                <th title="Drawn">D</th>
                                <th title="Lost">L</th>
                                <th title="Points">Pts</th>
                                <th title="Score Diff">SD</th>
                                <th>Status</th>
                              </tr>
                            </thead>
                            <tbody>
                              {(currentDraw.groupStandings.groupB || []).map((row) => (
                                <tr key={row.entryId} style={{ background: row.qualified ? "rgba(16, 185, 129, 0.08)" : "transparent" }}>
                                  <td><strong>#{row.rank}</strong></td>
                                  <td><strong style={{ color: row.qualified ? "#a78bfa" : "#f3f4f6" }}>{row.entryName}</strong></td>
                                  <td style={{ color: "#9ca3af" }}>{row.departmentName}</td>
                                  <td>{row.played}</td>
                                  <td>{row.won}</td>
                                  <td>{row.drawn}</td>
                                  <td>{row.lost}</td>
                                  <td><strong style={{ color: "#fbbf24" }}>{row.points}</strong></td>
                                  <td style={{ color: row.scoreDiff > 0 ? "#34d399" : row.scoreDiff < 0 ? "#f87171" : "#9ca3af" }}>
                                    {row.scoreDiff > 0 ? `+${row.scoreDiff}` : row.scoreDiff}
                                  </td>
                                  <td>
                                    {row.qualified ? (
                                      <span className="sports-badge badge-completed" style={{ fontSize: "0.7rem", padding: "2px 6px" }}>
                                        Top 2 (SF)
                                      </span>
                                    ) : (
                                      <span style={{ color: "#64748b", fontSize: "0.75rem" }}>—</span>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Round Selector Tabs */}
                {currentDraw?.rounds && currentDraw.rounds.length > 0 && (
                  <div className="sports-round-pills">
                    <button
                      className={`sports-round-pill ${selectedRoundNo === 0 ? "active" : ""}`}
                      onClick={() => setSelectedRoundNo(0)}
                    >
                      All Fixtures ({completedDrawMatches.length}/{allDrawMatches.length})
                    </button>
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
                        {selectedRoundNo === 0
                          ? "All Tournament Fixtures"
                          : `${activeRound?.name || `Round ${selectedRoundNo}`} Fixtures`}
                      </h2>
                      <p className="sports-card-subtitle">
                        Manage live scores, declare winners, record draws, and advance stages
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
                            <th>Stage / Round</th>
                            <th>Participant A</th>
                            <th style={{ textAlign: "center" }}>Score</th>
                            <th>Participant B</th>
                            <th>Status</th>
                            <th style={{ textAlign: "right" }}>Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(displayedMatches || []).map((match, idx) => (
                            <tr key={match.id}>
                              <td>
                                <strong>#{match.id}</strong>
                                {match.matchNumber && (
                                  <div style={{ fontSize: "0.75rem", color: "#60a5fa", fontWeight: "700", marginTop: "2px" }}>
                                    {match.matchNumber}
                                  </div>
                                )}
                                {match.scheduledAt && (
                                  <div style={{ fontSize: "0.72rem", color: "#a78bfa", marginTop: "2px" }}>
                                    📅 {new Date(match.scheduledAt).toLocaleDateString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                                  </div>
                                )}
                                {match.venue && (
                                  <div style={{ fontSize: "0.72rem", color: "#9ca3af" }}>
                                    📍 {match.venue}
                                  </div>
                                )}
                              </td>
                              <td>{match.round?.name || activeRound?.name || `Round ${match.roundNo || activeRound?.roundNo || 1}`}</td>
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
                                {match.isDraw && (
                                  <div style={{ fontSize: "0.75rem", color: "#fbbf24", fontWeight: "700" }}>
                                    DRAW
                                  </div>
                                )}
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
                              <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                                <button
                                  onClick={() => handleOpenRescheduleModal(match)}
                                  className="sports-btn sports-btn-secondary sports-btn-sm"
                                  style={{ marginRight: "6px" }}
                                  title="Change date, time, or court venue"
                                >
                                  📅 Reschedule
                                </button>
                                <button
                                  onClick={() => handleOpenManageModal(match)}
                                  className="sports-btn sports-btn-primary sports-btn-sm"
                                >
                                  ⚙️ Manage
                                </button>
                              </td>
                            </tr>
                          ))}

                          {(!displayedMatches || displayedMatches.length === 0) && (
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
            TAB 4: WINNERS AND RESULTS
            ===================================================== */}
        {activeTab === "results" && (
          <div>
            {/* Top Toolbar: Title, Quick PDF Downloads */}
            <div className="sports-card" style={{ marginBottom: "20px" }}>
              <div className="sports-card-header">
                <div>
                  <h2 className="sports-card-title">🏅 Official Winners & Championship Results</h2>
                  <p className="sports-card-subtitle">
                    Game-wise and category-wise podium standings, direct athletics podium scoring, and official PDF certificate downloads.
                  </p>
                </div>
                <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                  <button
                    onClick={downloadAllWinnersPDF}
                    className="sports-btn sports-btn-primary sports-btn-sm"
                    style={{ background: "#2563eb", borderColor: "#3b82f6", fontWeight: "700" }}
                    title="Download complete directory of all declared winners across sports and categories"
                  >
                    📄 Complete Winners PDF
                  </button>
                  <button
                    onClick={downloadAthleticsWinnersPDF}
                    className="sports-btn sports-btn-secondary sports-btn-sm"
                    title="Download track and field event winners list"
                  >
                    🏃 Athletics Winners PDF
                  </button>
                  {resultsFilterSport !== "ALL" && (
                    <button
                      onClick={() => downloadSportWinnersPDF(resultsFilterSport)}
                      className="sports-btn sports-btn-warning sports-btn-sm"
                      title="Download podium results for selected sport"
                    >
                      🏆 Selected Sport PDF
                    </button>
                  )}
                  {resultsFilterCategory !== "ALL" && (
                    <button
                      onClick={() => downloadCategoryWinnersPDF(resultsFilterCategory)}
                      className="sports-btn sports-btn-outline sports-btn-sm"
                      title="Download certificate PDF for selected category"
                    >
                      📜 Category Certificate PDF
                    </button>
                  )}
                </div>
              </div>

              {/* Filters Toolbar */}
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "12px",
                  alignItems: "center",
                  padding: "16px",
                  background: "rgba(255, 255, 255, 0.03)",
                  borderRadius: "8px",
                  marginTop: "12px",
                  border: "1px solid rgba(255, 255, 255, 0.08)",
                }}
              >
                {/* Sport Filter */}
                <div style={{ flex: "1 1 180px" }}>
                  <label className="sports-label" style={{ display: "block", marginBottom: "4px" }}>
                    Sport / Game:
                  </label>
                  <select
                    className="sports-select"
                    style={{ width: "100%" }}
                    value={resultsFilterSport}
                    onChange={(e) => {
                      setResultsFilterSport(e.target.value);
                      setResultsFilterCategory("ALL");
                    }}
                  >
                    <option value="ALL">All Sports</option>
                    {sports.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Category Filter */}
                <div style={{ flex: "1 1 180px" }}>
                  <label className="sports-label" style={{ display: "block", marginBottom: "4px" }}>
                    Category / Event:
                  </label>
                  <select
                    className="sports-select"
                    style={{ width: "100%" }}
                    value={resultsFilterCategory}
                    onChange={(e) => setResultsFilterCategory(e.target.value)}
                  >
                    <option value="ALL">All Categories</option>
                    {(resultsFilterSport === "ALL"
                      ? sports.flatMap((s) => s.categories || [])
                      : (sports.find((s) => String(s.id) === String(resultsFilterSport))?.categories || [])
                    ).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Department Filter */}
                <div style={{ flex: "1 1 180px" }}>
                  <label className="sports-label" style={{ display: "block", marginBottom: "4px" }}>
                    Winning Department:
                  </label>
                  <select
                    className="sports-select"
                    style={{ width: "100%" }}
                    value={resultsFilterDept}
                    onChange={(e) => setResultsFilterDept(e.target.value)}
                  >
                    <option value="ALL">All Departments</option>
                    {pointTable.map((pt) => {
                      const d = pt.department;
                      if (!d) return null;
                      return (
                        <option key={d.id} value={d.id}>
                          {d.name} {d.code ? `(${d.code})` : ""}
                        </option>
                      );
                    })}
                  </select>
                </div>

                {/* Status Filter */}
                <div style={{ flex: "1 1 150px" }}>
                  <label className="sports-label" style={{ display: "block", marginBottom: "4px" }}>
                    Status:
                  </label>
                  <select
                    className="sports-select"
                    style={{ width: "100%" }}
                    value={resultsFilterStatus}
                    onChange={(e) => setResultsFilterStatus(e.target.value)}
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="COMPLETED">Completed Podiums</option>
                    <option value="PENDING">Pending Categories</option>
                  </select>
                </div>

                {(resultsFilterSport !== "ALL" ||
                  resultsFilterCategory !== "ALL" ||
                  resultsFilterDept !== "ALL" ||
                  resultsFilterStatus !== "ALL") && (
                  <div style={{ alignSelf: "flex-end" }}>
                    <button
                      onClick={() => {
                        setResultsFilterSport("ALL");
                        setResultsFilterCategory("ALL");
                        setResultsFilterDept("ALL");
                        setResultsFilterStatus("ALL");
                      }}
                      className="sports-btn sports-btn-outline sports-btn-sm"
                      style={{ height: "38px" }}
                    >
                      Reset Filters
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Direct Podium Submission Form for Athletics */}
            <div className="sports-card" style={{ marginBottom: "24px" }}>
              <div className="sports-card-header">
                <div>
                  <h2 className="sports-card-title">🏃 Athletics — Direct Winner Selection</h2>
                  <p className="sports-card-subtitle">
                    Select 1st (Gold), 2nd (Silver), and 3rd (Bronze) winners directly for track and field events (100m, 200m, 400m, 800m, Relay, Shotput, Discus, Javelin, Long Jump). Points are awarded dynamically based on category scheme without tournament brackets.
                  </p>
                </div>
              </div>

              <form onSubmit={handleSubmitAthleticsPodium}>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "16px", marginBottom: "16px" }}>
                  <div>
                    <label className="sports-label" style={{ display: "block", marginBottom: "6px" }}>
                      1. Select Sport:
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
                      2. Select Athletics Event / Category:
                    </label>
                    <select
                      className="sports-select"
                      style={{ width: "100%" }}
                      value={athleticsCategoryId}
                      onChange={(e) => {
                        const catId = e.target.value;
                        setAthleticsCategoryId(catId);
                        const existingCatResults = results.filter(r => String(r.categoryId || r.category?.id) === String(catId));
                        const goldR = existingCatResults.find(r => r.position === 1 || r.medal === "GOLD");
                        const silverR = existingCatResults.find(r => r.position === 2 || r.medal === "SILVER");
                        const bronzeR = existingCatResults.find(r => r.position === 3 || r.medal === "BRONZE");
                        setAthleticsGoldId(goldR?.entryId ? String(goldR.entryId) : "");
                        setAthleticsSilverId(silverR?.entryId ? String(silverR.entryId) : "");
                        setAthleticsBronzeId(bronzeR?.entryId ? String(bronzeR.entryId) : "");
                      }}
                    >
                      <option value="">-- Select Event --</option>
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

                {athleticsCategoryId && (() => {
                  const catEntries = entries.filter(
                    (e) => String(e.categoryId || e.category?.id) === String(athleticsCategoryId)
                  );
                  const selectedCategoryObj = (sports.flatMap(s => s.categories || [])).find(c => String(c.id) === String(athleticsCategoryId));
                  const isRelay = (selectedCategoryObj?.name || "").toLowerCase().includes("relay");
                  const existingCatResults = results.filter(r => String(r.categoryId || r.category?.id) === String(athleticsCategoryId));
                  const isAlreadyDeclared = existingCatResults.length > 0;

                  return (
                    <div>
                      {isAlreadyDeclared && (
                        <div
                          style={{
                            background: "rgba(59, 130, 246, 0.1)",
                            border: "1px solid rgba(59, 130, 246, 0.3)",
                            borderRadius: "8px",
                            padding: "10px 14px",
                            marginBottom: "16px",
                            fontSize: "0.85rem",
                            color: "#93c5fd",
                          }}
                        >
                          ℹ️ <strong>Podium Already Declared for this Event:</strong> Submitting again will update the recorded winners and safely recalculate department points without duplication.
                        </div>
                      )}

                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "16px", marginBottom: "20px" }}>
                        <div style={{ background: "rgba(251, 191, 36, 0.06)", border: "1px solid rgba(251, 191, 36, 0.3)", borderRadius: "8px", padding: "12px" }}>
                          <label className="sports-label" style={{ display: "block", marginBottom: "6px", color: "#fbbf24", fontWeight: "700" }}>
                            🥇 1st Place — Gold Medal ({isRelay ? "15 pts" : "5 pts"}):
                          </label>
                          <select
                            className="sports-select"
                            style={{ width: "100%" }}
                            value={athleticsGoldId}
                            onChange={(e) => setAthleticsGoldId(e.target.value)}
                            required
                          >
                            <option value="">-- Select Winner --</option>
                            {catEntries.map((entry) => (
                              <option key={entry.id} value={entry.id}>
                                {getEntryName(entry, entry.id)} ({getEntryDept(entry)})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div style={{ background: "rgba(229, 231, 235, 0.06)", border: "1px solid rgba(229, 231, 235, 0.3)", borderRadius: "8px", padding: "12px" }}>
                          <label className="sports-label" style={{ display: "block", marginBottom: "6px", color: "#e5e7eb", fontWeight: "700" }}>
                            🥈 2nd Place — Silver Medal ({isRelay ? "10 pts" : "3 pts"}):
                          </label>
                          <select
                            className="sports-select"
                            style={{ width: "100%" }}
                            value={athleticsSilverId}
                            onChange={(e) => setAthleticsSilverId(e.target.value)}
                            required
                          >
                            <option value="">-- Select 2nd Place --</option>
                            {catEntries.map((entry) => (
                              <option key={entry.id} value={entry.id}>
                                {getEntryName(entry, entry.id)} ({getEntryDept(entry)})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div style={{ background: "rgba(245, 158, 11, 0.06)", border: "1px solid rgba(245, 158, 11, 0.3)", borderRadius: "8px", padding: "12px" }}>
                          <label className="sports-label" style={{ display: "block", marginBottom: "6px", color: "#f59e0b", fontWeight: "700" }}>
                            🥉 3rd Place — Bronze Medal ({isRelay ? "5 pts" : "1 pt"}):
                          </label>
                          <select
                            className="sports-select"
                            style={{ width: "100%" }}
                            value={athleticsBronzeId}
                            onChange={(e) => setAthleticsBronzeId(e.target.value)}
                            required
                          >
                            <option value="">-- Select 3rd Place --</option>
                            {catEntries.map((entry) => (
                              <option key={entry.id} value={entry.id}>
                                {getEntryName(entry, entry.id)} ({getEntryDept(entry)})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                        <button
                          type="submit"
                          className="sports-btn sports-btn-primary"
                          style={{ background: "#10b981", borderColor: "#059669", fontWeight: "700", padding: "10px 24px" }}
                          disabled={athleticsSubmitting || catEntries.length < 3}
                        >
                          {athleticsSubmitting ? "Saving Podium..." : "💾 Submit Podium & Award Department Points"}
                        </button>
                        {isAlreadyDeclared && (
                          <button
                            type="button"
                            onClick={() => handleDeleteCategoryResults(athleticsCategoryId)}
                            className="sports-btn sports-btn-danger sports-btn-sm"
                            title="Clear podium results and remove awarded points for this event"
                          >
                            🗑️ Clear Podium Results
                          </button>
                        )}
                        {catEntries.length < 3 && (
                          <span style={{ fontSize: "0.85rem", color: "#f87171" }}>
                            ⚠️ At least 3 registered participants required to award full podium (Currently: {catEntries.length}).
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </form>
            </div>

            {/* Game-wise and Category-wise Winners Directory */}
            {sports
              .filter((sport) => resultsFilterSport === "ALL" || String(sport.id) === String(resultsFilterSport))
              .map((sport) => {
                const sportCategories = (sport.categories || []).filter((cat) => {
                  if (resultsFilterCategory !== "ALL" && String(cat.id) !== String(resultsFilterCategory)) {
                    return false;
                  }
                  const catResults = results.filter((r) => String(r.categoryId || r.category?.id) === String(cat.id));
                  const isCompleted = catResults.length > 0;

                  if (resultsFilterStatus === "COMPLETED" && !isCompleted) return false;
                  if (resultsFilterStatus === "PENDING" && isCompleted) return false;

                  if (resultsFilterDept !== "ALL") {
                    const deptFound = catResults.some(
                      (r) =>
                        String(r.departmentId || r.entry?.departmentId || r.entry?.department?.id) === String(resultsFilterDept)
                    );
                    if (!deptFound) return false;
                  }
                  return true;
                });

                if (sportCategories.length === 0) return null;

                return (
                  <div key={sport.id} className="sports-card" style={{ marginBottom: "24px" }}>
                    <div className="sports-card-header" style={{ borderBottom: "1px solid rgba(255,255,255,0.08)", paddingBottom: "14px" }}>
                      <div>
                        <h3 className="sports-card-title" style={{ fontSize: "1.25rem", color: "#f3f4f6" }}>
                          🏅 {sport.name}
                        </h3>
                        <p className="sports-card-subtitle">
                          {sportCategories.length} Categories / Events under this sport
                        </p>
                      </div>
                      <div style={{ display: "flex", gap: "8px" }}>
                        <button
                          onClick={() => downloadSportWinnersPDF(sport.id)}
                          className="sports-btn sports-btn-secondary sports-btn-sm"
                          title={`Download official PDF report for ${sport.name}`}
                        >
                          📄 Download {sport.name} PDF
                        </button>
                      </div>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(360px, 1fr))", gap: "16px", marginTop: "16px" }}>
                      {sportCategories.map((cat) => {
                        const catResults = results.filter((r) => String(r.categoryId || r.category?.id) === String(cat.id));
                        const isCompleted = catResults.length > 0;
                        const gold = catResults.find((r) => r.position === 1 || r.medal === "GOLD");
                        const silver = catResults.find((r) => r.position === 2 || r.medal === "SILVER");
                        const bronze = catResults.find((r) => r.position === 3 || r.medal === "BRONZE");

                        return (
                          <div
                            key={cat.id}
                            style={{
                              background: isCompleted ? "rgba(16, 185, 129, 0.04)" : "rgba(30, 41, 59, 0.5)",
                              border: isCompleted ? "1px solid rgba(16, 185, 129, 0.3)" : "1px solid rgba(255, 255, 255, 0.08)",
                              borderRadius: "10px",
                              padding: "16px",
                              display: "flex",
                              flexDirection: "column",
                              justifyContent: "space-between",
                            }}
                          >
                            <div>
                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "10px" }}>
                                <div>
                                  <h4 style={{ margin: 0, fontSize: "1.05rem", color: "#f9fafb" }}>{cat.name}</h4>
                                  <span style={{ fontSize: "0.75rem", color: "#9ca3af", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                                    {cat.entryType || (isTeamCategory(cat.name) ? "TEAM" : "INDIVIDUAL")}
                                  </span>
                                </div>
                                <span
                                  className="sports-badge"
                                  style={{
                                    background: isCompleted ? "rgba(16, 185, 129, 0.2)" : "rgba(245, 158, 11, 0.2)",
                                    color: isCompleted ? "#34d399" : "#fbbf24",
                                    fontWeight: "700",
                                    fontSize: "0.75rem",
                                  }}
                                >
                                  {isCompleted ? "🟢 COMPLETED" : "⏳ PENDING"}
                                </span>
                              </div>

                              {isCompleted ? (
                                <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "12px" }}>
                                  {/* Gold */}
                                  <div
                                    style={{
                                      display: "flex",
                                      justifyContent: "space-between",
                                      alignItems: "center",
                                      background: "rgba(251, 191, 36, 0.1)",
                                      border: "1px solid rgba(251, 191, 36, 0.3)",
                                      borderRadius: "6px",
                                      padding: "8px 12px",
                                    }}
                                  >
                                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                      <span style={{ fontSize: "1.2rem" }}>🥇</span>
                                      <div>
                                        <div style={{ fontWeight: "700", color: "#fbbf24", fontSize: "0.95rem" }}>
                                          {getEntryName(gold?.entry, gold?.entryId)}
                                        </div>
                                        <div style={{ fontSize: "0.75rem", color: "#d1d5db" }}>
                                          {getEntryDept(gold?.entry)}
                                        </div>
                                      </div>
                                    </div>
                                    <span style={{ fontWeight: "700", color: "#fbbf24", fontSize: "0.9rem" }}>
                                      +{gold?.pointsAwarded ?? 0} pts
                                    </span>
                                  </div>

                                  {/* Silver */}
                                  <div
                                    style={{
                                      display: "flex",
                                      justifyContent: "space-between",
                                      alignItems: "center",
                                      background: "rgba(229, 231, 235, 0.08)",
                                      border: "1px solid rgba(229, 231, 235, 0.25)",
                                      borderRadius: "6px",
                                      padding: "8px 12px",
                                    }}
                                  >
                                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                      <span style={{ fontSize: "1.2rem" }}>🥈</span>
                                      <div>
                                        <div style={{ fontWeight: "700", color: "#e5e7eb", fontSize: "0.95rem" }}>
                                          {getEntryName(silver?.entry, silver?.entryId)}
                                        </div>
                                        <div style={{ fontSize: "0.75rem", color: "#9ca3af" }}>
                                          {getEntryDept(silver?.entry)}
                                        </div>
                                      </div>
                                    </div>
                                    <span style={{ fontWeight: "700", color: "#e5e7eb", fontSize: "0.9rem" }}>
                                      +{silver?.pointsAwarded ?? 0} pts
                                    </span>
                                  </div>

                                  {/* Bronze */}
                                  <div
                                    style={{
                                      display: "flex",
                                      justifyContent: "space-between",
                                      alignItems: "center",
                                      background: "rgba(245, 158, 11, 0.08)",
                                      border: "1px solid rgba(245, 158, 11, 0.25)",
                                      borderRadius: "6px",
                                      padding: "8px 12px",
                                    }}
                                  >
                                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                      <span style={{ fontSize: "1.2rem" }}>🥉</span>
                                      <div>
                                        <div style={{ fontWeight: "700", color: "#f59e0b", fontSize: "0.95rem" }}>
                                          {bronze ? getEntryName(bronze?.entry, bronze?.entryId) : "—"}
                                        </div>
                                        <div style={{ fontSize: "0.75rem", color: "#9ca3af" }}>
                                          {bronze ? getEntryDept(bronze?.entry) : "No 3rd place"}
                                        </div>
                                      </div>
                                    </div>
                                    <span style={{ fontWeight: "700", color: "#f59e0b", fontSize: "0.9rem" }}>
                                      +{bronze?.pointsAwarded ?? 0} pts
                                    </span>
                                  </div>
                                </div>
                              ) : (
                                <div style={{ padding: "20px 10px", textAlign: "center", color: "#9ca3af", fontSize: "0.85rem" }}>
                                  {(sport.name || "").toLowerCase() === "athletics" ? (
                                    <span>Direct winner selection pending for this event.</span>
                                  ) : (
                                    <span>Tournament fixtures in progress / pending final medal matches.</span>
                                  )}
                                </div>
                              )}
                            </div>

                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "16px", borderTop: "1px solid rgba(255,255,255,0.06)", paddingTop: "12px" }}>
                              {isCompleted ? (
                                <div style={{ display: "flex", gap: "6px", width: "100%", justifyContent: "space-between", flexWrap: "wrap" }}>
                                  <button
                                    onClick={() => downloadCategoryWinnersPDF(cat.id)}
                                    className="sports-btn sports-btn-outline sports-btn-sm"
                                    title="Download printable Certificate PDF for this event"
                                  >
                                    📜 PDF
                                  </button>
                                  <div style={{ display: "flex", gap: "6px" }}>
                                    <button
                                      onClick={() => handleOpenEditPodiumModal(cat)}
                                      className="sports-btn sports-btn-warning sports-btn-sm"
                                      style={{ background: "#f59e0b", color: "#111827", fontWeight: "700", borderColor: "#d97706" }}
                                      title="Edit Gold, Silver, or Bronze winners and recalculate department points"
                                    >
                                      ✏️ Edit Winners
                                    </button>
                                    <button
                                      onClick={() => handleDeleteCategoryResults(cat.id)}
                                      className="sports-btn sports-btn-danger sports-btn-sm"
                                      title="Delete podium result and recalculate points"
                                    >
                                      🗑️ Reset
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <>
                                  {(sport.name || "").toLowerCase() === "athletics" ? (
                                    <button
                                      onClick={() => {
                                        setAthleticsSportId(sport.id);
                                        setAthleticsCategoryId(cat.id);
                                        window.scrollTo({ top: 0, behavior: "smooth" });
                                      }}
                                      className="sports-btn sports-btn-primary sports-btn-sm"
                                      style={{ width: "100%", justifyContent: "center" }}
                                    >
                                      🏃 Select Winners
                                    </button>
                                  ) : (
                                    <button
                                      onClick={() => {
                                        setSelectedTournamentSport(sport.id);
                                        setSelectedTournamentCategory(cat.id);
                                        setActiveTab("tournament");
                                      }}
                                      className="sports-btn sports-btn-secondary sports-btn-sm"
                                      style={{ width: "100%", justifyContent: "center" }}
                                    >
                                      🎲 Manage Draw / Matches →
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
          </div>
        )}

        {/* =====================================================
            TAB 5: POINTS TABLE (SIMPLE, CLEAN & EDITABLE)
            ===================================================== */}
        {activeTab === "points" && (
          <div>
            {/* Top Toolbar Card */}
            <div className="sports-card" style={{ marginBottom: "20px" }}>
              <div className="sports-card-header">
                <div>
                  <h2 className="sports-card-title">🏆 Championship Department Points Table</h2>
                  <p className="sports-card-subtitle">
                    Live department standings with Gold, Silver, and Bronze points breakdown. Directly enter the desired point total in the New Points column and click Save to persist to PostgreSQL.
                  </p>
                </div>
                <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                  <button
                    onClick={handleRecalculatePoints}
                    className="sports-btn sports-btn-secondary sports-btn-sm"
                    title="Recalculate all department points from verified podium results"
                  >
                    ↻ Recalculate Standings
                  </button>
                  <button
                    onClick={downloadPointsTablePDF}
                    className="sports-btn sports-btn-primary sports-btn-sm"
                    style={{ background: "#2563eb", borderColor: "#3b82f6", fontWeight: "700" }}
                    title="Download official PDF of department points table"
                  >
                    📄 Download Points Table PDF
                  </button>
                  <button
                    onClick={() => setShowPointSchemes(!showPointSchemes)}
                    className="sports-btn sports-btn-outline sports-btn-sm"
                    title="Toggle category-based point schemes configuration"
                  >
                    ⚙️ {showPointSchemes ? "Hide Point Schemes" : "Configure Point Schemes"}
                  </button>
                  <button
                    onClick={fetchAdjustments}
                    className="sports-btn sports-btn-outline sports-btn-sm"
                    title="Refresh manual adjustments ledger"
                  >
                    📋 Refresh Ledger
                  </button>
                </div>
              </div>

              {/* Point Schemes Panel (Collapsible) */}
              {showPointSchemes && (
                <div
                  style={{
                    background: "rgba(30, 41, 59, 0.7)",
                    border: "1px solid rgba(255, 255, 255, 0.12)",
                    borderRadius: "8px",
                    padding: "16px",
                    marginTop: "16px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                    <div>
                      <h3 style={{ margin: 0, fontSize: "1.05rem", color: "#fbbf24" }}>
                        ⚙️ Category-Based Point Schemes Configuration
                      </h3>
                      <p style={{ margin: "4px 0 0", fontSize: "0.8rem", color: "#9ca3af" }}>
                        Points are awarded only for final medal positions: Individual (5/3/1), Doubles/Mixed (10/7/4), Relay (15/10/5), Team (25/15/0). Modifying a scheme updates future awards and retroactively recalculates standings.
                      </p>
                    </div>
                  </div>

                  <div className="sports-table-container" style={{ maxHeight: "350px", overflowY: "auto" }}>
                    <table className="sports-table">
                      <thead>
                        <tr>
                          <th>Sport</th>
                          <th>Category</th>
                          <th>Gold Pts 🥇</th>
                          <th>Silver Pts 🥈</th>
                          <th>Bronze Pts 🥉</th>
                          <th style={{ textAlign: "right" }}>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pointSchemes.map((scheme) => {
                          const isEditing = editingSchemeCategoryId === scheme.categoryId;
                          return (
                            <tr key={scheme.id || scheme.categoryId}>
                              <td>
                                <strong>{scheme.category?.sport?.name || "Sport"}</strong>
                              </td>
                              <td>{scheme.category?.name || "Category"}</td>
                              <td>
                                {isEditing ? (
                                  <input
                                    type="number"
                                    className="sports-input"
                                    style={{ width: "70px", padding: "4px 8px" }}
                                    value={schemeGold}
                                    onChange={(e) => setSchemeGold(e.target.value)}
                                  />
                                ) : (
                                  <span style={{ color: "#fbbf24", fontWeight: "700" }}>{scheme.goldPoints ?? 0}</span>
                                )}
                              </td>
                              <td>
                                {isEditing ? (
                                  <input
                                    type="number"
                                    className="sports-input"
                                    style={{ width: "70px", padding: "4px 8px" }}
                                    value={schemeSilver}
                                    onChange={(e) => setSchemeSilver(e.target.value)}
                                  />
                                ) : (
                                  <span style={{ color: "#e5e7eb", fontWeight: "700" }}>{scheme.silverPoints ?? 0}</span>
                                )}
                              </td>
                              <td>
                                {isEditing ? (
                                  <input
                                    type="number"
                                    className="sports-input"
                                    style={{ width: "70px", padding: "4px 8px" }}
                                    value={schemeBronze}
                                    onChange={(e) => setSchemeBronze(e.target.value)}
                                  />
                                ) : (
                                  <span style={{ color: "#f59e0b", fontWeight: "700" }}>{scheme.bronzePoints ?? 0}</span>
                                )}
                              </td>
                              <td style={{ textAlign: "right" }}>
                                {isEditing ? (
                                  <div style={{ display: "inline-flex", gap: "6px" }}>
                                    <button
                                      onClick={() => handleSaveScheme(scheme.categoryId)}
                                      className="sports-btn sports-btn-primary sports-btn-sm"
                                      disabled={savingScheme}
                                    >
                                      {savingScheme ? "Saving..." : "Save"}
                                    </button>
                                    <button
                                      onClick={() => setEditingSchemeCategoryId(null)}
                                      className="sports-btn sports-btn-outline sports-btn-sm"
                                      disabled={savingScheme}
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    onClick={() => handleStartEditScheme(scheme)}
                                    className="sports-btn sports-btn-secondary sports-btn-sm"
                                  >
                                    ✏️ Edit
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                        {pointSchemes.length === 0 && (
                          <tr>
                            <td colSpan="6" className="sports-empty-state">
                              Loading point schemes...
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Simple & Clean Points Table */}
              <div className="sports-table-container" style={{ marginTop: "16px" }}>
                <table className="sports-table">
                  <thead>
                    <tr>
                      <th style={{ width: "60px" }}>Rank</th>
                      <th>Department</th>
                      <th style={{ color: "#fbbf24" }}>Gold Pts 🥇</th>
                      <th style={{ color: "#e5e7eb" }}>Silver Pts 🥈</th>
                      <th style={{ color: "#f59e0b" }}>Bronze Pts 🥉</th>
                      <th>Manual Adj.</th>
                      <th>Total Points</th>
                      <th style={{ width: "160px" }}>New Points</th>
                      <th style={{ textAlign: "right", minWidth: "200px" }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pointTable.map((dept, idx) => {
                      const deptId = dept.departmentId || dept.id;
                      const currentTotal = Number(dept.points ?? dept.totalPoints ?? 0);
                      const manualPts = Number(dept.manualPoints || 0);
                      const goldPts = Number(dept.goldPoints || 0);
                      const silverPts = Number(dept.silverPoints || 0);
                      const bronzePts = Number(dept.bronzePoints || 0);
                      const currentInputValue = editPointsInputs[deptId] !== undefined ? editPointsInputs[deptId] : String(currentTotal);
                      const isSaving = savingDeptId === deptId;
                      const isModified = currentInputValue !== "" && Number(currentInputValue) !== currentTotal;

                      return (
                        <tr key={deptId || idx}>
                          <td>
                            <strong>#{dept.rank || idx + 1}</strong>
                          </td>
                          <td>
                            <strong style={{ fontSize: "1.05rem", color: "#f3f4f6" }}>
                              {dept.department?.name || `Department #${deptId}`}
                            </strong>
                            <div style={{ fontSize: "0.75rem", color: "#9ca3af", marginTop: "2px" }}>
                              🥇 {dept.gold || 0} Gold · 🥈 {dept.silver || 0} Silver · 🥉 {dept.bronze || 0} Bronze
                            </div>
                          </td>
                          <td>
                            <span style={{ fontWeight: "700", color: "#fbbf24" }}>
                              {goldPts} pts
                            </span>
                          </td>
                          <td>
                            <span style={{ fontWeight: "700", color: "#e5e7eb" }}>
                              {silverPts} pts
                            </span>
                          </td>
                          <td>
                            <span style={{ fontWeight: "700", color: "#f59e0b" }}>
                              {bronzePts} pts
                            </span>
                          </td>
                          <td>
                            <span
                              style={{
                                fontWeight: "600",
                                color: manualPts > 0 ? "#34d399" : manualPts < 0 ? "#f87171" : "#9ca3af",
                              }}
                            >
                              {manualPts > 0 ? `+${manualPts}` : manualPts} pts
                            </span>
                          </td>
                          <td>
                            <strong style={{ fontSize: "1.15rem", color: "#f87171" }}>
                              {currentTotal} pts
                            </strong>
                          </td>
                          <td>
                            <input
                              type="number"
                              className="sports-input"
                              style={{
                                width: "120px",
                                padding: "6px 10px",
                                fontSize: "1rem",
                                fontWeight: "700",
                                textAlign: "center",
                                borderColor: isModified ? "#3b82f6" : "rgba(255,255,255,0.15)",
                                background: isModified ? "rgba(59, 130, 246, 0.1)" : "rgba(255,255,255,0.05)",
                              }}
                              value={currentInputValue}
                              onChange={(e) => handleInputChange(deptId, e.target.value)}
                              placeholder={String(currentTotal)}
                              disabled={isSaving}
                            />
                          </td>
                          <td style={{ textAlign: "right" }}>
                            <div style={{ display: "inline-flex", gap: "0.4rem", justifyContent: "flex-end" }}>
                              <button
                                onClick={() => handleDirectSavePoints(dept)}
                                className="sports-btn sports-btn-primary sports-btn-sm"
                                style={{
                                  background: isModified ? "#2563eb" : "#4b5563",
                                  borderColor: isModified ? "#3b82f6" : "#6b7280",
                                  fontWeight: "700",
                                }}
                                disabled={isSaving}
                                title="Save new point total to PostgreSQL"
                              >
                                {isSaving ? "Saving..." : "💾 Save"}
                              </button>
                              <button
                                onClick={() => handleResetInput(deptId, currentTotal)}
                                className="sports-btn sports-btn-outline sports-btn-sm"
                                disabled={isSaving || !isModified}
                                title="Reset input to current point total"
                              >
                                ↺ Reset
                              </button>
                              <button
                                onClick={() => handleOpenBreakdown(dept)}
                                className="sports-btn sports-btn-secondary sports-btn-sm"
                                title="View itemized points ledger"
                              >
                                🔍 Ledger
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {pointTable.length === 0 && (
                      <tr>
                        <td colSpan="9" className="sports-empty-state">
                          No department points recorded yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Active Manual Adjustments History Ledger */}
            <div className="sports-card" style={{ marginBottom: "20px" }}>
              <div className="sports-card-header">
                <div>
                  <h2 className="sports-card-title">📋 Manual Adjustments History Ledger</h2>
                  <p className="sports-card-subtitle">
                    Recorded department point modifications with audit history and undo capability
                  </p>
                </div>
                <button
                  onClick={fetchAdjustments}
                  className="sports-btn sports-btn-secondary sports-btn-sm"
                >
                  ↻ Refresh Ledger
                </button>
              </div>

              <div className="sports-table-container">
                <table className="sports-table">
                  <thead>
                    <tr>
                      <th>Timestamp</th>
                      <th>Department</th>
                      <th>Adjustment</th>
                      <th>Reason</th>
                      <th>Admin</th>
                      <th style={{ textAlign: "right" }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {adjustmentsList.map((adj) => {
                      const pts = adj.points !== undefined ? adj.points : (adj.deltaPoints || 0);
                      return (
                        <tr key={adj.id}>
                          <td style={{ whiteSpace: "nowrap", fontSize: "0.8rem", color: "#9ca3af" }}>
                            {new Date(adj.createdAt).toLocaleString("en-IN")}
                          </td>
                          <td>
                            <strong>{adj.department?.name || `Dept #${adj.departmentId}`}</strong>
                          </td>
                          <td>
                            <span
                              className="sports-badge"
                              style={{
                                background: pts >= 0 ? "rgba(16, 185, 129, 0.15)" : "rgba(239, 68, 68, 0.15)",
                                color: pts >= 0 ? "#34d399" : "#f87171",
                                fontWeight: "700",
                              }}
                            >
                              {pts >= 0 ? `+${pts}` : pts} pts
                            </span>
                          </td>
                          <td>{adj.reason}</td>
                          <td>
                            <span className="sports-badge badge-upcoming">{adj.adminUser}</span>
                          </td>
                          <td style={{ textAlign: "right" }}>
                            <button
                              onClick={() => handleDeleteAdjustment(adj.id)}
                              className="sports-btn sports-btn-danger sports-btn-sm"
                              title="Delete this point adjustment and recalculate standings"
                            >
                              🗑️ Delete
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {adjustmentsList.length === 0 && (
                      <tr>
                        <td colSpan="6" className="sports-empty-state">
                          No manual adjustments recorded yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Security Audit Log */}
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
                    <option value="POINT_SCHEME_UPDATE">POINT_SCHEME_UPDATE</option>
                    <option value="MATCH_RESULT_CORRECTION">MATCH_RESULT_CORRECTION</option>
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
                                    : log.action.includes("CORRECT")
                                    ? "#f59e0b"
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

              {/* Group Stage Match: Option to declare Draw / Tie */}
              {(managingMatch.matchNumber?.startsWith("Group") || managingMatch.round?.name?.toLowerCase().includes("group")) && (
                <div
                  style={{
                    marginBottom: "16px",
                    padding: "12px 16px",
                    background: matchWinnerId === "DRAW" ? "rgba(245, 158, 11, 0.18)" : "rgba(30, 41, 59, 0.6)",
                    border: matchWinnerId === "DRAW" ? "2px solid #f59e0b" : "1px dashed #64748b",
                    borderRadius: "8px",
                    cursor: "pointer",
                    transition: "all 0.2s",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                  onClick={() => setMatchWinnerId(matchWinnerId === "DRAW" ? "" : "DRAW")}
                >
                  <div>
                    <div style={{ color: "#fbbf24", fontWeight: "700", fontSize: "0.95rem" }}>
                      🤝 Declare Match Draw / Tie
                    </div>
                    <div style={{ color: "#9ca3af", fontSize: "0.75rem", marginTop: "2px" }}>
                      Valid for Group Stage round-robin matches (awards 1 point to each team).
                    </div>
                  </div>
                  <div
                    style={{
                      padding: "4px 10px",
                      borderRadius: "4px",
                      fontSize: "0.8rem",
                      fontWeight: "700",
                      background: matchWinnerId === "DRAW" ? "#f59e0b" : "rgba(255, 255, 255, 0.08)",
                      color: matchWinnerId === "DRAW" ? "#0f172a" : "#cbd5e1",
                    }}
                  >
                    {matchWinnerId === "DRAW" ? "✓ DRAW SELECTED" : "SELECT DRAW"}
                  </div>
                </div>
              )}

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
                {matchActionLoading
                  ? "Finalizing..."
                  : matchWinnerId === "DRAW"
                  ? "🤝 Finalize as Draw (1 Pt Each)"
                  : "Finalize & Advance Winner"}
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

      {/* =========================================================
          MODAL 4: RESCHEDULE MATCH MODAL
          ========================================================= */}
      {rescheduleModalMatch && (
        <div className="sports-modal-overlay">
          <div className="sports-modal" style={{ maxWidth: "560px" }}>
            <div className="sports-modal-header">
              <h3 className="sports-modal-title">📅 Reschedule Match #{rescheduleModalMatch.id}</h3>
              <button
                onClick={() => setRescheduleModalMatch(null)}
                style={{ background: "transparent", border: "none", color: "#9ca3af", fontSize: "1.2rem", cursor: "pointer" }}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveReschedule}>
              <div className="sports-modal-body">
                <div style={{ marginBottom: "16px", padding: "12px", background: "#0d131f", borderRadius: "8px", border: "1px solid #1f2937" }}>
                  <div style={{ fontSize: "0.8rem", color: "#9ca3af", marginBottom: "4px" }}>
                    {rescheduleModalMatch.sport?.name || "Sport"} • {rescheduleModalMatch.category?.name || "Category"} •{" "}
                    {rescheduleModalMatch.round?.name || "Round"}
                  </div>
                  <div style={{ fontWeight: "700", color: "#f3f4f6", fontSize: "0.95rem" }}>
                    {getEntryName(rescheduleModalMatch.entryA, rescheduleModalMatch.entryAId)} ({getEntryDept(rescheduleModalMatch.entryA)})
                    <span style={{ color: "#f87171", margin: "0 8px" }}>VS</span>
                    {getEntryName(rescheduleModalMatch.entryB, rescheduleModalMatch.entryBId)} ({getEntryDept(rescheduleModalMatch.entryB)})
                  </div>
                  <div style={{ fontSize: "0.8rem", color: "#fbbf24", marginTop: "6px" }}>
                    Current Status: <strong>{rescheduleModalMatch.status || "UPCOMING"}</strong>
                  </div>
                </div>

                {rescheduleModalMatch.status === "LIVE" && (
                  <div
                    style={{
                      background: "rgba(239, 68, 68, 0.15)",
                      border: "1px solid #ef4444",
                      borderRadius: "8px",
                      padding: "12px",
                      marginBottom: "16px",
                    }}
                  >
                    <div style={{ color: "#f87171", fontWeight: "700", fontSize: "0.9rem", marginBottom: "6px" }}>
                      ⚠️ Caution: Match is Currently LIVE!
                    </div>
                    <div style={{ fontSize: "0.8rem", color: "#fca5a5", marginBottom: "10px" }}>
                      This match is in active progress. Rescheduling will reset its live status and alert viewers.
                    </div>
                    <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer", fontSize: "0.85rem", color: "#f3f4f6" }}>
                      <input
                        type="checkbox"
                        checked={rescheduleConfirmLive}
                        onChange={(e) => setRescheduleConfirmLive(e.target.checked)}
                        style={{ width: "16px", height: "16px" }}
                      />
                      I explicitly confirm rescheduling an active LIVE match
                    </label>
                  </div>
                )}

                <div style={{ marginBottom: "16px" }}>
                  <label className="sports-label" style={{ display: "block", marginBottom: "6px" }}>
                    New Scheduled Date & Time:
                  </label>
                  <input
                    type="datetime-local"
                    className="sports-input"
                    style={{ width: "100%", boxSizing: "border-box" }}
                    value={rescheduleDate}
                    onChange={(e) => setRescheduleDate(e.target.value)}
                  />
                </div>

                <div style={{ marginBottom: "16px" }}>
                  <label className="sports-label" style={{ display: "block", marginBottom: "6px" }}>
                    Court / Venue:
                  </label>
                  <input
                    type="text"
                    className="sports-input"
                    style={{ width: "100%", boxSizing: "border-box" }}
                    value={rescheduleVenue}
                    onChange={(e) => setRescheduleVenue(e.target.value)}
                    placeholder="e.g. Badminton Court 1, Main College Ground"
                  />
                </div>

                <div style={{ marginBottom: "16px" }}>
                  <label className="sports-label" style={{ display: "block", marginBottom: "6px" }}>
                    Reschedule Reason:
                  </label>
                  <input
                    type="text"
                    className="sports-input"
                    style={{ width: "100%", boxSizing: "border-box" }}
                    value={rescheduleReason}
                    onChange={(e) => setRescheduleReason(e.target.value)}
                    placeholder="e.g. Inclement weather, mutual agreement, court maintenance"
                  />
                </div>
              </div>

              <div className="sports-modal-footer">
                <button
                  type="button"
                  onClick={() => setRescheduleModalMatch(null)}
                  className="sports-btn sports-btn-outline"
                  disabled={rescheduleLoading}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="sports-btn sports-btn-primary"
                  disabled={rescheduleLoading || (rescheduleModalMatch.status === "LIVE" && !rescheduleConfirmLive)}
                >
                  {rescheduleLoading ? "Saving..." : "Save Rescheduled Match"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================
          MODAL 5: REDRAW TOURNAMENT CONFIRMATION MODAL
          ========================================================= */}
      {redrawModalOpen && (
        <div className="sports-modal-overlay">
          <div className="sports-modal" style={{ maxWidth: "560px" }}>
            <div className="sports-modal-header">
              <h3 className="sports-modal-title" style={{ color: "#fbbf24" }}>
                🎲 Redraw Tournament — {activeCategoryForTournament?.name || "Selected Category"}
              </h3>
              <button
                onClick={() => setRedrawModalOpen(false)}
                style={{ background: "transparent", border: "none", color: "#9ca3af", fontSize: "1.2rem", cursor: "pointer" }}
              >
                ✕
              </button>
            </div>

            <div className="sports-modal-body">
              <div
                style={{
                  background: "rgba(245, 158, 11, 0.12)",
                  border: "1px solid #f59e0b",
                  borderRadius: "8px",
                  padding: "14px",
                  marginBottom: "16px",
                  fontSize: "0.875rem",
                  color: "#fde68a",
                  lineHeight: "1.5",
                }}
              >
                <div style={{ fontWeight: "700", marginBottom: "6px", display: "flex", alignItems: "center", gap: "6px" }}>
                  <span>⚠️ Important Tournament Redraw Notice</span>
                </div>
                <div>
                  • Lots will be re-randomized and fresh fixtures generated for registered participants.<br />
                  • Any previously scored matches in this category will be cleared.<br />
                  • <strong>All registered participants and student records will remain 100% intact.</strong><br />
                  • <strong>All manual department point adjustments will remain strictly preserved.</strong>
                </div>
              </div>

              <div style={{ marginBottom: "16px" }}>
                <label className="sports-label" style={{ display: "block", marginBottom: "6px" }}>
                  Mandatory Redraw Reason (recorded in security audit log):
                </label>
                <input
                  type="text"
                  className="sports-input"
                  style={{ width: "100%", boxSizing: "border-box" }}
                  value={redrawReason}
                  onChange={(e) => setRedrawReason(e.target.value)}
                  placeholder="e.g. Schedule conflict / mutual redraw agreed / late registration adjustment"
                  required
                />
              </div>
            </div>

            <div className="sports-modal-footer">
              <button
                onClick={() => setRedrawModalOpen(false)}
                className="sports-btn sports-btn-outline"
                disabled={redrawLoading}
              >
                Cancel
              </button>
              <button
                onClick={handleExecuteRedraw}
                className="sports-btn sports-btn-primary"
                style={{ background: "#f59e0b", borderColor: "#f59e0b", color: "#0f172a", fontWeight: "700" }}
                disabled={redrawLoading || !redrawReason.trim()}
              >
                {redrawLoading ? "Redrawing Tournament..." : "Confirm & Redraw Lots"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          MODAL 6: CORRECT MATCH RESULT MODAL
          ========================================================= */}
      {correctResultModalMatch && (() => {
        const match = correctResultModalMatch;
        const sportName = match.category?.sport?.name || "Sport";
        const catName = match.category?.name || "Category";
        const nameA = getEntryName(match.entryA, match.entryAId);
        const deptA = getEntryDept(match.entryA);
        const nameB = getEntryName(match.entryB, match.entryBId);
        const deptB = getEntryDept(match.entryB);

        return (
          <div className="sports-modal-overlay">
            <div className="sports-modal" style={{ maxWidth: "560px" }}>
              <div className="sports-modal-header">
                <div>
                  <h3 className="sports-modal-title">✏️ Correct Match Result (Match #{match.id})</h3>
                  <p className="sports-card-subtitle" style={{ margin: 0 }}>
                    {sportName} — {catName} ({match.round || "Match"})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCorrectResultModalMatch(null)}
                  style={{ background: "transparent", border: "none", color: "#9ca3af", fontSize: "1.2rem", cursor: "pointer" }}
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSaveCorrectResult}>
                <div style={{ padding: "16px 20px" }}>
                  <div
                    style={{
                      background: "rgba(245, 158, 11, 0.08)",
                      border: "1px solid rgba(245, 158, 11, 0.3)",
                      borderRadius: "6px",
                      padding: "10px 14px",
                      marginBottom: "16px",
                      fontSize: "0.85rem",
                      color: "#fbbf24",
                      lineHeight: "1.4",
                    }}
                  >
                    ⚠️ <strong>Notice:</strong> Modifying the declared winner or scores will automatically recompute group standings and championship department points without creating duplicate records.
                  </div>

                  {/* Competitor Overview */}
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: "12px",
                      padding: "12px",
                      background: "rgba(255, 255, 255, 0.03)",
                      borderRadius: "6px",
                      marginBottom: "16px",
                      textAlign: "center",
                    }}
                  >
                    <div>
                      <div style={{ fontSize: "0.75rem", color: "#9ca3af" }}>Competitor A</div>
                      <div style={{ fontWeight: "700", color: "#f3f4f6" }}>{nameA}</div>
                      <div style={{ fontSize: "0.75rem", color: "#60a5fa" }}>{deptA || "—"}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: "0.75rem", color: "#9ca3af" }}>Competitor B</div>
                      <div style={{ fontWeight: "700", color: "#f3f4f6" }}>{nameB}</div>
                      <div style={{ fontSize: "0.75rem", color: "#60a5fa" }}>{deptB || "—"}</div>
                    </div>
                  </div>

                  {/* Winner Selection */}
                  <div style={{ marginBottom: "14px" }}>
                    <label className="sports-label" style={{ display: "block", marginBottom: "6px" }}>
                      Correct Declared Winner: <span style={{ color: "#f87171" }}>*</span>
                    </label>
                    <select
                      className="sports-select"
                      style={{ width: "100%" }}
                      value={correctWinnerId}
                      onChange={(e) => setCorrectWinnerId(e.target.value)}
                      required
                    >
                      <option value="">-- Select Official Winner --</option>
                      {match.entryAId && (
                        <option value={String(match.entryAId)}>
                          {nameA} ({deptA || "Competitor A"})
                        </option>
                      )}
                      {match.entryBId && (
                        <option value={String(match.entryBId)}>
                          {nameB} ({deptB || "Competitor B"})
                        </option>
                      )}
                    </select>
                  </div>

                  {/* Scores */}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "14px" }}>
                    <div>
                      <label className="sports-label" style={{ display: "block", marginBottom: "4px" }}>
                        Score A ({nameA}):
                      </label>
                      <input
                        type="text"
                        className="sports-input"
                        style={{ width: "100%", boxSizing: "border-box" }}
                        value={correctScoreA}
                        onChange={(e) => setCorrectScoreA(e.target.value)}
                        placeholder="e.g. 21, 2, 10"
                      />
                    </div>
                    <div>
                      <label className="sports-label" style={{ display: "block", marginBottom: "4px" }}>
                        Score B ({nameB}):
                      </label>
                      <input
                        type="text"
                        className="sports-input"
                        style={{ width: "100%", boxSizing: "border-box" }}
                        value={correctScoreB}
                        onChange={(e) => setCorrectScoreB(e.target.value)}
                        placeholder="e.g. 19, 1, 8"
                      />
                    </div>
                  </div>

                  {/* Score Detail */}
                  <div style={{ marginBottom: "14px" }}>
                    <label className="sports-label" style={{ display: "block", marginBottom: "4px" }}>
                      Match Detail / Set Summary:
                    </label>
                    <input
                      type="text"
                      className="sports-input"
                      style={{ width: "100%", boxSizing: "border-box" }}
                      value={correctDetail}
                      onChange={(e) => setCorrectDetail(e.target.value)}
                      placeholder="e.g. 21-19, 21-17 (Straight sets)"
                    />
                  </div>

                  {/* Mandatory Reason */}
                  <div style={{ marginBottom: "14px" }}>
                    <label className="sports-label" style={{ display: "block", marginBottom: "4px" }}>
                      Administrative Correction Reason: <span style={{ color: "#f87171" }}>*</span>
                    </label>
                    <input
                      type="text"
                      className="sports-input"
                      style={{ width: "100%", boxSizing: "border-box" }}
                      value={correctReason}
                      onChange={(e) => setCorrectReason(e.target.value)}
                      placeholder="e.g. Official scorekeeper score typo rectification"
                      required
                    />
                    <div style={{ fontSize: "0.72rem", color: "#6b7280", marginTop: "4px" }}>
                      Will be recorded in the security audit trail.
                    </div>
                  </div>
                </div>

                <div className="sports-modal-footer">
                  <button
                    type="button"
                    onClick={() => setCorrectResultModalMatch(null)}
                    className="sports-btn sports-btn-outline"
                    disabled={correctLoading}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="sports-btn sports-btn-primary"
                    style={{ background: "#f59e0b", borderColor: "#d97706", color: "#111827", fontWeight: "700" }}
                    disabled={correctLoading || !correctWinnerId || !correctReason.trim()}
                  >
                    {correctLoading ? "Saving Correction..." : "✓ Confirm & Save Result Correction"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* =========================================================
          MODAL 7: EDIT CATEGORY PODIUM (WINNERS DECLARATION)
          ========================================================= */}
      {editingPodiumCategory && (() => {
        const cat = editingPodiumCategory;
        const catEntries = entries.filter(
          (e) => String(e.categoryId || e.category?.id) === String(cat.id)
        );
        const sportName = cat.sport?.name || "Sport";

        return (
          <div className="sports-modal-overlay">
            <div className="sports-modal" style={{ maxWidth: "560px" }}>
              <div className="sports-modal-header">
                <div>
                  <h3 className="sports-modal-title" style={{ color: "#fbbf24" }}>
                    🏅 Edit Winners Podium — {sportName}
                  </h3>
                  <div style={{ fontSize: "0.85rem", color: "#9ca3af", marginTop: "2px" }}>
                    {cat.name} ({cat.entryType || (isTeamCategory(cat.name) ? "TEAM" : "INDIVIDUAL")})
                  </div>
                </div>
                <button
                  onClick={() => setEditingPodiumCategory(null)}
                  style={{ background: "transparent", border: "none", color: "#9ca3af", fontSize: "1.2rem", cursor: "pointer" }}
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSaveEditPodium}>
                <div className="sports-modal-body">
                  <div
                    style={{
                      background: "rgba(59, 130, 246, 0.08)",
                      border: "1px solid rgba(59, 130, 246, 0.3)",
                      borderRadius: "8px",
                      padding: "10px 14px",
                      marginBottom: "16px",
                      fontSize: "0.85rem",
                      color: "#93c5fd",
                      lineHeight: "1.5",
                    }}
                  >
                    ℹ️ <strong>Standings Recalculation Notice:</strong> Changing any winner will automatically remove the previous winner's department award and reassign the medal and points to the new winner's department in PostgreSQL.
                  </div>

                  {/* 1st Place - Gold */}
                  <div style={{ marginBottom: "14px", background: "rgba(251, 191, 36, 0.06)", border: "1px solid rgba(251, 191, 36, 0.3)", borderRadius: "8px", padding: "12px" }}>
                    <label className="sports-label" style={{ display: "block", marginBottom: "6px", color: "#fbbf24", fontWeight: "700" }}>
                      🥇 1st Place — Gold Medal:
                    </label>
                    <select
                      className="sports-select"
                      style={{ width: "100%" }}
                      value={editPodiumGoldId}
                      onChange={(e) => setEditPodiumGoldId(e.target.value)}
                      required
                    >
                      <option value="">-- Select Gold Winner --</option>
                      {catEntries.map((e) => (
                        <option key={e.id} value={e.id}>
                          {getEntryName(e, e.id)} ({getEntryDept(e)})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* 2nd Place - Silver */}
                  <div style={{ marginBottom: "14px", background: "rgba(229, 231, 235, 0.06)", border: "1px solid rgba(229, 231, 235, 0.3)", borderRadius: "8px", padding: "12px" }}>
                    <label className="sports-label" style={{ display: "block", marginBottom: "6px", color: "#e5e7eb", fontWeight: "700" }}>
                      🥈 2nd Place — Silver Medal:
                    </label>
                    <select
                      className="sports-select"
                      style={{ width: "100%" }}
                      value={editPodiumSilverId}
                      onChange={(e) => setEditPodiumSilverId(e.target.value)}
                      required
                    >
                      <option value="">-- Select Silver Winner --</option>
                      {catEntries.map((e) => (
                        <option key={e.id} value={e.id}>
                          {getEntryName(e, e.id)} ({getEntryDept(e)})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* 3rd Place - Bronze */}
                  <div style={{ marginBottom: "14px", background: "rgba(245, 158, 11, 0.06)", border: "1px solid rgba(245, 158, 11, 0.3)", borderRadius: "8px", padding: "12px" }}>
                    <label className="sports-label" style={{ display: "block", marginBottom: "6px", color: "#f59e0b", fontWeight: "700" }}>
                      🥉 3rd Place — Bronze Medal:
                    </label>
                    <select
                      className="sports-select"
                      style={{ width: "100%" }}
                      value={editPodiumBronzeId}
                      onChange={(e) => setEditPodiumBronzeId(e.target.value)}
                    >
                      <option value="">-- Select Bronze Winner (or leave empty) --</option>
                      {catEntries.map((e) => (
                        <option key={e.id} value={e.id}>
                          {getEntryName(e, e.id)} ({getEntryDept(e)})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="sports-modal-footer">
                  <button
                    type="button"
                    onClick={() => setEditingPodiumCategory(null)}
                    className="sports-btn sports-btn-outline"
                    disabled={savingPodium}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="sports-btn sports-btn-primary"
                    style={{ background: "#2563eb", borderColor: "#3b82f6", fontWeight: "700" }}
                    disabled={savingPodium || !editPodiumGoldId || !editPodiumSilverId}
                  >
                    {savingPodium ? "Saving Podium..." : "💾 Save Podium & Recalculate Points"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

export default Admin;
