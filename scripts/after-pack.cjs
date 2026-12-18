'use strict';
// Embeds build/icon.ico and Windows EXE metadata via rcedit without requiring winCodeSign symlinks.
const fs = require('node:fs');
const path = require('node:path');

module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const projectDir = context.packager.projectDir;
  const productName = context.packager.appInfo.productName;
  const version = context.packager.appInfo.version;
  const exePath = path.join(context.appOutDir, `${productName}.exe`);
  const iconPath = path.join(projectDir, 'build', 'icon.ico');
  if (!fs.existsSync(exePath) || !fs.existsSync(iconPath)) return;

  const { rcedit } = await import('rcedit');
  await rcedit(exePath, {
    icon: iconPath,
    'file-version': version,
    'product-version': version,
    'version-string': {
      ProductName: productName,
      FileDescription: 'Test - PDF Quiz & Exam Application',
      OriginalFilename: `${productName}.exe`,
      InternalFilename: productName,
      LegalCopyright: context.packager.appInfo.copyright || '',
    },
  });
  console.log(`  • rcedit applied icon & metadata to ${exePath}`);
};
