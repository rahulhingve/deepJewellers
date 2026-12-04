# M/s. Deep Jewellers — Offline-First Jewellery Billing & Udhaar App

Windows 11/10 Desktop (`.exe`) + Android Mobile (`.apk`) billing software tailored for **M/s. Deep Jewellers (दीप ज्वेलर्स), Ramgarh – Sonbhadra (U.P.)**.

## Highlights
- **100% Offline-First:** Powered by local SQLite (`WAL` mode) on Windows & Android — works smoothly with zero internet.
- **Fast Jewellery Billing:** Pre-filled bilingual item presets (`सोने का जेवर`, `चाँदी का जेवर`, etc.), `Per 10 gm / 1 gm / 1 kg / Pcs` rate units, **Reverse Calculator ("Target Final ₹" e.g. exact ₹5,000)**, optional Gross/Stone/Purity/HUID, and 1-click Old Gold/Silver Exchange.
- **Branded Bill PDF & Print:** A5 Portrait (bill book style), A4 Full, and 2-on-A4 (Original + Duplicate); **Color Gold** & **B&W Laser** ink-saver modes; Hindi + English; offline scannable **UPI QR Code**; **WhatsApp** share; frozen JSON snapshots so old bills never change.
- **Owner PIN-Protected Settings Studio:** Edit Shop Address, GSTIN (with live Indian checksum check), Bank Details & IFSC (with Allahabad Bank merger alert), UPI ID, Print Defaults, and **Signature Studio** (upload + interactive crop + white-background clean OR manual pen-sign mode).
- **Cloud 2-Way Sync & AES-256 Encrypted Backup:** Syncs Windows Laptop ↔ Android Phone via Supabase (Row Level Security) + daily/on-demand AES-256-GCM encrypted `.djbackup` snapshots to Cloud & Pen Drive + Restore Wizard.
- **1-Click Remote Auto-Updates:** Signed GitHub Releases updates for Windows + in-app APK update prompt for Android.

## Local Development (Only Node.js Required!)
```bash
npm install
npm test
npm run dev
```

## One-Time Cloud & Release Setup
1. **Supabase Schema:** Open your Supabase Dashboard → **SQL Editor** → paste & run [`supabase/schema.sql`](supabase/schema.sql).
2. **GitHub Actions Secrets/Variables (`rahulhingve/deepJewellers` → Settings → Secrets and variables → Actions):**
   - `VITE_SUPABASE_URL` — Your Supabase Project URL
   - `VITE_SUPABASE_PUBLISHABLE_KEY` — Your Supabase Publishable (`sb_publishable_...`) key *(NEVER add `SUPABASE_SECRET_KEY`!)*
   - `TAURI_SIGNING_PRIVATE_KEY` — Contents of your local `.secrets/tauri-updater.key` (enables signed 1-click Windows auto-updates!)
   - *(Optional for permanent Android signing)*: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`
3. **Publish Windows `.exe` + Android `.apk` Release:**
   ```bash
   git tag v1.0.0
   git push origin main --tags
   ```
   GitHub Actions automatically builds and attaches both the **Windows 11 `.exe` installer** and **Android `.apk`** to your GitHub Release!
