import { Navigate } from 'react-router';

import { FaqSection } from '@/features/faqs';
import { useIsDesktop } from '@/hooks/use-media-query';

/**
 * The mobile app's Help & FAQs screen, opened from the Profile tab. The same questions as the
 * home page's FAQ section (managed in Admin › FAQs). On desktop they live on the home page.
 */
export function HelpPage() {
  const isDesktop = useIsDesktop();
  if (isDesktop) return <Navigate to="/#faqs" replace />;
  return (
    <div className="mx-auto max-w-2xl px-4 pt-4 pb-6">
      <FaqSection />
    </div>
  );
}
