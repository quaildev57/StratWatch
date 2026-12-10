const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api'

export async function getHealth(signal) {
  const response = await fetch(`${API_BASE_URL}/health`, { signal })
  const body = await response.json()

  if (!response.ok && response.status !== 503) {
    const error = new Error(body?.error?.message || 'The API is unavailable.')
    error.status = response.status
    error.body = body
    throw error
  }

  return body
}
