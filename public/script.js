// Preserve the affiliate identifier when the video player's checkout button appears.
const affiliateId = new URLSearchParams(location.search).get('affid');
let happSession=localStorage.getItem('happ_sid');if(!happSession){happSession=crypto.randomUUID();localStorage.setItem('happ_sid',happSession)}fetch('/api/track',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({sessionId:happSession,eventType:'page_view',path:location.pathname,affid:affiliateId,device:innerWidth<600?'mobile':innerWidth<1000?'tablet':'desktop'}),keepalive:true});
if (location.pathname === '/' || location.pathname === '/index.html') {
  const updateLinks = () => document.querySelectorAll('a[href*="explodely.com/p/"]').forEach((link) => {
    link.href = `/checkout?product=front${affiliateId ? `&affid=${encodeURIComponent(affiliateId)}` : ''}`;
    link.target = '_self';
  });
  new MutationObserver(updateLinks).observe(document.documentElement, { childList: true, subtree: true });
  updateLinks();
}
