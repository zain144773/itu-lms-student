import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, collection, getDocs, doc, setDoc, query, where
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDt9vgG1BMPo58AUdi2slpyvhYPHW2pGqI",
  authDomain: "itu-lms-student.firebaseapp.com",
  projectId: "itu-lms-student",
  storageBucket: "itu-lms-student.firebasestorage.app",
  messagingSenderId: "16210596028",
  appId: "1:16210596028:web:c34b8c92480f811a3dc0b9",
  measurementId: "G-LHQ1X4GE3E"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const authBox = document.getElementById("authBox");
const appBox = document.getElementById("appBox");
const logoutBtn = document.getElementById("logoutBtn");
const authMsg = document.getElementById("authMsg");
const emailInput = document.getElementById("emailInput");
const passInput = document.getElementById("passInput");
const courseList = document.getElementById("courseList");
const courseDetail = document.getElementById("courseDetail");
const assignmentList = document.getElementById("assignmentList");
const userLabel = document.getElementById("userLabel");
const statsLabel = document.getElementById("statsLabel");

let currentUser = null;
let selectedCourseId = null;

document.getElementById("registerBtn").onclick = async () => {
  authMsg.textContent = "";
  try {
    await createUserWithEmailAndPassword(auth, emailInput.value.trim(), passInput.value);
  } catch (e) { authMsg.textContent = e.message; }
};

document.getElementById("loginBtn").onclick = async () => {
  authMsg.textContent = "";
  try {
    await signInWithEmailAndPassword(auth, emailInput.value.trim(), passInput.value);
  } catch (e) { authMsg.textContent = e.message; }
};

logoutBtn.onclick = () => signOut(auth);

document.getElementById("seedBtn").onclick = async () => {
  const courses = [
    { id: "cs150", code: "CS150", title: "Applications of ICT & AI", instructor: "Sarfraz Raza", description: "Introductory computing and AI lab." },
    { id: "cs110", code: "CS110", title: "Programming Fundamentals", instructor: "ITU Faculty", description: "Core C++ logic and problem solving." }
  ];
  for (const c of courses) await setDoc(doc(db, "courses", c.id), c);

  const assignments = [
    { id: "a1", courseId: "cs150", title: "Lab 14 Student Draft", description: "Firebase auth + completion toggle", dueDate: "2026-12-22" },
    { id: "a2", courseId: "cs110", title: "Arrays Trace Sheet", description: "Dry run 1D/2D arrays", dueDate: "2026-12-24" }
  ];
  for (const a of assignments) await setDoc(doc(db, "assignments", a.id), a);

  await loadCourses();
};

onAuthStateChanged(auth, async (user) => {
  currentUser = user;
  if (!user) {
    authBox.classList.remove("hidden");
    appBox.classList.add("hidden");
    logoutBtn.classList.add("hidden");
    return;
  }
  authBox.classList.add("hidden");
  appBox.classList.remove("hidden");
  logoutBtn.classList.remove("hidden");
  userLabel.textContent = `Student: ${user.email}`;
  await loadCourses();
});

async function loadCourses() {
  const snap = await getDocs(collection(db, "courses"));
  const courses = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  courseList.innerHTML = "";

  courses.forEach((c, idx) => {
    const li = document.createElement("li");
    li.textContent = `${c.code} — ${c.title}`;
    if (c.id === selectedCourseId || (!selectedCourseId && idx === 0)) {
      li.classList.add("active");
      selectedCourseId = c.id;
      renderCourse(c);
    }
    li.onclick = () => {
      selectedCourseId = c.id;
      loadCourses();
    };
    courseList.appendChild(li);
  });

  if (!courses.length) {
    courseDetail.innerHTML = `<p class="muted">No courses yet. Click "Load Sample ITU Data".</p>`;
    assignmentList.innerHTML = "";
  }
}

async function renderCourse(course) {
  courseDetail.innerHTML = `
    <strong>${course.code}: ${course.title}</strong>
    <p class="muted">Instructor: ${course.instructor || "N/A"}</p>
    <p>${course.description || ""}</p>
  `;

  const qAssignments = query(collection(db, "assignments"), where("courseId", "==", course.id));
  const aSnap = await getDocs(qAssignments);
  const progressSnap = await getDocs(query(collection(db, "studentProgress"), where("uid", "==", currentUser.uid)));
  const doneMap = new Map(progressSnap.docs.map(d => [d.data().assignmentId, d.data().completed]));

  const allSnap = await getDocs(collection(db, "assignments"));
  const doneCount = allSnap.docs.filter(d => doneMap.get(d.id)).length;
  statsLabel.textContent = `Completed: ${doneCount} / ${allSnap.size} assignments`;

  assignmentList.innerHTML = "";
  aSnap.forEach(docSnap => {
    const a = { id: docSnap.id, ...docSnap.data() };
    const checked = Boolean(doneMap.get(a.id));
    const li = document.createElement("li");
    li.innerHTML = `
      <label class="row">
        <input type="checkbox" ${checked ? "checked" : ""} />
        <div>
          <strong>${a.title}</strong> <span class="muted">(Due: ${a.dueDate})</span>
          <div class="muted">${a.description || ""}</div>
        </div>
      </label>
    `;
    const cb = li.querySelector("input");
    cb.onchange = async () => {
      await setDoc(doc(db, "studentProgress", `${currentUser.uid}_${a.id}`), {
        uid: currentUser.uid,
        assignmentId: a.id,
        completed: cb.checked
      });
      await renderCourse(course);
    };
    assignmentList.appendChild(li);
  });
}