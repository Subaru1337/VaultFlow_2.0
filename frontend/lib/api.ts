/**
 * API utility for making authenticated requests to the Flask backend.
 * Automatically attaches the Authorization: Bearer token header if available.
 */
export async function authFetch(url: string, options: RequestInit = {}) {
  const token = sessionStorage.getItem('accessToken');
  
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  // If unauthorized (401), we might want to redirect to login
  if (response.status === 401) {
    console.warn('Unauthorized request. Redirecting to login...');
    // Only in browser environment
    if (typeof window !== 'undefined') {
       sessionStorage.removeItem('accessToken');
       // We can use window.location if we're not inside a React component context easily
       // window.location.href = '/login';
    }
  }

  return response;
}

// ---------------------------------------------------------------------------
// Prefetch cache — stores in-flight promises so the dashboard can await
// the same request that was started during the login → redirect transition.
// Keys are cleared after being consumed (one-shot).
// ---------------------------------------------------------------------------
const _prefetchCache: Map<string, Promise<any>> = new Map();

/**
 * Called from the login page immediately after the JWT is stored.
 * Fires GET /files and GET /api/folders and keeps the promises in memory.
 */
export function prefetchDashboardData(token: string): void {
  const headers = { Authorization: `Bearer ${token}` };

  _prefetchCache.set(
    'files',
    fetch('/api/flask/files', { headers }).then(r => r.ok ? r.json() : null).catch(() => null)
  );

  _prefetchCache.set(
    'folders',
    fetch('/api/flask/api/folders', { headers }).then(r => r.ok ? r.json() : null).catch(() => null)
  );
}

/**
 * Called from the dashboard on mount. Returns the cached data if the prefetch
 * already resolved, or awaits the in-flight request if still pending.
 * Deletes the cache entry after reading (one-shot).
 */
export async function consumePrefetch(key: 'files' | 'folders'): Promise<any | null> {
  const promise = _prefetchCache.get(key);
  if (!promise) return null;
  _prefetchCache.delete(key);
  return promise;
}
