import fs from 'node:fs';
import path from 'node:path';

/**
 * Post-build helper for dist-cash-pos & Capacitor AndroidManifest.xml permissions.
 * Ensures dist-cash-pos/index.html exists (renaming cash-pos.html) and injects
 * Bluetooth Thermal Printer + Internet permissions when ./android exists.
 */
const root = process.cwd();
const distDir = path.join(root, 'dist-cash-pos');
const cashHtml = path.join(distDir, 'cash-pos.html');
const indexHtml = path.join(distDir, 'index.html');

if (fs.existsSync(cashHtml) && !fs.existsSync(indexHtml)) {
  fs.renameSync(cashHtml, indexHtml);
  console.log('✓ Renamed dist-cash-pos/cash-pos.html -> dist-cash-pos/index.html');
}

const manifestPath = path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');
  const requiredPerms = [
    {
      name: 'android.permission.INTERNET',
      tag: '<uses-permission android:name="android.permission.INTERNET" />',
    },
    {
      name: 'android.permission.BLUETOOTH"',
      tag: '<uses-permission android:name="android.permission.BLUETOOTH" android:maxSdkVersion="30" />',
    },
    {
      name: 'android.permission.BLUETOOTH_ADMIN',
      tag: '<uses-permission android:name="android.permission.BLUETOOTH_ADMIN" android:maxSdkVersion="30" />',
    },
    {
      name: 'android.permission.BLUETOOTH_SCAN',
      tag: '<uses-permission android:name="android.permission.BLUETOOTH_SCAN" android:usesPermissionFlags="neverForLocation" />',
    },
    {
      name: 'android.permission.BLUETOOTH_CONNECT',
      tag: '<uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />',
    },
    {
      name: 'android.permission.ACCESS_FINE_LOCATION',
      tag: '<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" android:maxSdkVersion="30" />',
    },
  ];

  const missing = requiredPerms
    .filter((p) => !manifest.includes(p.name))
    .map((p) => p.tag);
  if (missing.length > 0) {
    manifest = manifest.replace(
      '<application',
      `${missing.join('\n    ')}\n\n    <application`
    );
    fs.writeFileSync(manifestPath, manifest, 'utf8');
    console.log(`✓ Injected ${missing.length} Bluetooth/Internet permission(s) into AndroidManifest.xml`);
  }
}
