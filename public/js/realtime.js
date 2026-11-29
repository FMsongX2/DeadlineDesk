// Live updates over Socket.IO. The server sends `team:changed` ({ teamId, kind, action, id, by }) to members of
// that team only; events carry ids, so views refetch through the API. If the Socket.IO client script is missing
// or the connection is refused, the app keeps working without live updates and shows no error.

let socket = null;
let wanted = false;
let handler = () => {};
let clientLoading = null;

function loadClient() {
  if (typeof window.io === "function") return Promise.resolve(true);
  if (!clientLoading) {
    clientLoading = new Promise((resolve) => {
      const script = document.createElement("script");
      script.src = "/socket.io/socket.io.js";
      script.async = true;
      script.addEventListener("load", () => resolve(typeof window.io === "function"));
      script.addEventListener("error", () => {
        script.remove();
        clientLoading = null;
        resolve(false);
      });
      document.head.appendChild(script);
    });
  }
  return clientLoading;
}

// onChange(change) receives every team:changed event; onChange(null) means "reconnected, data may be stale".
export async function connectRealtime(onChange) {
  handler = onChange;
  wanted = true;
  if (socket) return;
  const available = await loadClient();
  if (!available || !wanted || socket) return;
  try {
    socket = window.io({ withCredentials: true });
  } catch {
    socket = null;
    return;
  }
  socket.on("team:changed", (change) => {
    if (change && typeof change === "object") handler(change);
  });
  // Refused (signed out) or server without realtime: stay quiet; every screen still works through the API.
  socket.on("connect_error", () => {});
  // Events sent while the connection was down are lost, so refresh what is on screen after reconnecting.
  socket.io.on("reconnect", () => handler(null));
}

export function disconnectRealtime() {
  wanted = false;
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}

// The server picks a socket's team rooms when it connects. After creating a team, reconnect so the
// new team's events reach this browser too.
export function refreshRealtimeRooms() {
  if (!socket) return;
  socket.disconnect();
  socket.connect();
}
