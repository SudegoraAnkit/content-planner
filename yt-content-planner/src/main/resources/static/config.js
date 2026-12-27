// Optional API base URL when the static JS frontend is hosted separately (e.g. Vercel)
// while the Spring Boot backend runs on Render / Railway / Fly.io or a Tauri sidecar.
// Leave empty ('') when served directly by Spring Boot on the same origin.
// Example: window.__API_BASE__ = 'https://your-planner-backend.onrender.com';
window.__API_BASE__ = window.__API_BASE__ || '';
