// Renders build/icon.svg to build/icon.png (512×512) with the pre-installed Chromium. electron-builder makes the .ico/.icns from it.
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 512, height: 512 } });
  await p.setContent(`<html><body style="margin:0;background:transparent">${fs.readFileSync('build/icon.svg', 'utf8')}</body></html>`);
  await p.screenshot({ path: 'build/icon.png', omitBackground: true });
  await b.close();
})();
