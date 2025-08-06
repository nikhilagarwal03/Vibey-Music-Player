// Define cache names for the app shell and audio assets
const staticCacheName = 'vibey-static-v1';
const audioCacheName = 'vibey-audio-v1';

// App shell assets (the core files for your application)
const staticAssets = [
  '/',
  'index.html',
  'styles.css',
  'script.js',
  'songs.json', // Cache the song list itself
  'img1.png',
  'covers/default.jpg'
];

// --- Install Event ---
self.addEventListener('install', evt => {
  console.log('Service worker installing...');
  evt.waitUntil(
    Promise.all([
      // 1. Cache the static app shell
      caches.open(staticCacheName).then(cache => {
        console.log('Caching app shell assets...');
        return cache.addAll(staticAssets);
      }),

      // 2. NEW ROBUST METHOD: Cache audio and covers individually
      caches.open(audioCacheName).then(cache => {
        console.log('Caching media assets individually...');
        return fetch('songs.json')
          .then(response => response.json())
          .then(songs => {
            const mediaPromises = songs.map(song => {
              // Create an array of promises for each file
              const songPromise = cache.add(song.src).catch(err => {
                console.warn(`Failed to cache song: ${song.src}`, err);
              });
              const coverPromise = cache.add(song.cover).catch(err => {
                console.warn(`Failed to cache cover: ${song.cover}`, err);
              });
              return Promise.all([songPromise, coverPromise]);
            });
            return Promise.all(mediaPromises);
          });
      })
    ])
  );
});

// --- Activate Event ---
self.addEventListener('activate', evt => {
  console.log('Service worker activated.');
  evt.waitUntil(
    caches.keys().then(keys => {
      return Promise.all(keys
        .filter(key => key !== staticCacheName && key !== audioCacheName)
        .map(key => caches.delete(key))
      );
    })
  );
});

// --- Fetch Event ---
self.addEventListener('fetch', evt => {
  evt.respondWith(
    caches.match(evt.request).then(cacheRes => {
      // If a response is found in the cache, return it
      if (cacheRes) {
        return cacheRes;
      }
      // Otherwise, fetch from the network
      return fetch(evt.request);
    })
  );
});