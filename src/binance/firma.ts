import { createHmac } from 'node:crypto';

/** Firma HMAC-SHA256 que exige Binance en los endpoints privados (SAPI). */
export function firmar(queryString: string, secreto: string): string {
  return createHmac('sha256', secreto).update(queryString).digest('hex');
}

export function construirQuery(params: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) sp.append(k, String(v));
  }
  return sp.toString();
}
