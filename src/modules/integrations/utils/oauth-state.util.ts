import { createHmac, randomBytes, timingSafeEqual } from 'crypto';

const STATE_EXPIRATION_MS = 10 * 60 * 1000; // 10 minutes

interface OAuthStatePayload {
  workspaceId: string;
  timestamp: number;
  nonce: string;
}

function getSigningKey(): string {
  const key = process.env.ENCRYPTION_KEY;
  if (!key) {
    throw new Error('ENCRYPTION_KEY environment variable is not set');
  }
  return key;
}

function sign(data: string): string {
  return createHmac('sha256', getSigningKey()).update(data).digest('hex');
}

export function generateOAuthState(workspaceId: string): string {
  const payload: OAuthStatePayload = {
    workspaceId,
    timestamp: Date.now(),
    nonce: randomBytes(16).toString('hex'),
  };

  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = sign(data);

  return `${data}.${signature}`;
}

export interface ValidatedOAuthState {
  isValid: boolean;
  workspaceId?: string;
  error?: string;
}

export function validateOAuthState(state: string): ValidatedOAuthState {
  try {
    const parts = state.split('.');
    if (parts.length !== 2) {
      return { isValid: false, error: 'Invalid state format' };
    }

    const [data, signature] = parts;
    const expectedSignature = sign(data);

    // Timing-safe comparison
    const signatureBuffer = Buffer.from(signature, 'hex');
    const expectedBuffer = Buffer.from(expectedSignature, 'hex');

    if (
      signatureBuffer.length !== expectedBuffer.length ||
      !timingSafeEqual(signatureBuffer, expectedBuffer)
    ) {
      return { isValid: false, error: 'Invalid signature' };
    }

    const payload = JSON.parse(
      Buffer.from(data, 'base64url').toString('utf8'),
    ) as OAuthStatePayload;

    // Check expiration
    const now = Date.now();
    if (now - payload.timestamp > STATE_EXPIRATION_MS) {
      return { isValid: false, error: 'State expired' };
    }

    return {
      isValid: true,
      workspaceId: payload.workspaceId,
    };
  } catch {
    return { isValid: false, error: 'Failed to parse state' };
  }
}

export function validateWebhookSignature(
  payload: string,
  signature: string,
  secret: string,
): boolean {
  const expectedSignature = createHmac('sha256', secret)
    .update(payload)
    .digest('hex');

  const providedSignature = signature.replace('sha256=', '');

  const expectedBuffer = Buffer.from(expectedSignature, 'hex');
  const providedBuffer = Buffer.from(providedSignature, 'hex');

  if (expectedBuffer.length !== providedBuffer.length) {
    return false;
  }

  return timingSafeEqual(expectedBuffer, providedBuffer);
}
