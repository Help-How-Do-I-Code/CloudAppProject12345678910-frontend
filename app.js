
const API_URL = "http://3.87.138.223:5000/api";

// Remember the login details in the browser so a refresh keeps the user signed in.
let token = localStorage.getItem("deskflow_token");
let currentUser = JSON.parse(localStorage.getItem("deskflow_user") || "null");
let tickets = [];
let currentTicket = null;

// This short helper replaces document.getElementById throughout the file.
const $ = (id) => document.getElementById(id);

function escapeHTML(value) {
    // This protects the page from text that contains HTML characters.
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

async function apiRequest(path, method = "GET", body = null) {
    const options = {
        method,
        headers: {}
    };

    // JWT login tokens let the backend identify who is making a request.
    if (token) {
        options.headers.Authorization = `Bearer ${token}`;
    }

    if (body !== null) {
        options.headers["Content-Type"] = "application/json";
        options.body = JSON.stringify(body);
    }

    const response = await fetch(`${API_URL}${path}`, options);
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        // An expired or invalid login should send the user back to the login screen.
        if (response.status === 401 && token) {
            logout();
        }
        throw new Error(data.error || data.message || "Something went wrong.");
    }

    return data;
}

function showToast(message) {
    // A toast is a short pop-up message that disappears after a few seconds. I used it for success and error messages.
    const toast = $("toast");
    toast.textContent = message;
    toast.classList.add("show");

    setTimeout(() => toast.classList.remove("show"), 3000);
}

function showError(elementId, message) {
    const element = $(elementId);
    element.textContent = message;
    element.classList.remove("d-none");
}

function clearError(elementId) {
    $(elementId).classList.add("d-none");
}

function showLogin() {
    $("loginScreen").classList.remove("d-none");
    $("registerScreen").classList.add("d-none");
    $("appScreen").classList.add("d-none");
}

function showRegister() {
    $("loginScreen").classList.add("d-none");
    $("registerScreen").classList.remove("d-none");
    $("appScreen").classList.add("d-none");
}

function showApp() {
    $("loginScreen").classList.add("d-none");
    $("registerScreen").classList.add("d-none");
    $("appScreen").classList.remove("d-none");

    const name = currentUser.name || "User";
    const firstName = name.split(" ")[0];

    $("sidebarName").textContent = name;
    $("sidebarRole").textContent = currentUser.role;
    $("welcomeName").textContent = `Welcome, ${firstName}`;
    $("welcomeFirstName").textContent = firstName;
    $("userAvatar").textContent = firstName.charAt(0).toUpperCase();
    $("topAvatar").textContent = firstName.charAt(0).toUpperCase();

    // Employees can create tickets. Agents and admins can also do so.
    $("newTicketNav").classList.remove("d-none");

    loadDashboard();
    loadTickets();
}

function logout() {
    token = null;
    currentUser = null;
    tickets = [];

    localStorage.removeItem("deskflow_token");
    localStorage.removeItem("deskflow_user");

    showLogin();
}

function showPage(pageId) {
    // Hide all pages first, then reveal only the selected page.
    document.querySelectorAll(".content-page").forEach(page => {
        page.classList.add("d-none");
    });

    $(pageId).classList.remove("d-none");

    document.querySelectorAll(".sidebar .nav-link").forEach(link => {
        link.classList.toggle("active", link.dataset.page === pageId);
    });

    const titles = {
        dashboardPage: "Dashboard",
        ticketsPage: "Tickets",
        newTicketPage: "Create ticket",
        ticketDetailsPage: "Ticket details"
    };

    $("pageTitle").textContent = titles[pageId] || "DeskFlow";

    if (pageId === "ticketsPage") {
        loadTickets();
    }
}

// LOGIN: send the entered details to the backend and remember the returned token.
$("loginForm").addEventListener("submit", async event => {
    event.preventDefault();
    clearError("loginError");

    try {
        const data = await apiRequest("/auth/login", "POST", {
            email: $("loginEmail").value.trim(),
            password: $("loginPassword").value
        });

        token = data.access_token;
        currentUser = data.user;

        localStorage.setItem("deskflow_token", token);
        localStorage.setItem("deskflow_user", JSON.stringify(currentUser));

        showApp();
        showToast("Welcome to DeskFlow!");
    } catch (error) {
        showError("loginError", error.message);
    }
});

// REGISTRATION: create an employee account, then return to the login screen.
$("registerForm").addEventListener("submit", async event => {
    event.preventDefault();
    clearError("registerError");

    try {
        await apiRequest("/auth/register", "POST", {
            name: $("registerName").value.trim(),
            email: $("registerEmail").value.trim(),
            password: $("registerPassword").value
        });

        $("registerForm").reset();
        clearError("loginError");
        showLogin();
        showToast("Account created. You can now sign in.");
    } catch (error) {
        showError("registerError", error.message);
    }
});

$("showRegister").addEventListener("click", event => {
    event.preventDefault();
    showRegister();
});

$("showLogin").addEventListener("click", event => {
    event.preventDefault();
    showLogin();
});

$("logoutBtn").addEventListener("click", logout);

// SIDEBAR NAVIGATION: each menu link stores the page ID it should open.
document.querySelectorAll(".sidebar .nav-link").forEach(link => {
    link.addEventListener("click", event => {
        event.preventDefault();
        showPage(link.dataset.page);
    });
});

// DASHBOARD: load ticket totals and place them in the statistic cards.
async function loadDashboard() {
    try {
        const stats = await apiRequest("/tickets/dashboard");

        $("statTotal").textContent = stats.total_tickets;
        $("statOpen").textContent = stats.open_tickets;
        $("statProgress").textContent = stats.in_progress_tickets;
        $("statResolved").textContent = stats.resolved_tickets;

    } catch (error) {
        showToast(error.message);
    }
}

// TICKETS: download visible tickets and redraw the ticket tables.
async function loadTickets() {
    try {
        const data = await apiRequest("/tickets/");
        tickets = data.tickets || [];

        renderTickets();
        renderRecentTickets();

    } catch (error) {
        showToast(error.message);
    }
}

function statusClass(status) {
    // CSS class names use hyphens, so "In Progress" becomes "in-progress".
    return status.toLowerCase().replace(/\s+/g, "-");
}

function priorityClass(priority) {
    // Priority names become lowercase so CSS can add the matching badge color.
    return priority.toLowerCase();
}

function renderTickets() {
    // Reapply both filters whenever the search text or status selection changes.
    const search = $("ticketSearch").value.toLowerCase();
    const status = $("statusFilter").value;

    const filtered = tickets.filter(ticket => {
        // Keep a ticket only if it matches both the search and status filter.
        const matchesSearch =
            ticket.title.toLowerCase().includes(search) ||
            ticket.reference.toLowerCase().includes(search);

        const matchesStatus = !status || ticket.status === status;

        return matchesSearch && matchesStatus;
    });

    if (filtered.length === 0) {
        $("ticketTable").innerHTML =
            `<tr><td colspan="6" class="text-center text-muted py-4">
                No tickets found.
            </td></tr>`;
        return;
    }

    $("ticketTable").innerHTML = filtered.map(ticket => `
        <tr>
            <td><strong>${escapeHTML(ticket.reference)}</strong></td>
            <td>${escapeHTML(ticket.title)}</td>
            <td>${escapeHTML(ticket.category)}</td>
            <td><span class="priority-badge priority-${priorityClass(ticket.priority)}">
                ${escapeHTML(ticket.priority)}
            </span></td>
            <td><span class="status-badge status-${statusClass(ticket.status)}">
                ${escapeHTML(ticket.status)}
            </span></td>
            <td>
                <button class="btn btn-sm btn-outline-primary"
                    onclick="openTicket(${ticket.id})">
                    View
                </button>
            </td>
        </tr>
    `).join("");
}

function renderRecentTickets() {
    // Copy the array so this view can use the first five without changing the original.
    const recent = [...tickets].slice(0, 5);

    if (recent.length === 0) {
        $("recentTickets").innerHTML =
            `<tr><td colspan="4" class="text-center text-muted">
                No tickets yet. Create your first ticket!
            </td></tr>`;
        return;
    }

    $("recentTickets").innerHTML = recent.map(ticket => `
        <tr>
            <td><strong>${escapeHTML(ticket.reference)}</strong></td>
            <td>${escapeHTML(ticket.title)}</td>
            <td><span class="priority-badge priority-${priorityClass(ticket.priority)}">
                ${escapeHTML(ticket.priority)}
            </span></td>
            <td><span class="status-badge status-${statusClass(ticket.status)}">
                ${escapeHTML(ticket.status)}
            </span></td>
        </tr>
    `).join("");
}

$("ticketSearch").addEventListener("input", renderTickets);
$("statusFilter").addEventListener("change", renderTickets);

// CREATE TICKET: send the form values, then refresh the lists and return to them.
$("ticketForm").addEventListener("submit", async event => {
    event.preventDefault();
    clearError("ticketError");

    try {
        // Collect the form values and give them the names the backend API expects.
        const data = await apiRequest("/tickets/", "POST", {
            title: $("ticketTitle").value.trim(),
            description: $("ticketDescription").value.trim(),
            category: $("ticketCategory").value,
            priority: $("ticketPriority").value
        });

        $("ticketForm").reset();

        // The response includes the reference, which is useful to show the user.
        showToast(`Ticket ${data.ticket.reference} created successfully.`);
        await loadTickets();
        await loadDashboard();
        showPage("ticketsPage");

    } catch (error) {
        showError("ticketError", error.message);
    }
});

// TICKET DETAILS AND COMMENTS

async function openTicket(ticketId) {
    try {
        // Find the clicked ticket from the already loaded ticket list.
        const ticket = tickets.find(item => item.id === ticketId);

        if (!ticket) {
            throw new Error("Ticket not found.");
        }

        currentTicket = ticket;

        // Agent and admin users can manage tickets; employee users only view them.
        const agent = ["agent", "admin"].includes(currentUser.role);

        // Only staff need the agent list for assignment controls.
        const availableAgents = agent
            ? await apiRequest("/tickets/agents")
            : [];

        const assignedAgent = availableAgents.find(
            person => String(person.id) === String(ticket.assigned_to)
        );

        $("ticketDetails").innerHTML = `
            <div class="content-card mb-4">
                <div class="d-flex justify-content-between flex-wrap gap-2 mb-3">
                    <div>
                        <small class="text-muted">${escapeHTML(ticket.reference)}</small>
                        <h3>${escapeHTML(ticket.title)}</h3>
                    </div>
                    <span class="status-badge status-${statusClass(ticket.status)}">
                        ${escapeHTML(ticket.status)}
                    </span>
                </div>

                <p>${escapeHTML(ticket.description)}</p>

                <hr>

                <div class="row g-3">
                    <div class="col-md-4">
                        <small class="text-muted">Category</small>
                        <p>${escapeHTML(ticket.category)}</p>
                    </div>
                    <div class="col-md-4">
                        <small class="text-muted">Priority</small>
                        <p>${escapeHTML(ticket.priority)}</p>
                    </div>
                    <div class="col-md-4">
                        <small class="text-muted">Assigned agent</small>
                        <p>${assignedAgent
                            ? escapeHTML(assignedAgent.name)
                            : "Unassigned"}
                        </p>
                    </div>
                </div>

                ${agent ? `
                    <hr>
                    <h5>Manage ticket</h5>
                    <div class="row g-2">
                        <div class="col-md-4">
                            <label class="form-label">Status</label>
                            <select id="updateStatus" class="form-select">
                                ${["Open", "In Progress", "Resolved", "Closed"].map(s =>
                                    `<option value="${s}" ${ticket.status === s ? "selected" : ""}>${s}</option>`
                                ).join("")}
                            </select>
                        </div>

                        <div class="col-md-4">
                            <label class="form-label">Priority</label>
                            <select id="updatePriority" class="form-select">
                                ${["Low", "Medium", "High", "Critical"].map(p =>
                                    `<option value="${p}" ${ticket.priority === p ? "selected" : ""}>${p}</option>`
                                ).join("")}
                            </select>
                        </div>

                        <div class="col-md-4">
                            <label class="form-label">Assign to agent</label>
                            <select id="updateAssignee" class="form-select">
                                <option value="">Unassigned</option>
                                ${availableAgents.map(person => `
                                    <option value="${person.id}"
                                        ${String(ticket.assigned_to) === String(person.id) ? "selected" : ""}>
                                        ${escapeHTML(person.name)}
                                    </option>
                                `).join("")}
                            </select>
                        </div>
                    </div>

                    <button class="btn btn-primary mt-3" onclick="updateTicket()">
                        Save changes
                    </button>
                ` : ""}
            </div>

            <div class="content-card">
                <h5 class="mb-3">Conversation</h5>
                <div id="commentsList">Loading comments...</div>

                <form id="commentForm" class="mt-4">
                    <label class="form-label">Add a comment</label>
                    <textarea id="commentMessage" class="form-control mb-2"
                        rows="3" placeholder="Write your message..." required></textarea>
                    <button type="submit" class="btn btn-primary">Send comment</button>
                </form>
            </div>
        `;

        $("commentForm").addEventListener("submit", addComment);
        showPage("ticketDetailsPage");
        await loadComments();

    } catch (error) {
        showToast(error.message);
    }
}


async function loadComments() {
    try {
        // The comment endpoint is specific to the ticket currently on screen.
        const data = await apiRequest(`/tickets/${currentTicket.id}/comments`);

        if (data.comments.length === 0) {
            // A separate message is clearer than showing an empty table.
            $("commentsList").innerHTML =
                `<p class="text-muted">No comments yet.</p>`;
            return;
        }

        $("commentsList").innerHTML = data.comments.map(comment => `
            <div class="border-bottom py-3">
                <strong>${escapeHTML(comment.author || "User")}</strong>
                <small class="text-muted ms-2">
                    ${new Date(comment.created_at).toLocaleString()}
                </small>
                <p class="mb-0 mt-2">${escapeHTML(comment.message)}</p>
            </div>
        `).join("");

    } catch (error) {
        $("commentsList").textContent = error.message;
    }
}

async function addComment(event) {
    event.preventDefault();

    try {
        // Trim the message so spaces at the edges do not become comment text.
        const message = $("commentMessage").value.trim();

        // A POST request creates a new comment, while the refresh displays it.
        await apiRequest(
            `/tickets/${currentTicket.id}/comments`,
            "POST",
            { message }
        );

        $("commentMessage").value = "";
        await loadComments();
        showToast("Comment added.");

    } catch (error) {
        showToast(error.message);
    }
}

// AGENT TICKET UPDATES: send all editable fields to the backend in one request.

async function updateTicket() {
    try {
        // An empty assignment means remove the current assignee.
        const assigneeValue = $("updateAssignee").value;

        // Convert the selected agent ID to a number because the backend expects an ID.
        const updates = {
            status: $("updateStatus").value,
            priority: $("updatePriority").value,
            assigned_to: assigneeValue ? Number(assigneeValue) : null
        };

        await apiRequest(
            `/tickets/${currentTicket.id}`,
            "PATCH",
            updates
        );

        showToast("Ticket updated successfully.");

        await loadTickets();
        await loadDashboard();

        currentTicket = tickets.find(
            t => t.id === currentTicket.id
        );

        await openTicket(currentTicket.id);

    } catch (error) {
        showToast(error.message);
    }
}


// INITIAL PAGE: trust saved login details before showing the login screen.
if (token && currentUser) {
    showApp();
} else {
    showLogin();
}
