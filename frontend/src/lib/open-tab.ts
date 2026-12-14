/**
 * Opens a link that has to be asked for first in a new tab. The tab is opened before the (async)
 * request, so popup blockers treat it as part of the click.
 */
export async function openInNewTab(getUrl: () => Promise<string>) {
  const tab = window.open('', '_blank');
  try {
    const url = await getUrl();
    if (tab) {
      tab.opener = null;
      tab.location.href = url;
    } else {
      window.location.href = url;
    }
  } catch (error) {
    tab?.close();
    throw error;
  }
}
