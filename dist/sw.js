/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-7e5eb42b'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "450865cd0b3f52c7f9594f6ae99c749b"
  }, {
    "url": "pwa-512x512.png",
    "revision": "0fe31e98107bb4df34d62ae0d53c3b4f"
  }, {
    "url": "pwa-192x192.png",
    "revision": "6aa46ea61dc8c01e4d159ce3960979bb"
  }, {
    "url": "index.html",
    "revision": "e0de1b843b5ade2bb85857eaab2a01ad"
  }, {
    "url": "favicon.ico",
    "revision": "4349c02c17b611c17edaec07e1b5c008"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "53607d1c1677b6705f1524aa5b8906cd"
  }, {
    "url": "assets/purify.es-BE41VYJF.js",
    "revision": null
  }, {
    "url": "assets/index.es-DORWZ_st.js",
    "revision": null
  }, {
    "url": "assets/index-rDy9u7LL.js",
    "revision": null
  }, {
    "url": "assets/index-D_pYF6Dt.css",
    "revision": null
  }, {
    "url": "assets/html2canvas-BGIMBvln.js",
    "revision": null
  }, {
    "url": "assets/aistudio/2b4f1be8-af75-490c-ab4f-cbc6b275d2a1_287478e8.jfif",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "53607d1c1677b6705f1524aa5b8906cd"
  }, {
    "url": "favicon.ico",
    "revision": "4349c02c17b611c17edaec07e1b5c008"
  }, {
    "url": "pwa-192x192.png",
    "revision": "6aa46ea61dc8c01e4d159ce3960979bb"
  }, {
    "url": "pwa-512x512.png",
    "revision": "0fe31e98107bb4df34d62ae0d53c3b4f"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "450865cd0b3f52c7f9594f6ae99c749b"
  }, {
    "url": "manifest.webmanifest",
    "revision": "34d369fada6a2fac6b1add61ac531e40"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html"), {
    denylist: [/^\/api\//]
  }));

}));
