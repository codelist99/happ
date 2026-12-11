const organization = 'e9cd97bc-7bc8-4a23-bb2f-224a56a84d6b';
const offers = {
  '/oto1-e': { player: '6a217ec74b5f7e2ffd4bdb1d', price: '$197', next: '/oto2-e', delay: 173000 },
  '/oto2-e': { player: '6a217ec7c2bd4910fcbabc11', price: '$97', next: '/oto3-e', delay: 207000, heading: 'Your Robinhood Account Is Being Created', alert: 'DO NOT CLOSE THIS PAGE' },
  '/oto3-e': { player: '6a217ec7844eb53b32bf294f', price: '$67', next: '/oto4-e', delay: 104000, heading: 'Extra Payments Detected For You!' },
  '/oto4-e': { player: '6a217ec721baac62cfa3d318', price: '$47', next: '/oto5-e', delay: 205000, heading: 'WARNING:', alert: 'Unauthorized Login Detected' },
  '/oto5-e': { player: '6a8fdcc06fe1d2ea0db0803f', price: '$147', next: '/oto6-e', delay: 379000 },
  '/oto6-e': { player: '6a8fd7362b72292923f86a5b', price: '$97', next: '/oto7-e', delay: 379000 },
  '/oto7-e': { player: '6a8eaee193e0bcf1a03917d0', price: '$167', next: '/thankyou-868269', delay: 499000 }
};
const path = location.pathname.replace(/\/$/, '') || '/oto1-e';
const offer = offers[path] || offers['/oto1-e'];
document.title = `${offer.price} One-Time Robinhood Upgrade`;
document.querySelector('#otoHead').innerHTML = `${offer.heading ? `<h1>${offer.heading}</h1>` : ''}${offer.alert ? `<h2>${offer.alert}</h2>` : ''}`;
document.querySelector('#price').textContent = `ONLY ${offer.price} - ONE TIME FEE!`;
const decline = document.querySelector('#decline');
const affiliate = new URLSearchParams(location.search).get('affid');
decline.href = `${offer.next}${affiliate ? `?affid=${encodeURIComponent(affiliate)}` : ''}`;
const player = document.createElement('vturb-smartplayer');
player.id = `vid-${offer.player}`;
document.querySelector('#playerMount').appendChild(player);
const script = document.createElement('script');
script.src = `https://scripts.converteai.net/${organization}/players/${offer.player}/v4/player.js`;
script.async = true;
document.head.appendChild(script);
setTimeout(() => document.querySelector('#offerReveal').style.display = 'block', offer.delay);
