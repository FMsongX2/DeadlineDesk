// The one place the app talks to the server. Every call goes through fetch() and every failure becomes an ApiError
// carrying the server's message (and the invalid field, when the server names one).

export class ApiError extends Error {
  constructor(status, message, field) {
    super(message);
    this.status = status;
    this.field = field || null;
  }
}

let unauthorizedHandler = () => {};

// app.js registers what happens when the session has ended (any 401 outside the sign-in forms).
export function onUnauthorized(handler) {
  unauthorizedHandler = handler;
}

export async function api(path, { method = "GET", body, signOutOn401 = true } = {}) {
  const headers = { Accept: "application/json" };
  const init = { method, headers, credentials: "same-origin" };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new ApiError(0, "Cannot reach the server. Check your connection and try again.");
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const message = (data && typeof data.message === "string" && data.message) || `Request failed (${response.status})`;
    const error = new ApiError(response.status, message, data && data.field);
    if (response.status === 401 && signOutOn401) {
      error.signedOut = true;
      unauthorizedHandler(error);
    }
    throw error;
  }
  return data || {};
}

const query = (params) => {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") search.set(key, value);
  });
  const text = search.toString();
  return text ? `?${text}` : "";
};

const id = (value) => encodeURIComponent(value);

export const auth = {
  me: () => api("/api/me", { signOutOn401: false }),
  login: (body) => api("/api/login", { method: "POST", body, signOutOn401: false }),
  register: (body) => api("/api/register", { method: "POST", body, signOutOn401: false }),
  logout: () => api("/api/logout", { method: "POST", signOutOn401: false }),
};

export const teams = {
  list: () => api("/api/teams"),
  get: (teamId) => api(`/api/teams/${id(teamId)}`),
  create: (body) => api("/api/teams", { method: "POST", body }),
  join: (body) => api("/api/teams/join", { method: "POST", body }),
  rename: (teamId, body) => api(`/api/teams/${id(teamId)}`, { method: "PATCH", body }),
  remove: (teamId) => api(`/api/teams/${id(teamId)}`, { method: "DELETE" }),
  rotateCode: (teamId) => api(`/api/teams/${id(teamId)}/invite-code`, { method: "POST" }),
  removeMember: (teamId, userId) => api(`/api/teams/${id(teamId)}/members/${id(userId)}`, { method: "DELETE" }),
};

export const contests = {
  list: (filters = {}) => api(`/api/contests${query(filters)}`),
  get: (contestId) => api(`/api/contests/${id(contestId)}`),
  create: (body) => api("/api/contests", { method: "POST", body }),
  update: (contestId, body) => api(`/api/contests/${id(contestId)}`, { method: "PATCH", body }),
  remove: (contestId) => api(`/api/contests/${id(contestId)}`, { method: "DELETE" }),
  addTask: (contestId, body) => api(`/api/contests/${id(contestId)}/tasks`, { method: "POST", body }),
};

export const tasks = {
  mine: () => api("/api/tasks/mine"),
  update: (taskId, body) => api(`/api/tasks/${id(taskId)}`, { method: "PATCH", body }),
  remove: (taskId) => api(`/api/tasks/${id(taskId)}`, { method: "DELETE" }),
};
