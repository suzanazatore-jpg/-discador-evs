export function papoVoiceConfigured() {
  return (process.env.PAPO_RETO_API_TOKEN?.length ?? 0) >= 32
    && Boolean(process.env.PAPO_RETO_VOICE_URL);
}

export async function isPapoRequest(request) {
  const key = process.env.PAPO_RETO_API_TOKEN;
  const header = request.headers.get('authorization');
  if (!key || key.length < 32 || !header || header.length > 256) return false;
  const encoder = new TextEncoder();
  const digest = async (value) => new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
  const [actual, expected] = await Promise.all([digest(header), digest('Bearer ' + key)]);
  let difference = 0;
  for (let i = 0; i < actual.length; i++) difference |= actual[i] ^ expected[i];
  return difference === 0;
}
