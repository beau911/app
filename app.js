const STORAGE_KEY = "reminders";
const DARK_MODE_KEY = "dark-mode";
const THEME_KEY = "remindly-theme";
const SUPABASE_URL_KEY = "remindly-supabase-url";
const SUPABASE_KEY = "remindly-supabase-key";
let reminders = loadReminders();
let activeFilter = "all";
let editingId = null;
let undoAction = null;
let timerDuration = 25 * 60;
let timerRemaining = timerDuration;
let timerInterval = null;
let timerEndsAt = null;
let nextId = reminders.reduce((largest, reminder) => Math.max(largest, reminder.id), 0) + 1;

const form = document.getElementById("reminder-form");
const taskInput = document.getElementById("task");
const dueDateInput = document.getElementById("due-date");
const dueTimeInput = document.getElementById("due-time");
const priorityInput = document.getElementById("priority");
const notesInput = document.getElementById("notes");
const searchInput = document.getElementById("search");
const sortInput = document.getElementById("sort");
const list = document.getElementById("list");
const clearCompletedButton = document.getElementById("clear-completed");

function loadReminders() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!Array.isArray(stored)) return [];
    const normalized = [];
    const usedIds = new Set();
    let fallbackId = 1;

    stored.forEach((reminder) => {
      if (!reminder || typeof reminder.text !== "string" || !reminder.text.trim()) return;

      let id = typeof reminder.id === "number" && Number.isFinite(reminder.id)
        ? reminder.id
        : null;
      if (!id || usedIds.has(id)) {
        while (usedIds.has(fallbackId)) fallbackId++;
        id = fallbackId++;
      }
      usedIds.add(id);

      normalized.push({
        id,
        text: reminder.text.trim(),
        done: Boolean(reminder.done),
        dueDate: typeof reminder.dueDate === "string" ? reminder.dueDate : "",
        dueTime: typeof reminder.dueTime === "string" ? reminder.dueTime : "",
        priority: ["low", "medium", "high"].includes(reminder.priority)
          ? reminder.priority
          : "medium",
        notes: typeof reminder.notes === "string" ? reminder.notes.trim() : "",
        notified: Boolean(reminder.notified),
        completedAt: typeof reminder.completedAt === "number"
          ? reminder.completedAt
          : 0,
        createdAt: typeof reminder.createdAt === "number"
          ? reminder.createdAt
          : Number(reminder.createdAt) || Date.now()
      });
    });

    return normalized;
  } catch {
    return [];
  }
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(reminders));
  } catch {
    showToast("Could not save changes in this browser.");
  }
}

function formatDueDate(value, timeValue) {
  if (!value) return "";
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return "";

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);

  let label;
  if (date.getTime() === today.getTime()) label = "Today";
  else if (date.getTime() === tomorrow.getTime()) label = "Tomorrow";
  else label = new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric"
  }).format(date);

  if (timeValue) {
    const timeDate = new Date(`${value}T${timeValue}:00`);
    if (!Number.isNaN(timeDate.getTime())) {
      label += ` at ${new Intl.DateTimeFormat(undefined, {
        hour: "numeric",
        minute: "2-digit"
      }).format(timeDate)}`;
    }
  }

  return `Due ${label}`;
}

function getDueState(reminder) {
  if (!reminder.dueDate || reminder.done) return "";

  const dueAt = new Date(
    `${reminder.dueDate}T${reminder.dueTime || "23:59"}:00`
  ).getTime();
  if (Number.isNaN(dueAt)) return "";

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const dueDay = new Date(`${reminder.dueDate}T00:00:00`).getTime();

  if (dueAt < Date.now()) return "due-overdue";
  if (dueDay === today) return "due-today";
  return "";
}

function isDueToday(reminder) {
  if (!reminder.dueDate || reminder.done) return false;
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return reminder.dueDate === `${year}-${month}-${day}`;
}

function isOverdue(reminder) {
  if (!reminder.dueDate || reminder.done) return false;
  const dueAt = new Date(
    `${reminder.dueDate}T${reminder.dueTime || "23:59"}:00`
  ).getTime();
  return Number.isFinite(dueAt) && dueAt < Date.now();
}

function isCompletedToday(reminder) {
  if (!reminder.done || !reminder.completedAt) return false;
  const completed = new Date(reminder.completedAt);
  if (Number.isNaN(completed.getTime())) return false;
  const today = new Date();
  return completed.getFullYear() === today.getFullYear()
    && completed.getMonth() === today.getMonth()
    && completed.getDate() === today.getDate();
}

function updatePageHeading() {
  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  document.getElementById("greeting").textContent = greeting;
  document.getElementById("today-label").textContent =
    new Intl.DateTimeFormat(undefined, {
      weekday: "long",
      month: "long",
      day: "numeric"
    }).format(now);
}

function addReminder(event) {
  event.preventDefault();
  const text = taskInput.value.trim();
  if (!text) return;

  let dueDate = dueDateInput.value;
  if (!dueDate && dueTimeInput.value) {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, "0");
    const day = String(today.getDate()).padStart(2, "0");
    dueDate = `${year}-${month}-${day}`;
  }

  reminders.unshift({
    id: nextId++,
    text,
    done: false,
    dueDate,
    dueTime: dueTimeInput.value,
    priority: priorityInput.value,
    notes: notesInput.value.trim(),
    notified: false,
    completedAt: 0,
    createdAt: Date.now()
  });

  save();
  form.reset();
  activeFilter = "all";
  updateFilterButtons();
  render();
  taskInput.focus();
}

function toggleReminder(id) {
  const reminder = reminders.find((item) => item.id === id);
  if (!reminder) return;
  reminder.done = !reminder.done;
  reminder.completedAt = reminder.done ? Date.now() : 0;
  if (!reminder.done) reminder.notified = false;
  if (reminder.done) {
    launchConfetti();
    showRandomCompleteToast();
  }
  save();
  render();
}

function deleteReminder(id) {
  const removed = reminders.find((item) => item.id === id);
  if (!removed) return;
  const removedIndex = reminders.findIndex((item) => item.id === id);
  reminders = reminders.filter((item) => item.id !== id);
  save();
  render();
  showUndoToast("Reminder deleted.", () => {
    reminders.splice(Math.min(removedIndex, reminders.length), 0, removed);
    save();
    render();
  });
}

function snoozeReminder(id) {
  const reminder = reminders.find((item) => item.id === id);
  if (!reminder || reminder.done) return;

  const snoozedAt = new Date();
  snoozedAt.setMinutes(snoozedAt.getMinutes() + 10);
  reminder.dueDate = `${snoozedAt.getFullYear()}-${String(snoozedAt.getMonth() + 1).padStart(2, "0")}-${String(snoozedAt.getDate()).padStart(2, "0")}`;
  reminder.dueTime = `${String(snoozedAt.getHours()).padStart(2, "0")}:${String(snoozedAt.getMinutes()).padStart(2, "0")}`;
  reminder.notified = false;
  save();
  render();
  showToast("Reminder snoozed for 10 minutes.");
}

function openEditDialog(id) {
  const reminder = reminders.find((item) => item.id === id);
  if (!reminder) return;

  editingId = id;
  document.getElementById("edit-task").value = reminder.text;
  document.getElementById("edit-date").value = reminder.dueDate;
  document.getElementById("edit-time").value = reminder.dueTime;
  document.getElementById("edit-priority").value = reminder.priority;
  document.getElementById("edit-notes").value = reminder.notes;
  document.getElementById("edit-dialog").showModal();
  document.getElementById("edit-task").focus();
}

function updateFilterButtons() {
  document.querySelectorAll("[data-filter]").forEach((button) => {
    const isActive = button.dataset.filter === activeFilter;
    button.classList.toggle("active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  });
}

function render() {
  const search = searchInput.value.trim().toLowerCase();
  let visibleReminders = reminders.filter((reminder) => {
    const matchesSearch =
      reminder.text.toLowerCase().includes(search) ||
      reminder.notes.toLowerCase().includes(search);
    const matchesFilter =
      activeFilter === "all" ||
      (activeFilter === "active" && !reminder.done) ||
      (activeFilter === "today" && isDueToday(reminder)) ||
      (activeFilter === "overdue" && isOverdue(reminder)) ||
      (activeFilter === "done" && reminder.done);
    return matchesSearch && matchesFilter;
  });

  const priorityRank = { high: 0, medium: 1, low: 2 };
  visibleReminders = [...visibleReminders].sort((a, b) => {
    if (sortInput.value === "priority") {
      return priorityRank[a.priority] - priorityRank[b.priority];
    }
    if (sortInput.value === "due") {
      const aDue = a.dueDate ? new Date(`${a.dueDate}T${a.dueTime || "23:59"}:00`).getTime() : Infinity;
      const bDue = b.dueDate ? new Date(`${b.dueDate}T${b.dueTime || "23:59"}:00`).getTime() : Infinity;
      const safeADue = Number.isFinite(aDue) ? aDue : Infinity;
      const safeBDue = Number.isFinite(bDue) ? bDue : Infinity;
      if (safeADue === safeBDue) return b.createdAt - a.createdAt;
      return safeADue - safeBDue;
    }
    if (sortInput.value === "alphabetical") {
      return a.text.localeCompare(b.text);
    }
    return b.createdAt - a.createdAt;
  });

  list.replaceChildren();

  if (visibleReminders.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.dataset.mood = search
      ? "search"
      : activeFilter === "done"
        ? "done"
        : "done";

    const title = document.createElement("strong");
    title.textContent = search
      ? "No matching tasks"
      : activeFilter === "done"
        ? "Nothing completed yet"
        : activeFilter === "today"
          ? "Nothing due today"
          : activeFilter === "overdue"
            ? "No overdue reminders"
            : activeFilter === "active"
              ? "You're all caught up"
              : "You're all caught up";

    const detail = document.createElement("span");
    detail.textContent = search
      ? "Try a different search."
      : activeFilter === "done"
        ? "Complete a reminder and it will appear here."
        : activeFilter === "today" || activeFilter === "overdue"
          ? "Enjoy the breathing room."
          : "Add a reminder above to get started.";

    empty.append(title, detail);
    list.appendChild(empty);
  } else {
    visibleReminders.forEach((reminder) => {
      const item = document.createElement("article");
      item.className = `reminder${reminder.done ? " done" : ""}`;

      const check = document.createElement("button");
      check.type = "button";
      check.className = "check-button";
      check.textContent = "✓";
      check.setAttribute("aria-label", reminder.done ? "Mark as active" : "Mark as complete");
      check.addEventListener("click", () => toggleReminder(reminder.id));

      const content = document.createElement("div");
      const title = document.createElement("span");
      title.className = "reminder-title";
      title.textContent = reminder.text;
      content.appendChild(title);

      if (reminder.notes) {
        const notes = document.createElement("span");
        notes.className = "reminder-notes";
        notes.textContent = reminder.notes;
        content.appendChild(notes);
      }

      if (reminder.dueDate) {
        const meta = document.createElement("div");
        meta.className = "reminder-meta";
        const due = document.createElement("span");
        due.textContent = formatDueDate(reminder.dueDate, reminder.dueTime);
        due.className = getDueState(reminder);
        meta.appendChild(due);
        content.appendChild(meta);
      }

      const priority = document.createElement("span");
      priority.className = `priority ${reminder.priority}`;
      priority.textContent = `${reminder.priority} priority`;
      if (!reminder.dueDate) {
        const meta = document.createElement("div");
        meta.className = "reminder-meta";
        meta.appendChild(priority);
        content.appendChild(meta);
      } else {
        const meta = content.querySelector(".reminder-meta");
        meta.appendChild(priority);
      }

      const actions = document.createElement("div");
      actions.className = "reminder-actions";

      const snooze = document.createElement("button");
      snooze.type = "button";
      snooze.className = "action-button";
      snooze.textContent = "◷";
      snooze.title = "Snooze 10 minutes";
      snooze.setAttribute("aria-label", `Snooze ${reminder.text} for 10 minutes`);
      snooze.addEventListener("click", () => snoozeReminder(reminder.id));
      if (reminder.done) snooze.hidden = true;

      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "action-button";
      edit.textContent = "✎";
      edit.title = "Edit";
      edit.setAttribute("aria-label", `Edit ${reminder.text}`);
      edit.addEventListener("click", () => openEditDialog(reminder.id));

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "action-button delete-button";
      remove.textContent = "×";
      remove.setAttribute("aria-label", `Delete ${reminder.text}`);
      remove.addEventListener("click", () => deleteReminder(reminder.id));

      actions.append(snooze, edit, remove);
      item.append(check, content, actions);
      list.appendChild(item);
    });
  }

  updateSummary();
}

function updateSummary() {
  const total = reminders.length;
  const done = reminders.filter((reminder) => reminder.done).length;
  const active = total - done;
  const today = reminders.filter(isDueToday).length;
  const overdue = reminders.filter(isOverdue).length;
  const todayDone = reminders.filter(isCompletedToday).length;
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);

  document.getElementById("active-count").textContent = active;
  document.getElementById("done-count").textContent = done;
  document.getElementById("today-count").textContent = today;
  document.getElementById("overdue-count").textContent = overdue;
  document.getElementById("today-overview-count").textContent = today;
  document.getElementById("today-overview-done").textContent = todayDone;
  document.getElementById("today-overview-overdue").textContent = overdue;
  document.getElementById("today-overview-message").textContent =
    today === 0
      ? "Nothing is due today. You have a little breathing room."
      : overdue > 0
        ? `${today} due today, with ${overdue} overdue to address.`
        : `${today} due today — keep the momentum going.`;
  document.getElementById("today-badge-count").textContent = today;
  document.getElementById("today-badge").title = overdue > 0
    ? `${overdue} overdue reminder${overdue === 1 ? "" : "s"}`
    : "No overdue reminders";
  document.getElementById("progress-percent").textContent = `${percent}%`;
  document.getElementById("progress-ring").style.setProperty("--progress", `${percent}%`);
  document.getElementById("workspace-count").textContent = reminders.length;
  clearCompletedButton.disabled = done === 0;
}

function launchConfetti() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const colors = ["#6558d9", "#f59e0b", "#22c55e", "#fb7185", "#38bdf8"];
  for (let index = 0; index < 28; index++) {
    const piece = document.createElement("span");
    piece.className = "confetti";
    piece.style.left = `${35 + Math.random() * 30}%`;
    piece.style.top = `${18 + Math.random() * 12}%`;
    piece.style.background = colors[index % colors.length];
    piece.style.setProperty("--drift", `${-110 + Math.random() * 220}px`);
    piece.style.setProperty("--fall-duration", `${650 + Math.random() * 700}ms`);
    document.body.appendChild(piece);
    window.setTimeout(() => piece.remove(), 1400);
  }
}

function showRandomCompleteToast() {
  const messages = [
    "Nice work — one more off the list!",
    "That deserves a tiny celebration.",
    "Boom. Another win.",
    "Look at you getting things done!",
    "Task completed. Keep the momentum."
  ];
  showToast(messages[Math.floor(Math.random() * messages.length)]);
}

function givePepTalk() {
  const pepTalks = [
    "One clear next step is all you need right now.",
    "Future you is grateful that you started.",
    "Small actions can move mountains eventually.",
    "Quiet the noise and chase one tiny win.",
    "You are growing, even when progress feels slow.",
    "A little consistency can change the whole week.",
    "Do not wait for motivation. Let action invite it.",
    "You have handled hard days before. You can handle this one.",
    "Make it easy to begin, then keep it easy to continue.",
    "Your next reminder is not a mountain. It is just the next step."
  ];
  const message = document.getElementById("pep-talk-message");
  message.textContent = pepTalks[Math.floor(Math.random() * pepTalks.length)];
  message.classList.remove("pop");
  void message.offsetWidth;
  message.classList.add("pop");
}

function formatTimer(seconds) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}:${String(remainder).padStart(2, "0")}`;
}

function updateTimer() {
  const display = document.getElementById("timer-display");
  const ring = document.getElementById("timer-ring");
  const progress = timerDuration === 0
    ? 0
    : Math.max(0, Math.min(100, (timerRemaining / timerDuration) * 100));

  display.textContent = formatTimer(timerRemaining);
  display.setAttribute("aria-label", `${Math.floor(timerRemaining / 60)} minutes ${timerRemaining % 60} seconds remaining`);
  ring.style.setProperty("--timer-progress", `${progress}%`);
  if (timerInterval) {
    document.title = `${formatTimer(timerRemaining)} · Remindly`;
  } else {
    document.title = "Remindly";
  }
}

function stopTimerInterval() {
  if (timerInterval) {
    window.clearInterval(timerInterval);
    timerInterval = null;
  }
  timerEndsAt = null;
  const toggleButton = document.getElementById("timer-toggle");
  toggleButton.textContent = "Start";
  toggleButton.setAttribute("aria-pressed", "false");
  updateTimer();
}

function completeTimer() {
  stopTimerInterval();
  timerRemaining = 0;
  updateTimer();
  launchConfetti();
  showToast("Focus session complete. Time for a break!");

  if ("Notification" in window && Notification.permission === "granted") {
    new Notification("Remindly", {
      body: "Your focus timer is complete."
    });
  }
}

function tickTimer() {
  timerRemaining = Math.max(0, Math.ceil((timerEndsAt - Date.now()) / 1000));
  if (timerRemaining === 0) {
    completeTimer();
    return;
  }
  updateTimer();
}

function toggleTimer() {
  if (timerInterval) {
    stopTimerInterval();
    return;
  }
  if (timerRemaining === 0) timerRemaining = timerDuration;
  timerEndsAt = Date.now() + timerRemaining * 1000;
  const toggleButton = document.getElementById("timer-toggle");
  toggleButton.textContent = "Pause";
  toggleButton.setAttribute("aria-pressed", "true");
  timerInterval = window.setInterval(tickTimer, 250);
  updateTimer();
}

function resetTimer(minutes = timerDuration / 60) {
  stopTimerInterval();
  timerDuration = minutes * 60;
  timerRemaining = timerDuration;
  updateTimer();
}

function showToast(message) {
  document.querySelector(".toast")?.remove();
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.setAttribute("role", "status");
  toast.textContent = message;
  document.body.appendChild(toast);
  window.setTimeout(() => toast.remove(), 5000);
}

function showUndoToast(message, action) {
  document.querySelector(".toast")?.remove();
  undoAction = action;
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.setAttribute("role", "status");

  const text = document.createElement("span");
  text.textContent = message;
  const undo = document.createElement("button");
  undo.type = "button";
  undo.textContent = "Undo";
  undo.addEventListener("click", () => {
    if (undoAction) undoAction();
    undoAction = null;
    toast.remove();
  });

  toast.append(text, undo);
  document.body.appendChild(toast);
  window.setTimeout(() => {
    if (toast.isConnected) toast.remove();
    undoAction = null;
  }, 7000);
}

function updateNotificationButton() {
  const button = document.getElementById("notifications");
  if (!("Notification" in window)) {
    button.disabled = true;
    button.title = "Notifications are not supported here";
    button.setAttribute("aria-label", button.title);
    return;
  }

  if (Notification.permission === "granted") {
    button.title = "Notifications enabled";
    button.setAttribute("aria-label", button.title);
    button.textContent = "●";
  } else if (Notification.permission === "denied") {
    button.title = "Notifications blocked";
    button.setAttribute("aria-label", button.title);
  }
}

async function requestNotifications() {
  if (!("Notification" in window)) {
    showToast("Desktop notifications are not supported by this browser.");
    return;
  }

  if (Notification.permission === "granted") {
    showToast("Notifications are already enabled.");
    return;
  }

  if (Notification.permission === "denied") {
    showToast("Notifications are blocked. Enable them in browser site settings.");
    return;
  }

  const permission = await Notification.requestPermission();
  updateNotificationButton();
  showToast(permission === "granted"
    ? "Notifications enabled."
    : "Notification permission was not granted.");
}

function checkNotifications() {
  const now = Date.now();
  let changed = false;

  reminders.forEach((reminder) => {
    if (reminder.done || reminder.notified || !reminder.dueDate || !reminder.dueTime) return;

    const dueAt = new Date(`${reminder.dueDate}T${reminder.dueTime}:00`).getTime();
    if (Number.isNaN(dueAt) || now < dueAt) return;
    if (now - dueAt > 24 * 60 * 60 * 1000) return;

    reminder.notified = true;
    changed = true;

    const message = `It’s time: ${reminder.text}`;
    showToast(message);

    if ("Notification" in window && Notification.permission === "granted") {
      new Notification("Remindly", {
        body: reminder.text,
        tag: `reminder-${reminder.id}`
      });
    }
  });

  if (changed) save();
}

function toggleDark() {
  document.body.classList.toggle("dark");
  const isDark = document.body.classList.contains("dark");
  localStorage.setItem(DARK_MODE_KEY, String(isDark));
  document.getElementById("dark-mode").setAttribute("aria-label", isDark ? "Switch to light mode" : "Switch to dark mode");
  document.querySelector('meta[name="theme-color"]').setAttribute("content", isDark ? "#111113" : "#f6f7fb");
}

function applyTheme(theme) {
  const validThemes = ["default", "ocean", "sunset", "berry"];
  const selectedTheme = validThemes.includes(theme) ? theme : "default";

  document.body.classList.remove("theme-ocean", "theme-sunset", "theme-berry");
  if (selectedTheme !== "default") {
    document.body.classList.add(`theme-${selectedTheme}`);
  }

  const themeSelect = document.getElementById("theme-select");
  themeSelect.value = selectedTheme;
  localStorage.setItem(THEME_KEY, selectedTheme);
}

let chatClient = null;
let chatChannel = null;
let currentChatUser = null;
const renderedChatMessageIds = new Set();

function initializeChat() {
  const url = localStorage.getItem(SUPABASE_URL_KEY);
  const anonKey = localStorage.getItem(SUPABASE_KEY);
  if (!url || !anonKey) return false;
  if (!window.supabase?.createClient) {
    showToast("Could not load the Supabase chat library.");
    return false;
  }

  try {
    chatClient = window.supabase.createClient(url, anonKey);
  } catch {
    showToast("The Supabase project details could not be used.");
    return false;
  }

  chatClient.auth.getUser().then(({ data }) => {
    currentChatUser = data.user;
    updateChatView();
  });

  chatClient.auth.onAuthStateChange((_event, session) => {
    currentChatUser = session?.user || null;
    updateChatView();
  });
  return true;
}

function renderChatAuthView() {
  const body = document.getElementById("chat-body");
  body.innerHTML = "";

  const auth = document.createElement("div");
  auth.className = "chat-auth";

  const icon = document.createElement("div");
  icon.className = "chat-empty-icon";
  icon.textContent = "✦";
  const title = document.createElement("h3");
  title.textContent = "Sign in to chat";
  const detail = document.createElement("p");
  detail.textContent = "Use email sign-in to join the friends room.";
  const form = document.createElement("form");

  const email = document.createElement("input");
  email.type = "email";
  email.name = "email";
  email.placeholder = "you@example.com";
  email.required = true;
  const submit = document.createElement("button");
  submit.type = "submit";
  submit.className = "primary-button";
  submit.textContent = "Send sign-in link";

  form.append(email, submit);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    submit.disabled = true;
    submit.textContent = "Sending...";
    const { error } = await chatClient.auth.signInWithOtp({
      email: email.value.trim(),
      options: { emailRedirectTo: window.location.href }
    });
    submit.disabled = false;
    submit.textContent = "Send sign-in link";
    showToast(error ? error.message : "Check your email for the sign-in link.");
  });

  auth.append(icon, title, detail, form);
  body.appendChild(auth);
}

function appendChatMessage(message) {
  if (!message?.id || renderedChatMessageIds.has(message.id)) return;
  renderedChatMessageIds.add(message.id);

  const messages = document.getElementById("chat-messages");
  const empty = messages.querySelector(".chat-empty");
  if (empty) empty.remove();

  const item = document.createElement("div");
  item.className = `chat-message${message.user_id === currentChatUser?.id ? " mine" : ""}`;

  const meta = document.createElement("div");
  meta.className = "chat-meta";
  const time = new Date(message.created_at);
  const label = message.user_id === currentChatUser?.id
    ? "You"
    : "Friend";
  meta.textContent = `${label} · ${Number.isNaN(time.getTime()) ? "" : time.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;

  const bubble = document.createElement("div");
  bubble.className = "chat-bubble";
  bubble.textContent = message.body;

  item.append(meta, bubble);
  messages.appendChild(item);
  messages.scrollTop = messages.scrollHeight;
}

async function loadChatMessages() {
  if (!chatClient) return;
  const messages = document.getElementById("chat-messages");
  messages.replaceChildren();
  renderedChatMessageIds.clear();

  const { data, error } = await chatClient
    .from("messages")
    .select("id, body, user_id, created_at")
    .order("created_at", { ascending: true })
    .limit(100);

  if (error) {
    const empty = document.createElement("div");
    empty.className = "chat-empty";
    empty.textContent = "Chat could not load. Confirm the Supabase table and policies.";
    messages.appendChild(empty);
    return;
  }

  if (!data?.length) {
    const empty = document.createElement("div");
    empty.className = "chat-empty";
    empty.innerHTML =
      '<div class="chat-empty-card">' +
      '<div class="chat-empty-icon" aria-hidden="true">💬</div>' +
      '<strong>Start the conversation</strong>' +
      '<span>No messages yet. Say hello!</span>' +
      '</div>';
    messages.appendChild(empty);
    return;
  }
  data.forEach(appendChatMessage);
}

function subscribeToChat() {
  if (!chatClient || chatChannel) return;
  chatChannel = chatClient
    .channel("friends-chat")
    .on("postgres_changes", {
      event: "INSERT",
      schema: "public",
      table: "messages"
    }, (payload) => appendChatMessage(payload.new))
    .subscribe();
}

function updateChatView() {
  const body = document.getElementById("chat-body");

  if (!chatClient) {
    body.innerHTML = "";
    const auth = document.createElement("div");
    auth.className = "chat-auth";
    const icon = document.createElement("div");
    icon.className = "chat-empty-icon";
    icon.textContent = "⚙";
    const title = document.createElement("h3");
    title.textContent = "Set up friends chat";
    const detail = document.createElement("p");
    detail.textContent = "Connect this app to a Supabase project to chat in real time.";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "primary-button";
    button.textContent = "Add Supabase details";
    button.addEventListener("click", () => {
      document.getElementById("chat-setup-dialog").showModal();
    });
    auth.append(icon, title, detail, button);
    body.appendChild(auth);
    return;
  }

  if (!currentChatUser) {
    renderChatAuthView();
    return;
  }

  body.innerHTML =
    '<div id="chat-messages" class="chat-messages" aria-live="polite"></div>' +
    '<form id="chat-compose" class="chat-compose">' +
    '<label class="sr-only" for="chat-input">Message</label>' +
    '<input id="chat-input" name="message" placeholder="Message friends..." autocomplete="off" maxlength="1000" required>' +
    '<button class="chat-send" type="submit" aria-label="Send message">➤</button>' +
    '</form>';

  document.getElementById("chat-compose").addEventListener("submit", async (event) => {
    event.preventDefault();
    const input = document.getElementById("chat-input");
    const sendButton = event.currentTarget.querySelector(".chat-send");
    const bodyText = input.value.trim();
    if (!bodyText) return;
    if (sendButton.disabled) return;

    sendButton.disabled = true;
    input.disabled = true;
    const { error } = await chatClient.from("messages").insert({
      body: bodyText,
      user_id: currentChatUser.id
    });
    sendButton.disabled = false;
    input.disabled = false;
    if (error) {
      showToast(error.message);
      return;
    }
    input.value = "";
  });

  loadChatMessages();
  subscribeToChat();
}

form.addEventListener("submit", addReminder);
searchInput.addEventListener("input", render);
document.querySelectorAll("[data-filter]").forEach((button) => {
  button.addEventListener("click", () => {
    activeFilter = button.dataset.filter;
    updateFilterButtons();
    render();
  });
});

document.getElementById("today-overview-action").addEventListener("click", () => {
  activeFilter = "today";
  updateFilterButtons();
  render();
  document.getElementById("search").scrollIntoView({ behavior: "smooth", block: "center" });
});
clearCompletedButton.addEventListener("click", () => {
  const removed = reminders
    .map((reminder, index) => ({ reminder, index }))
    .filter(({ reminder }) => reminder.done);
  if (removed.length === 0) return;
  reminders = reminders.filter((reminder) => !reminder.done);
  save();
  render();
  launchConfetti();
  showUndoToast(`${removed.length} completed reminder${removed.length === 1 ? "" : "s"} cleared.`, () => {
    removed
      .sort((a, b) => a.index - b.index)
      .forEach(({ reminder, index }) => {
        reminders.splice(Math.min(index, reminders.length), 0, reminder);
      });
    save();
    render();
  });
});
sortInput.addEventListener("change", render);
document.getElementById("edit-cancel").addEventListener("click", () => {
  document.getElementById("edit-dialog").close();
});
document.getElementById("edit-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const reminder = reminders.find((item) => item.id === editingId);
  if (!reminder) return;

  const text = document.getElementById("edit-task").value.trim();
  if (!text) return;

  reminder.text = text;
  reminder.dueDate = document.getElementById("edit-date").value;
  if (!reminder.dueDate && document.getElementById("edit-time").value) {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, "0");
    const day = String(today.getDate()).padStart(2, "0");
    reminder.dueDate = `${year}-${month}-${day}`;
  }
  reminder.dueTime = document.getElementById("edit-time").value;
  reminder.priority = document.getElementById("edit-priority").value;
  reminder.notes = document.getElementById("edit-notes").value.trim();
  reminder.notified = false;
  save();
  render();
  document.getElementById("edit-dialog").close();
  showToast("Reminder updated.");
});
document.getElementById("dark-mode").addEventListener("click", toggleDark);
document.getElementById("theme-select").addEventListener("change", (event) => {
  applyTheme(event.target.value);
  showToast(`${event.target.options[event.target.selectedIndex].text} theme applied.`);
});
document.getElementById("chat-open").addEventListener("click", () => {
  const panel = document.getElementById("chat-panel");
  panel.hidden = false;
  updateChatView();
  if (!chatClient) {
    document.getElementById("chat-setup-dialog").showModal();
  }
});
document.getElementById("chat-close").addEventListener("click", () => {
  document.getElementById("chat-panel").hidden = true;
});
document.getElementById("chat-setup-cancel").addEventListener("click", () => {
  document.getElementById("chat-setup-dialog").close();
});
document.getElementById("chat-setup-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const url = document.getElementById("chat-supabase-url").value.trim().replace(/\/$/, "");
  const anonKey = document.getElementById("chat-supabase-key").value.trim();
  if (!url || !anonKey) return;

  localStorage.setItem(SUPABASE_URL_KEY, url);
  localStorage.setItem(SUPABASE_KEY, anonKey);
  document.getElementById("chat-setup-dialog").close();
  if (initializeChat()) {
    showToast("Supabase chat connected.");
  }
});
document.getElementById("notifications").addEventListener("click", requestNotifications);
document.getElementById("pep-talk").addEventListener("click", givePepTalk);
document.getElementById("timer-toggle").addEventListener("click", toggleTimer);
document.getElementById("timer-reset").addEventListener("click", () => resetTimer());
document.querySelectorAll(".timer-preset").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".timer-preset").forEach((preset) => {
      const isActive = preset === button;
      preset.classList.toggle("active", isActive);
      preset.setAttribute("aria-pressed", String(isActive));
    });
    resetTimer(Number(button.dataset.minutes));
  });
});
document.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    searchInput.focus();
    searchInput.select();
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "n") {
    event.preventDefault();
    taskInput.focus();
  }
  if (event.key === "Escape" && document.activeElement === searchInput) {
    searchInput.value = "";
    render();
    searchInput.blur();
  }
});

if (localStorage.getItem(DARK_MODE_KEY) === "true") {
  document.body.classList.add("dark");
  document.querySelector('meta[name="theme-color"]').setAttribute("content", "#111113");
  document.getElementById("dark-mode").setAttribute("aria-label", "Switch to light mode");
}

applyTheme(localStorage.getItem(THEME_KEY) || "default");
document.getElementById("chat-supabase-url").value =
  localStorage.getItem(SUPABASE_URL_KEY) || "";
document.getElementById("chat-supabase-key").value =
  localStorage.getItem(SUPABASE_KEY) || "";
initializeChat();
updateFilterButtons();
updateTimer();
updatePageHeading();
updateNotificationButton();
render();
checkNotifications();
window.setInterval(checkNotifications, 30000);
window.setInterval(() => {
  updatePageHeading();
  render();
}, 60000);
