import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { BlogBody } from './BlogBody';

describe('BlogBody', () => {
  it('turns blank lines into paragraphs and "- " lines into a bullet list', () => {
    const { container } = render(
      <BlogBody
        text={'Travel is exciting.\n\nBefore you go:\n- Get vaccinated\n- Pack bug spray\n\nStay safe.'}
      />,
    );
    const paragraphs = container.querySelectorAll('p');
    expect([...paragraphs].map((p) => p.textContent)).toEqual([
      'Travel is exciting.',
      'Before you go:',
      'Stay safe.',
    ]);
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Get vaccinated',
      'Pack bug spray',
    ]);
  });
});
