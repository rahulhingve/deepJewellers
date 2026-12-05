import fs from 'node:fs';
import path from 'node:path';

/**
 * Patches the Tauri-generated Android project (`src-tauri/gen/android`) during CI:
 * 1. Fixes Android 10–16 edge-to-edge status bar & navigation bar overlap via WindowInsets padding.
 * 2. Adds `window.AndroidBridge` (@JavascriptInterface) for:
 *    - Native Android PrintManager (`printHtml`)
 *    - Direct PDF sharing via FileProvider (`sharePdfBase64`) to WhatsApp / Share Sheet
 *    - Saving PDFs & JSON backups directly to `/Downloads/DeepJewellers/` via MediaStore
 */

const androidRoot = path.resolve('src-tauri/gen/android/app/src/main');
if (!fs.existsSync(androidRoot)) {
  console.error('Android project not found at:', androidRoot);
  process.exit(1);
}

function findFileRecursive(dir, fileName) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findFileRecursive(full, fileName);
      if (found) return found;
    } else if (entry.name === fileName) {
      return full;
    }
  }
  return null;
}

// 1. Patch MainActivity.kt
const mainActivityPath = findFileRecursive(path.join(androidRoot, 'java'), 'MainActivity.kt');
if (!mainActivityPath) {
  console.error('MainActivity.kt not found!');
  process.exit(1);
}

const existingKotlin = fs.readFileSync(mainActivityPath, 'utf8');
const pkgMatch = existingKotlin.match(/^package\s+([^\s]+)/m);
const pkgName = pkgMatch ? pkgMatch[1] : 'com.deepjewellers.billing';

const patchedKotlin = `package ${pkgName}

import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.print.PrintAttributes
import android.print.PrintManager
import android.provider.MediaStore
import android.util.Base64
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import java.io.File
import java.io.FileOutputStream

class MainActivity : TauriActivity() {
  private var activePrintWebView: WebView? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    try {
      WindowCompat.setDecorFitsSystemWindows(window, false)
      window.decorView.setBackgroundColor(Color.parseColor("#F8F5EE"))
      @Suppress("DEPRECATION")
      window.statusBarColor = Color.parseColor("#F8F5EE")
      @Suppress("DEPRECATION")
      window.navigationBarColor = Color.parseColor("#FFFFFF")
      val controller = WindowCompat.getInsetsController(window, window.decorView)
      controller.isAppearanceLightStatusBars = true
      controller.isAppearanceLightNavigationBars = true

      // Apply safe-area insets to the Activity root container (NOT WebView directly, which ignores setPadding!)
      val rootContent = findViewById<ViewGroup>(android.R.id.content)
      rootContent.setBackgroundColor(Color.parseColor("#F8F5EE"))
      ViewCompat.setOnApplyWindowInsetsListener(rootContent) { view, insets ->
        val safeInsets = insets.getInsets(
          WindowInsetsCompat.Type.systemBars()
            or WindowInsetsCompat.Type.displayCutout()
            or WindowInsetsCompat.Type.ime()
        )
        view.setPadding(safeInsets.left, safeInsets.top, safeInsets.right, safeInsets.bottom)
        WindowInsetsCompat.CONSUMED
      }
      ViewCompat.requestApplyInsets(rootContent)
    } catch (_: Throwable) {
    }
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    try {
      val rootContent = findViewById<ViewGroup>(android.R.id.content)
      ViewCompat.requestApplyInsets(rootContent)
    } catch (_: Throwable) {
    }
    webView.addJavascriptInterface(AndroidBridge(), "AndroidBridge")
  }

  inner class AndroidBridge {
    @JavascriptInterface
    fun printHtml(html: String, jobName: String) {
      runOnUiThread {
        try {
          val printWebView = WebView(this@MainActivity)
          printWebView.settings.javaScriptEnabled = false
          printWebView.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView, url: String) {
              val printManager = getSystemService(Context.PRINT_SERVICE) as PrintManager
              val safeName = if (jobName.isBlank()) "Deep-Jewellers-Bill" else jobName
              val adapter = view.createPrintDocumentAdapter(safeName)
              printManager.print(safeName, adapter, PrintAttributes.Builder().build())
            }
          }
          activePrintWebView = printWebView
          printWebView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
        } catch (_: Throwable) {
        }
      }
    }

    @JavascriptInterface
    fun sharePdfBase64(base64Pdf: String, fileName: String, greetingText: String, phone: String) {
      runOnUiThread {
        try {
          val bytes = Base64.decode(base64Pdf, Base64.DEFAULT)
          val dir = File(cacheDir, "shared_bills")
          if (!dir.exists()) dir.mkdirs()
          val safeName = if (fileName.endsWith(".pdf")) fileName else "$fileName.pdf"
          val pdfFile = File(dir, safeName)
          FileOutputStream(pdfFile).use { it.write(bytes) }

          val authority = "\${applicationContext.packageName}.fileprovider"
          val uri = FileProvider.getUriForFile(this@MainActivity, authority, pdfFile)

          val shareIntent = Intent(Intent.ACTION_SEND).apply {
            type = "application/pdf"
            putExtra(Intent.EXTRA_STREAM, uri)
            if (greetingText.isNotBlank()) {
              putExtra(Intent.EXTRA_TEXT, greetingText)
            }
            if (phone.isNotBlank()) {
              putExtra("jid", "\${phone}@s.whatsapp.net")
            }
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
          }

          val chooser = Intent.createChooser(shareIntent, "Share Bill PDF")
          startActivity(chooser)
        } catch (_: Throwable) {
        }
      }
    }

    @JavascriptInterface
    fun saveFileToDownloads(base64Data: String, fileName: String, mimeType: String): String {
      val bytes = Base64.decode(base64Data, Base64.DEFAULT)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        val values = ContentValues().apply {
          put(MediaStore.MediaColumns.DISPLAY_NAME, fileName)
          put(MediaStore.MediaColumns.MIME_TYPE, mimeType)
          put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/DeepJewellers")
        }
        val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
        if (uri != null) {
          contentResolver.openOutputStream(uri)?.use { it.write(bytes) }
          return "Downloads/DeepJewellers/$fileName"
        }
      }
      val fallbackDir = File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "DeepJewellers")
      if (!fallbackDir.exists()) fallbackDir.mkdirs()
      val outFile = File(fallbackDir, fileName)
      FileOutputStream(outFile).use { it.write(bytes) }
      return outFile.absolutePath
    }
  }
}
`;

fs.writeFileSync(mainActivityPath, patchedKotlin, 'utf8');
console.log('Patched MainActivity.kt:', mainActivityPath);

// 2. Ensure file_paths.xml exposes cache_dir/shared_bills for FileProvider
const xmlDir = path.join(androidRoot, 'res/xml');
fs.mkdirSync(xmlDir, { recursive: true });
const filePathsXml = path.join(xmlDir, 'file_paths.xml');
const pathsContent = `<?xml version="1.0" encoding="utf-8"?>
<paths xmlns:android="http://schemas.android.com/apk/res/android">
    <cache-path name="shared_bills" path="shared_bills/" />
    <cache-path name="all_cache" path="." />
    <files-path name="all_files" path="." />
    <external-files-path name="external_files" path="." />
</paths>
`;
fs.writeFileSync(filePathsXml, pathsContent, 'utf8');
console.log('Wrote file_paths.xml:', filePathsXml);

// 3. Ensure AndroidManifest.xml declares FileProvider with @xml/file_paths
const manifestPath = path.join(androidRoot, 'AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');
  if (!manifest.includes('android:windowSoftInputMode')) {
    manifest = manifest.replace(
      /<activity\b/,
      '<activity\n            android:windowSoftInputMode="adjustResize"'
    );
    fs.writeFileSync(manifestPath, manifest, 'utf8');
    console.log('Added windowSoftInputMode=adjustResize to AndroidManifest.xml');
  }
  if (!manifest.includes('androidx.core.content.FileProvider')) {
    const providerXml = `
        <provider
            android:name="androidx.core.content.FileProvider"
            android:authorities="\${applicationId}.fileprovider"
            android:exported="false"
            android:grantUriPermissions="true">
            <meta-data
                android:name="android.support.FILE_PROVIDER_PATHS"
                android:resource="@xml/file_paths" />
        </provider>
    </application>`;
    manifest = manifest.replace('</application>', providerXml);
    fs.writeFileSync(manifestPath, manifest, 'utf8');
    console.log('Added FileProvider to AndroidManifest.xml');
  } else {
    // Ensure Tauri's existing FileProvider points to @xml/file_paths or also update its referenced xml!
    const resMatch = manifest.match(/android:resource="@xml\/([^"]+)"/);
    if (resMatch && resMatch[1] !== 'file_paths') {
      const existingXmlPath = path.join(xmlDir, `${resMatch[1]}.xml`);
      fs.writeFileSync(existingXmlPath, pathsContent, 'utf8');
      console.log('Updated existing FileProvider XML:', existingXmlPath);
    }
  }
}

// 4. Patch themes.xml so status bar is clean warm ivory with dark icons
const valuesDir = path.join(androidRoot, 'res/values');
const themesPath = path.join(valuesDir, 'themes.xml');
if (fs.existsSync(themesPath)) {
  let themes = fs.readFileSync(themesPath, 'utf8');
  if (!themes.includes('windowLightStatusBar')) {
    themes = themes.replace(
      '</style>',
      `        <item name="android:statusBarColor">#F8F5EE</item>\n        <item name="android:windowLightStatusBar">true</item>\n    </style>`
    );
    fs.writeFileSync(themesPath, themes, 'utf8');
    console.log('Updated themes.xml with light status bar');
  }
}
