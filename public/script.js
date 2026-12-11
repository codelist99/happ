// Preserve the affiliate identifier when the video player's checkout button appears.
const affiliateId = new URLSearchParams(location.search).get('affid');
if (affiliateId) {
  const updateLinks = () => document.querySelectorAll('a[href*="explodely.com/p/"]').forEach((link) => {
    const url = new URL(link.href);
    if (!url.searchParams.has('affid')) url.searchParams.set('affid', affiliateId);
    link.href = url.toString();
  });
  new MutationObserver(updateLinks).observe(document.documentElement, { childList: true, subtree: true });
  updateLinks();
}
