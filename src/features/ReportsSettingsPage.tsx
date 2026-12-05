import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Cloud,
  Download,
  FileSpreadsheet,
  HardDriveDownload,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import type { AppLang, ItemPreset, MetalType, PaperSize, PrintTheme, RateUnit } from '@/types/models';
import { formatRupees } from '@/lib/calc';
import { hashOwnerPin } from '@/lib/crypto';
import { buildGstBillsCsv, buildHsnSummaryCsv } from '@/lib/csvExport';
import { HSN_OPTIONS, INDIAN_STATES } from '@/lib/defaults';
import { validateGstin, validateIfsc } from '@/lib/gstin';
import { UI_COPY } from '@/lib/i18n';
import {
  APP_VERSION,
  checkForUpdates,
  installDesktopUpdate,
  openExternalLink,
  saveTextToDownloads,
  type UpdateCheckResult,
} from '@/lib/platform';
import {
  getActiveCloudUser,
  isCloudConfigured,
  signInCloud,
  signOutCloud,
} from '@/lib/sync/supabaseSync';
import type { PersistedDatabase } from '@/lib/db/storage';
import { uuidv7 } from '@/lib/uuid';
import { OwnerPinModal } from '@/components/OwnerPinModal';
import { SignatureCropper } from '@/components/SignatureCropper';
import { useAppStore } from '@/store/useAppStore';

type SubTab = 'reports' | 'settings' | 'cloud';

function formatBackupTimestamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}`;
}

export const ReportsSettingsPage: React.FC = () => {
  const uiLang = useAppStore((s) => s.uiLang);
  const shopProfile = useAppStore((s) => s.shopProfile);
  const bills = useAppStore((s) => s.bills);
  const presets = useAppStore((s) => s.presets);
  const outbox = useAppStore((s) => s.outbox);
  const backupLogs = useAppStore((s) => s.backupLogs);
  const syncMeta = useAppStore((s) => s.syncMeta);
  const syncStatus = useAppStore((s) => s.syncStatus);
  const syncMessage = useAppStore((s) => s.syncMessage);
  const settingsUnlockedUntil = useAppStore((s) => s.settingsUnlockedUntil);

  const updateShopProfile = useAppStore((s) => s.updateShopProfile);
  const savePreset = useAppStore((s) => s.savePreset);
  const deletePreset = useAppStore((s) => s.deletePreset);
  const lockSettings = useAppStore((s) => s.lockSettings);
  const syncNow = useAppStore((s) => s.syncNow);
  const setCloudAccount = useAppStore((s) => s.setCloudAccount);
  const recordBackupLog = useAppStore((s) => s.recordBackupLog);
  const getExportDatabase = useAppStore((s) => s.getExportDatabase);
  const restoreMergeDatabase = useAppStore((s) => s.restoreMergeDatabase);
  const notify = useAppStore((s) => s.notify);

  const t = UI_COPY[uiLang];

  const [subTab, setSubTab] = useState<SubTab>('settings');
  const [pinModalOpen, setPinModalOpen] = useState(false);

  const hasPin = Boolean(shopProfile.ownerPinHash);
  const isUnlocked = !hasPin || Date.now() < settingsUnlockedUntil;

  const today = new Date().toISOString().slice(0, 10);
  const firstOfMonth = `${today.slice(0, 7)}-01`;
  const [fromDate, setFromDate] = useState(firstOfMonth);
  const [toDate, setToDate] = useState(today);

  const [draft, setDraft] = useState(shopProfile);
  const [termsText, setTermsText] = useState(shopProfile.terms.join('\n'));
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');

  const [presetName, setPresetName] = useState('');
  const [presetHsn, setPresetHsn] = useState('7113');
  const [presetMetal, setPresetMetal] = useState<MetalType>('gold');
  const [presetUnit, setPresetUnit] = useState<RateUnit>('10gm');

  const [cloudEmail, setCloudEmail] = useState(syncMeta.cloudEmail || '');
  const [cloudPassword, setCloudPassword] = useState('');
  const [cloudBusy, setCloudBusy] = useState(false);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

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
    });
  }, [syncMeta.cloudEmail, setCloudAccount]);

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
      udhaar: active.reduce((s, b) => s + b.balancePaise, 0),
    };
  }, [reportBills]);

  const gstinCheck = useMemo(() => validateGstin(draft.gstin), [draft.gstin]);
  const ifscCheck = useMemo(() => validateIfsc(draft.bankIfsc), [draft.bankIfsc]);

  const handleSaveShopSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (draft.gstin.trim() && !gstinCheck.valid) {
      notify(gstinCheck.message, 'error');
      return;
    }
    if (draft.bankIfsc.trim() && !ifscCheck.valid) {
      notify(ifscCheck.message, 'error');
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
    notify('Shop settings saved.', 'success');
  };

  const handleSetOwnerPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPin.length < 4) {
      notify('PIN must be at least 4 characters.', 'error');
      return;
    }
    if (newPin !== confirmPin) {
      notify('PINs do not match.', 'error');
      return;
    }
    const { hash, salt } = await hashOwnerPin(newPin);
    await updateShopProfile({ ownerPinHash: hash, ownerPinSalt: salt });
    setNewPin('');
    setConfirmPin('');
    notify('Owner PIN updated.', 'success');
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
    notify('Item preset added.', 'success');
  };

  // Connect Shop Cloud (1-time sign in -> immediate full push + full pull!)
  const handleConnectCloud = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cloudEmail.trim() || cloudPassword.length < 6) {
      notify('Enter valid shop email and password.', 'error');
      return;
    }
    setCloudBusy(true);
    try {
      const u = await signInCloud(cloudEmail, cloudPassword);
      await setCloudAccount(u.email, u.userId);
      setCloudPassword('');
      // Immediately push ALL local records and pull ALL cloud records!
      await syncNow({ silent: false, fullPush: true, fullPull: true });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Sign in failed', 'error');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleCloudSignOut = async () => {
    await signOutCloud();
    await setCloudAccount(null, null);
    notify('Cloud sync disconnected. Local data remains safe.', 'info');
  };

  // Simple 1-Click Timestamped Backup directly to Downloads/DeepJewellers
  const handleDownloadBackup = async () => {
    try {
      const dump = getExportDatabase();
      const backupPayload = {
        app: 'deep-jewellers',
        version: APP_VERSION,
        exportedAt: new Date().toISOString(),
        data: dump,
      };
      const jsonText = JSON.stringify(backupPayload, null, 2);
      const fileName = `Deep-Jewellers-Backup-${formatBackupTimestamp()}.json`;
      const res = await saveTextToDownloads(fileName, jsonText, 'application/json;charset=utf-8', true);
      if (res.saved) {
        await recordBackupLog({
          target: 'local',
          fileName,
          sizeBytes: jsonText.length,
          checksum: '',
        });
        notify(`Backup saved: ${res.location}`, 'success');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Backup download failed', 'error');
    }
  };

  // Simple 1-Click Conflict-Free Restore from Downloads Backup (.json)
  const handleRestoreBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { app?: string; data?: Partial<PersistedDatabase> } & Partial<PersistedDatabase>;
      const dbData: Partial<PersistedDatabase> = parsed.data ? parsed.data : parsed;
      if (!dbData.bills && !dbData.customers && !dbData.shopProfile) {
        throw new Error('Invalid Deep Jewellers backup file.');
      }
      const res = await restoreMergeDatabase(dbData);
      notify(
        `Restore complete — ${res.addedBills} bills & ${res.addedCustomers} customers merged safely.`,
        'success'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Restore failed', 'error');
    }
  };

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const res = await checkForUpdates();
      setUpdateInfo(res);
      if (!res.available) {
        notify(`Up to date (v${res.currentVersion}).`, 'success');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to check updates', 'error');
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
        notify(err instanceof Error ? err.message : 'Update failed', 'error');
      }
    } else if (updateInfo.downloadUrl) {
      await openExternalLink(updateInfo.downloadUrl);
    }
  };

  return (
    <div className="space-y-4">
      {/* Sub-Navigation */}
      <div className="bg-white border border-[#E5DCC5] rounded-xl p-2 shadow-[0_1px_2px_rgba(26,23,20,0.04)] flex flex-wrap items-center justify-between gap-2">
        <div className="grid grid-cols-3 sm:flex gap-1 w-full sm:w-auto">
          {[
            { id: 'reports' as SubTab, label: t.reports.tabReports },
            { id: 'settings' as SubTab, label: t.reports.tabSettings },
            { id: 'cloud' as SubTab, label: t.reports.tabCloud },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`h-9 px-3 rounded-lg text-xs font-medium transition truncate ${
                subTab === tab.id ? 'bg-[#946B1B] text-white' : 'text-[#5C5446] hover:bg-[#FAF4E4]'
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
            className="h-8 px-3 rounded-lg border border-[#DDD2B8] text-xs font-medium text-[#5C5446] hover:bg-[#F8F5EE] flex items-center gap-1.5"
          >
            <Lock className="w-3.5 h-3.5 text-[#946B1B]" />
            {t.reports.lockSettings}
          </button>
        )}
      </div>

      {/* ================= TAB 1: GST REPORTS ================= */}
      {subTab === 'reports' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#E5DCC5] rounded-xl p-4 shadow-[0_1px_2px_rgba(26,23,20,0.04)] flex flex-wrap items-end justify-between gap-3">
            <div className="grid grid-cols-2 sm:flex items-end gap-2.5 w-full sm:w-auto">
              <div>
                <label className="block text-xs font-medium text-[#5C5446] mb-1">{t.reports.fromDate}</label>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C5446] mb-1">{t.reports.toDate}</label>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  const csv = buildGstBillsCsv(reportBills);
                  const res = await saveTextToDownloads(
                    `Deep-Jewellers-GST-${fromDate}-to-${toDate}.csv`,
                    csv,
                    'text/csv;charset=utf-8',
                    true
                  );
                  notify(`Saved: ${res.location}`, 'success');
                }}
                className="h-10 px-3.5 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs font-medium flex items-center gap-1.5"
              >
                <FileSpreadsheet className="w-4 h-4" />
                {t.reports.downloadGstCsv}
              </button>
              <button
                type="button"
                onClick={async () => {
                  const csv = buildHsnSummaryCsv(reportBills);
                  const res = await saveTextToDownloads(
                    `Deep-Jewellers-HSN-${fromDate}-to-${toDate}.csv`,
                    csv,
                    'text/csv;charset=utf-8',
                    true
                  );
                  notify(`Saved: ${res.location}`, 'success');
                }}
                className="h-10 px-3.5 rounded-lg border border-[#DDD2B8] bg-[#FAF4E4] hover:bg-[#F3E5C2] text-[#5C410D] text-xs font-medium flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                {t.reports.downloadHsnCsv}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { label: 'Taxable Value', val: formatRupees(reportStats.taxable) },
              { label: 'Total GST', val: formatRupees(reportStats.cgst + reportStats.sgst + reportStats.igst) },
              { label: 'Old Gold Exchange', val: formatRupees(reportStats.oldGold) },
              { label: 'Net Sales', val: formatRupees(reportStats.netSales) },
            ].map((card) => (
              <div key={card.label} className="bg-white border border-[#E5DCC5] rounded-xl p-4">
                <div className="text-xs text-[#736A5B]">{card.label}</div>
                <div className="text-lg font-semibold tabular-nums text-[#1A1714] mt-1">{card.val}</div>
              </div>
            ))}
          </div>

          <div className="bg-white border border-[#E5DCC5] rounded-xl p-4 text-xs grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <span className="text-[#736A5B]">Invoices:</span> <strong className="text-sm">{reportStats.count}</strong>
            </div>
            <div>
              <span className="text-[#736A5B]">CGST:</span>{' '}
              <strong className="tabular-nums">{formatRupees(reportStats.cgst)}</strong>
            </div>
            <div>
              <span className="text-[#736A5B]">SGST:</span>{' '}
              <strong className="tabular-nums">{formatRupees(reportStats.sgst)}</strong>
            </div>
            <div>
              <span className="text-[#736A5B]">Pending Due:</span>{' '}
              <strong className="text-[#B91C1C] tabular-nums">{formatRupees(reportStats.udhaar)}</strong>
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 2: SHOP SETTINGS ================= */}
      {subTab === 'settings' && (
        <>
          {!isUnlocked ? (
            <div className="bg-white border border-[#E5DCC5] rounded-xl p-8 text-center space-y-3">
              <div className="w-11 h-11 mx-auto rounded-xl bg-[#FAF4E4] text-[#946B1B] flex items-center justify-center">
                <Lock className="w-5 h-5" />
              </div>
              <h3 className="font-semibold text-base text-[#1A1714]">{t.reports.settingsLockedTitle}</h3>
              <p className="text-xs text-[#736A5B] max-w-sm mx-auto">{t.reports.settingsLockedDesc}</p>
              <button
                type="button"
                onClick={() => setPinModalOpen(true)}
                className="h-10 px-4 rounded-lg bg-[#946B1B] hover:bg-[#7A5712] text-white text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Unlock className="w-4 h-4" />
                {t.reports.unlockWithPin}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <form onSubmit={handleSaveShopSettings} className="space-y-4">
                {/* 1. Shop Details */}
                <div className="bg-white border border-[#E5DCC5] rounded-xl p-4 sm:p-5 space-y-3.5">
                  <h3 className="text-sm font-semibold text-[#1A1714]">Shop Profile &amp; GSTIN</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                    <label className="space-y-1">
                      <span className="text-[#5C5446] font-medium">Shop Name</span>
                      <input
                        value={draft.shopName}
                        onChange={(e) => setDraft({ ...draft, shopName: e.target.value })}
                        className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm font-medium"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#5C5446] font-medium">Subtitle</span>
                      <input
                        value={draft.subtitle}
                        onChange={(e) => setDraft({ ...draft, subtitle: e.target.value })}
                        className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#5C5446] font-medium">Mobile Number</span>
                      <input
                        value={draft.phone}
                        onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                        placeholder="94516XXXXX"
                        className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm tabular-nums"
                      />
                    </label>

                    <label className="space-y-1 sm:col-span-2">
                      <span className="text-[#5C5446] font-medium">Address Line 1</span>
                      <input
                        value={draft.addressLine1}
                        onChange={(e) => setDraft({ ...draft, addressLine1: e.target.value })}
                        className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#5C5446] font-medium">PIN Code</span>
                      <input
                        value={draft.pincode}
                        onChange={(e) => setDraft({ ...draft, pincode: e.target.value })}
                        className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm tabular-nums"
                      />
                    </label>

                    <label className="space-y-1">
                      <span className="text-[#5C5446] font-medium">Address Line 2</span>
                      <input
                        value={draft.addressLine2}
                        onChange={(e) => setDraft({ ...draft, addressLine2: e.target.value })}
                        className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm"
                      />
                    </label>

                    <label className="space-y-1">
                      <span className="text-[#5C5446] font-medium">State</span>
                      <select
                        value={draft.stateCode}
                        onChange={(e) => {
                          const st = INDIAN_STATES.find((x) => x.code === e.target.value);
                          setDraft({ ...draft, stateCode: e.target.value, stateName: st?.name || draft.stateName });
                        }}
                        className="w-full h-10 px-2.5 rounded-lg border border-[#DDD2B8] bg-white text-sm"
                      >
                        {INDIAN_STATES.map((st) => (
                          <option key={st.code} value={st.code}>
                            {st.code} — {st.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="space-y-1">
                      <span className="text-[#5C5446] font-medium">BIS License</span>
                      <input
                        value={draft.bisLicense}
                        onChange={(e) => setDraft({ ...draft, bisLicense: e.target.value })}
                        placeholder={t.common.optional}
                        className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm"
                      />
                    </label>

                    <div className="sm:col-span-2 lg:col-span-3">
                      <label className="block text-[#5C5446] font-medium mb-1">GSTIN</label>
                      <input
                        value={draft.gstin}
                        maxLength={15}
                        onChange={(e) => setDraft({ ...draft, gstin: e.target.value.toUpperCase() })}
                        placeholder="15-character GSTIN"
                        className="w-full sm:w-80 h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm font-mono uppercase"
                      />
                      {draft.gstin && (
                        <p className={`text-xs mt-1 font-medium ${gstinCheck.valid ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
                          {gstinCheck.message}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* 2. Bank & UPI */}
                <div className="bg-white border border-[#E5DCC5] rounded-xl p-4 sm:p-5 space-y-3.5">
                  <h3 className="text-sm font-semibold text-[#1A1714]">Bank &amp; UPI QR</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    <label className="space-y-1">
                      <span className="text-[#5C5446] font-medium">Bank Name</span>
                      <input
                        value={draft.bankName}
                        onChange={(e) => setDraft({ ...draft, bankName: e.target.value })}
                        placeholder="Indian Bank / SBI"
                        className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#5C5446] font-medium">Account Number</span>
                      <input
                        value={draft.bankAccountNo}
                        onChange={(e) => setDraft({ ...draft, bankAccountNo: e.target.value })}
                        className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm tabular-nums"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#5C5446] font-medium">IFSC Code</span>
                      <input
                        value={draft.bankIfsc}
                        maxLength={11}
                        onChange={(e) => setDraft({ ...draft, bankIfsc: e.target.value.toUpperCase() })}
                        placeholder="11-char IFSC"
                        className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm font-mono uppercase"
                      />
                      {draft.bankIfsc && (
                        <span className={`block text-xs font-medium ${ifscCheck.valid ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
                          {ifscCheck.message}
                        </span>
                      )}
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#5C5446] font-medium">UPI ID</span>
                      <input
                        value={draft.upiId}
                        onChange={(e) => setDraft({ ...draft, upiId: e.target.value })}
                        placeholder="shop@okaxis"
                        className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm"
                      />
                    </label>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-medium text-[#5C5446] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.showUpiQr}
                      onChange={(e) => setDraft({ ...draft, showUpiQr: e.target.checked })}
                      className="accent-[#946B1B]"
                    />
                    Print UPI QR code on invoices
                  </label>
                </div>

                {/* 3. Signature */}
                <div className="bg-white border border-[#E5DCC5] rounded-xl p-4 sm:p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-[#1A1714]">Authorised Signature</h3>
                  <SignatureCropper
                    mode={draft.signatureMode}
                    signatureDataUrl={draft.signatureDataUrl}
                    onChange={({ signatureMode, signatureDataUrl }) =>
                      setDraft({ ...draft, signatureMode, signatureDataUrl })
                    }
                  />
                </div>

                {/* 4. Print & Series Defaults */}
                <div className="bg-white border border-[#E5DCC5] rounded-xl p-4 sm:p-5 space-y-3.5">
                  <h3 className="text-sm font-semibold text-[#1A1714]">Print &amp; Invoice Defaults</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <label className="space-y-1">
                      <span className="text-[#5C5446] font-medium">Default Paper Size</span>
                      <select
                        value={draft.defaultPaperSize}
                        onChange={(e) => setDraft({ ...draft, defaultPaperSize: e.target.value as PaperSize })}
                        className="w-full h-10 px-2.5 rounded-lg border border-[#DDD2B8] bg-white text-sm"
                      >
                        <option value="a4">A4 Full Page</option>
                        <option value="a5">A5 Portrait</option>
                        <option value="a4_2up">2-on-A4 (Original + Duplicate)</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#5C5446] font-medium">Print Theme</span>
                      <select
                        value={draft.defaultPrintTheme}
                        onChange={(e) => setDraft({ ...draft, defaultPrintTheme: e.target.value as PrintTheme })}
                        className="w-full h-10 px-2.5 rounded-lg border border-[#DDD2B8] bg-white text-sm"
                      >
                        <option value="gold">Color Gold</option>
                        <option value="bw">Black &amp; White Laser</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#5C5446] font-medium">Invoice Language</span>
                      <select
                        value={draft.defaultInvoiceLang}
                        onChange={(e) => setDraft({ ...draft, defaultInvoiceLang: e.target.value as AppLang })}
                        className="w-full h-10 px-2.5 rounded-lg border border-[#DDD2B8] bg-white text-sm"
                      >
                        <option value="bilingual">English + हिन्दी</option>
                        <option value="en">English</option>
                        <option value="hi">हिन्दी</option>
                      </select>
                    </label>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 text-xs">
                    <label className="space-y-1">
                      <span className="text-[#5C5446] font-medium">Desktop Prefix</span>
                      <input
                        value={draft.invoicePrefixWin}
                        onChange={(e) => setDraft({ ...draft, invoicePrefixWin: e.target.value.toUpperCase() })}
                        className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#5C5446] font-medium">Mobile Prefix</span>
                      <input
                        value={draft.invoicePrefixMobile}
                        onChange={(e) => setDraft({ ...draft, invoicePrefixMobile: e.target.value.toUpperCase() })}
                        className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#5C5446] font-medium">Estimate Prefix</span>
                      <input
                        value={draft.estimatePrefix}
                        onChange={(e) => setDraft({ ...draft, estimatePrefix: e.target.value.toUpperCase() })}
                        className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm font-mono"
                      />
                    </label>
                  </div>

                  <div>
                    <label className="block text-xs text-[#5C5446] font-medium mb-1">Terms &amp; Conditions</label>
                    <textarea
                      rows={2}
                      value={termsText}
                      onChange={(e) => setTermsText(e.target.value)}
                      className="w-full p-2.5 rounded-lg border border-[#DDD2B8] text-xs"
                    />
                  </div>

                  <div className="flex flex-wrap gap-5 text-xs text-[#5C5446]">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.showWatermark}
                        onChange={(e) => setDraft({ ...draft, showWatermark: e.target.checked })}
                        className="accent-[#946B1B]"
                      />
                      Logo Watermark
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.showCopyTag}
                        onChange={(e) => setDraft({ ...draft, showCopyTag: e.target.checked })}
                        className="accent-[#946B1B]"
                      />
                      Original / Duplicate Tag
                    </label>
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="h-10 px-5 rounded-lg bg-[#946B1B] hover:bg-[#7A5712] text-white font-medium text-sm flex items-center gap-2"
                  >
                    <Check className="w-4 h-4" />
                    {t.reports.saveAllSettings}
                  </button>
                </div>
              </form>

              {/* Owner PIN */}
              <form
                onSubmit={handleSetOwnerPin}
                className="bg-white border border-[#E5DCC5] rounded-xl p-4 sm:p-5 space-y-3"
              >
                <div className="flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-[#946B1B]" />
                  <h3 className="text-sm font-semibold text-[#1A1714]">
                    Owner PIN {hasPin ? '(Active)' : '(Optional)'}
                  </h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                  <input
                    type="password"
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value)}
                    placeholder="New PIN"
                    className="h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm"
                  />
                  <input
                    type="password"
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value)}
                    placeholder="Confirm PIN"
                    className="h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm"
                  />
                  <button
                    type="submit"
                    className="h-10 px-4 rounded-lg bg-[#1A1714] hover:bg-black text-white text-xs font-medium"
                  >
                    {hasPin ? 'Update PIN' : 'Set Owner PIN'}
                  </button>
                </div>
              </form>

              {/* Item Presets */}
              <div className="bg-white border border-[#E5DCC5] rounded-xl p-4 sm:p-5 space-y-3">
                <h3 className="text-sm font-semibold text-[#1A1714]">Quick Item Presets</h3>
                <form onSubmit={handleAddPreset} className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <input
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    placeholder="Item name"
                    className="col-span-2 h-9 px-3 rounded-lg border border-[#DDD2B8] text-xs"
                  />
                  <select
                    value={presetHsn}
                    onChange={(e) => setPresetHsn(e.target.value)}
                    className="h-9 px-2 rounded-lg border border-[#DDD2B8] text-xs bg-white"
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
                    className="h-9 px-2 rounded-lg border border-[#DDD2B8] text-xs bg-white"
                  >
                    <option value="gold">Gold</option>
                    <option value="silver">Silver</option>
                    <option value="platinum">Platinum</option>
                    <option value="other">Other</option>
                  </select>
                  <button
                    type="submit"
                    className="h-9 px-3 rounded-lg bg-[#946B1B] text-white text-xs font-medium flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add
                  </button>
                </form>

                <div className="flex flex-wrap gap-1.5">
                  {presets.map((p) => (
                    <span
                      key={p.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F8F5EE] border border-[#E5DCC5] text-xs"
                    >
                      <span>{p.name}</span>
                      <button
                        type="button"
                        onClick={() => deletePreset(p.id)}
                        className="text-[#B91C1C]"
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

      {/* ================= TAB 3: SIMPLE LIVE SYNC, DOWNLOADS BACKUP & UPDATES ================= */}
      {subTab === 'cloud' && (
        <div className="space-y-4">
          {/* 1. Live Cloud Sync (Windows <-> Android) */}
          <div className="bg-white border border-[#E5DCC5] rounded-xl p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-[#FAF4E4] text-[#946B1B] flex items-center justify-center shrink-0">
                  <Cloud className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#1A1714]">{t.reports.cloudSyncTitle}</h3>
                  <p className="text-xs text-[#736A5B] mt-0.5">
                    {isCloudConfigured()
                      ? syncMeta.cloudEmail
                        ? `Pending: ${outbox.length} • Last synced: ${
                            syncMeta.lastSyncedAt
                              ? new Date(syncMeta.lastSyncedAt).toLocaleString('en-IN')
                              : 'Never'
                          }`
                        : 'Sign in once with your Shop Email & Password to auto-sync Desktop & Mobile.'
                      : 'Cloud endpoint not configured.'}
                  </p>
                </div>
              </div>

              {syncMeta.cloudEmail && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={syncStatus === 'syncing'}
                    onClick={() => syncNow({ silent: false, fullPush: true, fullPull: true })}
                    className="h-9 px-3.5 rounded-lg bg-[#946B1B] hover:bg-[#7A5712] text-white text-xs font-medium flex items-center gap-1.5"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                    {t.common.syncNow}
                  </button>
                  <button
                    type="button"
                    onClick={handleCloudSignOut}
                    className="h-9 px-3 rounded-lg border border-[#DDD2B8] text-xs font-medium text-[#5C5446] flex items-center gap-1"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    {t.reports.signOut}
                  </button>
                </div>
              )}
            </div>

            {syncStatus === 'error' && syncMessage && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-[#991B1B] flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{syncMessage}</span>
              </div>
            )}

            {syncMeta.cloudEmail ? (
              <div className="px-3.5 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-[#166534] flex items-center justify-between gap-2">
                <span>
                  {t.reports.cloudConnectedAs}: <strong>{syncMeta.cloudEmail}</strong>
                </span>
                <span className="font-medium">Realtime Active</span>
              </div>
            ) : (
              <form onSubmit={handleConnectCloud} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                <input
                  type="email"
                  required
                  value={cloudEmail}
                  onChange={(e) => setCloudEmail(e.target.value)}
                  placeholder="Shop Email"
                  className="h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm"
                />
                <input
                  type="password"
                  required
                  value={cloudPassword}
                  onChange={(e) => setCloudPassword(e.target.value)}
                  placeholder="Shop Password"
                  className="h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm"
                />
                <button
                  type="submit"
                  disabled={cloudBusy}
                  className="h-10 px-4 rounded-lg bg-[#946B1B] hover:bg-[#7A5712] disabled:opacity-50 text-white text-sm font-medium"
                >
                  {cloudBusy ? 'Connecting...' : t.reports.signIn}
                </button>
              </form>
            )}
          </div>

          {/* 2. Simple 2-Button Backup & Restore (Downloads Folder — Zero Recovery Password Jhanjhat!) */}
          <div className="bg-white border border-[#E5DCC5] rounded-xl p-4 sm:p-5 space-y-3.5">
            <div>
              <h3 className="text-sm font-semibold text-[#1A1714]">{t.reports.backupTitle}</h3>
              <p className="text-xs text-[#736A5B] mt-0.5">{t.reports.backupDesc}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={handleDownloadBackup}
                className="h-11 px-4 rounded-lg bg-[#946B1B] hover:bg-[#7A5712] text-white text-sm font-medium flex items-center justify-center gap-2"
              >
                <HardDriveDownload className="w-4 h-4" />
                {t.reports.downloadBackup}
              </button>

              <input
                ref={restoreInputRef}
                type="file"
                accept=".json"
                onChange={handleRestoreBackupFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => restoreInputRef.current?.click()}
                className="h-11 px-4 rounded-lg border border-[#DDD2B8] bg-[#FAF4E4] hover:bg-[#F3E5C2] text-[#5C410D] text-sm font-medium flex items-center justify-center gap-2"
              >
                <Upload className="w-4 h-4" />
                {t.reports.restoreBackup}
              </button>
            </div>

            {backupLogs.length > 0 && (
              <div className="text-xs text-[#736A5B]">
                Last backup: <strong className="text-[#1A1714]">{backupLogs[0].fileName}</strong> •{' '}
                {new Date(backupLogs[0].createdAt).toLocaleString('en-IN')}
              </div>
            )}
          </div>

          {/* 3. Software Updates */}
          <div className="bg-white border border-[#E5DCC5] rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#FAF4E4] text-[#946B1B] flex items-center justify-center">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#1A1714]">
                  {t.reports.updatesTitle} (v{APP_VERSION})
                </h3>
                <p className="text-xs text-[#736A5B]">Checks GitHub Releases for Windows &amp; Android updates.</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={checkingUpdate}
                onClick={handleCheckUpdate}
                className="h-9 px-3.5 rounded-lg border border-[#DDD2B8] hover:bg-[#FAF4E4] text-xs font-medium"
              >
                {checkingUpdate ? 'Checking...' : t.reports.checkUpdates}
              </button>

              {updateInfo?.available && (
                <button
                  type="button"
                  onClick={handleInstallUpdate}
                  className="h-9 px-3.5 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs font-medium"
                >
                  {updateProgress !== null ? `Updating ${updateProgress}%` : `Install v${updateInfo.latestVersion}`}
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
