const REPORT_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];

/** For file inputs that take reports and documents. */
export const REPORT_ACCEPT = REPORT_TYPES.join(',');

/**
 * What's wrong with a picked report or document, or undefined. The size limit is the server's
 * (MAX_UPLOAD_MB), which answers with its own message.
 */
export function reportFileProblem(file: File) {
  if (!REPORT_TYPES.includes(file.type)) return 'Choose a PDF, JPG or PNG file.';
  if (file.size === 0) return 'This file is empty. Choose another one.';
  return undefined;
}
