import React from 'react';

const S = ({ cls = 'w-4 h-4', children }) => (
  <svg className={`${cls} shrink-0`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>
);

export const IconFloor = ({ className }) => <S cls={className}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></S>;
export const IconCard = ({ className }) => <S cls={className}><rect x="2" y="5" width="20" height="14" rx="2" /><line x1="2" y1="10" x2="22" y2="10" /></S>;
export const IconKitchen = ({ className }) => <S cls={className}><path d="M4 11h16a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6Z" /><path d="M12 4v2M8 5v2M16 5v2M7 20h10" /></S>;
export const IconQr = ({ className }) => <S cls={className}><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM18 18h3v3h-3zM14 21h1M21 14v3" /></S>;
export const IconUtensils = ({ className }) => <S cls={className}><path d="M5 3v7a3 3 0 0 0 6 0V3M8 3v18M17 3v18M17 3c2.5 1.5 3 5 0 8" /></S>;
export const IconUsers = ({ className }) => <S cls={className}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></S>;
export const IconChart = ({ className }) => <S cls={className}><path d="M3 3v18h18" /><path d="M7 15v-4M12 15V7M17 15v-6" /></S>;
export const IconBank = ({ className }) => <S cls={className}><path d="M3 10h18M5 10v8M9 10v8M15 10v8M19 10v8M2 20h20M12 3 2 8h20L12 3Z" /></S>;
export const IconSettings = ({ className }) => <S cls={className}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" /></S>;
export const IconBuilding = ({ className }) => <S cls={className}><rect x="4" y="2" width="16" height="20" rx="2" /><path d="M9 22v-4h6v4M8 6h.01M16 6h.01M12 6h.01M8 10h.01M16 10h.01M12 10h.01M8 14h.01M16 14h.01M12 14h.01" /></S>;
export const IconLayers = ({ className }) => <S cls={className}><path d="m12 2 9 4.5-9 4.5-9-4.5L12 2Z" /><path d="m3 12 9 4.5 9-4.5" /><path d="m3 17.5 9 4.5 9-4.5" /></S>;
export const IconBell = ({ className }) => <S cls={className}><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></S>;
export const IconSearch = ({ className }) => <S cls={className}><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></S>;
export const IconFilter = ({ className }) => <S cls={className}><path d="M4 6h16M7 12h10M10 18h4" /></S>;
export const IconPrint = ({ className }) => <S cls={className}><path d="M6 9V2h12v7" /><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /><rect x="6" y="14" width="12" height="8" /></S>;
export const IconDownload = ({ className }) => <S cls={className}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="M7 10l5 5 5-5M12 15V3" /></S>;
export const IconUpload = ({ className }) => <S cls={className}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="M17 8l-5-5-5 5M12 3v12" /></S>;
export const IconRefresh = ({ className }) => <S cls={className}><path d="M3 12a9 9 0 0 1 15-6.7L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-15 6.7L3 16" /><path d="M3 21v-5h5" /></S>;
export const IconTrash = ({ className }) => <S cls={className}><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></S>;
export const IconLogout = ({ className }) => <S cls={className}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5M21 12H9" /></S>;
export const IconWine = ({ className }) => <S cls={className}><path d="M8 22h8M12 15v7M7 3h10l-1 6a4 4 0 0 1-8 0L7 3Z" /></S>;
export const IconBag = ({ className }) => <S cls={className}><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" /><line x1="3" y1="6" x2="21" y2="6" /><path d="M16 10a4 4 0 0 1-8 0" /></S>;
export const IconClock = ({ className }) => <S cls={className}><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></S>;
export const IconCheck = ({ className }) => <S cls={className}><path d="M20 6 9 17l-5-5" /></S>;
export const IconLockOpen = ({ className }) => <S cls={className}><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 9.9-1" /></S>;
export const IconSwap = ({ className }) => <S cls={className}><path d="M16 3l4 4-4 4M20 7H4M8 21l-4-4 4-4M4 17h16" /></S>;
export const IconReceipt = ({ className }) => <S cls={className}><path d="M4 2v20l3-2 3 2 3-2 3 2 3-2V2Z" /><path d="M8 7h8M8 11h8M8 15h5" /></S>;
export const IconMenu = ({ className }) => <S cls={className}><line x1="4" y1="6" x2="20" y2="6" /><line x1="4" y1="12" x2="20" y2="12" /><line x1="4" y1="18" x2="20" y2="18" /></S>;
export const IconCamera = ({ className }) => <S cls={className}><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" /><circle cx="12" cy="13" r="4" /></S>;
export const IconSparkles = ({ className }) => <S cls={className}><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3Z" /></S>;
