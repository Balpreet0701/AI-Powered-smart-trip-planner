const DEFAULT_TIMEOUT = 9000;

export async function fetchJson(url, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeout || DEFAULT_TIMEOUT);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        "User-Agent": "AI-Smart-Trip-Planner/1.0 student project",
        Accept: "application/json",
        ...(options.headers || {})
      }
    });

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new Error(`Request failed with ${response.status}: ${body.slice(0, 120)}`);
    }

    return response.json();
  } finally {
    clearTimeout(timeout);
  }
}

export function toQuery(params) {
  return new URLSearchParams(
    Object.entries(params).filter(([, value]) => value !== undefined && value !== null)
  ).toString();
}
