import { describe, expect, it, vi } from 'vitest';

vi.mock('@/config/env', () => ({ env: { apiUrl: '/api/v1/' } }));

const { mediaUrl } = await import('./media');

describe('mediaUrl', () => {
  it('prefixes API-relative paths with the API base', () => {
    expect(mediaUrl('/media/doctors/a.jpg')).toBe('/api/v1/media/doctors/a.jpg');
  });
  it('keeps absolute URLs', () => {
    expect(mediaUrl('https://res.cloudinary.com/x/a.jpg')).toBe('https://res.cloudinary.com/x/a.jpg');
  });
  it('is undefined without a URL', () => {
    expect(mediaUrl(undefined)).toBeUndefined();
  });
});
