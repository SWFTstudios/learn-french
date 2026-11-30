// API key hygiene. No dependencies, so it can be tested without the SDK.

// Secrets pasted into a dashboard often pick up quotes, spaces or line breaks.
export function cleanKey(raw) {
  return String(raw || '')
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/\s+/g, '');
}

// The shape of a key, never the key: safe to log when diagnosing a rejection.
export function keyShape(raw) {
  const s = String(raw || '');
  const k = cleanKey(s);
  return {
    prefix: k.slice(0, 12),
    length: k.length,
    looksLikeApiKey: /^sk-ant-api\d\d-/.test(k),
    isAdminKey: k.startsWith('sk-ant-admin'),
    hadWhitespaceOrQuotes: s !== k,
  };
}
