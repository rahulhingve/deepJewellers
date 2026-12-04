import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  CloudDownload,
  CloudUpload,
  Download,
  FileSpreadsheet,
  HardDriveDownload,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Shield,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import type { AppLang, ItemPreset, MetalType, PaperSize, PrintTheme, RateUnit } from '@/types/models';
import { formatRupees } from '@/lib/calc';
import { decryptBackupPayload, encryptBackupPayload, hashOwnerPin } from '@/lib/crypto';
import { buildGstBillsCsv, buildHsnSummaryCsv } from '@/lib/csvExport';
import { HSN_OPTIONS, INDIAN_STATES } from '@/lib/defaults';
import { validateGstin, validateIfsc } from '@/lib/gstin';
import {
  APP_VERSION,
  checkForUpdates,
  installDesktopUpdate,
  openExternalLink,
  saveTextFile,
  type UpdateCheckResult,
} from '@/lib/platform';
import {
  getActiveCloudUser,
  isCloudConfigured,
  listCloudBackups,
  restoreFromCloudBackup,
  signInCloud,
  signOutCloud,
  signUpCloud,
  uploadEncryptedCloudBackup,
} from '@/lib/sync/supabaseSync';
import type { PersistedDatabase } from '@/lib/db/storage';
import { uuidv7 } from '@/lib/uuid';
import { OwnerPinModal } from '@/components/OwnerPinModal';
import { SignatureCropper } from '@/components/SignatureCropper';
import { useAppStore } from '@/store/useAppStore';

type SubTab = 'reports' | 'settings' | 'cloud';

export const ReportsSettingsPage: React.FC = () => {
  const shopProfile = useAppStore((s) => s.shopProfile);
  const bills = useAppStore((s) => s.bills);
  const presets = useAppStore((s) => s.presets);
  const outbox = useAppStore((s) => s.outbox);
  const backupLogs = useAppStore((s) => s.backupLogs);
  const syncMeta = useAppStore((s) => s.syncMeta);
  const syncStatus = useAppStore((s) => s.syncStatus);
  const settingsUnlockedUntil = useAppStore((s) => s.settingsUnlockedUntil);

  const updateShopProfile = useAppStore((s) => s.updateShopProfile);
  const savePreset = useAppStore((s) => s.savePreset);
  const deletePreset = useAppStore((s) => s.deletePreset);
  const lockSettings = useAppStore((s) => s.lockSettings);
  const syncNow = useAppStore((s) => s.syncNow);
  const setCloudAccount = useAppStore((s) => s.setCloudAccount);
  const recordBackupLog = useAppStore((s) => s.recordBackupLog);
  const getExportDatabase = useAppStore((s) => s.getExportDatabase);
  const restoreFullDatabase = useAppStore((s) => s.restoreFullDatabase);
  const notify = useAppStore((s) => s.notify);

  const [subTab, setSubTab] = useState<SubTab>('settings');
  const [pinModalOpen, setPinModalOpen] = useState(false);

  const hasPin = Boolean(shopProfile.ownerPinHash);
  const isUnlocked = !hasPin || Date.now() < settingsUnlockedUntil;

  // Report date range (default: current month)
  const today = new Date().toISOString().slice(0, 10);
  const firstOfMonth = `${today.slice(0, 7)}-01`;
  const [fromDate, setFromDate] = useState(firstOfMonth);
  const [toDate, setToDate] = useState(today);

  // Editable shop profile draft
  const [draft, setDraft] = useState(shopProfile);
  const [termsText, setTermsText] = useState(shopProfile.terms.join('\n'));
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');

  // New preset fields
  const [presetName, setPresetName] = useState('');
  const [presetHsn, setPresetHsn] = useState('7113');
  const [presetMetal, setPresetMetal] = useState<MetalType>('gold');
  const [presetUnit, setPresetUnit] = useState<RateUnit>('10gm');

  // Cloud auth & backup state
  const [cloudEmail, setCloudEmail] = useState(syncMeta.cloudEmail || '');
  const [cloudPassword, setCloudPassword] = useState('');
  const [cloudBusy, setCloudBusy] = useState(false);
  const [recoveryPassword, setRecoveryPassword] = useState('');
  const [restorePassword, setRestorePassword] = useState('');
  const [cloudSnapshots, setCloudSnapshots] = useState<{ name: string; updatedAt: string; size: number }[]>([]);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  // Auto-updater state
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<number | null>(null);

  useEffect(() => {
    setDraft(shopProfile);
    setTermsText(shopProfile.terms.join('\n'));
  }, [shopProfile]);

  useEffect(() => {
    getActiveCloudUser().then((u) => {
      if (u && !syncMeta.cloudEmail) {
        void setCloudAccount(u.email, u.userId);
      }
      if (u) {
        listCloudBackups().then(setCloudSnapshots).catch(() => {});
      }
    });
  }, [syncMeta.cloudEmail, setCloudAccount]);

  // Filtered report bills
  const reportBills = useMemo(
    () => bills.filter((b) => b.billDate >= fromDate && b.billDate <= toDate),
    [bills, fromDate, toDate]
  );

  const reportStats = useMemo(() => {
    const active = reportBills.filter((b) => b.status === 'final' && b.billType !== 'estimate');
    return {
      count: active.length,
      taxable: active.reduce((s, b) => s + b.taxablePaise, 0),
      cgst: active.reduce((s, b) => s + b.cgstPaise, 0),
      sgst: active.reduce((s, b) => s + b.sgstPaise, 0),
      igst: active.reduce((s, b) => s + b.igstPaise, 0),
      oldGold: active.reduce((s, b) => s + b.oldGoldTotalPaise, 0),
      netSales: active.reduce((s, b) => s + b.netPayablePaise, 0),
      collected: active.reduce((s, b) => s + b.paidPaise, 0),
      udhaar: active.reduce((s, b) => s + b.balancePaise, 0),
    };
  }, [reportBills]);

  const gstinCheck = useMemo(() => validateGstin(draft.gstin), [draft.gstin]);
  const ifscCheck = useMemo(() => validateIfsc(draft.bankIfsc), [draft.bankIfsc]);

  const handleSaveShopSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (draft.gstin.trim() && !gstinCheck.valid) {
      notify(`GSTIN check: ${gstinCheck.message}`, 'error');
      return;
    }
    if (draft.bankIfsc.trim() && !ifscCheck.valid) {
      notify(`IFSC check: ${ifscCheck.message}`, 'error');
      return;
    }
    const cleanTerms = termsText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    await updateShopProfile({
      ...draft,
      gstin: gstinCheck.formatted,
      bankIfsc: ifscCheck.formatted,
      terms: cleanTerms.length ? cleanTerms : shopProfile.terms,
    });
    notify('Shop Profile, Bank, GSTIN & Print Defaults save ho gaye ✓', 'success');
  };

  const handleSetOwnerPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPin.length < 4) {
      notify('Owner PIN kam se kam 4 digits/characters ka rakhein.', 'error');
      return;
    }
    if (newPin !== confirmPin) {
      notify('Dono PIN match nahi ho rahe!', 'error');
      return;
    }
    const { hash, salt } = await hashOwnerPin(newPin);
    await updateShopProfile({ ownerPinHash: hash, ownerPinSalt: salt });
    setNewPin('');
    setConfirmPin('');
    notify('Owner PIN / Password set ho gaya ✓', 'success');
  };

  const handleAddPreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!presetName.trim()) return;
    const item: Omit<ItemPreset, 'updatedAt'> = {
      id: uuidv7(),
      name: presetName.trim(),
      hsn: presetHsn,
      metal: presetMetal,
      defaultPurity: '',
      defaultUnit: presetUnit,
      active: true,
    };
    await savePreset(item);
    setPresetName('');
    notify('Naya item preset add ho gaya!', 'success');
  };

  // Cloud handlers
  const handleCloudSignIn = async (mode: 'signin' | 'signup') => {
    if (!cloudEmail.trim() || cloudPassword.length < 6) {
      notify('Valid Email aur kam se kam 6-char Password dalein.', 'error');
      return;
    }
    setCloudBusy(true);
    try {
      if (mode === 'signin') {
        const u = await signInCloud(cloudEmail, cloudPassword);
        await setCloudAccount(u.email, u.userId);
        notify(`Cloud connected (${u.email})! Sync shuru ho raha hai...`, 'success');
        await syncNow(true);
        listCloudBackups().then(setCloudSnapshots).catch(() => {});
      } else {
        const res = await signUpCloud(cloudEmail, cloudPassword);
        if (res.needsConfirm) {
          notify('Account ban gaya! Email par confirmation link check karein, phir Sign In karein.', 'info');
        } else {
          await setCloudAccount(res.email, res.userId);
          notify(`Cloud account ready (${res.email}) ✓`, 'success');
        }
      }
      setCloudPassword('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Auth failed', 'error');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleCloudSignOut = async () => {
    await signOutCloud();
    await setCloudAccount(null, null);
    setCloudSnapshots([]);
    notify('Cloud account signed out (local data safe hai).', 'info');
  };

  const handleLocalEncryptedBackup = async () => {
    if (recoveryPassword.length < 4) {
      notify('Backup encrypt karne ke liye Recovery Password (min 4 chars) dalein.', 'error');
      return;
    }
    try {
      const dump = JSON.stringify(getExportDatabase());
      const { envelopeText, checksum } = await encryptBackupPayload(dump, recoveryPassword);
      const fileName = `Deep-Jewellers-Backup-${today}.djbackup`;
      const saved = await saveTextFile(fileName, envelopeText, 'application/json');
      if (saved) {
        await recordBackupLog({
          target: 'local',
          fileName,
          sizeBytes: envelopeText.length,
          checksum,
        });
        notify(`Encrypted backup "${fileName}" save ho gaya! Pen drive me copy rakh sakte hain.`, 'success');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Backup failed', 'error');
    }
  };

  const handleCloudEncryptedBackup = async () => {
    if (recoveryPassword.length < 4) {
      notify('Cloud backup ke liye Recovery Password (min 4 chars) dalein.', 'error');
      return;
    }
    setCloudBusy(true);
    try {
      const info = await uploadEncryptedCloudBackup(getExportDatabase(), recoveryPassword);
      await recordBackupLog({
        target: 'cloud',
        fileName: info.fileName,
        sizeBytes: info.sizeBytes,
        checksum: info.checksum,
      });
      listCloudBackups().then(setCloudSnapshots).catch(() => {});
      notify(`Encrypted Cloud Snapshot "${info.fileName}" upload ho gaya ✓`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Cloud backup failed', 'error');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleLocalFileRestore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (restorePassword.length < 4) {
      notify('Pehle Restore Recovery Password box me password dalein!', 'error');
      return;
    }
    try {
      const text = await file.text();
      const plain = await decryptBackupPayload(text, restorePassword);
      const parsed = JSON.parse(plain) as PersistedDatabase;
      await restoreFullDatabase(parsed);
      notify(`Backup restored ✓ (${parsed.bills?.length || 0} bills wapas aa gaye!)`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Restore failed', 'error');
    }
  };

  const handleCloudRestore = async (fileName: string) => {
    if (restorePassword.length < 4) {
      notify('Restore karne ke liye upar Backup Recovery Password dalein!', 'error');
      return;
    }
    setCloudBusy(true);
    try {
      const parsed = await restoreFromCloudBackup(fileName, restorePassword);
      await restoreFullDatabase(parsed);
      notify(`Cloud backup "${fileName}" restore ho gaya ✓ (${parsed.bills?.length || 0} bills)`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Cloud restore failed', 'error');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const res = await checkForUpdates();
      setUpdateInfo(res);
      if (!res.available) {
        notify(`App up-to-date hai (v${res.currentVersion}) ✓`, 'success');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update check failed (check internet)', 'error');
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleInstallUpdate = async () => {
    if (!updateInfo) return;
    if (updateInfo.canAutoInstall) {
      try {
        setUpdateProgress(1);
        await installDesktopUpdate((pct) => setUpdateProgress(pct));
      } catch (err) {
        setUpdateProgress(null);
        notify(err instanceof Error ? err.message : 'Auto-update failed', 'error');
      }
    } else if (updateInfo.downloadUrl) {
      await openExternalLink(updateInfo.downloadUrl);
    }
  };

  return (
    <div className="space-y-4">
      {/* Sub-Navigation Tabs */}
      <div className="bg-white border border-[#E7DEC8] rounded-2xl p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'reports' as SubTab, label: 'CA GST Reports & Export' },
            { id: 'settings' as SubTab, label: 'Shop Settings, Bank & Signature' },
            { id: 'cloud' as SubTab, label: 'Cloud Sync, Backup & Updates' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
                subTab === tab.id
                  ? 'bg-[#9E7320] text-white shadow-sm'
                  : 'text-neutral-600 hover:bg-[#FAF8F4]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {hasPin && isUnlocked && (
          <button
            type="button"
            onClick={lockSettings}
            className="px-3 py-1.5 rounded-xl border border-[#DFD4B8] text-xs font-semibold text-neutral-700 hover:bg-[#FAF8F4] flex items-center gap-1.5"
          >
            <Lock className="w-3.5 h-3.5 text-[#9E7320]" />
            Lock Settings
          </button>
        )}
      </div>

      {/* ================= TAB 1: REPORTS & CA EXPORT ================= */}
      {subTab === 'reports' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#E7DEC8] rounded-2xl p-4 flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-xs text-neutral-500 mb-1">From Date</label>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-[#DFD4B8] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-neutral-500 mb-1">To Date</label>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-[#DFD4B8] text-sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  const csv = buildGstBillsCsv(reportBills);
                  await saveTextFile(`Deep-Jewellers-GST-Report-${fromDate}-to-${toDate}.csv`, csv, 'text/csv;charset=utf-8');
                  notify('CA-ready GST Excel/CSV report download ho gayi ✓', 'success');
                }}
                className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <FileSpreadsheet className="w-4 h-4" />
                Download GST Excel/CSV
              </button>
              <button
                type="button"
                onClick={async () => {
                  const csv = buildHsnSummaryCsv(reportBills);
                  await saveTextFile(`Deep-Jewellers-HSN-Summary-${fromDate}-to-${toDate}.csv`, csv, 'text/csv;charset=utf-8');
                  notify('HSN Summary CSV download ho gayi ✓', 'success');
                }}
                className="px-4 py-2 rounded-xl border border-[#DFD4B8] bg-[#FBF5E6] hover:bg-[#F3E5C2] text-[#6E4F12] text-xs font-semibold flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                HSN Summary CSV
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { label: 'Taxable Value', val: formatRupees(reportStats.taxable) },
              { label: 'Total GST (CGST+SGST+IGST)', val: formatRupees(reportStats.cgst + reportStats.sgst + reportStats.igst) },
              { label: 'Old Gold Exchanged', val: formatRupees(reportStats.oldGold) },
              { label: 'Net Sales (Active)', val: formatRupees(reportStats.netSales) },
            ].map((card) => (
              <div key={card.label} className="bg-white border border-[#E7DEC8] rounded-2xl p-4">
                <div className="text-xs text-neutral-500">{card.label}</div>
                <div className="text-lg font-bold tabular-nums text-[#1E1B18] mt-1">{card.val}</div>
              </div>
            ))}
          </div>

          <div className="bg-white border border-[#E7DEC8] rounded-2xl p-4 text-xs grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <span className="text-neutral-500">Tax Invoices:</span>{' '}
              <strong className="text-sm">{reportStats.count}</strong>
            </div>
            <div>
              <span className="text-neutral-500">CGST:</span>{' '}
              <strong className="tabular-nums">{formatRupees(reportStats.cgst)}</strong>
            </div>
            <div>
              <span className="text-neutral-500">SGST:</span>{' '}
              <strong className="tabular-nums">{formatRupees(reportStats.sgst)}</strong>
            </div>
            <div>
              <span className="text-neutral-500">Pending Udhaar:</span>{' '}
              <strong className="text-red-600 tabular-nums">{formatRupees(reportStats.udhaar)}</strong>
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 2: OWNER SETTINGS STUDIO ================= */}
      {subTab === 'settings' && (
        <>
          {!isUnlocked ? (
            <div className="bg-white border border-[#E7DEC8] rounded-2xl p-8 text-center space-y-3">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-[#FBF5E6] text-[#9E7320] flex items-center justify-center">
                <Lock className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-base text-[#1E1B18]">Owner Settings Locked</h3>
              <p className="text-xs text-neutral-600 max-w-md mx-auto">
                GSTIN, Bank Details, Address, Signature aur Print Settings edit karne ke liye Owner PIN / Password se unlock karein.
              </p>
              <button
                type="button"
                onClick={() => setPinModalOpen(true)}
                className="px-5 py-2.5 rounded-xl bg-[#9E7320] hover:bg-[#825D15] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Unlock className="w-4 h-4" />
                Unlock with Owner PIN
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <form onSubmit={handleSaveShopSettings} className="space-y-4">
                {/* Shop Profile & Full Address */}
                <div className="bg-white border border-[#E7DEC8] rounded-2xl p-4 sm:p-5 space-y-3.5">
                  <h3 className="font-bold text-sm text-[#1E1B18]">1. Shop Details, Full Address &amp; GSTIN</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                    <label className="space-y-1">
                      <span className="text-neutral-600 font-medium">Shop Name</span>
                      <input
                        value={draft.shopName}
                        onChange={(e) => setDraft({ ...draft, shopName: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-[#DFD4B8] text-sm font-semibold"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-neutral-600 font-medium">Subtitle Badge</span>
                      <input
                        value={draft.subtitle}
                        onChange={(e) => setDraft({ ...draft, subtitle: e.target.value })}
                        placeholder="Ornaments"
                        className="w-full px-3 py-2 rounded-xl border border-[#DFD4B8] text-sm"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-neutral-600 font-medium">Shop Mobile No.</span>
                      <input
                        value={draft.phone}
                        onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                        placeholder="94516XXXXX"
                        className="w-full px-3 py-2 rounded-xl border border-[#DFD4B8] text-sm tabular-nums"
                      />
                    </label>

                    <label className="space-y-1 sm:col-span-2">
                      <span className="text-neutral-600 font-medium">Address Line 1 (Shop / Bazaar / Town)</span>
                      <input
                        value={draft.addressLine1}
                        onChange={(e) => setDraft({ ...draft, addressLine1: e.target.value })}
                        placeholder="Ramgarh – Sonbhadra (U.P.)"
                        className="w-full px-3 py-2 rounded-xl border border-[#DFD4B8] text-sm"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-neutral-600 font-medium">Pin Code (Optional)</span>
                      <input
                        value={draft.pincode}
                        onChange={(e) => setDraft({ ...draft, pincode: e.target.value })}
                        placeholder="231213"
                        className="w-full px-3 py-2 rounded-xl border border-[#DFD4B8] text-sm tabular-nums"
                      />
                    </label>

                    <label className="space-y-1">
                      <span className="text-neutral-600 font-medium">Address Line 2 (Landmark / Gali — Optional)</span>
                      <input
                        value={draft.addressLine2}
                        onChange={(e) => setDraft({ ...draft, addressLine2: e.target.value })}
                        placeholder="Main Market"
                        className="w-full px-3 py-2 rounded-xl border border-[#DFD4B8] text-sm"
                      />
                    </label>

                    <label className="space-y-1">
                      <span className="text-neutral-600 font-medium">State &amp; GST Code</span>
                      <select
                        value={draft.stateCode}
                        onChange={(e) => {
                          const st = INDIAN_STATES.find((x) => x.code === e.target.value);
                          setDraft({
                            ...draft,
                            stateCode: e.target.value,
                            stateName: st?.name || draft.stateName,
                          });
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-[#DFD4B8] bg-white text-sm"
                      >
                        {INDIAN_STATES.map((st) => (
                          <option key={st.code} value={st.code}>
                            {st.code} — {st.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="space-y-1">
                      <span className="text-neutral-600 font-medium">BIS / HUID License (Optional)</span>
                      <input
                        value={draft.bisLicense}
                        onChange={(e) => setDraft({ ...draft, bisLicense: e.target.value })}
                        placeholder="Optional"
                        className="w-full px-3 py-2 rounded-xl border border-[#DFD4B8] text-sm"
                      />
                    </label>

                    <div className="sm:col-span-2 lg:col-span-3">
                      <label className="block text-neutral-600 font-medium mb-1">
                        GSTIN (Auto Checksum Validator — 0 vs O turant pakdega)
                      </label>
                      <input
                        value={draft.gstin}
                        maxLength={15}
                        onChange={(e) => setDraft({ ...draft, gstin: e.target.value.toUpperCase() })}
                        placeholder="e.g. 09ALRPK6722H1Z_"
                        className="w-full sm:w-80 px-3 py-2 rounded-xl border border-[#DFD4B8] text-sm font-mono uppercase"
                      />
                      {draft.gstin && (
                        <p className={`text-xs mt-1 font-medium ${gstinCheck.valid ? 'text-emerald-700' : 'text-red-600'}`}>
                          {gstinCheck.message}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Bank Details & UPI QR */}
                <div className="bg-white border border-[#E7DEC8] rounded-2xl p-4 sm:p-5 space-y-3.5">
                  <h3 className="font-bold text-sm text-[#1E1B18]">2. Bank Details &amp; UPI QR Code</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    <label className="space-y-1">
                      <span className="text-neutral-600 font-medium">Bank Name</span>
                      <input
                        value={draft.bankName}
                        onChange={(e) => setDraft({ ...draft, bankName: e.target.value })}
                        placeholder="e.g. Indian Bank / SBI"
                        className="w-full px-3 py-2 rounded-xl border border-[#DFD4B8] text-sm"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-neutral-600 font-medium">Account Number</span>
                      <input
                        value={draft.bankAccountNo}
                        onChange={(e) => setDraft({ ...draft, bankAccountNo: e.target.value })}
                        placeholder="Account No."
                        className="w-full px-3 py-2 rounded-xl border border-[#DFD4B8] text-sm tabular-nums"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-neutral-600 font-medium">11-Digit IFSC Code</span>
                      <input
                        value={draft.bankIfsc}
                        maxLength={11}
                        onChange={(e) => setDraft({ ...draft, bankIfsc: e.target.value.toUpperCase() })}
                        placeholder="e.g. IDIB000R123"
                        className="w-full px-3 py-2 rounded-xl border border-[#DFD4B8] text-sm font-mono uppercase"
                      />
                      {draft.bankIfsc && (
                        <span className={`block text-[11px] font-medium ${ifscCheck.valid ? 'text-emerald-700' : 'text-red-600'}`}>
                          {ifscCheck.message}
                        </span>
                      )}
                    </label>
                    <label className="space-y-1">
                      <span className="text-neutral-600 font-medium">Shop UPI ID (QR Code ke liye)</span>
                      <input
                        value={draft.upiId}
                        onChange={(e) => setDraft({ ...draft, upiId: e.target.value })}
                        placeholder="e.g. deepjewellers@okaxis"
                        className="w-full px-3 py-2 rounded-xl border border-[#DFD4B8] text-sm"
                      />
                    </label>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-medium text-neutral-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.showUpiQr}
                      onChange={(e) => setDraft({ ...draft, showUpiQr: e.target.checked })}
                      className="accent-[#9E7320]"
                    />
                    Bill PDF par auto-generated UPI QR Code print karein (jab UPI ID set ho)
                  </label>
                </div>

                {/* Signature Studio */}
                <div className="bg-white border border-[#E7DEC8] rounded-2xl p-4 sm:p-5 space-y-3">
                  <h3 className="font-bold text-sm text-[#1E1B18]">3. Signature Studio (Digital Crop ya Manual Sign)</h3>
                  <SignatureCropper
                    mode={draft.signatureMode}
                    signatureDataUrl={draft.signatureDataUrl}
                    onChange={({ signatureMode, signatureDataUrl }) =>
                      setDraft({ ...draft, signatureMode, signatureDataUrl })
                    }
                  />
                </div>

                {/* Print Defaults & Bill Series */}
                <div className="bg-white border border-[#E7DEC8] rounded-2xl p-4 sm:p-5 space-y-3.5">
                  <h3 className="font-bold text-sm text-[#1E1B18]">4. Default Printer, Paper Size &amp; Bill Number Format</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <label className="space-y-1">
                      <span className="text-neutral-600 font-medium">Default Paper Size</span>
                      <select
                        value={draft.defaultPaperSize}
                        onChange={(e) => setDraft({ ...draft, defaultPaperSize: e.target.value as PaperSize })}
                        className="w-full px-3 py-2 rounded-xl border border-[#DFD4B8] bg-white text-sm"
                      >
                        <option value="a4">A4 Full Page (Default)</option>
                        <option value="a5">A5 Portrait (Bill Book Size)</option>
                        <option value="a4_2up">A4 Half (2 Copies: Original + Duplicate)</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-neutral-600 font-medium">Default Printer Theme</span>
                      <select
                        value={draft.defaultPrintTheme}
                        onChange={(e) => setDraft({ ...draft, defaultPrintTheme: e.target.value as PrintTheme })}
                        className="w-full px-3 py-2 rounded-xl border border-[#DFD4B8] bg-white text-sm"
                      >
                        <option value="gold">Color Gold (Color Inkjet Printer)</option>
                        <option value="bw">Black &amp; White Laser (Ink-Saver)</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-neutral-600 font-medium">Default Bill Language</span>
                      <select
                        value={draft.defaultInvoiceLang}
                        onChange={(e) => setDraft({ ...draft, defaultInvoiceLang: e.target.value as AppLang })}
                        className="w-full px-3 py-2 rounded-xl border border-[#DFD4B8] bg-white text-sm"
                      >
                        <option value="bilingual">हिन्दी + English (Both)</option>
                        <option value="en">English Only</option>
                        <option value="hi">हिन्दी (Pure Hindi)</option>
                      </select>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <label className="space-y-1">
                      <span className="text-neutral-600 font-medium">Windows Invoice Prefix</span>
                      <input
                        value={draft.invoicePrefixWin}
                        onChange={(e) => setDraft({ ...draft, invoicePrefixWin: e.target.value.toUpperCase() })}
                        className="w-full px-3 py-2 rounded-xl border border-[#DFD4B8] text-sm font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-neutral-600 font-medium">Android Invoice Prefix</span>
                      <input
                        value={draft.invoicePrefixMobile}
                        onChange={(e) => setDraft({ ...draft, invoicePrefixMobile: e.target.value.toUpperCase() })}
                        className="w-full px-3 py-2 rounded-xl border border-[#DFD4B8] text-sm font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-neutral-600 font-medium">Estimate Prefix</span>
                      <input
                        value={draft.estimatePrefix}
                        onChange={(e) => setDraft({ ...draft, estimatePrefix: e.target.value.toUpperCase() })}
                        className="w-full px-3 py-2 rounded-xl border border-[#DFD4B8] text-sm font-mono"
                      />
                    </label>
                  </div>

                  <div>
                    <label className="block text-xs text-neutral-600 font-medium mb-1">
                      Bill Terms &amp; Conditions (Har line alag point banegi)
                    </label>
                    <textarea
                      rows={3}
                      value={termsText}
                      onChange={(e) => setTermsText(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-[#DFD4B8] text-xs"
                    />
                  </div>

                  <div className="flex flex-wrap gap-5 text-xs">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.showWatermark}
                        onChange={(e) => setDraft({ ...draft, showWatermark: e.target.checked })}
                        className="accent-[#9E7320]"
                      />
                      Subtle DJ Logo Watermark on PDF
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.showCopyTag}
                        onChange={(e) => setDraft({ ...draft, showCopyTag: e.target.checked })}
                        className="accent-[#9E7320]"
                      />
                      Show &quot;Original for Recipient&quot; Tag
                    </label>
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="px-6 py-3 rounded-xl bg-[#9E7320] hover:bg-[#825D15] text-white font-bold text-sm shadow-md flex items-center gap-2"
                  >
                    <Check className="w-4 h-4" />
                    Save All Shop Settings
                  </button>
                </div>
              </form>

              {/* Owner PIN Setup */}
              <form
                onSubmit={handleSetOwnerPin}
                className="bg-white border border-[#E7DEC8] rounded-2xl p-4 sm:p-5 space-y-3"
              >
                <div className="flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-[#9E7320]" />
                  <h3 className="font-bold text-sm text-[#1E1B18]">
                    5. Owner Password / PIN ({hasPin ? 'Active ✓ — Change karein' : 'Abhi Set Nahi Hai'})
                  </h3>
                </div>
                <p className="text-xs text-neutral-600">
                  Owner PIN set karne ke baad Settings edit karne ya Finalized Bill cancel karne par PIN maangega (normal billing bina password ke fast chalegi).
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                  <input
                    type="password"
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value)}
                    placeholder="New Owner PIN / Password"
                    className="px-3 py-2 rounded-xl border border-[#DFD4B8] text-sm"
                  />
                  <input
                    type="password"
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value)}
                    placeholder="Confirm PIN / Password"
                    className="px-3 py-2 rounded-xl border border-[#DFD4B8] text-sm"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-neutral-900 hover:bg-black text-white text-xs font-semibold"
                  >
                    {hasPin ? 'Update Owner PIN' : 'Set Owner PIN'}
                  </button>
                </div>
              </form>

              {/* Quick Item Presets Manager */}
              <div className="bg-white border border-[#E7DEC8] rounded-2xl p-4 sm:p-5 space-y-3">
                <h3 className="font-bold text-sm text-[#1E1B18]">6. Quick Item Dropdown Options (Presets)</h3>
                <form onSubmit={handleAddPreset} className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <input
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    placeholder="Naya item (e.g. झुमकी / Gold Bali)"
                    className="col-span-2 px-3 py-1.5 rounded-xl border border-[#DFD4B8] text-xs"
                  />
                  <select
                    value={presetHsn}
                    onChange={(e) => setPresetHsn(e.target.value)}
                    className="px-2 py-1.5 rounded-xl border border-[#DFD4B8] text-xs bg-white"
                  >
                    {HSN_OPTIONS.map((h) => (
                      <option key={h.code} value={h.code}>
                        HSN {h.code}
                      </option>
                    ))}
                  </select>
                  <select
                    value={presetMetal}
                    onChange={(e) => {
                      const m = e.target.value as MetalType;
                      setPresetMetal(m);
                      setPresetUnit(m === 'silver' ? '1kg' : m === 'gold' ? '10gm' : 'pcs');
                    }}
                    className="px-2 py-1.5 rounded-xl border border-[#DFD4B8] text-xs bg-white"
                  >
                    <option value="gold">Gold</option>
                    <option value="silver">Silver</option>
                    <option value="platinum">Platinum</option>
                    <option value="other">Other</option>
                  </select>
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-xl bg-[#9E7320] text-white text-xs font-semibold flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add
                  </button>
                </form>

                <div className="flex flex-wrap gap-1.5">
                  {presets.map((p) => (
                    <span
                      key={p.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FAF8F4] border border-[#E7DEC8] text-xs"
                    >
                      <span>{p.name}</span>
                      <span className="text-[10px] text-neutral-500">({p.hsn})</span>
                      <button
                        type="button"
                        onClick={() => deletePreset(p.id)}
                        className="text-red-500 hover:text-red-700"
                        title="Remove"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ================= TAB 3: CLOUD SYNC, BACKUP & UPDATES ================= */}
      {subTab === 'cloud' && (
        <div className="space-y-4">
          {/* Supabase 2-Way Sync Card */}
          <div className="bg-white border border-[#E7DEC8] rounded-2xl p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cloud className="w-5 h-5 text-[#9E7320]" />
                <div>
                  <h3 className="font-bold text-sm text-[#1E1B18]">
                    Supabase 2-Way Cloud Sync (Windows Laptop ↔ Android Phone)
                  </h3>
                  <p className="text-xs text-neutral-500">
                    {isCloudConfigured()
                      ? `Pending Outbox: ${outbox.length} • Last Sync: ${
                          syncMeta.lastSyncedAt
                            ? new Date(syncMeta.lastSyncedAt).toLocaleString('en-IN')
                            : 'Not synced yet'
                        }`
                      : 'Supabase URL configured nahi hai (.env check karein).'}
                  </p>
                </div>
              </div>

              {syncMeta.cloudEmail && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={syncStatus === 'syncing'}
                    onClick={() => syncNow(false)}
                    className="px-3.5 py-2 rounded-xl bg-[#9E7320] hover:bg-[#825D15] text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                    {syncStatus === 'syncing' ? 'Syncing...' : 'Sync Now'}
                  </button>
                  <button
                    type="button"
                    onClick={handleCloudSignOut}
                    className="px-3 py-2 rounded-xl border border-neutral-200 text-xs font-semibold text-neutral-700 flex items-center gap-1"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>

            {syncMeta.cloudEmail ? (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                Connected as <strong>{syncMeta.cloudEmail}</strong> • Har naya bill aur payment internet milte hi background me sync hoga.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end pt-1">
                <input
                  type="email"
                  value={cloudEmail}
                  onChange={(e) => setCloudEmail(e.target.value)}
                  placeholder="Shop Cloud Email"
                  className="px-3 py-2 rounded-xl border border-[#DFD4B8] text-sm"
                />
                <input
                  type="password"
                  value={cloudPassword}
                  onChange={(e) => setCloudPassword(e.target.value)}
                  placeholder="Cloud Password"
                  className="px-3 py-2 rounded-xl border border-[#DFD4B8] text-sm"
                />
                <button
                  type="button"
                  disabled={cloudBusy}
                  onClick={() => handleCloudSignIn('signin')}
                  className="px-4 py-2 rounded-xl bg-[#9E7320] hover:bg-[#825D15] text-white text-xs font-semibold"
                >
                  Sign In Cloud
                </button>
                <button
                  type="button"
                  disabled={cloudBusy}
                  onClick={() => handleCloudSignIn('signup')}
                  className="px-4 py-2 rounded-xl border border-[#DFD4B8] hover:bg-[#FAF8F4] text-[#6E4F12] text-xs font-semibold"
                >
                  Create Shop Account
                </button>
              </div>
            )}
          </div>

          {/* AES-256 Encrypted Backup & Restore Wizard */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Take Backup */}
            <div className="bg-white border border-[#E7DEC8] rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Shield className="w-5 h-5 text-emerald-700" />
                <div>
                  <h3 className="font-bold text-sm text-[#1E1B18]">Encrypted Full Backup (AES-256-GCM)</h3>
                  <p className="text-xs text-neutral-500">
                    Recovery password yaad rakhein — isi se naye laptop/phone par data restore hoga.
                  </p>
                </div>
              </div>

              <input
                type="password"
                value={recoveryPassword}
                onChange={(e) => setRecoveryPassword(e.target.value)}
                placeholder="Backup Recovery Password dalein..."
                className="w-full px-3 py-2 rounded-xl border border-[#DFD4B8] text-sm"
              />

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleLocalEncryptedBackup}
                  className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#9E7320] hover:bg-[#825D15] text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <HardDriveDownload className="w-4 h-4" />
                  Save to PC / Pen Drive
                </button>
                <button
                  type="button"
                  disabled={cloudBusy || !syncMeta.cloudEmail}
                  onClick={handleCloudEncryptedBackup}
                  className="flex-1 px-3.5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <CloudUpload className="w-4 h-4" />
                  Upload Cloud Backup
                </button>
              </div>

              {backupLogs.length > 0 && (
                <div className="text-[11px] text-neutral-500 pt-1">
                  Last backup: <strong>{backupLogs[0].fileName}</strong> ({backupLogs[0].target}) •{' '}
                  {new Date(backupLogs[0].createdAt).toLocaleString('en-IN')}
                </div>
              )}
            </div>

            {/* Restore Wizard */}
            <div className="bg-white border border-[#E7DEC8] rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center gap-2">
                <CloudDownload className="w-5 h-5 text-[#9E7320]" />
                <div>
                  <h3 className="font-bold text-sm text-[#1E1B18]">Restore Wizard (Purana Data Wapas Laayein)</h3>
                  <p className="text-xs text-neutral-500">
                    Naye laptop par Pen Drive ya Cloud snapshot se 10 second me data restore karein.
                  </p>
                </div>
              </div>

              <input
                type="password"
                value={restorePassword}
                onChange={(e) => setRestorePassword(e.target.value)}
                placeholder="Backup Recovery Password dalein..."
                className="w-full px-3 py-2 rounded-xl border border-[#DFD4B8] text-sm"
              />

              <input
                ref={restoreInputRef}
                type="file"
                accept=".djbackup,.json"
                onChange={handleLocalFileRestore}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => restoreInputRef.current?.click()}
                className="w-full px-4 py-2.5 rounded-xl border border-[#DFD4B8] bg-[#FAF8F4] hover:bg-[#FBF5E6] text-[#6E4F12] text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Upload className="w-4 h-4" />
                Pick .djbackup File from PC / Pen Drive
              </button>

              {cloudSnapshots.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="text-[11px] font-semibold text-neutral-600">Cloud Snapshots ({cloudSnapshots.length}):</div>
                  <div className="max-h-32 overflow-y-auto divide-y divide-neutral-100 border border-[#E7DEC8] rounded-xl">
                    {cloudSnapshots.map((snap) => (
                      <div key={snap.name} className="px-3 py-2 flex items-center justify-between text-xs">
                        <span className="truncate font-mono text-[11px]">{snap.name}</span>
                        <button
                          type="button"
                          onClick={() => handleCloudRestore(snap.name)}
                          className="text-emerald-700 font-semibold hover:underline shrink-0 ml-2"
                        >
                          Restore
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Remote Auto-Updater Card */}
          <div className="bg-white border border-[#E7DEC8] rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#FBF5E6] text-[#9E7320] flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-[#1E1B18]">
                  App Updates (Current Version: v{APP_VERSION})
                </h3>
                <p className="text-xs text-neutral-500">
                  GitHub Releases (rahulhingve/deepJewellers) se 1-click signed update — aapka data 100% safe rehta hai.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={checkingUpdate}
                onClick={handleCheckUpdate}
                className="px-4 py-2 rounded-xl border border-[#DFD4B8] hover:bg-[#FAF8F4] text-xs font-semibold"
              >
                {checkingUpdate ? 'Checking...' : 'Check for Updates'}
              </button>

              {updateInfo?.available && (
                <button
                  type="button"
                  onClick={handleInstallUpdate}
                  className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                >
                  {updateProgress !== null
                    ? `Updating ${updateProgress}%...`
                    : `Install v${updateInfo.latestVersion}`}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <OwnerPinModal
        open={pinModalOpen}
        onClose={() => setPinModalOpen(false)}
        onSuccess={() => setPinModalOpen(false)}
      />
    </div>
  );
};
