// Preserve the affiliate identifier when the video player's checkout button appears.
const affiliateId = new URLSearchParams(location.search).get('affid');
if (location.pathname === '/' || location.pathname === '/index.html') {
  const updateLinks = () => document.querySelectorAll('a[href*="explodely.com/p/"]').forEach((link) => {
    link.href = `/checkout?product=front${affiliateId ? `&affid=${encodeURIComponent(affiliateId)}` : ''}`;
    link.target = '_self';
  });
  new MutationObserver(updateLinks).observe(document.documentElement, { childList: true, subtree: true });
  updateLinks();
}
