import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore,
  collection,
  getDocs,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  increment,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Apna Firebase config yahan rakhein (repo/public hosting par Auth Domain & Rules zaroor check karein)
const firebaseConfig = {
  apiKey: "AIzaSyDt9vgG1BMPo58AUdi2slpyvhYPHW2pGqI",
  authDomain: "itu-lms-student.firebaseapp.com",
  projectId: "itu-lms-student",
  storageBucket: "itu-lms-student.firebasestorage.app",
  messagingSenderId: "16210596028",
  appId: "1:16210596028:web:c34b8c92480f811a3dc0b9"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// DOM Elements
const authGate = document.getElementById("authGate");
const dashboardView = document.getElementById("dashboardView");
const authForm = document.getElementById("authForm");
const emailInput = document.getElementById("emailInput");
const passwordInput = document.getElementById("passwordInput");
const togglePasswordBtn = document.getElementById("togglePasswordBtn");
const registerBtn = document.getElementById("registerBtn");
const authError = document.getElementById("authError");
const userEmailLabel = document.getElementById("userEmailLabel");
const roleBadge = document.getElementById("roleBadge");
const signOutBtn = document.getElementById("signOutBtn");
const themeToggleBtn = document.getElementById("themeToggleBtn");
const seedDemoBtn = document.getElementById("seedDemoBtn");

const coursesList = document.getElementById("coursesList");
const courseHeader = document.getElementById("courseHeader");
const attendanceBox = document.getElementById("attendanceBox");
const attendanceRuleText = document.getElementById("attendanceRuleText");
const attendanceBadge = document.getElementById("attendanceBadge");
const attendanceBar = document.getElementById("attendanceBar");
const attendanceMetrics = document.getElementById("attendanceMetrics");
const dropWarning = document.getElementById("dropWarning");
const teacherAttendanceForm = document.getElementById("teacherAttendanceForm");
const targetStudentUid = document.getElementById("targetStudentUid");
const attendanceStatusSelect = document.getElementById("attendanceStatusSelect");

const assignmentsSection = document.getElementById("assignmentsSection");
const assignmentsList = document.getElementById("assignmentsList");
const announcementsList = document.getElementById("announcementsList");
const scheduleList = document.getElementById("scheduleList");
const completedCountEl = document.getElementById("completedCount");
const overallAttendanceEl = document.getElementById("overallAttendance");
const standingStatusEl = document.getElementById("standingStatus");

// State
let currentUser = null;
let currentRole = "student";
let courses = [];
let assignments = [];
let progressMap = {};
let attendanceMap = {};
let selectedCourseId = null;
let activeFilter = "all";

// Theme (Light / Dark)
function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  localStorage.setItem("itu_lms_theme", theme);
  themeToggleBtn.textContent = theme === "dark" ? "Light Mode" : "Dark Mode";
}
applyTheme(localStorage.getItem("itu_lms_theme") || "light");

themeToggleBtn.addEventListener("click", () => {
  const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
  applyTheme(next);
});

togglePasswordBtn.addEventListener("click", () => {
  const isPass = passwordInput.type === "password";
  passwordInput.type = isPass ? "text" : "password";
  togglePasswordBtn.textContent = isPass ? "Hide" : "Show";
});

function showToast(msg) {
  const toast = document.getElementById("toast");
  toast.textContent = msg;
  toast.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toast.classList.add("hidden"), 2600);
}

// Credit-based leave policy:
// 4 or 3 credits => 7 leaves allowed
// 2 or 1 credit => 3 leaves allowed
function getAllowedLeaves(credits) {
  return Number(credits) >= 3 ? 7 : 3;
}

function calcAttendanceStats(course, record) {
  const total = Number(record?.totalClasses || 0);
  const attended = Number(record?.attendedClasses || 0);
  const leavesTaken = Number(record?.leavesTaken || 0);
  const allowedLeaves = getAllowedLeaves(course.credits);
  const pct = total > 0 ? (attended / total) * 100 : 100;
  const belowThreshold = total > 0 && pct < 75;
  const exceededLeaves = leavesTaken > allowedLeaves;
  return {
    total,
    attended,
    leavesTaken,
    allowedLeaves,
    pct,
    isDroppedOrAtRisk: belowThreshold || exceededLeaves
  };
}

function clearSensitiveUI() {
  courses = [];
  assignments = [];
  progressMap = {};
  attendanceMap = {};
  selectedCourseId = null;
  coursesList.innerHTML = "";
  assignmentsList.innerHTML = "";
  announcementsList.innerHTML = "";
  scheduleList.innerHTML = "";
  attendanceBox.classList.add("hidden");
  assignmentsSection.classList.add("hidden");
  teacherAttendanceForm.classList.add("hidden");
  seedDemoBtn.classList.add("hidden");
}

// Strict Auth Gate: Nothing renders until Firebase confirms session
onAuthStateChanged(auth, async (user) => {
  clearSensitiveUI();

  if (!user) {
    currentUser = null;
    currentRole = "student";
    authGate.classList.remove("hidden");
    dashboardView.classList.add("hidden");
    dashboardView.setAttribute("aria-hidden", "true");
    userEmailLabel.classList.add("hidden");
    signOutBtn.classList.add("hidden");
    roleBadge.textContent = "Locked";
    return;
  }

  currentUser = user;
  authGate.classList.add("hidden");
  dashboardView.classList.remove("hidden");
  dashboardView.setAttribute("aria-hidden", "false");
  userEmailLabel.textContent = user.email;
  userEmailLabel.classList.remove("hidden");
  signOutBtn.classList.remove("hidden");

  await loadUserRoleAndData();
});

authForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  authError.textContent = "";
  try {
    await signInWithEmailAndPassword(auth, emailInput.value.trim(), passwordInput.value);
    passwordInput.value = "";
  } catch (err) {
    authError.textContent = err.message;
  }
});

registerBtn.addEventListener("click", async () => {
  authError.textContent = "";
  try {
    const cred = await createUserWithEmailAndPassword(auth, emailInput.value.trim(), passwordInput.value);
    await setDoc(doc(db, "users", cred.user.uid), {
      email: cred.user.email,
      role: "student",
      createdAt: serverTimestamp()
    }, { merge: true });
    passwordInput.value = "";
    showToast("Account created. Welcome!");
  } catch (err) {
    authError.textContent = err.message;
  }
});

signOutBtn.addEventListener("click", async () => {
  await signOut(auth);
});

async function loadUserRoleAndData() {
  const userSnap = await getDoc(doc(db, "users", currentUser.uid));
  currentRole = userSnap.exists() ? (userSnap.data().role || "student") : "student";
  roleBadge.textContent = currentRole === "teacher" ? "Instructor Mode" : "Student Mode";

  if (currentRole === "teacher") {
    seedDemoBtn.classList.remove("hidden");
    teacherAttendanceForm.classList.remove("hidden");
  }

  const [courseSnaps, assignSnaps, progSnaps, attSnaps] = await Promise.all([
    getDocs(collection(db, "courses")),
    getDocs(collection(db, "assignments")),
    getDocs(collection(db, "users", currentUser.uid, "progress")),
    getDocs(collection(db, "users", currentUser.uid, "attendance"))
  ]);

  courses = courseSnaps.docs.map((d) => ({ id: d.id, ...d.data() }));
  assignments = assignSnaps.docs.map((d) => ({ id: d.id, ...d.data() }));

  progressMap = {};
  progSnaps.forEach((d) => { progressMap[d.id] = d.data().completed === true; });

  attendanceMap = {};
  attSnaps.forEach((d) => { attendanceMap[d.id] = d.data(); });

  renderTopStats();
  renderCourses();
  renderAnnouncementsAndSchedule();

  if (courses.length > 0) {
    selectCourse(courses[0].id);
  }
}

function renderTopStats() {
  const done = assignments.filter((a) => progressMap[a.id]).length;
  completedCountEl.textContent = `${done} / ${assignments.length}`;

  if (courses.length === 0) {
    overallAttendanceEl.textContent = "—";
    standingStatusEl.textContent = "No Courses";
    return;
  }

  let sumPct = 0;
  let anyRisk = false;
  for (const c of courses) {
    const stats = calcAttendanceStats(c, attendanceMap[c.id]);
    sumPct += stats.pct;
    if (stats.isDroppedOrAtRisk) anyRisk = true;
  }
  const avg = (sumPct / courses.length).toFixed(1);
  overallAttendanceEl.textContent = `${avg}%`;
  standingStatusEl.textContent = anyRisk ? "Course Drop Risk" : "Good Standing";
}

function renderCourses() {
  coursesList.innerHTML = "";
  courses.forEach((c) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `course-btn ${c.id === selectedCourseId ? "active" : ""}`;
    btn.innerHTML = `<strong>${c.code}: ${c.title}</strong><div class="muted">${c.credits} Credits • ${c.instructor}</div>`;
    btn.addEventListener("click", () => selectCourse(c.id));
    coursesList.appendChild(btn);
  });
}

function selectCourse(courseId) {
  selectedCourseId = courseId;
  renderCourses();

  const course = courses.find((c) => c.id === courseId);
  if (!course) return;

  courseHeader.innerHTML = `
    <h2>${course.code}: ${course.title}</h2>
    <p class="muted">Instructor: ${course.instructor} • Credits: ${course.credits}</p>
  `;

  // Attendance Section
  attendanceBox.classList.remove("hidden");
  const stats = calcAttendanceStats(course, attendanceMap[course.id]);
  attendanceRuleText.textContent = `Policy: ${course.credits} credits allow max ${stats.allowedLeaves} leaves. Minimum 75% attendance required.`;
  attendanceBar.style.width = `${Math.min(100, Math.max(0, stats.pct)).toFixed(1)}%`;
  attendanceBar.classList.toggle("danger", stats.isDroppedOrAtRisk);

  attendanceBadge.textContent = stats.isDroppedOrAtRisk ? "At Risk / Drop" : "Eligible";
  attendanceBadge.className = `badge ${stats.isDroppedOrAtRisk ? "danger" : "ok"}`;

  attendanceMetrics.innerHTML = `
    <span>Attended: <strong>${stats.attended}/${stats.total}</strong> (${stats.pct.toFixed(1)}%)</span>
    <span>Leaves: <strong>${stats.leavesTaken}/${stats.allowedLeaves}</strong></span>
  `;

  if (stats.isDroppedOrAtRisk) {
    dropWarning.textContent = "Warning: Attendance 75% se kam ya allowed leaves se zyada ho chuki hai. Instructor is course se drop kar sakta hai.";
    dropWarning.classList.remove("hidden");
  } else {
    dropWarning.classList.add("hidden");
  }

  renderAssignments();
}

function renderAssignments() {
  assignmentsSection.classList.remove("hidden");
  assignmentsList.innerHTML = "";

  const filtered = assignments
    .filter((a) => a.courseId === selectedCourseId)
    .filter((a) => {
      const done = !!progressMap[a.id];
      if (activeFilter === "pending") return !done;
      if (activeFilter === "done") return done;
      return true;
    });

  if (filtered.length === 0) {
    assignmentsList.innerHTML = `<p class="muted">No assignments in this filter.</p>`;
    return;
  }

  filtered.forEach((a) => {
    const row = document.createElement("label");
    row.className = "assignment-item";
    const checked = !!progressMap[a.id];
    row.innerHTML = `
      <div>
        <strong>${a.title}</strong>
        <div class="muted">Due: ${a.dueDate || "N/A"}</div>
      </div>
      <input type="checkbox" ${checked ? "checked" : ""} />
    `;
    row.querySelector("input").addEventListener("change", async (e) => {
      const nextVal = e.target.checked;
      progressMap[a.id] = nextVal;
      await setDoc(doc(db, "users", currentUser.uid, "progress", a.id), {
        completed: nextVal,
        updatedAt: serverTimestamp()
      });
      renderTopStats();
      renderAssignments();
      showToast("Progress saved");
    });
    assignmentsList.appendChild(row);
  });
}

document.querySelectorAll(".chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    document.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");
    activeFilter = chip.dataset.filter;
    renderAssignments();
  });
});

function renderAnnouncementsAndSchedule() {
  announcementsList.innerHTML = `
    <li>75% attendance mandatory across all ITU courses.</li>
    <li>4 & 3 credit courses: max 7 leaves; 2 & 1 credit: max 3 leaves.</li>
  `;
  scheduleList.innerHTML = courses.map((c) => `<li><strong>${c.code}</strong>: ${c.schedule || "TBA"}</li>`).join("");
}

// Teacher-only attendance marking (also enforced by Firestore rules)
teacherAttendanceForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (currentRole !== "teacher" || !selectedCourseId) return;

  const studentUid = targetStudentUid.value.trim();
  const status = attendanceStatusSelect.value;
  const attRef = doc(db, "users", studentUid, "attendance", selectedCourseId);

  const snap = await getDoc(attRef);
  if (!snap.exists()) {
    await setDoc(attRef, {
      totalClasses: 1,
      attendedClasses: status === "present" ? 1 : 0,
      leavesTaken: status === "absent" ? 1 : 0,
      updatedBy: currentUser.uid,
      updatedAt: serverTimestamp()
    });
  } else {
    await updateDoc(attRef, {
      totalClasses: increment(1),
      attendedClasses: increment(status === "present" ? 1 : 0),
      leavesTaken: increment(status === "absent" ? 1 : 0),
      updatedBy: currentUser.uid,
      updatedAt: serverTimestamp()
    });
  }

  showToast(`Attendance recorded (${status})`);
  if (studentUid === currentUser.uid) {
    await loadUserRoleAndData();
  }
});

// Teacher-only demo seed
seedDemoBtn.addEventListener("click", async () => {
  if (currentRole !== "teacher") return;
  const sampleCourses = [
    { id: "cs110", code: "CS110", title: "Programming Fundamentals", credits: 4, instructor: "ITU Faculty", schedule: "Mon/Wed 09:00" },
    { id: "cs150", code: "CS150", title: "Applications of ICT & AI", credits: 3, instructor: "Sarfraz Raza", schedule: "Tue/Thu 11:00" },
    { id: "mt101", code: "MT101", title: "Calculus & Analytical Geometry", credits: 3, instructor: "ITU Faculty", schedule: "Mon/Wed 11:00" },
    { id: "eth101", code: "ETH101", title: "Ethics in AI & IT", credits: 2, instructor: "ITU Faculty", schedule: "Fri 10:00" },
    { id: "eng101", code: "ENG101", title: "English Composition", credits: 3, instructor: "ITU Faculty", schedule: "Tue/Thu 09:00" },
    { id: "cs110l", code: "CS110L", title: "Programming Fundamentals Lab", credits: 1, instructor: "ITU Faculty", schedule: "Fri 14:00" }
  ];
  for (const c of sampleCourses) {
    await setDoc(doc(db, "courses", c.id), c, { merge: true });
  }
  showToast("Courses seeded");
  await loadUserRoleAndData();
});