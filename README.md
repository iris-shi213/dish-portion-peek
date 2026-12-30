# Dish Portion Peek

See a dish at its real size before ordering it.

- `index.html`: the customer website. A QR code on the menu opens `index.html?d=<dish id>`. No app to install.
- `merchant.html`: the merchant tool. Photo, trace the plate, enter measurements, check it on a real table, get the QR code.

It is a static site. Run it from any web server, for example:

```bash
python3 -m http.server 8000
```

Camera AR needs HTTPS and a phone: Safari on iPhone or Chrome on Android.

## How the 3D dish is made

`js/relief.js` runs a depth model (`models/depth.onnx`) on the merchant's photo, in their browser, to find how high each part of the food is. The merchant's measurements set the real size. The result is saved as a small picture next to the photo, so guests never download the model. If a device can't run it, the food shows as a smooth mound of the right size.

One photo from above cannot show the sides. For a tall, round item such as a burger or a cake, the merchant can add one side photo: the tool reads its outline and height, and the 3D dish shows its layers. The same side repeats on the back. It does not suit items whose sides differ, such as a cut sandwich or a slice of cake.

## Turning on the backend

Until `js/config.js` is filled in, the site runs on the sample dishes in `dishes/`, and the merchant tool saves to one device only.

1. Create a project at supabase.com.
2. **SQL Editor**: paste `supabase/setup.sql` and run it. Run it again whenever the file changes; your data stays.
3. **Authentication > Sign In / Providers**: turn off new sign-ups. Otherwise anyone can create an account and publish.
4. **Authentication > Users > Add user**: create one account per restaurant, with auto-confirm on. Send the merchant their password.
5. **Project Settings > API Keys**: copy the project URL and the publishable key into `js/config.js`, then deploy. The publishable key is safe to commit. The secret key is not: never put it here.

A merchant signs in at `merchant.html`, names the restaurant, and publishes. The dish is live at once.

- `index.html?d=<dish id>`: one dish, the link in its QR code
- `index.html?r=<restaurant id>`: a restaurant's menu

QR codes contain the site's address. Print them only from the final address, because moving the site breaks every printed code.

There is no password reset by email yet; reset passwords in the Supabase dashboard.

## The cart

The cart does not send orders or take payment. Guests show it to their server.
