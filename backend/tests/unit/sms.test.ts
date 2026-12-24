import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { env } from '../../src/config/env.js';
import { isSmsDevMode, sendOtpSms } from '../../src/infra/sms.js';

describe('sign-in codes through MSG91', () => {
  const answer = (body: unknown, status = 200) =>
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(body, { status }));

  beforeEach(() => {
    Object.assign(env, {
      SMS_PROVIDER: 'msg91',
      MSG91_AUTH_KEY: 'key-1',
      MSG91_OTP_TEMPLATE_ID: 'tpl-1',
      MSG91_OTP_VARIABLE: 'otp',
    });
  });
  afterEach(() => {
    Object.assign(env, { SMS_PROVIDER: 'log', MSG91_AUTH_KEY: undefined, MSG91_OTP_TEMPLATE_ID: undefined });
    vi.restoreAllMocks();
  });

  it('sends the code with the approved template, and never shows it in the app', async () => {
    const fetch = answer({ type: 'success', message: '5762846b4f8d' });
    await sendOtpSms('9876543210', '482913', 'Sai Hospital');
    expect(isSmsDevMode()).toBe(false);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('https://control.msg91.com/api/v5/flow');
    expect(init!.headers).toMatchObject({ authkey: 'key-1' });
    expect(JSON.parse(String(init!.body))).toEqual({
      template_id: 'tpl-1',
      recipients: [{ mobiles: '919876543210', otp: '482913' }],
    });
  });

  it('fails plainly when MSG91 refuses, also when it does so with HTTP 200', async () => {
    answer({ type: 'error', message: 'Invalid authkey' });
    await expect(sendOtpSms('9876543210', '482913', 'Sai')).rejects.toMatchObject({ statusCode: 503 });
    answer({ hasError: true }, 401);
    await expect(sendOtpSms('9876543210', '482913', 'Sai')).rejects.toMatchObject({ statusCode: 503 });
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network'));
    await expect(sendOtpSms('9876543210', '482913', 'Sai')).rejects.toMatchObject({ statusCode: 503 });
  });
});
