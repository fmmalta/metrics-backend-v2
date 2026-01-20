import {
  generateOAuthState,
  validateOAuthState,
  validateWebhookSignature,
} from '../oauth-state.util';
import { createHmac } from 'crypto';

describe('OAuth State Utilities', () => {
  const ORIGINAL_ENV = process.env;

  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
    process.env.ENCRYPTION_KEY = 'test-encryption-key-for-oauth-state';
  });

  afterEach(() => {
    process.env = ORIGINAL_ENV;
  });

  describe('generateOAuthState', () => {
    it('should generate a valid state string', () => {
      const workspaceId = '123e4567-e89b-12d3-a456-426614174000';
      const state = generateOAuthState(workspaceId);

      expect(state).toBeDefined();
      expect(state.split('.')).toHaveLength(2);
    });

    it('should generate different states for the same workspace (due to nonce)', () => {
      const workspaceId = '123e4567-e89b-12d3-a456-426614174000';
      const state1 = generateOAuthState(workspaceId);
      const state2 = generateOAuthState(workspaceId);

      expect(state1).not.toBe(state2);
    });

    it('should throw error if ENCRYPTION_KEY is not set', () => {
      delete process.env.ENCRYPTION_KEY;
      const workspaceId = '123e4567-e89b-12d3-a456-426614174000';

      expect(() => generateOAuthState(workspaceId)).toThrow(
        'ENCRYPTION_KEY environment variable is not set',
      );
    });
  });

  describe('validateOAuthState', () => {
    it('should validate a valid state', () => {
      const workspaceId = '123e4567-e89b-12d3-a456-426614174000';
      const state = generateOAuthState(workspaceId);

      const result = validateOAuthState(state);

      expect(result.isValid).toBe(true);
      expect(result.workspaceId).toBe(workspaceId);
      expect(result.error).toBeUndefined();
    });

    it('should reject state with invalid format (missing signature)', () => {
      const result = validateOAuthState('invalid-state-without-dot');

      expect(result.isValid).toBe(false);
      expect(result.error).toBe('Invalid state format');
    });

    it('should reject state with tampered signature', () => {
      const workspaceId = '123e4567-e89b-12d3-a456-426614174000';
      const state = generateOAuthState(workspaceId);
      const [data] = state.split('.');
      const tamperedState = `${data}.tampered-signature`;

      const result = validateOAuthState(tamperedState);

      expect(result.isValid).toBe(false);
      expect(result.error).toBe('Invalid signature');
    });

    it('should reject state with tampered data', () => {
      const workspaceId = '123e4567-e89b-12d3-a456-426614174000';
      const state = generateOAuthState(workspaceId);
      const [, signature] = state.split('.');

      // Create tampered data
      const tamperedPayload = {
        workspaceId: 'hacked-workspace-id',
        timestamp: Date.now(),
        nonce: 'fake-nonce',
      };
      const tamperedData = Buffer.from(
        JSON.stringify(tamperedPayload),
      ).toString('base64url');
      const tamperedState = `${tamperedData}.${signature}`;

      const result = validateOAuthState(tamperedState);

      expect(result.isValid).toBe(false);
      expect(result.error).toBe('Invalid signature');
    });

    it('should reject expired state', () => {
      const workspaceId = '123e4567-e89b-12d3-a456-426614174000';

      // Create a state with an expired timestamp (11 minutes ago)
      const expiredPayload = {
        workspaceId,
        timestamp: Date.now() - 11 * 60 * 1000, // 11 minutes ago
        nonce: 'test-nonce',
      };
      const data = Buffer.from(JSON.stringify(expiredPayload)).toString(
        'base64url',
      );
      const signature = createHmac('sha256', process.env.ENCRYPTION_KEY!)
        .update(data)
        .digest('hex');
      const expiredState = `${data}.${signature}`;

      const result = validateOAuthState(expiredState);

      expect(result.isValid).toBe(false);
      expect(result.error).toBe('State expired');
    });

    it('should accept state within expiration window', () => {
      const workspaceId = '123e4567-e89b-12d3-a456-426614174000';

      // Create a state with a timestamp 5 minutes ago (within the 10 minute window)
      const validPayload = {
        workspaceId,
        timestamp: Date.now() - 5 * 60 * 1000, // 5 minutes ago
        nonce: 'test-nonce',
      };
      const data = Buffer.from(JSON.stringify(validPayload)).toString(
        'base64url',
      );
      const signature = createHmac('sha256', process.env.ENCRYPTION_KEY!)
        .update(data)
        .digest('hex');
      const validState = `${data}.${signature}`;

      const result = validateOAuthState(validState);

      expect(result.isValid).toBe(true);
      expect(result.workspaceId).toBe(workspaceId);
    });

    it('should handle malformed JSON gracefully', () => {
      const invalidData = Buffer.from('not-valid-json').toString('base64url');
      const signature = createHmac('sha256', process.env.ENCRYPTION_KEY!)
        .update(invalidData)
        .digest('hex');
      const invalidState = `${invalidData}.${signature}`;

      const result = validateOAuthState(invalidState);

      expect(result.isValid).toBe(false);
      expect(result.error).toBe('Failed to parse state');
    });
  });

  describe('validateWebhookSignature', () => {
    it('should validate a correct signature', () => {
      const payload = '{"test": "data"}';
      const secret = 'webhook-secret';
      const signature = `sha256=${createHmac('sha256', secret).update(payload).digest('hex')}`;

      const result = validateWebhookSignature(payload, signature, secret);

      expect(result).toBe(true);
    });

    it('should reject an incorrect signature', () => {
      const payload = '{"test": "data"}';
      const secret = 'webhook-secret';
      const wrongSignature = 'sha256=incorrect-signature-hash';

      const result = validateWebhookSignature(payload, wrongSignature, secret);

      expect(result).toBe(false);
    });

    it('should reject signature with different secret', () => {
      const payload = '{"test": "data"}';
      const originalSecret = 'webhook-secret';
      const differentSecret = 'different-secret';
      const signature = `sha256=${createHmac('sha256', originalSecret).update(payload).digest('hex')}`;

      const result = validateWebhookSignature(
        payload,
        signature,
        differentSecret,
      );

      expect(result).toBe(false);
    });

    it('should reject signature with tampered payload', () => {
      const originalPayload = '{"test": "data"}';
      const tamperedPayload = '{"test": "tampered"}';
      const secret = 'webhook-secret';
      const signature = `sha256=${createHmac('sha256', secret).update(originalPayload).digest('hex')}`;

      const result = validateWebhookSignature(
        tamperedPayload,
        signature,
        secret,
      );

      expect(result).toBe(false);
    });

    it('should handle signature without sha256= prefix', () => {
      const payload = '{"test": "data"}';
      const secret = 'webhook-secret';
      const signature = createHmac('sha256', secret)
        .update(payload)
        .digest('hex');

      const result = validateWebhookSignature(payload, signature, secret);

      expect(result).toBe(true);
    });
  });
});
