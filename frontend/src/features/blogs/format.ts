import { formatDate } from '@/lib/format';
import type { BlogSummary } from '@/types/api';

export const blogPath = (b: Pick<BlogSummary, 'slug'>) => `/blogs/${b.slug}`;

/** "30 Apr 2026": the article's date (published, else last edited). */
export const blogDate = (b: Pick<BlogSummary, 'publishedAt' | 'updatedAt'>) =>
  formatDate(b.publishedAt ?? b.updatedAt, { month: 'short', day: 'numeric', year: 'numeric' });
