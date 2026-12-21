import { useQuery } from '@tanstack/react-query';
import { Download, FileText } from 'lucide-react';

import { Alert, buttonStyles, Modal, Spinner } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { closeFile, useViewedFile, type FileToView } from '@/lib/file-viewer';
import { useObjectUrl } from '@/lib/use-object-url';

/**
 * The one file viewer of the app: a card over the page showing the file asked for with viewFile
 * (a prescription, a report, an attachment), with Download and Close. Mounted once, at the root.
 */
export function FileViewerHost() {
  const file = useViewedFile();
  return (
    <Modal open={Boolean(file)} onClose={closeFile} size="lg" title={file?.title ?? ''}>
      {file && <Viewer key={file.id} id={file.id} load={file.load} fallbackName={file.fileName} />}
    </Modal>
  );
}

function Viewer({ id, load, fallbackName }: { id: number; load: FileToView['load']; fallbackName?: string }) {
  const query = useQuery({ queryKey: ['file-viewer', id], queryFn: load, gcTime: 0, retry: false });
  const blob = query.data?.blob;
  const url = useObjectUrl(blob);
  const name = query.data?.fileName ?? fallbackName ?? 'file';
  const isPdf = blob?.type === 'application/pdf' || name.toLowerCase().endsWith('.pdf');
  const isImage = blob?.type.startsWith('image/');

  return (
    <div className="space-y-4">
      <div className="flex h-[65vh] min-h-72 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
        {query.isPending ? (
          <Spinner />
        ) : query.isError ? (
          <div className="max-w-sm p-4">
            <Alert tone="error">{getErrorMessage(query.error)}</Alert>
          </div>
        ) : url && isPdf ? (
          <iframe src={url} title={name} className="size-full bg-white" />
        ) : url && isImage ? (
          <img src={url} alt={name} className="max-h-full max-w-full object-contain" />
        ) : (
          <div className="flex flex-col items-center gap-2 p-6 text-center text-sm text-slate-600">
            <FileText className="size-8 text-slate-300" aria-hidden="true" />
            This file can&apos;t be shown here. Download it to open it.
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 truncate text-sm font-medium text-slate-900">{query.isSuccess ? name : ''}</p>
        <div className="flex flex-wrap gap-2">
          {url && (
            <a href={url} download={name} className={cn(buttonStyles({ variant: 'secondary', size: 'sm' }))}>
              <Download className="size-4" aria-hidden="true" />
              Download
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
