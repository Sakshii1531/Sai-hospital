import { describe, expect, it } from 'vitest';

import { routeMeta } from './page-titles';

describe('routeMeta', () => {
  it('gives public pages a title and a description naming the hospital', () => {
    expect(routeMeta('/doctors', 'City Hospital')).toEqual({
      title: 'Find a doctor',
      description: expect.stringContaining('City Hospital'),
    });
    expect(routeMeta('/tests/', 'X').title).toBe('Lab tests & health packages');
    // The home page is the hospital's name alone.
    expect(routeMeta('/', 'X').title).toBeUndefined();
  });

  it('titles panel pages after their menu item, including pages below it', () => {
    expect(routeMeta('/admin/notification-log', 'X').title).toBe('Notification log');
    expect(routeMeta('/admin/patients/abc123', 'X').title).toBe('Patients');
    expect(routeMeta('/my-appointments', 'X').title).toBe('My appointments');
    expect(routeMeta('/nowhere', 'X')).toEqual({});
  });
});
