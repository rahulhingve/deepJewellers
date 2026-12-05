/**
 * Crisp, commercial-grade UI copy in English (en) and natural Indian Jewellery Hindi (hi).
 * Zero chatty/AI filler — concise, direct, consistent across Desktop & Mobile.
 */
export type UiLanguage = 'en' | 'hi';

export interface UiStrings {
  nav: {
    home: string;
    newBill: string;
    bills: string;
    customers: string;
    reports: string;
    admin: string;
    shortHome: string;
    shortNewBill: string;
    shortBills: string;
    shortCustomers: string;
    shortReports: string;
    shortAdmin: string;
  };
  common: {
    save: string;
    cancel: string;
    close: string;
    edit: string;
    delete: string;
    refresh: string;
    search: string;
    all: string;
    paid: string;
    due: string;
    clear: string;
    offline: string;
    online: string;
    synced: string;
    syncing: string;
    pending: string;
    syncNow: string;
    localOnly: string;
    printPdf: string;
    savePdf: string;
    whatsappPdf: string;
    optional: string;
    signOut: string;
  };
  home: {
    newInvoice: string;
    newEstimate: string;
    setupBannerTitle: string;
    setupBannerDesc: string;
    openSettings: string;
    ratesTitle: string;
    liveBadge: string;
    manualBadge: string;
    autoFetch: string;
    todaySales: string;
    monthSales: string;
    pendingDue: string;
    totalBills: string;
    recentBills: string;
    viewAll: string;
    noBillsYet: string;
    createFirstBill: string;
    billsCount: string;
    customersDue: string;
  };
  newBill: {
    taxInvoice: string;
    estimate: string;
    jobWork: string;
    date: string;
    customerTitle: string;
    previousDue: string;
    name: string;
    mobile: string;
    address: string;
    kyc: string;
    itemsTitle: string;
    moreOptions: string;
    addItem: string;
    oldGoldToggle: string;
    oldGoldClose: string;
    oldGoldTitle: string;
    summaryTitle: string;
    targetTotalBtn: string;
    targetTotalHint: string;
    apply: string;
    makingOther: string;
    discount: string;
    gstMode: string;
    itemsSubtotal: string;
    taxableValue: string;
    roundOff: string;
    oldGoldLess: string;
    netPayable: string;
    finalTotal: string;
    panWarning: string;
    paymentMode: string;
    receivedNow: string;
    balanceToUdhaar: string;
    saveAndPreview: string;
  };
  bills: {
    title: string;
    searchPlaceholder: string;
    verifyIntegrity: string;
    tabAll: string;
    tabInvoices: string;
    tabEstimates: string;
    tabDue: string;
    tabCancelled: string;
    noMatches: string;
    receivePayment: string;
    convertInvoice: string;
    cancelBill: string;
    cancelDesc: string;
    cancelReasonPlaceholder: string;
    confirmCancel: string;
  };
  customers: {
    title: string;
    addCustomer: string;
    onlyDue: string;
    searchPlaceholder: string;
    noCustomers: string;
    selectCustomer: string;
    pendingBalance: string;
    receiveDue: string;
    recordPayment: string;
    billsHistory: string;
    paymentsHistory: string;
  };
  reports: {
    tabReports: string;
    tabSettings: string;
    tabCloud: string;
    fromDate: string;
    toDate: string;
    downloadGstCsv: string;
    downloadHsnCsv: string;
    lockSettings: string;
    settingsLockedTitle: string;
    settingsLockedDesc: string;
    unlockWithPin: string;
    saveAllSettings: string;
    cloudSyncTitle: string;
    cloudConnectedAs: string;
    signIn: string;
    signOut: string;
    backupTitle: string;
    backupDesc: string;
    downloadBackup: string;
    restoreBackup: string;
    updatesTitle: string;
    checkUpdates: string;
  };
}

export const UI_COPY: Record<UiLanguage, UiStrings> = {
  en: {
    nav: {
      home: 'Dashboard',
      newBill: 'New Bill',
      bills: 'Invoices',
      customers: 'Customers',
      reports: 'Reports & Settings',
      admin: 'Super Admin',
      shortHome: 'Home',
      shortNewBill: 'New Bill',
      shortBills: 'Bills',
      shortCustomers: 'Khata',
      shortReports: 'Settings',
      shortAdmin: 'Admin',
    },
    common: {
      save: 'Save',
      cancel: 'Cancel',
      close: 'Close',
      edit: 'Edit',
      delete: 'Remove',
      refresh: 'Refresh',
      search: 'Search',
      all: 'All',
      paid: 'Paid',
      due: 'Due',
      clear: 'Settled',
      offline: 'Offline',
      online: 'Online',
      synced: 'Synced',
      syncing: 'Syncing...',
      pending: 'pending',
      syncNow: 'Sync Now',
      localOnly: 'Not Connected',
      printPdf: 'Print',
      savePdf: 'Save PDF',
      whatsappPdf: 'WhatsApp PDF',
      optional: 'Optional',
      signOut: 'Sign Out',
    },
    home: {
      newInvoice: 'New Bill',
      newEstimate: 'Estimate',
      setupBannerTitle: 'Shop profile incomplete',
      setupBannerDesc: 'Add GSTIN, phone, bank & UPI details in Settings for invoices.',
      openSettings: 'Open Settings',
      ratesTitle: "Today's Bullion Rates",
      liveBadge: 'Live',
      manualBadge: 'Manual',
      autoFetch: 'Auto Live',
      todaySales: "Today's Sales",
      monthSales: 'This Month',
      pendingDue: 'Pending Udhaar',
      totalBills: 'Total Bills',
      recentBills: 'Recent Bills',
      viewAll: 'View All',
      noBillsYet: 'No bills created yet.',
      createFirstBill: 'Create First Bill',
      billsCount: 'bills',
      customersDue: 'customers pending',
    },
    newBill: {
      taxInvoice: 'Tax Invoice',
      estimate: 'Estimate',
      jobWork: 'Job Work',
      date: 'Date',
      customerTitle: 'Customer',
      previousDue: 'Previous Due',
      name: 'Customer Name',
      mobile: 'Mobile',
      address: 'Address',
      kyc: 'PAN / Aadhaar',
      itemsTitle: 'Items',
      moreOptions: 'Purity / HUID / Stone Wt.',
      addItem: 'Add Item',
      oldGoldToggle: 'Old Gold Exchange',
      oldGoldClose: 'Remove Old Gold',
      oldGoldTitle: 'Old Gold / Silver Exchange',
      summaryTitle: 'Bill Summary',
      targetTotalBtn: 'Target Total',
      targetTotalHint: 'Auto-adjusts making & GST to match exact rounded total',
      apply: 'Apply',
      makingOther: 'Making / Other (₹)',
      discount: 'Discount (₹)',
      gstMode: 'GST Type',
      itemsSubtotal: 'Items Total',
      taxableValue: 'Taxable Value',
      roundOff: 'Round Off',
      oldGoldLess: 'Old Gold Exchange',
      netPayable: 'Net Payable',
      finalTotal: 'Grand Total',
      panWarning: 'PAN is required for cash bills of ₹2,00,000 or above.',
      paymentMode: 'Payment Mode',
      receivedNow: 'Received (₹)',
      balanceToUdhaar: 'Balance to Udhaar',
      saveAndPreview: 'Save & Preview Bill',
    },
    bills: {
      title: 'Invoices & Estimates',
      searchPlaceholder: 'Search by bill no., customer name, mobile, or date...',
      verifyIntegrity: 'Verify Records',
      tabAll: 'All',
      tabInvoices: 'Tax Invoices',
      tabEstimates: 'Estimates',
      tabDue: 'Udhaar',
      tabCancelled: 'Cancelled',
      noMatches: 'No matching bills found.',
      receivePayment: 'Receive',
      convertInvoice: 'Convert to Invoice',
      cancelBill: 'Cancel Bill',
      cancelDesc: 'Finalized bills are marked Cancelled to preserve GST audit history.',
      cancelReasonPlaceholder: 'Cancellation reason (e.g. Return / Weight correction)',
      confirmCancel: 'Confirm Cancel',
    },
    customers: {
      title: 'Customers & Udhaar Khata',
      addCustomer: 'Add Customer',
      onlyDue: 'Pending Due',
      searchPlaceholder: 'Search customer name or phone...',
      noCustomers: 'No customers yet.',
      selectCustomer: 'Select a customer to view ledger.',
      pendingBalance: 'Pending Balance',
      receiveDue: 'Receive Payment (₹)',
      recordPayment: 'Record',
      billsHistory: 'Bills',
      paymentsHistory: 'Payments',
    },
    reports: {
      tabReports: 'GST Reports',
      tabSettings: 'Shop Settings',
      tabCloud: 'Sync & Backup',
      fromDate: 'From',
      toDate: 'To',
      downloadGstCsv: 'GST Register (Excel CSV)',
      downloadHsnCsv: 'HSN Summary (CSV)',
      lockSettings: 'Lock',
      settingsLockedTitle: 'Owner Settings Locked',
      settingsLockedDesc: 'Enter your Owner PIN to modify shop profile, bank, signature, or print settings.',
      unlockWithPin: 'Unlock Settings',
      saveAllSettings: 'Save Settings',
      cloudSyncTitle: 'Live Cloud Sync (Windows & Android)',
      cloudConnectedAs: 'Connected',
      signIn: 'Sign In',
      signOut: 'Sign Out',
      backupTitle: 'Backup & Restore (Downloads Folder)',
      backupDesc: 'Save a timestamped backup file to your Downloads folder or restore safely without losing newer bills.',
      downloadBackup: 'Download Backup',
      restoreBackup: 'Restore Backup',
      updatesTitle: 'Software Updates',
      checkUpdates: 'Check for Updates',
    },
  },
  hi: {
    nav: {
      home: 'डैशबोर्ड',
      newBill: 'नया बिल',
      bills: 'सभी बिल',
      customers: 'ग्राहक व उधार',
      reports: 'रिपोर्ट व सेटिंग्स',
      admin: 'सुपर एडमिन',
      shortHome: 'होम',
      shortNewBill: 'नया बिल',
      shortBills: 'बिल',
      shortCustomers: 'खाता',
      shortReports: 'सेटिंग्स',
      shortAdmin: 'एडमिन',
    },
    common: {
      save: 'सेव करें',
      cancel: 'रद्द करें',
      close: 'बंद करें',
      edit: 'बदलें',
      delete: 'हटाएँ',
      refresh: 'रिफ्रेश',
      search: 'खोजें',
      all: 'सभी',
      paid: 'चुक्ता',
      due: 'बकाया',
      clear: 'चुक्ता',
      offline: 'ऑफ़लाइन',
      online: 'ऑनलाइन',
      synced: 'सिंक है',
      syncing: 'सिंक हो रहा...',
      pending: 'बाकी',
      syncNow: 'अभी सिंक करें',
      localOnly: 'कनेक्ट नहीं',
      printPdf: 'प्रिंट',
      savePdf: 'PDF सेव',
      whatsappPdf: 'WhatsApp PDF',
      optional: 'वैकल्पिक',
      signOut: 'लॉग आउट',
    },
    home: {
      newInvoice: 'नया बिल',
      newEstimate: 'कच्चा अनुमान',
      setupBannerTitle: 'दुकान की जानकारी अधूरी है',
      setupBannerDesc: 'बिल पर सही विवरण व QR के लिए सेटिंग्स में GSTIN, मोबाइल, बैंक और UPI जोड़ें।',
      openSettings: 'सेटिंग्स खोलें',
      ratesTitle: 'आज का सराफा भाव',
      liveBadge: 'लाइव',
      manualBadge: 'मैन्युअल',
      autoFetch: 'ऑटो लाइव',
      todaySales: 'आज की बिक्री',
      monthSales: 'इस माह की बिक्री',
      pendingDue: 'कुल बकाया उधार',
      totalBills: 'कुल बिल',
      recentBills: 'हाल के बिल',
      viewAll: 'सभी देखें',
      noBillsYet: 'अभी कोई बिल नहीं बना है।',
      createFirstBill: 'पहला बिल बनाएँ',
      billsCount: 'बिल',
      customersDue: 'ग्राहकों पर बकाया',
    },
    newBill: {
      taxInvoice: 'पक्का बिल (GST)',
      estimate: 'कच्चा अनुमान',
      jobWork: 'मरम्मत / जॉब वर्क',
      date: 'दिनांक',
      customerTitle: 'ग्राहक विवरण',
      previousDue: 'पिछला बकाया',
      name: 'ग्राहक का नाम',
      mobile: 'मोबाइल',
      address: 'पता',
      kyc: 'पैन / आधार',
      itemsTitle: 'सामान / आभूषण',
      moreOptions: 'शुद्धता / HUID / स्टोन वज़न',
      addItem: 'आइटम जोड़ें',
      oldGoldToggle: 'पुराना सोना वापसी',
      oldGoldClose: 'पुराना सोना हटाएँ',
      oldGoldTitle: 'पुराना सोना / चाँदी वापसी',
      summaryTitle: 'बिल हिसाब',
      targetTotalBtn: 'लक्ष्य राशि (₹)',
      targetTotalHint: 'तय राशि के अनुसार मज़दूरी व GST स्वतः समायोजित होगा',
      apply: 'लागू करें',
      makingOther: 'मज़दूरी / अन्य (₹)',
      discount: 'छूट (₹)',
      gstMode: 'GST प्रकार',
      itemsSubtotal: 'सामान योग',
      taxableValue: 'कर योग्य मूल्य',
      roundOff: 'राउंड ऑफ',
      oldGoldLess: 'पुराना सोना वापसी',
      netPayable: 'शुद्ध देय राशि',
      finalTotal: 'कुल बिल राशि',
      panWarning: '₹2,00,000 या अधिक नकद बिल पर पैन नंबर आवश्यक है।',
      paymentMode: 'भुगतान माध्यम',
      receivedNow: 'प्राप्त राशि (₹)',
      balanceToUdhaar: 'शेष उधार खाते में',
      saveAndPreview: 'बिल सेव व प्रीव्यू करें',
    },
    bills: {
      title: 'सभी बिल व अनुमान',
      searchPlaceholder: 'बिल नं., ग्राहक नाम, मोबाइल या तारीख खोजें...',
      verifyIntegrity: 'रिकॉर्ड जाँचें',
      tabAll: 'सभी',
      tabInvoices: 'पक्के बिल',
      tabEstimates: 'अनुमान',
      tabDue: 'उधार',
      tabCancelled: 'रद्द बिल',
      noMatches: 'कोई बिल नहीं मिला।',
      receivePayment: 'जमा करें',
      convertInvoice: 'पक्का बिल बनाएँ',
      cancelBill: 'बिल रद्द करें',
      cancelDesc: 'GST रिकॉर्ड हेतु पक्का बिल डिलीट नहीं होता, केवल रद्द (Cancelled) चिह्नित होता है।',
      cancelReasonPlaceholder: 'रद्द करने का कारण लिखें',
      confirmCancel: 'रद्द पुष्टि करें',
    },
    customers: {
      title: 'ग्राहक व उधार खाता',
      addCustomer: 'नया ग्राहक',
      onlyDue: 'केवल बकाया',
      searchPlaceholder: 'ग्राहक नाम या मोबाइल खोजें...',
      noCustomers: 'अभी कोई ग्राहक दर्ज नहीं है।',
      selectCustomer: 'खाता देखने के लिए ग्राहक चुनें।',
      pendingBalance: 'कुल बकाया',
      receiveDue: 'जमा राशि (₹)',
      recordPayment: 'जमा करें',
      billsHistory: 'बिल सूची',
      paymentsHistory: 'भुगतान इतिहास',
    },
    reports: {
      tabReports: 'GST रिपोर्ट',
      tabSettings: 'दुकान सेटिंग्स',
      tabCloud: 'सिंक व बैकअप',
      fromDate: 'दिनांक से',
      toDate: 'दिनांक तक',
      downloadGstCsv: 'GST रजिस्टर (Excel CSV)',
      downloadHsnCsv: 'HSN सारांश (CSV)',
      lockSettings: 'लॉक करें',
      settingsLockedTitle: 'सेटिंग्स लॉक हैं',
      settingsLockedDesc: 'दुकान प्रोफ़ाइल, बैंक, हस्ताक्षर या प्रिंट सेटिंग बदलने हेतु ओनर पिन दर्ज करें।',
      unlockWithPin: 'अनलॉक करें',
      saveAllSettings: 'सेटिंग्स सेव करें',
      cloudSyncTitle: 'लाइव क्लाउड सिंक (लैपटॉप व मोबाइल)',
      cloudConnectedAs: 'जुड़ा हुआ',
      signIn: 'कनेक्ट करें',
      signOut: 'लॉग आउट',
      backupTitle: 'बैकअप व रीस्टोर (Downloads फ़ोल्डर)',
      backupDesc: 'दिनांक-समय सहित बैकअप Downloads फ़ोल्डर में सेव करें या बिना डेटा खोए रीस्टोर करें।',
      downloadBackup: 'बैकअप डाउनलोड',
      restoreBackup: 'बैकअप रीस्टोर',
      updatesTitle: 'सॉफ़्टवेयर अपडेट',
      checkUpdates: 'अपडेट जाँचें',
    },
  },
};
