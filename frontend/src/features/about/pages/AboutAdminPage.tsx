import { ExternalLink } from 'lucide-react';

import { QueryState } from '@/components/feedback';
import { PageHeader, buttonStyles } from '@/components/ui';

import { useAboutPage } from '../api';
import { AboutContentForm } from '../components/AboutContentForm';
import { GalleryCard, StoryImageCard } from '../components/AboutImages';

/** Admin › About us page: everything the website's /about page shows. */
export function AboutAdminPage() {
  const query = useAboutPage();
  return (
    <div className="space-y-6 pb-24 lg:pb-0">
      <PageHeader
        title="About us page"
        description="The hospital's story, vision, mission, facilities, achievements and photos. Empty parts are hidden on the website."
        actions={
          <a
            href="/about"
            target="_blank"
            rel="noopener noreferrer"
            className={buttonStyles({ variant: 'secondary' })}
          >
            <ExternalLink className="size-4" aria-hidden="true" />
            View page
          </a>
        }
      />
      <QueryState query={query}>
        {(page) => (
          <div className="space-y-6">
            <AboutContentForm page={page} />
            <StoryImageCard url={page.storyImageUrl} />
            <GalleryCard gallery={page.gallery} />
          </div>
        )}
      </QueryState>
    </div>
  );
}
