const TOKEN_KEY = "lovesync-access-token";
const THEME_KEY = "lovesync-theme";
const API_BASE_URL = document.querySelector('meta[name="api-base-url"]').content.trim().replace(/\/+$/, "");
const emptyState = { goals: [], routines: [], tasks: [], memories: [], expenses: [] };

const viewTitles = {
  inicio: "Visão geral",
  metas: "Nossos planos",
  rotina: "Rotina a dois",
  afazeres: "Lista de afazeres",
  memorias: "Nossas memórias",
  financas: "Finanças",
};

let state = structuredClone(emptyState);
let activeView = "inicio";
let currentUser = null;
let currentCouple = null;
let authMode = "login";
let pendingInviteToken = null;
let toastTimeout;
let taskRefreshTimeout;
let goalProgressInterval;

const authScreen = document.querySelector("#auth-screen");
const appShell = document.querySelector("#app-shell");
const content = document.querySelector("#page-content");
const dialog = document.querySelector("#entry-dialog");
const inviteDialog = document.querySelector("#invite-dialog");
const form = document.querySelector("#entry-form");
const formFields = document.querySelector("#form-fields");
const profileDialog = document.querySelector("#profile-dialog");
const profileForm = document.querySelector("#profile-form");
const toast = document.querySelector("#toast");
const authForm = document.querySelector("#auth-form");
const themeColor = document.querySelector('meta[name="theme-color"]');
const sidebar = document.querySelector("#sidebar");
const mobileOverlay = document.querySelector("#mobile-overlay");
const mobileMenu = document.querySelector("#mobile-menu");

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function errorMessage(detail, fallback) {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) return detail.map((item) => item.msg).filter(Boolean).join("; ") || fallback;
  return fallback;
}

async function apiRequest(path, options = {}) {
  if (!API_BASE_URL) {
    throw new Error("A API não foi configurada para esta publicação. Defina a variável LOVESYNC_API_BASE_URL no GitHub e publique novamente.");
  }

  const token = localStorage.getItem(TOKEN_KEY);
  const headers = new Headers(options.headers || {});
  headers.set("Accept", "application/json");
  if (options.body !== undefined) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch (error) {
    throw new Error(`Não foi possível acessar a API em ${API_BASE_URL}. Confira se o backend está em execução e se o endereço da API está correto.`);
  }

  if (response.status === 401 && path !== "/auth/login" && path !== "/auth/signup") {
    localStorage.removeItem(TOKEN_KEY);
    currentUser = null;
    showAuth("Sua sessão expirou. Entre novamente.");
    throw new Error("Sua sessão expirou. Entre novamente.");
  }
  if (!response.ok) {
    let detail;
    try {
      detail = (await response.json()).detail;
    } catch (error) {
      console.error("A API retornou um erro sem uma resposta JSON válida.", error);
    }
    const requestError = new Error(errorMessage(detail, `A API respondeu com o erro ${response.status}.`));
    requestError.status = response.status;
    throw requestError;
  }
  if (response.status === 204) return null;
  return response.json();
}

function money(amount) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(amount);
}

function displayDate(value) {
  if (!value) return "Sem prazo";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function goalProgress(goal, now = Date.now()) {
  if (goal.completed) return 100;
  if (!goal.due_date || !goal.created_at) return 0;

  const startedAt = parseTimestamp(goal.created_at);
  const dueAt = parseTimestamp(goal.due_date);
  if (!Number.isFinite(startedAt) || !Number.isFinite(dueAt)) return 0;
  if (dueAt <= startedAt) return now >= dueAt ? 99 : 0;

  const elapsed = (now - startedAt) / (dueAt - startedAt);
  return Math.min(99, Math.max(0, Math.floor(elapsed * 100)));
}

function parseTimestamp(value) {
  if (typeof value !== "string") return Number.NaN;
  const timestamp = /(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ? value : `${value}Z`;
  return Date.parse(timestamp);
}

function localDateValue() {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${today.getFullYear()}-${month}-${day}`;
}

function currentDate(compact = false) {
  const options = compact
    ? { day: "numeric", month: "short" }
    : { weekday: "long", day: "numeric", month: "long" };
  return new Intl.DateTimeFormat("pt-BR", options).format(new Date());
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => toast.classList.remove("show"), 2600);
}

function updateProfileDisplay(user) {
  const displayName = user.full_name || user.email || "Minha conta";
  const initials = displayName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  document.querySelector("#profile-name").textContent = displayName;
  document.querySelector("#profile-avatar").textContent = initials;
  document.querySelector("#topbar-profile-button").textContent = initials;
  document.querySelector("#topbar-profile-button").setAttribute("aria-label", `Editar perfil de ${displayName}`);
}

function updateCoupleDisplay(couple) {
  document.querySelector("#couple-sharing-card").hidden = false;
  document.querySelector("#couple-sharing-status").textContent = couple.member_count === 2
    ? "Espaço compartilhado por vocês"
    : "Só falta convidar uma pessoa";
  document.querySelector("#invite-partner-button").hidden = couple.member_count >= 2;
}

function openInviteDialog() {
  document.querySelector("#invite-error").textContent = "";
  document.querySelector("#invite-result").hidden = true;
  document.querySelector("#invite-url").value = "";
  inviteDialog.showModal();
}

async function createInvite() {
  const button = document.querySelector("#generate-invite");
  button.disabled = true;
  document.querySelector("#invite-error").textContent = "";
  try {
    const frontendUrl = new URL(location.pathname, location.origin);
    const invite = await apiRequest("/users/invite", {
      method: "POST",
      body: { frontend_url: frontendUrl.toString() },
    });
    document.querySelector("#invite-qr").src = invite.qr_code_data_url;
    document.querySelector("#invite-url").value = invite.invite_url;
    document.querySelector("#invite-expiration").textContent =
      `Válido até ${new Date(invite.expires_at).toLocaleString("pt-BR")}.`;
    document.querySelector("#download-invite-qr").dataset.qrCode = invite.qr_code_data_url;
    document.querySelector("#invite-result").hidden = false;
  } catch (error) {
    document.querySelector("#invite-error").textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

async function copyInviteLink() {
  try {
    await navigator.clipboard.writeText(document.querySelector("#invite-url").value);
    showToast("Link do convite copiado.");
  } catch (error) {
    document.querySelector("#invite-error").textContent = "Não foi possível copiar. Selecione e copie o link exibido.";
  }
}

async function shareInvite() {
  const inviteUrl = document.querySelector("#invite-url").value;
  if (!navigator.share) {
    await copyInviteLink();
    return;
  }

  try {
    const qrResponse = await fetch(document.querySelector("#invite-qr").src);
    if (!qrResponse.ok) throw new Error("Não foi possível ler o QR code para compartilhar.");
    const qrFile = new File([await qrResponse.blob()], "convite-lovesync.png", { type: "image/png" });
    const shareData = navigator.canShare?.({ files: [qrFile] })
      ? { files: [qrFile], title: "Convite LoveSync", text: "Entre no nosso espaço compartilhado." }
      : { title: "Convite LoveSync", text: "Entre no nosso espaço compartilhado.", url: inviteUrl };
    await navigator.share(shareData);
  } catch (error) {
    if (error.name !== "AbortError") {
      document.querySelector("#invite-error").textContent = "Não foi possível compartilhar. Baixe o QR ou copie o link.";
    }
  }
}

function openProfileDialog() {
  if (!currentUser) {
    showToast("Entre na sua conta para editar o perfil.");
    return;
  }
  profileForm.elements.full_name.value = currentUser.full_name;
  profileForm.elements.email.value = currentUser.email;
  profileForm.elements.username.value = currentUser.username || "";
  document.querySelector("#profile-error").textContent = "";
  profileDialog.showModal();
  profileForm.elements.full_name.focus();
}

async function updateProfile(event) {
  event.preventDefault();
  const submitButton = profileForm.querySelector('[type="submit"]');
  submitButton.disabled = true;
  document.querySelector("#profile-error").textContent = "";
  try {
    const updatedUser = await apiRequest("/users/me", {
      method: "PATCH",
      body: {
        full_name: profileForm.elements.full_name.value.trim(),
        email: profileForm.elements.email.value.trim(),
        username: profileForm.elements.username.value.trim() || null,
      },
    });
    currentUser = updatedUser;
    updateProfileDisplay(updatedUser);
    profileDialog.close();
    render();
    showToast("Perfil atualizado com sucesso.");
  } catch (error) {
    document.querySelector("#profile-error").textContent = error.message;
  } finally {
    submitButton.disabled = false;
  }
}

function applyTheme(theme) {
  const isDark = theme === "dark";
  document.documentElement.dataset.theme = isDark ? "dark" : "light";
  themeColor.content = isDark ? "#201c1b" : "#fbf8f6";
  document.querySelectorAll(".theme-toggle").forEach((button) => {
    const label = isDark ? "Ativar tema claro" : "Ativar tema escuro";
    button.setAttribute("aria-label", label);
    button.title = label;
  });
  localStorage.setItem(THEME_KEY, isDark ? "dark" : "light");
}

function showAuth(message = "") {
  appShell.hidden = true;
  authScreen.hidden = false;
  document.querySelector("#auth-error").textContent = message;
  document.querySelector("#api-url-label").textContent = API_BASE_URL || "não configurada";
}

function setAuthMode(mode) {
  const loginIdentifier = document.querySelector("#auth-username").value.trim();
  const wasLogin = authMode === "login";
  authMode = mode;
  const isSignup = mode === "signup";
  const isInviteSignup = isSignup && Boolean(pendingInviteToken);
  if (isSignup && wasLogin) {
    if (loginIdentifier.includes("@")) {
      document.querySelector("#auth-email").value = loginIdentifier;
      document.querySelector("#auth-username").value = "";
    } else {
      document.querySelector("#auth-username").value = loginIdentifier;
    }
  }
  document.querySelector("#auth-tabs").hidden = Boolean(pendingInviteToken);
  document.querySelector("#login-tab").classList.toggle("active", !isSignup);
  document.querySelector("#signup-tab").classList.toggle("active", isSignup);
  document.querySelector("#login-tab").setAttribute("aria-selected", String(!isSignup));
  document.querySelector("#signup-tab").setAttribute("aria-selected", String(isSignup));
  document.querySelector("#name-field").hidden = !isSignup;
  document.querySelector("#email-field").hidden = !isSignup;
  document.querySelector("#full-name").required = isSignup;
  document.querySelector("#auth-email").required = isSignup;
  document.querySelector("#auth-email").disabled = !isSignup;
  const usernameInput = document.querySelector("#auth-username");
  document.querySelector("#auth-username-label").textContent = isSignup ? "Nome de usuário" : "Nome de usuário ou e-mail";
  usernameInput.placeholder = isSignup ? "Escolha um nome de usuário" : "Seu nome de usuário";
  usernameInput.minLength = isSignup ? 3 : 1;
  usernameInput.maxLength = isSignup ? 50 : 255;
  if (isSignup) usernameInput.pattern = "[A-Za-z0-9_.\\-]+";
  else usernameInput.removeAttribute("pattern");
  document.querySelector("#auth-title").textContent = isInviteSignup
    ? "Aceite o convite para entrar no espaço."
    : isSignup ? "Vamos criar o espaço de vocês." : "Que bom ter você por aqui.";
  document.querySelector("#auth-subtitle").textContent = isInviteSignup
    ? "Crie uma nova conta para compartilhar rotinas e planos."
    : isSignup ? "Crie sua conta e comece a organizar a vida a dois." : "Entre para cuidar dos planos e momentos de vocês.";
  document.querySelector("#auth-submit").innerHTML = isSignup
    ? 'Criar meu espaço <span aria-hidden="true">→</span>'
    : 'Entrar no nosso espaço <span aria-hidden="true">→</span>';
  document.querySelector("#auth-password").autocomplete = isSignup ? "new-password" : "current-password";
  document.querySelector("#auth-password").type = "password";
  document.querySelector("#password-toggle").textContent = "Mostrar";
  document.querySelector("#password-toggle").setAttribute("aria-label", "Mostrar senha");
  document.querySelector("#password-toggle").setAttribute("aria-pressed", "false");
  document.querySelector("#auth-error").textContent = "";
  document.querySelector("#auth-create-account").hidden = true;
}

async function initializeApp() {
  const inviteToken = new URLSearchParams(location.search).get("invite");
  if (inviteToken) {
    showAuth("Validando o convite...");
    try {
      const invite = await apiRequest(`/auth/invites/${encodeURIComponent(inviteToken)}`);
      pendingInviteToken = inviteToken;
      setAuthMode("signup");
      document.querySelector("#auth-invite-message").textContent =
        `Você foi convidado para compartilhar o espaço "${invite.couple_name}".`;
      document.querySelector("#auth-invite-message").hidden = false;
      showAuth();
    } catch (error) {
      showAuth(`Não foi possível validar este convite: ${error.message}`);
    }
    return;
  }

  const savedToken = localStorage.getItem(TOKEN_KEY);
  if (!savedToken) {
    showAuth();
    return;
  }

  authScreen.hidden = true;
  appShell.hidden = false;
  loadWorkspace().catch((error) => {
    if (localStorage.getItem(TOKEN_KEY)) {
      document.querySelector("#connection-status").textContent = "Falha na conexão";
      content.innerHTML = `<div class="empty-state"><strong>Não foi possível carregar o espaço de vocês.</strong><p>${escapeHtml(error.message)}</p><button class="button button-primary" id="retry-load" type="button">Tentar novamente</button> <button class="button button-quiet" id="retry-logout" type="button">Sair da conta</button></div>`;
      document.querySelector("#retry-load").addEventListener("click", () => loadWorkspace().catch((retryError) => showToast(retryError.message)));
      document.querySelector("#retry-logout").addEventListener("click", logout);
    }
  });
}

async function loadWorkspace() {
  document.querySelector("#connection-status").textContent = "Carregando dados";
  content.innerHTML = '<div class="empty-state"><strong>Buscando o espaço de vocês...</strong><p>Carregando os dados salvos na API.</p></div>';
  const [user, couple, goals, routines, tasks, memories, expenses] = await Promise.all([
    apiRequest("/users/me"),
    apiRequest("/users/couple"),
    apiRequest("/users/goals"),
    apiRequest("/users/routines"),
    apiRequest(`/users/tasks?today=${localDateValue()}`),
    apiRequest("/users/memories"),
    apiRequest("/users/expenses"),
  ]);
  currentUser = user;
  currentCouple = couple;
  state = {
    goals: goals.map((goal) => ({
      ...goal,
      progress: goalProgress(goal),
      date: displayDate(goal.due_date),
      category: "Nosso plano",
    })),
    routines,
    tasks: tasks.map((task) => ({ ...task, date: displayDate(task.created_at) })),
    memories: memories.map((memory) => ({ ...memory, date: displayDate(memory.created_at) })),
    expenses: expenses.map((expense) => ({ ...expense, date: displayDate(expense.created_at) })),
  };
  scheduleTaskRefresh();
  scheduleGoalProgressRefresh();
  updateProfileDisplay(user);
  updateCoupleDisplay(couple);
  document.querySelector("#connection-status").textContent = "API conectada";
  authScreen.hidden = true;
  appShell.hidden = false;
  render();
}

async function authenticate(event) {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(authForm).entries());
  const button = document.querySelector("#auth-submit");
  button.disabled = true;
  button.textContent = authMode === "signup" ? "Criando seu espaço..." : "Entrando...";
  document.querySelector("#auth-error").textContent = "";
  try {
    const endpoint = authMode === "signup" ? "/auth/signup" : "/auth/login";
    const payload = authMode === "signup"
      ? {
          email: values.email,
          username: values.username.trim(),
          password: values.password,
          full_name: values.full_name.trim(),
          ...(pendingInviteToken ? { invite_token: pendingInviteToken } : {}),
        }
      : { username: values.username.trim(), password: values.password };
    const result = await apiRequest(endpoint, { method: "POST", body: payload });
    localStorage.setItem(TOKEN_KEY, result.access_token);
    if (pendingInviteToken) {
      pendingInviteToken = null;
      history.replaceState(null, "", location.pathname);
    }
    await loadWorkspace();
  } catch (error) {
    const invalidLogin = authMode === "login" && error.status === 401;
    document.querySelector("#auth-error").textContent = invalidLogin
      ? "Não foi possível entrar. Confira seus dados ou crie uma conta se ainda não fez cadastro."
      : error.message;
    document.querySelector("#auth-create-account").hidden = !invalidLogin;
    button.innerHTML = authMode === "signup"
      ? 'Criar meu espaço <span aria-hidden="true">→</span>'
      : 'Entrar no nosso espaço <span aria-hidden="true">→</span>';
  } finally {
    button.disabled = false;
  }
}

function setView(view) {
  if (!viewTitles[view]) return;
  activeView = view;
  document.querySelector("#breadcrumb-current").textContent = viewTitles[view];
  document.querySelectorAll(".nav-link").forEach((link) => {
    const selected = link.dataset.view === view;
    link.classList.toggle("active", selected);
    if (selected) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  sidebar.classList.remove("open");
  mobileOverlay.classList.remove("show");
  mobileMenu.setAttribute("aria-expanded", "false");
  render();
}

function pageHeader(title, subtitle, buttonLabel = "Adicionar") {
  return `<div class="page-title-row">
    <div><span class="eyebrow">FEITO A DOIS, NO NOSSO TEMPO</span><h1>${title}</h1><p>${subtitle}</p></div>
    <div class="page-title-actions"><button class="button button-primary add-entry">${buttonLabel} <span aria-hidden="true">＋</span></button></div>
  </div>`;
}

function goalCard(goal) {
  const progress = goalProgress(goal);
  return `<article class="panel goal-card">
    <div class="goal-top"><span class="goal-icon" aria-hidden="true">${escapeHtml(goal.icon || "♡")}</span><span class="goal-tag">${escapeHtml(goal.category || "Nosso plano")}</span></div>
    <h3>${escapeHtml(goal.title)}</h3><p>${escapeHtml(goal.description || "Um plano especial para vocês.")}</p>
    <div class="goal-progress-row"><span>Progresso de vocês</span><strong>${progress}%</strong></div>
    <div class="progress-track"><div class="progress-fill" style="width:${progress}%"></div></div>
    <div class="goal-footer"><span>${escapeHtml(goal.date || "Sem prazo definido")}</span><span class="goal-members"><span class="avatar avatar-ana">A</span><span class="avatar avatar-lucas">L</span></span>${deleteButton("goal", goal, "plano")}</div>
  </article>`;
}

function routineRow(routine) {
  return `<div class="routine-row">
    <span class="plan-check" aria-hidden="true">♡</span>
    <span class="routine-name">${escapeHtml(routine.title)}</span>
    <span class="routine-time">${escapeHtml(routine.schedule || "")}</span>
    ${deleteButton("routine", routine, "ritual")}
  </div>`;
}

function overview() {
  const totalExpenses = state.expenses.reduce((total, expense) => total + Number(expense.amount || 0), 0);
  const openGoals = state.goals.filter((goal) => goalProgress(goal) < 100);
  const firstName = (currentUser?.full_name || "Olá").trim().split(/\s+/)[0];
  return `<div class="welcome-row">
    <div><span class="eyebrow">UM LUGAR SÓ DE VOCÊS</span><h1>Olá, ${escapeHtml(firstName)} <span aria-hidden="true">☀</span></h1><p>Que bom ter você por aqui. <span>Um dia de cada vez.</span></p></div>
    <div class="date-pill"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3.5" y="5" width="17" height="16" rx="2.5" stroke="currentColor" stroke-width="1.6"/><path d="M7.5 3v4M16.5 3v4M4 9.5h16" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg><span class="date-full">${escapeHtml(currentDate())}</span><span class="date-compact">${escapeHtml(currentDate(true))}</span></div>
  </div>
  <section class="hero-card">
    <div class="hero-copy"><span class="eyebrow">UM LUGAR SÓ DE VOCÊS</span><h2>As melhores coisas<br />a gente constrói junto.</h2><p>Planos, pequenos rituais e lembranças para guardar.</p><button class="button button-primary hero-button" data-view="metas">Explorar nosso espaço <span aria-hidden="true">→</span></button></div>
    <div class="hero-art" aria-hidden="true"><span class="orbit orbit-one">✦</span><span class="orbit orbit-two">✧</span><span class="orbit orbit-three"></span><span class="hero-heart">♡</span></div>
  </section>
  <section class="stats-grid" aria-label="Resumo do casal">
    <article class="stat-card"><span class="stat-icon rose" aria-hidden="true">◎</span><div><p class="stat-label">Planos em andamento</p><p class="stat-value">${openGoals.length.toString().padStart(2, "0")}</p><p class="stat-note">cada um no seu tempo</p></div></article>
    <article class="stat-card"><span class="stat-icon sage" aria-hidden="true">✓</span><div><p class="stat-label">Rituais cadastrados</p><p class="stat-value">${state.routines.length.toString().padStart(2, "0")}</p><p class="stat-note"><span class="positive">Pequenos momentos contam</span></p></div></article>
    <article class="stat-card"><span class="stat-icon lavender" aria-hidden="true">♡</span><div><p class="stat-label">Memórias guardadas</p><p class="stat-value">${state.memories.length.toString().padStart(2, "0")}</p><p class="stat-note">e muitas por vir</p></div></article>
    <article class="stat-card"><span class="stat-icon amber" aria-hidden="true">↗</span><div><p class="stat-label">Despesas compartilhadas</p><p class="stat-value">${money(totalExpenses)}</p><p class="stat-note">registradas por vocês</p></div></article>
  </section>
  <div class="overview-grid">
    <section class="panel plan-panel"><div class="section-heading"><div><h2>Planos que nos movem</h2><p>Sonhos ficam mais perto quando são compartilhados.</p></div><button class="text-link" data-view="metas">Ver todos <span aria-hidden="true">→</span></button></div>
      <div class="plan-list">${openGoals.slice(0, 3).map((goal) => `<div class="plan-item"><span class="plan-check" aria-hidden="true">${escapeHtml(goal.icon || "♡")}</span><div class="plan-info"><strong>${escapeHtml(goal.title)}</strong><small>${escapeHtml(goal.date || "No nosso tempo")}</small></div><div class="plan-progress"><div class="progress-track"><div class="progress-fill" style="width:${goalProgress(goal)}%"></div></div><span class="progress-label">${goalProgress(goal)}% do caminho</span></div>${deleteButton("goal", goal, "plano")}</div>`).join("") || '<p class="stat-note">Todos os planos estão completos. Que tal sonhar com o próximo?</p>'}</div>
    </section>
    <section class="panel routine-panel"><div class="section-heading"><div><h2>Nosso ritmo esta semana</h2><p>Rituais simples, memórias bonitas.</p></div><button class="text-link" data-view="rotina">Rotina <span aria-hidden="true">→</span></button></div>
      <div class="routine-list">${state.routines.slice(0, 4).map(routineRow).join("") || '<p class="stat-note">Adicionem um ritual para começar.</p>'}</div>
      <div class="routine-footer"><span aria-hidden="true">✦</span> Presença também é um jeito de amar.</div>
    </section>
  </div>
  <section class="panel memories-overview"><div class="section-heading"><div><h2>Nossas lembranças</h2><p>Fotos e momentos que vocês guardaram juntos.</p></div><button class="text-link" data-view="memorias">Ver todas <span aria-hidden="true">→</span></button></div>
    <div class="memory-grid">${state.memories.slice(0, 3).map(memoryCard).join("") || '<p class="stat-note">As memórias adicionadas vão aparecer aqui.</p>'}</div>
  </section>`;
}

function goalsPage() {
  return `${pageHeader("Nossos planos", "Sonhos compartilhados, passos possíveis. O ritmo é de vocês.", "Novo plano")}
    <div class="content-grid">${state.goals.map(goalCard).join("") || '<div class="empty-state"><strong>Todo sonho começa com uma conversa.</strong><p>Adicionem o primeiro plano para construir esse cantinho juntos.</p></div>'}</div>`;
}

function routinesPage() {
  return `${pageHeader("Rotina a dois", "Pequenos rituais para cuidar da conexão, no dia a dia.", "Novo ritual")}
    <div class="routine-page-list">${state.routines.map((routine) => `<article class="panel routine-card">
      <span class="plan-check" aria-hidden="true">♡</span>
      <div class="routine-detail"><strong>${escapeHtml(routine.title)}</strong><p>${escapeHtml(routine.description || "Um momento para estarem juntos.")}</p></div>
      <span class="routine-schedule">${escapeHtml(routine.schedule || "Quando quiserem")}</span>
      ${deleteButton("routine", routine, "ritual")}
    </article>`).join("") || '<div class="empty-state"><strong>Criem um ritual que tenha a cara de vocês.</strong><p>Uma caminhada, um jantar ou só alguns minutos de conversa.</p></div>'}</div>`;
}

function afazeresPage() {
  const pendingCount = state.tasks.filter((task) => !task.completed).length;
  const completedCount = state.tasks.length - pendingCount;
  const tasks = [...state.tasks].sort((first, second) =>
    Number(first.completed) - Number(second.completed) || String(second.created_at).localeCompare(String(first.created_at)),
  );
  const activeTasks = tasks.filter((task) => task.task_type !== "temporary" || !task.completed);
  const temporaryTasks = tasks.filter((task) => task.task_type === "temporary" && task.completed);
  return `${pageHeader("Lista de afazeres", "Pequenas tarefas para organizar o dia a dia de vocês.", "Adicionar afazer")}
    <section class="panel todo-panel">
      <div class="section-heading"><div><h2>Afazeres compartilhados</h2><p>${pendingCount} pendente${pendingCount === 1 ? "" : "s"} · ${completedCount} concluído${completedCount === 1 ? "" : "s"}</p></div></div>
      <div class="todo-list">${activeTasks.map(taskCard).join("") || '<div class="empty-state"><strong>Não há afazeres por enquanto.</strong><p>Adicionem uma tarefa para começar a organizar juntos.</p></div>'}</div>
    </section>
    <section class="panel todo-panel temporary-tasks-panel">
      <div class="section-heading"><div><h2>Afazeres temporários</h2><p>Os concluídos ficam aqui até o prazo escolhido acabar.</p></div></div>
      <div class="todo-list">${temporaryTasks.map(taskCard).join("") || '<div class="empty-state"><strong>Nenhum afazer temporário concluído.</strong><p>Ao concluir um, ele aparece aqui antes de sumir automaticamente.</p></div>'}</div>
    </section>`;
}

function taskCard(task) {
  const completed = Boolean(task.completed);
  const typeNames = { once: "Pontual", daily: "Diário", temporary: "Temporário" };
  const detail = task.task_type === "temporary"
    ? completed
      ? temporaryTaskExpiryText(task.expires_at)
      : `Temporário · some ${task.expires_after_days} ${task.expires_after_days === 1 ? "dia" : "dias"} após concluir`
    : `${typeNames[task.task_type] || "Pontual"} · Adicionado ${task.date || "hoje"}`;
  return `<article class="panel todo-card">
    <button class="todo-toggle${completed ? " completed" : ""}" type="button" data-task-toggle data-task-id="${task.id}" aria-pressed="${completed}" aria-label="${completed ? "Marcar como pendente" : "Marcar como concluído"}: ${escapeHtml(task.title)}"><span aria-hidden="true">${completed ? "✓" : ""}</span></button>
    <div class="todo-content"><strong class="${completed ? "completed" : ""}">${escapeHtml(task.title)}</strong><small>${escapeHtml(detail)}</small></div>
    ${deleteButton("task", task, "afazer")}
  </article>`;
}

function temporaryTaskExpiryText(expiresAt) {
  const remainingMilliseconds = Date.parse(expiresAt) - Date.now();
  if (!Number.isFinite(remainingMilliseconds) || remainingMilliseconds <= 0) return "Removendo automaticamente";
  const remainingHours = Math.ceil(remainingMilliseconds / (60 * 60 * 1000));
  if (remainingHours < 24) return `Some em ${remainingHours} ${remainingHours === 1 ? "hora" : "horas"}`;
  const remainingDays = Math.ceil(remainingHours / 24);
  return `Some em ${remainingDays} ${remainingDays === 1 ? "dia" : "dias"}`;
}

function memoriesPage() {
  return `${pageHeader("Nossas memórias", "Momentos que merecem um lugar especial para sempre.", "Guardar memória")}
    <div class="memory-grid">${state.memories.map(memoryCard).join("") || '<div class="empty-state"><strong>Os momentos especiais merecem ser lembrados.</strong><p>Guardem aqui a primeira memória de vocês.</p></div>'}</div>`;
}

function memoryCard(memory) {
  const photo = memory.photo_data
    ? `<img src="${escapeHtml(memory.photo_data)}" alt="Foto da memória: ${escapeHtml(memory.title)}" loading="lazy">`
    : '<span class="memory-placeholder" aria-hidden="true">♡</span>';
  return `<article class="panel memory-card">
    <div class="memory-photo">${photo}</div>
    <div class="memory-copy"><h3>${escapeHtml(memory.title)}</h3><p>${escapeHtml(memory.description || "Uma lembrança para guardar.")}</p><time>${escapeHtml(memory.date || "Hoje")}</time>${deleteButton("memory", memory, "memória")}</div>
  </article>`;
}

function deleteButton(type, item, label) {
  return `<button class="delete-item" type="button" data-delete-type="${type}" data-delete-id="${item.id}" data-delete-title="${escapeHtml(item.title)}" aria-label="Apagar ${label}: ${escapeHtml(item.title)}">Apagar</button>`;
}

function financesPage() {
  const total = state.expenses.reduce((sum, expense) => sum + Number(expense.amount || 0), 0);
  const leisure = state.expenses.filter((expense) => expense.category === "Lazer").reduce((sum, expense) => sum + Number(expense.amount || 0), 0);
  return `${pageHeader("Finanças a dois", "Organização leve para os planos que vocês querem realizar.", "Nova despesa")}
    <section class="finance-summary">
      <article class="panel finance-card"><span>Total compartilhado</span><strong>${money(total)}</strong><small>despesas registradas</small></article>
      <article class="panel finance-card"><span>Momentos de lazer</span><strong>${money(leisure)}</strong><small>um investimento em vocês</small></article>
      <article class="panel finance-card"><span>Despesas anotadas</span><strong>${state.expenses.length.toString().padStart(2, "0")}</strong><small>tudo no mesmo lugar</small></article>
    </section>
    <section class="panel finance-panel"><div class="section-heading"><div><h2>Despesas compartilhadas</h2><p>Transparência e parceria, sem complicação.</p></div></div>
      <div class="expense-list">${state.expenses.map((expense) => `<div class="expense-row"><span class="expense-icon" aria-hidden="true">${escapeHtml(expense.icon || "↗")}</span><div class="expense-info"><strong>${escapeHtml(expense.title)}</strong><small>${escapeHtml(expense.category)} · ${escapeHtml(expense.date || "Hoje")}</small></div><span class="expense-amount">${money(Number(expense.amount) || 0)}</span>${deleteButton("expense", expense, "despesa")}</div>`).join("") || '<div class="empty-state"><strong>Um passo de cada vez.</strong><p>Adicionem uma despesa para começar a organizar os planos juntos.</p></div>'}</div>
    </section>`;
}

function render() {
  const pages = { inicio: overview, metas: goalsPage, rotina: routinesPage, afazeres: afazeresPage, memorias: memoriesPage, financas: financesPage };
  content.innerHTML = pages[activeView]();
  document.querySelector("#goals-nav-count").textContent = state.goals.filter((goal) => goalProgress(goal) < 100).length;
  content.querySelectorAll("[data-view]").forEach((button) => button.addEventListener("click", () => setView(button.dataset.view)));
  content.querySelectorAll(".add-entry").forEach((button) => button.addEventListener("click", openEntryDialog));
  content.querySelectorAll("[data-delete-type]").forEach((button) => button.addEventListener("click", deleteEntry));
  content.querySelectorAll("[data-task-toggle]").forEach((button) => button.addEventListener("click", toggleTask));
}

function scheduleGoalProgressRefresh() {
  clearInterval(goalProgressInterval);
  if (!localStorage.getItem(TOKEN_KEY)) return;
  goalProgressInterval = setInterval(() => {
    if (activeView === "inicio" || activeView === "metas") render();
  }, 60_000);
}

async function deleteEntry(event) {
  const button = event.currentTarget;
  const type = button.dataset.deleteType;
  const config = {
    goal: { collection: "goals", path: "goals", label: "plano" },
    routine: { collection: "routines", path: "routines", label: "ritual" },
    memory: { collection: "memories", path: "memories", label: "memória" },
    expense: { collection: "expenses", path: "expenses", label: "despesa" },
    task: { collection: "tasks", path: "tasks", label: "afazer" },
  }[type];
  if (!config) throw new Error("Não foi possível identificar o item para apagar.");
  if (!window.confirm(`Apagar ${config.label} "${button.dataset.deleteTitle}"? Esta ação não pode ser desfeita.`)) return;

  button.disabled = true;
  try {
    await apiRequest(`/users/${config.path}/${encodeURIComponent(button.dataset.deleteId)}`, { method: "DELETE" });
    state[config.collection] = state[config.collection].filter((item) => String(item.id) !== button.dataset.deleteId);
    if (config.collection === "tasks") scheduleTaskRefresh();
    render();
    showToast("Item apagado.");
  } catch (error) {
    button.disabled = false;
    showToast(`Não foi possível apagar: ${error.message}`);
  }
}

async function toggleTask(event) {
  const button = event.currentTarget;
  const taskId = button.dataset.taskId;
  const task = state.tasks.find((item) => String(item.id) === taskId);
  if (!task) {
    showToast("Esse afazer não está mais disponível.");
    return;
  }

  button.disabled = true;
  try {
    const updated = await apiRequest(`/users/tasks/${encodeURIComponent(taskId)}`, {
      method: "PATCH",
      body: { completed: !task.completed, today: localDateValue() },
    });
    state.tasks = state.tasks.map((item) =>
      item.id === updated.id ? { ...updated, date: displayDate(updated.created_at) } : item,
    );
    scheduleTaskRefresh();
    render();
  } catch (error) {
    button.disabled = false;
    showToast(`Não foi possível atualizar o afazer: ${error.message}`);
  }
}

function scheduleTaskRefresh(retryDelay) {
  clearTimeout(taskRefreshTimeout);
  if (!localStorage.getItem(TOKEN_KEY)) return;

  const now = new Date();
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() + 100;
  const expirations = state.tasks
    .filter((task) => task.task_type === "temporary" && task.completed && task.expires_at)
    .map((task) => Date.parse(task.expires_at))
    .filter((timestamp) => Number.isFinite(timestamp) && timestamp > now.getTime());
  const nextRefresh = Math.min(nextMidnight, ...expirations);
  const delay = retryDelay ?? Math.min(2_147_483_647, Math.max(1000, nextRefresh - now.getTime()));

  taskRefreshTimeout = setTimeout(async () => {
    let failed = false;
    try {
      const tasks = await apiRequest(`/users/tasks?today=${localDateValue()}`);
      state.tasks = tasks.map((task) => ({ ...task, date: displayDate(task.created_at) }));
      if (activeView === "afazeres") render();
    } catch (error) {
      if (localStorage.getItem(TOKEN_KEY)) {
        showToast(`Não foi possível atualizar os afazeres: ${error.message}`);
        failed = true;
      }
    }
    scheduleTaskRefresh(failed ? 60_000 : undefined);
  }, delay);
}

function expenseCategoryChoices() {
  const categories = ["Casa", "Lazer", "Contas", "Viagem"];
  state.expenses.forEach((expense) => {
    const category = typeof expense.category === "string" ? expense.category.trim() : "";
    if (category && category.toLowerCase() !== "general" && !categories.some((item) => item.toLowerCase() === category.toLowerCase())) {
      categories.push(category);
    }
  });
  return [...categories, { value: "__lovesync_add_category__", label: "Outra categoria..." }];
}

function configureCategorySelect() {
  const select = formFields.querySelector("#category");
  if (!select) return;

  let selectedCategory = select.value;
  select.addEventListener("change", () => {
    if (select.value !== "__lovesync_add_category__") {
      selectedCategory = select.value;
      return;
    }

    const enteredCategory = window.prompt("Qual é o nome da nova categoria?");
    const category = enteredCategory?.trim();
    if (!category) {
      select.value = selectedCategory;
      return;
    }
    if (category.length > 120 || category === "__lovesync_add_category__") {
      showToast("O nome da categoria deve ter até 120 caracteres.");
      select.value = selectedCategory;
      return;
    }

    const existingOption = Array.from(select.options).find(
      (option) => option.value.toLowerCase() === category.toLowerCase(),
    );
    if (existingOption) {
      select.value = existingOption.value;
    } else {
      const option = document.createElement("option");
      option.value = category;
      option.textContent = category;
      select.add(option, select.options.length - 1);
      select.value = category;
    }
    selectedCategory = select.value;
  });
}

function configureTaskForm() {
  const taskType = formFields.querySelector("#task_type");
  const expirationField = formFields.querySelector("#task-expiration-field");
  const expirationInput = formFields.querySelector("#expires_after_days");
  if (!taskType || !expirationField || !expirationInput) return;

  const updateExpirationVisibility = () => {
    const isTemporary = taskType.value === "temporary";
    expirationField.hidden = !isTemporary;
    expirationInput.required = isTemporary;
    if (!isTemporary) expirationInput.value = "";
  };
  taskType.addEventListener("change", updateExpirationVisibility);
  updateExpirationVisibility();
}

function field(label, name, type, placeholder, options = {}) {
  const required = options.required !== false ? "required" : "";
  const maxLength = options.maxLength ? `maxlength="${options.maxLength}"` : "";
  if (type === "textarea") return `<div class="form-field"><label for="${name}">${label}</label><textarea id="${name}" name="${name}" placeholder="${placeholder}" ${required} ${maxLength}></textarea></div>`;
  if (type === "select") return `<div class="form-field"><label for="${name}">${label}</label><select id="${name}" name="${name}" ${required}>${options.choices.map((choice) => {
    const value = typeof choice === "string" ? choice : choice.value;
    const labelText = typeof choice === "string" ? choice : choice.label;
    return `<option value="${escapeHtml(value)}">${escapeHtml(labelText)}</option>`;
  }).join("")}</select></div>`;
  return `<div class="form-field"><label for="${name}">${label}</label><input id="${name}" name="${name}" type="${type}" placeholder="${placeholder}" ${required} ${maxLength} ${options.min !== undefined ? `min="${options.min}"` : ""} ${options.max !== undefined ? `max="${options.max}"` : ""} ${options.step ? `step="${options.step}"` : ""}></div>`;
}

function openEntryDialog() {
  const forms = {
    metas: { title: "Um novo plano para vocês", fields: field("Qual é o plano?", "title", "text", "Ex.: conhecer um lugar novo", { maxLength: 80 }) + field("Um pouquinho sobre ele", "description", "textarea", "O que torna esse plano especial?", { required: false, maxLength: 220 }) + field("Quando gostariam de realizar?", "date", "date", "Sem prazo definido", { required: false }) },
    rotina: { title: "Um ritual para compartilhar", fields: field("Nome do ritual", "title", "text", "Ex.: café da manhã sem pressa", { maxLength: 80 }) + field("Como vai ser?", "description", "textarea", "Contem um pouquinho sobre esse momento", { required: false, maxLength: 220 }) + field("Quando?", "schedule", "text", "Ex.: todo domingo", { required: false, maxLength: 40 }) },
    afazeres: { title: "Adicionar um afazer", fields: field("O que precisa ser feito?", "title", "text", "Ex.: comprar ingredientes para o jantar", { maxLength: 120 }) + field("Tipo de afazer", "task_type", "select", "", { choices: [{ value: "once", label: "Pontual" }, { value: "daily", label: "Diário" }, { value: "temporary", label: "Temporário" }] }) + '<div id="task-expiration-field" hidden>' + field("Apagar quantos dias após concluir?", "expires_after_days", "number", "Ex.: 7", { required: false, min: 1, max: 3650, step: 1 }) + '<small class="field-hint">Ao concluir, o afazer vai para a seção de temporários.</small></div>' },
    memorias: { title: "Guardar uma memória", fields: field("Que momento foi esse?", "title", "text", "Ex.: nosso passeio favorito", { maxLength: 80 }) + field("Contem essa história", "description", "textarea", "O que vocês querem lembrar?", { required: false, maxLength: 220 }) + '<div class="form-field"><label for="photo">Foto da memória (opcional)</label><input id="photo" name="photo" type="file" accept="image/jpeg,image/png,image/webp"><small class="field-hint">JPEG, PNG ou WebP · até 3 MB</small></div>' },
    financas: { title: "Anotar uma despesa", fields: field("O que vocês compartilharam?", "title", "text", "Ex.: jantar de sábado", { maxLength: 80 }) + field("Valor", "amount", "number", "0,00", { min: "0.01", step: "0.01" }) + field("Categoria", "category", "select", "", { choices: expenseCategoryChoices() }) + field("Observação", "note", "textarea", "Um detalhe para lembrar", { required: false, maxLength: 220 }) },
    inicio: { title: "Adicionar ao nosso espaço", fields: "" },
  };
  const config = forms[activeView];
  document.querySelector("#dialog-title").textContent = config.title;
  formFields.innerHTML = config.fields;
  configureCategorySelect();
  configureTaskForm();
  document.querySelector("#form-error").textContent = "";
  dialog.showModal();
  formFields.querySelector("input, textarea, select")?.focus();
}

async function handleSubmit(event) {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(form).entries());
  const submitButton = form.querySelector('[type="submit"]');
  submitButton.disabled = true;
  document.querySelector("#form-error").textContent = "";
  try {
    let path;
    let body;
    if (activeView === "metas") {
      path = "/users/goals";
      body = { title: values.title.trim(), description: values.description.trim() || null, due_date: values.date ? new Date(`${values.date}T12:00:00`).toISOString() : null };
    } else if (activeView === "rotina") {
      path = "/users/routines";
      body = { title: values.title.trim(), description: values.description.trim() || null, schedule: values.schedule.trim() || null };
    } else if (activeView === "afazeres") {
      path = "/users/tasks";
      const expiresAfterDays = values.task_type === "temporary" ? Number(values.expires_after_days) : null;
      if (values.task_type === "temporary" && (!Number.isInteger(expiresAfterDays) || expiresAfterDays < 1 || expiresAfterDays > 3650)) {
        document.querySelector("#form-error").textContent = "Escolham um prazo entre 1 e 3650 dias.";
        return;
      }
      body = {
        title: values.title.trim(),
        task_type: values.task_type,
        expires_after_days: expiresAfterDays,
      };
    } else if (activeView === "memorias") {
      path = "/users/memories";
      body = {
        title: values.title.trim(),
        description: values.description.trim() || null,
        photo_data: await readPhotoData(values.photo),
      };
    } else if (activeView === "financas") {
      const amount = Number(values.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        document.querySelector("#form-error").textContent = "Insiram um valor maior que zero.";
        return;
      }
      path = "/users/expenses";
      body = { title: values.title.trim(), amount, category: values.category, note: values.note.trim() || null };
    } else {
      throw new Error("Não é possível adicionar esse tipo de item nesta tela.");
    }
    const created = await apiRequest(path, { method: "POST", body });
    const collections = { "/users/goals": "goals", "/users/routines": "routines", "/users/tasks": "tasks", "/users/memories": "memories", "/users/expenses": "expenses" };
    const normalized = path === "/users/goals"
      ? { ...created, progress: goalProgress(created), date: displayDate(created.due_date), category: "Nosso plano" }
      : path === "/users/tasks"
        ? { ...created, date: displayDate(created.created_at) }
      : path === "/users/memories"
        ? { ...created, date: displayDate(created.created_at) }
        : path === "/users/expenses"
          ? { ...created, date: displayDate(created.created_at) }
          : created;
    state[collections[path]].unshift(normalized);
    if (path === "/users/tasks") scheduleTaskRefresh();
    render();
    dialog.close();
    form.reset();
    showToast("Salvo na API e no espaço de vocês.");
  } catch (error) {
    document.querySelector("#form-error").textContent = error.message;
  } finally {
    submitButton.disabled = false;
  }
}

async function readPhotoData(file) {
  if (!(file instanceof File) || !file.name) return null;
  const supportedTypes = ["image/jpeg", "image/png", "image/webp"];
  if (!supportedTypes.includes(file.type)) {
    throw new Error("Escolha uma foto JPEG, PNG ou WebP.");
  }
  if (file.size > 3 * 1024 * 1024) {
    throw new Error("A foto precisa ter até 3 MB.");
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Não foi possível ler a foto selecionada."));
    });
    reader.addEventListener("error", () => reject(new Error("Não foi possível ler a foto selecionada.")));
    reader.readAsDataURL(file);
  });
}

document.querySelectorAll(".nav-link, .sync-link").forEach((button) => button.addEventListener("click", () => setView(button.dataset.view)));
form.addEventListener("submit", handleSubmit);
authForm.addEventListener("submit", authenticate);
profileForm.addEventListener("submit", updateProfile);
document.querySelector("#login-tab").addEventListener("click", () => setAuthMode("login"));
document.querySelector("#signup-tab").addEventListener("click", () => setAuthMode("signup"));
document.querySelector("#auth-create-account").addEventListener("click", () => setAuthMode("signup"));
document.querySelector("#invite-partner-button").addEventListener("click", openInviteDialog);
document.querySelector("#generate-invite").addEventListener("click", createInvite);
document.querySelector("#copy-invite").addEventListener("click", copyInviteLink);
document.querySelector("#share-invite").addEventListener("click", shareInvite);
document.querySelector("#download-invite-qr").addEventListener("click", () => {
  const link = document.createElement("a");
  link.href = document.querySelector("#download-invite-qr").dataset.qrCode;
  link.download = "convite-lovesync.png";
  link.click();
});
document.querySelector("#password-toggle").addEventListener("click", () => {
  const passwordInput = document.querySelector("#auth-password");
  const isVisible = passwordInput.type === "text";
  passwordInput.type = isVisible ? "password" : "text";
  const label = isVisible ? "Mostrar senha" : "Ocultar senha";
  const button = document.querySelector("#password-toggle");
  button.textContent = isVisible ? "Mostrar" : "Ocultar";
  button.setAttribute("aria-label", label);
  button.setAttribute("aria-pressed", String(!isVisible));
});
document.querySelector(".dialog-close").addEventListener("click", () => dialog.close());
document.querySelector(".dialog-cancel").addEventListener("click", () => dialog.close());
document.querySelector(".profile-close").addEventListener("click", () => profileDialog.close());
document.querySelector(".profile-cancel").addEventListener("click", () => profileDialog.close());
document.querySelectorAll(".invite-close").forEach((button) => button.addEventListener("click", () => inviteDialog.close()));
dialog.addEventListener("click", (event) => {
  if (event.target === dialog) dialog.close();
});
inviteDialog.addEventListener("click", (event) => {
  if (event.target === inviteDialog) inviteDialog.close();
});
profileDialog.addEventListener("click", (event) => {
  if (event.target === profileDialog) profileDialog.close();
});
mobileMenu.addEventListener("click", () => {
  const isOpen = sidebar.classList.toggle("open");
  mobileOverlay.classList.toggle("show", isOpen);
  mobileMenu.setAttribute("aria-expanded", String(isOpen));
});
mobileOverlay.addEventListener("click", () => {
  sidebar.classList.remove("open");
  mobileOverlay.classList.remove("show");
  mobileMenu.setAttribute("aria-expanded", "false");
});
document.querySelector(".notification-button").addEventListener("click", () => showToast("Tudo em dia por aqui. Aproveitem o tempo juntos."));
document.querySelectorAll(".theme-toggle").forEach((button) => {
  button.addEventListener("click", () => {
    applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
  });
});
function logout() {
  clearTimeout(taskRefreshTimeout);
  taskRefreshTimeout = null;
  clearInterval(goalProgressInterval);
  goalProgressInterval = null;
  profileDialog.close();
  localStorage.removeItem(TOKEN_KEY);
  currentUser = null;
  currentCouple = null;
  state = structuredClone(emptyState);
  sidebar.classList.remove("open");
  mobileOverlay.classList.remove("show");
  mobileMenu.setAttribute("aria-expanded", "false");
  authForm.reset();
  setAuthMode("login");
  showAuth("Você saiu da sua conta.");
}

document.querySelector("#profile-button").addEventListener("click", openProfileDialog);
document.querySelector("#topbar-profile-button").addEventListener("click", openProfileDialog);
document.querySelector("#profile-logout").addEventListener("click", logout);

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      console.error("Não foi possível ativar o modo offline do LoveSync.", error);
    });
  });
}

document.querySelector("#api-url-label").textContent = API_BASE_URL || "não configurada";
applyTheme(localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light");
setAuthMode("login");
initializeApp();
