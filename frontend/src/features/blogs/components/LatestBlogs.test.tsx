import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import type { BlogSummary } from '@/types/api';

import { blogKeys } from '../api';
import { LatestBlogs } from './LatestBlogs';

const blog = (n: number): BlogSummary => ({
  id: `b${n}`,
  slug: `article-${n}`,
  title: `Article ${n}`,
  category: 'Vaccines',
  excerpt: 'A short summary.',
  authorName: 'Dr Asha Rao',
  isPublished: true,
  publishedAt: '2026-05-01T06:30:00.000Z',
  readMinutes: 4,
  createdAt: '2026-05-01T06:30:00.000Z',
  updatedAt: '2026-05-01T06:30:00.000Z',
});

function renderWith(items: BlogSummary[]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(blogKeys.list({ page: 1, limit: 5, isPublished: 'true' }), {
    items,
    meta: { page: 1, limit: 5, total: items.length, totalPages: 1 },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <LatestBlogs />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('LatestBlogs', () => {
  it('shows the five newest articles, each linking to its page, with "View all"', () => {
    renderWith([1, 2, 3, 4, 5].map(blog));
    expect(screen.getByRole('heading', { name: /latest blogs & health insights/i })).toBeInTheDocument();
    for (const n of [1, 2, 3, 4, 5]) {
      expect(screen.getByRole('link', { name: new RegExp(`Article ${n}`) })).toHaveAttribute(
        'href',
        `/blogs/article-${n}`,
      );
    }
    expect(screen.getByRole('link', { name: /view all/i })).toHaveAttribute('href', '/blogs');
  });

  it('is hidden until an article is published', () => {
    const { container } = renderWith([]);
    expect(container).toBeEmptyDOMElement();
  });
});
