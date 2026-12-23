# Dish Portion Peek

See a dish at its real size before ordering it.

- `index.html`: the customer website. A QR code on the menu opens `index.html?d=<dish id>`. No app to install.
- `merchant.html`: the merchant tool. Photo, trace the plate, enter measurements, check it on a real table, get the QR code.

It is a static site. Run it from any web server, for example:

```bash
python3 -m http.server 8000
```

Camera AR needs HTTPS and a phone: Safari on iPhone or Chrome on Android.

## Putting a new dish live

There is no backend yet. The merchant tool saves dishes in that browser only. To make one visible to guests:

1. In the merchant tool, open the dish and download its dish file.
2. Put `<id>.json` in `dishes/`.
3. Add the id to `dishes/index.json` and deploy.

The cart does not send orders or take payment. Guests show it to their server.
