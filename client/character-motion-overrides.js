/* Maps the bundled female motion atlases to the published motion pack. */
(() => {
  'use strict';
  const prefix = 'data:image/webp;base64,';
  const swaps = new Map([
    ['UklGRow+DgBXRUJQVlA4TH8+DgAvH8OPEQ11IaL/wTKQts2e+pd9DxGR6YTjrG1zIhxnbZtznNPJ2pqXktluUuIP+3/Ttmvb', '/assets/motions/female/idle.webp'],
    ['UklGRizNFQBXRUJQVlA4TB/NFQAvr8SPEQ11IaL/wXLQtpEgZWr+rO/uH0JEZErka+3pv31wHOd0cll7+kpJWVtrkxLxwP//', '/assets/motions/female/walk.webp'],
    ['UklGRjwbFwBXRUJQVlA4TC8bFwAvr8SPEQ11IaL/wULQtm3ShD/r/RgiYgJIouhXvHvzUeLduVrEYiNRRPslQCDzMILYyAP/', '/assets/motions/female/attack.webp'],
    ['UklGRoo9DgBXRUJQVlA4TH09DgAvH8OPEQ11IaL/wTKQtk3X+pd9biEiMsk8BOBHAOp0ZlsShHM6s0yEYZbpAdt2VduSbdvG', '/assets/motions/female/hit.webp'],
    ['UklGRoBZDQBXRUJQVlA4THNZDQAvH8OPEQ11IaL/wSLIttl2f+pLREQQZaYZg5FZ3RYDyKyy6WIwMqtokxC0tUkcsG1TbavR', '/assets/motions/female/death.webp'],
    ['UklGRt40FwBXRUJQVlA4TNE0FwAvr8SPEQ11IaL/wTKQtk3X+nd9riEiJoAgNjpXSxTV1tZqnasSRZVarRax2EgEUXoSYBC7', '/assets/motions/female/attack.webp'],
    ['UklGRjpfFwBXRUJQVlA4TC5fFwAvr8SPEQ11IaL/wVLQto2UJfxR3wshIiYgyRRvCQLwL0EAeZllM0nsvc0Ky2QBM83SA7Zt', '/assets/motions/female/attack.webp'],
    ['UklGRiQyFwBXRUJQVlA4TBgyFwAvr8SPEQ11IaL/wWLQtpGkNOGPevceCBExAQRR9Fa8t/4U7y0WjcvYSBTV3hJMINPDCKKR', '/assets/motions/female/attack.webp'],
    ['UklGRupAFwBXRUJQVlA4TN5AFwAvr8SPEQ11IaL/wTKQtk3X+nd9riEiMss0P+I603R+xE2n05ltbUkAgV9SWRJIYZZleuD/', '/assets/motions/female/attack.webp'],
    ['UklGRnwJFwBXRUJQVlA4THAJFwAvr8SPEQ11IaL/wVLQto2UNPxR34MhIpJWU/qNjW3LMsvKjo09plmGGEpjY2yVZRmBBK3B', '/assets/motions/female/attack.webp'],
    ['UklGRkgkFwBXRUJQVlA4TDwkFwAvr8SPEQ11IaL/wTKQtk27+nd9riEiJoBGCH3H7kyzrOwauzPLMkJRGhvbVlmWEQjQHAwW', '/assets/motions/female/attack.webp'],
    ['UklGRqxGCwBXRUJQVlA4TJ9GCwAvH8OPEQ11IaL/wWLQto0gueEP++7+GUTEHBjskNJ4p7Jf8TBYRER4wLbtkC1Zu86ISOcw', '/assets/motions/male/idle.webp'],
    ['UklGRnoGEQBXRUJQVlA4TG0GEQAvr8SPEQ11IaL/wVLQtg0jt/xR72CIiAkQez6lSiP2V/UUAhlrSjexx/3LFRERHmjbOrY9', '/assets/motions/male/walk.webp'],
    ['UklGRgYGEwBXRUJQVlA4TPoFEwAvr8SPEQ11IaL/wWLQto0gOeWP+n6PISImwD27UqK5Z1dKiTFmz+eIiMGY+w+7IiLCA7b9', '/assets/motions/male/attack.webp'],
    ['UklGRq6tCwBXRUJQVlA4TKGtCwAvH8OPEQ11IaL/wVLQto10zvizvg9CRChs2wYpjPcIMGZDSn6a6mx8vV2wbmH84f+/Wk6z', '/assets/motions/male/hit.webp'],
    ['UklGRuKBEgBXRUJQVlA4TNaBEgAvr8SPEQ11IaL/wVLQtg2jJPxR72CIiAngFq8oiOQWryiqmAI4VqMlkV3un1dERHjAtv+0', '/assets/motions/male/attack.webp'],
    ['UklGRvADEABXRUJQVlA4TOMDEAAvr8SPEQ11IaL/wULQtm0U82e97acQEROQiDytl83Dq4g8TZUkxtSPKyIiPGDbdsiWbVt3', '/assets/motions/male/attack.webp'],
    ['UklGRiauEgBXRUJQVlA4TBmuEgAvr8SPEQ11IaL/wULQtm2UhD/rbT+EiJgAZPYSRRDI7CWaQWbZpwaZZf8UEREesG07JNu2', '/assets/motions/male/attack.webp'],
    ['UklGRqTREwBXRUJQVlA4TJfREwAvr8SPEQ11IaL/wWLQto2gd8of9d09hoiYAHPfn6Rz5v4rpYoxZt5LpGYM5j2+1zz88f+/', '/assets/motions/male/attack.webp'],
    ['UklGRlogEwBXRUJQVlA4TE0gEwAvr8SPEQ11IaL/wULQtm3kjD/q7ccQERMgd6vLjCuii2jMmC1SWmfeSWm9/3pFRIQH7P8P', '/assets/motions/male/attack.webp'],
    ['UklGRggxEgBXRUJQVlA4TPswEgAvr8SPEQ11IaL/wVLQtg0jZ/xZHwwRMQGy9xnGmEn2rNGYUwS5fz3uX1dERHjAtu3Y/sbb', '/assets/motions/male/attack.webp'],
  ]);
  const native = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  if (!native?.get || !native?.set) return;
  Object.defineProperty(HTMLImageElement.prototype, 'src', {
    configurable: native.configurable,
    enumerable: native.enumerable,
    get() { return native.get.call(this); },
    set(value) {
      if (typeof value === 'string' && value.startsWith(prefix)) {
        const path = swaps.get(value.slice(prefix.length, prefix.length + 96));
        if (path) {
          this.dataset.smdCell = '181';
          value = path;
        }
      } else if (typeof value === 'string' && /^\/assets\/motions\/(male|female)\//.test(value)) {
        this.dataset.smdCell = '181';
      }
      native.set.call(this, value);
    },
  });
})();
