const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';

async function parseResponse(response) {
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!response.ok) {
    const message = data?.error?.message || `Request failed with status ${response.status}`;
    const error = new Error(message);
    error.status = response.status;
    error.code = data?.error?.code;
    throw error;
  }

  return data;
}

export async function apiRequest(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  return parseResponse(response);
}

export async function fetchHealth() {
  const response = await fetch(`${API_BASE}/health`);
  if (!response.ok) {
    throw new Error(`Health check failed with status ${response.status}`);
  }
  return response.json();
}

export function demoRegister({ email, password, displayName }) {
  return apiRequest('/auth/demo/register', {
    method: 'POST',
    body: { email, password, displayName },
  });
}

export function demoLogin({ email, password }) {
  return apiRequest('/auth/demo/login', {
    method: 'POST',
    body: { email, password },
  });
}

export function fetchCurrentUser(token) {
  return apiRequest('/auth/me', { token });
}

export function updateUserProfile(token, updates) {
  return apiRequest('/auth/profile', {
    method: 'PATCH',
    body: updates,
    token,
  });
}

export function logoutSession(token) {
  return apiRequest('/auth/logout', {
    method: 'POST',
    token,
  });
}

export function checkAdminAccess(token) {
  return apiRequest('/auth/admin/check', { token });
}

export function fetchReportMeta() {
  return apiRequest('/reports/meta');
}

export function fetchReports({ type = 'all', category = 'all', q = '', mine = false } = {}, token = null) {
  const params = new URLSearchParams();
  if (type && type !== 'all') params.set('type', type);
  if (category && category !== 'all') params.set('category', category);
  if (q && q.trim()) params.set('q', q.trim());
  if (mine) params.set('mine', 'true');
  const qs = params.toString();
  return apiRequest(`/reports${qs ? `?${qs}` : ''}`, { token });
}

export function fetchReportById(reportId, token = null) {
  return apiRequest(`/reports/${encodeURIComponent(reportId)}`, { token });
}

export function deleteReport(reportId, token) {
  return apiRequest(`/reports/${encodeURIComponent(reportId)}`, {
    method: 'DELETE',
    token,
  });
}

export function fetchMatches(token) {
  return apiRequest('/matches', { token });
}

export function fetchMatchById(matchId, token) {
  return apiRequest(`/matches/${encodeURIComponent(matchId)}`, { token });
}

export function investigateReport(reportId, token) {
  return apiRequest(`/matches/investigate/${encodeURIComponent(reportId)}`, {
    method: 'POST',
    token,
  });
}

export function fetchVerifications(token) {
  return apiRequest('/verifications', { token });
}

export function fetchVerificationByMatch(matchId, token) {
  return apiRequest(`/verifications/match/${encodeURIComponent(matchId)}`, { token });
}

export function submitVerificationAnswers(matchId, answers, token) {
  return apiRequest(`/verifications/${encodeURIComponent(matchId)}/submit`, {
    method: 'POST',
    body: { answers },
    token,
  });
}

export function fetchNotifications(token) {
  return apiRequest('/notifications', { token });
}

export function markNotificationRead(notificationId, token) {
  return apiRequest(`/notifications/${encodeURIComponent(notificationId)}/read`, {
    method: 'PATCH',
    token,
  });
}

export function markAllNotificationsRead(token) {
  return apiRequest('/notifications/read-all', {
    method: 'PATCH',
    token,
  });
}

export function fetchRecoveries(token) {
  return apiRequest('/recoveries', { token });
}

export function fetchRecoveryByMatch(matchId, token) {
  return apiRequest(`/recoveries/${encodeURIComponent(matchId)}`, { token });
}

export function updateRecoveryStatus(matchId, payload, token) {
  return apiRequest(`/recoveries/${encodeURIComponent(matchId)}/status`, {
    method: 'PATCH',
    body: payload,
    token,
  });
}

export function postRecoveryMessage(matchId, text, token) {
  return apiRequest(`/recoveries/${encodeURIComponent(matchId)}/messages`, {
    method: 'POST',
    body: { text },
    token,
  });
}

export function fetchAdminVerifications(token) {
  return apiRequest('/admin/verifications', { token });
}

export function submitAdminVerificationDecision(verificationId, payload, token) {
  return apiRequest(`/admin/verifications/${encodeURIComponent(verificationId)}/decision`, {
    method: 'POST',
    body: payload,
    token,
  });
}

export function fetchAdminAuditLogs(token) {
  return apiRequest('/admin/audit-logs', { token });
}

export function submitReportWithProgress(type, formData, token, onProgress) {
  const endpoint = `${API_BASE}/reports/${type === 'found' ? 'found' : 'lost'}`;

  if (typeof XMLHttpRequest === 'undefined') {
    return fetch(endpoint, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    }).then(parseResponse);
  }

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint, true);
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && typeof onProgress === 'function') {
        const percent = Math.round((event.loaded / event.total) * 100);
        onProgress(percent);
      }
    };

    xhr.onload = () => {
      let data = null;
      try {
        data = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        data = null;
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        if (typeof onProgress === 'function') onProgress(100);
        resolve(data);
      } else {
        const message = data?.error?.message || `Upload failed with status ${xhr.status}`;
        const err = new Error(message);
        err.status = xhr.status;
        err.code = data?.error?.code;
        reject(err);
      }
    };

    xhr.onerror = () => {
      reject(new Error('Network error while submitting report.'));
    };

    xhr.send(formData);
  });
}
