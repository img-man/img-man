# Embedded asset picker

A media dialog you can put in your own site. People see one folder (and its
subfolders), pick images or upload new ones, and your page receives each image's
id and permanent URL.

## 1. Get a token on your server

Never put an API key in a web page. Ask for a short-lived picker token instead:

```bash
curl -X POST https://your-img-man/api/v1/picker/token \
  -H "Authorization: Bearer $IMGMAN_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"folderId":"<folder id>","origin":"https://shop.example.com","upload":true}'
```

| Field | Meaning |
| --- | --- |
| `folderId` | The top folder people can see. Defaults to the key's folder, if it has one. |
| `origin` | The only website allowed to frame the picker. HTTPS, or localhost. |
| `upload` | Allow uploads. The key needs `write` permission. |
| `expiresInMinutes` | 1 to 480, default 60. |

The token stops working when it expires or the API key is revoked.

## 2. Show the picker

```html
<iframe id="picker" title="Choose images" style="width:100%;height:600px;border:0"></iframe>
<script>
  const IMGMAN = 'https://your-img-man';
  const frame = document.getElementById('picker');
  frame.src = `${IMGMAN}/embed/picker?max=3&token=${encodeURIComponent(token)}`;

  window.addEventListener('message', (event) => {
    if (event.origin !== IMGMAN || event.source !== frame.contentWindow) return;
    if (event.data.type === 'imageman:assets-confirmed') {
      console.log(event.data.payload); // [{ id, url, name, mimeType, width, height }]
    }
  });
</script>
```

Messages: `imageman:ready`, `imageman:upload-complete`, `imageman:assets-confirmed`.

## Limits

- Images only: JPEG, PNG, WebP, GIF and AVIF, up to 25 MB.
- Private images are not listed, because their URL would not open on your site.
- Requests are limited per API key; uploads to at most 30 a minute.
- The token is part of the iframe address, so it can appear in access logs. Keep
  its lifetime short.

The older `/embed?apiKey=...` widget still works but is deprecated: it exposes
the API key to everyone who can see the page.

## With the SDK

```js
import { openAssetPicker } from '@img-man/sdk';

const close = openAssetPicker({
  baseUrl: 'https://your-img-man',
  token,
  container: document.getElementById('picker'),
  max: 3,
  onSelect: (assets) => close(),
});
```
