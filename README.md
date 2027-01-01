# Couch Browser

A TizenBrew module that opens any website on a Samsung TV and lets the remote work like a mouse.

## Install on the TV

1. Create a **public** GitHub repository named `couch-browser` and upload `package.json` and `couch.js` to its top level
   (github.com > New repository > "uploading an existing file").
2. On the TV open TizenBrew, go to the module manager and choose **Add GitHub module**.
3. Type `YOUR-GITHUB-NAME/couch-browser`, then press Done.
4. Open **Couch Browser** from the TizenBrew home screen.

## Remote

| Button | Browsing | Video full screen |
| --- | --- | --- |
| Arrows | Move the cursor, scroll at screen edges | Left/Right skip 10s, Up/Down show the cursor |
| OK | Click | Play / pause |
| Hold OK | Menu | Menu |
| Back | Previous page | Leave full screen |
| Channel up/down | Scroll | |
| Play/pause | Play / pause | Play / pause |

## Change the home tiles or the ad list

Edit `SITES` and `AD_HOSTS` at the top of `couch.js` and upload it again. The TV gets files through the jsDelivr
cache, which can hold an old copy for hours. To update straight away, open
`https://purge.jsdelivr.net/gh/YOUR-GITHUB-NAME/couch-browser/couch.js` in a browser, then fully restart TizenBrew.

## Test on a PC

`npm test` (needs Node 22+ and Chrome).
