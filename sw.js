/* GRF Jeopardies service worker: lets the game open without an internet connection.
   Only the game's own files are handled here. Everything else, including the
   Parallel and Firecrawl fact checks, goes straight to the internet and is never stored. */
'use strict';
const SCOPE = new URL('./', self.location.href);
const PAGE = new URL('index.html', SCOPE).href;
const FILES = ['index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png',
  'icon-maskable-512.png', 'apple-touch-icon.png'].map(name => new URL(name, SCOPE).href);
// The folder is part of the name because every GitHub Pages site of one account shares storage.
const PREFIX = 'grf-jeopardies-pwa:' + SCOPE.pathname + ':';
const CACHE = PREFIX + 'v1';
const SLOW_NETWORK_MS = 4000;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE)
    .then(cache => cache.addAll(FILES.map(url => new Request(url, {cache: 'reload'}))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(names => Promise.all(names
      .filter(name => name.startsWith(PREFIX) && name !== CACHE)
      .map(name => caches.delete(name))))
    .then(() => self.clients.claim()));
});

// Get the newest copy and remember it. A redirect (such as a Wi-Fi sign-in page) is never saved.
async function fromNetwork(url) {
  const response = await fetch(url, {cache: 'no-cache'});
  if (!response.ok || response.redirected) throw new Error('No usable response');
  const cache = await caches.open(CACHE);
  await cache.put(url, response.clone());
  return response;
}

// Newest copy when online; saved copy when offline or when the connection is very slow.
async function newestOrSaved(url, network) {
  const saved = await (await caches.open(CACHE)).match(url);
  if (!saved) return network;
  const slow = new Promise(resolve => setTimeout(resolve, SLOW_NETWORK_MS, saved));
  return Promise.race([network.catch(() => saved), slow]);
}

self.addEventListener('fetch', event => {
  const {request} = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== SCOPE.origin) return;
  const address = url.origin + url.pathname;
  const file = address === SCOPE.href ? PAGE : address;
  if (!FILES.includes(file)) return;
  const network = fromNetwork(file);
  event.waitUntil(network.catch(() => {}));
  event.respondWith(newestOrSaved(file, network));
});
